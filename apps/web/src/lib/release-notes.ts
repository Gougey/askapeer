/**
 * The release notes, parsed from docs/CHANGELOG.md (inlined at build as RELEASE_NOTES, see
 * next.config.mjs). The changelog is the one record of what changed: a release written there
 * appears on /profile/releases with the next deploy.
 *
 * Only the shape the changelog uses is understood: `## <version> — <when>: <title>` headings,
 * paragraphs, `- ` bullets, **bold** and *italic*. Everything before the first release is the file's own
 * preamble and is left out.
 */
export type Block = { kind: 'paragraph' | 'bullet'; text: string };

export type Release = {
  version: string;
  /** "December 2026", or "8 December 2026". */
  when: string | null;
  title: string | null;
  blocks: Block[];
};

export function parseReleaseNotes(source: string): Release[] {
  const releases: Release[] = [];
  let current: Release | null = null;
  let paragraph: string[] = [];

  const flush = () => {
    if (current && paragraph.length) current.blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
  };

  for (const raw of source.split('\n')) {
    const line = raw.trimEnd();
    const heading = /^## (\S+)(?:\s+—\s+([^:]+))?(?::\s*(.+))?$/.exec(line);
    if (heading) {
      flush();
      current = { version: heading[1], when: heading[2]?.trim() ?? null, title: heading[3]?.trim() ?? null, blocks: [] };
      releases.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith('- ')) {
      flush();
      current.blocks.push({ kind: 'bullet', text: line.slice(2) });
    } else if (line.trim() === '') {
      flush();
    } else if (current.blocks.at(-1)?.kind === 'bullet' && paragraph.length === 0 && /^\s+/.test(raw)) {
      // A bullet's wrapped continuation.
      current.blocks.at(-1)!.text += ` ${line.trim()}`;
    } else {
      paragraph.push(line.trim());
    }
  }
  flush();
  return releases;
}

/** Text as plain, **bold** and *italic* runs, in order. */
export function inlineParts(text: string): { style: 'plain' | 'bold' | 'italic'; text: string }[] {
  return text
    .split(/(\*\*.+?\*\*|\*[^*]+?\*)/g)
    .filter(Boolean)
    .map((part) =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4
        ? { style: 'bold' as const, text: part.slice(2, -2) }
        : part.startsWith('*') && part.endsWith('*') && part.length > 2
          ? { style: 'italic' as const, text: part.slice(1, -1) }
          : { style: 'plain' as const, text: part },
    );
}
