import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { encodeCursor, decodeCursor } from '../common/cursor';
import { DRIZZLE, type Database } from '../db/db.module';
import {
  articles,
  caseAttestations,
  caseDetails,
  categories,
  comments,
  follows,
  handles,
  kudos,
  postTags,
  posts,
  reports,
  tags,
  type KudosKind,
} from '../db/schema';
import { CHECKLIST_ITEMS } from '../cases/case-policy';
import type { CreatePostDto, ListPostsDto, UpdatePostDto } from './forum.dto';
import { EDIT_REFUSAL_MESSAGE, editRefusal } from './edit-window';
import { VocabularyService } from './vocabulary.service';

const DEFAULT_PAGE_SIZE = 20;
/** Enough of the body to judge whether a question is worth opening, not enough to replace it. */
const SNIPPET_LENGTH = 200;

/**
 * Peer-visible reputation, joined at read time from `community.handles` (EPIC-C §13.1,
 * gap G-4). Everything here is pseudonymous by construction — the join is to the handle
 * row, which has no path to a real identity.
 */
export type AuthorBlock = {
  handleId: string;
  handleName: string;
  /** Both kinds together; answer ranking uses it. */
  kudosTotal: number;
  /** The author's standing by kind (migration 0057) — shown in grey beside the handle. */
  insightfulTotal: number;
  usefulTotal: number;
};

/** A post's or a comment's kudos by kind. `kudosCount` beside it stays their sum. */
export type KudosCounts = { insightfulCount: number; usefulCount: number };

export type TagRef = { id: string; name: string; label: string | null };

/** The list/card DTO (EPIC-C §13.2, gap G-17). Shared by every list surface. */
export type PostCard = {
  id: string;
  type: 'question' | 'case_discussion';
  title: string;
  snippet: string;
  category: { id: string; name: string; colour: string | null };
  tags: TagRef[];
  author: AuthorBlock;
  answerCount: number;
  /** Everyone following the thread except its author — see `watcherCountSql`. */
  watcherCount: number;
  kudosCount: number;
  createdAt: string;
  editedAt: string | null;
} & KudosCounts;

export type PostList = { posts: PostCard[]; nextCursor: string | null };

/**
 * One of the caller's own answers (Activity › My Q&A, screen E2, gap G-21).
 *
 * Not the shared card DTO: this list answers "what have I written, and how was it
 * received", so it carries the thread it belongs to rather than an author block — the
 * author is always the caller, and repeating their own handle on every row is noise.
 */
export type MyCommentCard = KudosCounts & {
  id: string;
  snippet: string;
  kudosCount: number;
  createdAt: string;
  editedAt: string | null;
  /** Where it lives, so the row can link into the thread. */
  post: { id: string; title: string; type: 'question' | 'case_discussion' };
};

export type MyCommentList = { comments: MyCommentCard[]; nextCursor: string | null };

export type ThreadComment = KudosCounts & {
  id: string;
  author: AuthorBlock;
  body: string;
  parentCommentId: string | null;
  kudosCount: number;
  /** Whether the calling handle has awarded kudos to this comment (EPIC-C §13.1, G-3). */
  hasKudosed: boolean;
  /** Which of the two the caller has awarded — drives each button's pressed state. */
  hasInsightful: boolean;
  hasUseful: boolean;
  /** The caller authored this comment — drives the self-delete affordance and the fact
   *  that a handle can't kudos its own contribution, without a second round-trip. */
  isMine: boolean;
  /** May the caller still correct this comment? Same rule as the post — `edit-window.ts`. */
  canEdit: boolean;
  createdAt: string;
  editedAt: string | null;
};

/**
 * The structured template of a case discussion (EPIC-E §2), present on the thread DTO only
 * when `post.type === 'case_discussion'`.
 *
 * `post.body` also exists for a case, but it is a flattened projection built for the search
 * index — screen C4 renders *this* instead, so the six fields stay six labelled fields
 * rather than a wall of prose (EPIC-E §7).
 *
 * `checklist` and `attestedAt` are the audit face of the gate: shown to the author while a
 * draft is unfinished, and to a moderator triaging a report, as the evidence that the
 * de-identification promise was actually made.
 */
export type CaseDetail = {
  ageBand: 'child' | 'youth' | 'adult';
  onsetDays: number;
  presentingCondition: string;
  historyPresentingCondition: string;
  objectiveFindings: string;
  communityQuestion: string;
  checklist: { key: string; label: string; confirmed: boolean }[];
  checklistComplete: boolean;
  attestedAt: string | null;
};

/** The thread DTO (EPIC-C §13.1). `viewerContext` is bundled so the client can render
 *  every control state in one round-trip rather than N follow-up calls. */
