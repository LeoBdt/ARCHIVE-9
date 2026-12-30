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

/** What is chosen for the trials of the game, by trial. Not a BotSettings: only those let into the trial hear about it, so no history, no journal, nothing in /api/settings. */
export const TRIALS_KEY = "game_trials";
/** Who the owner lets into the trial, and how far. Kept the same way, by Discord ID. */
export const TESTERS_KEY = "game_testers";

/** "play": the trial. "settings": the trial, and what it shows. */
export const TESTER_LEVELS = ["play", "settings"] as const;
export type TesterLevel = (typeof TESTER_LEVELS)[number];

export async function readTesters(db: Pick<Database, "select">): Promise<Record<string, TesterLevel>> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, TESTERS_KEY));
  return (row?.value ?? {}) as Record<string, TesterLevel>;
}

/** Lets someone in at that level, or out with null. */
export async function saveTester(db: Pick<Database, "transaction">, memberId: string, level: TesterLevel | null, updatedBy: string | null): Promise<void> {
  await changeRow<TesterLevel>(db, TESTERS_KEY, updatedBy, (testers) => {
    const others = Object.entries(testers).filter(([id]) => id !== memberId);
    return Object.fromEntries(level ? [...others, [memberId, level]] : others);
  });
}

export async function readTrialChoices(db: Database): Promise<Record<string, string>> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, TRIALS_KEY));
  return (row?.value ?? {}) as Record<string, string>;
}

/** Keeps one choice, and forgets those of trials that aren't `declared` any more. */
export async function saveTrialChoice(db: Database, id: string, choice: string, declared: string[], updatedBy: string): Promise<void> {
  await changeRow<string>(db, TRIALS_KEY, updatedBy, (choices) => ({ ...Object.fromEntries(Object.entries(choices).filter(([key]) => declared.includes(key))), [id]: choice }));
}

async function changeRow<T>(db: Pick<Database, "transaction">, key: string, updatedBy: string | null, change: (value: Record<string, T>) => Record<string, T>): Promise<void> {
  await db.transaction(async (tx) => {
    // Written first so there is a row to lock: two changes at once both stay.
    await tx.insert(settings).values({ key, value: {}, updatedBy }).onConflictDoNothing();
    const [row] = await tx.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).for("update");
    await tx.update(settings).set({ value: change((row?.value ?? {}) as Record<string, T>), updatedBy, updatedAt: sql`now()` }).where(eq(settings.key, key));
  });
}
