CREATE TYPE "public"."cost_source" AS ENUM('exact', 'reported', 'estimated', 'free');--> statement-breakpoint
CREATE TABLE "openrouter_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_usage_usd" numeric(14, 8) NOT NULL,
	"credits_usd" numeric(14, 8),
	"credits_used_usd" numeric(14, 8),
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "cost_source" "cost_source";--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "generation_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "cost_checks" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "openrouter_snapshots_taken_at_index" ON "openrouter_snapshots" USING btree ("taken_at");--> statement-breakpoint
UPDATE "ai_usage" SET "cost_source" = CASE
  WHEN "provider" = 'groq' THEN 'free'::cost_source
  WHEN "provider" = 'tavily' OR "task" = 'voice' THEN 'estimated'::cost_source
  WHEN "cost_usd" IS NOT NULL THEN 'reported'::cost_source
END;
