/**
 * The per-type `community.notifications.payload` shapes (EPIC-G §9, which asks for these
 * to be documented wherever the rendering lives rather than pinned in the schema — the
 * store is indifferent to them, the client is not).
 *
 * Two rules govern what may go in here, and both come from the payload discipline in
 * EPIC-G §6.2:
 *
 * 1. **Handle-attributed only.** A payload names handles, never members. The service has
 *    no route to a real name anyway, and it must stay that way as this file grows.
 * 2. **Push copy is generated, never quoted.** Anything textual below (`postTitle`,
 *    `snippet`) is for the authenticated in-app inbox only. Push copy (`push-policy.ts`) is built from the *type* alone — "New reply on your post" —
 *    because a push body can surface on a lock screen, where even de-identified case
 *    discussion text does not belong.
 */

/**
 * The types actually fired, and therefore the only ones the preferences screen offers.
 * `mention` exists in the database enum but waits on EPIC-C's parser — a toggle for a
 * notification that cannot arrive is worse than no toggle. Adding one later is adding it to
 * this array. `weekly_digest` joined in December 2026 as the saved-search alert.
 *
 * `thread_activity` (S15) sits next to `reply` deliberately: a member will want to keep
 * direct replies and quieten ambient thread noise, or the reverse, and separating them is
 * the whole reason it is not folded into `reply`.
 */
export const LIVE_NOTIFICATION_TYPES = [
  'reply',
  'thread_activity',
  'kudos_received',
  'verification_status_change',
  // The weekly alert of new papers for a member's saved searches (December 2026). It uses
  // the `weekly_digest` value the enum has carried since S10, so no enum migration.
  'weekly_digest',
] as const;

export type LiveNotificationType = (typeof LIVE_NOTIFICATION_TYPES)[number];

/** Cap on the stored reply preview. Enough to know whether to open it, no more. */
export const SNIPPET_LENGTH = 120;

/** Someone answered your question, or replied to your answer. */
export type ReplyPayload = {
  postId: string;
  postTitle: string;
  commentId: string;
  /** The replier. A reply is publicly attributed in the thread, so naming them here
   *  discloses nothing the thread does not already show. */
  actorHandleName: string;
  snippet: string;
  /** What was replied to, for the push copy. Absent on rows written before December 2026. */
  to?: 'question' | 'answer';
};

/**
 * Your post or answer received kudos.
 *
 * **The giver is deliberately not named.** Nothing in the product exposes who awarded
 * kudos — the thread DTO carries counts and the viewer's own `hasKudosed`, nothing more
 * — so naming them here would introduce a disclosure by way of an implementation detail,
 * and would make reciprocal kudos-trading legible in a way that corrodes the one merit
 * signal the platform has. If this is ever wanted, it is a product decision, not a
 * payload change.
 */
export type KudosReceivedPayload = {
  targetType: 'post' | 'comment';
  /**
   * Which award (migration 0057). Optional only because rows written before it have none;
   * every new row carries it, and the screen reads a missing one as the old single kudos.
   */
  kind?: 'insightful' | 'useful';
  /** Always the thread to open — a comment's kudos deep-links to its post. */
  postId: string;
  postTitle: string;
};

/**
 * An account-status notice: a verification decision, or one of EPIC-F's member-affecting
 * moderation actions.
 *
 * These share the `verification_status_change` type rather than getting one of their own,
 * because §6.1 already defines that type as covering "account-status events (verification
 * decisions, and — via EPIC-F — suspension/expulsion notices)". The `event` discriminator
 * is what the copy switches on.
 *
 * This is the type whose email cannot be disabled, and that is doing real work here: a
 * suspended member cannot reach the in-app inbox at all — the access gate stops them at
 * the holding page — so email is the only channel that can tell them why. The locked
 * channel and the case that needs it are the same design.
 */
export type AccountNoticePayload = {
  event:
    | 'verification'
    | 'warned'
    | 'content_removed'
    | 'suspended'
    | 'expelled'
    | 'handle_renamed'
    /** A case discussion sent back to its author to fix (EPIC-E §8, S11f). The only
     *  notice that asks the member to *act* — their case stays hidden until they do. */
    | 'correction_requested';
  /** Verification only — the status transitioned to. */
  status?: string;
  /** The moderator's or system's stated reason, where one was given. */
  reason?: string | null;
  /** `handle_renamed` only — what the handle is now. */
  newHandleName?: string;
  /**
   * Moderation events only — the `community.moderation_actions` row behind this notice,
   * so the member can open it and see what was reported, under what category, and what
   * the moderator decided. Carried explicitly rather than inferred from `dedupe_key`
   * (which happens to hold the same id): a notice that can be opened should say so in
   * its own payload, not depend on the retry-guard's key format staying put.
   */
  actionId?: string;
};

/**
 * New activity on a thread the member follows but was not directly addressed by (S15 §5).
 *
 * **One row per thread, collapsed while unread** — `count` is how many replies this row
 * currently stands for, reset once the member has read it. See §6 and the upsert in
 * `NotificationsService.recordThreadActivity`.
 *
 * Note the absence of a snippet, unlike `ReplyPayload`. A direct reply is addressed to you
 * and previewing it helps you triage; a collapsed count of ambient activity has nothing
 * useful to preview, and leaving the field out keeps de-identified case text out of one
 * more place before the push channel is ever switched on.
 */
export type ThreadActivityPayload = {
  postId: string;
  postTitle: string;
  count: number;
  /** The most recent replier — already publicly attributed in the thread. */
  actorHandleName: string;
  /**
   * The comment that caused the most recent bump. It is the retry guard: the upsert only
   * fires when this differs from the stored value, so a replayed BullMQ job updates
   * nothing and cannot double-count.
   */
  lastCommentId: string;
};

/**
 * The weekly alert: new papers for the member's saved Research searches (type
 * `weekly_digest`). Only searches with something new are listed. Paper titles are
 * third-party, not member-authored, so they may appear in the email; the push copy still
 * says only that there are new papers, because the search words say what a clinician treats.
 */
export type SavedSearchDigestPayload = {
  /** The sum of the searches' counts. A paper matching two searches counts twice, so this is
   *  only ever used as "more than none", never shown. */
  total: number;
  searches: {
    query: string;
    evidence: string | null;
    count: number;
    /** The strongest few by evidence quality. */
    papers: { id: string; title: string }[];
  }[];
};

export type NotificationPayload =
  | ReplyPayload
  | ThreadActivityPayload
  | KudosReceivedPayload
  | AccountNoticePayload
  | SavedSearchDigestPayload;

/** Trim a body to a preview without slicing a word in half. */
export function toSnippet(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  if (flat.length <= SNIPPET_LENGTH) return flat;
  const cut = flat.slice(0, SNIPPET_LENGTH);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > SNIPPET_LENGTH * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
