'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { addAlertAction, removeAlertAction } from './actions';

const BELL = 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0';

/**
 * "Get alerts" / "Alerts on" for the search on screen (Adrian, 13 December 2026).
 *
 * **A switch, never disabled.** It always describes the search currently shown: change the
 * criteria and the page re-renders with that search's state, so going back to a saved search
 * shows "Alerts on" again. Turning alerts off offers Undo for a few seconds, for a mis-tap.
 *
 * Not optimistic, unlike the save star: the sixth search is refused, and the button must not
 * claim "Alerts on" for a search that was not saved.
 */
export function AlertToggle({
  q,
  evidence,
  initialAlertId,
}: {
  q?: string;
  evidence?: string;
  initialAlertId: string | null;
}) {
  const t = useTranslations('feed.alerts');
  const [alertId, setAlertId] = useState(initialAlertId);
  const [note, setNote] = useState<'on' | 'off' | null>(null);
  const [error, setError] = useState<{ text: string; limit: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const turnOn = () =>
    startTransition(async () => {
      setError(null);
      const result = await addAlertAction(q, evidence);
      if (result.alertId) {
        setAlertId(result.alertId);
        setNote('on');
      } else {
        setNote(null);
        setError({ text: result.error ?? t('failed'), limit: Boolean(result.limit) });
      }
    });

  const turnOff = () => {
    if (!alertId) return;
    const id = alertId;
    startTransition(async () => {
      setError(null);
      const result = await removeAlertAction(id);
      if (result.ok) {
        setAlertId(null);
        setNote('off');
      } else {
        setError({ text: t('failed'), limit: false });
      }
    });
  };

  // Undo is offered for a few seconds, then the line goes.
  useEffect(() => {
    if (note !== 'off') return;
    const timer = setTimeout(() => setNote(null), 8000);
    return () => clearTimeout(timer);
  }, [note]);

  const on = alertId !== null;

  return (
    <div className="flex flex-col" style={{ gap: 'var(--space-1)' }}>
      <button
        type="button"
        onClick={on ? turnOff : turnOn}
        disabled={pending}
        aria-pressed={on}
        aria-busy={pending}
        className="flex min-h-11 items-center self-start border px-3 text-sm font-medium"
        style={{
          gap: 'var(--space-1)',
          borderRadius: 'var(--radius-pill)',
          color: 'var(--color-accent)',
          borderColor: on ? 'var(--color-accent)' : 'var(--color-border-strong)',
          background: on ? 'var(--color-navy-tint)' : 'transparent',
        }}
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-4"
          fill={on ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={BELL} />
        </svg>
        {on ? t('on') : t('get')}
      </button>

      <p
        className={note ? 'text-sm' : 'sr-only'}
        role="status"
        aria-live="polite"
        style={{ color: 'var(--color-muted)' }}
      >
        {note === 'on' && (
          <>
            {t('onNote')}{' '}
            <Link href="/settings/notifications#alerts" style={{ color: 'var(--color-accent)' }}>
              {t('manage')}
            </Link>
          </>
        )}
        {note === 'off' && (
          <>
            {t('offNote')}{' '}
            <button
              type="button"
              onClick={turnOn}
              disabled={pending}
              className="font-medium underline"
              style={{ color: 'var(--color-accent)' }}
            >
              {t('undo')}
            </button>
          </>
        )}
      </p>
      {error && (
        <p className="text-sm" role="alert" style={{ color: 'var(--color-bad)' }}>
          {error.text}{' '}
          {error.limit && (
            <Link href="/settings/notifications#alerts" style={{ color: 'var(--color-accent)' }}>
              {t('openSettings')}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
