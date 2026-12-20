import { accountSnapshot, datedVersions, gatewayGenerationValue, gatewayModelIds, generationCost, tokenPassAccount, type PassClock, type PassPause } from "@archive-9/ai";
import { modelLabel, PASS_ALERT_SHARE } from "@archive-9/core";
import {
  balanceOf,
  costsDayReported,
  costsToCheck,
  firstPassCallAfter,
  lastOpenrouterSnapshot,
  lastPassPause,
  noteCostCheck,
  openrouterDays,
  passEventExists,
  passFallbacks,
  passValuesToCheck,
  readBotStateKey,
  recordEvent,
  recordOpenrouterSnapshot,
  recordTokenPassSnapshot,
  setExactCost,
  setExactPassValue,
  tokenPassDay,
  writeBotState,
  type CostDay,
  type PassDay,
  type Database,
  type TokenPassReading,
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
  /** The gateway's key, for the Token Pass: unset, nothing about the pass is checked. */
  gatewayKey?: string | undefined;
  /** The pass's last reading, shared with the models' cooldowns. */
  pass?: TokenPassWatch;
  /** The gateway models the chains pin, to hear of Vercel's newer snapshots. */
  pinnedModels?: string[];
  timezone?: string;
  /** Called once the pass answered again after a pause. */
  onPassBack?: () => void;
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

/** Asks the gateway what each recent Token Pass call took from the pass, at the public price. */
export async function checkPassValues(deps: CostDeps): Promise<{ exact: number; pending: number }> {
  const done = { exact: 0, pending: 0 };
  const key = deps.gatewayKey;
  if (!key) return done;
  const rows = await passValuesToCheck(deps.db, { limit: COST_CHECK_BATCH, windowMs: COST_CHECK_WINDOW_MS, settleMs: SETTLE_MS });
  for (const row of rows) {
    const values = await Promise.all(row.generationIds.map((id) => gatewayGenerationValue(key, id, deps.fetch)));
    if (values.every((v) => v !== null)) {
      await setExactPassValue(deps.db, row.id, { passUsd: values.reduce((sum, v) => sum + v.marketUsd, 0), passDebitUsd: values.reduce((sum, v) => sum + v.debitUsd, 0) });
      done.exact++;
    } else {
      await noteCostCheck(deps.db, row.id);
      done.pending++;
    }
  }
  return done;
}

/** The pass's last reading, in memory: the cooldowns ask it when a window or the month ends. */
export class TokenPassWatch implements PassClock {
  reading: (TokenPassReading & { takenAt: Date }) | null = null;

  windowEndsAt(): number | null {
    return this.reading?.windowEndsAt?.getTime() ?? null;
  }

  monthEndsAt(): number | null {
    return this.reading?.monthEndsAt?.getTime() ?? null;
  }
}

/**
 * The gateway's count of the pass at every check (5 min): a window fills in an hour during a
 * catch-up, and the 80 % alert has to come before it is full. Null without the pass.
 */
export async function snapshotTokenPass(deps: CostDeps): Promise<TokenPassReading | null> {
  if (!deps.gatewayKey) return null;
  const account = await tokenPassAccount(deps.gatewayKey, deps.fetch);
  if (!account) return null;
  await recordTokenPassSnapshot(deps.db, account);
  if (deps.pass) deps.pass.reading = { ...account, takenAt: new Date(deps.now?.() ?? Date.now()) };
  return account;
}

const PAUSE_WORDS: Record<PassPause, string> = {
  pass_window: "Fenêtre de 5 h du Token Pass pleine",
  pass_month: "Token Pass épuisé pour le mois",
};

const clock = (at: Date, timezone: string) => at.toLocaleTimeString("fr-FR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" });
const dayOf = (at: Date, timezone: string) => at.toLocaleDateString("fr-FR", { timeZone: timezone, day: "2-digit", month: "2-digit" });
/** Pass amounts, in dollars of the subscription: « 0,80 $ sur 1 $ ». */
const passUsd = (n: number) => (Number.isInteger(n) ? `${String(n)} $` : `${n.toFixed(2).replace(".", ",")} $`);
const pct = (share: number) => `${String(Math.floor(share * 100))} %`;

