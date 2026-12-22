import { METHOD_SCOPE, ofWhom, taskWords, type MeetingPlanItem, type UnitId, type UnitNoteKind, type UnitTaskKind, type UnitTaskTarget } from "@archive-9/core";
import { activeUnitNotes, listMeetings, namesFor, openUnitTasks, proposedUnitNotes, readBotStateKey, schema, takenAway, unitDays, type Database, type JournalRows, type UnitMeeting, type UnitNote, type UnitTask } from "@archive-9/db";
import { and, asc, desc, eq, gte, inArray, lt, not, or, sql } from "drizzle-orm";
import type { Figure, TeamChange, TeamChanges, TeamLife, TeamMeeting, TeamMeetingPage, TeamMeetingRow, TeamNote, TeamPastNotes, TeamTask } from "../client/team-types.ts";
import type { JournalContext } from "./journal.ts";

const { members, unitMeetings, unitNotes, unitTasks } = schema;

type Viewer = Pick<JournalContext, "viewer" | "open">;
/** What it takes to say a task or a note in words. */
export type Words = Pick<JournalContext, "viewer" | "open" | "channelNames" | "names" | "timezone"> & { serverId?: string | null };

/** A page of meetings: a week of evenings. */
const MEETINGS_PAGE = 7;
/** As many past notes, or changes, as « L'équipe » adds works at a time. */
const PAST_PAGE = 10;

const inZone = (at: Date, timezone = "Europe/Paris") => at.toLocaleDateString("sv-SE", { timeZone: timezone });
export const dayMonth = (at: Date, timezone = "Europe/Paris") => at.toLocaleDateString("fr-FR", { timeZone: timezone, day: "2-digit", month: "2-digit" });

/**
 * May this viewer know who asked for a task, and what exactly? As in the journal: an order given in
 * DM is its author's alone, one given in a private channel (or about one) is for the admins too.
 */
export function hiddenTask(task: Pick<UnitTask, "private" | "askedBy" | "channelId" | "target">, ctx: Viewer): "dm" | "channel" | null {
  if (task.askedBy === ctx.viewer.id) return null;
  if (task.private) return "dm";
  if (ctx.viewer.isAdmin) return null;
  return [task.channelId, task.target.channelId].some((id) => id && !ctx.open.has(id)) ? "channel" : null;
}

/** A noun without its article, to start a line: « Rangement du dossier de Lou », « Lecture de #jeux ». */
export function taskTitle(kind: UnitTaskKind, target: UnitTaskTarget, ctx: Words): string {
  const { memberId, channelId, about } = target;
  return title(kind, {
    ...(memberId ? { whose: ofWhom(memberId === ctx.serverId ? null : (ctx.names.get(memberId) ?? "quelqu'un")) } : {}),
    ...(channelId ? { channel: ctx.channelNames.get(channelId) ?? "salon" } : {}),
    ...(about ? { about } : {}),
  });
}
const title = (kind: UnitTaskKind, on: Parameters<typeof taskWords>[1]) => taskWords(kind, on).replace(/^(?:la|le|une?) (.)/, (_, first: string) => first.toUpperCase());
/** Its kind alone, for those who may not read the rest. */
export const bareTitle = (kind: UnitTaskKind) => title(kind, {});

const person = (id: string | null, names: ReadonlyMap<string, string>) => (id ? { id, name: names.get(id) ?? "quelqu'un" } : null);
const iso = (d: Date | null) => d?.toISOString() ?? null;

function taskView(task: UnitTask, ctx: Words, meetings: ReadonlyMap<string, Date>): TeamTask {
  const hidden = hiddenTask(task, ctx);
  const held = task.meetingId ? meetings.get(task.meetingId) : undefined;
  const on = task.endedAt ?? task.startedAt;
  return {
    id: task.id,
    unit: task.unit,
    kind: task.kind,
    what: hidden ? bareTitle(task.kind) : taskTitle(task.kind, task.target, ctx),
    status: task.status,
    by: hidden ? null : person(task.askedBy, ctx.names),
    meeting: task.meetingId && held ? { id: task.meetingId, at: held.toISOString() } : null,
    hidden,
    why: hidden ? null : task.why,
    createdAt: task.createdAt.toISOString(),
    dueAt: task.dueAt.toISOString(),
    startedAt: iso(task.startedAt),
    endedAt: iso(task.endedAt),
    result: hidden ? null : task.result,
    day: on ? inZone(on, ctx.timezone) : null,
  };
}

