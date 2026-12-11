'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { EVIDENCE_TYPES } from '@/lib/evidence';
import { SearchSummary } from '@/components/SearchSummary';
import type { FeedFilters } from '@/lib/research-feed';

/** Relative, never a pair of dates: an absolute range saved as a setting is wrong next year. */
const PERIODS = [1, 5, 10, 15] as const;

/**
 * What Clear returns the panel to: no keyword, any type, any time.
 *
 * ⚠️ **Clear resets the controls; it does not navigate.** It used to be a link back to
 * `/feed`, which looked broken the moment the panel began remembering the last criteria used
 * — you pressed Clear, the page reloaded, and your previous keyword came straight back,
 * because an unasked visit is exactly when the remembered criteria are applied. Emptying the
 * fields where they stand is what the button was always taken to mean.
 */
const BLANK = { q: '', evidence: '', years: '' };

/**
 * The My Research criteria panel.
 *
 * **A panel, not a modal**, and the only thing that decides what this screen shows. It slides
 * down in place above the results it changes; Apply is a navigation, so a set of criteria is a
 * real URL — bookmarkable, sendable to a colleague, and undone by the back button — and the
 * page around it stays a server component with no client copy of the results to drift.
 *
 * ⚠️ **There is no clinical-areas row any more.** The panel used to carry a tag picker that
 * overrode the member's stored interests for a view, and saving wrote those tags back as the
 * interests. After testing, Adrian took interests out of this screen altogether: My Research
 * answers the keyword, type of paper and period, and nothing else. The corpus is still
 * classified against the taxonomy — that is what puts the chips on a card — but no part
 * of a member's profile reaches this page.
 *
 * ⚠️ **It opens only when there is nothing to show**, and closes on Apply. A member with no
 * criteria has nothing else on the page to do, so the panel prompts them; a member returning
 * to results they already had wants the results, so it stays a summary line.
 *
 * ⚠️ **The summary says "Search", not "Filter".** Filtering is what it did when this screen had
 * a feed of its own to narrow. It has not had one since interests came out: with nothing set
 * the panel is where a search *begins*, so calling it a filter described a page that no longer
 * exists.
 */
