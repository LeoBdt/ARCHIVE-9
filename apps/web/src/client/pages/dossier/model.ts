// What the dossier page reads from its data: the dossier at a date, the card, the numbers.
import type { CardLine, CardValue, Category, Dossier, Fact, FactNature, PastFact } from "../../api.ts";
import { reliability } from "../../archive.ts";
import { dayKey, norm } from "./util.tsx";

export type Nat = "F" | "R" | "J" | "D";
export const NAT_OF: Record<FactNature, Nat> = { fact: "F", reported: "R", probable_joke: "J", inference: "D" };
/** The stamp on a fragment; a plain fact has none. */
export const NAT: Record<Exclude<Nat, "F">, { text: string; ink: string; tilt: number; dashed?: boolean }> = {
  R: { text: "RAPPORTÉ", ink: "#1d4f7a", tilt: 3 },
  J: { text: "POUR RIRE", ink: "#7a5400", tilt: -6 },
  D: { text: "DÉDUIT ?", ink: "#5a3a8a", tilt: 1, dashed: true },
};
export const NATURES: [Nat, string, string][] = [
  ["F", "Fait", "#1f6a45"],
  ["R", "Rapporté", "#1d4f7a"],
  ["J", "Pour rire", "#a07000"],
  ["D", "Déduit", "#5a3a8a"],
];

export interface Drawer {
  key: string;
  label: string;
  color: string;
  personal: boolean;
  createdAt?: string;
  reason?: string | null;
}

/** A fragment as the page shows it: a current one, or an older state for the dossier at a date. */
export interface Item {
  f: Fact;
  key: string;
  n: Nat;
  m: number;
  code: string;
  by: string | null;
  drawer: Drawer;
  /** An older state, shown only for a past date. */
  past: boolean;
}

/** The drawers, in the same order for everyone, by theme; then the personal ones. */
export const RAIL: [string, string[]][] = [
  ["QUI C'EST", ["identity", "background", "relationships"]],
  ["CE QUI LUI PLAÎT", ["tastes", "games", "opinions"]],
  ["SA FAÇON D'ÊTRE", ["humor", "in_jokes", "writing_style", "habits"]],
  ["CE QUI LUI ARRIVE", ["projects", "anecdotes"]],
  ["LE RESTE", ["other"]],
];

export function drawersOf(categories: Category[], facts: { category: string }[]): Drawer[] {
  const known = new Map(categories.map((c) => [c.key, c]));
  const used = new Set(facts.map((f) => f.category));
  const drawer = (key: string): Drawer => {
    const c = known.get(key);
    return c ? { key, label: c.label.toUpperCase(), color: c.color, personal: c.personal ?? false, createdAt: c.createdAt, reason: c.reason } : { key, label: key.toUpperCase(), color: "#b9b9c3", personal: false };
  };
  const themed = new Set(RAIL.flatMap(([, ks]) => ks));
  // A shared drawer the rail doesn't name yet goes with « le reste »; empty ones show with 0.
  const extra = categories.filter((c) => !c.personal && !themed.has(c.key)).map((c) => c.key);
  const orphans = [...used].filter((k) => !known.has(k) && !themed.has(k));
  const personal = categories.filter((c) => c.personal && used.has(c.key)).map((c) => c.key);
  return [...RAIL.flatMap(([, ks]) => ks), ...extra, ...orphans, ...personal].map(drawer);
}

/** The rail's groups, with the drawers each holds. */
export function railGroups(drawers: Drawer[]): [string, Drawer[]][] {
  const themed = new Set(RAIL.flatMap(([, ks]) => ks));
  const groups: [string, Drawer[]][] = RAIL.map(([title, ks]) => [title, ks.flatMap((k) => drawers.filter((d) => d.key === k))]);
  const rest = drawers.filter((d) => !d.personal && !themed.has(d.key));
  const last = groups.at(-1);
  if (last) last[1].push(...rest);
  const personal = drawers.filter((d) => d.personal);
  if (personal.length) groups.push(["TIROIRS PERSO", personal]);
  return groups;
}

/** Whether something written on `created` and ended on `ended` was there at the end of `day`. */
export const aliveOn = (day: string | null, created: string, ended: string | null) => day === null ? ended === null : dayKey(new Date(created)) <= day && (ended === null || dayKey(new Date(ended)) > day);

