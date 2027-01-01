CREATE TABLE "game_portraits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" text NOT NULL,
	"avatar" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"code" jsonb NOT NULL,
	"look" jsonb,
	"subject" text,
	"says" text,
	"cost_usd" numeric(12, 8) DEFAULT 0 NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_portraits" ADD CONSTRAINT "game_portraits_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_portraits_asked_at_index" ON "game_portraits" USING btree ("asked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "game_portraits_one_waiting" ON "game_portraits" USING btree ("member_id") WHERE "game_portraits"."status" in ('waiting', 'asking');--> statement-breakpoint
CREATE TRIGGER game_portraits_live AFTER INSERT ON game_portraits FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();
