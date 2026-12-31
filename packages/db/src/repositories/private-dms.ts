import { isBaseField } from "@archive-9/core";
import { sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import type { FactOperationDetails } from "../schema.ts";

/** What stands for a text its viewer may not read. */
export const CLOSED_TEXT = "privé, dit en MP";
/** The owner of a text nobody may read: its message is gone and nothing says where it was. */
const NOBODY = "";

/** Texts that came from closed DMs, each with the members they belong to. What isn't in it is open. */
export type Closed = Map<string, string[]>;

/** May this viewer read it? What came from several DMs belongs to none of their members alone. */
export const opens = (owners: string[] | undefined, viewerId: string | null) => (owners ?? []).every((id) => id !== NOBODY && id === viewerId);

const list = (ids: readonly string[]) => sql`(select jsonb_array_elements_text(${JSON.stringify([...new Set(ids)])}::jsonb))`;

/**
 * Which of these messages were said in a DM that is closed: its member made their DMs private, or the message is gone (erased
 * by /mp-prives, or deleted). The decisions remember where a gone message was; without any, it counts as closed.
 */
export async function closedMessages(db: Database, ids: readonly string[]): Promise<Map<string, string>> {
  const closed = new Map<string, string>();
  if (ids.length === 0) return closed;
  const kept = await db.execute<{ id: string; dm: boolean; owner: string | null; shut: boolean }>(sql`
    select m.id, m.guild_id is null as dm, o.id as owner, coalesce(o.dm_private_at is not null, true) as shut
    from messages m left join lateral (
      select p.id, p.dm_private_at from members p where m.guild_id is null and not p.is_bot
        and p.id in (select author_id from messages where channel_id = m.channel_id) limit 1) o on true
    where m.id in ${list(ids)}`);
  for (const m of kept) if (m.dm && m.shut) closed.set(m.id, m.owner ?? NOBODY);
  const here = new Set(kept.map((m) => m.id));
  const gone = [...new Set(ids)].filter((id) => !here.has(id));
  if (gone.length === 0) return closed;
  const traces = await db.execute<{ id: string; dm: boolean; owner: string | null }>(sql`
    select message_id as id, guild_id is null as dm, author_id as owner from decisions where message_id in ${list(gone)}
    union all
    select g.id, d.guild_id is null, d.author_id from (select jsonb_array_elements_text(${JSON.stringify(gone)}::jsonb) as id) g
      join ai_usage u on u.reply_message_ids @> array[g.id] join decisions d on d.run_id = u.run_id
    union all
    select data->>'messageId', private, member_id from bot_events where kind = 'fragment_source_deleted' and data->>'messageId' in ${list(gone)}`);
  const where = new Map<string, string | null>();
  for (const t of traces) if (!where.has(t.id) || t.dm) where.set(t.id, t.dm ? (where.get(t.id) ?? t.owner ?? NOBODY) : null);
  for (const id of gone) {
    const owner = where.has(id) ? where.get(id) : NOBODY;
    if (owner !== null && owner !== undefined) closed.set(id, owner);
  }
  return closed;
}

/**
 * Which of these fragments, by row ID or by reference, say something read in a closed DM. A version says what the ones before
 * it said; a merge has the sources of all it took in. A row that is gone is closed; an unknown reference is left out.
 */
export async function closedFacts(db: Database, asked: { ids?: readonly string[]; refs?: readonly string[] }): Promise<Closed> {
  const closed: Closed = new Map();
  const ids = [...new Set(asked.ids ?? [])];
  const refs = [...new Set(asked.refs ?? [])];
  if (ids.length + refs.length === 0) return closed;
  const rows = await db.execute<{ key: string; sources: string[] }>(sql`
    select f.id::text as key, coalesce(array_agg(distinct s.id) filter (where s.id is not null), '{}') as sources
    from profile_facts f join profile_facts p on p.ref = f.ref and p.created_at <= f.created_at left join lateral unnest(p.source_message_ids) s(id) on true
    where f.id in (select x::uuid from jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) x) group by f.id
    union all
    select p.ref, coalesce(array_agg(distinct s.id) filter (where s.id is not null), '{}')
    from profile_facts p left join lateral unnest(p.source_message_ids) s(id) on true
    where p.ref in ${list(refs)} group by p.ref`);
  const shut = await closedMessages(db, rows.flatMap((r) => r.sources));
  for (const r of rows) {
    const owners = [...new Set(r.sources.flatMap((id) => shut.get(id) ?? []))];
    if (owners.length) closed.set(r.key, owners);
  }
  const found = new Set(rows.map((r) => r.key));
  for (const id of ids) if (!found.has(id)) closed.set(id, [NOBODY]);
  return closed;
}

interface Operation {
  id: string;
  memberId: string;
  factId: string | null;
  op: string;
  reason: string;
  details: FactOperationDetails;
}

/** Which of these operations of the tidy touched a fragment, or a value of the card, read in a closed DM. */
export async function closedOperations(db: Database, operations: readonly Operation[]): Promise<Closed> {
  const cards = operations.filter((o) => o.details.field && o.op !== "field_hide");
  // A value taken off the card doesn't say its fragments: its own row does.
  const values = cards.length
    ? await db.execute<{ member: string; key: string; value: string; refs: string[] }>(sql`
        select member_id as member, key, value, fact_refs as refs from profile_fields where member_id in ${list(cards.map((o) => o.memberId))}`)
    : [];
  const refsOf = (o: Operation) => {
    const f = o.details.field;
    if (!f || o.op === "field_hide") return [];
    return [...(f.refs ?? []), ...values.filter((v) => v.member === o.memberId && v.key === f.key && (v.value === f.before || v.value === f.after)).flatMap((v) => v.refs)];
  };
  const idsOf = (o: Operation) => [...(o.factId ? [o.factId] : []), ...(o.details.merged ?? []).map((m) => m.id)];
  const facts = await closedFacts(db, { ids: operations.flatMap(idsOf), refs: cards.flatMap(refsOf) });
  const closed: Closed = new Map();
  for (const o of operations) {
    const lost = o.factId === null && ["move", "rewrite", "merge", "delete"].includes(o.op) ? [NOBODY] : [];
    const owners = [...new Set([...lost, ...[...idsOf(o), ...refsOf(o)].flatMap((key) => facts.get(key) ?? [])])];
    if (owners.length) closed.set(o.id, owners);
  }
  return closed;
}

/** The same operation without a word of what was said: what was done, to which fragments. */
export function hideOperation<T extends Operation>(o: T): T {
  const { before, after, merged, drawer, field, ...rest } = o.details;
  const hide = (t: string | null | undefined) => (typeof t === "string" ? CLOSED_TEXT : t);
  const details: FactOperationDetails = {
    ...rest,
    ...(before === undefined ? {} : { before: CLOSED_TEXT }),
    ...(after === undefined ? {} : { after: CLOSED_TEXT }),
    ...(merged ? { merged: merged.map((m) => ({ ...m, content: CLOSED_TEXT })) } : {}),
    ...(drawer ? { drawer: { ...drawer, label: CLOSED_TEXT } } : {}),
    // The name of a line ARCHIVE-9 added already tells what it is about.
    ...(field ? { field: { ...field, label: isBaseField(field.key) ? field.label : CLOSED_TEXT, before: hide(field.before), after: hide(field.after) } } : {}),
  };
  return { ...o, reason: CLOSED_TEXT, ...("content" in o ? { content: CLOSED_TEXT } : {}), details };
}

/** What moved a relation, without its reason when it was read in a closed DM. */
export async function hideReasons<T extends { reason: string; sourceMessageId: string | null }>(db: Database, moves: readonly T[], viewerId: string | null): Promise<T[]> {
  const closed = await closedMessages(db, moves.flatMap((m) => m.sourceMessageId ?? []));
  return moves.map((m) => {
    const owner = m.sourceMessageId === null ? undefined : closed.get(m.sourceMessageId);
    return owner === undefined || opens([owner], viewerId) ? m : { ...m, reason: CLOSED_TEXT };
  });
}
