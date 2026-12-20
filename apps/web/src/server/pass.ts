import { PASS_ALERT_SHARE } from "@archive-9/core";
import { lastTokenPassSnapshot, readBotStateKey, type Database } from "@archive-9/db";

/** What the bot publishes of its chains (bot_state "models"). */
export interface ModelsState {
  chains: { task: string; models: string[] }[];
  pauses: { id: string; reason: string; until: string }[];
  publishedAt: string;
}

interface GatewayVersions {
  fresh: { id: string; pinned: string; seenAt: string }[];
}

/** The chains, the pass's pauses still running, and Vercel's newer versions the chains don't use yet. */
export async function chainsState(db: Database, now = Date.now()) {
  const [models, versions] = await Promise.all([readBotStateKey<ModelsState>(db, "models"), readBotStateKey<GatewayVersions>(db, "gateway_versions")]);
  const used = new Set(models?.chains.flatMap((c) => c.models) ?? []);
  const pinned = (model: string) => used.has(`gateway:${model}`);
  return {
    chains: models?.chains ?? [],
    publishedAt: models?.publishedAt ?? null,
    pauses: (models?.pauses ?? []).filter((p) => Date.parse(p.until) > now),
    fresh: (versions?.fresh ?? []).filter((v) => pinned(v.pinned) && !pinned(v.id)),
  };
}

export type PassAlert =
  | { kind: "window" | "month"; share: number; usedUsd: number; limitUsd: number; endsAt: string | null }
  | { kind: "pause"; reason: string; until: string; model: string }
  | { kind: "version"; version: string; pinned: string; seenAt: string };

/** What /admin says at its top while it holds: 80 % of the window or the month, a pause, a new version. */
export async function passAlerts(db: Database, now = Date.now()): Promise<{ alerts: PassAlert[]; chains: ModelsState["chains"] }> {
  const [reading, state] = await Promise.all([lastTokenPassSnapshot(db), chainsState(db, now)]);
  const alerts: PassAlert[] = [];
  for (const p of state.pauses) alerts.push({ kind: "pause", reason: p.reason, until: p.until, model: p.id });
  if (reading) {
    const { windowLimitUsd: limit, windowUsedUsd: used, windowEndsAt: ends } = reading;
    if (limit && used !== null && (!ends || ends.getTime() > now) && used / limit >= PASS_ALERT_SHARE) alerts.push({ kind: "window", share: used / limit, usedUsd: used, limitUsd: limit, endsAt: ends?.toISOString() ?? null });
    const spent = reading.grantedUsd - reading.remainingUsd;
    if (reading.grantedUsd > 0 && spent / reading.grantedUsd >= PASS_ALERT_SHARE) alerts.push({ kind: "month", share: spent / reading.grantedUsd, usedUsd: spent, limitUsd: reading.grantedUsd, endsAt: reading.monthEndsAt?.toISOString() ?? null });
  }
  for (const v of state.fresh) alerts.push({ kind: "version", version: v.id, pinned: v.pinned, seenAt: v.seenAt });
  return { alerts, chains: state.chains };
}
