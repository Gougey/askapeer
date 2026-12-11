'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { disablePushAction, enablePushAction, testPushAction } from '../actions';
import { Switch } from './PreferenceRow';

type State = 'loading' | 'on' | 'off' | 'blocked' | 'needsInstall' | 'unsupported';

/**
 * Push on this phone: the switch that asks the browser's permission and registers the device.
 * The table below it says *what* a member is told about; this says *where*.
 *
 * ⚠️ **On an iPhone, push exists only in the app added to the home screen** (iOS 16.4+). In
 * Safari the feature is simply missing, so that case gets instructions instead of a switch.
 */
export function PushDevice({
  pushKey,
  subscribed,
}: {
  pushKey: string;
  /** The server's view. The browser's is checked too: either can lapse without the other. */
  subscribed: boolean;
}) {
  const t = useTranslations('settings.notifications.device');
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'failed' | 'testSent' | 'testFailed' | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        return isIos() && !isInstalled() ? 'needsInstall' : 'unsupported';
      }
      // Registered now rather than on the press: iOS allows the permission question only as the
      // direct result of a tap, so nothing slow may come between the two.
      const registration = await navigator.serviceWorker.register('/sw.js');
      if (Notification.permission === 'denied') return 'blocked';
      const sub = await registration.pushManager.getSubscription();
      return sub && subscribed && Notification.permission === 'granted' ? 'on' : 'off';
    })()
      .catch((): State => 'unsupported')
      .then((next) => {
        if (live) setState(next as State);
      });
    return () => {
      live = false;
    };
  }, [subscribed]);

  const turnOn = async () => {
    setBusy(true);
    setNote(null);
    try {
      // ⚠️ First, with nothing awaited before it. See above.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      const sub = (await subscribe(pushKey)).toJSON();
      const ok =
        sub.endpoint !== undefined &&
        sub.keys !== undefined &&
        (await enablePushAction({
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        }));
      setState(ok ? 'on' : 'off');
      if (!ok) setNote('failed');
    } catch {
      setState('off');
      setNote('failed');
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    setNote(null);
    try {
      await disablePushAction();
      const registration = await navigator.serviceWorker.ready;
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      setState('off');
    } catch {
      setNote('failed');
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    const sent = await testPushAction().catch(() => false);
    setNote(sent ? 'testSent' : 'testFailed');
    setBusy(false);
  };

  if (state === 'loading' || state === 'unsupported') {
    return (
      <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
        {t(state)}
      </p>
    );
  }

  if (state === 'needsInstall') {
    return (
      <div className="flex flex-col text-sm" style={{ gap: 'var(--space-2)' }}>
        <p>{t('needsInstall')}</p>
        <ol className="flex list-decimal flex-col gap-1 pl-5">
          <li>{t('install1')}</li>
          <li>{t('install2')}</li>
          <li>{t('install3')}</li>
        </ol>
      </div>
    );
  }

  return (
    <div className="flex flex-col" style={{ gap: 'var(--space-2)' }}>
      <div className="flex items-center justify-between" style={{ gap: 'var(--space-2)' }}>
        <span className="text-sm font-medium">{t('label')}</span>
        <Switch
          on={state === 'on'}
          disabled={busy || state === 'blocked'}
          label={t('label')}
          onToggle={state === 'on' ? turnOff : turnOn}
        />
      </div>
      <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
        {t(state === 'blocked' ? (isIos() ? 'blockedIos' : 'blocked') : 'privacy')}
      </p>
      {state === 'on' && (
        <button
          type="button"
          onClick={test}
          disabled={busy}
          className="min-h-11 self-start text-sm font-medium underline disabled:opacity-50"
          style={{ color: 'var(--color-accent)' }}
        >
          {t('test')}
        </button>
      )}
      <p
        className="text-sm"
        aria-live="polite"
        style={{ color: note === 'testSent' ? 'var(--color-ok)' : 'var(--color-bad)' }}
      >
        {note ? t(note) : ''}
      </p>
    </div>
  );
}

async function subscribe(pushKey: string): Promise<PushSubscription> {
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

function isIos(): boolean {
  // An iPad calls itself a Mac; the touch screen gives it away.
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}
