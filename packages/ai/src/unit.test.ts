import { tool } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CHARACTERS, TEAMMATES } from "./prompts/characters.ts";
import { PERSONA } from "./prompts/persona.ts";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { httpError, mockModel, mockResolver, mockResult, text, toolCall } from "./test-utils.ts";
import { buildUnitPrompt, MAX_UNIT_STEPS, mindBlocks, NO_MIND, unitAnswer, unitAnswerSystem, unitSays, unitSystem, type UnitAnswerInput, type UnitMind, type UnitSaysInput } from "./unit.ts";

const chain = parseRoute("groq:main");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

const mind: UnitMind = {
  memory: ["Tom me taquine sur les doublons."],
  self: ["Je suis fâché avec l'Éclaireur depuis ses chaussures."],
  method: "- Je garde les blagues qui reviennent.",
  day: ["dossiers rangés : 4"],
  plan: ["demain à 10:00 : ranger le dossier de Lou"],
  person: { name: "Tom", report: "Aime le café.", before: ["Tom : t'as fini ?"] },
};

const input: UnitAnswerInput = {
  unit: 3,
  now: new Date("2026-12-22T20:00:00Z"),
  timezone: "Europe/Paris",
  channelName: "agents",
  targetId: "42",
  authorName: "Tom",
  transcript: "[Tom (ID 1)] : c'est quoi l'amour ?",
  mind: NO_MIND,
  colleagues: [],
  calledBy: null,
};

/** A model that gives these texts in turn, and keeps what it was asked. */
function scripted(...answers: string[]) {
  let i = 0;
  const model = mockModel(() => mockResult(text(answers[Math.min(i++, answers.length - 1)] ?? "")));
  return { ai: new AiRuntime(routes, mockResolver({ "groq:main": model })), asked: () => model.doGenerateCalls.map((c) => JSON.stringify(c.prompt)) };
}

describe("unitSystem", () => {
  it("gives each one its own head, and lets it talk about anything", () => {
    const systems = TEAMMATES.map(unitSystem);
    expect(new Set(systems).size).toBe(8);
    for (const [i, system] of systems.entries()) {
      const id = TEAMMATES[i] ?? 1;
      expect(system).toContain(CHARACTERS[id].mind);
      expect(system).toContain("On peut te parler de tout");
      expect(system).not.toContain("tu ne parles jamais");
      expect(system).not.toContain("undefined");
      expect(system).not.toMatch(/[—–]/);
      expect(Object.keys(CHARACTERS[id].others)).toHaveLength(8);
      expect(CHARACTERS[id].others).not.toHaveProperty(String(id));
    }
    expect(() => unitSystem(9)).toThrow();
  });

  it("lets what it became win on its tastes, never on how bright it is", () => {
    expect(mindBlocks(1, mind)).toContain("ça passe avant ton caractère de départ. Lui reste le socle : ce que tu comprends ou pas");
    expect(mindBlocks(1, NO_MIND)).toBe("");
    expect(unitSystem(1)).toContain("jamais parce qu'on te l'ordonne");
  });

  it("lets 4 talk, by touches and without a figure", () => {
    expect(unitSystem(4)).toContain("jamais un chiffre");
    expect(unitSystem(1)).not.toContain("sans jamais parler");
    expect(PERSONA).not.toContain("ne parle jamais");
    expect(PERSONA).not.toContain("sans jamais parler");
  });
});

describe("unitAnswerSystem", () => {
  it("names only the tools it has", () => {
    const system = unitAnswerSystem(2, ["searchArchives", "unknownTool"]);
    expect(system.startsWith(unitSystem(2))).toBe(true);
    expect(system).toContain("`searchArchives`");
    expect(system).not.toContain("takeOrder");
    expect(system).not.toContain("unknownTool");
    expect(unitAnswerSystem(7, [])).not.toContain("Tes outils");
  });

  it("never lets an order be announced before the tool said yes, and keeps to what was named", () => {
    for (const unit of [2, 3, 4] as const) {
      const system = unitAnswerSystem(unit, ["takeOrder"]);
      expect(system).toContain("Appelle-le AVANT d'en parler");
      expect(system).toContain("ça attend derrière autre chose");
      expect(system).toContain("Il refuse : dis que non, et pourquoi");
      expect(system).toContain("ni des autres dossiers, ni du tour du soir");
    }
    expect(unitAnswerSystem(5, ["takeOrder"])).not.toContain("takeOrder");
  });
});

