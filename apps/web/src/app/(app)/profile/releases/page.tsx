import { getTranslations } from 'next-intl/server';
import { buildInfo } from '@/lib/build-info';
import { inlineParts, parseReleaseNotes } from '@/lib/release-notes';

/**
 * What changed in each release (Adrian, 15 December 2026), linked from the version line at the
 * foot of Profile. Built from docs/CHANGELOG.md, newest first, from 0.9.0, the version the pilot
 * began on.
 */
export default async function ReleaseNotesPage() {
  const t = await getTranslations('shell.releases');
  const releases = parseReleaseNotes(process.env.RELEASE_NOTES ?? '');
  const current = buildInfo().version;

  return (
    <main className="flex flex-col" style={{ gap: 'var(--space-4)', padding: 'var(--space-4)' }}>
      <div className="flex flex-col" style={{ gap: 'var(--space-1)' }}>
        <h1 className="text-xl font-semibold">{t('heading')}</h1>
        <p className="text-sm" style={{ color: 'var(--color-muted)' }}>
          {t('intro')}
        </p>
      </div>

      {releases.length === 0 && <p className="text-sm">{t('none')}</p>}

      {releases.map((release) => (
        <section
          key={release.version}
          aria-labelledby={`release-${release.version}`}
          className="flex flex-col border"
          style={{
            gap: 'var(--space-2)',
            padding: 'var(--space-4)',
            background: 'var(--color-surface)',
            borderColor: release.version === current ? 'var(--color-accent)' : 'var(--color-border)',
            borderRadius: 'var(--radius)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex flex-col" style={{ gap: 2 }}>
            <h2 id={`release-${release.version}`} className="text-lg font-semibold">
              {release.title ? release.title.charAt(0).toUpperCase() + release.title.slice(1) : release.version}
            </h2>
            <p className="text-xs" style={{ color: 'var(--color-muted)' }}>
              {[t('version', { version: release.version }), release.when].filter(Boolean).join(' · ')}
              {release.version === current && (
                <span className="font-semibold" style={{ color: 'var(--color-accent)' }}>
                  {' · '}
                  {t('current')}
                </span>
              )}
            </p>
          </div>
          <Blocks blocks={release.blocks} />
        </section>
      ))}
    </main>
  );
}

function Blocks({ blocks }: { blocks: ReturnType<typeof parseReleaseNotes>[number]['blocks'] }) {
  const groups: { kind: 'paragraph' | 'bullet'; items: string[] }[] = [];
  for (const block of blocks) {
    const last = groups.at(-1);
    if (block.kind === 'bullet' && last?.kind === 'bullet') last.items.push(block.text);
    else groups.push({ kind: block.kind, items: [block.text] });
  }
  return (
    <>
      {groups.map((group, i) =>
        group.kind === 'paragraph' ? (
          <p key={i} className="text-sm">
            <Inline text={group.items[0]} />
          </p>
        ) : (
          <ul key={i} className="flex list-disc flex-col pl-5 text-sm" style={{ gap: 'var(--space-2)' }}>
            {group.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineParts(text).map((part, i) =>
        part.style === 'bold' ? (
          <strong key={i}>{part.text}</strong>
        ) : part.style === 'italic' ? (
          <em key={i}>{part.text}</em>
        ) : (
          part.text
        ),
      )}
    </>
  );
}
