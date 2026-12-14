'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { API_ORIGIN } from '@/lib/api';
import { fetchNotificationPreferences, type NotificationPreference } from '@/lib/notifications';
import { forgetPush, PUSH_COOKIE, rememberPush } from '@/lib/push-cookie';
import { cookies } from 'next/headers';
import { ACCESS_COOKIE, getAccessToken, REFRESH_COOKIE } from '@/lib/session';

export type PreferenceUpdate = Pick<NotificationPreference, 'type' | 'inApp' | 'email' | 'push'>;

/**
 * Set one notification type's three channels (EPIC-G §8).
 *
 * The whole triple goes every time, matching the API's PUT semantics — the screen always
 * knows all three values, and a partial update would need a merge rule that nothing
 * wants.
 *
 * The API rejects disabling the account-status email (§6.1), and the database rejects it
 * underneath that. The UI renders the toggle disabled so it should never come to either,
 * but a rejection here is a real answer rather than a bug: it means the client tried
 * something the policy forbids, and it must not be swallowed.
 */
export async function setNotificationPreferenceAction(update: PreferenceUpdate): Promise<void> {
  const token = await getAccessToken();
  if (!token) redirect('/');

  const res = await fetch(`${API_ORIGIN}/v1/notification-preferences`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      type: update.type,
      inAppEnabled: update.inApp,
      emailEnabled: update.email,
      pushEnabled: update.push,
    }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Could not save that preference (${res.status}).`);
  revalidatePath('/settings/notifications');
}

/**
 * The key a phone needs to subscribe, or null where push is not set up. Fetched only when the
 * one-off prompt is about to appear, so no page pays for it on every visit.
 */
export async function pushKeyAction(): Promise<string | null> {
  const token = await getAccessToken();
  if (!token) return null;
  return (await fetchNotificationPreferences(token)).pushKey;
}

/** Register this device for push. Answers whether it worked, for the switch to show. */
export async function enablePushAction(sub: {
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;
  try {
    const res = await fetch(`${API_ORIGIN}/v1/push/subscriptions`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }),
      cache: 'no-store',
    });
    if (!res.ok) return false;
    await rememberPush(((await res.json()) as { id: string }).id);
    return true;
  } catch {
    return false;
  }
}

export async function disablePushAction(): Promise<void> {
  await forgetPush();
}

/** Send a test notification to this device, and no other. */
export async function testPushAction(): Promise<boolean> {
  const token = await getAccessToken();
  const id = (await cookies()).get(PUSH_COOKIE)?.value;
  if (!token || !id) return false;
  try {
    const res = await fetch(
      `${API_ORIGIN}/v1/push/subscriptions/${encodeURIComponent(id)}/test`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    return res.ok && ((await res.json()) as { sent: boolean }).sent;
  } catch {
    return false;
  }
}

/**
 * Sign out on every device, not just this one.
 *
 * The control that was missing while a session slid for 30 days: a lost phone with the app
 * installed stays signed in indefinitely, and on a network where the handle *is* the
 * identity, whoever holds it can post as you. The only previous remedy was asking a
 * moderator to suspend the handle, which punishes the person who was robbed.
 *
 * Revoking every refresh token stops sessions being renewed; an access token already in
 * flight survives until it expires, the same ~15-minute boundary suspension accepts. This
 * device's cookies are cleared here too, so the member sees it take effect rather than
 * being told it did.
 */
export async function signOutEverywhereAction(): Promise<void> {
  const token = await getAccessToken();
  if (!token) redirect('/');

  await fetch(`${API_ORIGIN}/v1/auth/sign-out-all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  const jar = await cookies();
  jar.delete(PUSH_COOKIE); // the API has already ended every device's subscription
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  redirect('/');
}
