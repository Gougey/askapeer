-- Push notifications (December 2026). One row per phone or browser a member has switched on.
-- Handle-scoped, like every community table. Rows are deleted, not marked: a device that has
-- gone is not something to keep a record of.
CREATE TABLE "community"."push_subscriptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "handle_id" uuid NOT NULL REFERENCES "community"."handles"("id") ON DELETE CASCADE,
  -- Native apps would add 'apns' and 'fcm'.
  "transport" text DEFAULT 'web_push' NOT NULL CHECK ("transport" IN ('web_push')),
  "endpoint" text NOT NULL UNIQUE,
  "p256dh" text NOT NULL,
  "auth" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX "push_subscriptions_handle_idx" ON "community"."push_subscriptions" ("handle_id");
