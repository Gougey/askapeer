'use client';

import { useTranslations } from 'next-intl';

/**
 * The closed search panel's own line, shared by both search panels. Closed, it says what was
 * searched for, because the results line no longer does. Open, the fields below say it better.
 */
export function SearchSummary({ criteria }: { criteria: string }) {
  const t = useTranslations('search');
  return (
    <summary
      className="filter-summary flex items-center justify-between px-3 py-2 text-sm font-medium"
      style={{ color: 'var(--color-accent)', gap: 'var(--space-2)' }}
    >
      {criteria === '' ? (
        <span>{t('panel')}</span>
      ) : (
        <>
          <span className="hidden group-open:inline">{t('panel')}</span>
          <span className="min-w-0 truncate group-open:hidden">
            {t('panelFor', { criteria })}
          </span>
        </>
      )}
      {/* Points down closed, up open: the caret has to agree with the panel. */}
      <span className="filter-caret" aria-hidden="true">▾</span>
    </summary>
  );
}
