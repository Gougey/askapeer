'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { addAlertAction, removeAlertAction } from './actions';

const BELL = 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0';

/**
 * "Get alerts" / "Alerts on" for the search on screen (Adrian, 13 December 2026).
 *
 * **A switch, never disabled.** It always describes the search currently shown: change the
 * criteria and the page re-renders with that search's state, so going back to a saved search
 * shows "Alerts on" again. Just the bell and the words, beside Sort by: Adrian found a pill,
 * and an "Alerts off · Undo" line, cluttered the results line (December 2026).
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
  const [note, setNote] = useState(false);
  const [error, setError] = useState<{ text: string; limit: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const turnOn = () =>
    startTransition(async () => {
      setError(null);
      const result = await addAlertAction(q, evidence);
      if (result.alertId) {
        setAlertId(result.alertId);
        setNote(true);
      } else {
        setNote(false);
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
        setNote(false);
      } else {
        setError({ text: t('failed'), limit: false });
      }
    });
  };

  const on = alertId !== null;

  return (
    // `contents`: the button sits on the results line beside Sort by, and the notes below take
    // a line of their own (`basis-full order-last`) instead of squeezing in beside it.
    <div className="contents">
      <button
        type="button"
        onClick={on ? turnOff : turnOn}
        disabled={pending}
        aria-pressed={on}
        aria-busy={pending}
        className="flex min-h-11 items-center self-start text-sm font-medium"
        style={{ gap: 'var(--space-1)', color: 'var(--color-accent)' }}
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
        className={note ? 'order-last basis-full text-sm' : 'sr-only'}
        role="status"
        aria-live="polite"
        style={{ color: 'var(--color-muted)' }}
      >
        {note && (
          <>
            {t('onNote')}{' '}
            <Link href="/settings/notifications#alerts" style={{ color: 'var(--color-accent)' }}>
              {t('manage')}
            </Link>
          </>
        )}
      </p>
      {error && (
        <p className="order-last basis-full text-sm" role="alert" style={{ color: 'var(--color-bad)' }}>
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
