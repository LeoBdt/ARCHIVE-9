import { randomBytes } from "node:crypto";
import postgres from "postgres";
import type { SqlClient } from "./client.ts";
import { TRIAL_KEYS } from "./repositories/settings.ts";

/** The role ARCHIVE-9 takes to read its own database: no login, nothing but the views below. */
export const INTROSPECT_ROLE = "archive9_introspect";
export const INTROSPECT_SCHEMA = "introspect";
/** Someone waits on Discord: short. The evening investigation has time. */
export const INTROSPECT_LIMITS = {
  conversation: { maxRows: 100, timeoutMs: 10_000 },
  reflection: { maxRows: 200, timeoutMs: 20_000 },
} as const;
const CELL_MAX = 300;

const visible = (column: string) => `${column} not in (select id from public.members where opted_out_at is not null)`;

/**
 * What it may read, as views. No message text, no DM detail, nothing from people who asked to
 * be forgotten, nothing about the site's accounts or sessions, no kiosk key or hint.
 */
export const INTROSPECT_VIEWS: Record<string, { about: string; select: string }> = {
  ai_calls: {
    about: "chaque appel d'IA : tâche, modèle, fournisseur (openrouter, groq, gateway = Token Pass de Vercel) et hébergeur, tokens (cached_input_tokens = lus du cache), coût réel et d'où il vient (exact, reported, estimated, free, token-pass, vide = inconnu), pour le pass sa valeur au prix public (pass_usd) et ce qu'il a pris sur l'abonnement (pass_debit_usd), durée, statut, erreur, version",
    select: `select id, run_id, task, provider, model, served_model, upstream_provider, fallback_reason, input_tokens, cached_input_tokens, output_tokens, reasoning_tokens,
      cost_usd, cost_source, pass_usd, pass_debit_usd, duration_ms, status, error, case when task = 'triage' then null else detail end as detail, version, created_at from public.ai_usage`,
  },
  openrouter_snapshots: {
    about: "relevé horaire d'OpenRouter : ce que la clé a dépensé depuis sa création (key_usage_usd), crédits achetés et dépensés du compte",
    select: `select key_usage_usd, credits_usd, credits_used_usd, taken_at from public.openrouter_snapshots`,
  },
  token_pass_snapshots: {
    about: "relevé du Token Pass de Vercel toutes les 5 min, en dollars d'abonnement : alloué du mois (granted_usd), reste, fin du mois, fenêtre de 5 h (plafond, utilisé, début, fin)",
    select: `select granted_usd, remaining_usd, month_ends_at, window_limit_usd, window_used_usd, window_started_at, window_ends_at, taken_at from public.token_pass_snapshots`,
  },
  decisions: {
    about: "ce qu'il a décidé pour chaque message : ignored, silent, replied, reacted, offline ; raison du tri (sauf en MP)",
    select: `select id, run_id, message_id, channel_id, case when guild_id is null then null else channel_name end as channel_name, guild_id is null as in_dm,
      author_id, outcome, case when guild_id is null then null else reason end as reason, addressed, in_agents, interest, created_at
      from public.decisions where ${visible("author_id")}`,
  },
  messages: {
    about: "les messages archivés, sans leur texte : salon, auteur, date, analysés ou pas",
    select: `select id, channel_id, guild_id is null as in_dm, author_id, reply_to_id, created_at, edited_at, analysed_at from public.messages where ${visible("author_id")}`,
  },
  members: {
    about: "les membres : pseudo, bot ou pas, présent sur le serveur, première et dernière fois vu",
    select: `select id, username, display_name, is_bot, is_known_ai_bot, is_server, in_guild, dm_private_at is not null as dm_private, tidied_at, first_seen_at, last_seen_at
      from public.members where opted_out_at is null`,
  },
  fragments: {
    about: "les fragments, versions comprises (superseded_by, deleted_at) : membre, tiroir, nature, confiance, texte",
    select: `select id, ref, number, member_id, category, nature, confidence, content, cardinality(source_message_ids) as sources, reported_by,
      superseded_by, deleted_at, deleted_by, created_at from public.profile_facts where ${visible("member_id")}`,
  },
  fact_operations: {
    about: "ce que le rangement et l'analyse ont fait aux fragments : move, rewrite, merge, delete, drawer ; statut et raison",
    select: `select id, member_id, fact_id, op, status, reason, run, created_at, decided_at, decided_by from public.fact_operations where ${visible("member_id")}`,
  },
  fact_corrections: {
    about: "les corrections et retraits demandés par les membres",
    select: `select member_id, fact_id, content, new_content, reason, source, created_at from public.fact_corrections where ${visible("member_id")}`,
  },
  drawers: { about: "les tiroirs", select: `select key, label, member_id, created_by, reason, created_at from public.fact_categories` },
  summaries: {
    about: "les fiches résumées des dossiers et quand elles ont été écrites",
    select: `select member_id, summary, tagline, fact_count, model, generated_at, fields_at from public.profile_summaries where ${visible("member_id")}`,
  },
  card_fields: {
    about: "les cartes des dossiers : chaque valeur des champs (prénom, âge…) et des lignes que tu as ajoutées, avec ses fragments ; superseded_at rempli = ancienne valeur",
    select: `select f.member_id, f.key, k.label, f.value, f.note, f.fact_refs, f.unsure, f.said_at, f.valid_from, f.superseded_at, f.set_by, f.created_at
      from public.profile_fields f join public.profile_field_keys k on k.key = f.key where ${visible("f.member_id")}`,
  },
  card_lines: {
    about: "les lignes que tu as ajoutées aux cartes, pourquoi, et quand tu les as retirées",
    select: `select e.member_id, e.key, k.label, e.reason, e.added_at, e.removed_at, e.removed_reason
      from public.member_extra_fields e join public.profile_field_keys k on k.key = e.key where ${visible("e.member_id")}`,
  },
  relationships: {
    about: "tes relations : affinité, confiance, ressenti",
    select: `select member_id, affinity, trust, feeling, how_they_treat_me, interaction_count, introduced_at, last_interaction_at from public.relationships where ${visible("member_id")}`,
  },
  relationship_events: {
    about: "chaque variation d'affinité ou de confiance, avec sa raison",
    select: `select id, member_id, affinity_delta, trust_delta, reason, created_at from public.relationship_events where ${visible("member_id")}`,
  },
  self_states: { about: "tes états successifs : humeur, opinions, résolutions, notes (state en JSON)", select: `select version, label, state, source, created_at from public.self_state_versions` },
  feedback: {
    about: "les retours des membres sur toi et le verdict de ta réflexion",
    select: `select id, author_id, content, about, source, created_at, reviewed_at, verdict, verdict_reason from public.feedback where ${visible("author_id")}`,
  },
  skills: {
    about: "les skills, fermées comprises (deleted_at, deleted_by)",
    select: `select id, name, kind, triggers, rule, author_id, usage_count, last_used_at, expires_at, channel_id, member_id, created_at, updated_at, deleted_at, deleted_by from public.skills`,
  },
  actions: {
    about: "les actions sur le serveur (renommer, créer un salon…) : statut, raison d'un refus",
    select: `select id, tool, tier, status, refusal_reason, requested_by, created_at, undone_at from public.actions_log`,
  },
  notebook: {
    about: "ton carnet pour ton créateur : manques (gap), souhaits (wish), et ses réponses",
    select: `select id, kind, content, reason, label, source, status, answer, answered_at, created_at from public.capability_gaps`,
  },
  unit_tasks: {
    about: "ce que tes agents ont à faire ou ont fait : ordres des membres (order) et plan de la réunion du soir (meeting), avec le résultat",
    select: `select id, unit, kind, target, origin, why, asked_by, status, due_at, started_at, ended_at, result, created_at from public.unit_tasks where not private`,
  },
  unit_notes: {
    about: "la mémoire (memory), la personnalité qui évolue (self) et la méthode de travail (method) de chaque agent, versions passées comprises",
    select: `select id, unit, kind, content, reason, member_id, status, replaces, decided_at, decided_by, ended_at, created_at from public.unit_notes
      where not coalesce(status = 'dropped' and decided_at = ended_at and (kind <> 'method' or decided_by = member_id), false)`,
  },
  unit_meetings: {
    about: "les réunions du soir de ton équipe : qui a dit quoi, et le plan",
    select: `select id, called_by, turns, plan, status, started_at, ended_at from public.unit_meetings`,
  },
  releases: { about: "tes versions et leurs changelogs", select: `select id, kind, label, sha, comment, items, created_at from public.releases` },
  images: {
    about: "les images vues et les fichiers lus (kind = file) : type, lu ou pas, modèle, erreur",
    select: `select i.id, i.message_id, i.kind, i.model, i.error, i.created_at, i.described_at from public.message_images i join public.messages m on m.id = i.message_id where ${visible("m.author_id")}`,
  },
  settings: {
    about: "tes réglages (pause, spontanéité, heures de réflexion, budgets…) : valeur, qui l'a changée en dernier (ID du membre) et quand",
    // An opted-out member's ID is blanked, not the row: the setting itself stays readable. The game's trials, and who may see them, stay out.
    select: `select key, value, case when updated_by in (select id from public.members where opted_out_at is not null) then null else updated_by end as updated_by, updated_at from public.settings where key not in (${TRIAL_KEYS.map((key) => `'${key}'`).join(", ")})`,
  },
  screen_keys: {
    about: "les clés des écrans du direct, sans la clé : nom, réglages, création, dernier usage, poids en octets",
    select: `select id, name, settings, pg_column_size(settings) as settings_bytes, pg_column_size(k.*) as row_bytes, created_at, last_used_at from public.screen_keys k`,
  },
  tables: {
    about: "chaque table : lignes vivantes et mortes (versions pas encore nettoyées), poids avec index, derniers nettoyages",
    select: `select relname as name, n_live_tup as live_rows, n_dead_tup as dead_rows, pg_total_relation_size(relid) as total_bytes,
      pg_relation_size(relid) as table_bytes, n_tup_upd as updates, last_vacuum, last_autovacuum from pg_catalog.pg_stat_user_tables where schemaname = 'public'`,
  },
};