export function FilterPanel({
  filters,
  open,
  oldestYear,
}: {
  filters: FeedFilters;
  open: boolean;
  /**
   * How far back the corpus reaches, for the "Any time" label.
   *
   * ⚠️ Passed in from the data rather than written down. Andrew asked for the control to be
   * explicit that older articles will not be found and suggested "2000 onwards"; the corpus
   * actually starts at 2001, and any fixed year would be wrong again every January.
   */
  oldestYear: number | null;
}) {
  const t = useTranslations('feed');
  const ts = useTranslations('search');

  /*
   * The controls are held in state rather than left uncontrolled, which they were until
   * Clear needed to exist: a `type="reset"` restores each field's *default*, and the defaults
   * here are the member's last-used criteria — the very thing Clear is for getting rid of.
   */
  const [criteria, setCriteria] = useState({
    q: filters.q ?? '',
    evidence: filters.evidence ?? '',
    years: filters.years ? String(filters.years) : '',
  });
  const set = <K extends keyof typeof criteria>(key: K, value: (typeof criteria)[K]) =>
    setCriteria((current) => ({ ...current, [key]: value }));

  /*
   * **Apply is a real form submission**, so the browser keeps the current page on screen while
   * it fetches the next one. That is usually a virtue — nothing flashes — but a keyword search
   * over 145,000 articles takes a second or more, and for that second the screen looks like it
   * ignored the press. This is the only thing that says otherwise.
   */
  const [submitting, setSubmitting] = useState(false);

  /*
   * ⚠️ **Clear it when the page is restored from the back/forward cache.** Going back lands on
   * a document that was mid-submit when it was frozen, and without this the member returns to
   * a button spinning for a navigation that finished, or was abandoned, long ago. `pageshow`
   * with `persisted` is the only event that fires for a bfcache restore.
   */
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setSubmitting(false);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  const field = {
    background: 'var(--color-surface)',
    borderColor: 'var(--color-border)',
    borderRadius: 'var(--radius)',
  };

  return (
    <details
      open={open}
      className="group border"
      style={{ borderColor: 'var(--color-border)', borderRadius: 'var(--radius)' }}
    >
      {/* What was actually searched, not what is being typed: `filters`, never `criteria`. */}
      <SearchSummary
        criteria={[
          filters.q,
          filters.evidence ? t(`evidence.${filters.evidence}`) : null,
          filters.years ? t('periodYears', { count: filters.years }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      />

      <div className="filter-panel">
        <form
          action="/feed"
          method="get"
          className="flex flex-col px-3 pb-3"
          style={{ gap: 'var(--space-3)' }}
          /*
           * Keep empty fields out of the URL — a GET form submits every control it owns, and
           * `/feed?q=&evidence=` is both a dangling parameter on a URL someone may paste and,
           * worse, a value the API refuses outright. Disabled controls are not submitted, so
           * emptying them an instant before submit is enough; they are re-enabled immediately
           * in case the navigation is cancelled.
           *
           * An enhancement, not a requirement: with no JavaScript the parameters reappear and
           * `parseFeedFilters` drops them, which is why that function exists.
           */
          onSubmit={(event) => {
            /*
             * State, not `button.disabled`. Disabling a submit button from inside its own
             * submit handler cancels the submission in some browsers; a React state update is
             * applied after the handler returns, by which time the navigation has begun.
             */
            setSubmitting(true);
            const el = event.currentTarget;
            const emptied = [...el.elements].filter(
              (node): node is HTMLInputElement | HTMLSelectElement =>
                (node instanceof HTMLInputElement || node instanceof HTMLSelectElement) &&
                node.name !== '' &&
                node.value === '',
            );
            for (const node of emptied) node.disabled = true;
            setTimeout(() => {
              for (const node of emptied) node.disabled = false;
            }, 0);
          }}
        >
          {/*
            "This URL is a search", sent even when every other control is empty — which is
            exactly the case it exists for. My Research shows nothing until something is
            asked, so an Apply with no criteria (meaning: the whole corpus) has to be
            distinguishable from an untouched visit.
          */}
          <input type="hidden" name="f" value="1" />
          {/* Every new search starts in its own best order; the results line changes it. Sent
              rather than left out, because the API remembers it along with the rest. */}
          <input
            type="hidden"
            name="sort"
            value={criteria.q.trim() === '' ? 'newest' : 'relevance'}
          />

          <label className="flex flex-col" style={{ gap: 'var(--space-1)' }}>
            <span className="text-sm font-medium">{ts('keywordLabel')}</span>
            <input
              name="q"
              type="search"
              value={criteria.q}
              onChange={(event) => set('q', event.target.value)}
              placeholder={ts('keywordPlaceholder')}
              autoCapitalize="none"
              autoCorrect="off"
              className="border px-3 py-2"
              style={field}
            />
          </label>

          <div className="grid grid-cols-2" style={{ gap: 'var(--space-2)' }}>
            <label className="flex min-w-0 flex-col" style={{ gap: 'var(--space-1)' }}>
              <span className="text-sm font-medium">{t('evidenceLabel')}</span>
              <select
                name="evidence"
                value={criteria.evidence}
                onChange={(event) => set('evidence', event.target.value)}
                className="w-full border px-2 py-2 text-sm" /* input-zoom-allow: longest option is cut short at 16px */
                style={field}
              >
                <option value="">{t('anyEvidence')}</option>
                {EVIDENCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`evidence.${type}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex min-w-0 flex-col" style={{ gap: 'var(--space-1)' }}>
              <span className="text-sm font-medium">{t('periodLabel')}</span>
              <select
                name="years"
                value={criteria.years}
                onChange={(event) => set('years', event.target.value)}
                className="w-full border px-2 py-2 text-sm" /* input-zoom-allow: longest option is cut short at 16px */
                style={field}
              >
                <option value="">
                  {oldestYear ? t('anyPeriodFrom', { year: oldestYear }) : t('anyPeriod')}
                </option>
                {PERIODS.map((years) => (
                  <option key={years} value={years}>
                    {t('periodYears', { count: years })}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex" style={{ gap: 'var(--space-2)' }}>
            <button
              type="button"
              onClick={() => setCriteria({ ...BLANK })}
              className="flex-1 border px-3 py-2 text-center text-sm font-medium"
              style={{ borderColor: 'var(--color-border-strong)', borderRadius: 'var(--radius)' }}
            >
              {ts('clear')}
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
                  /* Announced once, so a screen reader says what the spinner shows. */
                  role="status"
                >
                  <span className="spinner" aria-hidden="true" />
                  {ts('searching')}
                </span>
              ) : (
                ts('apply')
              )}
            </button>
          </div>

        </form>
      </div>
    </details>
  );
}
