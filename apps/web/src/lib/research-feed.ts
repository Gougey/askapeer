import { apiGet } from './api';

/** The evidence ladder, as the API normalises it. Drives the pill on every card. */
export type EvidenceType =
  | 'systematic_review'
  | 'randomised_trial'
  | 'cohort_study'
  | 'case_report'
  | 'other';

export type FeedArticle = {
  id: string;
  title: string;
  snippet: string | null;
  journal: string | null;
  publishedDate: string | null;
  evidenceType: EvidenceType;
  openAccess: boolean;
  url: string | null;
  /** What the classifier matched. Empty is normal — not every article is placeable. */
  tags: { id: string; name: string; region: string }[];
  /**
   * Whether this member has saved it.
   *
   * On the card as well as the detail page, since the control moved onto the card. Stamped on
   * by the API *after* ranking, so the ranking query itself still knows nothing about the
   * member — see `SavedArticlesService.mark`.
   */
  saved: boolean;
};

/** A structured abstract's blocks. Parsed server-side — never markup. */
export type AbstractSection = { heading: string | null; body: string };

export type ArticleDetail = FeedArticle & {
  abstract: string | null;
  abstractSections: AbstractSection[];
  doi: string | null;
  /** The discussion already started from this paper, if any. */
  discussionId: string | null;
};

/** The two orderings. Relevance needs a keyword. */
export type FeedSort = 'newest' | 'relevance';

/**
 * What the filter panel asks for.
 *
 * ⚠️ **No clinical tags.** The panel used to carry a tag row that overrode the member's
 * stored interests; after testing, interests were taken out of My Research entirely. The
 * corpus is still classified against the taxonomy — that is what puts the chips on a card —
 * but this screen asks only these questions.
 */
export type FeedFilters = {
  q?: string;
  evidence?: string;
  /** Years back from now, 1–5. Relative, never a pair of dates. */
  years?: number;
  sort?: FeedSort;
  /**
   * "This URL is a search" — set by Apply, even when every field was left empty.
   *
   * ⚠️ My Research shows nothing until something is asked, so this is what separates a
   * deliberate Apply with no criteria (the whole corpus) from an untouched visit (an empty
   * screen with the panel open).
   */
  applied?: boolean;
};

/** The criteria a member has saved as their standing settings. They seed the panel only. */
export type FeedCriteria = {
  query?: string;
  evidence?: EvidenceType;
  periodYears?: number;
  sort?: FeedSort;
};

/**
 * `correctedQuery` is set when the keyword as typed matched nothing and a spelling correction
 * of it did — the keyword these articles actually match, which the screen shows.
 */
export type FeedPage = {
  articles: FeedArticle[];
  nextCursor: string | null;
  correctedQuery: string | null;
  /** How many articles match — on the first page only, null after it. */
  total: number | null;
  /** The member's saved search matching these criteria, if alerts are on for it. */
  alertId?: string | null;
};

/** A saved Research search with weekly alerts (December 2026). */
export type SavedSearch = {
  id: string;
  query: string;
  evidence: EvidenceType | null;
  createdAt: string;
};

export async function fetchSavedSearches(
  token: string,
): Promise<{ searches: SavedSearch[]; max: number }> {
  return (await apiGet<{ searches: SavedSearch[]; max: number }>('/research-feed/alerts', token)) ?? {
    searches: [],
    max: 5,
  };
}

/** The panel's state as URL parameters — the one place the shape is written down. */
export function feedFilterParams(filters: FeedFilters = {}): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.evidence) params.set('evidence', filters.evidence);
  if (filters.years) params.set('years', String(filters.years));
  // Always carried, never omitted as "the default": the default moved once already, and a
  // URL that leaves it out silently re-reads whatever the default happens to be that week.
  if (filters.sort) params.set('sort', filters.sort);
  if (filters.applied) params.set('f', '1');
  return params;
}

export async function fetchFeed(
  token: string,
  cursor?: string,
  filters: FeedFilters = {},
): Promise<FeedPage> {
  const params = feedFilterParams(filters);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString() ? `?${params}` : '';
  const page = await apiGet<FeedPage>(`/research-feed${query}`, token);
  return page ?? { articles: [], nextCursor: null, correctedQuery: null, total: null };
}

/**
 * How far back the corpus reaches — for the period control's "Any time" label.
 *
 * ⚠️ Read from the data rather than written down. Andrew asked for the control to say that
 * older articles will not be found and suggested a fixed "2000 onwards"; a fixed year was
 * wrong on the day, and would be wrong again every January.
 */
export async function fetchFeedCoverage(token: string): Promise<number | null> {
  const res = await apiGet<{ oldestYear: number | null }>('/research-feed/coverage', token);
  return res?.oldestYear ?? null;
}

/** An article in the saved list — the feed shape, plus whether it has been retracted since. */
export type SavedArticle = FeedArticle & { retractedAt: string | null };

/**
 * A member's saved articles, newest saved first.
 *
 * ⚠️ Every call here derives the handle from the session; none takes one. A reading list is
 * close to a record of what a clinician is treating, and that is meant to be impossible to
 * ask for rather than merely not asked for.
 */
export async function fetchSaved(
  token: string,
  cursor?: string,
): Promise<{ articles: SavedArticle[]; nextCursor: string | null }> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  const res = await apiGet<{ articles: SavedArticle[]; nextCursor: string | null }>(
    `/research-feed/saved${query}`,
    token,
  );
  return res ?? { articles: [], nextCursor: null };
}

/** The number for the My Research header. Shown even at zero, so it can advertise itself. */
export async function fetchSavedCount(token: string): Promise<number> {
  const res = await apiGet<{ count: number }>('/research-feed/saved/count', token);
  return res?.count ?? 0;
}

/** The standing criteria, used to seed the panel when the URL carries none. */
export async function fetchFeedCriteria(token: string): Promise<FeedCriteria> {
  const res = await apiGet<FeedCriteria>('/research-feed/preferences', token);
  return res ?? { sort: 'newest' };
}

export async function fetchArticle(token: string, articleId: string): Promise<ArticleDetail | null> {
  return apiGet<ArticleDetail>(`/research-feed/${articleId}`, token);
}

