import { BASE_FIELDS, cardLine, fieldKey, isBaseField, type CardField } from "@archive-9/core";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { memberExtraFields, members, profileFacts, profileFieldKeys, profileFields } from "../schema.ts";
import { closedFacts, opens } from "./private-dms.ts";
import { mergedTarget, recordFactOperation, type FactOpRun, type FactOpStatus } from "./fragments.ts";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Db = Database | Tx;

/** The value a field holds now. */
export interface FieldValue {
  id: string;
  key: string;
  value: string;
  note: string | null;
  refs: string[];
  unsure: boolean;
  saidAt: Date | null;
  validFrom: Date;
  setBy: string;
  reason: string | null;
  createdAt: Date;
}

/** One line of the card: a base field or a line ARCHIVE-9 added, with its value if known. */
export interface CardRow {
  key: string;
  label: string;
  /** A line ARCHIVE-9 added: when and why. */
  extra: { reason: string; addedAt: Date } | null;
  value: FieldValue | null;
}

const fieldColumns = {
  id: profileFields.id,
  key: profileFields.key,
  value: profileFields.value,
  note: profileFields.note,
  refs: profileFields.factRefs,
  unsure: profileFields.unsure,
  saidAt: profileFields.saidAt,
  validFrom: profileFields.validFrom,
  setBy: profileFields.setBy,
  reason: profileFields.reason,
  createdAt: profileFields.createdAt,
};

/** The lines ARCHIVE-9 added to this person's card, still there, oldest first. */
export async function liveLines(db: Db, memberId: string): Promise<{ key: string; label: string; reason: string; addedAt: Date }[]> {
  return db
    .select({ key: memberExtraFields.key, label: profileFieldKeys.label, reason: memberExtraFields.reason, addedAt: memberExtraFields.addedAt })
    .from(memberExtraFields)
    .innerJoin(profileFieldKeys, eq(profileFieldKeys.key, memberExtraFields.key))
    .where(and(eq(memberExtraFields.memberId, memberId), isNull(memberExtraFields.removedAt)))
    .orderBy(asc(memberExtraFields.addedAt));
}

/** The card of each of these people as it stands: the six fields, then the lines ARCHIVE-9 added. */
export async function cardRows(db: Db, ids: string[]): Promise<Map<string, CardRow[]>> {
  const result = new Map<string, CardRow[]>();
  if (ids.length === 0) return result;
  const [values, lines] = await Promise.all([
    db
      .select({ ...fieldColumns, memberId: profileFields.memberId })
      .from(profileFields)
      .where(and(inArray(profileFields.memberId, ids), isNull(profileFields.supersededAt))),
    db
      .select({ memberId: memberExtraFields.memberId, key: memberExtraFields.key, label: profileFieldKeys.label, reason: memberExtraFields.reason, addedAt: memberExtraFields.addedAt })
      .from(memberExtraFields)
      .innerJoin(profileFieldKeys, eq(profileFieldKeys.key, memberExtraFields.key))
      .where(and(inArray(memberExtraFields.memberId, ids), isNull(memberExtraFields.removedAt)))
      .orderBy(asc(memberExtraFields.addedAt)),
  ]);
  for (const id of ids) {
    const mine = values.filter((v) => v.memberId === id);
    const valueOf = (key: string) => {
      const v = mine.find((x) => x.key === key);
      return v ? { id: v.id, key: v.key, value: v.value, note: v.note, refs: v.refs, unsure: v.unsure, saidAt: v.saidAt, validFrom: v.validFrom, setBy: v.setBy, reason: v.reason, createdAt: v.createdAt } : null;
    };
    result.set(id, [
      ...BASE_FIELDS.map((f) => ({ key: f.key, label: f.label, extra: null, value: valueOf(f.key) })),
      ...lines.filter((l) => l.memberId === id).map((l) => ({ key: l.key, label: l.label, extra: { reason: l.reason, addedAt: l.addedAt }, value: valueOf(l.key) })),
    ]);
  }
  return result;
}

