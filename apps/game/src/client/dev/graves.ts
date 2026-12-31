import type { Grave } from "@archive-9/game-protocol/grave";
import { GRAVE_PLACES, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { parisDay } from "../game/data/snapshot.js";
import { REF, hash, rng } from "../game/engine/boot.js";

// What the tidy took out of the made-up servers' dossiers, as the design drew it: ages and all, the last one just now.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const WHY_REMOVED = ["Contredit par un message plus récent.", "Dit deux fois dans le même dossier.", "C'est passé, la date est derrière.", "Trop vague pour servir.", "Réglé depuis, un autre fragment le dit.", "Une blague prise pour un fait.", "Ne parle pas de cette personne."];
export const WHY_MERGED = ["Les deux disent la même chose.", "Le second contient le premier.", "Même goût, dit deux fois."];

/** The evening the design was drawn, and the server's first day. */
const LAST = Date.UTC(2026, 11, 20, 22, 40);
const FIRST = Date.UTC(2026, 7, 14, 19, 30);
/** The fragments it removed, with how many days before that evening. */
const SAMPLE: [ref: string, day: number][] = [["Q7M2XK", 47], ["B4T9WD", 47], ["H8R5NA", 41], ["Z2KD6P", 36], ["M5XW3T", 36], ["E9GJ7C", 29], ["T3NB8Y", 22], ["W6PH4R", 18], ["C8VL2M", 15], ["J4TQ9S", 11], ["R7DK5X", 8], ["N2WG8B", 4], ["Y5MC3H", 2], ["K9ZT6E", 1]];
/** What waited for an admin that evening. */
const PLANNED: [name: string, op: Grave["op"], ref: string, merged: string[], reason: string, minute: number][] = [
  ["Nico", "merge", "H3KX7N", ["B2RT8M", "P9WQ4D"], "Les deux disent la même chose, le second plus précisément.", 2],
  ["Lou", "merge", "L8PW3R", ["D7NM2C"], "Même goût, dit deux fois.", 2],
  ["Malik", "merge", "F5JR7Q", ["S6TB4K"], "Le second contient le premier.", 3],
  ["Inès", "delete", "T5MW2Q", [], "Le voyage est passé, elle en est revenue le 24 novembre.", 3],
  ["Sacha", "delete", "G9KD3X", [], "Réglé : il en a trouvé une, c'est dans un autre fragment.", 4],
];

const uuid = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`;
const draw = (r: () => number) => Array.from({ length: 6 }, () => REF[Math.floor(r() * REF.length)]).join("");

function one(op: Grave["op"], i: number, at: number, owners: readonly string[], drawers: readonly string[], known?: string): Grave {
  const r = rng(hash(op + String(i)) + 5);
  const memberId = owners[1 + Math.floor(r() * r() * (owners.length - 1))] ?? owners[0] ?? "";
  const x = r();
  const ref = known ?? draw(r);
  const drawer = drawers[Math.floor(r() * drawers.length)] ?? "";
  const status = r() < 0.8 ? "done" : "applied";
  r();
  const why = op === "merge" ? WHY_MERGED : WHY_REMOVED;
  return {
    id: uuid((op === "merge" ? 1e6 : 0) + i),
    op,
    status,
    run: x < 0.72 ? "nightly" : x < 0.84 ? "cleanup" : x < 0.95 ? "analysis" : "site",
    at: new Date(at).toISOString(),
    ref,
    memberId,
    drawer,
    reason: why[hash("why" + op + String(i)) % why.length] ?? null,
    merged: op === "merge" ? Array.from({ length: 1 + Number(r() < 0.3) + Number(r() < 0.1) }, () => draw(r)) : [],
  };
}

/** n dates from the first day to the last evening, the last `today` of them on that evening. */
function dates(n: number, today: number, seed: number): number[] {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => (i >= n - today ? LAST + (i - n + today) * MINUTE : FIRST + r() * (LAST - DAY - FIRST))).sort((a, b) => a - b);
}

/** Every row of that server. `sample`: the design's own fragments, and what waits; `owners`: whose dossiers, the server's first. */
export function allGraves(now: number, owners: readonly string[], drawers: readonly string[], size: { removed: number; merged: number; waiting?: number; today: { merge: number; delete: number }; sample?: (name: string) => string }): Grave[] {
  const { removed, merged, waiting = 0, today, sample } = size;
  if (owners.length === 0 || drawers.length === 0) return [];
  const gone = sample
    ? SAMPLE.map(([ref, day], i) => one("delete", i, i >= removed - today.delete ? LAST + i * MINUTE : LAST - day * DAY, owners, drawers, ref))
    : dates(removed, today.delete, 61).map((at, i) => one("delete", i, at, owners, drawers));
  const rows = [
    ...gone,
    ...dates(merged, today.merge, 62).map((at, i) => one("merge", i, at, owners, drawers)),
    ...(sample ? PLANNED.map(([name, op, ref, took, reason, minute], i): Grave => ({ id: uuid(2e6 + i), op, status: "planned", run: "nightly", at: new Date(LAST + minute * MINUTE).toISOString(), ref, memberId: sample(name), drawer: drawers[i] ?? "", reason, merged: took })) : []),
    ...Array.from({ length: waiting }, (_, i): Grave => ({ ...one("delete", 9000 + i, LAST + 3 * MINUTE + i * 1000, owners, drawers), status: "planned", run: "nightly" })),
  ];
  const late = now - Math.max(...rows.map((g) => Date.parse(g.at)));
  return rows.map((g) => ({ ...g, at: new Date(Date.parse(g.at) + late).toISOString() }));
}

/** What the snapshot says of them. */
export function gravesField(rows: readonly Grave[], now: number): WorldSnapshot["graves"] {
  const newest = (list: Grave[], n: number) => list.sort((a, b) => a.at.localeCompare(b.at)).slice(-n);
  const gone = rows.filter((g) => g.op === "delete" && g.status !== "planned");
  const merges = rows.filter((g) => g.op === "merge");
  const waiting = rows.filter((g) => g.op === "delete" && g.status === "planned");
  const days = new Map<string, number>();
  for (const g of gone) days.set(parisDay(Date.parse(g.at)), (days.get(parisDay(Date.parse(g.at))) ?? 0) + 1);
  const done = merges.filter((g) => g.status !== "planned");
  return {
    dryRun: waiting.length > 0,
    newest: [...newest([...gone], GRAVE_PLACES.stones), ...newest([...merges], GRAVE_PLACES.vaults), ...newest(waiting, GRAVE_PLACES.pits)],
    days: [...days].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day)),
    merges: { done: done.length, today: done.filter((g) => parisDay(Date.parse(g.at)) === parisDay(now)).length, waiting: merges.length - done.length },
    waiting: waiting.length,
  };
}
