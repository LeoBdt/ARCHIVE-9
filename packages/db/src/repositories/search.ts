import { meaningQuery, type SearchKind, type SearchMode, type SearchQuery } from "@archive-9/core";
import { sql, type SQL } from "drizzle-orm";
import type { Database } from "../client.ts";
import { decisions } from "../schema.ts";
import { vectorLiteral } from "./vectors.ts";
import { mergedTarget } from "./fragments.ts";
import { closedMessages, opens } from "./private-dms.ts";
import { readableBy } from "./site-pages.ts";

export interface SearchViewer {
  id: string;
  isAdmin: boolean;
}

export interface SearchOptions {
  /** Channels everyone on the server can read: messages elsewhere stay hidden. */
  publicChannelIds: string[];
  limit?: number;
  /** `both` by default; without a vector it is words only. */
  mode?: SearchMode;
  /** The query embedded, for fragments by meaning. */
  vector?: number[] | null;
  /** Fragments found by meaning below this similarity are left out. */
  minSimilarity?: number;
  /** Messages of this channel only. The caller has checked the viewer may read it. */
  channelId?: string;
}

export interface FragmentHit {
  id: string;
  ref: string;
  memberId: string;
  memberName: string;
  avatar: string | null;
  category: string;
  categoryLabel: string | null;
  nature: string;
  confidence: number;
  content: string;
  createdAt: string;
  /** Word match score, 0 when found by meaning only. */
  score: number;
  /** Cosine similarity to the query, when found by meaning. */
  similarity: number | null;
}

export interface MessageHit {
  id: string;
  channelId: string;
  guildId: string | null;
  authorId: string;
  authorName: string;
  avatar: string | null;
  content: string;
  images: string[] | null;
  files: { name: string; summary: string | null; problem: string | null }[] | null;
  createdAt: string;
  score: number;
}

export interface DossierHit {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
  tagline: string | null;
  facts: number;
}

export interface SkillHit {
  id: string;
  name: string;
  kind: string;
  rule: string;
  authorName: string | null;
  createdAt: string;
}

export interface JournalHit {
  id: string;
  messageId: string;
  channelName: string | null;
  authorName: string;
  content: string | null;
  sent: string | null;
  createdAt: string;
}

export interface RelationHit {
  memberId: string;
  memberName: string;
  affinityDelta: number;
  trustDelta: number;
  reason: string;
  createdAt: string;
}

export interface SearchResults {
  fragments: FragmentHit[];
  messages: MessageHit[];
  dossiers: DossierHit[];
  skills: SkillHit[];
  journal: JournalHit[];
  relations: RelationHit[];
  /** People the `@` filters matched. */
  people: { id: string; name: string }[];
}

const norm = (col: SQL) => sql`a9_unaccent(lower(${col}))`;

/** Words (French stemming, accents ignored) or close spellings, plus exact phrases. */
function matches(col: SQL, q: SearchQuery, ftsCol?: SQL): SQL | null {
  const parts: SQL[] = [];
  if (q.text) {
    parts.push(sql`(to_tsvector('french', a9_unaccent(${ftsCol ?? col})) @@ websearch_to_tsquery('french', a9_unaccent(${q.text})) or a9_unaccent(lower(${q.text})) <% ${norm(col)})`);
  }
  for (const phrase of q.phrases) parts.push(sql`${norm(col)} like '%' || a9_unaccent(lower(${phrase})) || '%'`);
  return parts.length ? sql.join(parts, sql` and `) : null;
}

function score(col: SQL, q: SearchQuery): SQL {
  if (!q.text) return sql`0`;
  return sql`(ts_rank(to_tsvector('french', a9_unaccent(${col})), websearch_to_tsquery('french', a9_unaccent(${q.text}))) + word_similarity(a9_unaccent(lower(${q.text})), ${norm(col)}))`;
}

const where = (parts: (SQL | null | undefined)[]) => {
  const kept = parts.filter((p): p is SQL => Boolean(p));
  return kept.length ? sql`where ${sql.join(kept, sql` and `)}` : sql``;
};

const inList = (ids: string[]) => sql.join(ids.map((id) => sql`${id}`), sql`, `);

