import type { SqlClient } from "./client.ts";

/** The desk screen's Postgres user: reads a few columns, writes nothing. */
export const SCREEN_DB_ROLE = "archive9_screen";

/**
 * Every column the screen may read. No message, fragment, skill rule or notebook text: it
 * shows who, what kind and how many, never what was said.
 */
export const SCREEN_COLUMNS: Record<string, string[]> = {
  members: ["id", "username", "display_name", "avatar", "is_server", "is_bot", "opted_out_at", "joined_at"],
  messages: ["id", "guild_id", "channel_id", "author_id", "created_at"],
  profile_facts: ["id", "ref", "member_id", "category", "source_message_ids", "superseded_by", "deleted_at", "created_at"],
  fact_categories: ["key", "label"],
  relationships: ["member_id", "affinity"],
  relationship_events: ["id", "member_id", "affinity_delta", "created_at"],
  self_state_versions: ["version", "label", "state", "source", "created_at"],
  skills: ["id", "name", "author_id", "deleted_at", "created_at"],
  fact_operations: ["id", "op", "status", "created_at"],
  releases: ["id", "kind", "label", "sha", "screen_lines", "created_at"],
  deploy_steps: ["id", "sha", "step", "created_at"],
  decisions: ["id", "outcome", "guild_id", "channel_id", "channel_name", "author_id", "created_at"],
  ai_usage: ["id", "task", "fallback_reason", "cost_usd", "created_at"],
  actions_log: ["id", "tool", "status", "created_at"],
  capability_gaps: ["id", "kind", "created_at"],
};

/** The daily caps in force, the only setting the screen reads (for its budget alerts). */
export const SCREEN_BUDGETS_VIEW = "screen_budgets";

/** The tidy's rows with how many fragments each merge folded, never their text. */
export const SCREEN_TIDY_VIEW = "screen_tidy";

/** Creates or updates the screen's user. Run by the bot after its migrations. */
export async function ensureScreenRole(sql: SqlClient, password: string): Promise<void> {
  if (!/^[A-Za-z0-9]{16,}$/.test(password)) throw new Error("SCREEN_DB_PASSWORD: 16+ letters and digits");
  await sql.unsafe(`do $$ begin
    if not exists (select from pg_roles where rolname = '${SCREEN_DB_ROLE}') then create role ${SCREEN_DB_ROLE} login; end if;
  end $$`);
  await sql.unsafe(`alter role ${SCREEN_DB_ROLE} login password '${password}'`);
  const [db] = await sql<{ name: string }[]>`select current_database() as name`;
  await sql.unsafe(`grant connect on database "${db?.name ?? ""}" to ${SCREEN_DB_ROLE}`);
  await sql.unsafe(`grant usage on schema public to ${SCREEN_DB_ROLE}`);
  await sql.unsafe(`create or replace view ${SCREEN_BUDGETS_VIEW} as select value from settings where key = 'budgets_in_force'`);
  // New columns go last: `create or replace view` refuses to move or rename existing ones.
  await sql.unsafe(`create or replace view ${SCREEN_TIDY_VIEW} as
    select id, op, status, created_at, decided_at,
      case when op = 'merge' then coalesce(jsonb_array_length(details->'merged'), 0) else 0 end as merged,
      member_id
    from fact_operations where op not like 'field\\_%'`);
  // Start from nothing each time, so a column dropped from the list is really taken back.
  await sql.unsafe(`revoke all on all tables in schema public from ${SCREEN_DB_ROLE}`);
  for (const [table, columns] of Object.entries(SCREEN_COLUMNS)) {
    await sql.unsafe(`grant select (${columns.join(", ")}) on ${table} to ${SCREEN_DB_ROLE}`);
  }
  await sql.unsafe(`grant select on ${SCREEN_BUDGETS_VIEW}, ${SCREEN_TIDY_VIEW} to ${SCREEN_DB_ROLE}`);
}
