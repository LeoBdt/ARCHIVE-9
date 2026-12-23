import { describe, expect, it } from "vitest";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { httpError, mockModel, mockResolver, mockResult, text } from "./test-utils.ts";
import { buildWelcomePrompt, milestone, plainWelcome, rememberedWelcomes, statedHours, WELCOME_SYSTEM, welcomeIdeas, writeWelcome, wrongHour, type WelcomeInput } from "./welcome.ts";

const chain = parseRoute("groq:main,openrouter:paid/model");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

const input: WelcomeInput = {
  now: new Date("2026-12-06T20:00:00Z"),
  timezone: "Europe/Paris",
  channelName: "Général",
  guest: {
    id: "1",
    name: "Léo",
    affinity: 12,
    feeling: "il me fait rire",
    fragments: [
      { ref: "K7QX3M", nature: "probable_joke", confidence: 0.6, content: "Prétend avoir battu un pigeon aux échecs.", reportedByName: null, readAt: null },
      { ref: "B2CD3E", nature: "reported", confidence: 0.8, content: "Mange ses pâtes froides.", reportedByName: "Tom", readAt: new Date("2026-11-26T20:00:00Z") },
    ],
  },
  present: ["Tom"],
  mood: "curieux",
  visits: { lately: 14, lastAt: new Date("2026-12-06T19:40:00Z") },
  previous: ["Salut Tom, toujours en retard."],
  toGuest: ["Léo ! Encore les pigeons ?"],
};

describe("buildWelcomePrompt", () => {
  it("describes who arrives with the fragments it may read, in the data zone", () => {
    const prompt = buildWelcomePrompt(input, [{ text: "le témoin : tu prends le salon à partie" }]);
    expect(prompt).toContain("On est dimanche, il est 21:00. Salon vocal « Général ». Déjà là : Tom.");
    expect(prompt).toContain("Léo (affinité 12 de -50 à 50, ressenti : il me fait rire), fragments que tu peux lire :\n<donnees>\n#K7QX3M · blague probable · 0.6 : Prétend avoir battu un pigeon aux échecs.\n#B2CD3E · rapporté par Tom · 0.8 · déjà lu il y a 10 jours : Mange");
    expect(prompt).toContain("15e passage en 12 h, le dernier il y a 20 min.");
    expect(prompt).toContain("dont tu ne reprends ni le début ni la fin :\n- « Salut Tom, toujours en retard. »");
    expect(prompt).toContain("Ce que tu lui as dit les dernières fois :\n- « Léo ! Encore les pigeons ? »");
    expect(prompt).toContain("## Pistes pour cette fois\n- le témoin : tu prends le salon à partie\nPrends-en une");
    expect(WELCOME_SYSTEM).toContain("Si aucun fragment ne se prête à un accueil");
    expect(WELCOME_SYSTEM).not.toContain("religion");
    expect(WELCOME_SYSTEM).toContain("tu ne dis jamais à quelqu'un d'aller dormir");
  });

  it("welcomes without the dossier when there's no fragment, never saying it's empty", () => {
    const prompt = buildWelcomePrompt({ ...input, guest: { id: "2", name: "Max", affinity: null, feeling: null, fragments: [] }, present: [], visits: { lately: 0, lastAt: null }, previous: [], toGuest: [] }, []);
    expect(prompt).toContain("Max. Pas de fragment à lire cette fois : accueil sans parler de son dossier.");
    expect(prompt).toContain("Premier accueil de cette personne en vocal.");
    expect(prompt).toContain("Personne d'autre n'est là.");
    expect(prompt).not.toContain("Pistes");
    expect(prompt).not.toContain("Tes derniers accueils");
    expect(WELCOME_SYSTEM).toContain("Ne dis jamais que tu n'as rien sur quelqu'un");
  });

  it("says when it last came by", () => {
    const prompt = buildWelcomePrompt({ ...input, visits: { lately: 0, lastAt: new Date("2026-11-20T20:00:00Z") } }, []);
    expect(prompt).toContain("De retour en vocal après 16 jours.");
  });

  it("tells the count only at a few visits, not each time", () => {
    expect([...Array(100).keys()].filter((n) => milestone(n))).toEqual([15, 30, 60]);
    expect(buildWelcomePrompt({ ...input, visits: { lately: 14, lastAt: new Date("2026-12-06T19:40:00Z") } }, [])).toContain("15e passage en 12 h");
  });

  it("forgets its welcomes that counted visits, so it doesn't keep counting", () => {
    expect(rememberedWelcomes(["Léo, 27e fois ce soir.", "La vingt-huitième, Léo ?", "Trois fois en une heure, 3 fois !", "Léo ! Encore les pigeons ?"])).toEqual(["Léo ! Encore les pigeons ?"]);
    expect(rememberedWelcomes(["Léo. Deux heures du matin, le salon vide.", "Léo ! Encore les pigeons ?"])).toEqual(["Léo ! Encore les pigeons ?"]);
    const prompt = buildWelcomePrompt({ ...input, visits: { lately: 26, lastAt: new Date("2026-12-06T19:40:00Z") }, previous: ["Léo, 27e fois ce soir."], toGuest: ["Léo, 27e fois ce soir."] }, []);
    expect(prompt).not.toContain("27e");
    expect(prompt).not.toContain("passage");
  });

  it("says nothing of an ordinary visit", () => {
    for (const visits of [1, 2, 4, 9, 19, 21].map((lately) => ({ lately, lastAt: new Date("2026-12-06T19:40:00Z") })).concat({ lately: 0, lastAt: new Date("2026-12-04T20:00:00Z") })) {
      const prompt = buildWelcomePrompt({ ...input, visits }, []);
      expect(prompt).not.toContain("passage");
      expect(prompt).not.toContain("De retour");
      expect(welcomeIdeas({ ...input, visits }, () => 0.5, 20).map((i) => i.name)).not.toContain("revenant");
    }
  });
});

