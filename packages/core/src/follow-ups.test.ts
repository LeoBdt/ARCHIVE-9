import { describe, expect, it } from "vitest";
import { mentionsFollowUp } from "./follow-ups.ts";

describe("follow-ups", () => {
  it("knows when a reply brought one up", () => {
    expect(mentionsFollowUp("son entretien chez Ubisoft", "Alors, cet entretien ?")).toBe(true);
    expect(mentionsFollowUp("son examen de permis", "Et le permis, tu l'as eu ?")).toBe(true);
    expect(mentionsFollowUp("son départ en Écosse", "Bien rentré d'ecosse ?")).toBe(true);
    expect(mentionsFollowUp("son entretien chez Ubisoft", "Salut, ça va ?")).toBe(false);
  });
});
