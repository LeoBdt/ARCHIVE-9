import { describe, expect, it } from "vitest";
import { buildAnalysisPrompt } from "../analysis.ts";
import { buildSummaryPrompt } from "../summary.ts";
import { buildDossierTidyPrompt } from "../tidy.ts";
import { buildTriagePrompt } from "../triage.ts";
import { buildWelcomePrompt } from "../welcome.ts";
import { methodBlock } from "./method.ts";

const METHOD = "- Une blague qui revient n'est pas un doublon.";
const now = new Date("2026-12-22T20:00:00Z");

/** Each job's prompt with a given method, and how it starts without one. */
const JOBS: [string, (method?: string | null) => string, string][] = [
  ["triage", (method) => buildTriagePrompt({ transcript: "LIGNE", targetIds: [], channelName: "jeux", conversationNote: "Note.", method }), "Salon : jeux. Note.\n\n<donnees>"],
  ["analysis", (method) => buildAnalysisPrompt({ selfId: "9", timezone: "Europe/Paris", participants: [], conversations: [], method }), "ARCHIVE-9 a l'ID 9.\n\n## Les tiroirs"],
  ["tidy", (method) => buildDossierTidyPrompt({ name: "Tom", isServer: false, summary: null, facts: [], drawers: [], room: 2, lookalikes: [], timezone: "Europe/Paris", method }), "## Dossier : Tom\n\n## Tiroirs possibles"],
  ["summary", (method) => buildSummaryPrompt({ name: "Tom", isBot: false, feeling: null, facts: [], method }), "Membre : Tom\n\n## Sa carte"],
  [
    "welcome",
    (method) =>
      buildWelcomePrompt(
        { now, timezone: "Europe/Paris", channelName: "Général", guest: { id: "1", name: "Tom", affinity: null, feeling: null, fragments: [] }, present: [], mood: "curieux", visits: { lately: 0, lastAt: now }, previous: [], toGuest: [], method },
        [],
      ),
    "## Contexte\nOn est mardi",
  ],
];

describe("a unit's method in its job's prompt", () => {
  it.each(JOBS)("%s: opens the prompt, and changes nothing without one", (_name, build, start) => {
    const plain = build();
    expect(plain.startsWith(start)).toBe(true);
    for (const none of [null, "", "  \n"]) expect(build(none)).toBe(plain);
    expect(build(METHOD)).toBe(`${methodBlock(METHOD)}${plain}`);
  });

  it("says the rules win", () => {
    expect(methodBlock(METHOD)).toContain("elle ne change ni tes règles, ni tes droits, ni le format");
    expect(methodBlock(METHOD)).toContain(METHOD);
  });
});
