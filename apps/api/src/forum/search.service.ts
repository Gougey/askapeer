import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module';
import { searchQuery } from '../search/query';
import { SpellingService } from '../search/spelling.service';
import type { PostCard, TagRef } from './posts.service';

const DEFAULT_PAGE_SIZE = 20;
/**
 * What a tag contributes to the match: its name **and its synonyms**.
 *
 * `community.tags.synonyms` is a text[] on the tag row, so this is not a second mechanism
 * bolted alongside tags — it is the same tag matching on more of the words people use for
 * it. A post tagged *Medial tibial stress syndrome* should be found by "MTSS" and by
 * "shin splints", which is what a clinician actually types; without the synonyms both
 * return nothing while the post sits there correctly tagged.
 */
const TAG_TEXT = sql`(t.name || ' ' || array_to_string(t.synonyms, ' '))`;
/**
 * Words that name a *kind* of heading rather than a place. The taxonomy files things under
 * "Lower Limb MSK conditions" and "Lower Limb muscles", and a tag answers to the headings above
 * it, so left in, the word "conditions" alone would reach 497 of the 1,274 tags. Dropped from a
 * heading only: a tag whose own name says "joint" still answers to it.
 */
const HEADING_WORDS = '\\m(msk|conditions?|muscles?|joints?|ligaments?|bones?|landmarks?)\\M';
/**
 * How much of a thread's answers is indexed for one search. A tsvector may not exceed 1 MB, and
 * past it Postgres raises an error, which would fail every search rather than that one thread.
 */
const MAX_ANSWER_TEXT = 200_000;
/** Below this a trigram match returns half the corpus; above it, real typos stop matching. */
const TRGM_THRESHOLD = 0.3;

export type SearchResults = {
  posts: PostCard[];
  /**
   * Matches in total, not on this page.
   *
   * Screen C3 used to render `results.posts.length`, so a query matching 25 posts read
   * "20 results" and then offered *More* — understating by exactly a page. S17's tab
   * headers cannot be wrong that way, so the count is computed rather than inferred.
   */
  total: number;
  /** Offset cursor — see the note in `search()` on why this one is not keyset. */
  nextCursor: string | null;
  /**
   * True when the tsquery matched nothing and these came from trigram similarity instead.
   * The screen says so rather than presenting a fuzzy match as an exact one.
   */
  didYouMean: boolean;
  /**
   * Set when the words as typed matched nothing and a spelling correction of them did — the
   * query these results are an exact match for. The screen shows it, and names what changed.
   * Tried before the trigram fallback above, which only runs if the correction found nothing.
   */
  correctedQuery: string | null;
};

export type SearchQuery = {
  /** Absent or empty when the member searched on filters alone — see `search()`. */
  q?: string;
  category?: string;
  /**
   * Tag ids. Each is expanded to its subtree, and **several mean either**, not both: Andrew
   * picked Leg (Posterior) and Leg (Anterior) to widen a search and it narrowed from 194 papers
   * to 10, because a post had to sit under both. A member adding a second tag is adding a place
   * to look.
   */
  tags?: string[];
  /** Questions or case discussions; absent means both. */
  type?: 'question' | 'case_discussion';
  /** Relevance by default when there are words to rank; newest otherwise. */
  sort?: 'relevance' | 'newest';
  cursor?: string;
  limit?: number;
};

/**
 * Full-text search over posts (EPIC-C §4).
 *
 * Stays in Postgres deliberately — §4 rules out third-party managed search on principle
 * rather than cost, because it would mean shipping case discussions to an external
 * service. The pieces here are that section's design made concrete.
 *
 * **A discussion is searched as one document**: its title, its text, its tags and its answers
 * (Adrian, December 2026). The keyword box is the only control, so "knee rehab" has to find a
 * post tagged *Knee* that says "rehab"; matched source by source, all the words had to be in
 * the one place. A tag answers to the headings above it too, so "knee" finds a post tagged
 * *Anterior cruciate ligament*, which is what the old tag filter's subtree did.
 */