export type Thread = {
  post: Omit<PostCard, 'snippet'> & {
    body: string;
    status: string;
    /** The paper it was started from ("Discuss this paper"), or null. */
    article: { id: string; title: string } | null;
  };
  /** Present only for `type = case_discussion` (EPIC-E §2). */
  caseDetail?: CaseDetail;
  comments: ThreadComment[];
  viewerContext: {
    isAuthor: boolean;
    /**
     * May the caller still correct the question itself? See `edit-window.ts` for the rule.
     * Advertised rather than re-derived client-side, so the affordance the member sees and
     * the check the API enforces are the same answer computed once.
     *
     * True for a case discussion too, but the route differs: a case is corrected through
     * `POST /case-discussions/:id/correct`, which carries a fresh attestation, because its
     * wording is what the de-identification promise was made about. The client picks the
     * form from whether `caseDetail` is present.
     */
    canEditPost: boolean;
    hasKudosedPost: boolean;
    /** Which of the two the caller has awarded the question. */
    hasInsightfulPost: boolean;
    hasUsefulPost: boolean;
    /** Whether the caller is subscribed to this thread (S15). Drives the Follow control,
     *  and is the same row that decides whether they are notified about it at all. */
    isFollowing: boolean;
  };
};

/** A comment row plus its kudos figures, before ranking flattens it into the thread. */
type RankableComment = ThreadComment & { createdAtMs: number };

