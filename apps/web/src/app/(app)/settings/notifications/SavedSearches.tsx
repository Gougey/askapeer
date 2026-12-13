import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { removeAlertFormAction } from '@/app/(app)/feed/alerts/actions';
import type { SavedSearch } from '@/lib/research-feed';

/**
 * The member's saved Research searches, each with weekly alerts (December 2026). Removing one
 * here is the same as turning its switch off on the results screen.
 */
export async function SavedSearches({ searches, max }: { searches: SavedSearch[]; max: number }) {
  const t = await getTranslations('settings.notifications.alerts');
  const tf = await getTranslations('feed');

  const name = (s: SavedSearch) =>
    [s.query ? `“${s.query}”` : null, s.evidence ? tf(`evidence.${s.evidence}`) : null]
      .filter(Boolean)
      .join(' · ');
  const href = (s: SavedSearch) => {
    const params = new URLSearchParams({ f: '1', sort: s.query ? 'relevance' : 'newest' });
    if (s.query) params.set('q', s.query);
    if (s.evidence) params.set('evidence', s.evidence);
    return `/feed?${params}`;
  };

  return (
    <div className="flex flex-col" style={{ gap: 'var(--space-3)' }}>
      <div className="flex items-baseline justify-between" style={{ gap: 'var(--space-2)' }}>
        <h2 className="text-base font-semibold">{t('heading')}</h2>
        <span className="shrink-0 text-sm" style={{ color: 'var(--color-muted)' }}>
          {t('count', { count: searches.length, max })}
        </span>
      </div>
      <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
        {searches.length === 0 ? t('empty') : t('intro')}
      </p>
      {searches.length > 0 && (
        <ul className="flex flex-col" style={{ gap: 'var(--space-1)' }}>
          {searches.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between border-t"
              style={{ gap: 'var(--space-2)', borderColor: 'var(--color-border)', paddingTop: 'var(--space-1)' }}
            >
              <Link
                href={href(s)}
                className="flex min-h-11 min-w-0 items-center text-sm font-medium"
                style={{ color: 'var(--color-accent)' }}
                title={t('open')}
              >
                <span className="truncate">{name(s)}</span>
              </Link>
              <form action={removeAlertFormAction.bind(null, s.id)}>
                <button
                  type="submit"
                  aria-label={t('removeLabel', { name: name(s) })}
                  className="min-h-11 shrink-0 px-2 text-sm font-medium"
                  style={{ color: 'var(--color-danger)' }}
                >
                  {t('remove')}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
