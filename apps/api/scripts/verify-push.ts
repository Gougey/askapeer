/**
 * What push may say, and where it may be sent. `npm run verify:push -w apps/api`.
 *
 * Both are rules a later edit could break without anything looking wrong: copy that quotes a
 * case onto a lock screen still reads well, and a loosened host check still delivers.
 */
import { LIVE_NOTIFICATION_TYPES } from '../src/notifications/notification-payloads';
import { isPushEndpoint, pushMessage } from '../src/notifications/push/push-policy';

let failures = 0;
function check(name: string, ok: boolean): void {
  if (!ok) failures += 1;
  console[ok ? 'log' : 'error'](`${ok ? 'pass' : 'FAIL'}  ${name}`);
}

// Every field a payload can carry text in, each with a marker that must not come out.
const payload = {
  postId: '11111111-2222-5333-8444-555555555555',
  postTitle: 'SECRET title',
  snippet: 'SECRET snippet',
  actorHandleName: 'SECRET_handle',
  newHandleName: 'SECRET_handle',
  reason: 'SECRET reason',
  event: 'warned',
  status: 'SECRET status',
  commentId: 'SECRET',
  lastCommentId: 'SECRET',
  count: 3,
  targetType: 'comment',
  kind: 'useful',
  // The weekly saved-search alert: the search words say what a clinician treats.
  searches: [{ query: 'SECRET query', evidence: null, count: 2, papers: [{ id: 'x', title: 'SECRET paper' }] }],
  total: 2,
} as never;

for (const type of [...LIVE_NOTIFICATION_TYPES, 'a_type_added_later']) {
  const text = JSON.stringify(pushMessage(type, payload));
  check(`${type}: nothing from the discussion reaches a lock screen`, !/secret/i.test(text));
  check(`${type}: opens a page in the app`, pushMessage(type, payload).url.startsWith('/'));
}

for (const url of [
  'https://web.push.apple.com/abc',
  'https://fcm.googleapis.com/fcm/send/abc',
  'https://updates.push.services.mozilla.com/wpush/v2/abc',
  'https://wns2-par02p.notify.windows.com/w/?token=abc',
]) check(`allowed: ${new URL(url).hostname}`, isPushEndpoint(url));

for (const url of [
  'http://web.push.apple.com/abc',
  'https://localhost/x',
  'https://askapeer-db.internal:5432/x',
  'https://[fdaa:4c:e45f::2]/x',
  'https://169.254.169.254/latest',
  'https://push.apple.com.evil.example/x',
  'https://evilpush.apple.com/x',
  'https://web.push.apple.com:6379/x',
  'https://web.push.apple.com@evil.example/x',
  'not a url',
]) check(`refused: ${url}`, !isPushEndpoint(url));

if (failures > 0) {
  console.error(`\n${failures} push check(s) failed`);
  process.exit(1);
}
console.log('\nall push checks passed');