/** The card the bot reads before replying, on one line: known values only, hidden ones too (hiding is for the site). */
export async function cardLines(db: Db, ids: string[]): Promise<Map<string, string>> {
  const rows = await cardRows(db, ids);
  const result = new Map<string, string>();
  for (const [id, card] of rows) {
    const known: CardField[] = card.flatMap((r) => (r.value ? [{ label: r.label, value: r.value.value, note: r.value.note }] : []));
    if (known.length) result.set(id, cardLine(known));
  }
  return result;
}

/** Every line ARCHIVE-9 created on the server, with how many people have it: the tidy reuses a name before inventing one. */
export async function serverLines(db: Db): Promise<{ key: string; label: string; people: number }[]> {
  const rows = await db.execute<{ key: string; label: string; people: number }>(sql`
    select k.key, k.label, count(e.id) filter (where e.removed_at is null)::int as people
    from profile_field_keys k left join member_extra_fields e on e.key = k.key
    where k.created_by = 'archive-9'
    group by k.key, k.label
    order by people desc, k.label`);
  return [...rows];
}

export interface FieldWrite {
  memberId: string;
  key: string;
  /** Null: nobody says it any more. */
  value: string | null;
  note?: string | null;
  refs?: string[];
  unsure?: boolean;
  saidAt?: Date | null;
  /** "archive-9", or the member who wrote it on the site. */
  setBy?: string;
  reason?: string | null;
}

export interface OpContext {
  run: FactOpRun;
  /** Why, for the Journal. */
  why: string;
  status?: FactOpStatus;
}

async function labelOf(db: Db, key: string): Promise<string> {
  const [row] = await db.select({ label: profileFieldKeys.label }).from(profileFieldKeys).where(eq(profileFieldKeys.key, key));
  return row?.label ?? key;
}

async function currentValue(db: Db, memberId: string, key: string): Promise<FieldValue | null> {
  const [row] = await db
    .select(fieldColumns)
    .from(profileFields)
    .where(and(eq(profileFields.memberId, memberId), eq(profileFields.key, key), isNull(profileFields.supersededAt)));
  return row ?? null;
}

/** Trimmed text, or null when nothing is left. */
const text = (s: string | null | undefined): string | null => {
  const t = s?.trim() ?? "";
  return t.length > 0 ? t : null;
};

const sameRefs = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * Writes one value of a card. The same words keep their row (only the fragments behind them
 * are brought up to date); other words close the current row and open a new one, with their
 * line in the Journal. Returns what happened.
 */
export async function setFieldValue(tx: Tx, write: FieldWrite, op: OpContext): Promise<"unchanged" | "refreshed" | "set" | "cleared"> {
  const current = await currentValue(tx, write.memberId, write.key);
  const value = text(write.value);
  const note = text(write.note);
  const refs = [...new Set(write.refs ?? [])];
  if (value === null) {
    if (!current) return "unchanged";
    await tx.update(profileFields).set({ supersededAt: sql`now()` }).where(eq(profileFields.id, current.id));
  } else if (current?.value === value && current.note === note) {
    if (sameRefs(current.refs, refs) && current.unsure === Boolean(write.unsure)) return "unchanged";
    await tx
      .update(profileFields)
      .set({ factRefs: refs, unsure: Boolean(write.unsure), saidAt: write.saidAt ?? current.saidAt })
      .where(eq(profileFields.id, current.id));
    return "refreshed";
  } else {
    if (current) await tx.update(profileFields).set({ supersededAt: sql`now()` }).where(eq(profileFields.id, current.id));
    // A field's first value holds since its fragments said it, so the card at an earlier date shows it too.
    const [earlier] = await tx
      .select({ id: profileFields.id })
      .from(profileFields)
      .where(and(eq(profileFields.memberId, write.memberId), eq(profileFields.key, write.key)))
      .limit(1);
    await tx.insert(profileFields).values({
      memberId: write.memberId,
      key: write.key,
      value,
      note,
      factRefs: refs,
      unsure: Boolean(write.unsure),
      saidAt: write.saidAt ?? null,
      validFrom: !earlier && write.saidAt ? write.saidAt : sql`now()`,
      setBy: write.setBy ?? "archive-9",
      reason: text(write.reason),
    });
  }
  const label = await labelOf(tx, write.key);
  const by = write.setBy !== undefined && write.setBy !== "archive-9" ? write.setBy : undefined;
  await recordFactOperation(tx, {
    memberId: write.memberId,
    factId: null,
    op: "field_set",
    status: op.status ?? "done",
    reason: op.why,
    details: { field: { key: write.key, label, before: current ? current.value : null, after: value, refs, ...(by ? { by } : {}) } },
    run: op.run,
  });
  return value === null ? "cleared" : "set";
}