@Injectable()
export class PostsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly vocabulary: VocabularyService,
  ) {}

  /**
   * Compose a question (screens D1/D2). Case discussions are *not* creatable here — they
   * publish through EPIC-E's checklist-and-attestation route (S9), and the `type` column
   * is hardcoded to `question` rather than taken from the caller so this endpoint can
   * never become a way around that gate.
   */
  async create(handleId: string, dto: CreatePostDto): Promise<Thread> {
    /*
     * The composer no longer asks for a category, so an absent one is the normal case and
     * is resolved here rather than defaulted in the client. Keeping the derivation on this
     * side means every client gets it right, and means the question "which category is a
     * question in?" has exactly one answer in the codebase.
     */
    const categoryId = dto.categoryId ?? (await this.vocabulary.questionCategoryId());

    const [category] = await this.db
      .select({ id: categories.id, postType: categories.postType })
      .from(categories)
      .where(and(eq(categories.id, categoryId), isNull(categories.retiredAt)));
    if (!category) throw new BadRequestException('That category does not exist.');
    // The composer no longer offers this one, but the composer is not the gate: a category
    // reserved for case discussions must not take a question, or the question sidesteps
    // the de-identification route the category implies (EPIC-E).
    if (category.postType === 'case_discussion') {
      throw new BadRequestException(
        'That category is for case discussions, which publish through the de-identification checklist.',
      );
    }

    const tagIds = dto.tagIds ?? [];
    if (tagIds.length > 0) {
      // Select-only from the seeded vocabulary (FD-4): an unknown or retired id is a
      // client bug or a hand-rolled request, not a request to create a tag.
      const found = await this.db
        .select({ id: tags.id })
        .from(tags)
        .where(and(inArray(tags.id, tagIds), isNull(tags.retiredAt)));
      if (found.length !== tagIds.length) {
        throw new BadRequestException('One or more tags do not exist.');
      }
    }

    if (dto.articleId) {
      const [article] = await this.db
        .select({ id: articles.id })
        .from(articles)
        .where(eq(articles.id, dto.articleId));
      if (!article) throw new BadRequestException('That article is not in the feed.');
    }

    const postId = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(posts)
        .values({
          handleId,
          categoryId,
          articleId: dto.articleId ?? null,
          type: 'question',
          title: dto.title.trim(),
          body: dto.body.trim(),
        })
        .returning({ id: posts.id });
      if (tagIds.length > 0) {
        await tx.insert(postTags).values(tagIds.map((tagId) => ({ postId: row.id, tagId })));
      }
      // Authoring subscribes you (S15 §4). Inside the transaction, so a post can never
      // exist without its author's follow — which is what `reply` now consults to decide
      // whether to notify them at all. FollowsService owns the *explicit* write path; this
      // one is a property of authorship and belongs with the insert that creates it.
      await tx
        .insert(follows)
        .values({ followerHandleId: handleId, targetType: 'post', targetId: row.id });
      return row.id;
    });

    // Read back through the same path the thread screen uses, so the composer's success
    // response and a fresh page load are the same object.
    return this.getThread(postId, handleId);
  }

  /**
   * The Discussions list (screen C1), newest first. Keyset-paginated on `(created_at, id)`:
   * an offset would drift as new posts land at the head, silently repeating or skipping
   * rows for anyone reading page 2 of a live list.
   *
   * `authorHandleId` narrows it to one member's own questions — Activity › My Q&A
   * (screen E2, gap G-21). Deliberately the same query rather than a parallel one: EPIC-C
   * §13.2 makes the card DTO shared across every list surface, and two implementations
   * of it would drift the moment a card gains a field.
   *
   * Note that it stays `status = 'published'` either way. Drafts and `needs_correction`
   * are author-private but belong to `/v1/me/drafts` (EPIC-E, S9), which is a different
   * screen with a different job — this one is "what I've contributed", not "what I owe".
   */
  async list(query: ListPostsDto, authorHandleId?: string): Promise<PostList> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursor = decodeCursor(query.cursor);

    const rows = await this.cardQuery()
      .where(
        and(
          eq(posts.status, 'published'),
          authorHandleId ? eq(posts.handleId, authorHandleId) : undefined,
          query.category ? eq(posts.categoryId, query.category) : undefined,
          /*
           * A tag filter matches the tag **and everything beneath it**.
           *
           * This was an exact match, and it made every parent region return nothing:
           * filtering on "Lower Limb" gave 0 posts while 32 sat under it. The composer's
           * picker drops an ancestor as soon as a descendant is chosen — deliberately, so
           * a post never carries both — which only works if broadening happens here. It
           * did not, so the two halves disagreed and the visible half looked broken.
           *
           * The semi-join keeps one row per post even when several of its tags match.
           */
          query.tag
            ? sql`exists (
                with recursive subtree as (
                  select id from ${tags} where id = ${query.tag}
                  union all
                  select c.id from ${tags} c join subtree s on c.parent_id = s.id
                )
                select 1 from ${postTags}
                where ${postTags.postId} = ${posts.id}
                  and ${postTags.tagId} in (select id from subtree)
              )`
            : undefined,
          cursor
            ? or(
                lt(posts.createdAt, cursor.createdAt),
                and(eq(posts.createdAt, cursor.createdAt), lt(posts.id, cursor.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(posts.createdAt), desc(posts.id))
      // One extra row answers "is there another page?" without a second count query.
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const tagsByPost = await this.tagsFor(page.map((r) => r.id));
    const last = page.at(-1);

    return {
      posts: page.map((row) => toCard(row, tagsByPost)),
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /**
   * The same cards, for an explicit set of ids and **in the order given**.
   *
   * The Activity › Following pane pages over `community.follows`, not over `posts`, so its
   * ordering is the follow's — which no `posts` query can express. Rather than let that
   * surface grow a second, subtly different card, it resolves its ids here.
   *
   * Unpublished posts drop out silently: a followed thread that has since been removed or
   * sent back for correction should vanish from the list, not appear as a dead row.
   */
  async cardsByIds(postIds: string[]): Promise<PostCard[]> {
    if (postIds.length === 0) return [];
    const rows = await this.cardQuery().where(
      and(eq(posts.status, 'published'), inArray(posts.id, postIds)),
    );
    const tagsByPost = await this.tagsFor(rows.map((r) => r.id));
    const byId = new Map(rows.map((row) => [row.id, toCard(row, tagsByPost)]));
    return postIds.map((id) => byId.get(id)).filter((card): card is PostCard => card !== undefined);
  }

  /**
   * The card DTO's one query shape (EPIC-C §13.2 — "shared by every list surface"), built
   * once so the list, the followed-posts pane and anything after them cannot drift apart in
   * what a card contains.
   */
  private cardQuery() {
    return this.db
      .select({
        id: posts.id,
        type: posts.type,
        title: posts.title,
        body: posts.body,
        createdAt: posts.createdAt,
        editedAt: posts.editedAt,
        categoryId: categories.id,
        categoryName: categories.name,
        categoryColour: categories.colour,
        handleId: handles.id,
        handleName: handles.handleName,
        kudosTotal: handles.kudosTotal,
        insightfulTotal: handles.insightfulTotal,
        usefulTotal: handles.usefulTotal,
        answerCount: answerCountSql,
        watcherCount: watcherCountSql,
        kudosCount: postKudosCountSql,
        insightfulCount: postKindCountSql('insightful'),
        usefulCount: postKindCountSql('useful'),
        // Null for a question — the join only matches case discussions (EPIC-E §2).
        communityQuestion: caseDetails.communityQuestion,
      })
      .from(posts)
      .innerJoin(handles, eq(posts.handleId, handles.id))
      .innerJoin(categories, eq(posts.categoryId, categories.id))
      .leftJoin(caseDetails, eq(caseDetails.postId, posts.id))
      .$dynamic();
  }

  /**
   * The caller's own answers, newest first (screen E2, gap G-21).
   *
   * A removed *post* takes its answers out of this list too: an answer to a thread that
   * no longer exists has nowhere to link and nothing to show, so the join is an inner
   * one on a published post rather than a left join with a placeholder.
   */
  async listMyComments(handleId: string, query: ListPostsDto): Promise<MyCommentList> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursor = decodeCursor(query.cursor);

    const rows = await this.db
      .select({
        id: comments.id,
        body: comments.body,
        createdAt: comments.createdAt,
        editedAt: comments.editedAt,
        postId: posts.id,
        postTitle: posts.title,
        postType: posts.type,
        kudosCount: commentKudosCountSql,
        insightfulCount: commentKindCountSql('insightful'),
        usefulCount: commentKindCountSql('useful'),
      })
      .from(comments)
      .innerJoin(posts, eq(posts.id, comments.postId))
      .where(
        and(
          eq(comments.handleId, handleId),
          eq(comments.status, 'published'),
          eq(posts.status, 'published'),
          cursor
            ? or(
                lt(comments.createdAt, cursor.createdAt),
                and(eq(comments.createdAt, cursor.createdAt), lt(comments.id, cursor.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(comments.createdAt), desc(comments.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      comments: page.map((row) => ({
        id: row.id,
        snippet: snippet(row.body),
        kudosCount: Number(row.kudosCount),
        insightfulCount: Number(row.insightfulCount),
        usefulCount: Number(row.usefulCount),
        createdAt: row.createdAt.toISOString(),
        editedAt: row.editedAt?.toISOString() ?? null,
        post: { id: row.postId, title: row.postTitle, type: row.postType },
      })),
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  /**
   * A single thread (screen C4).
   *
   * `draft` and `needs_correction` posts are returned **only to their author** (EPIC-C
   * §13.4, gap G-8) — to anyone else they 404 rather than 403, since "this exists but
   * you can't see it" is itself a disclosure. Nothing in S4/S5 creates those statuses,
   * but the rule lives at the read layer so EPIC-E (S9) inherits it.
   */
  async getThread(postId: string, viewerHandleId: string): Promise<Thread> {
    const [row] = await this.db
      .select({
        id: posts.id,
        type: posts.type,
        title: posts.title,
        body: posts.body,
        status: posts.status,
        articleId: articles.id,
        articleTitle: articles.title,
        createdAt: posts.createdAt,
        editedAt: posts.editedAt,
        categoryId: categories.id,
        categoryName: categories.name,
        categoryColour: categories.colour,
        handleId: handles.id,
        handleName: handles.handleName,
        kudosTotal: handles.kudosTotal,
        insightfulTotal: handles.insightfulTotal,
        usefulTotal: handles.usefulTotal,
        answerCount: answerCountSql,
        othersAnswered: othersAnsweredSql,
        watcherCount: watcherCountSql,
        kudosCount: postKudosCountSql,
        insightfulCount: postKindCountSql('insightful'),
        usefulCount: postKindCountSql('useful'),
      })
      .from(posts)
      .innerJoin(handles, eq(posts.handleId, handles.id))
      .innerJoin(categories, eq(posts.categoryId, categories.id))
      .leftJoin(articles, eq(posts.articleId, articles.id))
      .where(eq(posts.id, postId));

    if (!row) throw new NotFoundException('No such post.');
    const isAuthor = row.handleId === viewerHandleId;
    const authorPrivate = row.status === 'draft' || row.status === 'needs_correction';
    if (row.status === 'removed' || (authorPrivate && !isAuthor)) {
      throw new NotFoundException('No such post.');
    }

    const [tagsByPost, ranked, mine, isFollowing, caseDetail, reportedPosts] =
      await Promise.all([
        this.tagsFor([row.id]),
        this.rankedComments(row.id, viewerHandleId),
        this.viewerKudosOnPost(row.id, viewerHandleId),
        this.viewerFollowsPost(row.id, viewerHandleId),
        row.type === 'case_discussion' ? this.caseDetailFor(row.id) : Promise.resolve(undefined),
        this.reportedTargets('post', [row.id]),
      ]);

    /*
     * Answers, kudos and reports are the three things that can have responded to a question.
     * A case discussion is excluded outright: its wording is what the de-identification
     * attestation was made about, and revising it belongs to the correction loop, which
     * takes a fresh one (EPIC-E).
     */
    const canEditPost =
      editRefusal({
        // Both kinds, since Andrew confirmed a case should be correctable too. They take
        // different routes — a question PATCHes itself, a case POSTs a correction carrying a
        // fresh attestation — but the window is the same one, and the client picks the form
        // from whether `caseDetail` is present.
        editable: row.status === 'published',
        isAuthor,
        createdAt: row.createdAt,
        hasEngagement:
          Number(row.othersAnswered) > 0 ||
          Number(row.kudosCount) > 0 ||
          reportedPosts.has(row.id),
      }) === null;

    return {
      post: {
        id: row.id,
        type: row.type,
        title: row.title,
        body: row.body,
        status: row.status,
        article:
          row.articleId && row.articleTitle
            ? { id: row.articleId, title: row.articleTitle }
            : null,
        category: { id: row.categoryId, name: row.categoryName, colour: row.categoryColour },
        tags: tagsByPost.get(row.id) ?? [],
        author: authorBlock(row),
        answerCount: Number(row.answerCount),
        watcherCount: Number(row.watcherCount),
        kudosCount: Number(row.kudosCount),
        insightfulCount: Number(row.insightfulCount),
        usefulCount: Number(row.usefulCount),
        createdAt: row.createdAt.toISOString(),
        editedAt: row.editedAt?.toISOString() ?? null,
      },
      ...(caseDetail ? { caseDetail } : {}),
      comments: ranked,
      viewerContext: {
        isAuthor,
        hasKudosedPost: mine.insightful || mine.useful,
        hasInsightfulPost: mine.insightful,
        hasUsefulPost: mine.useful,
        isFollowing,
        canEditPost,
      },
    };
  }

  /**
   * Correct a question you have just asked (Andrew's testing review, item 1).
   *
   * The gate is `edit-window.ts` and it is re-evaluated here rather than trusted from the
   * client: `canEditPost` on the thread tells the member whether to offer the affordance,
   * but the window can close between the page rendering and the save — someone answers, or
   * the twenty-fourth hour passes — and the second read is the one that decides.
   *
   * `editedAt` is stamped even though nothing displays it differently yet: it is the record
   * that the text changed, and `PostedAt` already renders an "edited" marker from it.
   */
  async update(handleId: string, postId: string, dto: UpdatePostDto): Promise<Thread> {
    const [row] = await this.db
      .select({
        handleId: posts.handleId,
        type: posts.type,
        status: posts.status,
        createdAt: posts.createdAt,
        othersAnswered: othersAnsweredSql,
        kudosCount: postKudosCountSql,
      })
      .from(posts)
      .where(eq(posts.id, postId));
    if (!row || row.status === 'removed') throw new NotFoundException('No such post.');

    const reported = await this.reportedTargets('post', [postId]);
    const refusal = editRefusal({
      editable: row.type === 'question' && row.status === 'published',
      isAuthor: row.handleId === handleId,
      createdAt: row.createdAt,
      hasEngagement:
        Number(row.othersAnswered) > 0 || Number(row.kudosCount) > 0 || reported.has(postId),
    });
    if (refusal === 'not_author') throw new ForbiddenException('You can only edit your own posts.');
    if (refusal) throw new BadRequestException(EDIT_REFUSAL_MESSAGE[refusal]);

    await this.db
      .update(posts)
      .set({ title: dto.title.trim(), body: dto.body.trim(), editedAt: new Date() })
      .where(eq(posts.id, postId));

    return this.getThread(postId, handleId);
  }

  /**
   * The structured template behind a case discussion (EPIC-E §2).
   *
   * The attestation timestamp is read across the schema boundary deliberately and
   * narrowly: `attested_at` only, never `member_id`. Knowing a case *was* attested is what
   * a reader needs; knowing *who* by is the identity link that only a logged
   * reveal-identity action may cross (PRD §9.4). Taking the whole row here and picking a
   * field off it later is exactly how that boundary erodes, so the query never selects it.
   *
   * The latest attestation wins — a case sent back for correction and re-attested has more
   * than one, and the current one is the one describing the text on screen.
   */
  private async caseDetailFor(postId: string): Promise<CaseDetail | undefined> {
    const [detail] = await this.db
      .select()
      .from(caseDetails)
      .where(eq(caseDetails.postId, postId));
    if (!detail) return undefined;

    const [attestation] = await this.db
      .select({ attestedAt: caseAttestations.attestedAt })
      .from(caseAttestations)
      .where(eq(caseAttestations.postId, postId))
      .orderBy(desc(caseAttestations.attestedAt))
      .limit(1);

    const state = detail.checklistState ?? {};
    const checklist = CHECKLIST_ITEMS.map((item) => ({
      key: item.key,
      label: item.label,
      confirmed: state[item.key] === true,
    }));

    return {
      ageBand: detail.ageBand,
      onsetDays: detail.onsetDays,
      presentingCondition: detail.presentingCondition,
      historyPresentingCondition: detail.historyPresentingCondition,
      objectiveFindings: detail.objectiveFindings,
      communityQuestion: detail.communityQuestion,
      checklist,
      checklistComplete: checklist.every((i) => i.confirmed),
      attestedAt: attestation?.attestedAt.toISOString() ?? null,
    };
  }

  /**
   * Tags for a page of posts in one query, grouped in memory. Aggregating in SQL would
   * mean a json_agg per row; this stays two plain indexed reads.
   */
  private async tagsFor(postIds: string[]): Promise<Map<string, TagRef[]>> {
    const grouped = new Map<string, TagRef[]>();
    if (postIds.length === 0) return grouped;

    const rows = await this.db
      .select({ postId: postTags.postId, id: tags.id, name: tags.name, label: tags.label })
      .from(postTags)
      .innerJoin(tags, eq(postTags.tagId, tags.id))
      .where(inArray(postTags.postId, postIds))
      .orderBy(asc(tags.sortOrder), asc(tags.name));

    for (const row of rows) {
      const list = grouped.get(row.postId) ?? [];
      list.push({ id: row.id, name: row.name, label: row.label });
      grouped.set(row.postId, list);
    }
    return grouped;
  }

  /**
   * The thread's answers, ranked (EPIC-D §4): top-level answers by kudos descending with
   * an earliest-first tiebreak, and each answer's nested replies chronologically beneath
   * it. Kudos ranks *answers*, not conversation — ranking replies would fragment a
   * genuine back-and-forth. Returned as a flat, display-ordered list; `parentCommentId`
   * lets the client indent.
   */
  private async rankedComments(postId: string, viewerHandleId: string): Promise<ThreadComment[]> {
    const rows = await this.db
      .select({
        id: comments.id,
        body: comments.body,
        parentCommentId: comments.parentCommentId,
        createdAt: comments.createdAt,
        editedAt: comments.editedAt,
        handleId: handles.id,
        handleName: handles.handleName,
        kudosTotal: handles.kudosTotal,
        insightfulTotal: handles.insightfulTotal,
        usefulTotal: handles.usefulTotal,
      })
      .from(comments)
      .innerJoin(handles, eq(comments.handleId, handles.id))
      .where(and(eq(comments.postId, postId), eq(comments.status, 'published')));

    if (rows.length === 0) return [];

    const [counts, reported] = await Promise.all([
      this.commentKudos(
        rows.map((r) => r.id),
        viewerHandleId,
      ),
      this.reportedTargets('comment', rows.map((r) => r.id)),
    ]);

    /*
     * A reply is the comment-level equivalent of an answer, and it is already in `rows` — no
     * query needed, because a reply to a comment lives in the same thread by definition.
     *
     * Only *someone else's* reply counts, for the same reason your own answer does not close
     * your own post: replying to yourself is continuing a contribution, not responding to it.
     */
    const authorOf = new Map(rows.map((r) => [r.id, r.handleId]));
    const repliedTo = new Set(
      rows
        .filter((r) => r.parentCommentId && r.handleId !== authorOf.get(r.parentCommentId))
        .map((r) => r.parentCommentId as string),
    );

    const enriched: RankableComment[] = rows.map((row) => ({
      id: row.id,
      author: authorBlock(row),
      body: row.body,
      parentCommentId: row.parentCommentId,
      kudosCount: counts.get(row.id)?.count ?? 0,
      hasKudosed: counts.get(row.id)?.hasKudosed ?? false,
      insightfulCount: counts.get(row.id)?.insightful ?? 0,
      usefulCount: counts.get(row.id)?.useful ?? 0,
      hasInsightful: counts.get(row.id)?.hasInsightful ?? false,
      hasUseful: counts.get(row.id)?.hasUseful ?? false,
      isMine: row.handleId === viewerHandleId,
      canEdit:
        editRefusal({
          editable: true,
          isAuthor: row.handleId === viewerHandleId,
          createdAt: row.createdAt,
          hasEngagement:
            (counts.get(row.id)?.count ?? 0) > 0 || repliedTo.has(row.id) || reported.has(row.id),
        }) === null,
      createdAt: row.createdAt.toISOString(),
      editedAt: row.editedAt?.toISOString() ?? null,
      createdAtMs: row.createdAt.getTime(),
    }));

    return rankAndFlatten(enriched);
  }

  /** Per-comment kudos by kind, and which the viewer awarded — one indexed, grouped read. */
  private async commentKudos(
    commentIds: string[],
    viewerHandleId: string,
  ): Promise<Map<string, CommentKudos>> {
    const result = new Map<string, CommentKudos>();
    for (const id of commentIds) result.set(id, EMPTY_KUDOS);
    if (commentIds.length === 0) return result;

    const rows = await this.db
      .select({
        targetId: kudos.targetId,
        insightful: sql<number>`count(*) filter (where ${kudos.kind} = 'insightful')::int`,
        useful: sql<number>`count(*) filter (where ${kudos.kind} = 'useful')::int`,
        mineInsightful: sql<boolean>`coalesce(bool_or(${kudos.kind} = 'insightful' and ${kudos.givenByHandleId} = ${viewerHandleId}), false)`,
        mineUseful: sql<boolean>`coalesce(bool_or(${kudos.kind} = 'useful' and ${kudos.givenByHandleId} = ${viewerHandleId}), false)`,
      })
      .from(kudos)
      .where(and(eq(kudos.targetType, 'comment'), inArray(kudos.targetId, commentIds)))
      .groupBy(kudos.targetId);

    for (const row of rows) {
      const insightful = Number(row.insightful);
      const useful = Number(row.useful);
      result.set(row.targetId, {
        count: insightful + useful,
        insightful,
        useful,
        hasInsightful: Boolean(row.mineInsightful),
        hasUseful: Boolean(row.mineUseful),
        hasKudosed: Boolean(row.mineInsightful) || Boolean(row.mineUseful),
      });
    }
    return result;
  }

  /**
   * Which of these have been reported, so the edit window can close on them.
   *
   * A report is an accusation about specific wording. Letting the author revise it while the
   * report is in the queue would leave a moderator triaging text that no longer exists — and
   * would be a straightforward way to make an accusation look baseless.
   *
   * `reports` is polymorphic with no foreign key (EPIC-F), hence the target-type filter
   * rather than a join, and every report counts regardless of how it was resolved: a
   * dismissed report still means somebody read this and objected to it.
   */
  private async reportedTargets(
    targetType: 'post' | 'comment',
    ids: string[],
  ): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.db
      .selectDistinct({ targetId: reports.targetId })
      .from(reports)
      .where(and(eq(reports.targetType, targetType), inArray(reports.targetId, ids)));
    return new Set(rows.map((r) => r.targetId));
  }

  /** Which kinds of kudos the caller has given the question. */
  private async viewerKudosOnPost(
    postId: string,
    viewerHandleId: string,
  ): Promise<{ insightful: boolean; useful: boolean }> {
    const rows = await this.db
      .select({ kind: kudos.kind })
      .from(kudos)
      .where(
        and(
          eq(kudos.targetType, 'post'),
          eq(kudos.targetId, postId),
          eq(kudos.givenByHandleId, viewerHandleId),
        ),
      );
    return {
      insightful: rows.some((r) => r.kind === 'insightful'),
      useful: rows.some((r) => r.kind === 'useful'),
    };
  }

  /** Is the caller subscribed to this thread (S15 §7)? Bundled into `viewerContext` with
   *  the kudos state, for the same one-round-trip reason. */
  private async viewerFollowsPost(postId: string, viewerHandleId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ targetId: follows.targetId })
      .from(follows)
      .where(
        and(
          eq(follows.followerHandleId, viewerHandleId),
          eq(follows.targetType, 'post'),
          eq(follows.targetId, postId),
        ),
      );
    return row !== undefined;
  }
}

/**
 * Top-level answers only (published). Nested replies are conversation, not answers, so
 * they don't inflate the count — the same distinction the kudos ranking draws (§4).
 */
/**
 * Answers written by someone *other* than the post's author.
 *
 * The edit window asks whether anyone has **responded**, and your own follow-up is not a
 * response — it is more of the same contribution. Counting it meant adding "update: imaging
 * came back showing X" to your own case locked you out of correcting the case, which is
 * exactly backwards: the author is the one person whose involvement should not close their
 * own window. Kudos and reports never had the problem, because you cannot kudos yourself and
 * would not report yourself.
 *
 * Separate from `answerCountSql`, which stays a count of *all* answers — that one is what the
 * thread displays, and "2 answers" should not become "1" because you wrote one of them.
 */
const othersAnsweredSql = sql<number>`(
  select count(*) from ${comments}
  where ${comments.postId} = ${posts.id}
    and ${comments.status} = 'published'
    and ${comments.handleId} <> ${posts.handleId}
)`;

const answerCountSql = sql<number>`(
  select count(*) from ${comments}
  where ${comments.postId} = ${posts.id}
    and ${comments.status} = 'published'
    and ${comments.parentCommentId} is null
)`;

/**
 * Everyone following this thread **except its author** — the Following count on the card and
 * on the Follow button.
 *
 * ⚠️ **It used to exclude anyone who had answered too**, on the reasoning that answering
 * follows a thread automatically, so a raw count mostly restated the answer count. In use
 * that broke the one thing a member expects of it (Adrian, 20 October 2026): an answerer who
 * tapped Follow saw "Following" but the number stayed put, on the button and on the card,
 * because their follow was deliberately not counted. Tap Follow, the number goes up; that
 * is the rule now.
 *
 * The author stays out: asking follows a thread automatically, so counting them would put
 * every post at 1 from the start and a grey zero would never appear. Their Follow button is
 * still a real button — it is how they mute their own thread — it just does not move the count.
 */
const watcherCountSql = sql<number>`(
  select count(*) from ${follows} f
  where f.target_type = 'post'
    and f.target_id = ${posts.id}
    and f.follower_handle_id <> ${posts.handleId}
)`;

const postKudosCountSql = sql<number>`(
  select count(*) from ${kudos}
  where ${kudos.targetType} = 'post' and ${kudos.targetId} = ${posts.id}
)`;

const commentKudosCountSql = sql<number>`(
  select count(*) from ${kudos}
  where ${kudos.targetType} = 'comment' and ${kudos.targetId} = ${comments.id}
)`;

/** One kind's count on a post, beside `postKudosCountSql` (the sum). */
function postKindCountSql(kind: KudosKind) {
  return sql<number>`(
    select count(*) from ${kudos}
    where ${kudos.targetType} = 'post' and ${kudos.targetId} = ${posts.id} and ${kudos.kind} = ${kind}
  )`;
}

/** One kind's count on a comment. */
function commentKindCountSql(kind: KudosKind) {
  return sql<number>`(
    select count(*) from ${kudos}
    where ${kudos.targetType} = 'comment' and ${kudos.targetId} = ${comments.id} and ${kudos.kind} = ${kind}
  )`;
}

type CommentKudos = {
  count: number;
  insightful: number;
  useful: number;
  hasKudosed: boolean;
  hasInsightful: boolean;
  hasUseful: boolean;
};
const EMPTY_KUDOS: CommentKudos = {
  count: 0,
  insightful: 0,
  useful: 0,
  hasKudosed: false,
  hasInsightful: false,
  hasUseful: false,
};

/**
 * Ranks top-level answers by kudos (desc), earliest-first on ties, and slots each answer's
 * reply sub-tree chronologically beneath it. Depth-first so a reply always follows its
 * parent; the flat result is what the thread DTO returns.
 */
function rankAndFlatten(all: RankableComment[]): ThreadComment[] {
  const childrenOf = new Map<string | null, RankableComment[]>();
  for (const c of all) {
    const key = c.parentCommentId;
    childrenOf.set(key, [...(childrenOf.get(key) ?? []), c]);
  }

  const byKudosThenAge = (a: RankableComment, b: RankableComment) =>
    b.kudosCount - a.kudosCount || a.createdAtMs - b.createdAtMs;
  const byAge = (a: RankableComment, b: RankableComment) => a.createdAtMs - b.createdAtMs;

  const out: ThreadComment[] = [];
  const emit = (node: RankableComment) => {
    const { createdAtMs, ...comment } = node;
    out.push(comment);
    // Replies are conversation, not ranked answers — always chronological.
    for (const child of (childrenOf.get(node.id) ?? []).sort(byAge)) emit(child);
  };

  for (const root of (childrenOf.get(null) ?? []).sort(byKudosThenAge)) emit(root);
  return out;
}

/** One row of `cardQuery()` as the shared list DTO (EPIC-C §13.2). */
function toCard(
  row: {
    id: string;
    type: 'question' | 'case_discussion';
    title: string;
    body: string;
    createdAt: Date;
    editedAt: Date | null;
    categoryId: string;
    categoryName: string;
    categoryColour: string | null;
    handleId: string;
    handleName: string;
    kudosTotal: number;
    insightfulTotal: number;
    usefulTotal: number;
    answerCount: number;
    watcherCount: number;
    kudosCount: number;
    insightfulCount: number;
    usefulCount: number;
    communityQuestion: string | null;
  },
  tagsByPost: Map<string, TagRef[]>,
): PostCard {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    // A case discussion's `body` is the labelled projection built for the search index,
    // and its title is already the presenting condition — so snippeting the body would
    // print "Presenting condition: …" back to the reader, repeating the title in machine
    // phrasing. The author's actual question is the useful other half of the card: what
    // the presentation is, then what they are asking about it.
    snippet: snippet(row.communityQuestion ?? row.body),
    category: { id: row.categoryId, name: row.categoryName, colour: row.categoryColour },
    tags: tagsByPost.get(row.id) ?? [],
    author: authorBlock(row),
    answerCount: Number(row.answerCount),
    watcherCount: Number(row.watcherCount),
    kudosCount: Number(row.kudosCount),
    insightfulCount: Number(row.insightfulCount),
    usefulCount: Number(row.usefulCount),
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
  };
}

export function authorBlock(row: {
  handleId: string;
  handleName: string;
  kudosTotal: number;
  insightfulTotal: number;
  usefulTotal: number;
}): AuthorBlock {
  return {
    handleId: row.handleId,
    handleName: row.handleName,
    kudosTotal: Number(row.kudosTotal),
    insightfulTotal: Number(row.insightfulTotal),
    usefulTotal: Number(row.usefulTotal),
  };
}

function snippet(body: string): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length <= SNIPPET_LENGTH ? flat : `${flat.slice(0, SNIPPET_LENGTH).trimEnd()}…`;
}
