import { describe, expect, it } from "vitest";
import { budgetsInForce, DEFAULT_BUDGET_CHOICES, DEFAULT_BUDGETS } from "./budgets.ts";

describe("budgetsInForce", () => {
  it("takes the .env value, or the default when the .env says nothing", () => {
    expect(budgetsInForce({}, DEFAULT_BUDGET_CHOICES)).toEqual(DEFAULT_BUDGETS);
    expect(budgetsInForce({ reply: 2, voice: 0 }, DEFAULT_BUDGET_CHOICES)).toEqual({ ...DEFAULT_BUDGETS, reply: 2, voice: 0 });
  });

  it("takes the site's value where the owner chose it, one cap at a time", () => {
    const choices = { ...DEFAULT_BUDGET_CHOICES, reply: { source: "site" as const, usd: 0.3 }, triage: { source: "env" as const, usd: 5 } };
    expect(budgetsInForce({ reply: 2, triage: 0.4 }, choices)).toEqual({ ...DEFAULT_BUDGETS, reply: 0.3, triage: 0.4 });
    expect(budgetsInForce({}, {})).toEqual(DEFAULT_BUDGETS);
  });
});
