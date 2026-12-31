import { BUDGET_KEYS, DEFAULT_BUDGET_CHOICES, DEFAULT_REFLECTION_HOURS, type BudgetChoices, type Budgets, type ReflectionHours } from "@archive-9/core";
import { desc, eq, lt, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { settingChanges, settings } from "../schema.ts";

/** How the live screen ("le direct") behaves. Labels live in the site; only values are stored. */
export interface LiveScreenSettings {
  rotation: { key: string; seconds: number; on: boolean }[];
  music: { on: boolean; music: number; effects: number; parts: Record<string, boolean> };
  night: { start: number; end: number; mute: boolean; dim: boolean; sunrise: boolean };
  milestones: Record<string, number>;
  ages: Record<string, boolean>;
  audience: { machine: boolean; names: boolean };
  animations: Record<string, { image: boolean; sound: boolean }>;
}

export const DEFAULT_LIVE_SCREEN: LiveScreenSettings = {
  rotation: [
    { key: "archives", seconds: 20, on: true },
    { key: "weather", seconds: 20, on: true },
    { key: "stats", seconds: 15, on: true },
    { key: "journal", seconds: 15, on: true },
    { key: "machine", seconds: 10, on: true },
    { key: "links", seconds: 15, on: true },
    { key: "top", seconds: 15, on: false },
    { key: "countdown", seconds: 10, on: true },
    { key: "birthday", seconds: 10, on: true },
  ],
  music: { on: true, music: 70, effects: 90, parts: { idle: true, circuits: true, orbit: true, cloud: true, back: true } },
  night: { start: 1, end: 8, mute: true, dim: true, sunrise: true },
  milestones: { facts: 50, bigFacts: 100, relations: 10, skills: 5, replies: 100, versions: 10 },
  ages: { month: true, hundredDays: true, year: true },
  audience: { machine: false, names: true },
  animations: {},
};

export interface BotSettings {
  paused: boolean;
  /** 0 observer, 1 discreet, 2 normal, 3 chatty. */
  spontaneity: number;
  showFallbackTag: boolean;
  /** `-# noyau-<model>` under every reply, not only fallback ones. */
  showModelAlways: boolean;
  /** `-# source : <page>` under a reply that used the web. */
  showWebSources: boolean;
  /** Replies in a row to bots in one channel, without a human in between, before it stops. */
  botLoopMax: number;
  listenedChannelIds: string[];
  debounceMs: number;
  /** Profile status lines, newest first: the current one, then a few to avoid repeats. */
  statusLines: string[];
  /** When the current status line was written. */
  statusAt: string | null;
  /** Local hours of the midday and evening reflections. */
  reflectionHours: ReflectionHours;
  /** Written by the bot at start-up, read by the site. */
  botVersion: { label: string; startedAt: string } | null;
  /** The server's text channels, published by the bot so the site can name them. */
  channelDirectory: { id: string; name: string; category: string | null; topic?: string | null; isPublic?: boolean; voice?: boolean }[];
  /** The tidy only proposes merges and deletions; an admin applies them from the site. */
  tidyDryRun: boolean;
  /** The face its Discord avatar shows now. */
  avatarFace: string | null;
  liveScreen: LiveScreenSettings;
  /** It joins voice when people are there and welcomes who arrives. */
  voicePresence: boolean;
  /** For each daily cap, the .env's value or the site's: set by the owner only. */
  budgets: BudgetChoices;
  /** The caps its .env sets, written by the bot at start-up; those it leaves out take the default. */
  envBudgets: Partial<Budgets> | null;
  /** The caps the bot applies now, written by it within 30 seconds of a change. */
  budgetsInForce: Budgets | null;
}

const KEYS = {
  paused: "paused",
  spontaneity: "spontaneity",
  showFallbackTag: "show_fallback_tag",
  showModelAlways: "show_model_always",
  showWebSources: "show_web_sources",
  botLoopMax: "bot_loop_max",
  listenedChannelIds: "listened_channel_ids",
  debounceMs: "debounce_ms",
  statusLines: "status_lines",
  statusAt: "status_at",
  reflectionHours: "reflection_hours",
  botVersion: "bot_version",
  channelDirectory: "channel_directory",
  tidyDryRun: "tidy_dry_run",
  avatarFace: "avatar_face",
  liveScreen: "live_screen",
  voicePresence: "voice_presence",
  budgets: "budgets",
  envBudgets: "env_budgets",
  budgetsInForce: "budgets_in_force",
} as const satisfies Record<keyof BotSettings, string>;

export const DEFAULT_SETTINGS: BotSettings = {
  paused: false,
  spontaneity: 1,
  showFallbackTag: true,
  showModelAlways: false,
  showWebSources: true,
  botLoopMax: 10,
  listenedChannelIds: [],
  debounceMs: 5_000,
  statusLines: [],
  statusAt: null,
  reflectionHours: DEFAULT_REFLECTION_HOURS,
  botVersion: null,
  channelDirectory: [],
  tidyDryRun: true,
  avatarFace: null,
  liveScreen: DEFAULT_LIVE_SCREEN,
  voicePresence: false,
  budgets: DEFAULT_BUDGET_CHOICES,
  envBudgets: null,
  budgetsInForce: null,
};

/**
 * A screen added since the settings were saved joins the end of the rotation, as it comes by
 * default; a cap added since then comes from the .env.
 */
function withNewEntries(result: BotSettings): BotSettings {
  const rotation = result.liveScreen.rotation;
  const missing = DEFAULT_LIVE_SCREEN.rotation.filter((d) => !rotation.some((r) => r.key === d.key));
  const budgets = BUDGET_KEYS.every((k) => k in result.budgets) ? result.budgets : { ...DEFAULT_BUDGET_CHOICES, ...result.budgets };
  return { ...result, budgets, liveScreen: missing.length ? { ...result.liveScreen, rotation: [...rotation, ...missing] } : result.liveScreen };
}

/** Reads all settings, writing `seed` values for any key that was never set. */
export async function loadSettings(db: Database, seed: Partial<BotSettings> = {}): Promise<BotSettings> {
  const initial = { ...DEFAULT_SETTINGS, ...seed };
  await db
    .insert(settings)
    .values(
      Object.entries(KEYS)
        // A null default (bot_version, status_at) means "not known yet": nothing to store.
        .filter(([field]) => initial[field as keyof BotSettings] !== null)
        .map(([field, key]) => ({ key, value: initial[field as keyof BotSettings] })),
    )
    .onConflictDoNothing();

  const rows = await db.select().from(settings);
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const result = { ...initial };
  for (const [field, key] of Object.entries(KEYS) as [keyof BotSettings, string][]) {
    if (byKey.has(key)) Object.assign(result, { [field]: byKey.get(key) });
  }
  return withNewEntries(result);
}

/** Refreshed on their own all the time, or journaled as an event instead (restart, status, avatar). */
const UNLOGGED: (keyof BotSettings)[] = ["statusAt", "channelDirectory", "botVersion", "statusLines", "avatarFace", "envBudgets", "budgetsInForce"];

/** Writes a setting and keeps the change (before, after, who) when it really changed. */
export async function saveSetting<K extends keyof BotSettings>(
  db: Database,
  field: K,
  value: BotSettings[K],
  updatedBy: string | null,
): Promise<void> {
  const key = KEYS[field];
  await db.transaction(async (tx) => {
    const [previous] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).for("update");
    await tx
      .insert(settings)
      .values({ key, value, updatedBy })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedBy, updatedAt: sql`now()` } });
    const before = previous?.value ?? null;
    if (UNLOGGED.includes(field) || JSON.stringify(before) === JSON.stringify(value)) return;
    await tx.insert(settingChanges).values({ key, before, after: value, changedBy: updatedBy });
  });
}