function noteView(note: UnitNote, ctx: Words, meetings: ReadonlyMap<string, Date>, replaced: ReadonlyMap<string, string>): TeamNote {
  const held = note.meetingId ? meetings.get(note.meetingId) : undefined;
  return {
    id: note.id,
    unit: note.unit,
    kind: note.kind,
    status: note.status,
    content: note.content,
    reason: note.reason,
    about: person(note.memberId, ctx.names),
    meeting: note.meetingId && held ? { id: note.meetingId, at: held.toISOString() } : null,
    before: note.replaces ? (replaced.get(note.replaces) ?? null) : null,
    createdAt: note.createdAt.toISOString(),
    decidedAt: iso(note.decidedAt),
    decidedBy: note.decidedBy ? (ctx.names.get(note.decidedBy) ?? "un admin") : null,
    endedAt: iso(note.endedAt),
    canRemove: note.status === "active" && canRemoveNote(note, ctx.viewer),
    then: note.status === "active" && note.kind === "method" ? (note.before?.figures ?? null) : null,
  };
}

/** An admin takes any note away, a member those about them. */
export const canRemoveNote = (note: Pick<UnitNote, "memberId">, viewer: JournalContext["viewer"]) => viewer.isAdmin || note.memberId === viewer.id;

export async function unitNote(db: Database, id: string): Promise<UnitNote | null> {
  const [note] = await db.select().from(unitNotes).where(eq(unitNotes.id, id));
  return note ?? null;
}

/** The server's own ID: its dossier's, and what a link to a thread starts with. */
export async function serverId(db: Database): Promise<string | null> {
  const [row] = await db.select({ id: members.id }).from(members).where(eq(members.isServer, true)).limit(1);
  return row?.id ?? null;
}

async function meetingDates(db: Database, ids: (string | null)[]): Promise<Map<string, Date>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db.select({ id: unitMeetings.id, at: unitMeetings.startedAt }).from(unitMeetings).where(inArray(unitMeetings.id, wanted));
  return new Map(rows.map((r) => [r.id, r.at]));
}

async function replacedNotes(db: Database, notes: UnitNote[]): Promise<Map<string, string>> {
  const ids = notes.flatMap((n) => n.replaces ?? []);
  if (ids.length === 0) return new Map();
  return new Map((await db.select({ id: unitNotes.id, content: unitNotes.content }).from(unitNotes).where(and(inArray(unitNotes.id, ids), not(takenAway)))).map((r) => [r.id, r.content]));
}

/** Notes and tasks as the page shows them, with the names, meetings and older notes they point to. */
async function views(db: Database, ctx: Omit<Words, "names" | "serverId">, tasks: UnitTask[], notes: UnitNote[], more: { ids?: (string | null)[]; targets?: UnitTaskTarget[] } = {}) {
  const ids = [...tasks.flatMap((t) => [t.askedBy, t.target.memberId ?? null]), ...notes.flatMap((n) => [n.memberId, n.decidedBy]), ...(more.ids ?? []), ...(more.targets ?? []).map((t) => t.memberId ?? null)];
  const [names, server, meetings, replaced] = await Promise.all([
    namesFor(db, [...new Set(ids.filter((id) => id !== null))]),
    serverId(db),
    meetingDates(db, [...tasks, ...notes].map((x) => x.meetingId)),
    replacedNotes(db, notes),
  ]);
  const words: Words = { ...ctx, names, serverId: server };
  return { words, tasks: tasks.map((t) => taskView(t, words, meetings)), notes: notes.map((n) => noteView(n, words, meetings, replaced)) };
}

