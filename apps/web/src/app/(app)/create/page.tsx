import { getTranslations } from 'next-intl/server';
import { requireAccessToken } from '@/lib/session';
import { fetchVocabulary } from '@/lib/forum';
import { fetchArticle } from '@/lib/research-feed';
import { ComposeQuestionForm } from './ComposeQuestionForm';
import { ComposeTypeSwitch } from './ComposeTypeSwitch';

/**
 * Compose a question (screens D1/D2) — the immediate-publish path. A case discussion is
 * the other kind of post and lives at `/create/case`, behind EPIC-E's checklist and
 * attestation gate; the switch above the form is the only route between them.
 */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function CreatePage({
  searchParams,
}: {
  /** `article`: started from a paper ("Discuss this paper"), so the form opens filled in. */
  searchParams: Promise<{ article?: string | string[] }>;
}) {
  const token = await requireAccessToken();
  const { article: articleId } = await searchParams;
  const [t, { tags }, article] = await Promise.all([
    getTranslations('compose'),
    fetchVocabulary(token),
    // Checked first: the API answers a malformed id with a 400, which would be an error page.
    typeof articleId === 'string' && UUID.test(articleId) ? fetchArticle(token, articleId) : null,
  ]);

  return (
    <main className="flex flex-col gap-4 px-4 py-6">
      <h1 className="text-xl font-semibold">{t('heading')}</h1>
      {/* A paper is discussed as a question, so there is no type to choose. */}
      {!article && <ComposeTypeSwitch active="question" />}
      <ComposeQuestionForm
        key={article?.id ?? 'blank'}
        tags={tags}
        article={
          article
            ? { id: article.id, title: article.title, tagIds: article.tags.map((tag) => tag.id) }
            : undefined
        }
      />
    </main>
  );
}
