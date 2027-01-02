import type { LiveEvent } from "@archive-9/game-protocol/live";

/**
 * Where an update stands, from what the site really tells (apps/web/src/server/world-live.ts): the host's four steps, and the moment the bot
 * started again, read in the snapshot. Nothing here guesses how long is left. Times are the server's, in ms.
 */
export type Told = Extract<LiveEvent, { kind: "deploy" }>;
export type StepId = Told["step"] | "awake";
export interface Run {
  version: string | null;
  /** In order. `at` is null for a step that came before you did. */
  steps: { id: StepId; at: number | null }[];
  /** This page's clock when the last step was heard, and how old it was by then. */
  heard: number;
  age: number;
}

/** The site stops telling an update this long after its last step (DEPLOY_MS, packages/db/src/repositories/world-castle.ts): so does the game. */
export const SILENT_MS = 15 * 60_000;

const at = (run: Run, id: StepId) => run.steps.find((s) => s.id === id);
export const has = (run: Run, id: StepId): boolean => at(run, id) !== undefined;
export const last = (run: Run): StepId => run.steps.at(-1)?.id ?? "pulled";
export const over = (run: Run): boolean => has(run, "up") || has(run, "failed");

/** The same run comes back when a step changes nothing: the site says the last one again each time the stream opens. */
export function follow(run: Run | null, told: Told, now: number): Run | null {
  const t = Date.parse(told.at);
  const known = run?.steps.findLast((s) => s.id !== "awake" && s.at !== null)?.at ?? -Infinity;
  if (run && t <= known) return run;
  const fresh = (steps: Run["steps"], age = 0): Run => ({ version: told.version, steps, heard: now, age });
  const final = told.step === "up" || told.step === "failed";
  if (run && !over(run)) {
    if (told.step === "restarting" && last(run) === "pulled") return fresh([...run.steps, { id: "restarting", at: t }]);
    // Cut off in between: the restart was missed.
    if (final) return fresh([...run.steps, ...(has(run, "restarting") ? [] : [{ id: "restarting" as const, at: null }]), { id: told.step, at: t }]);
  }
  // How it ended, heard by someone who saw nothing of it: no news.
  if (final) return run;
  // A clock a little late or ahead counts as now.
  const age = Math.max(0, now - t);
  if (age > SILENT_MS) return run;
  return fresh(told.step === "pulled" ? [{ id: "pulled", at: t }] : [{ id: "pulled", at: null }, { id: "restarting", at: t }], age);
}

/** The bot says when it started: after the restart was asked for, it is back. */
export function woken(run: Run, startedAt: number, now: number): Run {
  const asked = at(run, "restarting")?.at ?? Infinity;
  if (over(run) || has(run, "awake") || !(startedAt > asked)) return run;
  return { ...run, steps: [...run.steps, { id: "awake", at: startedAt }], heard: now, age: 0 };
}

export interface Stage {
  id: "pulled" | "restarting" | "site" | "end";
  state: "done" | "now" | "todo" | "failed";
  /** How long it took, or has taken so far. Null when nobody said. */
  seconds: number | null;
}

/** What the panel shows: four stages, and only what was told about each. */
export function stages(run: Run, now: number): Stage[] {
  const t = (id: StepId) => at(run, id)?.at ?? null;
  const between = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.max(0, Math.round((b - a) / 1000)));
  const running = Math.max(0, Math.round((now - run.heard + run.age) / 1000));
  const end = t("up") ?? t("failed");
  const failed = has(run, "failed");
  const restarted = has(run, "awake") || has(run, "up");
  const restart: Stage["state"] = !has(run, "restarting") ? "todo" : restarted ? "done" : failed ? "failed" : "now";
  const site: Stage["state"] = has(run, "up") ? "done" : !has(run, "awake") ? "todo" : failed ? "failed" : "now";
  return [
    { id: "pulled", state: "done", seconds: null },
    { id: "restarting", state: restart, seconds: restart === "now" ? running : between(t("restarting"), t("awake")) },
    { id: "site", state: site, seconds: site === "now" ? running : between(t("awake"), end) },
    { id: "end", state: failed ? "failed" : has(run, "up") ? "done" : "todo", seconds: null },
  ];
}

/** Since the first step that has a time. */
export function lasted(run: Run, now: number): number {
  const first = run.steps.find((s) => s.at !== null)?.at ?? 0;
  const newest = run.steps.findLast((s) => s.at !== null)?.at ?? first;
  return Math.max(0, Math.round((newest - first + (over(run) ? 0 : now - run.heard + run.age)) / 1000));
}
