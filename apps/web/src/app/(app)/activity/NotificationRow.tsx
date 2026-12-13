import { getFormatter, getTranslations } from 'next-intl/server';
import type { Notification } from '@/lib/notifications';
import { openNotificationAction } from './actions';

/**
 * §8.13 — a kudos row carries its award's icon (the book for Insightful, the lightbulb for
 * Useful) in that award's colour; a row from before kudos had two kinds keeps the old star.
 * Replies carry the discussion glyph.
 */
const GLYPH = {
  insightful:
    'M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5M12 6.5c2-1.5 5-2 9-1.5v13c-4-.5-7 0-9 1.5M12 6.5v13',
  useful:
    'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.8.6 1.1 1.4 1.1 2.2V17h5v-1c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z',
  reply:
    'M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-4-.9L3 21l1.9-4.5A8.4 8.4 0 0 1 3 11.5a8.5 8.5 0 0 1 9-8.4 8.5 8.5 0 0 1 9 8.4z',
  kudos: 'M12 2l2.9 6.3 6.9.6-5.2 4.5 1.6 6.7L12 17.3 5.8 20.6l1.6-6.7L2.2 8.9l6.9-.6z',
  status: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 5h2v6h-2zm0 8h2v2h-2z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
} as const;

/** Research, showing one saved search's results, newest first. */
function searchHref(search: { query: string; evidence: string | null }): string {
  const params = new URLSearchParams({ f: '1', sort: 'newest' });
  if (search.query) params.set('q', search.query);
  if (search.evidence) params.set('evidence', search.evidence);
  return `/feed?${params}`;
}

/**
 * Where the row leads, and how it is dressed. A null `href` means the row has nowhere
 * useful to go and only marks itself read.
 */
function present(n: Notification): {
  href: string | null;
  glyph: string;
  tint: string;
  ink: string;
  filled: boolean;
} {
  if (n.type === 'kudos_received') {
    return {
      /*
       * Kudos goes nowhere, deliberately.
       *
       * Opening the thread was the obvious default and the wrong one: kudos is
       * pseudonymous by design, so there is no actor to go and look at, and the row
       * already names the post below. Everything the notification has to say fits in the
       * row, so navigating away from the inbox costs a member their place in it and
       * returns nothing. Tapping marks it read, which is the only thing left to do with it.
       */
      href: null,
      ...(n.payload.kind
        ? {
            glyph: GLYPH[n.payload.kind],
            tint: `var(--color-${n.payload.kind}-tint)`,
            ink: `var(--color-${n.payload.kind})`,
            filled: false,
          }
        : { glyph: GLYPH.kudos, tint: 'var(--color-kudos-tint)', ink: 'var(--color-kudos)', filled: true }),
    };
  }
  if (n.type === 'weekly_digest') {
    // The weekly saved-search alert opens the first search with new papers; the row lists
    // the rest, and each is in Settings › Notifications.
    const first = n.payload.searches[0];
    return {
      href: first ? searchHref(first) : '/feed',
      glyph: GLYPH.bell,
      tint: 'var(--color-navy-tint)',
      ink: 'var(--color-accent)',
      filled: false,
    };
  }
  if (n.type === 'reply' || n.type === 'thread_activity') {
    // Same glyph and the same destination for both: a reply to you and movement on a
    // thread you follow are the same kind of event to a reader — the copy is what says
    // which, and the urgency difference lives in the preferences, not the icon.
    return {
      href: `/discussions/${n.payload.postId}`,
      glyph: GLYPH.reply,
      tint: 'var(--color-navy-tint)',
      ink: 'var(--color-accent)',
      filled: false,
    };
  }
  // An account-status notice. A verification decision belongs on the holding page, which
  // is what explains a verification state; a moderation notice opens its own detail screen
  // (E4), added later — so the comment that used to sit here saying no such screen existed
  // was describing a world that no longer holds.
  const moderation = n.payload.event !== 'verification';
  const severe = n.payload.event === 'suspended' || n.payload.event === 'expelled';
  return {
    // A moderation notice opens the action behind it — what was reported, under what
    // category, and what the moderator decided. Without that a warning tells a member
    // they did something wrong but not what, which is not much of a warning. Notices
    // written before the payload carried an actionId have nowhere to go, so they stay put.
    href: moderation
      ? n.payload.actionId
        ? `/activity/notices/${n.payload.actionId}`
        : null
      : '/status',
    glyph: GLYPH.status,
    tint: moderation ? 'var(--color-navy-tint)' : 'var(--color-verify-tint)',
    // Severity is carried by the words (§9.2); the icon only reinforces it.
    ink: severe ? 'var(--color-danger)' : moderation ? 'var(--color-accent)' : 'var(--color-verify-text)',
    filled: true,
  };
}

/** Which line of copy an account notice gets — the `event` discriminator exists for
 *  exactly this, and matches what the email for the same event says. */
