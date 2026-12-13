CREATE TABLE "ai_exchanges" (
	"usage_id" uuid PRIMARY KEY NOT NULL,
	"request" jsonb,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error_body" text
);
--> statement-breakpoint
CREATE TABLE "bot_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"member_id" text,
	"summary" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"admin_only" boolean DEFAULT false NOT NULL,
	"private" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bot_state" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "setting_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"changed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_exchanges" ADD CONSTRAINT "ai_exchanges_usage_id_ai_usage_id_fk" FOREIGN KEY ("usage_id") REFERENCES "public"."ai_usage"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bot_events_created_at_index" ON "bot_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "bot_events_kind_created_at_index" ON "bot_events" USING btree ("kind","created_at");--> statement-breakpoint
CREATE INDEX "bot_events_member_id_index" ON "bot_events" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "setting_changes_created_at_index" ON "setting_changes" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "setting_changes_key_created_at_index" ON "setting_changes" USING btree ("key","created_at");--> statement-breakpoint
CREATE TRIGGER bot_events_live AFTER INSERT ON bot_events FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();--> statement-breakpoint
CREATE TRIGGER setting_changes_live AFTER INSERT ON setting_changes FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();--> statement-breakpoint
CREATE TRIGGER bot_state_live AFTER INSERT OR UPDATE ON bot_state FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();--> statement-breakpoint
CREATE TRIGGER ai_usage_live AFTER INSERT ON ai_usage FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();