const PAST = and(inArray(unitNotes.status, ["dropped", "refused"]), not(takenAway));

/** A page of a list, latest first. What ended at the very same time stays together: the next page starts strictly before. */
function pageOf<T>(list: T[], at: (item: T) => Date): { rows: T[]; more: boolean } {
  let end = Math.min(PAST_PAGE, list.length);
  const time = (i: number) => (list[i] ? at(list[i]).getTime() : null);
  while (end < list.length && time(end) === time(end - 1)) end++;
  return { rows: list.slice(0, end), more: list.length > end };
}

/** What each of the eight has to do, how it works, what it remembers. */
export async function teamLife(db: Database, ctx: Omit<Words, "names" | "serverId">): Promise<(unit: UnitId) => TeamLife | null> {
  const [open, active, proposed, past] = await Promise.all([
    openUnitTasks(db),
    activeUnitNotes(db),
    proposedUnitNotes(db),
    db.select({ unit: unitNotes.unit, kind: unitNotes.kind, n: sql<number>`count(*)::int` }).from(unitNotes).where(PAST).groupBy(unitNotes.unit, unitNotes.kind),
  ]);
  // Asked in DM: the admins only learn that there is one, the others nothing.
  const seen = open.filter((t) => hiddenTask(t, ctx) !== "dm" || ctx.viewer.isAdmin);
  const { tasks, notes } = await views(db, ctx, seen, [...active, ...proposed]);
  return (unit) => {
    if (unit === 9) return null;
    const mine = notes.filter((n) => n.unit === unit);
    const inForce = (kind: UnitNoteKind) => mine.filter((n) => n.kind === kind && n.status === "active");
    const gone = (kind: UnitNoteKind) => past.find((p) => p.unit === unit && p.kind === kind)?.n ?? 0;
    return {
      tasks: tasks.filter((t) => t.unit === unit),
      method: inForce("method"),
      proposed: mine.filter((n) => n.status === "proposed"),
      self: inForce("self").reverse(),
      memory: inForce("memory").reverse(),
      past: { method: gone("method"), self: gone("self") },
      canDecide: ctx.viewer.isAdmin,
    };
  };
}

/**
 * What changed in how a unit works and who it is, latest first, with the text before and after. A
 * method counts from the day it applied; one refused, or still waiting, changed nothing.
 */
export async function unitChanges(db: Database, unit: UnitId, before?: Date): Promise<TeamChanges> {
  const kept = await db
    .select()
    .from(unitNotes)
    .where(and(eq(unitNotes.unit, unit), inArray(unitNotes.kind, ["method", "self"]), inArray(unitNotes.status, ["active", "dropped"]), not(takenAway)));
  // A proposal another one took the place of never applied.
  const asks = unit !== 9 && METHOD_SCOPE[unit].admin;
  const notes = kept.filter((n) => !(asks && n.kind === "method" && n.status === "dropped" && !n.decidedAt));
  const text = new Map(notes.map((n) => [n.id, n.content]));
  const replaced = new Set(notes.flatMap((n) => n.replaces ?? []));
  const changes = notes.flatMap((n) => {
    const kind = n.kind as TeamChange["kind"];
    // Taking a note away writes over who accepted it, and when.
    const settled = n.decidedAt !== null && n.decidedAt.getTime() === n.endedAt?.getTime();
    const came = { id: `${n.id}+`, at: settled ? n.createdAt : (n.decidedAt ?? n.createdAt), kind, before: n.replaces ? (text.get(n.replaces) ?? null) : null, after: n.content, reason: n.reason, by: settled ? null : n.decidedBy };
    const went = n.endedAt && !replaced.has(n.id) ? [{ id: `${n.id}-`, at: n.endedAt, kind, before: n.content, after: null, reason: null, by: settled ? n.decidedBy : null }] : [];
    return [came, ...went];
  });
  const list = changes.filter((c) => !before || c.at < before).sort((a, b) => b.at.getTime() - a.at.getTime());
  const { rows, more } = pageOf(list, (c) => c.at);
  const names = await namesFor(db, [...new Set(rows.flatMap((c) => c.by ?? []))]);
  return { rows: rows.map((c) => ({ ...c, at: c.at.toISOString(), by: c.by ? (names.get(c.by) ?? "un admin") : null })), more };
}