/** The journal line when the pass refuses: what is used instead, and until when. */
export function passPauseWords(reason: PassPause, until: Date, fallback: string | null, timezone: string): string {
  const when = reason === "pass_month" ? `jusqu'au ${dayOf(until, timezone)} à ${clock(until, timezone)}` : `jusqu'à ${clock(until, timezone)}`;
  return `${PAUSE_WORDS[reason]} → ${fallback ?? "le maillon suivant"} ${when}`;
}

/** One line per window, and one per month, once 80 % of it is used. */
export async function passAlerts(deps: CostDeps, reading: TokenPassReading): Promise<number> {
  const tz = deps.timezone ?? "Europe/Paris";
  let written = 0;
  const { windowLimitUsd: limit, windowUsedUsd: used, windowStartedAt: started, windowEndsAt: ends } = reading;
  if (limit && used !== null && started && used / limit >= PASS_ALERT_SHARE) {
    const key = `window:${started.toISOString()}`;
    if (!(await passEventExists(deps.db, "alert", key))) {
      const end = ends ? `, elle finit à ${clock(ends, tz)}` : "";
      await recordEvent(deps.db, { kind: "costs", summary: `Token Pass : ${pct(used / limit)} de la fenêtre de 5 h utilisés (${passUsd(used)} sur ${passUsd(limit)})${end}`, data: { alert: key, share: used / limit, usedUsd: used, limitUsd: limit, startedAt: started.toISOString(), endsAt: ends?.toISOString() ?? null } });
      written++;
    }
  }
  const spent = reading.grantedUsd - reading.remainingUsd;
  if (reading.grantedUsd > 0 && reading.monthEndsAt && spent / reading.grantedUsd >= PASS_ALERT_SHARE) {
    const key = `month:${reading.monthEndsAt.toISOString()}`;
    if (!(await passEventExists(deps.db, "alert", key))) {
      const back = `il revient le ${dayOf(reading.monthEndsAt, tz)} à ${clock(reading.monthEndsAt, tz)}`;
      await recordEvent(deps.db, { kind: "costs", summary: `Token Pass : ${pct(spent / reading.grantedUsd)} du mois utilisés (${passUsd(spent)} sur ${passUsd(reading.grantedUsd)}), ${back}`, data: { alert: key, share: spent / reading.grantedUsd, usedUsd: spent, limitUsd: reading.grantedUsd, endsAt: reading.monthEndsAt.toISOString() } });
      written++;
    }
  }
  return written;
}

/** « Retour au Token Pass », at the first call it answered after a pause, with what the fallbacks did meanwhile. */
export async function noticePassReturn(deps: CostDeps): Promise<boolean> {
  const pause = await lastPassPause(deps.db);
  if (!pause || pause.back) return false;
  const at = await firstPassCallAfter(deps.db, pause.at);
  if (!at) return false;
  const fallbacks = await passFallbacks(deps.db, pause.at, at);
  const why = pause.reason === "pass_month" ? "nouveau mois" : "nouvelle fenêtre de 5 h";
  const meanwhile = fallbacks.calls ? ` · ${String(fallbacks.calls)} appel${fallbacks.calls > 1 ? "s" : ""} en secours pendant la pause (${usd(fallbacks.costUsd)})` : "";
  await recordEvent(deps.db, { kind: "costs", summary: `Retour au Token Pass : ${why}${meanwhile}`, at, data: { back: pause.reason, pausedAt: pause.at.toISOString(), fallbacks: fallbacks.calls, fallbackCostUsd: fallbacks.costUsd } });
  deps.onPassBack?.();
  return true;
}

export interface GatewayVersions {
  checkedAt: string;
  /** Every dated snapshot seen so far, per pinned model. */
  known: Record<string, string[]>;
  /** Snapshots that appeared after the first check, newest last. */
  fresh: { id: string; pinned: string; seenAt: string }[];
}

const DAY = 24 * HOUR;

/**
 * Once a day, Vercel's other dated snapshots of each pinned model. The first check only learns
 * what exists; after it, each new one gets its journal line. Nothing switches by itself.
 */
