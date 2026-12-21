CREATE TABLE "unit_meetings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"called_by" text,
	"days" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"turns" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"plan" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "unit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit" smallint NOT NULL,
	"kind" text NOT NULL,
	"content" text NOT NULL,
	"reason" text,
	"member_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"replaces" uuid,
	"meeting_id" uuid,
	"before" jsonb,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unit_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unit" smallint NOT NULL,
	"kind" text NOT NULL,
	"target" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"origin" text NOT NULL,
	"why" text,
	"asked_by" text,
	"channel_id" text,
	"message_id" text,
	"private" boolean DEFAULT false NOT NULL,
	"meeting_id" uuid,
	"status" text DEFAULT 'waiting' NOT NULL,
	"due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "unit_meetings_started_at_index" ON "unit_meetings" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "unit_notes_unit_status_index" ON "unit_notes" USING btree ("unit","status");--> statement-breakpoint
CREATE INDEX "unit_notes_member_id_index" ON "unit_notes" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "unit_tasks_status_due_at_index" ON "unit_tasks" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "unit_tasks_unit_created_at_index" ON "unit_tasks" USING btree ("unit","created_at");--> statement-breakpoint
-- « L'équipe » follows a meeting as it is said. Only the table name travels, never the text.
CREATE TRIGGER unit_tasks_live AFTER INSERT OR UPDATE ON unit_tasks FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();--> statement-breakpoint
CREATE TRIGGER unit_notes_live AFTER INSERT OR UPDATE ON unit_notes FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();--> statement-breakpoint
CREATE TRIGGER unit_meetings_live AFTER INSERT OR UPDATE ON unit_meetings FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();