/** Members whose current or former name, or username, matches each `@` filter. */
async function resolvePeople(db: Database, names: string[]): Promise<{ id: string; name: string }[]> {
  const found = new Map<string, string>();
  for (const name of names.slice(0, 5)) {
    const rows = await db.execute<{ id: string; name: string }>(sql`
      select id, coalesce(display_name, username) as name from members
      where is_server = false and (
        ${norm(sql`coalesce(display_name, '')`)} like a9_unaccent(lower(${name})) || '%'
        or ${norm(sql`username`)} like a9_unaccent(lower(${name})) || '%'
        or exists (select 1 from jsonb_array_elements(name_history) h where a9_unaccent(lower(h->>'name')) like a9_unaccent(lower(${name})) || '%')
        or id = ${name})
      order by last_seen_at desc limit 5`);
    for (const r of rows) found.set(r.id, r.name);
  }
  return [...found].map(([id, name]) => ({ id, name }));
}

const wants = (q: SearchQuery, kind: SearchKind) => q.kind === null || q.kind === kind;

/** `après:` and `avant:` on a date column, the `avant:` day included. */
function period(col: SQL, q: Partial<Pick<SearchQuery, "after" | "before">>): (SQL | null)[] {
  return [
    q.after ? sql`${col} >= ${q.after.toISOString()}::timestamptz` : null,
    q.before ? sql`${col} < ${new Date(q.before.getTime() + 24 * 60 * 60_000).toISOString()}::timestamptz` : null,
  ];
}

type FragmentFilters = Partial<Pick<SearchQuery, "drawer" | "nature" | "after" | "before">>;

/** Current fragments (`f`) of these people, in a drawer (`c`), of a nature, in a period. */
function fragmentFilters(q: FragmentFilters, personIds: string[]): (SQL | null)[] {
  return [
    sql`f.superseded_by is null and f.deleted_at is null`,
    personIds.length ? sql`f.member_id in (${inList(personIds)})` : null,
    q.drawer ? sql`(${norm(sql`c.label`)} like a9_unaccent(lower(${q.drawer})) || '%' or f.category = ${q.drawer})` : null,
    q.nature ? sql`f.nature = ${q.nature}` : null,
    ...period(sql`f.created_at`, q),
  ];
}

export interface SimilarOptions extends FragmentFilters {
  memberIds?: string[];
  limit?: number;
  min?: number;
}

/** Current fragments closest in meaning to a vector, with the search bar's filters. */
export async function similarFacts(db: Database, vector: number[], options: SimilarOptions = {}): Promise<FragmentHit[]> {
  const near = sql`${vectorLiteral(vector)}::vector`;
  const rows = await db.execute<FragmentHit & Record<string, unknown>>(sql`
    select n.id, n.ref, n."memberId", n."memberName", n.avatar, n.category, n."categoryLabel", n.nature, n.confidence, n.content, n."createdAt", 0::float8 as score, n.similarity
    from (
      select f.id, f.ref, f.member_id as "memberId", coalesce(m.display_name, m.username) as "memberName", m.avatar,
        f.category, c.label as "categoryLabel", f.nature, f.confidence, f.content, f.created_at as "createdAt",
        (1 - (e.embedding <=> ${near}))::float8 as similarity
      from fact_embeddings e
      join profile_facts f on f.id = e.fact_id
      join members m on m.id = f.member_id and m.opted_out_at is null
      left join fact_categories c on c.key = f.category
      ${where(fragmentFilters(options, options.memberIds ?? []))}
      order by e.embedding <=> ${near}
      limit ${options.limit ?? 10}
    ) n
    order by n.similarity desc`);
  return rows.filter((r) => (r.similarity ?? 0) >= (options.min ?? 0.5));
}

const FUSION_K = 60;

/**
 * One ranking from the fragments found by words and by meaning (reciprocal rank fusion):
 * what both find comes first, then the two lists take turns.
 */
export function fuseFragments(byWords: FragmentHit[], byMeaning: FragmentHit[]): FragmentHit[] {
  const fused = new Map<string, { hit: FragmentHit; score: number }>();
  byWords.forEach((hit, i) => fused.set(hit.id, { hit, score: 1 / (FUSION_K + i + 1) }));
  byMeaning.forEach((hit, i) => {
    const score = 1 / (FUSION_K + i + 1);
    const found = fused.get(hit.id);
    fused.set(hit.id, found ? { hit: { ...found.hit, similarity: hit.similarity }, score: found.score + score } : { hit, score });
  });
  return [...fused.values()].sort((a, b) => b.score - a.score).map((x) => x.hit);
}

