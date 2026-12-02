CREATE TABLE "deploy_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sha" text NOT NULL,
	"step" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deploy_steps_step_check" CHECK ("deploy_steps"."step" in ('pulled', 'restarting', 'up', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "releases" ADD COLUMN "screen_lines" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "deploy_steps_created_at_index" ON "deploy_steps" USING btree ("created_at");--> statement-breakpoint
CREATE TRIGGER deploy_steps_live AFTER INSERT ON deploy_steps FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();