/** The changes of the settings, latest first. */
export async function settingHistory(db: Database, options: { before?: Date; limit?: number } = {}) {
  return db
    .select()
    .from(settingChanges)
    .where(options.before ? lt(settingChanges.createdAt, options.before) : undefined)
    .orderBy(desc(settingChanges.createdAt))
    .limit(options.limit ?? 50);
}

/** Settings without writing anything: for the site, whose database user can't. */
export async function readSettings(db: Database): Promise<BotSettings> {
  const rows = await db.select().from(settings);
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const result = { ...DEFAULT_SETTINGS };
  for (const [field, key] of Object.entries(KEYS) as [keyof BotSettings, string][]) {
    if (byKey.has(key)) Object.assign(result, { [field]: byKey.get(key) });
  }
  return withNewEntries(result);
}

/** What is chosen for the trials of the game, by trial. Not a BotSettings: only those let into the trial hear about it, so nothing in the settings' history, the journal or /api/settings. */
export const TRIALS_KEY = "game_trials";
/** Who the owner lets into the trial, and how far. Kept the same way, by Discord ID. */
export const TESTERS_KEY = "game_testers";
/** When each of them was let in, by whom, and when they last opened it. Apart from the levels, whose shape a version of the site run before this one still reads. */
export const TESTER_DATES_KEY = "game_tester_dates";
/** What was changed in all this, latest first. Not in setting_changes, which the journal shows to everyone. */
export const TRIAL_LOG_KEY = "game_trial_log";
/** The rows only the trial's pages may read. */
export const TRIAL_KEYS = [TRIALS_KEY, TESTERS_KEY, TESTER_DATES_KEY, TRIAL_LOG_KEY] as const;

