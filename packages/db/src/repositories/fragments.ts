import { tallyTidy, type FactNature, type TidyTally } from "@archive-9/core";
import { and, asc, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { factCategories, factOperations, members, profileFacts, type FactOperationDetails } from "../schema.ts";
import { closedOperations, hideOperation, opens } from "./private-dms.ts";
import { applyPlannedLine } from "./profile-fields.ts";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Db = Database | Tx;

const isCurrent = and(isNull(profileFacts.supersededBy), isNull(profileFacts.deletedAt));

export interface FactChange {
  content?: string;
  category?: string;
  nature?: FactNature;
  confidence?: number;
  sourceMessageIds?: string[];
  reportedBy?: string | null;
}

/**
 * Writes a new version of a current fragment, keeping its number and reference; the old
 * row stays in the history. Returns the new row's ID, or null when it is no longer current.
 */
export async function supersedeFact(tx: Tx, oldId: string, change: FactChange): Promise<string | null> {
  const [old] = await tx.select().from(profileFacts).where(and(eq(profileFacts.id, oldId), isCurrent));
  if (!old) return null;
  // Out of the current set first, so the new version can take the same reference.
  await tx.update(profileFacts).set({ supersededBy: old.id }).where(eq(profileFacts.id, old.id));
  const [created] = await tx
    .insert(profileFacts)
    .values({
      ref: old.ref,
      number: old.number,
      memberId: old.memberId,
      category: change.category ?? old.category,
      nature: change.nature ?? old.nature,
      confidence: change.confidence ?? old.confidence,
      content: change.content ?? old.content,
      sourceMessageIds: change.sourceMessageIds ?? old.sourceMessageIds,
      reportedBy: change.reportedBy === undefined ? old.reportedBy : change.reportedBy,
    })
    .returning({ id: profileFacts.id });
  if (!created) throw new Error("fragment version not written");
  await tx.update(profileFacts).set({ supersededBy: created.id, updatedAt: sql`now()` }).where(eq(profileFacts.id, old.id));
  return created.id;
}

export interface DossierFact {
  id: string;
  /** Its identifier, shown as #K7QX3M, the same for every version. */
  ref: string;
  /** Arrival order of its first version, kept by every later one; only sorts. */
  number: number;
  category: string;
  nature: FactNature;
  confidence: number;
  content: string;
  sources: number;
  reportedBy: string | null;
  createdAt: Date;
}

/** Every current fragment of a dossier, by number. */
export async function dossierFacts(db: Db, memberId: string): Promise<DossierFact[]> {
  return db
    .select({
      id: profileFacts.id,
      ref: profileFacts.ref,
      number: profileFacts.number,
      category: profileFacts.category,
      nature: profileFacts.nature,
      confidence: profileFacts.confidence,
      content: profileFacts.content,
      sources: sql<number>`cardinality(${profileFacts.sourceMessageIds})`,
      reportedBy: profileFacts.reportedBy,
      createdAt: profileFacts.createdAt,
    })
    .from(profileFacts)
    .where(and(eq(profileFacts.memberId, memberId), isCurrent))
    .orderBy(asc(profileFacts.number), asc(profileFacts.createdAt));
}

/** The current version of a fragment, by its identifier: what every link reads. */
export async function currentFactId(db: Db, ref: string, memberId?: string): Promise<string | null> {
  const [row] = await db
    .select({ id: profileFacts.id })
    .from(profileFacts)
    .where(and(eq(profileFacts.ref, ref), isCurrent, memberId ? eq(profileFacts.memberId, memberId) : undefined));
  return row?.id ?? null;
}

/** A fragment by its reference, current version first, with its whole history. */
export async function factByRef(db: Database, ref: string) {
  const versions = await db
    .select({
      id: profileFacts.id,
      ref: profileFacts.ref,
      number: profileFacts.number,
      memberId: profileFacts.memberId,
      memberName: sql<string>`coalesce(${members.displayName}, ${members.username})`,
      category: profileFacts.category,
      categoryLabel: factCategories.label,
      nature: profileFacts.nature,
      confidence: profileFacts.confidence,
      content: profileFacts.content,
      sourceMessageIds: profileFacts.sourceMessageIds,
      reportedBy: profileFacts.reportedBy,
      current: sql<boolean>`${profileFacts.supersededBy} is null and ${profileFacts.deletedAt} is null`,
      deletedAt: profileFacts.deletedAt,
      deletedBy: profileFacts.deletedBy,
      mergedInto: profileFacts.mergedInto,
      createdAt: profileFacts.createdAt,
    })
    .from(profileFacts)
    .innerJoin(members, eq(members.id, profileFacts.memberId))
    .leftJoin(factCategories, eq(factCategories.key, profileFacts.category))
    .where(eq(profileFacts.ref, ref))
    // Versions written in one transaction share their date: the end of the chain comes first.
    .orderBy(sql`${profileFacts.supersededBy} is null desc`, desc(profileFacts.createdAt));
  if (versions.length === 0) return null;
  const operations = await db
    .select()
    .from(factOperations)
    .where(inArray(factOperations.factId, versions.map((v) => v.id)))
    .orderBy(desc(factOperations.createdAt))
    .limit(20);
  const current = versions.find((v) => v.current) ?? versions[0];
  if (!current) return null;
  return { ...current, versions, operations, mergedInto: await mergedTarget(db, current.mergedInto) };
}

/** Where a merged fragment lives now: the end of its merges, if that one still lives. */
export async function mergedTarget(db: Db, ref: string | null): Promise<string | null> {
  const seen = new Set<string>();
  for (let at = ref; at && !seen.has(at); ) {
    seen.add(at);
    const [head] = await db
      .select({ mergedInto: profileFacts.mergedInto, current: sql<boolean>`${profileFacts.supersededBy} is null and ${profileFacts.deletedAt} is null` })
      .from(profileFacts)
      .where(eq(profileFacts.ref, at))
      .orderBy(sql`${profileFacts.supersededBy} is null desc`, desc(profileFacts.createdAt))
      .limit(1);
    if (!head) return null;
    if (head.current) return at;
    at = head.mergedInto;
  }
  return null;
}

/**
 * What became of a fragment drawn from an archived message, when it isn't simply alive:
 * taken back (by the person, an admin, the analysis, the tidy or /mp-prives), merged into
 * another one (nothing false, it lives on there) or corrected by the person.
 */
export interface SourceFate {
  messageId: string;
  ref: string;
  memberId: string;
  memberName: string;
  how: "removed" | "merged" | "corrected";
  /** The fragment as it was taken back, or before its correction. */
  content: string;
  /** "archive-9", "analysis", "mp-prives" or a member's ID, for a removal. */
  deletedBy: string | null;
  /** The admin who did it on the site, when it isn't the person. */
  byName: string | null;
  reason: string | null;
  /** The person's version, for a correction. */
  newContent: string | null;
  /** The live fragment it ended in, for a merge, and what it says now. */
  mergedInto: string | null;
  mergedContent: string | null;
}

/** For each message, what became of the fragments drawn from it that are no longer as they were. */
export async function sourceFates(db: Db, messageIds: string[]): Promise<Map<string, SourceFate[]>> {
  const result = new Map<string, SourceFate[]>();
  if (messageIds.length === 0) return result;
  const ids = sql`array[${sql.join(messageIds.map((id) => sql`${id}`), sql`, `)}]::text[]`;
  const rows = await db.execute<Omit<SourceFate, "how" | "mergedContent"> & { deleted: boolean; corrected: { before: string; after: string; reason: string; byName: string | null } | null; correctionReason: string | null; correctionBy: string | null; opReason: string | null }>(sql`
    with src as (
      select distinct s.mid, f.ref
      from profile_facts f cross join lateral unnest(f.source_message_ids) s(mid)
      where f.source_message_ids && ${ids} and s.mid = any(${ids})
    ),
    head as (
      select distinct on (h.ref) h.ref, h.id, h.member_id, h.content, h.deleted_at is not null as deleted, h.deleted_by, h.merged_into
      from profile_facts h where h.ref in (select ref from src)
      order by h.ref, (h.superseded_by is null) desc, h.created_at desc
    )
    select x.* from (
      select src.mid as "messageId", head.ref, head.member_id as "memberId", coalesce(m.display_name, m.username) as "memberName",
        head.content, head.deleted, head.deleted_by as "deletedBy", head.merged_into as "mergedInto",
        (select c.reason from fact_corrections c where c.fact_id = head.id order by c.created_at desc limit 1) as "correctionReason",
        (select coalesce(b.display_name, b.username) from fact_corrections c left join members b on b.id = c.by where c.fact_id = head.id order by c.created_at desc limit 1) as "correctionBy",
        (select o.reason from fact_operations o where o.fact_id = head.id and o.op = 'delete' and o.status in ('done', 'applied') order by o.created_at desc limit 1) as "opReason",
        (select json_build_object('before', c.content, 'after', c.new_content, 'reason', c.reason, 'byName', coalesce(b.display_name, b.username))
          from fact_corrections c join profile_facts v on v.id = c.fact_id left join members b on b.id = c.by
          where v.ref = head.ref and c.new_content is not null and c.new_content <> c.content
          order by c.created_at desc limit 1) as corrected
      from src join head on head.ref = src.ref join members m on m.id = head.member_id
    ) x
    where x.deleted or x.corrected is not null
    order by x."messageId", x.ref`);
  for (const r of rows) {
    let fate: SourceFate;
    const base = { messageId: r.messageId, ref: r.ref, memberId: r.memberId, memberName: r.memberName, deletedBy: null, byName: null, reason: null, newContent: null, mergedInto: null, mergedContent: null };
    if (r.deleted && r.mergedInto) {
      const into = await mergedTarget(db, r.mergedInto);
      const [now] = into
        ? await db.select({ content: profileFacts.content }).from(profileFacts).where(and(eq(profileFacts.ref, into), isNull(profileFacts.supersededBy), isNull(profileFacts.deletedAt)))
        : [];
      fate = { ...base, how: "merged", content: r.content, mergedInto: into, mergedContent: now?.content ?? null };
    } else if (r.deleted) {
      fate = { ...base, how: "removed", content: r.content, deletedBy: r.deletedBy, byName: r.correctionBy, reason: r.correctionReason ?? r.opReason };
    } else if (r.corrected) {
      fate = { ...base, how: "corrected", content: r.corrected.before, newContent: r.corrected.after, byName: r.corrected.byName, reason: r.corrected.reason };
    } else continue;
    const list = result.get(r.messageId) ?? [];
    list.push(fate);
    result.set(r.messageId, list);
  }
  return result;
}

/** Pairs of fragments in one dossier that read almost the same, for the tidy to look at. */
export async function lookalikePairs(db: Database, memberId: string, threshold = 0.4): Promise<[string, string][]> {
  const rows = await db.execute<{ a: string; b: string }>(sql`
    select a.id as a, b.id as b from profile_facts a
    join profile_facts b on b.member_id = a.member_id and b.id > a.id and b.superseded_by is null and b.deleted_at is null
    where a.member_id = ${memberId} and a.superseded_by is null and a.deleted_at is null
      and similarity(a9_unaccent(lower(a.content)), a9_unaccent(lower(b.content))) >= ${threshold}
    limit 30`);
  return rows.map((r) => [r.a, r.b]);
}

/** The tidy's operations on fragments, and the changes of a card (its fields and the lines ARCHIVE-9 adds). */
export type FactOp = "move" | "rewrite" | "merge" | "delete" | "drawer" | "field_add" | "field_set" | "field_remove" | "field_hide";
export type FactOpStatus = "done" | "planned" | "applied" | "dismissed" | "failed";
/** nightly or cleanup: the tidy; analysis: the analysis took it back; site: after a correction on the site. */
export type FactOpRun = "nightly" | "cleanup" | "analysis" | "site";

export async function recordFactOperation(
  db: Db,
  input: { memberId: string; factId: string | null; op: FactOp; status: FactOpStatus; reason: string; details: FactOperationDetails; run: FactOpRun },
): Promise<string> {
  const [row] = await db.insert(factOperations).values({ ...input, reason: input.reason.trim() }).returning({ id: factOperations.id });
  return row?.id ?? "";
}

/** Deletes a current fragment, as the tidy decided, with its Journal line. False when it is no longer current. */
export async function deleteFact(db: Database, factId: string, by: string, op?: OpRecord): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(profileFacts)
      .set({ deletedAt: sql`now()`, deletedBy: by, updatedAt: sql`now()` })
      .where(and(eq(profileFacts.id, factId), isCurrent))
      .returning({ id: profileFacts.id });
    if (rows.length > 0 && op) await recordFactOperation(tx, { ...op, factId });
    return rows.length > 0;
  });
}

