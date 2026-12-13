import { API_ORIGIN } from './api';
import type { PostCard } from './forum';

/**
 * Mirrors the EPIC-G §8 DTOs. `payload` is type-specific (§9), so it is discriminated on
 * `type` here rather than left as an untyped bag — the rendering has to switch on it
 * anyway, and this is where a new notification type announces itself to the client.
 */
export type ReplyPayload = {
  postId: string;
  postTitle: string;
  commentId: string;
  actorHandleName: string;
  snippet: string;
};

/** No actor: nothing in the product reveals who awarded kudos, and the inbox is not
 *  where that would start. */
export type KudosReceivedPayload = {
  targetType: 'post' | 'comment';
  postId: string;
  postTitle: string;
  /** Which award (API 0057). Absent on rows written before it — the old single kudos. */
  kind?: 'insightful' | 'useful';
};

/**
 * An account-status notice: a verification decision, or one of EPIC-F's member-affecting
 * moderation actions. Mirrors `AccountNoticePayload` on the API.
 *
 * `event` is the discriminator the copy switches on — every one of these used to render
 * as a single generic line, which told a warned member nothing about what had happened
 * or why, while the email for the same event said it plainly.
 */
export type AccountNoticePayload = {
  event:
    | 'verification'
    | 'warned'
    | 'content_removed'
    | 'suspended'
    | 'expelled'
    | 'handle_renamed';
  status?: string;
  /** The moderator's stated reason. Shown to the member — being told you were actioned
   *  without being told why is not being told. */
  reason?: string | null;
  newHandleName?: string;
  /** Moderation events only — the action behind the notice, which the row opens. */
  actionId?: string;
};

/** What a member is shown about an action taken against them (screen E4). Deliberately
 *  carries no reporter and no moderator — see the API service for why. */
export type ModerationNotice = {
  action: { id: string; type: string; reason: string | null; createdAt: string };
  report: { category: string } | null;
  content: {
    targetType: 'post' | 'comment';
    postId: string;
    postTitle: string;
    body: string;
    /** `question` | `case_discussion` for a post; null for a comment. */
    postType: string | null;
    removed: boolean;
    /** Hidden pending the author's own fix (`needs_correction`, S11f) — deliberately
     *  distinct from `removed`: this one comes back, with its kudos. */
    awaitingCorrection: boolean;
  } | null;
};

/** New replies on a followed thread, collapsed one row per thread (S15 §6) — `count` is
 *  how many this row currently stands for, reset once the member has read it. */
export type ThreadActivityPayload = {
  postId: string;
  postTitle: string;
  count: number;
  actorHandleName: string;
  lastCommentId: string;
};

/** The weekly alert of new papers for the member's saved Research searches (December 2026). */
export type SavedSearchDigestPayload = {
  total: number;
  searches: {
    query: string;
    evidence: string | null;
    count: number;
    papers: { id: string; title: string }[];
  }[];
};

export type Notification =
  | { id: string; type: 'reply'; payload: ReplyPayload; readAt: string | null; createdAt: string }
  | {
      id: string;
      type: 'thread_activity';
      payload: ThreadActivityPayload;
      readAt: string | null;
      createdAt: string;
    }
  | {
      id: string;
      type: 'kudos_received';
      payload: KudosReceivedPayload;
      readAt: string | null;
      createdAt: string;
    }
  | {
      id: string;
      type: 'verification_status_change';
      payload: AccountNoticePayload;
      readAt: string | null;
      createdAt: string;
    }
  | {
      id: string;
      type: 'weekly_digest';
      payload: SavedSearchDigestPayload;
      readAt: string | null;
      createdAt: string;
    };

export type NotificationList = {
  notifications: Notification[];
  nextCursor: string | null;
  unreadCount: number;
};

export type MyCommentCard = {
  id: string;
  snippet: string;
  kudosCount: number;
  insightfulCount: number;
  usefulCount: number;
  createdAt: string;
  editedAt: string | null;
  post: { id: string; title: string; type: 'question' | 'case_discussion' };
};

/** One row of the F4 matrix (EPIC-G §8). */
export type NotificationPreference = {
  type: 'reply' | 'thread_activity' | 'kudos_received' | 'verification_status_change' | 'weekly_digest';
  inApp: boolean;
  email: boolean;
  push: boolean;
  /** §6.1 — account-status email cannot be turned off; the toggle renders disabled. */
  emailLocked: boolean;
};

export type NotificationPreferences = {
  preferences: NotificationPreference[];
  /** What a phone needs in order to subscribe, or null where push is not set up. */
  pushKey: string | null;
};

async function apiGet<T>(path: string, token: string): Promise<T | null> {
  const res = await fetch(`${API_ORIGIN}/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Askapeer is temporarily unreachable (${res.status}).`);
  return (await res.json()) as T;
}

export async function fetchNotifications(
  token: string,
  cursor?: string,
): Promise<NotificationList> {
  const path = cursor ? `/notifications?cursor=${encodeURIComponent(cursor)}` : '/notifications';
  return (
    (await apiGet<NotificationList>(path, token)) ?? {
      notifications: [],
      nextCursor: null,
      unreadCount: 0,
    }
  );
}

/**
 * The tab badge. Its own endpoint, and deliberately failure-tolerant: this runs on every
 * app-shell render, and a badge is not worth taking the whole shell down for — an
 * unreachable API here means "no badge", not an error boundary over the entire app.
 */
export async function fetchUnreadCount(token: string): Promise<number> {
  try {
    const res = await apiGet<{ unreadCount: number }>('/notifications/unread-count', token);
    return res?.unreadCount ?? 0;
  } catch {
    return 0;
  }
}

export async function fetchNotificationPreferences(
  token: string,
): Promise<NotificationPreferences> {
  return (
    (await apiGet<NotificationPreferences>('/notification-preferences', token)) ?? {
      preferences: [],
      pushKey: null,
    }
  );
}

export async function fetchModerationNotice(
  actionId: string,
  token: string,
): Promise<ModerationNotice | null> {
  return apiGet<ModerationNotice>(`/me/moderation-notices/${actionId}`, token);
}

/**
 * My questions and my answers — the two halves of E2, fetched together.
 *
 * Two independent cursors, because they are two lists on one screen: paging your answers
 * must not reset your questions. They travel as `q` and `a` in the query string.
 */
export async function fetchMyContributions(
  token: string,
  cursors: { posts?: string; comments?: string } = {},
): Promise<{
  posts: PostCard[];
  comments: MyCommentCard[];
  postsCursor: string | null;
  commentsCursor: string | null;
}> {
  const path = (base: string, cursor?: string) =>
    cursor ? `${base}?cursor=${encodeURIComponent(cursor)}` : base;
  const [posts, comments] = await Promise.all([
    apiGet<{ posts: PostCard[]; nextCursor: string | null }>(path('/me/posts', cursors.posts), token),
    apiGet<{ comments: MyCommentCard[]; nextCursor: string | null }>(
      path('/me/comments', cursors.comments),
      token,
    ),
  ]);
  return {
    posts: posts?.posts ?? [],
    comments: comments?.comments ?? [],
    postsCursor: posts?.nextCursor ?? null,
    commentsCursor: comments?.nextCursor ?? null,
  };
}
