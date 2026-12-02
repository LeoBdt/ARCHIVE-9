ALTER TABLE "screen_keys" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "screen_keys" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;