/**
 * Folds `removeIds` into `keepId`: a new version of the kept one, with the sources of all
 * and the best confidence, then the others go and say where. All or nothing; null when one
 * of them changed. With `op`, its line in the Journal is written in the same transaction.
 */
export async function mergeFacts(db: Database, keepId: string, removeIds: string[], content: string | null, by: string, op?: OpRecord): Promise<string | null> {
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(profileFacts).where(and(inArray(profileFacts.id, [keepId, ...removeIds]), isCurrent));
    const keep = rows.find((r) => r.id === keepId);
    const others = rows.filter((r) => r.id !== keepId);
    if (!keep || others.length !== removeIds.length || others.some((o) => o.memberId !== keep.memberId)) return null;
    for (const other of others) {
      await tx.update(profileFacts).set({ deletedAt: sql`now()`, deletedBy: by, mergedInto: keep.ref, updatedAt: sql`now()` }).where(eq(profileFacts.id, other.id));
    }
    const newId = await supersedeFact(tx, keep.id, {
      content: content ?? keep.content,
      confidence: Math.max(keep.confidence, ...others.map((o) => o.confidence)),
      sourceMessageIds: [...new Set([...keep.sourceMessageIds, ...others.flatMap((o) => o.sourceMessageIds)])],
    });
    if (newId && op) await recordFactOperation(tx, { ...op, factId: newId });
    return newId;
  });
}

