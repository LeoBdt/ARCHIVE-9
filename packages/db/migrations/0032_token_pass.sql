ALTER TYPE "public"."cost_source" ADD VALUE 'token-pass';--> statement-breakpoint
CREATE TABLE "token_pass_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"granted_usd" numeric(14, 8) NOT NULL,
	"remaining_usd" numeric(14, 8) NOT NULL,
	"month_ends_at" timestamp with time zone,
	"window_limit_usd" numeric(14, 8),
	"window_used_usd" numeric(14, 8),
	"window_started_at" timestamp with time zone,
	"window_ends_at" timestamp with time zone,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "cached_input_tokens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "pass_usd" numeric(12, 8);--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "pass_debit_usd" numeric(12, 8);--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "pass_exact" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "token_pass_snapshots_taken_at_index" ON "token_pass_snapshots" USING btree ("taken_at");