'use client';

import { useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

export type ResultsSort = 'relevance' | 'newest';

/**
 * The line above a set of results: how many there are, and the order they are in. One component
 * for Discussions and My Research, because the two screens are meant to match (Adrian and
 * Andrew, December 2026).
 *
 * Choosing an order applies at once, as a new URL, so Back undoes it like any other change.
 */
export function ResultsBar({
  count,
  note,
  sort,
  canRank,
  path,
  params,
  action,
}: {
  /**
   * "4 discussions found", already worded. Left out where the screen shows it under its heading
   * instead (My Research, December 2026), and then `action` takes its place on this line.
   */
  count?: string;
  /** Why these results are not quite what was typed, when they are not. */
  note?: string;
  /** Null hides the control: there is nothing to put in order. */
  sort: ResultsSort | null;
  /** Relevance ranks words, so it needs some. */
  canRank: boolean;
  path: string;
  /** The current search as a query string. */
  params: string;
  /** Something to do with these results, on the left of the line: My Research's alert switch. */
  action?: ReactNode;
}) {
  const t = useTranslations('search');
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const choose = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('sort', value);
    next.delete('cursor');
    startTransition(() => router.push(`${path}?${next.toString()}`));
  };

  return (
    <div className="flex flex-col" style={{ gap: 'var(--space-1)' }}>
      {/* Nothing to put on the line (no results to order, nothing to do): no empty row. */}
      {(count !== undefined || action || sort !== null) && (
        <div
          className="flex min-h-11 flex-wrap items-center justify-between"
          style={{ columnGap: 'var(--space-2)' }}
        >
          {count !== undefined ? (
            <p className="text-sm font-medium" aria-live="polite">
              {count}
            </p>
          ) : (
            // Laid out as part of this line: the action's own notes wrap below it (`basis-full`).
            action
          )}
          {sort !== null && (
            <label
              // `ml-auto` keeps it on the right when there is nothing on the left.
              className="ml-auto flex shrink-0 items-center text-sm"
              style={{ gap: 'var(--space-1)', color: 'var(--color-muted)' }}
            >
              <span>{t('sortLabel')}</span>
              <select
                value={sort}
                onChange={(event) => choose(event.target.value)}
                disabled={pending || !canRank}
                aria-busy={pending}
                className="min-h-11 text-base font-medium"
                style={{
                  color: 'var(--color-accent)',
                  background: 'transparent',
                }}
              >
                {canRank && <option value="relevance">{t('sortRelevance')}</option>}
                <option value="newest">{t('sortNewest')}</option>
              </select>
            </label>
          )}
        </div>
      )}
      {note && (
        <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
          {note}
        </p>
      )}
      {count !== undefined && action}
    </div>
  );
}