/** A unit's numbers of the last 24 h, to set beside those a method started from. */
export async function unitFigures(db: Database, unit: UnitId): Promise<Figure[]> {
  const [day] = await unitDays(db, new Date(Date.now() - 24 * 60 * 60_000), [unit]);
  return day?.figures ?? [];
}

/** The methods a unit no longer follows (or never could), or who it no longer is, latest first. */
export async function pastNotes(db: Database, ctx: Omit<Words, "names" | "serverId">, unit: UnitId, kind: "method" | "self", before?: Date): Promise<TeamPastNotes> {
  const ended = sql`date_trunc('milliseconds', coalesce(${unitNotes.endedAt}, ${unitNotes.createdAt}))`;
  const list = await db
    .select()
    .from(unitNotes)
    .where(and(PAST, eq(unitNotes.unit, unit), eq(unitNotes.kind, kind), before ? sql`${ended} < ${before.toISOString()}` : undefined))
    .orderBy(desc(ended), desc(unitNotes.createdAt));
  const { rows, more } = pageOf(list, (n) => n.endedAt ?? n.createdAt);
  const { notes } = await views(db, ctx, [], rows);
  return { rows: notes, more };
}

function meetingRow(m: UnitMeeting, names: ReadonlyMap<string, string>): TeamMeetingRow {
  return {
    id: m.id,
    at: m.startedAt.toISOString(),
    endedAt: iso(m.endedAt),
    status: m.status as TeamMeetingRow["status"],
    calledBy: person(m.calledBy, names),
    units: [...new Set(m.turns.map((t) => t.unit))],
    messages: m.turns.length,
  };
}

/** The team's meetings, latest first, a week at a time. */
export async function teamMeetings(db: Database, before?: Date): Promise<TeamMeetingPage> {
  const list = await listMeetings(db, MEETINGS_PAGE + 1, before);
  const rows = list.slice(0, MEETINGS_PAGE);
  const names = await namesFor(db, [...new Set(rows.flatMap((m) => m.calledBy ?? []))]);
  return { rows: rows.map((m) => meetingRow(m, names)), more: list.length > MEETINGS_PAGE };
}

/** What the bot says of the meeting it holds, on top of what is saved. */
interface HeldMeeting {
  id: string;
  next: UnitId | null;
}

/** One meeting whole: who said what, the plan and where it stands, what each took away. */
export async function teamMeeting(db: Database, ctx: Omit<Words, "names" | "serverId">, id: string): Promise<TeamMeeting | null> {
  const [m] = await db.select().from(unitMeetings).where(eq(unitMeetings.id, id));
  if (!m) return null;
  const [given, kept, held] = await Promise.all([
    db.select().from(unitTasks).where(eq(unitTasks.meetingId, id)),
    db.select().from(unitNotes).where(and(eq(unitNotes.meetingId, id), not(takenAway))).orderBy(asc(unitNotes.unit), asc(unitNotes.createdAt)),
    m.status === "running" ? readBotStateKey<HeldMeeting>(db, "meeting") : null,
  ]);
  const { words, tasks, notes } = await views(db, ctx, given, kept, { ids: [m.calledBy], targets: m.plan.map((p) => p.target) });
  const taskOf = new Map(tasks.map((t) => [t.id, t]));
  return {
    ...meetingRow(m, words.names),
    turns: m.turns,
    next: held?.id === id ? held.next : null,
    plan: m.plan.map((p) => ({ unit: p.unit, what: planTitle(p, words), why: hiddenPlan(p, words) ? "" : p.why, dueAt: p.dueAt, task: p.taskId ? (taskOf.get(p.taskId) ?? null) : null })),
    notes,
  };
}