/** Changes kept in that log: 200 × 200 bytes are 40 KB, read whole each time the page opens. */
export const TRIAL_LOG_MAX = 200;

/** "play": the trial. "settings": the trial, and what it shows. */
export const TESTER_LEVELS = ["play", "settings"] as const;
export type TesterLevel = (typeof TESTER_LEVELS)[number];

export interface TesterDates {
  since?: string;
  by?: string | null;
  opened?: string;
}

/** A trial's names are kept as they were read: a later version may not have it any more. */
export type TrialChange =
  | { trial: string; from: string; to: string }
  | { all: "default" | "off" }
  | { member: string; from: TesterLevel | null; to: TesterLevel | null };
export type LoggedChange = TrialChange & { at: string; by: string | null };

async function readRow<T>(db: Pick<Database, "select">, key: string, empty: T): Promise<T> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key));
  return (row?.value ?? empty) as T;
}

export const readTesters = (db: Pick<Database, "select">) => readRow<Record<string, TesterLevel>>(db, TESTERS_KEY, {});
export const readTesterDates = (db: Pick<Database, "select">) => readRow<Record<string, TesterDates>>(db, TESTER_DATES_KEY, {});
export const readTrialChoices = (db: Pick<Database, "select">) => readRow<Record<string, string>>(db, TRIALS_KEY, {});
export const readTrialLog = (db: Pick<Database, "select">) => readRow<LoggedChange[]>(db, TRIAL_LOG_KEY, []);

const without = <T>(record: Record<string, T>, id: string) => Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

/** Lets someone in at that level, or out with null. */
export async function saveTester(db: Pick<Database, "transaction">, memberId: string, level: TesterLevel | null, updatedBy: string | null): Promise<void> {
  await db.transaction(async (tx) => {
    const before = await changeRow<Record<string, TesterLevel>>(tx, TESTERS_KEY, updatedBy, {}, (testers) =>
      level ? { ...without(testers, memberId), [memberId]: level } : without(testers, memberId));
    const from = before?.[memberId] ?? null;
    if (from === level) return;
    await changeRow<Record<string, TesterDates>>(tx, TESTER_DATES_KEY, updatedBy, {}, (dates) => {
      if (!level) return without(dates, memberId);
      return from ? dates : { ...dates, [memberId]: { since: new Date().toISOString(), by: updatedBy } };
    });
    await logChange(tx, { member: memberId, from, to: level }, updatedBy);
  });
}