/** Writes several values of one card at once (the summary's), all or nothing. */
export async function setFieldValues(db: Database, writes: FieldWrite[], op: OpContext): Promise<{ set: number; cleared: number }> {
  return db.transaction(async (tx) => {
    let set = 0;
    let cleared = 0;
    for (const w of writes) {
      const done = await setFieldValue(tx, w, op);
      if (done === "set") set += 1;
      if (done === "cleared") cleared += 1;
    }
    return { set, cleared };
  });
}

export interface LineAdd {
  memberId: string;
  label: string;
  value: string;
  note?: string | null;
  refs: string[];
  saidAt?: Date | null;
  reason: string;
}

/** The key a new line takes: an existing one with the same name, else a new one. Base fields are never a line. */
export async function lineKeyFor(db: Db, label: string): Promise<string | null> {
  const key = fieldKey(label);
  if (!key || isBaseField(key)) return null;
  const [existing] = await db.select({ key: profileFieldKeys.key, createdBy: profileFieldKeys.createdBy }).from(profileFieldKeys).where(eq(profileFieldKeys.key, key));
  if (existing && existing.createdBy !== "archive-9") return null;
  return key;
}

/**
 * Adds a line to someone's card, with its first value and why: a name already used on the
 * server is reused. In dry run it only waits in the Journal for an admin. Null when refused
 * (a base field, or a line they already have).
 */
export async function addLine(db: Database, add: LineAdd, op: OpContext): Promise<string | null> {
  const label = add.label.trim().replace(/\s+/g, " ");
  return db.transaction(async (tx) => {
    const key = await lineKeyFor(tx, label);
    if (!key) return null;
    const [has] = await tx
      .select({ id: memberExtraFields.id })
      .from(memberExtraFields)
      .where(and(eq(memberExtraFields.memberId, add.memberId), eq(memberExtraFields.key, key), isNull(memberExtraFields.removedAt)));
    if (has) return null;
    const status = op.status ?? "done";
    const [known] = await tx.select({ label: profileFieldKeys.label }).from(profileFieldKeys).where(eq(profileFieldKeys.key, key));
    const shown = known?.label ?? label;
    const details = { field: { key, label: shown, before: null, after: add.value.trim(), refs: [...new Set(add.refs)] } };
    if (status === "planned") {
      await recordFactOperation(tx, { memberId: add.memberId, factId: null, op: "field_add", status, reason: add.reason, details, run: op.run });
      return key;
    }
    if (!known) await tx.insert(profileFieldKeys).values({ key, label, createdBy: "archive-9" });
    await tx.insert(memberExtraFields).values({ memberId: add.memberId, key, reason: add.reason.trim() });
    await recordFactOperation(tx, { memberId: add.memberId, factId: null, op: "field_add", status, reason: add.reason, details, run: op.run });
    // The first value goes with the line: its own Journal line would say the same thing twice.
    const current = await currentValue(tx, add.memberId, key);
    if (current) await tx.update(profileFields).set({ supersededAt: sql`now()` }).where(eq(profileFields.id, current.id));
    await tx.insert(profileFields).values({
      memberId: add.memberId,
      key,
      value: add.value.trim(),
      note: text(add.note),
      factRefs: [...new Set(add.refs)],
      saidAt: add.saidAt ?? null,
      validFrom: sql`now()`,
    });
    return key;
  });
}

