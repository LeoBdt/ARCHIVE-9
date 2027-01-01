CREATE TABLE "game_moves" (
	"id" uuid PRIMARY KEY NOT NULL,
	"member_id" text NOT NULL,
	"way" text NOT NULL,
	"kind" text NOT NULL,
	"item_id" text NOT NULL,
	"amount" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"why" text,
	"tries" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	CONSTRAINT "game_moves_amount" CHECK ("game_moves"."amount" > 0),
	CONSTRAINT "game_moves_way" CHECK ("game_moves"."way" in ('purchase', 'reward')),
	CONSTRAINT "game_moves_status" CHECK ("game_moves"."status" in ('pending', 'applied', 'refused'))
);
--> statement-breakpoint
CREATE TABLE "game_paid_out" (
	"hour" timestamp with time zone PRIMARY KEY NOT NULL,
	"amount" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_moves" ADD CONSTRAINT "game_moves_member_id_game_players_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."game_players"("member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_moves_one_reward" ON "game_moves" USING btree ("member_id","kind","item_id") WHERE "game_moves"."way" = 'reward';--> statement-breakpoint
CREATE UNIQUE INDEX "game_moves_one_purchase" ON "game_moves" USING btree ("member_id","kind","item_id") WHERE "game_moves"."way" = 'purchase' and "game_moves"."status" <> 'refused';--> statement-breakpoint
CREATE INDEX "game_moves_due" ON "game_moves" USING btree ("next_at") WHERE "game_moves"."status" = 'pending';