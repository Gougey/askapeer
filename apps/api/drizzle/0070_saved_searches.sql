-- Saved Research searches, for the weekly "new papers" alert (pilot feedback item 2, agreed
-- with Adrian on 13 December 2026).
--
-- Sam asked to follow a topic such as rotator cuff. Tag following and the personalised feed
-- were both built and reversed, so this is the lighter version: a member saves a search they
-- have already run, and once a week is told about papers added since that match it. Research
-- itself stays the same for everyone.
--
-- A search is its **keyword and type of paper** only. Sort and period are left out: an alert
-- is always about what is new. The keyword is stored lowercased with its spaces collapsed, so
-- "Rotator  Cuff" and "rotator cuff" are one search, which is what the unique index relies on.
--
-- `last_alerted_at` is where the next alert starts counting from. It starts at the moment of
-- saving, so the first alert is about papers added after you asked, not the back catalogue.
--
-- Keyed by handle and private, like saved articles: no endpoint returns another member's.
-- At most five per member, enforced in the service, where the message can say what to do.
CREATE TABLE IF NOT EXISTS "research"."saved_searches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "handle_id" uuid NOT NULL
    REFERENCES "community"."handles"("id") ON DELETE CASCADE,
  "query" text NOT NULL DEFAULT '',
  "evidence" "research"."evidence_type",
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "last_alerted_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "saved_searches_not_empty" CHECK ("query" <> '' OR "evidence" IS NOT NULL)
);--> statement-breakpoint
-- NULLS NOT DISTINCT so two keyword-only searches with the same words are one, not two.
CREATE UNIQUE INDEX IF NOT EXISTS "saved_searches_unique"
  ON "research"."saved_searches" ("handle_id", "query", "evidence") NULLS NOT DISTINCT;--> statement-breakpoint
-- The weekly job walks the members who have any; the toggle looks up one member's.
CREATE INDEX IF NOT EXISTS "saved_searches_handle_idx" ON "research"."saved_searches" ("handle_id");