/**
 * The search engine behind the site's Archives page and ARCHIVE-9's own search tool. Every
 * kind is searched at once; filters that don't apply to a kind leave it empty. With a vector,
 * fragments are also found by meaning, with the same filters, in the same ranking.
 */
export async function searchArchives(db: Database, q: SearchQuery, viewer: SearchViewer, options: SearchOptions): Promise<SearchResults> {
  const limit = Math.min(options.limit ?? 20, 50);
  const people = q.people.length ? await resolvePeople(db, q.people) : [];
  const personIds = people.map((p) => p.id);
  const noPerson = q.people.length > 0 && personIds.length === 0;
  const empty: SearchResults = { fragments: [], messages: [], dossiers: [], skills: [], journal: [], relations: [], people };
  if (noPerson) return empty;
  const mode = options.mode ?? "both";
  const byWords = mode !== "vector";
  const vector = mode !== "text" && meaningQuery(q) ? (options.vector ?? null) : null;
  const hasWords = Boolean(q.text || q.phrases.length);
  const onlyFragments = q.refs.length > 0 || Boolean(q.drawer) || Boolean(q.nature);
  // A merged fragment's identifier finds the one it went into.
  const refs = await Promise.all(q.refs.map(async (r) => (await mergedTarget(db, r)) ?? r));

  const fragmentText = matches(sql`f.content`, q);
  const fragmentsByWords =
    byWords && wants(q, "fragments") && (hasWords || onlyFragments || personIds.length)
      ? await db.execute<FragmentHit & Record<string, unknown>>(sql`
        select * from (
          select f.id, f.ref,
            f.member_id as "memberId", coalesce(m.display_name, m.username) as "memberName", m.avatar,
            f.category, c.label as "categoryLabel", f.nature, f.confidence, f.content, f.created_at as "createdAt",
            ${score(sql`f.content`, q)}::float8 as score, null::float8 as similarity
          from profile_facts f
          join members m on m.id = f.member_id and m.opted_out_at is null
          left join fact_categories c on c.key = f.category
          ${where([...fragmentFilters(q, personIds), fragmentText, refs.length ? sql`f.ref in (${inList(refs)})` : null])}
        ) hits
        order by score desc, "createdAt" desc
        limit ${limit}`)
      : [];
  const fragmentsByMeaning = vector
    ? await similarFacts(db, vector, { drawer: q.drawer, nature: q.nature, after: q.after, before: q.before, memberIds: personIds, limit, min: options.minSimilarity })
    : [];
  const fragments = fuseFragments([...fragmentsByWords], fragmentsByMeaning).slice(0, limit);
  // Other kinds are found by words only.
  const others = byWords && !onlyFragments;

  // Public channels for everyone; DMs only for their member, or for admins.
  const publicOnes = options.publicChannelIds.length ? sql`m.channel_id in (${inList(options.publicChannelIds)})` : sql`false`;
  const visible = options.channelId
    ? sql`m.channel_id = ${options.channelId}`
    : viewer.isAdmin
    ? // Not those of someone who made their DMs private: the bot's answers there are in the same channel.
      sql`(${publicOnes} or (m.guild_id is null and not exists (select 1 from messages o join members p on p.id = o.author_id where o.channel_id = m.channel_id and p.id <> ${viewer.id} and p.dm_private_at is not null)))`
    : sql`(${publicOnes} or (m.guild_id is null and exists (select 1 from messages o where o.channel_id = m.channel_id and o.author_id = ${viewer.id})))`;
  const attached = sql`(select string_agg(case when i.kind = 'file' then coalesce(i.name, '') || ' ' else '' end || coalesce(i.description, ''), ' ') from message_images i where i.message_id = m.id)`;
  const messageText = matches(sql`(m.content || ' ' || coalesce(${attached}, ''))`, q, sql`m.content`);
  const messages =
    others && wants(q, "messages") && (hasWords || personIds.length)
      ? await db.execute<MessageHit & Record<string, unknown>>(sql`
        select m.id, m.channel_id as "channelId", m.guild_id as "guildId", m.author_id as "authorId",
          coalesce(a.display_name, a.username) as "authorName", a.avatar, m.content,
          (select array_agg(i.description order by i.id) from message_images i where i.message_id = m.id and i.kind <> 'file' and i.description is not null) as images,
          (select json_agg(json_build_object('name', coalesce(i.name, 'sans nom'), 'summary', i.description, 'problem', i.error) order by i.id) from message_images i where i.message_id = m.id and i.kind = 'file') as files,
          m.created_at as "createdAt", ${score(sql`m.content`, q)}::float8 as score
        from messages m
        join members a on a.id = m.author_id and a.opted_out_at is null
        ${where([
          visible,
          messageText,
          personIds.length ? sql`m.author_id in (${inList(personIds)})` : null,
          ...period(sql`m.created_at`, q),
        ])}
        order by score desc, m.created_at desc
        limit ${limit}`)
      : [];

  const dossierText = q.text ? sql`(${norm(sql`coalesce(m.display_name, m.username)`)} like '%' || a9_unaccent(lower(${q.text})) || '%' or ${norm(sql`m.username`)} like '%' || a9_unaccent(lower(${q.text})) || '%' or ${matches(sql`coalesce(s.summary, '')`, q) ?? sql`false`})` : null;
  const dossiers =
    others && wants(q, "dossiers") && (q.text || personIds.length)
      ? await db.execute<DossierHit & Record<string, unknown>>(sql`
        select m.id, coalesce(m.display_name, m.username) as name, m.username, m.avatar, s.tagline,
          (select count(*)::int from profile_facts f where f.member_id = m.id and f.superseded_by is null and f.deleted_at is null) as facts
        from members m left join profile_summaries s on s.member_id = m.id
        ${where([sql`m.opted_out_at is null and m.is_server = false`, dossierText, personIds.length ? sql`m.id in (${inList(personIds)})` : null])}
        order by facts desc limit ${Math.min(limit, 12)}`)
      : [];

  const skills =
    others && wants(q, "skills") && hasWords
      ? await db.execute<SkillHit & Record<string, unknown>>(sql`
        select k.id, k.name, k.kind, k.rule, coalesce(a.display_name, a.username) as "authorName", k.created_at as "createdAt"
        from skills k left join members a on a.id = k.author_id
        ${where([sql`k.deleted_at is null`, matches(sql`(k.name || ' ' || k.rule)`, q), personIds.length ? sql`k.author_id in (${inList(personIds)})` : null])}
        order by k.created_at desc limit ${Math.min(limit, 12)}`)
      : [];

  const journal =
    others && wants(q, "journal") && hasWords
      ? await db.execute<JournalHit & Record<string, unknown>>(sql`
        select ${decisions.id}, ${decisions.messageId} as "messageId", ${decisions.channelName} as "channelName", coalesce(a.display_name, a.username) as "authorName",
          ${decisions.content}, ${decisions.details}->>'sent' as sent, ${decisions.createdAt} as "createdAt"
        from ${decisions} join members a on a.id = ${decisions.authorId}
        ${where([
          sql`${decisions.outcome} = 'replied'`,
          readableBy({ ...viewer, open: new Set(options.publicChannelIds) }),
          matches(sql`(coalesce(${decisions.content}, '') || ' ' || coalesce(${decisions.details}->>'sent', ''))`, q),
          personIds.length ? sql`${decisions.authorId} in (${inList(personIds)})` : null,
        ])}
        order by ${decisions.createdAt} desc limit ${Math.min(limit, 12)}`)
      : [];

  const relations =
    others && wants(q, "relations") && (hasWords || personIds.length)
      ? await db.execute<RelationHit & { sourceMessageId: string | null } & Record<string, unknown>>(sql`
        select e.member_id as "memberId", coalesce(m.display_name, m.username) as "memberName",
          e.affinity_delta::float8 as "affinityDelta", e.trust_delta::float8 as "trustDelta", e.reason, e.source_message_id as "sourceMessageId", e.created_at as "createdAt"
        from relationship_events e join members m on m.id = e.member_id
        ${where([matches(sql`e.reason`, q), personIds.length ? sql`e.member_id in (${inList(personIds)})` : null, ...period(sql`e.created_at`, q)])}
        order by e.created_at desc limit ${Math.min(limit, 12)}`)
      : [];

  // A reason read in a closed DM isn't found: that it matches would already tell something.
  const closed = await closedMessages(db, relations.flatMap((r) => r.sourceMessageId ?? []));
  const told = relations.flatMap(({ sourceMessageId, ...r }) => {
    const owner = sourceMessageId === null ? undefined : closed.get(sourceMessageId);
    return owner === undefined || opens([owner], viewer.id) ? [r] : [];
  });

  return { fragments, messages: [...messages], dossiers: [...dossiers], skills: [...skills], journal: [...journal], relations: told, people };
}
