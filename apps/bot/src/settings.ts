import { BUDGET_KEYS, budgetsInForce, type BudgetKey, type Budgets } from "@archive-9/core";
import { loadSettings, readSettings, saveSetting, type BotSettings, type Database } from "@archive-9/db";

/** In-memory copy of the settings, written through to the database. */
export class SettingsStore {
  private readonly db: Database;
  private current: BotSettings;
  private envBudgets: Partial<Budgets> = {};

  private constructor(db: Database, initial: BotSettings) {
    this.db = db;
    this.current = initial;
  }

  static async load(db: Database, seed: Partial<BotSettings>): Promise<SettingsStore> {
    return new SettingsStore(db, await loadSettings(db, seed));
  }

  get value(): Readonly<BotSettings> {
    return this.current;
  }

  isListened(channelId: string, parentId: string | null): boolean {
    const ids = this.current.listenedChannelIds;
    return ids.includes(channelId) || (parentId !== null && ids.includes(parentId));
  }

  /** Picks up changes made elsewhere (the site). */
  async reload(): Promise<void> {
    this.current = await readSettings(this.db);
    await this.publishBudgets();
  }

  /** The daily caps it applies now: the .env's, or the site's where the owner chose them. */
  budgets(): Budgets {
    return budgetsInForce(this.envBudgets, this.current.budgets);
  }

  /** The caps its .env sets, shown on the site next to the site's own. */
  async useEnvBudgets(env: Record<BudgetKey, number | undefined>): Promise<void> {
    this.envBudgets = Object.fromEntries(BUDGET_KEYS.flatMap((k) => (env[k] === undefined ? [] : [[k, env[k]]])));
    await this.set("envBudgets", this.envBudgets, null);
    await this.publishBudgets();
  }

  /** Tells the site and le direct which caps it applies, when they changed. */
  private async publishBudgets(): Promise<void> {
    const now = this.budgets();
    const told = this.current.budgetsInForce;
    if (!told || BUDGET_KEYS.some((k) => told[k] !== now[k])) await this.set("budgetsInForce", now, null);
  }

  async set<K extends keyof BotSettings>(field: K, value: BotSettings[K], by: string | null): Promise<void> {
    await saveSetting(this.db, field, value, by);
    this.current = { ...this.current, [field]: value };
  }
}
