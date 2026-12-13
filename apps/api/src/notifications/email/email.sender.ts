import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EMAIL_PROVIDER, type EmailProvider, type OutboundEmail } from './email-provider';
import { EmailSuppressionService } from './email-suppression.service';
import { isUndeliverable } from './undeliverable';
import { templates } from './templates';

/**
 * The one place mail leaves the platform.
 *
 * Callers ask for a *template*, never for a body — `sender.magicLink(email, token)`, not
 * `sender.send({ subject, text })`. That is what keeps the anonymity and no-quoting rules
 * (see `templates.ts`) in one reviewable file instead of spread across every epic that
 * happens to need to tell someone something.
 */
@Injectable()
export class EmailSender {
  private readonly log = new Logger(EmailSender.name);

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    private readonly config: ConfigService,
    private readonly suppressions: EmailSuppressionService,
  ) {}

  /**
   * Where links in emails point. Defaults to local dev; every deployed environment must
   * set it, or members receive links to a machine that is not theirs.
   */
  private get ctx(): { webOrigin: string; replyTo: string | null } {
    return {
      webOrigin: this.config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3200',
      replyTo: this.config.get<string>('EMAIL_REPLY_TO') ?? null,
    };
  }

  async magicLink(to: string, token: string, code?: string): Promise<void> {
    await this.deliver(to, templates.magicLink(this.ctx, token, code));
  }

  async verificationStatus(to: string, status: string, reason: string | null): Promise<void> {
    await this.deliver(to, templates.verificationStatus(this.ctx, status, reason));
  }

  async reply(to: string, actorHandleName: string, postTitle: string, postId: string): Promise<void> {
    await this.deliver(to, templates.reply(this.ctx, actorHandleName, postTitle, postId));
  }

  async savedSearchDigest(
    to: string,
    payload: Parameters<typeof templates.savedSearchDigest>[1],
  ): Promise<void> {
    await this.deliver(to, templates.savedSearchDigest(this.ctx, payload));
  }

  async threadActivity(to: string, postTitle: string, postId: string, count: number): Promise<void> {
    await this.deliver(to, templates.threadActivity(this.ctx, postTitle, postId, count));
  }

  async kudosReceived(
    to: string,
    targetType: 'post' | 'comment',
    postTitle: string,
    postId: string,
    kind?: 'insightful' | 'useful',
  ): Promise<void> {
    await this.deliver(to, templates.kudosReceived(this.ctx, targetType, postTitle, postId, kind));
  }

  async accountNotice(
    to: string,
    event: string,
    reason: string | null,
    extra: { newHandleName?: string; actionId?: string; status?: string },
  ): Promise<void> {
    await this.deliver(to, templates.accountNotice(this.ctx, event, reason, extra));
  }

  /**
   * The single choke point every email passes through — which is why the suppression check
   * lives here rather than in each caller. A hard-bounced or complained-about address gets
   * nothing, of any kind: see `EmailSuppressionService` for why that includes the mail
   * EPIC-G §6.1 makes non-optional.
   */
  private async deliver(to: string, body: Omit<OutboundEmail, 'to'>): Promise<void> {
    /*
     * ⚠️ **Before the suppression check, because this one needs no database and no bounce to
     * have happened yet.** A reserved domain cannot resolve by design, so sending to one buys
     * a guaranteed bounce — and bounces are charged against the sender, not the recipient. The
     * seeded demo accounts at `@demo.askapeer.invalid` had put live on a 9.9% bounce rate, a
     * whisker under the ~10% at which Postmark starts acting. Every real member's sign-in code
     * travels on that reputation.
     */
    if (isUndeliverable(to)) {
      this.log.warn(`Reserved domain, not sending "${body.subject}" to ${to}`);
      return;
    }
    if (await this.suppressions.isSuppressed(to)) {
      this.log.warn(`Suppressed address, not sending "${body.subject}" to ${to}`);
      return;
    }
    await this.provider.send({ to, ...body });
  }
}
