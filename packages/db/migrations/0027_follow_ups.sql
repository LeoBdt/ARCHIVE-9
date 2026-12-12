CREATE TABLE "follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" text NOT NULL,
	"about" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"source_message_id" text,
	"private" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"asked_in" text,
	"asked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "follow_ups_member_id_status_index" ON "follow_ups" USING btree ("member_id","status");--> statement-breakpoint
CREATE INDEX "follow_ups_created_at_index" ON "follow_ups" USING btree ("created_at");--> statement-breakpoint
CREATE TRIGGER follow_ups_live AFTER INSERT OR UPDATE ON follow_ups FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();