/** Runs one read on the views, as the introspection role. */
export interface Introspector {
  run: (query: string, limits?: { maxRows: number; timeoutMs: number }) => Promise<IntrospectResult>;
  close: () => Promise<void>;
}

/**
 * Creates the views and the role allowed to read them, then opens a connection as that role.
 * Its own login, with a fresh password each start: a query can't take back the bot's role,
 * since Postgres only lets a session become the roles its login user belongs to.
 * Run after the migrations.
 */
export async function ensureIntrospection(sqlClient: SqlClient, databaseUrl: string): Promise<Introspector> {
  const password = randomBytes(24).toString("hex");
  await sqlClient.begin(async (tx) => {
    await tx.unsafe(`do $$ begin
      if not exists (select from pg_roles where rolname = '${INTROSPECT_ROLE}') then create role ${INTROSPECT_ROLE}; end if;
    end $$`);
    await tx.unsafe(`alter role ${INTROSPECT_ROLE} with login nosuperuser nocreatedb nocreaterole noinherit password '${password}'`);
    await tx.unsafe(`alter role ${INTROSPECT_ROLE} set default_transaction_read_only = on`);
    // Rebuilt each start, so a column taken out of a view is really gone.
    await tx.unsafe(`drop schema if exists ${INTROSPECT_SCHEMA} cascade`);
    await tx.unsafe(`create schema ${INTROSPECT_SCHEMA}`);
    for (const [name, view] of Object.entries(INTROSPECT_VIEWS)) {
      await tx.unsafe(`create view ${INTROSPECT_SCHEMA}.${name} as ${view.select}`);
    }
    await tx.unsafe(`revoke all on schema public from ${INTROSPECT_ROLE}`);
    await tx.unsafe(`revoke all on all tables in schema public from ${INTROSPECT_ROLE}`);
    await tx.unsafe(`grant usage on schema ${INTROSPECT_SCHEMA} to ${INTROSPECT_ROLE}`);
    await tx.unsafe(`grant select on all tables in schema ${INTROSPECT_SCHEMA} to ${INTROSPECT_ROLE}`);
  });
  const url = new URL(databaseUrl);
  url.username = INTROSPECT_ROLE;
  url.password = password;
  const client = postgres(url.toString(), {
    max: 2,
    onnotice: () => undefined,
    connection: { application_name: "archive9-introspect", search_path: INTROSPECT_SCHEMA },
  });
  return { run: (query, limits) => runIntrospection(client, query, limits), close: () => client.end({ timeout: 5 }) };
}