/** Takes a line off someone's card because it is no longer true; the line and its values stay in the history. */
export async function removeLine(db: Database, memberId: string, key: string, reason: string, op: OpContext): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [line] = await tx
      .select({ id: memberExtraFields.id })
      .from(memberExtraFields)
      .where(and(eq(memberExtraFields.memberId, memberId), eq(memberExtraFields.key, key), isNull(memberExtraFields.removedAt)));
    if (!line) return false;
    const current = await currentValue(tx, memberId, key);
    const status = op.status ?? "done";
    const details = { field: { key, label: await labelOf(tx, key), before: current?.value ?? null, after: null } };
    if (status !== "planned") {
      await tx.update(memberExtraFields).set({ removedAt: sql`now()`, removedReason: reason.trim() }).where(eq(memberExtraFields.id, line.id));
      if (current) await tx.update(profileFields).set({ supersededAt: sql`now()` }).where(eq(profileFields.id, current.id));
    }
    await recordFactOperation(tx, { memberId, factId: null, op: "field_remove", status, reason, details, run: op.run });
    return true;
  });
}

/** Hides a field of someone's card on the site, or shows it again. The bot still reads it. */
export async function setFieldHidden(db: Database, memberId: string, key: string, hidden: boolean, by: string, reason: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [member] = await tx.select({ hidden: members.hiddenFields }).from(members).where(eq(members.id, memberId));
    if (!member) return false;
    const has = member.hidden.includes(key);
    if (has === hidden) return false;
    const next = hidden ? [...member.hidden, key] : member.hidden.filter((k) => k !== key);
    await tx.update(members).set({ hiddenFields: next }).where(eq(members.id, memberId));
    await recordFactOperation(tx, {
      memberId,
      factId: null,
      op: "field_hide",
      status: "done",
      reason: reason.trim(),
      details: { field: { key, label: await labelOf(tx, key), hidden, by } },
      run: "site",
    });
    return true;
  });
}

/** Applies a line added or removed in dry run, once an admin says yes. */
export async function applyPlannedLine(db: Database, op: { memberId: string; op: string; reason: string; details: { field?: { key: string; label: string; after?: string | null; refs?: string[] } } }): Promise<boolean> {
  const field = op.details.field;
  if (!field) return false;
  if (op.op === "field_add") {
    return (await addLine(db, { memberId: op.memberId, label: field.label, value: field.after ?? "", refs: field.refs ?? [], reason: op.reason }, { run: "nightly", why: op.reason })) !== null;
  }
  if (op.op === "field_remove") return removeLine(db, op.memberId, field.key, op.reason, { run: "nightly", why: op.reason });
  return false;
}

/** Every value a card ever held, oldest first: the site's « avant » and the card at a date. */
export async function fieldHistory(db: Db, memberId: string): Promise<(FieldValue & { supersededAt: Date | null })[]> {
  return db
    .select({ ...fieldColumns, supersededAt: profileFields.supersededAt })
    .from(profileFields)
    .where(eq(profileFields.memberId, memberId))
    .orderBy(asc(profileFields.key), asc(profileFields.validFrom), asc(profileFields.createdAt));
}

/** Every line ARCHIVE-9 ever added to this card, removed ones too. */
export async function lineHistory(db: Db, memberId: string) {
  return db
    .select({
      key: memberExtraFields.key,
      label: profileFieldKeys.label,
      reason: memberExtraFields.reason,
      addedAt: memberExtraFields.addedAt,
      removedAt: memberExtraFields.removedAt,
      removedReason: memberExtraFields.removedReason,
    })
    .from(memberExtraFields)
    .innerJoin(profileFieldKeys, eq(profileFieldKeys.key, memberExtraFields.key))
    .where(eq(memberExtraFields.memberId, memberId))
    .orderBy(asc(memberExtraFields.addedAt));
}

/** Summaries whose card was never filled (the dossiers from before cards), most recent first. */
export async function cardsToFill(db: Database): Promise<string[]> {
  const rows = await db.execute<{ id: string }>(sql`
    select s.member_id as id from profile_summaries s join members m on m.id = s.member_id
    where s.fields_at is null and m.is_server = false and m.opted_out_at is null
    order by s.generated_at desc`);
  return rows.map((r) => r.id);
}