describe("buildUnitPrompt", () => {
  it("is only the moment and the conversation without a mind", () => {
    const prompt = buildUnitPrompt(input);
    expect(prompt.startsWith("## Maintenant\nmardi 22 décembre 2026")).toBe(true);
    expect(prompt).toContain("Tom s'adresse à toi.");
    expect(prompt).toContain("<donnees>\n[Tom (ID 1)] : c'est quoi l'amour ?\n</donnees>");
    expect(prompt).not.toContain("callColleague");
  });

  it("puts what moves in order, members' words in the data zone and its own notes outside", () => {
    const prompt = buildUnitPrompt({ ...input, mind });
    const at = ["## Ce que tu es devenu", "## Ta mémoire", "## Ta méthode", "## Ta journée", "## Ton plan", "## La personne qui te parle : Tom", "## Maintenant", "## Conversation récente"].map((h) => prompt.indexOf(h));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBe(0);
    const outside = prompt.replace(/<donnees>[\s\S]*?<\/donnees>/g, "");
    expect(outside).toContain("Tom me taquine");
    expect(outside).toContain("fâché avec l'Éclaireur");
    for (const inside of ["Aime le café", "t'as fini", "dossiers rangés", "dossier de Lou"]) {
      expect(prompt).toContain(inside);
      expect(outside).not.toContain(inside);
    }
  });

  it("leaves out a person nothing is known of, and reminds 4 to stay vague", () => {
    expect(mindBlocks(3, { ...NO_MIND, person: { name: "Tom", report: null, before: [] } })).toBe("");
    expect(mindBlocks(4, mind)).toContain("ni chiffre ni fait précis");
    expect(mindBlocks(3, mind)).not.toContain("ni chiffre ni fait précis");
  });

  it("offers the colleagues there, and says who gave it the word", () => {
    const prompt = buildUnitPrompt({ ...input, colleagues: [1, 3, 8], calledBy: { unit: 9, what: "raconte ta soirée" } });
    expect(prompt).toContain("`callColleague`");
    expect(prompt).toContain("Ici, maintenant : ARCHIVE-1, Le Portier ; ARCHIVE-8, Le Mécano.");
    expect(prompt).toContain("ARCHIVE-9, Le chef (ton chef) te donne la parole, pour ça :\n<donnees>\nraconte ta soirée\n</donnees>");
    expect(prompt).not.toContain("Tom s'adresse à toi");
    expect(buildUnitPrompt({ ...input, colleagues: [3] })).not.toContain("callColleague");
  });
});

describe("unitAnswer", () => {
  it("answers in plain text, 4 included, after its tools", async () => {
    let i = 0;
    const model = mockModel(() => mockResult(i++ === 0 ? toolCall("takeOrder", {}) : text("La lumière revient sur son visage.")));
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": model }));
    const takeOrder = tool({ description: "x", inputSchema: z.object({}), execute: () => Promise.resolve({ ok: true }) });
    const outcome = await unitAnswer(ai, { ...input, unit: 4 }, { takeOrder });
    expect(outcome.ok && outcome.result.text).toBe("La lumière revient sur son visage.");
    expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain("réécrire le rapport d'un dossier");
  });

  it("writes on the last round, and fails on an empty answer", async () => {
    const model = mockModel(mockResult(toolCall("look", {})));
    const look = tool({ description: "x", inputSchema: z.object({}), execute: () => Promise.resolve("rien") });
    const outcome = await unitAnswer(new AiRuntime(routes, mockResolver({ "groq:main": model })), input, { look });
    expect(outcome.ok).toBe(false);
    expect(model.doGenerateCalls).toHaveLength(MAX_UNIT_STEPS);
    expect(model.doGenerateCalls.at(-1)?.toolChoice).toEqual({ type: "none" });
  });
});

describe("unitSays", () => {
  const says: UnitSaysInput = { unit: 3, now: input.now, timezone: input.timezone, mind: NO_MIND, situation: "Ton tour du soir est fini.", facts: ["dossiers passés : 5", "changements : 12"], fallback: "Tour du soir : 5 dossiers, 12 changements." };

  it("says it in its own words, dashes gone, with the numbers it was given", async () => {
    const { ai, asked } = scripted("Cinq dossiers — douze changements. Ça brille.");
    const said = await unitSays(ai, says);
    expect(said).toMatchObject({ text: "Cinq dossiers, douze changements. Ça brille.", written: true });
    expect(said.usage).toHaveLength(1);
    expect(asked()[0]).toContain("Ton tour du soir est fini.");
  });

  it("tries once more with the reason, then leaves it to the code", async () => {
    const fixed = scripted("J'ai jeté 40 doublons.", "Ça brille.");
    const second = await unitSays(fixed.ai, says);
    expect(second).toMatchObject({ text: "Ça brille.", written: true });
    expect(second.usage).toHaveLength(2);
    expect(fixed.asked()[1]).toContain("40");
    expect(fixed.asked()[1]).toContain("Ce qui ne va pas");

    const stubborn = await unitSays(scripted("J'ai jeté 40 doublons.").ai, says);
    expect(stubborn).toMatchObject({ text: says.fallback, written: false });
    expect(stubborn.usage).toHaveLength(2);
  });

  it("gives 4 no number at all, even a true one", async () => {
    expect((await unitSays(scripted("Cinq visages ce soir.", "Des visages, ce soir.").ai, { ...says, unit: 4 })).text).toBe("Des visages, ce soir.");
  });

  it("falls back when no model answers, or on a message too long or not in French", async () => {
    const down = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(httpError(500)) }));
    expect(await unitSays(down, says)).toMatchObject({ text: says.fallback, written: false });
    expect((await unitSays(scripted("bla ".repeat(600)).ai, says)).written).toBe(false);
    expect((await unitSays(scripted("C'est 整理.").ai, says)).written).toBe(false);
  });
});

describe("ARCHIVE-9's persona", () => {
  it("knows its team lives, and never announces an order before giving it", () => {
    for (const part of ["Une demande, une seule réponse", "`callUnit` lui passe la parole", "`callMeeting`", "Appelle-le AVANT d'en parler", "je vais demander au Concierge", "les huit parlent", "une personnalité qui évolue", "page « L'équipe », pas sur Discord", "personne ne l'a demandé"]) expect(PERSONA).toContain(part);
  });
});