/** Why a query can't run, or null. Only one read, of the views. */
export function introspectProblem(query: string): string | null {
  const q = query.trim().replace(/;\s*$/, "");
  if (!q) return "requête vide";
  if (q.length > 4_000) return "requête trop longue (4 000 caractères au plus)";
  if (!/^(select|with)\b/i.test(q)) return "seulement un select (ou with … select)";
  if (q.includes(";")) return "une seule requête à la fois";
  return null;
}

export type IntrospectResult = { ok: true; columns: string[]; rows: Record<string, unknown>[]; truncated: boolean } | { ok: false; error: string };

/** A read-only transaction, within a row and time limit, long values cut. */
async function runIntrospection(client: SqlClient, query: string, limits: { maxRows: number; timeoutMs: number } = INTROSPECT_LIMITS.conversation): Promise<IntrospectResult> {
  const problem = introspectProblem(query);
  if (problem) return { ok: false, error: problem };
  const q = query.trim().replace(/;\s*$/, "");
  try {
    const rows = await client.begin("read only", async (tx) => {
      await tx.unsafe(`set local statement_timeout = ${String(Math.round(limits.timeoutMs))}`);
      return tx.unsafe<Record<string, unknown>[]>(`select * from (${q}) as q limit ${String(limits.maxRows + 1)}`);
    });
    const list = [...rows].slice(0, limits.maxRows).map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cell(v)])));
    return { ok: true, columns: Object.keys(list[0] ?? {}), rows: list, truncated: rows.length > limits.maxRows };
  } catch (error) {
    return { ok: false, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) };
  }
}

function cell(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  const text = typeof value === "string" ? value : value !== null && typeof value === "object" ? JSON.stringify(value) : value;
  return typeof text === "string" && text.length > CELL_MAX ? `${text.slice(0, CELL_MAX - 1)}…` : text;
}

/** The views and their columns, for the tool's description. */
export function describeIntrospection(): string {
  return Object.entries(INTROSPECT_VIEWS)
    .map(([name, v]) => {
      const columns = /select\s+([\s\S]+?)\s+from\s+(?:public|pg_catalog)\./i.exec(v.select)?.[1] ?? "";
      const names = columns
        .split(/,(?![^(]*\))/)
        .map((c) => /(?:\bas\s+)?(\w+)\s*$/i.exec(c.trim())?.[1] ?? c.trim())
        .join(", ");
      return `- ${name} (${v.about}) : ${names}`;
    })
    .join("\n");
}