/** Someone let in opened the trial. Nothing for anyone else: they may have been taken out meanwhile. */
export async function noteTrialOpened(db: Pick<Database, "transaction">, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.select({ key: settings.key }).from(settings).where(eq(settings.key, TESTERS_KEY)).for("update");
    if (!(memberId in (await readTesters(tx)))) return;
    await changeRow<Record<string, TesterDates>>(tx, TESTER_DATES_KEY, null, {}, (dates) => ({ ...dates, [memberId]: { ...dates[memberId], opened: new Date().toISOString() } }));
  });
}

/** Everything these rows say of a member, for /oublie-moi. What they changed stays, without their name. */
export async function forgetTester(db: Pick<Database, "transaction">, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await changeRow<Record<string, TesterLevel>>(tx, TESTERS_KEY, null, null, (testers) => without(testers, memberId));
    await changeRow<Record<string, TesterDates>>(tx, TESTER_DATES_KEY, null, null, (dates) =>
      Object.fromEntries(Object.entries(without(dates, memberId)).map(([id, it]) => [id, it.by === memberId ? { ...it, by: null } : it])));
    await changeRow<LoggedChange[]>(tx, TRIAL_LOG_KEY, null, null, (log) => log.filter((it) => !("member" in it && it.member === memberId)).map((it) => (it.by === memberId ? { ...it, by: null } : it)));
  });
}

/** Keeps one choice, and forgets those of trials that aren't `declared` any more. `said`: how the log tells it. */
export async function saveTrialChoice(db: Pick<Database, "transaction">, id: string, choice: string, declared: string[], updatedBy: string, said?: TrialChange): Promise<void> {
  await db.transaction(async (tx) => {
    await changeRow<Record<string, string>>(tx, TRIALS_KEY, updatedBy, {}, (choices) => ({ ...Object.fromEntries(Object.entries(choices).filter(([key]) => declared.includes(key))), [id]: choice }));
    if (said) await logChange(tx, said, updatedBy);
  });
}

/** Every trial at once: back to what each version starts with, or all of the `declared` ones off. */
export async function saveAllTrials(db: Pick<Database, "transaction">, all: "default" | "off", declared: string[], updatedBy: string): Promise<void> {
  await db.transaction(async (tx) => {
    await changeRow<Record<string, string>>(tx, TRIALS_KEY, updatedBy, {}, () => (all === "off" ? Object.fromEntries(declared.map((id) => [id, "off"])) : {}));
    await logChange(tx, { all }, updatedBy);
  });
}

async function logChange(db: Pick<Database, "transaction">, change: TrialChange, by: string | null): Promise<void> {
  await changeRow<LoggedChange[]>(db, TRIAL_LOG_KEY, by, [], (log) => [{ ...change, at: new Date().toISOString(), by }, ...log].slice(0, TRIAL_LOG_MAX));
}

/** Gives back what was there. `empty`: what the row starts from; null leaves alone a row that isn't there. */
async function changeRow<T>(db: Pick<Database, "transaction">, key: string, updatedBy: string | null, empty: T | null, change: (value: T) => T): Promise<T | undefined> {
  return db.transaction(async (tx) => {
    // Written first so there is a row to lock: two changes at once both stay.
    if (empty !== null) await tx.insert(settings).values({ key, value: empty, updatedBy }).onConflictDoNothing();
    const [row] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).for("update");
    if (!row) return undefined;
    await tx.update(settings).set({ value: change(row.value as T), updatedBy, updatedAt: sql`now()` }).where(eq(settings.key, key));
    return row.value as T;
  });
}
