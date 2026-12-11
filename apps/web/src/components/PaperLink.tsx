import Link from 'next/link';
import { useTranslations } from 'next-intl';

/**
 * The paper a discussion is about: above the form while asking, and in the thread after.
 * Not a link in the form, where leaving the page would lose what the member has typed.
 */
export function PaperLink({
  article,
  linked = true,
}: {
  article: { id: string; title: string };
  linked?: boolean;
}) {
  const t = useTranslations('discussions');
  const className = 'flex flex-col gap-1 border px-3 py-2 text-sm';
  const style = {
    background: 'var(--color-navy-tint-2)',
    borderColor: 'var(--color-border)',
    borderRadius: 'var(--radius)',
  };
  const content = (
    <>
      <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
        {t('aboutPaper')}
      </span>
      <span
        className="font-medium"
        style={{ color: 'var(--color-fg)' }}
      >
        {article.title}
      </span>
      {linked ? (
        <span className="font-medium underline" style={{ color: 'var(--color-accent)' }}>
          {t('viewPaper')}
        </span>
      ) : (
        <span className="text-xs" style={{ color: 'var(--color-muted)' }}>
          {t('paperWillLink')}
        </span>
      )}
    </>
  );
  return linked ? (
    <Link href={`/feed/${article.id}`} className={className} style={style}>
      {content}
    </Link>
  ) : (
    <div className={className} style={style}>
      {content}
    </div>
  );
}
