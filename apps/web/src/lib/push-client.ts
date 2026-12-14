/**
 * Browser-side push helpers, shared by the Settings switch (`PushDevice`) and the one-off
 * prompt (`PushPrompt`). Client-only: everything here touches `navigator` or `window`.
 */

/** Can this browser do Web Push at all? False in iPhone Safari outside the home-screen app. */
export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function subscribe(pushKey: string): Promise<PushSubscription> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: toBytes(pushKey) };
  try {
    return await pushManager.subscribe(options);
  } catch (error) {
    // Subscribed already, under a key we no longer use. Start again with this one.
    const old = await pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  }
}

/** The key as bytes: Safari does not take it as text. */
function toBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const text = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const bytes = new Uint8Array(new ArrayBuffer(text.length));
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return bytes;
}

export function isIos(): boolean {
  // An iPad calls itself a Mac; the touch screen gives it away.
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

export function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

/** Ask the one-off prompt to appear, if it still may on this phone (see `PushPrompt`). */
export function requestPushPrompt(reason: 'posted' | 'followed'): void {
  window.dispatchEvent(new CustomEvent(PUSH_PROMPT_EVENT, { detail: reason }));
}

export const PUSH_PROMPT_EVENT = 'askapeer:push-prompt';
