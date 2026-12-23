'use client';

import { useId, useLayoutEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

/**
 * A list card's two halves: the heading, always shown, and the details behind the arrow
 * (pilot feedback, December 2026). Closed by default, so far more titles fit on a phone.
 * A card can also have a `footer`, always shown, which the details open above.
 *
 * The card opens its page through a link stretched over the whole of it, so the arrow needs
 * `relative z-10` to sit above that layer; without it every press would open the page.
 *
 * What was opened is remembered for the visit. Opening a page and coming back would otherwise
 * find the card shut and the list moved up under the reader.
 */
export function CardDetails({
  id,
  label,
  heading,
  footer,
  children,
}: {
  /** Unique across both lists: posts and articles share the one store. */
  id: string;
  /** The title, so a screen reader hears which card the arrow belongs to. */
  label: string;
  heading: ReactNode;
  /** Shown whether the card is open or closed. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations('cards');
  const panelId = useId();
  const key = `ap:card:${id}`;
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    try {
      if (sessionStorage.getItem(key)) setOpen(true);
    } catch {
      // Storage can be blocked; the card simply starts closed.
    }
  }, [key]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      if (next) sessionStorage.setItem(key, '1');
      else sessionStorage.removeItem(key);
    } catch {
      // As above.
    }
  };

  return (
    <>
      <div className="flex items-start" style={{ gap: 'var(--space-2)' }}>
        <h2 className="flex min-w-0 flex-1 items-start gap-2 font-medium">{heading}</h2>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t(open ? 'hideDetails' : 'showDetails', { title: label })}
          // 24px to look at, 44px to press (style guide §9).
          className="relative z-10 flex size-6 shrink-0 items-center justify-center before:absolute before:-inset-2.5 before:content-['']"
          style={{ color: 'var(--color-accent)' }}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className={`size-5 ${open ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
      <div
        id={panelId}
        className={open ? 'flex flex-col' : 'hidden'}
        style={{ gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}
      >
        {children}
      </div>
      {footer && <div style={{ marginTop: 'var(--space-2)' }}>{footer}</div>}
    </>
  );
}
