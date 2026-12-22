import type { UnitMind } from "@archive-9/ai";
import { localDayAndHour, truncate, type UnitDay, type UnitId } from "@archive-9/core";
import { activeUnitNotes, describeTasks, exchangesWithUnit, memberContexts, openUnitTasks, unitDays, unitMethod, type Database } from "@archive-9/db";
import type { UnitAccounts } from "./accounts.ts";

export const DAY_MS = 24 * 60 * 60_000;
/** The same short memory as ARCHIVE-9's: 10 messages, so 5 exchanges. */
const EXCHANGES = 5;
/** As much of a member's message as an answer reads of one. */
export const MESSAGE_CHARS = 1_500;

export interface MindDeps {
  db: Database;
  timezone: string;
  accounts: Pick<UnitAccounts, "line">;
}

/** Its day in lines: the numbers that aren't zero together, then each thing that happened. */
export function dayLines(day: UnitDay): string[] {
  const figures = day.figures.filter((f) => f.value > 0).map((f) => `${f.label} : ${String(f.value)}`);
  return [...(figures.length ? [figures.join(", ")] : []), ...day.signals];
}

/** « aujourd'hui à 22:30 », « demain à 10:00 », « le 24/12 à 10:00 ». */
export function whenWords(at: Date, now: Date, timezone: string): string {
  const day = (d: Date) => localDayAndHour(d, timezone).day;
  const time = at.toLocaleTimeString("fr-FR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
  const next = new Date(`${day(now)}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  if (day(at) === day(now)) return `aujourd'hui à ${time}`;
  if (day(at) === next.toISOString().slice(0, 10)) return `demain à ${time}`;
  return `le ${at.toLocaleDateString("fr-FR", { timeZone: timezone, day: "2-digit", month: "2-digit" })} à ${time}`;
}

/** What a unit has in mind when it speaks: read again each time, so a note or an order counts at once. */
export async function mindOf(deps: MindDeps, unit: UnitId, person: { id: string; name: string; /** Where it is spoken to: left out of the exchanges « elsewhere ». */ channelId?: string } | null = null): Promise<UnitMind> {
  const { db, timezone } = deps;
  const now = new Date();
  const [notes, self, method, days, open, about] = await Promise.all([
    activeUnitNotes(db, unit, "memory"),
    activeUnitNotes(db, unit, "self"),
    unitMethod(db, unit),
    unitDays(db, new Date(now.getTime() - DAY_MS), [unit]),
    openUnitTasks(db),
    person ? personOf(deps, unit, person) : null,
  ]);
  const plan = await describeTasks(db, open.filter((t) => t.unit === unit));
  return {
    memory: notes.map((n) => n.content),
    self: self.map((n) => n.content),
    method,
    day: days.flatMap(dayLines),
    plan: plan.map(({ task, what, askedBy }) => `${task.status === "running" ? "en cours" : task.dueAt <= now ? "dès que possible" : whenWords(task.dueAt, now, timezone)} : ${what}${askedBy ? `, demandé par ${askedBy}` : ""}${task.why ? ` (${task.why})` : ""}`),
    person: about,
  };
}

async function personOf({ db, timezone }: MindDeps, unit: UnitId, person: { id: string; name: string; channelId?: string }): Promise<UnitMind["person"]> {
  const [contexts, before] = await Promise.all([memberContexts(db, [person.id]), exchangesWithUnit(db, unit, person.id, { exceptChannelId: person.channelId ?? null, limit: EXCHANGES })]);
  const at = (d: Date) => d.toLocaleString("fr-FR", { timeZone: timezone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return {
    name: person.name,
    report: contexts.get(person.id)?.summary ?? null,
    before: before.map((e) => `${at(e.at)}, ${person.name} : « ${truncate(e.said, MESSAGE_CHARS)} »${e.answered ? ` ; toi : « ${e.answered} »` : ""}`),
  };
}
