import type { AiTask } from "./domain.ts";

/** Daily spending caps, in USD over the last 24 h, one per kind of AI work. */
export const BUDGET_KEYS = ["reply", "triage", "analysis", "vision", "voice", "web"] as const;
export type BudgetKey = (typeof BUDGET_KEYS)[number];
export type Budgets = Record<BudgetKey, number>;

/** The Token Pass's alert (journal, /admin): this share of its 5-hour window, or of its month, used. */
export const PASS_ALERT_SHARE = 0.8;

export const DEFAULT_BUDGETS: Budgets = { reply: 1, triage: 0.2, analysis: 0.1, vision: 0.1, voice: 0.5, web: 0.25 };

/** What one evening tidy may spend, apart from the caps above. */
export const TIDY_BUDGET_USD = 0.05;

/** The AI calls each cap counts. */
export const BUDGET_TASKS: Record<BudgetKey, AiTask[]> = {
  reply: ["reply"],
  triage: ["triage"],
  analysis: ["analysis"],
  vision: ["vision"],
  voice: ["voice"],
  web: ["web"],
};

/** Where each cap comes from: the bot's .env (or the default when it's not set there), or the value set on the site. */
export type BudgetChoices = Record<BudgetKey, { source: "env" | "site"; usd: number }>;

export const DEFAULT_BUDGET_CHOICES: BudgetChoices = Object.fromEntries(BUDGET_KEYS.map((k) => [k, { source: "env", usd: DEFAULT_BUDGETS[k] }])) as BudgetChoices;

/** The caps in force: the site's value where the owner chose it, otherwise the .env's, otherwise the default. */
export function budgetsInForce(env: Partial<Budgets>, choices: Partial<BudgetChoices>): Budgets {
  return Object.fromEntries(
    BUDGET_KEYS.map((k) => {
      const choice = choices[k];
      return [k, choice?.source === "site" ? choice.usd : (env[k] ?? DEFAULT_BUDGETS[k])];
    }),
  ) as Budgets;
}
