-- "Discuss this paper" (pilot feedback, December 2026): the paper a question was started from.
-- Nullable, so every existing post is untouched. If a paper is ever deleted the discussion stays.
ALTER TABLE "community"."posts" ADD COLUMN "article_id" uuid;--> statement-breakpoint
ALTER TABLE "community"."posts" ADD CONSTRAINT "posts_article_id_articles_id_fk"
  FOREIGN KEY ("article_id") REFERENCES "research"."articles"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX "posts_article_idx" ON "community"."posts" ("article_id", "created_at")
  WHERE "article_id" IS NOT NULL;
