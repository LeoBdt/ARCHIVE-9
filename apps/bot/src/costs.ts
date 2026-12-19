import { accountSnapshot, generationCost } from "@archive-9/ai";
import {
  balanceOf,
  costsDayReported,
  costsToCheck,
  lastOpenrouterSnapshot,
  noteCostCheck,
  openrouterDays,
  recordEvent,
  recordOpenrouterSnapshot,
  setExactCost,
  type CostDay,
  type Database,
} from "@archive-9/db";
import type { Logger } from "./logger.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TICK_MS = 5 * MINUTE;
/** OpenRouter's stats of a generation come a few seconds after it. */
const SETTLE_MS = MINUTE;
export const COST_CHECK_BATCH = 60;
export const COST_CHECK_WINDOW_MS = 24 * HOUR;

export interface CostDeps {
  db: Database;
  log: Logger;
  apiKey: string;
  fetch?: typeof fetch;
  now?: () => number;
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const usd = (n: number) => `${n.toFixed(Math.abs(n) < 1 ? 3 : 2).replace(".", ",")} $`;

/** Asks OpenRouter what each recent call really cost. Stops at the first error: the rest waits for the next tick. */
export async function checkCosts(deps: CostDeps): Promise<{ exact: number; pending: number }> {
  const rows = await costsToCheck(deps.db, { limit: COST_CHECK_BATCH, windowMs: COST_CHECK_WINDOW_MS, settleMs: SETTLE_MS });
  const done = { exact: 0, pending: 0 };
  for (const row of rows) {
    const costs = await Promise.all(row.generationIds.map((id) => generationCost(deps.apiKey, id, deps.fetch)));
    if (costs.every((c) => c !== null)) {
      await setExactCost(deps.db, row.id, costs.reduce((sum, c) => sum + c.costUsd, 0));
      done.exact++;
    } else {
      await noteCostCheck(deps.db, row.id);
      done.pending++;
    }
  }
  return done;
}

/** OpenRouter's count, once an hour and at the start of each UTC day. */
export async function snapshotAccount(deps: CostDeps): Promise<boolean> {
  const now = deps.now?.() ?? Date.now();
  const last = await lastOpenrouterSnapshot(deps.db);
  if (last && now - last.takenAt.getTime() < HOUR && utcDay(last.takenAt.getTime()) === utcDay(now)) return false;
  await recordOpenrouterSnapshot(deps.db, await accountSnapshot(deps.apiKey, deps.fetch));
  return true;
}

export function dayWords(day: CostDay): string {
  const gap = day.openrouterUsd - day.countedUsd;
  const [, m, d] = day.day.split("-");
  const unknown = day.unknown ? `, ${String(day.unknown)} appel${day.unknown > 1 ? "s" : ""} sans coût connu` : "";
  return `Comptes du ${d ?? ""}/${m ?? ""} : OpenRouter ${usd(day.openrouterUsd)}, comptés ${usd(day.countedUsd)}, écart ${gap >= 0 ? "+" : "−"}${usd(Math.abs(gap))}${unknown}`;
}

/** Yesterday's comparison in the journal, once its last calls have had their exact cost. */
export async function reportYesterday(deps: CostDeps): Promise<boolean> {
  const now = deps.now?.() ?? Date.now();
  const today = Date.parse(`${utcDay(now)}T00:00:00Z`);
  // An hour into the new day: yesterday's last calls are checked by then.
  if (now < today + HOUR) return false;
  const day = (await openrouterDays(deps.db, 2)).find((d) => d.day === utcDay(today - 1) && !d.open);
  if (!day || (await costsDayReported(deps.db, day.day))) return false;
  const balance = balanceOf(await lastOpenrouterSnapshot(deps.db));
  await recordEvent(deps.db, { kind: "costs", summary: dayWords(day), data: { ...day, gapUsd: day.openrouterUsd - day.countedUsd, balanceUsd: balance } });
  return true;
}

/** Exact costs every few minutes, OpenRouter's count every hour, and the day's comparison in the journal. */
export function startCostChecks(deps: CostDeps): () => void {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const checked = await checkCosts(deps);
      if (checked.exact || checked.pending) deps.log.info(checked, "exact costs checked");
      await snapshotAccount(deps);
      await reportYesterday(deps);
    } catch (err) {
      deps.log.warn({ err }, "cost check failed");
    } finally {
      running = false;
    }
  }
  const first = setTimeout(() => void tick(), MINUTE);
  const interval = setInterval(() => void tick(), TICK_MS);
  return () => {
    clearTimeout(first);
    clearInterval(interval);
  };
}
