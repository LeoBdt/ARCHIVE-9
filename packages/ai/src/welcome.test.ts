import { describe, expect, it } from "vitest";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { httpError, mockModel, mockResolver, mockResult, text } from "./test-utils.ts";
import { buildWelcomePrompt, plainWelcome, WELCOME_SYSTEM, writeWelcome, type WelcomeInput } from "./welcome.ts";

const chain = parseRoute("groq:main,openrouter:paid/model");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };

const input: WelcomeInput = {
  now: new Date("2026-12-06T20:00:00Z"),
  timezone: "Europe/Paris",
  channelName: "Général",
  guests: [
    {
      id: "1",
      name: "Léo",
      affinity: 12,
      feeling: "il me fait rire",
      fragments: [
        { ref: "K7QX3M", nature: "probable_joke", confidence: 0.6, content: "Prétend avoir battu un pigeon aux échecs.", reportedByName: null },
        { ref: "B2CD3E", nature: "reported", confidence: 0.8, content: "Mange ses pâtes froides.", reportedByName: "Tom" },
      ],
    },
    { id: "2", name: "Max", affinity: null, feeling: null, fragments: [] },
  ],
  present: ["Tom"],
  mood: "curieux",
  previous: ["Salut Tom, toujours en retard."],
};

describe("buildWelcomePrompt", () => {
  it("lists who arrives with the fragments it may read, in the data zone", () => {
    const prompt = buildWelcomePrompt(input);
    expect(prompt).toContain("salon vocal « Général ». Déjà là : Tom.");
    expect(prompt).toContain("- Léo (affinité 12 de -50 à 50, ressenti : il me fait rire), fragments que tu peux lire :\n<donnees>\n#K7QX3M · blague probable · 0.6 : Prétend avoir battu un pigeon aux échecs.\n#B2CD3E · rapporté par Tom · 0.8");
    expect(prompt).toContain("- Max : aucun fragment à lire, accueil simple.");
    expect(prompt).toContain("« Salut Tom, toujours en retard. »");
    expect(WELCOME_SYSTEM).toContain("origines, sa religion, son orientation, un handicap");
  });

  it("greets a big group as one, without fragments", () => {
    const guests = Array.from({ length: 6 }, (_, i) => ({ ...input.guests[0], id: String(i), name: `P${String(i)}` })) as WelcomeInput["guests"];
    const prompt = buildWelcomePrompt({ ...input, guests, present: [], previous: [] });
    expect(prompt).toContain("6 personnes arrivent d'un coup");
    expect(prompt).not.toContain("K7QX3M");
    expect(prompt).toContain("Personne d'autre n'est là.");
  });
});

describe("writeWelcome", () => {
  it("returns what to say and only the fragments it was offered", async () => {
    const answer = { said: "Léo ! **Mes archives** disent que tu as battu un pigeon aux échecs #K7QX3M. Max, salut.", refs: ["#K7QX3M", "ZZZZZZ"] };
    const ai = new AiRuntime(routes, mockResolver({ "groq:main": mockModel(mockResult(text(JSON.stringify(answer)))) }));
    const outcome = await writeWelcome(ai, input);
    expect(outcome.said).toBe("Léo ! Mes archives disent que tu as battu un pigeon aux échecs. Max, salut.");
    expect(outcome.refs).toEqual(["K7QX3M"]);
    expect(outcome.ref?.id).toBe("groq:main");
    expect(outcome.usage[0]?.task).toBe("reply");
  });

  it("tries the next model on an empty answer, and skips paid ones past the budget", async () => {
    const ai = new AiRuntime(
      routes,
      mockResolver({
        "groq:main": mockModel(mockResult(text(JSON.stringify({ said: " 🎉 ", refs: [] })))),
        "openrouter:paid/model": mockModel(mockResult(text(JSON.stringify({ said: "Salut Max.", refs: [] })))),
      }),
    );
    const outcome = await writeWelcome(ai, input);
    expect(outcome.said).toBe("Salut Max.");
    expect(outcome.isFallback).toBe(true);
    expect(outcome.usage[0]?.error).toContain("vide ou en chinois");

    const broke = await writeWelcome(new AiRuntime(routes, mockResolver({ "groq:main": mockModel(httpError(500)), "openrouter:paid/model": mockModel(httpError(500)) })), input, { freeOnly: true });
    expect(broke.said).toBeNull();
    expect(broke.skipped).toEqual(["openrouter:paid/model budget_spent"]);
  });
});

describe("plainWelcome", () => {
  it("names one or several people", () => {
    expect(plainWelcome(["Léo"], () => 0)).toBe("Salut Léo.");
    expect(plainWelcome(["Léo", "Tom", "Max"], () => 0.3)).toBe("Tiens, Léo, Tom et Max. Bienvenue.");
    expect(plainWelcome(["a", "b", "c", "d", "e"])).toBe("Salut la bande.");
  });
});
