import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const TITLE_MAX_LENGTH = 200;
export const BODY_MAX_LENGTH = 20_000;
/** An answer is prose, not an essay; generous enough for a worked reply. */
export const COMMENT_MAX_LENGTH = 10_000;
/** Enough to describe a presentation from several angles; few enough to stay a signal. */
export const MAX_TAGS_PER_POST = 5;

/**
 * S4 composes **questions** only. `type` is deliberately absent rather than defaulted:
 * a case discussion has to travel the EPIC-E gated route (checklist → attestation →
 * publish, S9), so accepting `type` here would open a path that skips it.
 */
export class CreatePostDto {
  /**
   * Optional since the composer stopped asking (Andrew's testing review, item 8): tags carry
   * the clinical meaning, and what was left of the category is the kind of post, which this
   * endpoint already knows. Omitted, the service resolves the one live question category.
   *
   * Still accepted, because the rule is "derive it if you did not say" rather than "you may
   * not say" — and a supplied id is still checked against the case-discussion gate below.
   */
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(TITLE_MAX_LENGTH)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(BODY_MAX_LENGTH)
  body!: string;

  @IsOptional()
  // Any UUID version, deliberately not v4: the clinical taxonomy is seeded with
  // deterministic **uuid5** ids derived from each node's position in the tree, so a v4
  // constraint here rejects every real tag. The id's version is a seeding detail and
  // never something a post should be validated against — existence is, and the service
  // checks that against the vocabulary.
  @IsUUID('all', { each: true })
  @ArrayUnique()
  @ArrayMaxSize(MAX_TAGS_PER_POST)
  tagIds?: string[];

  /** The paper this question discusses, when it was started from one. */
  @IsOptional()
  @IsUUID('all')
  articleId?: string;
}

export class CreateCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(COMMENT_MAX_LENGTH)
  body!: string;

  /** Present → a nested reply; absent → a top-level answer (the kudos-ranked kind). */
  @IsOptional()
  @IsUUID()
  parentCommentId?: string;
}

/**
 * List query. `cursor` is the opaque keyset cursor from the previous page's
 * `nextCursor` — offset pagination would drift as new posts land at the head.
 */
export class ListPostsDto {
  @IsOptional()
  @IsUUID()
  category?: string;

  @IsOptional()
  @IsUUID()
  tag?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

/**
 * Follow a target (EPIC-B §8, S15).
 *
 * `targetType` is validated against `post` alone even though the column and the enum both
 * carry `handle`. Handle-following was judged **not required** on review (2026-08-08), so
 * accepting the value would let a client create rows nothing reads and no screen can undo.
 * The validator, not the enum, is what keeps that shut.
 */
export class CreateFollowDto {
  @IsIn(['post'])
  targetType!: 'post';

  @IsUUID()
  targetId!: string;
}

/**
 * Correcting a question you have just asked (Andrew's testing review, item 1).
 *
 * Title and body only. Tags are not editable here because the composer treats them as part
 * of *filing* rather than wording, and nothing about a typo argues for re-filing; if that
 * turns out to be wrong it is an additive change, where letting it in now would mean the
 * edit route could quietly move a post between subject areas.
 */
export class UpdatePostDto {
  @IsString()
  @MinLength(1)
  @MaxLength(TITLE_MAX_LENGTH)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(BODY_MAX_LENGTH)
  body!: string;
}

/** Correcting an answer or reply. Its parent never changes — that is a different comment. */
export class UpdateCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(COMMENT_MAX_LENGTH)
  body!: string;
}