export async function checkGatewayVersions(deps: CostDeps): Promise<number> {
  const pinned = (deps.pinnedModels ?? []).filter((m) => /-\d{4}$/.test(m));
  if (!deps.gatewayKey || pinned.length === 0) return 0;
  const now = deps.now?.() ?? Date.now();
  const state = await readBotStateKey<GatewayVersions>(deps.db, "gateway_versions");
  if (state && now - Date.parse(state.checkedAt) < DAY) return 0;
  const ids = await gatewayModelIds(deps.fetch);
  const next: GatewayVersions = { checkedAt: new Date(now).toISOString(), known: { ...state?.known }, fresh: [...(state?.fresh ?? [])] };
  let found = 0;
  for (const model of pinned) {
    const dated = datedVersions(ids, model);
    const known = state?.known[model];
    if (known) {
      for (const id of dated.filter((d) => !known.includes(d) && d !== model)) {
        next.fresh.push({ id, pinned: model, seenAt: next.checkedAt });
        await recordEvent(deps.db, { kind: "costs", summary: `Nouvelle version chez Vercel : ${modelLabel(id)} (j'utilise ${/-\d{4}$/.exec(model)?.[0] ?? model})`, data: { version: id, pinned: model } });
        found++;
      }
    }
    next.known[model] = [...new Set([...(known ?? []), ...dated])];
  }
  await writeBotState(deps.db, "gateway_versions", next);
  return found;
}

/** OpenRouter's count, once an hour and at the start of each UTC day. */
export async function snapshotAccount(deps: CostDeps): Promise<boolean> {
  const now = deps.now?.() ?? Date.now();
  const last = await lastOpenrouterSnapshot(deps.db);
  if (last && now - last.takenAt.getTime() < HOUR && utcDay(last.takenAt.getTime()) === utcDay(now)) return false;
  await recordOpenrouterSnapshot(deps.db, await accountSnapshot(deps.apiKey, deps.fetch));
  return true;
}

export function dayWords(day: CostDay, pass?: PassDay | null): string {
  const gap = day.openrouterUsd - day.countedUsd;
  const [, m, d] = day.day.split("-");
  const unknown = day.unknown ? `, ${String(day.unknown)} appel${day.unknown > 1 ? "s" : ""} sans coût connu` : "";
  // The pass in dollars of the subscription, as Vercel counts it, against what each call took.
  const passWords = pass && (pass.calls || pass.vercelUsd) ? ` · Token Pass ${pass.vercelUsd === null ? "nouveau mois" : `${usd(pass.vercelUsd)} du pass (Vercel)`}, ${usd(pass.countedUsd)} comptés` : "";
  return `Comptes du ${d ?? ""}/${m ?? ""} : OpenRouter ${usd(day.openrouterUsd)}, comptés ${usd(day.countedUsd)}, écart ${gap >= 0 ? "+" : "−"}${usd(Math.abs(gap))}${unknown}${passWords}`;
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
  const pass = deps.gatewayKey ? await tokenPassDay(deps.db, day.day) : null;
  await recordEvent(deps.db, { kind: "costs", summary: dayWords(day, pass), data: { ...day, gapUsd: day.openrouterUsd - day.countedUsd, balanceUsd: balance, pass } });
  return true;
}

/** The pass's reading and its alerts, its return after a pause, Vercel's new versions. */
async function passChecks(deps: CostDeps): Promise<void> {
  if (!deps.gatewayKey) return;
  const reading = await snapshotTokenPass(deps);
  if (reading) await passAlerts(deps, reading);
  await noticePassReturn(deps);
  await checkGatewayVersions(deps);
}

/** Exact costs and the pass's count every few minutes, OpenRouter's count every hour, Vercel's versions every day, and the day's comparison in the journal. */
export function startCostChecks(deps: CostDeps): () => void {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const checked = await checkCosts(deps);
      if (checked.exact || checked.pending) deps.log.info(checked, "exact costs checked");
      const pass = await checkPassValues(deps);
      if (pass.exact || pass.pending) deps.log.info(pass, "token pass values checked");
      await passChecks(deps).catch((err: unknown) => {
        deps.log.warn({ err }, "token pass check failed");
      });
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
