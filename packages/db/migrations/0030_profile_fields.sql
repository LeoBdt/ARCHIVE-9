CREATE TABLE "member_extra_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" text NOT NULL,
	"key" text NOT NULL,
	"reason" text NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_reason" text
);
--> statement-breakpoint
CREATE TABLE "profile_field_keys" (
	"key" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" text NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"note" text,
	"fact_refs" text[] DEFAULT '{}'::text[] NOT NULL,
	"unsure" boolean DEFAULT false NOT NULL,
	"said_at" timestamp with time zone,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL,
	"superseded_at" timestamp with time zone,
	"set_by" text DEFAULT 'archive-9' NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "hidden_fields" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_summaries" ADD COLUMN "fields_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "member_extra_fields" ADD CONSTRAINT "member_extra_fields_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_extra_fields" ADD CONSTRAINT "member_extra_fields_key_profile_field_keys_key_fk" FOREIGN KEY ("key") REFERENCES "public"."profile_field_keys"("key") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "profile_fields" ADD CONSTRAINT "profile_fields_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_fields" ADD CONSTRAINT "profile_fields_key_profile_field_keys_key_fk" FOREIGN KEY ("key") REFERENCES "public"."profile_field_keys"("key") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "member_extra_fields_live_idx" ON "member_extra_fields" USING btree ("member_id","key") WHERE "member_extra_fields"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "member_extra_fields_member_id_index" ON "member_extra_fields" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "profile_fields_current_idx" ON "profile_fields" USING btree ("member_id") WHERE "profile_fields"."superseded_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "profile_fields_one_current_idx" ON "profile_fields" USING btree ("member_id","key") WHERE "profile_fields"."superseded_at" is null;--> statement-breakpoint
CREATE INDEX "profile_fields_member_id_key_valid_from_index" ON "profile_fields" USING btree ("member_id","key","valid_from");--> statement-breakpoint
-- The six fields everyone has.
INSERT INTO "profile_field_keys" ("key", "label", "created_by") VALUES
  ('first_name', 'Prénom', 'system'),
  ('age', 'Âge', 'system'),
  ('city', 'Ville', 'system'),
  ('occupation', 'Études / travail', 'system'),
  ('main_game', 'Joue surtout à', 'system'),
  ('languages', 'Langues', 'system')
ON CONFLICT DO NOTHING;
