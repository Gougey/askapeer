import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Queue } from 'bullmq';
import { DRIZZLE, type Database } from '../db/db.module';
import { handles, savedSearches } from '../db/schema';
import { NOTIFICATIONS_QUEUE } from '../notifications/notifications.queue';
import type { SavedSearchDigestPayload } from '../notifications/notification-payloads';
import { FeedService } from './feed.service';
import type { EvidenceType } from './scoring';

/** At most this many per member (Adrian, 13 December 2026). */
export const MAX_SAVED_SEARCHES = 5;
/** How many papers an alert names per search; the rest are a count and a link. */
export const DIGEST_PAPERS_PER_SEARCH = 5;

export type SavedSearch = {
  id: string;
  query: string;
  evidence: EvidenceType | null;
  createdAt: string;
};

export type SearchCriteria = { query?: string; evidence?: EvidenceType | null };

/**
 * One search, as stored and as compared: lowercase, single spaces. "Rotator  Cuff" and
 * "rotator cuff" are the same search, so the toggle shows "Alerts on" for both.
 */
export function normaliseQuery(query: string | undefined): string {
  return (query ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Saved Research searches and the weekly alert built from them (pilot feedback item 2,
 * agreed with Adrian on 13 December 2026).
 *
 * Papers only, up to five searches, weekly. **Research itself is untouched**: what a search
 * shows is the same for every member; this only remembers a search and says, once a week,
 * that new papers match it.
 *
 * ⚠️ Like saved articles, every method takes the handle from the caller's session. A list of
 * what a clinician is following is close to a record of what they treat.
 */
@Injectable()
export class SavedSearchesService {
  private readonly log = new Logger(SavedSearchesService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Inject(NOTIFICATIONS_QUEUE) private readonly notifications: Queue,
    private readonly feed: FeedService,
  ) {}

  async list(handleId: string): Promise<{ searches: SavedSearch[]; max: number }> {
    const rows = await this.db
      .select()
      .from(savedSearches)
      .where(eq(savedSearches.handleId, handleId))
      .orderBy(asc(savedSearches.createdAt));
    return {
      searches: rows.map((r) => ({
        id: r.id,
        query: r.query,
        evidence: r.evidence,
        createdAt: r.createdAt.toISOString(),
      })),
      max: MAX_SAVED_SEARCHES,
    };
  }

  /** The saved search matching these criteria, if there is one: what the toggle shows. */
  async find(handleId: string, criteria: SearchCriteria): Promise<string | null> {
    const query = normaliseQuery(criteria.query);
    const evidence = criteria.evidence ?? null;
    if (query === '' && evidence === null) return null;
    const [row] = await this.db
      .select({ id: savedSearches.id })
      .from(savedSearches)
      .where(
        and(
          eq(savedSearches.handleId, handleId),
          eq(savedSearches.query, query),
          evidence === null
            ? sql`${savedSearches.evidence} is null`
            : eq(savedSearches.evidence, evidence),
        ),
      );
    return row?.id ?? null;
  }

  /**
   * Turn alerts on for a search. Idempotent: saving one already saved returns it. The sixth is
   * refused with a sentence the screen shows as it is.
   */
  async save(handleId: string, criteria: SearchCriteria): Promise<{ id: string }> {
    const query = normaliseQuery(criteria.query);
    const evidence = criteria.evidence ?? null;
    if (query === '' && evidence === null) {
      throw new ConflictException('Search for something first, then turn on alerts for it.');
    }
    const existing = await this.find(handleId, { query, evidence });
    if (existing) return { id: existing };

    const [{ n }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(savedSearches)
      .where(eq(savedSearches.handleId, handleId));
    if (n >= MAX_SAVED_SEARCHES) {
      throw new ConflictException(
        `You have ${MAX_SAVED_SEARCHES} saved searches. Remove one in Settings to add this.`,
      );
    }
    const [row] = await this.db
      .insert(savedSearches)
      .values({ handleId, query, evidence })
      // Two taps racing: the unique index keeps one, and the second finds it below.
      .onConflictDoNothing()
      .returning({ id: savedSearches.id });
    return row ?? { id: (await this.find(handleId, { query, evidence }))! };
  }

  /** Turn alerts off. Removing one that is not there, or not yours, is not an error. */
  async remove(handleId: string, id: string): Promise<{ removed: true }> {
    await this.db
      .delete(savedSearches)
      .where(and(eq(savedSearches.id, id), eq(savedSearches.handleId, handleId)));
    return { removed: true };
  }

  /**
   * The weekly run: for every active member with saved searches, count the papers added since
   * their last alert and queue one notification if there are any.
   *
   * **One cut-off for the whole run**, read from the database clock, so a paper added while the
   * run is under way belongs to next week rather than to both or neither. Each member's
   * searches move on to it only after their notification is queued: a run that dies halfway
   * and is retried skips the members it already did, and the job id stops a double queue.
   *
   * A week with nothing new sends nothing, and still moves the searches on.
   */
  async runWeekly(): Promise<{ members: number; alerted: number }> {
    const { rows } = await this.db.execute<{ cutoff: Date }>(sql`select now() as cutoff`);
    const cutoff = new Date(rows[0].cutoff);
    const week = cutoff.toISOString().slice(0, 10);

    const owners = await this.db
      .selectDistinct({ handleId: savedSearches.handleId })
      .from(savedSearches)
      .innerJoin(handles, eq(handles.id, savedSearches.handleId))
      // Suspended and expelled members are not sent engagement mail.
      .where(and(eq(handles.status, 'active'), sql`${savedSearches.lastAlertedAt} < ${cutoff}`));

    let alerted = 0;
    for (const { handleId } of owners) {
      const searches = await this.db
        .select()
        .from(savedSearches)
        .where(eq(savedSearches.handleId, handleId))
        .orderBy(asc(savedSearches.createdAt));

      const digest: SavedSearchDigestPayload = { total: 0, searches: [] };
      for (const s of searches) {
        const found = await this.feed.newMatches(
          { query: s.query, evidence: s.evidence ?? undefined },
          s.lastAlertedAt,
          cutoff,
          DIGEST_PAPERS_PER_SEARCH,
        );
        if (found.count === 0) continue;
        digest.total += found.count;
        digest.searches.push({
          query: s.query,
          evidence: s.evidence,
          count: found.count,
          papers: found.papers,
        });
      }

      if (digest.total > 0) {
        await this.notifications.add(
          'saved_search_digest',
          { handleId, payload: digest, week },
          { jobId: `digest-${handleId}-${week}` },
        );
        alerted++;
      }
      await this.db
        .update(savedSearches)
        .set({ lastAlertedAt: cutoff })
        .where(eq(savedSearches.handleId, handleId));
    }
    this.log.log(`Saved-search alerts: ${alerted} of ${owners.length} member(s) had new papers.`);
    return { members: owners.length, alerted };
  }
}