/** The meeting being held, if any. */
export async function heldMeeting(db: Database): Promise<UnitMeeting | null> {
  const [last] = await listMeetings(db, 1);
  return last?.status === "running" ? last : null;
}

/** A plan can send a unit to a private channel: only the admins read which one, and why. */
export function hiddenPlan(item: MeetingPlanItem, ctx: Viewer): boolean {
  const room = item.target.channelId;
  return Boolean(room) && !ctx.open.has(room ?? "") && !ctx.viewer.isAdmin;
}
export const planTitle = (item: MeetingPlanItem, ctx: Words) => (hiddenPlan(item, ctx) ? bareTitle(item.kind) : taskTitle(item.kind, item.target, ctx));

/** What the journal's rows come from: the tasks behind their runs, and the meetings of the span. */
export interface JournalLife {
  from: Date;
  to: Date;
  serverId: string | null;
  tasks: ReadonlyMap<string, UnitTask>;
  meetings: ReadonlyMap<string, UnitMeeting>;
  /** Written after those meetings. */
  notes: UnitNote[];
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const idsIn = (rows: JournalRows, key: string) => rows.events.flatMap((e) => (typeof e.data[key] === "string" && UUID.test(e.data[key]) ? [e.data[key]] : []));

export async function journalLife(db: Database, rows: JournalRows, from: Date, to: Date): Promise<JournalLife> {
  // A task's calls carry its ID as their run, a meeting's too. A raw query doesn't serialise dates: they go in as text.
  const spanRuns = sql`any(array(select ${schema.aiUsage.runId} from ${schema.aiUsage} where ${schema.aiUsage.createdAt} >= ${from.toISOString()}::timestamptz and ${schema.aiUsage.createdAt} < ${to.toISOString()}::timestamptz))`;
  const taskIds = idsIn(rows, "taskId");
  const [tasks, server] = await Promise.all([
    db
      .select()
      .from(unitTasks)
      .where(
        or(
          sql`${unitTasks.id} = ${spanRuns}`,
          taskIds.length ? inArray(unitTasks.id, taskIds) : undefined,
          and(gte(unitTasks.startedAt, from), lt(unitTasks.startedAt, to)),
          and(gte(unitTasks.endedAt, from), lt(unitTasks.endedAt, to)),
          and(eq(unitTasks.origin, "order"), gte(unitTasks.createdAt, from), lt(unitTasks.createdAt, to)),
        ),
      ),
    serverId(db),
  ]);
  const meetingIds = [...new Set([...tasks.flatMap((t) => t.meetingId ?? []), ...idsIn(rows, "meetingId")])];
  const meetings = await db
    .select()
    .from(unitMeetings)
    .where(or(and(gte(unitMeetings.startedAt, from), lt(unitMeetings.startedAt, to)), sql`${unitMeetings.id} = ${spanRuns}`, meetingIds.length ? inArray(unitMeetings.id, meetingIds) : undefined));
  const held = meetings.map((m) => m.id);
  const notes = held.length ? await db.select().from(unitNotes).where(and(inArray(unitNotes.meetingId, held), not(takenAway))).orderBy(asc(unitNotes.unit), asc(unitNotes.createdAt)) : [];
  return { from, to, serverId: server, tasks: new Map(tasks.map((t) => [t.id, t])), meetings: new Map(meetings.map((m) => [m.id, m])), notes };
}

/** The members it names: read with the journal's own. */
export const namedInLife = (life: JournalLife): string[] => [
  ...new Set(
    [
      ...[...life.tasks.values()].flatMap((t) => [t.askedBy, t.target.memberId]),
      ...[...life.meetings.values()].flatMap((m) => [m.calledBy, ...m.plan.map((p) => p.target.memberId)]),
      ...life.notes.map((n) => n.memberId),
    ].filter((id) => typeof id === "string"),
  ),
];
