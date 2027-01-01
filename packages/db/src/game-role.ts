import type { SqlClient } from "./client.ts";
import { GAME_CHANNELS_VIEW } from "./game-store.ts";

/** The game server's Postgres user: writes the game's tables, and reads next to nothing else. */
export const GAME_DB_ROLE = "archive9_game";

const GAME_TABLES = ["game_players", "game_discoveries", "game_items"];
/** Money: it writes there and never erases. `/oublie-moi` does, as the owner of the tables. */
const GAME_LEDGERS = ["game_moves", "game_paid_out"];

/** Creates or updates the game's user. Run by the bot after its migrations. */
export async function ensureGameRole(sql: SqlClient, password: string): Promise<void> {
  if (!/^[A-Za-z0-9]{16,}$/.test(password)) throw new Error("GAME_DB_PASSWORD: 16+ letters and digits");
  await sql.unsafe(`do $$ begin
    if not exists (select from pg_roles where rolname = '${GAME_DB_ROLE}') then create role ${GAME_DB_ROLE} login; end if;
  end $$`);
  await sql.unsafe(`alter role ${GAME_DB_ROLE} login password '${password}'`);
  const [db] = await sql<{ name: string }[]>`select current_database() as name`;
  await sql.unsafe(`grant connect on database "${db?.name ?? ""}" to ${GAME_DB_ROLE}`);
  await sql.unsafe(`grant usage on schema public to ${GAME_DB_ROLE}`);
  // Each public text channel with its rank among all those ever listened to, as `channelPlaces` counts them (a test compares).
  // The game's server learns nothing of the private ones, their ID included.
  await sql.unsafe(`create or replace view ${GAME_CHANNELS_VIEW} as
    with lists as (
      select c.created_at, c.id::text as change, l.side, l.list
      from setting_changes c cross join lateral (values (0, c.before), (1, c.after)) l(side, list)
      where c.key = 'listened_channel_ids'
      union all
      select 'infinity', '', 0, value from settings where key = 'listened_channel_ids'
    ), seen as (
      select e.id #>> '{}' as id, row_number() over (order by lists.created_at, lists.change, lists.side, e.n) as turn
      from lists cross join lateral jsonb_array_elements(case when jsonb_typeof(lists.list) = 'array' then lists.list else '[]' end) with ordinality e(id, n)
      where jsonb_typeof(e.id) = 'string'
    ), ranked as (
      select id, (row_number() over (order by min(turn)) - 1)::int as place from seen group by id
    )
    select ranked.id, ranked.place
    from ranked
    join settings on settings.key = 'channel_directory'
    cross join lateral jsonb_array_elements(settings.value) room
    where room->>'id' = ranked.id and room->'isPublic' = 'true' and coalesce(room->'voice', 'false') <> 'true'`);
  // Start from nothing each time, so what is dropped from the list is really taken back.
  await sql.unsafe(`revoke all on all tables in schema public from ${GAME_DB_ROLE}`);
  await sql.unsafe(`grant select, insert, update, delete on ${GAME_TABLES.join(", ")} to ${GAME_DB_ROLE}`);
  await sql.unsafe(`grant select, insert, update on ${GAME_LEDGERS.join(", ")} to ${GAME_DB_ROLE}`);
  await sql.unsafe(`grant select (id, opted_out_at) on members to ${GAME_DB_ROLE}`);
  await sql.unsafe(`grant select on ${GAME_CHANNELS_VIEW} to ${GAME_DB_ROLE}`);
}
