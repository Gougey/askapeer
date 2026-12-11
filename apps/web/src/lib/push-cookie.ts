import { cookies } from 'next/headers';
import { API_ORIGIN } from './api';
import { getAccessToken } from './session';

/**
 * Which push subscription this device is. Kept in a cookie so that signing out, which happens on
 * the server, can end it: a phone that has signed out must not go on hearing about discussions.
 */
export const PUSH_COOKIE = 'ap_push';

export async function rememberPush(id: string): Promise<void> {
  (await cookies()).set(PUSH_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
}

/** End this device's subscription. Never throws: it must not stop anyone signing out. */
export async function forgetPush(): Promise<void> {
  const jar = await cookies();
  const id = jar.get(PUSH_COOKIE)?.value;
  if (!id) return;
  const token = await getAccessToken();
  if (token) {
    await fetch(`${API_ORIGIN}/v1/push/subscriptions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    }).catch(() => undefined);
  }
  jar.delete(PUSH_COOKIE);
}

/** Is this device still subscribed, for whoever is signed in on it? */
export async function pushSubscribed(token: string): Promise<boolean> {
  const id = (await cookies()).get(PUSH_COOKIE)?.value;
  if (!id) return false;
  try {
    const res = await fetch(`${API_ORIGIN}/v1/push/subscriptions/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    return res.ok && ((await res.json()) as { subscribed: boolean }).subscribed;
  } catch {
    return false;
  }
}