@Injectable()
export class SearchService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly spelling: SpellingService,
  ) {}

  async search(query: SearchQuery): Promise<SearchResults> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const offset = Number.parseInt(query.cursor ?? '0', 10) || 0;
    const term = (query.q ?? '').trim();
    // Any one of the three controls is a search. Only *none* of them is not: an empty
    // search would be "the whole corpus, newest first", which is the Discussions list.
    if (!term && !hasFilters(query)) {
      return { posts: [], nextCursor: null, didYouMean: false, correctedQuery: null, total: 0 };
    }

    // Browse mode — filters with no words to rank against. There is no relevance to
    // compute and nothing to spell wrong, so it is one pass ordered by recency, and the
    // trigram fallback below would have nothing to compare.
    if (!term) {
      const browsed = await this.run(term, query, limit, offset, false);
      return this.toResults(browsed.rows, limit, offset, false);
    }

    /*
     * ⚠️ **Every step is stateless, so paging works without being told.** The pager links back
     * with the query as typed and an offset; page two of a corrected search is therefore an
     * empty exact page, the same correction (it is deterministic), and the corrected page two.
     * That is why an empty page past the first no longer returns early: it used to, and it
     * broke the *More* link on every trigram result as well.
     */
    const exact = await this.run(term, query, limit, offset, false);
    if (exact.rows.length > 0) return this.toResults(exact.rows, limit, offset, false);

    // Nothing matched as lexemes. First, the words spelt right — "return ti sport" is one
    // stray word away from an exact match, and an exact match is the better answer.
    const correction = await this.spelling.correct(term, 'forum');
    if (correction) {
      const corrected = await this.run(correction.query, query, limit, offset, false);
      if (corrected.rows.length > 0) {
        return this.toResults(corrected.rows, limit, offset, false, correction.query);
      }
    }

    // Then trigram similarity against titles — "achiles" is a miss under full-text search and
    // an obvious near-match under trigrams.
    const fuzzy = await this.run(term, query, limit, offset, true);
    return this.toResults(fuzzy.rows, limit, offset, fuzzy.rows.length > 0);
  }

  /**
   * One query, two modes.
   *
   * Ranking is by **where the words were found**: the title, then the question's own text, then
   * its tags, then its answers. `ts_rank_cd` and then recency decide within each of those. Kudos
   * never drives rank, or search becomes a popularity contest and a good answer to an unpopular
   * question disappears.
   *
   * ⚠️ **Every published post's document is built for each search.** Fine for a pilot of tens of
   * posts, and for thousands. Past that, store the document on the post and index it; the
   * taxonomy makes that more than a trigger, since renaming a tag changes every post beneath it.
   */
  private async run(
    term: string,
    query: SearchQuery,
    limit: number,
    offset: number,
    fuzzy: boolean,
  ) {
    const tagFilters = (query.tags ?? []).filter(Boolean);

    /*
     * **The candidate set, and why it is a materialised CTE.**
     *
     * The first cut wrote this as `(indexable disjunction) AND (expensive re-check)` and
     * assumed the planner would use the GIN index for the first and filter with the
     * second. Measured at 50,000 posts, it did no such thing: a sequential scan over every
     * row with a correlated subquery run 50,065 times, 287ms of database time. `AS
     * MATERIALIZED` is what forces the cheap, indexable half to run first and produce a
     * small set for everything after it.
     *
     * The category name is deliberately **not** matched here. It cost a second full scan
     * of `posts` and duplicated the category dropdown sitting next to the search box.
     */
    /*
     * **Browse mode has to narrow the candidate set too.** With no term there is no
     * indexable text predicate to open with, and the tag filters below are correlated
     * `exists` subqueries — a planner given nothing else will scan every published post
     * and run them per row, which is the exact shape that measured at 287ms before the
     * materialised CTE was introduced. So the most selective filter leads: a tag subtree
     * via `post_tags_tag_idx`, otherwise the category via `posts_category_idx`. The outer
     * WHERE still applies every filter, so this only ever has to be a superset.
     */
    /*
     * ⚠️ **An area is searched whole.** Foot is two headings, muscles and conditions, and Andrew
     * rightly reads it as one place, so picking either finds everything under both
     * (`tags.search_area`). Disc bulge in the neck and in the lumbar spine are not one place, so
     * this is only for the names marked.
     */
    const chosen = sql.join(tagFilters.map((id) => sql`${id}`), sql`, `);
    const subtree = sql`
      with recursive subtree as (
        select id from community.tags
         where id in (${chosen})
            or (search_area and name in (
                  select name from community.tags where search_area and id in (${chosen})))
        union all
        select c.id from community.tags c join subtree s on c.parent_id = s.id
      )`;
    const browse =
      tagFilters.length > 0
        ? sql`
          ${subtree}
          select pt.post_id as id from community.post_tags pt
           where pt.tag_id in (select id from subtree)`
        : query.category
          ? sql`
          select p.id from community.posts p
           where p.status = 'published' and p.category_id = ${query.category}`
          : sql`
          select p.id from community.posts p
           where p.status = 'published' and p.type = ${query.type}`;

    const tsq = searchQuery(term);
    const documents = sql`
      with recursive lineage as (
        select distinct pt.tag_id as leaf, t.parent_id, ${TAG_TEXT} as words
          from community.post_tags pt join community.tags t on t.id = pt.tag_id
        union all
        select l.leaf, t.parent_id, regexp_replace(${TAG_TEXT}, ${HEADING_WORDS}, '', 'gi')
          from lineage l join community.tags t on t.id = l.parent_id
      ),
      documents as materialized (
        select p.id, p.tsv as own, p.tsv || coalesce(tg.vec, '') as tagged,
               p.tsv || coalesce(tg.vec, '') || coalesce(an.vec, '') as everything
          from community.posts p
          left join lateral (
            select setweight(to_tsvector('english', string_agg(l.words, ' ')), 'C') as vec
              from community.post_tags pt join lineage l on l.leaf = pt.tag_id
             where pt.post_id = p.id
          ) tg on true
          left join lateral (
            select setweight(
                     to_tsvector('english', left(string_agg(c.body, ' ' order by c.created_at),
                                                 ${MAX_ANSWER_TEXT}::int)), 'D') as vec
              from community.comments c
             where c.post_id = p.id and c.status = 'published'
          ) an on true
         where p.status = 'published'
      )
      select d.id,
             case when ts_filter(d.own, '{a}') @@ ${tsq} then 3
                  when d.own @@ ${tsq} then 2
                  when d.tagged @@ ${tsq} then 1
                  else 0 end as place,
             ts_rank_cd(d.everything, ${tsq}) as rank
        from documents d
       where d.everything @@ ${tsq}`;

    const candidates = !term
      ? browse
      : fuzzy
      ? sql`
          select p.id from community.posts p
           where p.status = 'published' and p.title % ${term}
          union
          select pt.post_id from community.post_tags pt
            join community.tags t on t.id = pt.tag_id
           where ${TAG_TEXT} % ${term}`
      : documents;

    // Newest first when there is no text to rank by — the only honest order for "show me
    // everything tagged X". Kudos deliberately does not lead here either, for the same
    // reason it only nudges above: it would turn a filter into a popularity chart.
    const ordering = !term || query.sort === 'newest'
      ? sql`p.created_at desc, p.id desc`
      : fuzzy
      ? sql`similarity(p.title, ${term}) desc, p.created_at desc, h.kudos_total desc, p.id desc`
      : sql`cd_ids.place desc, cd_ids.rank desc, p.created_at desc, p.id desc`;

    // A tag filter matches the tag *and its whole subtree*. Picking "Lower Limb" must find a
    // post tagged "Achilles tendinopathy" — the composer's picker drops an ancestor when a
    // descendant is chosen precisely because it assumes this happens here.
    const tagPredicate =
      tagFilters.length > 0
        ? [
            sql`exists (
              ${subtree}
              select 1 from community.post_tags pt
              where pt.post_id = p.id and pt.tag_id in (select id from subtree)
            )`,
          ]
        : [];

    const conditions = [
      sql`p.status = 'published'`,
      // A suspended or expelled member's content leaves the community surfaces (EPIC-F).
      sql`h.status = 'active'`,
      query.category ? sql`p.category_id = ${query.category}` : sql`true`,
      query.type ? sql`p.type = ${query.type}` : sql`true`,
      ...tagPredicate,
    ];
    const where = conditions.reduce((acc, c, i) => (i === 0 ? c : sql`${acc} and ${c}`));

    return this.db.execute<{
      id: string;
      type: 'question' | 'case_discussion';
      title: string;
      snippet: string;
      category_id: string;
      category_name: string;
      category_colour: string | null;
      handle_id: string;
      handle_name: string;
      kudos_total: number;
      insightful_total: number;
      useful_total: number;
      answer_count: number;
      watcher_count: number;
      kudos_count: number;
      insightful_count: number;
      useful_count: number;
      created_at: Date;
      edited_at: Date | null;
      total: string;
    }>(sql`
      with candidates as materialized (${candidates})
      select p.id, p.type, p.title,
             coalesce(cd.community_question, p.body) as snippet,
             cat.id as category_id, cat.name as category_name, cat.colour as category_colour,
             h.id as handle_id, h.handle_name, h.kudos_total, h.insightful_total, h.useful_total,
             -- Top-level answers only, as on every other card (answerCountSql in posts.service):
             -- counting replies made the same post read "2 answers" here and "1" in the list.
             (select count(*) from community.comments c
               where c.post_id = p.id and c.status = 'published'
                 and c.parent_comment_id is null)::int as answer_count,
             (select count(*) from community.kudos k
               where k.target_type = 'post' and k.target_id = p.id)::int as kudos_count,
             (select count(*) from community.kudos k
               where k.target_type = 'post' and k.target_id = p.id and k.kind = 'insightful')::int as insightful_count,
             (select count(*) from community.kudos k
               where k.target_type = 'post' and k.target_id = p.id and k.kind = 'useful')::int as useful_count,
             -- Everyone following except the author — the same rule as watcherCountSql in
             -- posts.service.ts, which says why.
             (select count(*) from community.follows f
               where f.target_type = 'post' and f.target_id = p.id
                 and f.follower_handle_id <> p.handle_id)::int as watcher_count,
             p.created_at, p.edited_at,
             -- How many matched in total, not how many are on this page. Carried on each
             -- row so it costs one query rather than a second round trip; the window is
             -- computed after the where clause and before the limit, which is what we want.
             count(*) over () as total
      from candidates cd_ids
      join community.posts p on p.id = cd_ids.id
      join community.handles h on h.id = p.handle_id
      join community.categories cat on cat.id = p.category_id
      left join community.case_details cd on cd.post_id = p.id
      where ${where}
      order by ${ordering}
      limit ${limit + 1} offset ${offset}
    `);
  }

  /**
   * Offset paging here, not the keyset cursor the lists use.
   *
   * A keyset cursor needs a stable, indexed sort key; this sort is a computed relevance
   * score, which is neither. Offset is the honest choice for a result set a member pages a
   * screen or two into, and search results shifting under an edit matters far less than on
   * a chronological list — the ordering was never a timeline to begin with.
   */
  private async toResults(
    rows: Awaited<ReturnType<SearchService['run']>>['rows'],
    limit: number,
    offset: number,
    didYouMean: boolean,
    correctedQuery: string | null = null,
  ): Promise<SearchResults> {
    const page = rows.slice(0, limit);
    const tagsByPost = await this.tagsFor(page.map((r) => r.id));

    return {
      posts: page.map((row) => ({
        id: row.id,
        type: row.type,
        title: row.title,
        snippet: snippet(row.snippet),
        category: { id: row.category_id, name: row.category_name, colour: row.category_colour },
        tags: tagsByPost.get(row.id) ?? [],
        author: {
          handleId: row.handle_id,
          handleName: row.handle_name,
          kudosTotal: Number(row.kudos_total),
          insightfulTotal: Number(row.insightful_total),
          usefulTotal: Number(row.useful_total),
        },
        answerCount: Number(row.answer_count),
        watcherCount: Number(row.watcher_count),
        kudosCount: Number(row.kudos_count),
        insightfulCount: Number(row.insightful_count),
        usefulCount: Number(row.useful_count),
        createdAt: new Date(row.created_at).toISOString(),
        editedAt: row.edited_at ? new Date(row.edited_at).toISOString() : null,
      })),
      nextCursor: rows.length > limit ? String(offset + limit) : null,
      total: Number(rows[0]?.total ?? 0),
      didYouMean,
      correctedQuery,
    };
  }

  private async tagsFor(postIds: string[]): Promise<Map<string, TagRef[]>> {
    const grouped = new Map<string, TagRef[]>();
    if (postIds.length === 0) return grouped;
    const { rows } = await this.db.execute<{
      post_id: string;
      id: string;
      name: string;
      label: string | null;
    }>(sql`
      select pt.post_id, t.id, t.name, t.label
      from community.post_tags pt
      join community.tags t on t.id = pt.tag_id
      where pt.post_id in (${sql.join(postIds.map((id) => sql`${id}`), sql`, `)})
      order by t.sort_order, t.name
    `);
    for (const row of rows) {
      const list = grouped.get(row.post_id) ?? [];
      list.push({ id: row.id, name: row.name, label: row.label });
      grouped.set(row.post_id, list);
    }
    return grouped;
  }
}

/** A category, a type or a tag — any of them makes a search that needs no words. */
function hasFilters(query: SearchQuery): boolean {
  return (
    Boolean(query.category) || Boolean(query.type) || (query.tags ?? []).filter(Boolean).length > 0
  );
}

/** Enough of the text to judge a result by, not enough to replace opening it. */
function snippet(body: string, max = 200): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max).trimEnd()}…`;
}