/** An operation's Journal line, written with the change itself. */
export type OpRecord = Omit<Parameters<typeof recordFactOperation>[1], "factId">;

/** Rewrites a fragment's wording, as a new version. */
export async function rewriteFact(db: Database, factId: string, content: string, op?: OpRecord): Promise<string | null> {
  return db.transaction(async (tx) => {
    const newId = await supersedeFact(tx, factId, { content });
    if (newId && op) await recordFactOperation(tx, { ...op, factId: newId });
    return newId;
  });
}

/** Members whose dossier the evening tidy should read: changed since its last pass, then the longest unread. */
export async function dossiersToTidy(db: Database, extra: number, selfId: string): Promise<string[]> {
  const { changed, older } = await tidyQueue(db, extra, selfId);
  return [...changed, ...older];
}

/** The same list, split by why each dossier is in it. */
export async function tidyQueue(db: Database, extra: number, selfId: string): Promise<{ changed: string[]; older: string[] }> {
  const changed = await db.execute<{ id: string }>(sql`
    select m.id from members m
    where m.opted_out_at is null and m.id <> ${selfId}
      and exists (select 1 from profile_facts f where f.member_id = m.id and f.updated_at > coalesce(m.tidied_at, '-infinity'::timestamptz))
      and (select count(*) from profile_facts f where f.member_id = m.id and f.superseded_by is null and f.deleted_at is null) >= 2`);
  const oldest = await db
    .select({ id: members.id })
    .from(members)
    .where(and(isNull(members.optedOutAt), sql`${members.id} <> ${selfId}`, sql`(select count(*) from profile_facts f where f.member_id = ${members.id} and f.superseded_by is null and f.deleted_at is null) >= 2`))
    .orderBy(sql`${members.tidiedAt} asc nulls first`)
    .limit(extra + changed.length);
  const changedIds = changed.map((r) => r.id);
  const seen = new Set(changedIds);
  return { changed: changedIds, older: oldest.map((r) => r.id).filter((id) => !seen.has(id)).slice(0, extra) };
}