const pastFact = (p: PastFact): Fact => ({
  id: `past:${p.ref}:${p.createdAt}`,
  category: p.category,
  nature: p.nature,
  confidence: p.confidence,
  content: p.content,
  reportedByName: null,
  source: null,
  sourceMessageId: null,
  ref: p.ref,
  number: p.number,
  createdAt: p.createdAt,
  sources: 0,
  corrected: null,
});

/** The fragments as they stood at the end of `day` (null: now). */
export function itemsAt(data: Dossier, drawers: Drawer[], day: string | null): Item[] {
  const byKey = new Map(drawers.map((d) => [d.key, d]));
  const item = (f: Fact, past: boolean): Item => ({
    f,
    key: past ? f.id : f.ref,
    n: NAT_OF[f.nature],
    m: Math.max(1, reliability(f.confidence)),
    code: `#${f.ref}`,
    by: f.reportedByName,
    drawer: byKey.get(f.category) ?? { key: f.category, label: f.category.toUpperCase(), color: "#b9b9c3", personal: false },
    past,
  });
  const now = data.facts.filter((f) => aliveOn(day, f.createdAt, null)).map((f) => item(f, false));
  if (day === null) return now;
  return [...now, ...data.past.filter((p) => aliveOn(day, p.createdAt, p.endedAt)).map((p) => item(pastFact(p), true))];
}

/** How many fragments were written each day, every state counted: the calendar's figures. */
export function writtenPerDay(data: Dossier): Map<string, number> {
  const counts = new Map<string, number>();
  for (const f of [...data.facts, ...data.past]) {
    const d = dayKey(new Date(f.createdAt));
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return counts;
}

/** One line of the card at a date: its value then, the one before, or why there is none. */
export interface FieldView {
  line: CardLine;
  added: { reason: string; addedAt: string } | null;
  value: CardValue | null;
  prev: CardValue | null;
  /** Hidden on the site: others see « masqué », its person and admins still see the value. */
  hidden: boolean;
  /** Hidden and this viewer can't see it. */
  locked: boolean;
}

export function fieldsAt(card: CardLine[], day: string | null): FieldView[] {
  return card.flatMap((line) => {
    const period = line.periods.find((p) => aliveOn(day, p.addedAt, p.removedAt));
    if (line.periods.length > 0 && !period) return [];
    const at = line.values.findIndex((v) => aliveOn(day, v.validFrom, v.supersededAt));
    const value = at >= 0 ? (line.values[at] ?? null) : null;
    return [{ line, added: period ? { reason: period.reason, addedAt: period.addedAt } : null, value, prev: at > 0 ? (line.values[at - 1] ?? null) : null, hidden: line.hidden, locked: line.hidden && line.values.length === 0 }];
  });
}

/** The lowest reliability among a value's fragments; null when none is in the dossier. */
export function valueReliability(v: CardValue, items: Item[]): number | null {
  const ms = v.refs.flatMap((r) => items.filter((i) => i.f.ref === (r.now ?? r.ref)).map((i) => i.m));
  return ms.length ? Math.min(...ms) : null;
}

/** The shortest stretch of hours, wrapping past midnight, that holds half the messages. */
export function busiestHours(heat: number[][]): [number, number] | null {
  const hours = Array.from({ length: 24 }, (_, h) => heat.reduce((n, row) => n + (row[h] ?? 0), 0));
  const total = hours.reduce((a, b) => a + b, 0);
  if (!total) return null;
  for (let len = 1; len <= 24; len++) {
    let best: [number, number] | null = null;
    let most = 0;
    for (let start = 0; start < 24; start++) {
      let n = 0;
      for (let k = 0; k < len; k++) n += hours[(start + k) % 24] ?? 0;
      if (n > most) {
        most = n;
        best = [start, (start + len) % 24];
      }
    }
    if (best && most * 2 >= total) return best;
  }
  return null;
}

/** Fragments of this dossier that name someone: what ARCHIVE-9 knows about the two of them. */
export function linkFacts(items: Item[], name: string): Item[] {
  const n = norm(name);
  if (n.length < 2) return [];
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u");
  return items.filter((i) => re.test(norm(i.f.content))).sort((a, b) => Number(b.f.category === "relationships") - Number(a.f.category === "relationships") || b.m - a.m);
}

export const LAST_VISIT = (id: string) => `a9-dossier-visit:${id}`;
