-- Keys made before screens had names get one from their first characters, to rename in Admin.
ALTER TABLE "screen_keys" ADD COLUMN "name" text;--> statement-breakpoint
UPDATE "screen_keys" SET "name" = 'Écran ' || "hint";--> statement-breakpoint
ALTER TABLE "screen_keys" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "screen_keys" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;
