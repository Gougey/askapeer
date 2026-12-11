import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, desc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module';
import { EmailSender } from '../notifications/email/email.sender';
import { isUniqueViolation } from '../db/pg-errors';
import {
  handles,
  magicLinks,
  members,
  pushSubscriptions,
  reapplicationAttempts,
  refreshTokens,
} from '../db/schema';
import { AdminAccessService } from '../admin/admin-access.service';
import { VerificationService } from '../verification/verification.service';
import type { RegisterDto } from './auth.dto';
import { PilotAllowlistService } from './pilot-allowlist.service';

/**
 * The `decided_by` on a pilot approval. Not `system` — the automated pipeline never ran, and an
 * audit reader must be able to tell "the checks passed" from "we were vouched for".
 */
const PILOT_DECIDED_BY = 'pilot_allowlist';
/** Read by the web, which shows the closed-pilot copy rather than "check your details". */
export const PILOT_CLOSED_MESSAGE = 'Askapeer is in a closed pilot. Registration is by invitation only.';

const MAGIC_LINK_TTL_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (sliding; G-11 makes this tunable later)
/**
 * How long a refresh token is reused before it rotates.
 *
 * Rotation on *every* refresh looks stricter and is, in a browser, actively harmful:
 * several requests can present the same token at once — a page load fires a document
 * request, RSC payloads and a prefetch for every link in the viewport — and rotation means
 * the first wins and the rest are holding a token that no longer exists. The loser gets
 * signed out mid-session, which is precisely the bug the refresh exists to prevent.
 *
 * The web layer cannot deduplicate this: Next strips its own `RSC` and
 * `Next-Router-Prefetch` headers before middleware runs, so a prefetch is indistinguishable
 * from a real navigation there. Measured, not assumed.
 *
 * So concurrent refreshes inside this window all return the *same* refresh token and a
 * fresh access token each. Rotation still happens, just at most once per window, which is
 * what makes a stolen token's usefulness bounded — the property rotation is actually for.
 */
const REFRESH_ROTATE_AFTER_MS = 10 * 60 * 1000;

const hashToken = (raw: string): string => createHash('sha256').update(raw).digest('hex');
const randomToken = (): string => randomBytes(32).toString('base64url');
/**
 * A six-digit sign-in code. `randomInt`, not `Math.random`, because this is a credential.
 * Zero-padded so every code is the same length — a five-digit one invites the member to
 * wonder whether they mistyped.
 */
/** Constant-time compare of two hex digests. Length is checked first — timingSafeEqual throws on a mismatch. */
const timingSafeEqualHex = (a: string, b: string): boolean => {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
};
const randomCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');
/** Past this many wrong guesses the pending sign-in is burned rather than kept guessing. */
const MAX_CODE_ATTEMPTS = 5;