/** What the tidies of this run did in this span, with `tallyTidy`'s counts (the same everywhere), and the dossiers they read. */
export async function tidySummary(db: Pick<Database, "execute">, filter: { run: FactOpRun; since: Date; until?: Date }): Promise<TidyTally & { dossiers: number; lastAt: Date | null }> {
  const until = (filter.until ?? new Date("9999-01-01T00:00:00Z")).toISOString();
  const since = filter.since.toISOString();
  const rows = await db.execute<{ op: string; status: string; merged: number; created_at: string }>(sql`
    select op, status, coalesce(jsonb_array_length(details -> 'merged'), 0)::int as merged, created_at::text
    from fact_operations
    where run = ${filter.run} and created_at >= ${since}::timestamptz and created_at < ${until}::timestamptz`);
  // Every dossier read gets its date, even with nothing to change; a later tidy moves it on.
  const [read] = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from members where tidied_at >= ${since}::timestamptz and tidied_at < ${until}::timestamptz`);
  const last = rows.reduce<string | null>((m, r) => (m === null || r.created_at > m ? r.created_at : m), null);
  return { ...tallyTidy(rows), dossiers: read?.n ?? 0, lastAt: last ? new Date(last) : null };
}

/** Every dossier with at least two fragments, for the one-shot big tidy. */
export async function allDossiers(db: Database, selfId: string): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`
    select m.id from members m where m.opted_out_at is null and m.id <> ${selfId}
      and (select count(*) from profile_facts f where f.member_id = m.id and f.superseded_by is null and f.deleted_at is null) >= 2
    order by m.id`);
  return rows.map((r) => r.id);
}

/** When a dossier was last tidied, any dossier: the evening tidy runs once a day. */
export async function lastTidyAt(db: Database): Promise<Date | null> {
  const [row] = await db.select({ at: sql<string | null>`max(${members.tidiedAt})` }).from(members);
  return row?.at ? new Date(row.at) : null;
}

export async function markTidied(db: Database, memberId: string): Promise<void> {
  await db.update(members).set({ tidiedAt: sql`now()` }).where(eq(members.id, memberId));
}

/** What the tidy did and wanted to do, newest first. With `viewerId`, without the words of DMs closed to them. */
export async function factOperationLog(db: Database, options: { status?: FactOpStatus; limit?: number; viewerId?: string } = {}) {
  const rows = await db
    .select({
      id: factOperations.id,
      memberId: factOperations.memberId,
      memberName: sql<string>`coalesce(${members.displayName}, ${members.username})`,
      factId: factOperations.factId,
      ref: sql<string | null>`(select f.ref from profile_facts f where f.id = ${factOperations.factId})`,

      op: factOperations.op,
      status: factOperations.status,
      reason: factOperations.reason,
      details: factOperations.details,
      run: factOperations.run,
      createdAt: factOperations.createdAt,
      decidedAt: factOperations.decidedAt,
      decidedBy: factOperations.decidedBy,
    })
    .from(factOperations)
    .innerJoin(members, eq(members.id, factOperations.memberId))
    .where(options.status ? eq(factOperations.status, options.status) : undefined)
    .orderBy(desc(factOperations.createdAt))
    .limit(options.limit ?? 200);
  const { viewerId } = options;
  if (viewerId === undefined) return rows;
  const closed = await closedOperations(db, rows);
  return rows.map((o) => (opens(closed.get(o.id), viewerId) ? o : hideOperation(o)));
}

/**
 * Applies a merge or a deletion that waited in dry run, on the current versions of its
 * fragments (found by identifier: a rewrite since is no reason to fail). Marked failed when
 * one of them is gone.
 */
export async function applyPlannedOperation(db: Database, id: string, by: string): Promise<"applied" | "failed" | "not_found"> {
  const [op] = await db.select().from(factOperations).where(and(eq(factOperations.id, id), eq(factOperations.status, "planned")));
  if (op && (op.op === "field_add" || op.op === "field_remove")) {
    const status = (await applyPlannedLine(db, op)) ? "applied" : "failed";
    await db.update(factOperations).set({ status, decidedAt: sql`now()`, decidedBy: by }).where(eq(factOperations.id, id));
    return status;
  }
  if (!op?.factId) return "not_found";
  const [target] = await db.select({ ref: profileFacts.ref }).from(profileFacts).where(eq(profileFacts.id, op.factId));
  const now = target ? await currentFactId(db, target.ref, op.memberId) : null;
  let ok = false;
  if (now && op.op === "delete") ok = await deleteFact(db, now, "archive-9");
  if (now && op.op === "merge") {
    const absorbed = await Promise.all((op.details.merged ?? []).map((m) => currentFactId(db, m.ref, op.memberId)));
    const ids = absorbed.filter((x): x is string => x !== null);
    ok = ids.length === absorbed.length && ids.length > 0 && (await mergeFacts(db, now, ids, op.details.after ?? null, "archive-9")) !== null;
  }
  const status = ok ? "applied" : "failed";
  await db.update(factOperations).set({ status, decidedAt: sql`now()`, decidedBy: by }).where(eq(factOperations.id, id));
  return status;
}

export async function dismissPlannedOperation(db: Database, id: string, by: string): Promise<boolean> {
  const rows = await db
    .update(factOperations)
    .set({ status: "dismissed", decidedAt: sql`now()`, decidedBy: by })
    .where(and(eq(factOperations.id, id), eq(factOperations.status, "planned")))
    .returning({ id: factOperations.id });
  return rows.length > 0;
}

/** Old planned operations nobody looked at stop waiting after a month. */
export async function expirePlannedOperations(db: Database, before: Date): Promise<void> {
  await db
    .update(factOperations)
    .set({ status: "dismissed", decidedAt: sql`now()`, decidedBy: "expired" })
    .where(and(eq(factOperations.status, "planned"), lt(factOperations.createdAt, before)));
}

/** Counts and sizes for the Technique page. */
export async function storageStats(db: Database) {
  const [counts] = await db.execute<Record<string, number>>(sql`
    select
      (select count(*)::int from messages) as messages,
      -- From the facts' side: one pass over their sources, not one index lookup per message.
      (select count(*)::int from messages where id in (select unnest(source_message_ids) from profile_facts)) as source_messages,
      (select count(*)::int from messages where guild_id is null) as dm_messages,
      (select count(*)::int from profile_facts where superseded_by is null and deleted_at is null) as facts,
      (select count(*)::int from profile_facts) as fact_rows,
      (select count(*)::int from message_images where kind <> 'file') as images,
      (select count(*)::int from message_images where kind <> 'file' and description is not null) as images_described,
      (select count(*)::int from message_images where kind = 'file') as files,
      (select count(*)::int from message_images where kind = 'file' and description is not null) as files_read,
      (select count(*)::int from fact_categories) as drawers,
      (select count(*)::int from fact_categories where member_id is not null) as personal_drawers,
      (select count(*)::int from members where is_server = false) as members,
      (select pg_database_size(current_database()))::float8 as database_bytes,
      (select min(created_at) from messages) as oldest_message`);
  const tables = await db.execute<{ name: string; bytes: number; rows: number }>(sql`
    select c.relname as name, pg_total_relation_size(c.oid)::float8 as bytes, greatest(c.reltuples, 0)::float8 as rows
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by pg_total_relation_size(c.oid) desc limit 14`);
  return { counts: counts ?? {}, tables: [...tables] };
}

/** Members who asked for their DMs to stay out of its memory. */
export async function dmPrivateIds(db: Database, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ id: members.id })
    .from(members)
    .where(and(inArray(members.id, ids), sql`${members.dmPrivateAt} is not null`));
  return new Set(rows.map((r) => r.id));
}

export async function setDmPrivate(db: Database, memberId: string, enabled: boolean): Promise<void> {
  await db
    .update(members)
    .set({ dmPrivateAt: enabled ? sql`now()` : null })
    .where(eq(members.id, memberId));
}

/** The first DM gets a line saying DMs are archived; true when it still has to be said (and marks it said). */
export async function claimDmNotice(db: Database, memberId: string): Promise<boolean> {
  const rows = await db
    .update(members)
    .set({ dmNoticeAt: sql`now()` })
    .where(and(eq(members.id, memberId), isNull(members.dmNoticeAt), isNull(members.dmPrivateAt)))
    .returning({ id: members.id });
  return rows.length > 0;
}

/**
 * Forgets a member's DM conversations: every message in them (theirs and ARCHIVE-9's), and
 * the fragments learned only from there. Returns what was erased.
 */
export async function eraseDmHistory(db: Database, memberId: string): Promise<{ messages: number; facts: number }> {
  return db.transaction(async (tx) => {
    // What it decided about them stays in the journal, for its member alone, even if they open their DMs again.
    await tx.execute(sql`update decisions set details = coalesce(nullif(details, 'null'), '{}') || '{"private": true}' where guild_id is null and author_id = ${memberId}`);
    const channels = await tx.execute<{ channel_id: string }>(sql`select distinct channel_id from messages where guild_id is null and author_id = ${memberId}`);
    const ids = channels.map((c) => c.channel_id);
    if (ids.length === 0) return { messages: 0, facts: 0 };
    const inList = sql.join(ids.map((id) => sql`${id}`), sql`, `);
    const facts = await tx.execute<{ id: string }>(sql`
      update profile_facts set deleted_at = now(), deleted_by = 'mp-prives', updated_at = now()
      where superseded_by is null and deleted_at is null and cardinality(source_message_ids) > 0
        and not exists (
          select 1 from unnest(source_message_ids) s(id)
          where not exists (select 1 from messages m where m.id = s.id and m.guild_id is null and m.channel_id in (${inList}))
        )
      returning id`);
    const deleted = await tx.execute<{ id: string }>(sql`delete from messages where guild_id is null and channel_id in (${inList}) returning id`);
    await tx.execute(sql`delete from follow_ups where member_id = ${memberId} and private`);
    return { messages: deleted.length, facts: facts.length };
  });
}