describe("wrongHour", () => {
  const at = (iso: string) => new Date(iso);
  // 23:52 in Paris.
  const late = at("2026-12-23T22:52:00Z");

  it("catches an hour that isn't the one it is", () => {
    expect(wrongHour("Léo. Deux heures du matin, le salon vide, et tu viens quand même.", late, "Europe/Paris")).toBe(true);
    expect(wrongHour("Il est 15h, Léo.", late, "Europe/Paris")).toBe(true);
    expect(wrongHour("Léo, 02:00 et tu traînes ici.", late, "Europe/Paris")).toBe(true);
    expect(wrongHour("Il est midi, Léo !", late, "Europe/Paris")).toBe(true);
  });

  it("lets the right hour through, rounded or not", () => {
    expect(wrongHour("Léo, il est presque minuit.", late, "Europe/Paris")).toBe(false);
    expect(wrongHour("Onze heures du soir, Léo.", late, "Europe/Paris")).toBe(false);
    expect(wrongHour("23h52, Léo. Précis.", late, "Europe/Paris")).toBe(false);
    expect(wrongHour("Il est onze heures, Léo.", late, "Europe/Paris")).toBe(false);
    expect(wrongHour("Deux heures du mat, Léo.", at("2026-12-23T00:40:00Z"), "Europe/Paris")).toBe(false);
  });

  it("leaves durations and plain welcomes alone", () => {
    expect(statedHours("Léo, ça fait deux heures qu'on t'attend.")).toEqual([]);
    expect(statedHours("Léo ! Encore les pigeons cet après-midi ?")).toEqual([]);
    expect(statedHours("Dix-sept heures du soir")).toEqual([[17]]);
    expect(statedHours("il est déjà 9 h")).toEqual([[9, 21]]);
  });
});

