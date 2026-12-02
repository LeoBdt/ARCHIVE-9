ALTER TABLE "members" ADD COLUMN "joined_at" timestamp with time zone;
--> statement-breakpoint
CREATE TRIGGER members_joined_live AFTER UPDATE OF joined_at ON members FOR EACH STATEMENT EXECUTE FUNCTION archive9_notify_site();
