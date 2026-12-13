import type { NotificationPayload, ReplyPayload } from '../notification-payloads';

/**
 * The two rules push has to keep, as pure functions so `npm run verify:push -w apps/api` can
 * pin them: what may appear on a lock screen, and where the server may send.
 */

export type PushMessage = { title: string; body: string; url: string; tag: string };

/**
 * What a phone shows. ⚠️ **Never a title, a handle or any of a post's text**: this appears on a
 * locked phone, beside whoever is holding it, and the post may be a clinical case. So the copy
 * comes from the *type* alone, and the only thing taken from the payload is where to go.
 */
export function pushMessage(type: string, payload: NotificationPayload): PushMessage {
  const postId = 'postId' in payload ? payload.postId : null;
  const url = postId ? `/discussions/${postId}` : '/activity';
  return {
    title: 'AskaPeer',
    body: bodyFor(type, payload),
    url,
    // A second notice about the same thing replaces the first rather than stacking under it.
    tag: `${type}:${postId ?? 'account'}`,
  };
}

function bodyFor(type: string, payload: NotificationPayload): string {
  switch (type) {
    case 'reply':
      return (payload as ReplyPayload).to === 'answer'
        ? 'New reply to your answer'
        : 'New answer to your question';
    case 'thread_activity':
      return 'New activity in a discussion you follow';
    case 'kudos_received':
      return 'You received an award';
    case 'verification_status_change':
      return 'There is an update about your account';
    case 'weekly_digest':
      // Never the search words: they say what a clinician is treating.
      return 'New papers for your saved searches';
    default:
      return 'You have a new notification';
  }
}

const PUSH_HOSTS = [
  'fcm.googleapis.com', // Chrome, and Android
  'jmt17.google.com', // Chrome, its other address
];
const PUSH_HOST_SUFFIXES = [
  '.push.apple.com', // iPhone and Safari
  '.push.services.mozilla.com', // Firefox
  '.notify.windows.com', // Edge
];

/**
 * ⚠️ **Is this a real push service?** A subscription's endpoint is a URL the member's browser
 * hands us and our server then posts to, so unchecked it would let a member point our server
 * at anything it can reach, including the private network.
 */
export function isPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username || url.password) return false;
  return (
    PUSH_HOSTS.includes(url.hostname) || PUSH_HOST_SUFFIXES.some((s) => url.hostname.endsWith(s))
  );
}
