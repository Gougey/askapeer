import { API_ORIGIN, apiGet } from './api';
import type { CaseDetail } from './cases';

/** Mirrors the EPIC-C §13 DTOs the API returns. */
export type AuthorBlock = {
  handleId: string;
  handleName: string;
  /** Both kinds together. */
  kudosTotal: number;
  /** The author's standing by kind — shown in grey beside the handle. */
  insightfulTotal: number;
  usefulTotal: number;
};

/** The two kinds of kudos (API migration 0057). */
export type KudosKind = 'insightful' | 'useful';

export type TagRef = { id: string; name: string; label: string | null };

/**
 * A category as it appears attached to a post. `colour` is a design-token key
 * (`teal`, `blue`…), never a colour value — resolve it with `categoryColour()`.
 */
export type CategoryRef = { id: string; name: string; colour: string | null };

export type PostCard = {
  id: string;
  type: 'question' | 'case_discussion';
  title: string;
  snippet: string;
  category: CategoryRef;
  tags: TagRef[];
  author: AuthorBlock;
  answerCount: number;
  /** Followers who have not written in the thread — the card shows it only when non-zero. */
  watcherCount: number;
  kudosCount: number;
  insightfulCount: number;
  usefulCount: number;
  createdAt: string;
  editedAt: string | null;
};

export type ThreadComment = {
  id: string;
  author: AuthorBlock;
  body: string;
  parentCommentId: string | null;
  kudosCount: number;
  hasKudosed: boolean;
  insightfulCount: number;
  usefulCount: number;
  hasInsightful: boolean;
  hasUseful: boolean;
  isMine: boolean;
  /** Whether the edit window is still open on this comment — the server's answer, not ours. */
  canEdit: boolean;
  createdAt: string;
  editedAt: string | null;
};

export type Thread = {
  post: Omit<PostCard, 'snippet'> & {
    body: string;
    status: string;
    /** The paper it was started from ("Discuss this paper"), or null. */
    article: { id: string; title: string } | null;
  };
  /** Present only for `type = case_discussion` (EPIC-E §2). The structured template is
   *  what screen C4 renders for a case; `post.body` is a flattened copy for the search
   *  index and is never shown. */
  caseDetail?: CaseDetail;
  comments: ThreadComment[];
  viewerContext: {
    isAuthor: boolean;
    hasKudosedPost: boolean;
    hasInsightfulPost: boolean;
    hasUsefulPost: boolean;
    isFollowing: boolean;
    /**
     * Whether the post itself can still be corrected. True for a case as well as a question —
     * the form and the route differ, the window does not.
     */
    canEditPost: boolean;
  };
};

export type Category = {
  id: string;
  name: string;
  description: string | null;
  /** The post type this category is for, or null for either. The question composer hides
   *  the case-discussion one; a case's category is resolved server-side, never picked. */
  postType: 'question' | 'case_discussion' | null;
  /** Design-token key for the category's colour — see `categoryColour()`. */
  colour: string | null;
};

/**
 * One node of the clinical taxonomy (region → axis → sub-group → leaf). The API returns
 * the tree flat and the composer's picker rebuilds it, so every node carries what it
 * needs to be placed (`parentId`), labelled unambiguously (`region` — names are only
 * unique among siblings) and drilled into (`hasChildren`).
 */
export type Tag = {
  id: string;
  name: string;
  /** Tells same-named tags apart on screen. Read it through `tagText`. */
  label: string | null;
  facet: 'region' | 'muscle' | 'structure' | 'pathology';
  parentId: string | null;
  region: string;
  hasChildren: boolean;
  /** Other words this tag is known by — searched as well as matched by the classifier. */
  synonyms: string[];
};

export async function fetchPosts(
  token: string,
  cursor?: string,
): Promise<{ posts: PostCard[]; nextCursor: string | null }> {
  // The API has returned a keyset `nextCursor` since S4; until now no caller passed one
  // back, so every list stopped at 20 rows and the rest of the corpus was unreachable.
  const path = cursor ? `/posts?cursor=${encodeURIComponent(cursor)}` : '/posts';
  return (await apiGet(path, token)) ?? { posts: [], nextCursor: null };
}

export async function fetchThread(postId: string, token: string): Promise<Thread | null> {
  return apiGet<Thread>(`/posts/${postId}`, token);
}

/**
 * Discussions the member follows but did not write in (Activity › Following, S15 §8.1).
 *
 * The "did not write in" half is the API's, not this client's — the two Activity panes stay
 * disjoint by construction rather than by two screens agreeing to filter the same way.
 */
export async function fetchFollowedPosts(
  token: string,
  cursor?: string,
): Promise<{ posts: PostCard[]; nextCursor: string | null }> {
  const path = cursor ? `/me/following?cursor=${encodeURIComponent(cursor)}` : '/me/following';
  return (await apiGet(path, token)) ?? { posts: [], nextCursor: null };
}

export type SearchResults = {
  posts: PostCard[];
  nextCursor: string | null;
  /** Matches in total, not on this page — what the result tabs count. */
  total: number;
  /** The tsquery matched nothing and these came from trigram similarity — the screen says
   *  so rather than presenting a fuzzy match as an exact one. */
  didYouMean: boolean;
  /** Nothing matched the words as typed, and these are exact matches for this corrected
   *  spelling of them instead — the screen shows it. Null when no correction was used. */
  correctedQuery: string | null;
};

/**
 * Full-text search (EPIC-C §4, screen C3).
 *
 * Every parameter is passed straight through from the URL, which is deliberate: the search
 * form is a GET form, so the URL *is* the query, and this is the one place that has to
 * agree with it.
 */
export async function fetchSearch(
  token: string,
  params: {
    q?: string;
    tags?: string[];
    type?: 'question' | 'case_discussion';
    sort?: 'relevance' | 'newest';
    cursor?: string;
  },
): Promise<SearchResults> {
  const search = new URLSearchParams();
  // Omitted rather than sent empty: a tag or type search carries no query, and `?q=` on the
  // wire only invites something downstream to treat "" as a term.
  if (params.q) search.set('q', params.q);
  for (const tag of params.tags ?? []) search.append('tag', tag);
  if (params.type) search.set('type', params.type);
  if (params.sort) search.set('sort', params.sort);
  if (params.cursor) search.set('cursor', params.cursor);
  const res = await apiGet<SearchResults>(`/search?${search.toString()}`, token);
  return res ?? { posts: [], nextCursor: null, didYouMean: false, correctedQuery: null, total: 0 };
}

/** The composer's two pickers, fetched together — neither is useful without the other. */
/** The tags alone, for the search panel. */
export async function fetchTags(token: string): Promise<Tag[]> {
  return (await apiGet<Tag[]>('/tags', token)) ?? [];
}

export async function fetchVocabulary(
  token: string,
): Promise<{ categories: Category[]; tags: Tag[] }> {
  const [categories, tags] = await Promise.all([
    apiGet<Category[]>('/categories', token),
    apiGet<Tag[]>('/tags', token),
  ]);
  return { categories: categories ?? [], tags: tags ?? [] };
}