export type SessionTokens = { accessToken: string; refreshToken: string };

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly jwt: JwtService,
    private readonly verification: VerificationService,
    private readonly adminAccess: AdminAccessService,
    private readonly email: EmailSender,
    private readonly pilot: PilotAllowlistService,
  ) {}

  async register(dto: RegisterDto) {
    const registrationCountry = dto.registrationCountry ?? 'UK';
    // The closed pilot (migration 0056). Checked before the insert, so a refused applicant
    // leaves nothing behind — no member row, no name, no registration number.
    const admitted = await this.pilot.admissionFor(dto.email);
    if (admitted === 'closed') throw new ForbiddenException(PILOT_CLOSED_MESSAGE);
    try {
      if (admitted === 'pilot') return await this.registerPilot(dto, registrationCountry);
      const [row] = await this.db
        .insert(members)
        .values({
          legalName: dto.legalName,
          email: dto.email,
          professionalBody: dto.professionalBody,
          registrationNumber: dto.registrationNumber,
          registrationCountry,
        })
        .returning({ id: members.id, verificationStatus: members.verificationStatus });
      // Hand off to the automated checks (EPIC-A §5). Enqueue only — registration must
      // not block on an external register or identity provider.
      await this.verification.enqueueVerification(row.id);
      return { memberId: row.id, verificationStatus: row.verificationStatus };
    } catch (err: unknown) {
      // 23505 = unique_violation (email, or the registration partial-unique index).
      // Drizzle wraps the pg error, so the code can be on the error or its cause.
      // Deliberately generic — no leak of which field, or of prior expelled status (EPIC-A §2).
      if (isUniqueViolation(err)) {
        await this.logIfExpelledReapplication(dto, registrationCountry);
        throw new ConflictException('An account with these details may already exist.');
      }
      throw err;
    }
  }

  /**
   * An invited applicant: inserted and approved in one transaction, through the same
   * `applyTransition` every status change uses, so the decision row is written with it.
   *
   * ⚠️ **No approval email.** The web sends a sign-in code the moment registration returns,
   * and a second email at the same instant doubles the chance a Microsoft 365 tenant files
   * both away — which is exactly how Andrew's codes were lost in August. The decision row is
   * the record; the member learns they are in by signing in.
   */
  private async registerPilot(dto: RegisterDto, registrationCountry: string) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(members)
        .values({
          legalName: dto.legalName,
          email: dto.email,
          professionalBody: dto.professionalBody,
          registrationNumber: dto.registrationNumber,
          registrationCountry,
        })
        .returning({ id: members.id });
      await this.verification.applyTransition(
        tx,
        row.id,
        'approved_verified',
        PILOT_DECIDED_BY,
        'Closed pilot: on the invitation allowlist, vouched for by the founding team. Register lookup and identity check not run.',
      );
      return { memberId: row.id, verificationStatus: 'approved_verified' as const };
    });
  }

  /**
   * An expelled member trying again is blocked by the same constraint as any duplicate,
   * but unlike an ordinary duplicate it is recorded for admin review (EPIC-A §2).
   *
   * The applicant-facing response above is byte-identical either way, on purpose:
   * telling them we recognised them would hand a bad-faith actor confirmation that
   * their identity was detected.
   */
  private async logIfExpelledReapplication(dto: RegisterDto, registrationCountry: string) {
    try {
      const [match] = await this.db
        .select({ id: members.id, verificationStatus: members.verificationStatus })
        .from(members)
        .where(
          and(
            eq(members.professionalBody, dto.professionalBody),
            eq(members.registrationNumber, dto.registrationNumber),
            eq(members.registrationCountry, registrationCountry),
          ),
        );
      if (match?.verificationStatus !== 'expelled') return;
      await this.db.insert(reapplicationAttempts).values({
        matchedMemberId: match.id,
        attemptedLegalName: dto.legalName,
        attemptedEmail: dto.email,
        professionalBody: dto.professionalBody,
        registrationNumber: dto.registrationNumber,
        registrationCountry,
      });
    } catch {
      // Never let audit logging change what the applicant sees — they get the same
      // generic 409 regardless, which is the whole point of this branch.
    }
  }

  async requestLink(email: string): Promise<{ devToken: string | null }> {
    const [member] = await this.db.select({ id: members.id }).from(members).where(eq(members.email, email));
    if (!member) return { devToken: null }; // never reveal whether the email exists
    const raw = randomToken();
    const code = randomCode();
    await this.db.insert(magicLinks).values({
      memberId: member.id,
      tokenHash: hashToken(raw),
      codeHash: hashToken(code),
      expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS),
    });
    // Send it. This line is now the only way anyone signs in: AUTH_DEV_MAGIC_LINK was
    // removed from the staging config on 2026-08-03, once Postmark approved real delivery,
    // so the token is no longer returned to the caller anywhere but local dev.
    //
    // A send failure must not be swallowed: "we've sent you a link" is a lie if nothing
    // left the building, and the member would wait for mail that is never coming. It is
    // surfaced as a 503 rather than a 500, because it is a transient upstream problem
    // rather than a bug in the request — and the message says what to do about it. The
    // underlying provider error is logged, never returned; it can name our own
    // configuration.
    try {
      await this.email.magicLink(email, raw, code);
    } catch (err) {
      this.log.error(`Could not send a sign-in link: ${(err as Error).message}`);
      throw new ServiceUnavailableException(
        'We could not send your sign-in link just now. Please try again in a moment.',
      );
    }
    return { devToken: raw };
  }

  async verifyLink(rawToken: string): Promise<SessionTokens & { verificationStatus: string }> {
    const [link] = await this.db
      .select()
      .from(magicLinks)
      .where(
        and(
          eq(magicLinks.tokenHash, hashToken(rawToken)),
          isNull(magicLinks.consumedAt),
          gt(magicLinks.expiresAt, new Date()),
        ),
      );
    if (!link) throw new UnauthorizedException('Invalid or expired link.');
    await this.db.update(magicLinks).set({ consumedAt: new Date() }).where(eq(magicLinks.id, link.id));
    const [member] = await this.db.select().from(members).where(eq(members.id, link.memberId));
    const tokens = await this.issueSession(member.id, member.verificationStatus);
    return { ...tokens, verificationStatus: member.verificationStatus };
  }

  /**
   * Redeem the six-digit code instead of the link.
   *
   * Exists because a link cannot reach an installed app on iOS — Mail opens the default
   * browser, and a home-screen web app has its own storage container, so the session lands
   * where the installed app cannot see it. A code is typed into whichever context asked for
   * it. Confirmed on a real device: signing in through the emailed link left the installed
   * app still signed out.
   *
   * Redeems the same row as `verifyLink` and issues the same session, so nothing downstream
   * needs to know which way a member came in.
   */
  async verifyCode(email: string, code: string): Promise<SessionTokens & { verificationStatus: string }> {
    const [member] = await this.db.select().from(members).where(eq(members.email, email));
    // Deliberately the same error as a wrong code: whether an address has an account is a
    // disclosure, and `requestLink` already refuses to reveal it.
    if (!member) throw new UnauthorizedException('That code is not valid. Ask for a new one.');

    // The newest unconsumed, unexpired link for this member. Requesting a second code
    // before using the first is normal — "did that send?" — so the latest one wins.
    const [link] = await this.db
      .select()
      .from(magicLinks)
      .where(
        and(
          eq(magicLinks.memberId, member.id),
          isNull(magicLinks.consumedAt),
          gt(magicLinks.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(magicLinks.createdAt))
      .limit(1);
    if (!link?.codeHash) throw new UnauthorizedException('That code is not valid. Ask for a new one.');

    if (!timingSafeEqualHex(link.codeHash, hashToken(code))) {
      const attempts = link.attempts + 1;
      // Burn the pending sign-in rather than let a million guesses eventually land. The
      // member asks for a new code, and that request is itself rate-limited.
      await this.db
        .update(magicLinks)
        .set({ attempts, ...(attempts >= MAX_CODE_ATTEMPTS ? { consumedAt: new Date() } : {}) })
        .where(eq(magicLinks.id, link.id));
      throw new UnauthorizedException('That code is not valid. Ask for a new one.');
    }

    // Single use, exactly like the link — and consuming it also invalidates the emailed
    // link, since they are two ways into one pending sign-in.
    await this.db.update(magicLinks).set({ consumedAt: new Date() }).where(eq(magicLinks.id, link.id));
    const tokens = await this.issueSession(member.id, member.verificationStatus);
    return { ...tokens, verificationStatus: member.verificationStatus };
  }

  async refresh(rawRefresh: string): Promise<SessionTokens> {
    const [rt] = await this.db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, hashToken(rawRefresh)),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date()),
        ),
      );
    if (!rt) throw new UnauthorizedException('Invalid refresh token.');
    const [member] = await this.db.select().from(members).where(eq(members.id, rt.memberId));

    // Young enough to reuse: hand back the same refresh token with a fresh access token, so
    // requests racing each other cannot invalidate one another. The caller supplied the raw
    // token, which is the only reason we can return it — only its hash is stored.
    if (Date.now() - rt.createdAt.getTime() < REFRESH_ROTATE_AFTER_MS) {
      const { accessToken } = await this.issueAccessToken(member.id, member.verificationStatus);
      return { accessToken, refreshToken: rawRefresh };
    }

    // Old enough to rotate: revoke the used token and issue a fresh pair.
    await this.db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, rt.id));
    return this.issueSession(member.id, member.verificationStatus);
  }

  /**
   * Revoke every refresh token this member holds — "sign out everywhere".
   *
   * The control that was missing while sessions were effectively indefinite. A sliding
   * 30-day refresh plus an installed app means a lost phone stays signed in until someone
   * intervenes, and on a network where the handle *is* the identity, whoever holds that
   * phone can post as them. Until now the only remedy was asking a moderator to suspend
   * the handle, which punishes the victim.
   *
   * Access tokens are stateless JWTs and cannot be recalled, so a session already in
   * flight survives until it expires — the same ~15-minute boundary EPIC-B §10 accepts for
   * suspension taking effect. Revoking the refresh tokens is what stops it being renewed.
   *
   * Returns the count so the screen can say what happened rather than "done".
   */
  async signOutEverywhere(memberId: string): Promise<{ revoked: number }> {
    const revoked = await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.memberId, memberId), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    // A lost phone must stop hearing from us, not only stop being able to reply.
    await this.db.delete(pushSubscriptions).where(
      inArray(
        pushSubscriptions.handleId,
        this.db.select({ id: handles.id }).from(handles).where(eq(handles.memberId, memberId)),
      ),
    );
    return { revoked: revoked.length };
  }

  async getVerificationStatus(memberId: string) {
    const [member] = await this.db
      .select({
        email: members.email,
        verificationStatus: members.verificationStatus,
        statusUpdatedAt: members.statusUpdatedAt,
        needsMoreInfoReason: members.needsMoreInfoReason,
        anonymityAcknowledgedAt: members.anonymityAcknowledgedAt,
      })
      .from(members)
      .where(eq(members.id, memberId));
    if (!member) throw new UnauthorizedException();
    const [handle] = await this.db
      .select({ status: handles.status })
      .from(handles)
      .where(eq(handles.memberId, memberId));
    return {
      verificationStatus: member.verificationStatus,
      statusUpdatedAt: member.statusUpdatedAt,
      needsMoreInfoReason: member.needsMoreInfoReason,
      // The three onboarding facts the web app routes on: has a handle been chosen (A6),
      // has the anonymity rule been acknowledged (A7), and is the handle in good standing.
      // No handle *name* here — this endpoint is reachable with a pending token.
      hasHandle: handle !== undefined,
      handleStatus: handle?.status ?? null,
      anonymityAcknowledged: member.anonymityAcknowledgedAt !== null,
      // Lets the web show the admin console entry and gate /admin from the session read
      // it already makes, rather than a second round-trip (S11a).
      isAdmin: this.adminAccess.isAdminEmail(member.email),
    };
  }

  /**
   * Records the member's acknowledgement of the zero-tolerance anonymity rule at
   * onboarding (screen A7, gap G-13). Timestamped against the verified identity, the
   * same way the case-discussion attestation is (EPIC-E) — this is a compliance record,
   * not a UI preference. Idempotent: the first acknowledgement is the one that counts.
   */
  async acknowledgeAnonymity(memberId: string): Promise<{ acknowledgedAt: Date }> {
    const [row] = await this.db
      .update(members)
      .set({ anonymityAcknowledgedAt: new Date() })
      .where(and(eq(members.id, memberId), isNull(members.anonymityAcknowledgedAt)))
      .returning({ acknowledgedAt: members.anonymityAcknowledgedAt });
    if (row?.acknowledgedAt) return { acknowledgedAt: row.acknowledgedAt };
    const [existing] = await this.db
      .select({ acknowledgedAt: members.anonymityAcknowledgedAt })
      .from(members)
      .where(eq(members.id, memberId));
    if (!existing?.acknowledgedAt) throw new UnauthorizedException();
    return { acknowledgedAt: existing.acknowledgedAt };
  }

  /**
   * Re-issue a session after something that changes its scope — currently only handle
   * creation (EPIC-B §5), which is what promotes a pending token to a full one.
   */
  async issueSessionForMember(memberId: string): Promise<SessionTokens> {
    const [member] = await this.db
      .select({ verificationStatus: members.verificationStatus })
      .from(members)
      .where(eq(members.id, memberId));
    if (!member) throw new UnauthorizedException();
    return this.issueSession(memberId, member.verificationStatus);
  }

  /**
   * The access token on its own, re-deriving scope from current state.
   *
   * Split out of `issueSession` for the reuse path in `refresh()` — and note it re-reads
   * the handle every time, which is what makes a suspension take effect at the next
   * refresh rather than persisting for as long as someone keeps renewing.
   */
  private async issueAccessToken(
    memberId: string,
    verificationStatus: string,
  ): Promise<{ accessToken: string }> {
    // A full session needs BOTH gates on the identity side: verification passed, AND a
    // handle that exists and isn't suspended/expelled (EPIC-A §7, screen spec §1.2).
    // Everything else is pending-scoped and reaches a holding page only — including an
    // approved member who hasn't picked a handle yet, who is routed to A6.
    const [handle] = await this.db
      .select({ id: handles.id, status: handles.status })
      .from(handles)
      .where(eq(handles.memberId, memberId));
    const fullSession =
      verificationStatus === 'approved_verified' && handle !== undefined && handle.status === 'active';
    const accessToken = await this.jwt.signAsync(
      {
        sub: memberId,
        scope: fullSession ? 'full' : 'pending',
        // The handle id rides on the token so community-schema reads never need to look
        // up a member_id to find out who is calling (EPIC-B §5).
        ...(fullSession ? { hdl: handle.id } : {}),
        typ: 'access',
      },
      { expiresIn: '15m' },
    );
    return { accessToken };
  }

  private async issueSession(memberId: string, verificationStatus: string): Promise<SessionTokens> {
    const { accessToken } = await this.issueAccessToken(memberId, verificationStatus);
    const raw = randomToken();
    await this.db.insert(refreshTokens).values({
      memberId,
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });
    return { accessToken, refreshToken: raw };
  }
}
