CREATE TABLE "game_discoveries" (
	"member_id" text NOT NULL,
	"kind" text NOT NULL,
	"place_id" text NOT NULL,
	"found_at" timestamp with time zone NOT NULL,
	CONSTRAINT "game_discoveries_member_id_kind_place_id_pk" PRIMARY KEY("member_id","kind","place_id")
);
--> statement-breakpoint
CREATE TABLE "game_items" (
	"member_id" text NOT NULL,
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"got_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_items_member_id_kind_item_id_pk" PRIMARY KEY("member_id","kind","item_id")
);
--> statement-breakpoint
CREATE TABLE "game_players" (
	"member_id" text PRIMARY KEY NOT NULL,
	"first_played_at" timestamp with time zone DEFAULT now() NOT NULL,
	"look" jsonb,
	"pet" text,
	"options" jsonb,
	"notes" jsonb,
	"pose" jsonb
);
--> statement-breakpoint
ALTER TABLE "game_discoveries" ADD CONSTRAINT "game_discoveries_member_id_game_players_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."game_players"("member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_items" ADD CONSTRAINT "game_items_member_id_game_players_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."game_players"("member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;