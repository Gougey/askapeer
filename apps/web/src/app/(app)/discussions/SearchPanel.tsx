'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SearchSummary } from '@/components/SearchSummary';

/**
 * The Discussions search panel, built to match the one on My Research.
 *
 * **One box.** Type and tags were controls of their own until December 2026, when Adrian and
 * Andrew took them out: the keyword now searches tags, and the headings above them, as well as
 * the text (see the API's `SearchService`). The order is chosen on the results, not here.
 *
 * Apply is a GET form, so a search is a real URL that can be bookmarked, sent to a colleague and
 * undone by the back button.
 *
 * ⚠️ **Two differences from My Research, each deliberate.** It stays shut until asked, because
 * this page has a list to show, where My Research is blank until asked. And nothing is
 * remembered: reapplying the last search on returning would replace the list of what is new
 * with an old question.
 */
export function SearchPanel({ query, open }: { query: string; open: boolean }) {
  const t = useTranslations('search');
  const [q, setQ] = useState(query);

  // See `FilterPanel`: a real form submission keeps the old page up while the new one loads,
  // and going back restores a frozen page mid-submit, with its button still spinning.
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setSubmitting(false);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  return (
    <details
      open={open}
      className="group border"
      style={{ borderColor: 'var(--color-border)', borderRadius: 'var(--radius)' }}
    >
      <SearchSummary criteria={query} />

      <div className="filter-panel">
        <form
          action="/discussions"
          method="get"
          className="flex flex-col px-3 pb-3"
          style={{ gap: 'var(--space-3)' }}
          // An empty field stays out of the URL: disabled controls are not submitted.
          onSubmit={(event) => {
            setSubmitting(true);
            const field = event.currentTarget.elements.namedItem('q') as HTMLInputElement;
            if (field.value.trim() !== '') return;
            field.disabled = true;
            setTimeout(() => {
              field.disabled = false;
            }, 0);
          }}
        >
          <label className="flex flex-col" style={{ gap: 'var(--space-1)' }}>
            <span className="text-sm font-medium">{t('keywordLabel')}</span>
            <input
              name="q"
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder={t('keywordPlaceholder')}
              maxLength={200}
              autoCapitalize="none"
              autoCorrect="off"
              className="border px-3 py-2"
              style={{
                background: 'var(--color-surface)',
                borderColor: 'var(--color-border)',
                borderRadius: 'var(--radius)',
              }}
            />
          </label>

          <div className="flex" style={{ gap: 'var(--space-2)' }}>
            {/* Clear empties the box where it stands and does not navigate, as on My Research. */}
            <button
              type="button"
              onClick={() => setQ('')}
              className="flex-1 border px-3 py-2 text-center text-sm font-medium"
              style={{ borderColor: 'var(--color-border-strong)', borderRadius: 'var(--radius)' }}
            >
              {t('clear')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-3 py-2 text-sm font-medium text-white disabled:opacity-80"
              style={{ background: 'var(--color-accent)', borderRadius: 'var(--radius)' }}
            >
              {submitting ? (
                <span
                  className="inline-flex items-center justify-center"
                  style={{ gap: 'var(--space-2)' }}
                  role="status"
                >
                  <span className="spinner" aria-hidden="true" />
                  {t('searching')}
                </span>
              ) : (
                t('apply')
              )}
            </button>
          </div>
        </form>
      </div>
    </details>
  );
}
