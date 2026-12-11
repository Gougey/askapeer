import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SaveButton } from '../saved/SaveButton';
import { getFormatter, getTranslations } from 'next-intl/server';
import { fetchArticle } from '@/lib/research-feed';
import { requireAccessToken } from '@/lib/session';

/**
 * Article detail (screen B2).
 *
 * **The abstract is the destination, not a staging post to the publisher.** For a clinician
 * triaging literature the abstract, the evidence type and the reason it surfaced *are* the
 * decision; full text is a follow-up for the minority who want it, and is behind a paywall
 * often enough that sending everyone there would be a worse experience than this.
 *
 * An in-app browser was considered and is not available to a web app: Europe PMC and PubMed
 * both send `X-Frame-Options: DENY`, and the journals send `SAMEORIGIN`, so an embedded
 * viewer would render a blank box for essentially every article in the corpus. When the app
 * is installed, the OS already opens the outbound link in its own in-app browser over the
 * top of us, which is the behaviour that was actually wanted.
 */
export default async function ArticlePage({
  params,
}: {
  params: Promise<{ articleId: string }>;
}) {
  const { articleId } = await params;
  const token = await requireAccessToken();
  const [t, format, article] = await Promise.all([
    getTranslations('feed'),
    getFormatter(),
    fetchArticle(token, articleId),
  ]);
  if (!article) notFound();

  const meta = [
    article.journal,
    article.publishedDate
      ? format.dateTime(new Date(article.publishedDate), {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : null,
  ].filter(Boolean);

  return (
    <main className="flex flex-col" style={{ gap: 'var(--space-4)', padding: 'var(--space-4)' }}>
      <article className="flex flex-col" style={{ gap: 'var(--space-3)' }}>
        <span className="flex flex-wrap items-center" style={{ gap: 'var(--space-2)' }}>
          <span
            className="px-2 py-0.5 text-xs font-medium"
            style={{
              borderRadius: 'var(--radius-pill)',
              background: 'var(--color-navy-tint)',
              color: 'var(--color-accent)',
            }}
          >
            {t(`evidence.${article.evidenceType}`)}
          </span>
          {article.openAccess && (
            <span className="text-xs" style={{ color: 'var(--color-ok)' }}>
              {t('openAccess')}
            </span>
          )}
        </span>

        <h1 className="text-xl font-semibold">{article.title}</h1>

        {meta.length > 0 && (
          <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
            {meta.join(' · ')}
          </p>
        )}

        {article.tags.length > 0 && (
          <ul className="flex flex-wrap" style={{ gap: 'var(--space-2)' }}>
            {article.tags.map((tag) => (
              <li
                key={tag.id}
                className="border px-2 py-0.5 text-xs"
                style={{
                  borderRadius: 'var(--radius-pill)',
                  borderColor: 'var(--color-border-strong)',
                  color: 'var(--color-muted)',
                }}
              >
                {tag.name}
              </li>
            ))}
          </ul>
        )}

        {article.abstractSections.length > 0 ? (
          <div className="flex flex-col" style={{ gap: 'var(--space-3)' }}>
            <h2 className="text-sm font-semibold">{t('abstract')}</h2>
            {/*
              Rendered from parsed sections, not from the source's markup. Europe PMC returns
              JATS-flavoured HTML in the abstract, so this either prints `<h4>` at the member
              or injects third-party HTML into the page; parsing it server-side into
              {heading, body} avoids both, and keeps the Purpose/Methods/Results structure a
              clinician actually scans.
            */}
            {article.abstractSections.map((section, index) => (
              <div
                key={`${section.heading ?? 'body'}-${index}`}
                className="flex flex-col"
                style={{ gap: 'var(--space-1)' }}
              >
                {section.heading && (
                  <h3
                    className="text-xs font-semibold uppercase"
                    style={{ color: 'var(--color-muted)', letterSpacing: '0.06em' }}
                  >
                    {section.heading}
                  </h3>
                )}
                <p className="text-sm" style={{ color: 'var(--color-fg)', lineHeight: 1.6 }}>
                  {section.body}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
            {t('noAbstract')}
          </p>
        )}

        {/*
          Both actions sit after the abstract, as one row.

          Saving was at the top of the page in the first release, above the abstract. Adrian's
          point on using it: you scroll down and read the thing before you know whether it is
          worth keeping, so the control belongs where the reading ends, next to the other
          decision available at that moment. "Read the full article" shortened to fit beside it.

          Saving still does not appear on the results card. The card is a single <Link>, so a
          control inside it would be a button nested in an anchor; making room means
          restructuring the card, which touches search results too, and is held back.
        */}
        <div className="flex" style={{ gap: 'var(--space-2)' }}>
          <SaveButton articleId={article.id} initialSaved={article.saved} variant="block" />
          {article.url && (
            <a
              href={article.url}
              target="_blank"
              // `noopener` for the usual reason; `noreferrer` because a verified-only network
              // has no business telling a publisher which of its pages a member came from.
              rel="noopener noreferrer"
              className="min-w-0 flex-1 border px-3 py-3 text-center text-sm font-medium"
              style={{
                borderColor: 'var(--color-border-strong)',
                borderRadius: 'var(--radius)',
                color: 'var(--color-accent)',
              }}
            >
              {t('readFull')}
            </a>
          )}
        </div>

        {/* One discussion per paper: once someone has started it, everyone is sent there. */}
        <Link
          href={
            article.discussionId
              ? `/discussions/${article.discussionId}`
              : `/create?article=${article.id}`
          }
          className="w-full px-3 py-3 text-center text-sm font-bold text-white"
          style={{ background: 'var(--color-accent)', borderRadius: 'var(--radius-pill)' }}
        >
          {t(article.discussionId ? 'viewDiscussion' : 'discussPaper')}
        </Link>

        {article.doi && (
          <p className="text-xs" style={{ color: 'var(--color-faint)' }}>
            {t('doi', { doi: article.doi })}
          </p>
        )}
      </article>
    </main>
  );
}