/** One line of the card on the site, with its whole history: the « avant » column and the card at a date. */
export interface SiteCardLine {
  key: string;
  label: string;
  /** When ARCHIVE-9 had this line on the card, and why; empty for the six base fields. */
  periods: { reason: string; addedAt: Date; removedAt: Date | null }[];
  /** Hidden on the site by its person or an admin. */
  hidden: boolean;
  /** Oldest first. Empty when it is hidden from this viewer. */
  values: {
    value: string;
    note: string | null;
    /** The fragments it comes from, and where each lives now (merged ones follow their merge). */
    refs: { ref: string; now: string | null }[];
    unsure: boolean;
    saidAt: Date | null;
    validFrom: Date;
    supersededAt: Date | null;
    /** Who wrote it by hand on the site; null when ARCHIVE-9 did. */
    by: string | null;
    reason: string | null;
  }[];
}

/** The card for the dossier page. Hidden values stay on the server unless the viewer is its person or an admin. */
export async function siteCard(db: Database, memberId: string, canSeeHidden: boolean, viewerId: string | null = null): Promise<SiteCardLine[]> {
  const [everything, lines, [member], current] = await Promise.all([
    fieldHistory(db, memberId),
    lineHistory(db, memberId),
    db.select({ hidden: members.hiddenFields }).from(members).where(eq(members.id, memberId)),
    db
      .select({ ref: profileFacts.ref })
      .from(profileFacts)
      .where(and(eq(profileFacts.memberId, memberId), isNull(profileFacts.supersededBy), isNull(profileFacts.deletedAt))),
  ]);
  const hidden = new Set(member?.hidden ?? []);
  const live = new Set(current.map((r) => r.ref));
  // What was read in a closed DM goes with its fragments: only a value a live one still backs stays.
  const closed = await closedFacts(db, { refs: everything.flatMap((h) => h.refs) });
  const shut = everything.filter((h) => (h.supersededAt !== null || !h.refs.some((r) => live.has(r))) && h.refs.some((r) => !opens(closed.get(r), viewerId)));
  const history = everything.filter((h) => !shut.includes(h));
  const refs = [...new Set(history.flatMap((h) => h.refs))];
  const moved = new Map(await Promise.all(refs.filter((r) => !live.has(r)).map(async (r) => [r, await mergedTarget(db, r)] as const)));
  const setters = [...new Set(history.map((h) => h.setBy).filter((b) => b !== "archive-9"))];
  const names = new Map(
    setters.length
      ? (await db.select({ id: members.id, name: sql<string>`coalesce(${members.displayName}, ${members.username})` }).from(members).where(inArray(members.id, setters))).map((m) => [m.id, m.name])
      : [],
  );
  // A line that only held such values goes too: its name tells what it was about.
  const extraKeys = [...new Set(lines.map((l) => l.key))].filter((key) => !shut.some((h) => h.key === key) || history.some((h) => h.key === key));
  const card: SiteCardLine[] = [
    ...BASE_FIELDS.map((f) => ({ key: f.key, label: f.label, periods: [] })),
    ...extraKeys.map((key) => {
      const mine = lines.filter((l) => l.key === key);
      return { key, label: mine[0]?.label ?? key, periods: mine.map((l) => ({ reason: l.reason, addedAt: l.addedAt, removedAt: l.removedAt })) };
    }),
  ].map((line) => ({
    ...line,
    hidden: hidden.has(line.key),
    values:
      hidden.has(line.key) && !canSeeHidden
        ? []
        : history
            .filter((h) => h.key === line.key)
            .map((h) => ({
              value: h.value,
              note: h.note,
              refs: h.refs.map((ref) => ({ ref, now: live.has(ref) ? ref : (moved.get(ref) ?? null) })),
              unsure: h.unsure,
              saidAt: h.saidAt,
              validFrom: h.validFrom,
              supersededAt: h.supersededAt,
              by: h.setBy === "archive-9" ? null : (names.get(h.setBy) ?? "quelqu'un"),
              reason: h.reason,
            })),
  }));
  return card;
}
