'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { enablePushAction, pushKeyAction } from '@/app/(app)/settings/actions';
import { PUSH_PROMPT_EVENT, pushSupported, subscribe } from '@/lib/push-client';

/** Set once the prompt has been shown on this phone. It is never shown again. */
const ASKED_KEY = 'ap:push-asked';

type Reason = 'posted' | 'followed';

/**
 * The one-off offer of push notifications (step 2, agreed with Adrian on 14 December 2026).
 *
 * **Once per phone, ever.** It appears the first time someone posts a question or case, or
 * follows a discussion, on this phone, after that has succeeded. "Not now" means never again
 * here; Settings › Notifications is where push is turned on later. It is per phone because push
 * is, and remembered on the phone, so no database change was needed.
 *
 * It does not appear where it could not help or has already been answered: push already on,
 * notifications blocked or allowed before (the browser's permission is no longer "default"),
 * a browser without push, and iPhone Safari outside the home-screen app.
 *
 * Mounted once in the app shell. Following asks for it with an event; posting lands on
 * `/discussions?posted=1`, which this reads and then removes from the address.
 */
export function PushPrompt() {
  const t = useTranslations('pushPrompt');
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [reason, setReason] = useState<Reason | null>(null);
  const [pushKey, setPushKey] = useState<string | null>(null);
  const [state, setState] = useState<'asking' | 'busy' | 'done' | 'failed'>('asking');
  const checking = useRef(false);

  const consider = useCallback(async (why: Reason) => {
    if (checking.current) return;
    checking.current = true;
    try {
      if (localStorage.getItem(ASKED_KEY)) return;
      if (!pushSupported() || Notification.permission !== 'default') return;
      const registration = await navigator.serviceWorker.register('/sw.js');
      if (await registration.pushManager.getSubscription()) return;
      const key = await pushKeyAction().catch(() => null);
      if (!key) return;
      localStorage.setItem(ASKED_KEY, new Date().toISOString());
      setPushKey(key);
      setReason(why);
    } catch {
      // Anything unexpected means no prompt, never a broken page.
    } finally {
      checking.current = false;
    }
  }, []);

  // Posting a question or case lands here with ?posted=1.
  useEffect(() => {
    if (params.get('posted') !== '1') return;
    const rest = new URLSearchParams(params);
    rest.delete('posted');
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
    void consider('posted');
  }, [params, pathname, router, consider]);

  // Following a discussion asks by event.
  useEffect(() => {
    const listener = (event: Event) => void consider((event as CustomEvent<Reason>).detail);
    window.addEventListener(PUSH_PROMPT_EVENT, listener);
    return () => window.removeEventListener(PUSH_PROMPT_EVENT, listener);
  }, [consider]);

  // The confirmation goes by itself.
  useEffect(() => {
    if (state !== 'done') return;
    const timer = setTimeout(() => setReason(null), 4000);
    return () => clearTimeout(timer);
  }, [state]);

  if (!reason || !pushKey) return null;

  const turnOn = async () => {
    setState('busy');
    try {
      // ⚠️ First, with nothing awaited before it: iOS allows the question only as the direct
      // result of a tap.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setReason(null);
        return;
      }
      const sub = (await subscribe(pushKey)).toJSON();
      const ok =
        sub.endpoint !== undefined &&
        sub.keys !== undefined &&
        (await enablePushAction({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth }));
      setState(ok ? 'done' : 'failed');
    } catch {
      setState('failed');
    }
  };

  return (
    <div
      role="dialog"
      aria-labelledby="push-prompt-title"
      className="fixed inset-x-0 z-40 mx-auto"
      style={{
        maxWidth: 'var(--container-max)',
        bottom: 'calc(var(--nav-h) + env(safe-area-inset-bottom))',
        padding: 'var(--space-3)',
      }}
    >
      <div
        className="flex flex-col border"
        style={{
          gap: 'var(--space-2)',
          padding: 'var(--space-4)',
          background: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {state === 'done' ? (
          <p id="push-prompt-title" className="text-sm font-medium" role="status">
            {t('done')}
          </p>
        ) : (
          <>
            <p id="push-prompt-title" className="text-base font-semibold">
              {t(reason === 'posted' ? 'titlePosted' : 'titleFollowed')}
            </p>
            <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
              {t('body')}
            </p>
            {state === 'failed' && (
              <p className="text-sm" role="alert" style={{ color: 'var(--color-bad)' }}>
                {t('failed')}
              </p>
            )}
            <div className="flex justify-end" style={{ gap: 'var(--space-2)' }}>
              <button
                type="button"
                onClick={() => setReason(null)}
                className="min-h-11 px-3 text-sm font-medium"
                style={{ color: 'var(--color-muted)' }}
              >
                {t('notNow')}
              </button>
              <button
                type="button"
                onClick={turnOn}
                disabled={state === 'busy'}
                aria-busy={state === 'busy'}
                className="min-h-11 px-4 text-sm font-medium text-white disabled:opacity-80"
                style={{ background: 'var(--color-accent)', borderRadius: 'var(--radius)' }}
              >
                {t('turnOn')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