describe("welcomeIdeas", () => {
  const names = (i: WelcomeInput, random: () => number) => welcomeIdeas(i, random, 20).map((idea) => idea.name);

  it("only offers shapes that fit the arrival", () => {
    const all = names(input, () => 0.5);
    expect(all).toEqual(expect.arrayContaining(["archiviste", "témoin", "revenant", "heure"]));
    expect(all).not.toContain("première fois");
    expect(all).not.toContain("salon vide");
    expect(all).not.toContain("retrouvailles");
    expect(all).not.toContain("curieux");

    const alone = names({ ...input, guest: { ...input.guest, fragments: [] }, present: [], visits: { lately: 0, lastAt: new Date("2026-11-20T20:00:00Z") } }, () => 0.5);
    expect(alone).toEqual(expect.arrayContaining(["curieux", "salon vide", "retrouvailles", "minimaliste"]));
    expect(alone).not.toContain("archiviste");
    expect(alone).not.toContain("témoin");
    expect(alone).not.toContain("revenant");
    expect(names({ ...input, visits: { lately: 0, lastAt: null } }, () => 0.5)).toContain("première fois");
  });

  it("draws three, differently each time", () => {
    const draw = (seed: number) => {
      let x = seed;
      return welcomeIdeas(input, () => (x = (x * 9301 + 49297) % 233280) / 233280).map((i) => i.name);
    };
    expect(draw(1)).toHaveLength(3);
    expect(new Set([1, 2, 3, 4, 5].map((seed) => draw(seed).join())).size).toBeGreaterThan(1);
  });
});

describe("writeWelcome", () => {
  it("returns what to say and only the fragments it was offered", async () => {
    const answer = { said: "Léo ! **Mes archives** disent que tu as battu un pigeon aux échecs #K7QX3M.", refs: ["#K7QX3M", "ZZZZZZ"] };
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify(answer)))) }));
    const outcome = await writeWelcome(ai, input);
    expect(outcome.said).toBe("Léo ! Mes archives disent que tu as battu un pigeon aux échecs.");
    expect(outcome.refs).toEqual(["K7QX3M"]);
    expect(outcome.ref?.id).toBe("groq:main");
    expect(outcome.usage[0]?.task).toBe("reply");
    expect(outcome.ideas).toHaveLength(3);
  });

  it("tries the next model when the welcome states the wrong hour", async () => {
    const ai = new AiRuntime(
      routes,
      mockResolver({
        "groq:main": mockModel(mockResult(text(JSON.stringify({ said: "Léo. Deux heures du matin, et tu viens quand même.", refs: [] })))),
        "openrouter:paid/model": mockModel(mockResult(text(JSON.stringify({ said: "Léo, neuf heures du soir, pile.", refs: [] })))),
      }),
    );
    const outcome = await writeWelcome(ai, input);
    expect(outcome.said).toBe("Léo, neuf heures du soir, pile.");
    expect(outcome.usage[0]?.error).toContain("dit une heure qui n'est pas la bonne");
  });

  it("reads a welcome the model wrapped in its own JSON again", async () => {
    const inner = JSON.stringify({ said: "Léo. Le salon vide, et tu viens quand même.", refs: ["#K7QX3M"] });
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify({ said: inner, refs: [] })))) }));
    const outcome = await writeWelcome(ai, input);
    expect(outcome.said).toBe("Léo. Le salon vide, et tu viens quand même.");
    expect(outcome.refs).toEqual(["K7QX3M"]);
  });

  it("tries the next model on an empty answer, and skips paid ones past the budget", async () => {
    const ai = new AiRuntime(
      routes,
      mockResolver({
        "groq:main": mockModel(mockResult(text(JSON.stringify({ said: " 🎉 ", refs: [] })))),
        "openrouter:paid/model": mockModel(mockResult(text(JSON.stringify({ said: "Salut Léo.", refs: [] })))),
      }),
    );
    const outcome = await writeWelcome(ai, input);
    expect(outcome.said).toBe("Salut Léo.");
    expect(outcome.isFallback).toBe(true);
    expect(outcome.usage[0]?.error).toContain("vide ou en chinois");

    const broke = await writeWelcome(new AiRuntime(routes, mockResolver({ "groq:main": mockModel(httpError(500)), "openrouter:paid/model": mockModel(httpError(500)) })), input, { freeOnly: true });
    expect(broke.said).toBeNull();
    expect(broke.skipped).toEqual(["openrouter:paid/model budget_spent"]);
  });
});

describe("plainWelcome", () => {
  it("says hello by name, in many shapes", () => {
    expect(plainWelcome("Léo", [], () => 0)).toBe("Salut Léo.");
    expect(new Set(Array.from({ length: 12 }, (_, i) => plainWelcome("Léo", [], () => i / 12))).size).toBe(12);
  });

  it("doesn't repeat its last ones", () => {
    expect(plainWelcome("Léo", ["Salut Léo."], () => 0)).toBe("Tiens, Léo.");
  });
});