const NOTICE_KEY = {
  warned: 'warned',
  content_removed: 'contentRemoved',
  correction_requested: 'correctionRequested',
  suspended: 'suspended',
  expelled: 'expelled',
  handle_renamed: 'handleRenamed',
  verification: 'statusChanged',
} as const;

/**
 * One row of the inbox (screen E1, style guide §8.13): circular tinted icon, text with
 * the handle in 700, timestamp. An unread row takes a navy-tint background.
 *
 * The whole row is a form submit, not a link, because opening a notification has to mark
 * it read as well as navigate — and doing that in a server action means it still works
 * with JavaScript off, and the read commits before the navigation rather than racing it.
 */
export async function NotificationRow({ notification }: { notification: Notification }) {
  const t = await getTranslations('activity.rows');
  const tf = await getTranslations('feed');
  const format = await getFormatter();
  const { href, glyph, tint, ink, filled } = present(notification);
  const unread = notification.readAt === null;

  return (
    <li>
      <form action={openNotificationAction.bind(null, notification.id, href)}>
        <button
          type="submit"
          className="flex w-full items-start text-left"
          style={{
            gap: 'var(--space-3)',
            padding: 'var(--space-3)',
            borderRadius: 'var(--radius-medium)',
            background: unread ? 'var(--color-navy-tint)' : 'transparent',
          }}
        >
          <span
            aria-hidden
            className="flex shrink-0 items-center justify-center"
            style={{
              width: 36,
              height: 36,
              borderRadius: 'var(--radius-pill)',
              background: tint,
              color: ink,
            }}
          >
            <svg
              viewBox="0 0 24 24"
              className="size-[18px]"
              fill={filled ? 'currentColor' : 'none'}
              stroke={filled ? 'none' : 'currentColor'}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={glyph} />
            </svg>
          </span>

          <span className="flex min-w-0 flex-1 flex-col" style={{ gap: 2 }}>
            <span className="text-sm">
              {notification.type === 'reply' && (
                <>
                  <span className="font-bold">{notification.payload.actorHandleName}</span>{' '}
                  {t('replied')}
                </>
              )}
              {notification.type === 'thread_activity' &&
                t('threadActivity', {
                  count: notification.payload.count,
                  title: notification.payload.postTitle,
                })}
              {notification.type === 'kudos_received' &&
                t(
                  notification.payload.kind
                    ? `${notification.payload.targetType === 'post' ? 'kudosOnPost' : 'kudosOnComment'}_${notification.payload.kind}`
                    : notification.payload.targetType === 'post'
                      ? 'kudosOnPost'
                      : 'kudosOnComment',
                )}
              {notification.type === 'weekly_digest' &&
                t('savedSearchDigest')}
              {notification.type === 'verification_status_change' &&
                t(NOTICE_KEY[notification.payload.event] ?? 'statusChanged', {
                  handle: notification.payload.newHandleName ?? '',
                })}
            </span>

            {/* The thread this concerns, under the headline. `thread_activity` is excluded
                because its own copy already names the thread — carrying it here as well
                printed the title twice, once in full and once truncated. */}
            {(notification.type === 'reply' || notification.type === 'kudos_received') && (
              <span className="truncate text-sm" style={{ color: 'var(--color-muted)' }}>
                {notification.payload.postTitle}
              </span>
            )}

            {/* Which searches, and how many each, named as Settings names them. */}
            {notification.type === 'weekly_digest' &&
              notification.payload.searches.map((search) => (
                <span
                  key={`${search.query}|${search.evidence ?? ''}`}
                  className="truncate text-sm"
                  style={{ color: 'var(--color-muted)' }}
                >
                  {t('savedSearchLine', {
                    name: [
                      search.query ? `“${search.query}”` : null,
                      search.evidence ? tf(`evidence.${search.evidence}`) : null,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                    count: search.count,
                  })}
                </span>
              ))}

            {/* The moderator's reason. Not truncated: this is the substance of the
                notice, and a member told they were actioned without being told why has
                not really been told. */}
            {notification.type === 'verification_status_change' && notification.payload.reason && (
              <span className="text-sm" style={{ color: 'var(--color-muted)' }}>
                {t('reason', { reason: notification.payload.reason })}
              </span>
            )}

            <span className="text-xs" style={{ color: 'var(--color-faint)' }}>
              {format.relativeTime(new Date(notification.createdAt))}
            </span>
          </span>

          {/* §8.7 — the unread dot. Colour alone can never carry meaning (§9.2), so the
              state is also announced in text for anyone not seeing the dot. */}
          {unread && (
            <>
              <span
                aria-hidden
                className="mt-1.5 shrink-0"
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 'var(--radius-pill)',
                  background: 'var(--color-danger)',
                }}
              />
              <span className="sr-only">{t('unread')}</span>
            </>
          )}
        </button>
      </form>
    </li>
  );
}
