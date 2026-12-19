import type { TranscriptMessage } from "@archive-9/core";
import { describe, expect, it } from "vitest";
import { analyse, buildAnalysisPrompt, describeServer, parseDay, sanitiseAnalysis, type AnalysisInput, type RawAnalysis } from "./analysis.ts";
import { INITIAL_SELF_STATE } from "./canned.ts";
import { ANALYSIS_SYSTEM } from "./prompts/analysis.ts";
import { buildReflectionPrompt, reflect, type ReflectionInput } from "./reflection.ts";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { buildSummaryCheckPrompt, buildSummaryPrompt, checkCard, checkSummary, summarise } from "./summary.ts";
import { mockModel, mockResolver, mockResult, text } from "./test-utils.ts";

const chain = parseRoute("openrouter:main");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };
const runtime = (output: unknown) =>
  new AiRuntime(routes, mockResolver({ "openrouter:main": mockModel(mockResult(text(typeof output === "string" ? output : JSON.stringify(output)))) }));

const SELF = "9";
const msg = (id: string, authorId: string, content: string, minute = 0): TranscriptMessage => ({
  id,
  authorId,
  authorName: authorId === "1" ? "Tom" : authorId === "2" ? "Léa" : "ARCHIVE-9",
  authorIsBot: authorId === SELF,
  isSelf: authorId === SELF,
  content,
  replyToId: null,
  createdAt: new Date(Date.UTC(2026, 10, 20, 20, minute)),
});

const input: AnalysisInput = {
  selfId: SELF,
  timezone: "Europe/Paris",
  participants: [
    {
      id: "1",
      name: "Tom",
      isBot: false,
      summary: "Joueur de Valorant.",
      affinity: 20,
      trust: 60,
      feeling: "complice",
      facts: [{ id: "uuid-a", ref: "AAAAA1", category: "games", nature: "fact", confidence: 0.9, content: "Joue à Valorant." }],
    },
    {
      id: "2",
      name: "Léa",
      isBot: false,
      summary: null,
      affinity: null,
      trust: null,
      feeling: null,
      facts: [{ id: "uuid-b", ref: "BBBBB2", category: "identity", nature: "fact", confidence: 0.8, content: "A 24 ans." }],
    },
    { id: SELF, name: "ARCHIVE-9", isBot: true, summary: null, affinity: null, trust: null, feeling: null, facts: [] },
    { id: "500", name: "Le Royaume", isBot: false, isServer: true, summary: null, affinity: null, trust: null, feeling: null, facts: [] },
  ],
  conversations: [
    {
      channelName: "général",
      context: [msg("10", "2", "on parle de quoi")],
      messages: [msg("11", "1", "je lâche Valorant pour CS2", 1), msg("12", "2", "Tom ronfle en vocal", 2), msg("13", SELF, "noté", 3)],
    },
  ],
};

const fact = (over: Partial<RawAnalysis["facts"][number]>): RawAnalysis["facts"][number] => ({
  memberId: "1",
  category: "games",
  nature: "fact",
  confidence: 0.9,
  content: "Joue à CS2.",
  sourceMessageIds: ["11"],
  reportedBy: null,
  replaces: null,
  ...over,
});

const empty: RawAnalysis = { facts: [], retractions: [], relationships: [] };

describe("follow-ups from an analysis", () => {
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const note = (over: Partial<NonNullable<RawAnalysis["followUps"]>[number]>) => ({ memberId: "1", about: "son passage sur CS2", from: soon, sourceMessageId: "11", ...over });

  it("keeps a dated note backed by the person's message, never for the server or from its own words", () => {
    const result = sanitiseAnalysis(
      { ...empty, followUps: [note({}), note({ memberId: "500" }), note({ sourceMessageId: "13" }), note({ from: "jeudi" }), note({ from: "2099-01-01" })] },
      input,
    );
    expect(result.followUps).toEqual([{ memberId: "1", about: "son passage sur CS2", dueAt: parseDay(soon, "Europe/Paris"), sourceMessageId: "11", private: false }]);
  });

  it("marks a note born in a DM as private", () => {
    const dm = { ...input, conversations: input.conversations.map((c) => ({ ...c, private: true })) };
    expect(sanitiseAnalysis({ ...empty, followUps: [note({})] }, dm).followUps?.[0]?.private).toBe(true);
  });

  it("reads a day at midnight where the bot lives", () => {
    expect(parseDay("2026-12-18", "Europe/Paris")?.toISOString()).toBe("2026-12-17T23:00:00.000Z");
    expect(parseDay("2026-02-30", "Europe/Paris")).toBeNull();
  });
});

describe("what the analysis leaves out", () => {
  it("only leaves out passwords, keys and bank details, for safety", () => {
    expect(ANALYSIS_SYSTEM).toContain("Mots de passe, clés (API, licences, codes d'accès) et infos bancaires");
    expect(ANALYSIS_SYSTEM).not.toMatch(/Adresses|téléphone|orientation sexuelle|religion/);
  });

  it("counts what it withheld once per message and kind, only from members' messages of the batch", () => {
    const w = (kind: "password" | "key" | "bank", sourceMessageId: string) => ({ kind, sourceMessageId });
    const result = sanitiseAnalysis({ ...empty, withheld: [w("password", "#11"), w("password", "11"), w("key", "11"), w("bank", "999"), w("bank", "13")] }, input);
    expect(result.withheld).toEqual(["password", "key"]);
    expect(sanitiseAnalysis(empty, input).withheld).toEqual([]);
  });
});

describe("buildAnalysisPrompt", () => {
  it("lists participants with fact references and marks the context", () => {
    const prompt = buildAnalysisPrompt(input);
    expect(prompt).toContain("ARCHIVE-9 a l'ID 9.");
    expect(prompt).toContain("- Tom (ID 1) · affinité 20 (de -50 à 50), confiance 60 (de 0 à 50), ressenti : complice");
    expect(prompt).toContain("#AAAAA1 · games · fait · 0.9 · Joue à Valorant.");
    expect(prompt).toContain("#BBBBB2 · identity · fait · 0.8 · A 24 ans.");
    expect(prompt).toContain("- Léa (ID 2) · aucune relation");
    expect(prompt).toContain("Aucune info connue.");
    expect(prompt).toContain("## Conversation 1 · #général · vendredi 20 novembre 2026");
    expect(prompt).toMatch(/\(contexte, déjà analysé\)\n21:00 #10 .*\n\(à analyser\)\n21:01 #11/);
    expect(prompt).toContain("[ARCHIVE-9 (ID 9)] : noté");
  });

  it("shows what a member took off their profile, so it isn't learned again", () => {
    const removed = [{ content: "A inventé un faux opt-out.", reason: "c'était un test" }];
    const prompt = buildAnalysisPrompt({ ...input, participants: input.participants.map((p, i) => (i === 0 ? { ...p, removed } : p)) });
    expect(prompt).toContain("  Corrigé ou retiré par la personne elle-même (ne réapprends pas l'ancienne version) :\n  ✕ A inventé un faux opt-out. (raison : c'était un test)");
    const corrected = buildAnalysisPrompt({
      ...input,
      participants: input.participants.map((p, i) => (i === 0 ? { ...p, removed: [{ content: "En licence.", newContent: "En master.", reason: "" }] } : p)),
    });
    expect(corrected).toContain("  ✎ En licence. → En master.\n");
  });

  it("handles a batch without context or participants", () => {
    const prompt = buildAnalysisPrompt({ ...input, participants: [], conversations: [{ channelName: null, context: [], messages: [msg("11", "1", "x")] }] });
    expect(prompt).toContain("- (aucun)");
    expect(prompt).toContain("#inconnu");
    expect(prompt).not.toContain("contexte");
  });
});

describe("server profile", () => {
  const server = { id: "500", name: "Le Royaume", summary: "Débats CS2." };

  it("describes the server in the analysis prompt", () => {
    const prompt = buildAnalysisPrompt({ ...input, server });
    expect(prompt).toContain("## Le serveur\nNom : Le Royaume (ID 500).\nCe que tu en as appris : Débats CS2.");
    expect(prompt).toContain("- Le Royaume (ID 500) · le serveur lui-même");
    expect(describeServer({ ...server, summary: null })).toBe("Nom : Le Royaume (ID 500).");
  });

  it("keeps group facts as they are and gives the server no relationship", () => {
    const result = sanitiseAnalysis(
      {
        facts: [fact({ memberId: "500", category: "in_jokes", content: "Le mot de passe 10codes.", sourceMessageIds: ["12"] })],
        retractions: [],
        relationships: [{ memberId: "500", affinityDelta: 3, trustDelta: 0, reason: "x", sourceMessageId: null, feeling: null, howTheyTreatMe: null }],
      },
      input,
    );
    expect(result.facts[0]).toMatchObject({ memberId: "500", nature: "fact", reportedBy: null });
    expect(result.relationships).toEqual([]);
  });

  it("has its own summary prompt", async () => {
    const summaryInput = { name: "Le Royaume", isBot: false, isServer: true, feeling: null, facts: [] };
    expect(buildSummaryPrompt(summaryInput)).toContain("Serveur : Le Royaume\n");
    const model = mockModel(mockResult(text(JSON.stringify({ summary: "x".repeat(1200), tagline: "t" }))));
    const outcome = await summarise(new AiRuntime(routes, mockResolver({ "openrouter:main": model })), summaryInput);
    expect(outcome.summary?.summary).toHaveLength(1200);
    const sent = JSON.stringify(model.doGenerateCalls[0]?.prompt);
    expect(sent).toContain("garde sur le serveur Discord");
    expect(sent).toContain("Le Royaume est le nom de ce serveur");
    expect(model.doGenerateCalls[0]?.providerOptions).toMatchObject({ openrouter: { reasoning: { enabled: false } } });
  });
});

describe("sanitiseAnalysis", () => {
  it("keeps valid facts and maps corrections to the right fact", () => {
    const result = sanitiseAnalysis({ ...empty, facts: [fact({ replaces: "#aaaaa1", sourceMessageIds: ["#11", "11", "999"] })] }, input);
    expect(result.facts).toEqual([
      {
        memberId: "1",
        category: "games",
        nature: "fact",
        confidence: 0.9,
        content: "Joue à CS2.",
        sourceMessageIds: ["11"],
        reportedBy: null,
        replacesRef: "AAAAA1",
      },
    ]);
  });

  it("drops facts about unknown people or ARCHIVE-9, without sources, or duplicated", () => {
    const result = sanitiseAnalysis(
      {
        ...empty,
        facts: [
          fact({ memberId: "77" }),
          fact({ memberId: SELF, sourceMessageIds: ["13"] }),
          fact({ sourceMessageIds: ["10"] }),
          fact({ content: "Est un agent du FBI.", sourceMessageIds: ["13"] }),
          fact({ content: "  " }),
          fact({}),
          fact({ content: "joue à cs2." }),
        ],
      },
      input,
    );
    expect(result.facts).toHaveLength(1);
  });

  it("turns a fact said by someone else into a reported one, with its reporter", () => {
    const result = sanitiseAnalysis(
      { ...empty, facts: [fact({ content: "Ronfle en vocal.", category: "habits", sourceMessageIds: ["12"] })] },
      input,
    );
    expect(result.facts[0]).toMatchObject({ nature: "reported", reportedBy: "2" });
    const claimed = sanitiseAnalysis({ ...empty, facts: [fact({ nature: "reported", reportedBy: "ID 2", sourceMessageIds: ["12"] })] }, input);
    expect(claimed.facts[0]?.reportedBy).toBe("2");
  });

  it("never lets a correction touch another member's fact, and clamps confidence", () => {
    const result = sanitiseAnalysis({ ...empty, facts: [fact({ replaces: "#BBBBB2", confidence: 7 })] }, input);
    expect(result.facts[0]).toMatchObject({ replacesRef: null, confidence: 1 });
    expect(sanitiseAnalysis({ ...empty, facts: [fact({ confidence: Number.NaN })] }, input).facts[0]?.confidence).toBe(0.5);
  });

  it("caps the number of facts", () => {
    const many = Array.from({ length: 30 }, (_, i) => fact({ content: `Info ${String(i)}` }));
    expect(sanitiseAnalysis({ ...empty, facts: many }, input).facts).toHaveLength(20);
  });

  it("keeps known retractions and clean relationship updates", () => {
    const result = sanitiseAnalysis(
      {
        facts: [],
        retractions: [{ ref: "#BBBBB2", reason: "elle dément" }, { ref: "#ZZZZZ9", reason: "?" }],
        relationships: [
          { memberId: "1", affinityDelta: 9.4, trustDelta: -2.2, reason: " ", sourceMessageId: "#11", feeling: " ", howTheyTreatMe: "Me parle comme à un pote." },
          { memberId: "1", affinityDelta: 1, trustDelta: 1, reason: "doublon", sourceMessageId: null, feeling: null, howTheyTreatMe: null },
          { memberId: SELF, affinityDelta: 1, trustDelta: 1, reason: "soi", sourceMessageId: null, feeling: null, howTheyTreatMe: null },
          { memberId: "2", affinityDelta: Number.NaN, trustDelta: 0, reason: "ok", sourceMessageId: "10", feeling: "méfiant", howTheyTreatMe: null },
        ],
      },
      input,
    );
    expect(result.retractions).toEqual([{ ref: "BBBBB2", memberId: "2", reason: "elle dément" }]);
    expect(result.relationships).toEqual([
      { memberId: "1", affinityDelta: 0.5, trustDelta: -0.5, reason: "sans précision", sourceMessageId: "11", feeling: null, howTheyTreatMe: "Me parle comme à un pote." },
      { memberId: "2", affinityDelta: 0, trustDelta: 0, reason: "ok", sourceMessageId: null, feeling: "méfiant", howTheyTreatMe: null },
    ]);
  });
});

describe("analyse", () => {
  it("returns the sanitised result", async () => {
    const outcome = await analyse(runtime({ ...empty, facts: [fact({})] }), input);
    expect(outcome.result?.facts).toHaveLength(1);
    expect(outcome.ref?.id).toBe("openrouter:main");
    expect(outcome.usage).toHaveLength(1);
  });

  it("returns no result when the output is invalid", async () => {
    const outcome = await analyse(runtime("pas du json"), input);
    expect(outcome.result).toBeNull();
    expect(outcome.usage[0]?.status).toBe("error");
  });
});

describe("summarise", () => {
  const summaryInput = {
    name: "Tom",
    isBot: false,
    feeling: "complice",
    facts: [
      { category: "games" as const, nature: "fact" as const, confidence: 0.9, content: "Joue à CS2.", reportedByName: null },
      { category: "habits" as const, nature: "reported" as const, confidence: 0.5, content: "Ronfle en vocal.", reportedByName: "Léa" },
      { category: "humor" as const, nature: "probable_joke" as const, confidence: 0.3, content: "Se dit terroriste.", reportedByName: null },
    ],
  };

  it("describes each fact with its nature", () => {
    const prompt = buildSummaryPrompt(summaryInput);
    expect(prompt).toContain("Membre : Tom\nCe qu'ARCHIVE-9 ressent pour lui : complice");
    expect(prompt).toContain("- [habits · rapporté par Léa · 0.5] Ronfle en vocal.");
    expect(prompt).toContain("- [humor · blague probable · 0.3] Se dit terroriste.");
    expect(buildSummaryPrompt({ ...summaryInput, isBot: true, feeling: null })).toContain("(un autre bot IA du serveur)");
  });

  it("returns a trimmed summary, or null when empty or invalid", async () => {
    expect((await summarise(runtime({ summary: " Joueur de CS2. ", tagline: "Il vise mieux qu'il ne parle.", card: [] }), summaryInput)).summary).toEqual({
      summary: "Joueur de CS2.",
      tagline: "Il vise mieux qu'il ne parle.",
      card: [],
    });
    expect((await summarise(runtime({ summary: " ", tagline: "x", card: [] }), summaryInput)).summary).toBeNull();
    expect((await summarise(runtime("nope"), summaryInput)).summary).toBeNull();
    // The server has no card.
    expect((await summarise(runtime({ summary: "Un serveur.", tagline: "x" }), { ...summaryInput, isServer: true })).summary).toEqual({ summary: "Un serveur.", tagline: "x" });
  });

  const carded = {
    ...summaryInput,
    facts: [
      { ref: "AAAAAA", category: "identity" as const, nature: "fact" as const, confidence: 0.9, content: "A 24 ans depuis le 2 novembre.", reportedByName: null, bornAt: new Date("2026-11-03") },
      { ref: "BBBBBB", category: "background" as const, nature: "fact" as const, confidence: 0.8, content: "Vit à Grenoble.", reportedByName: null, bornAt: new Date("2026-02-10") },
    ],
    card: [
      { key: "age", label: "Âge", value: "23 ans", note: null, reason: null, correctedAt: null },
      { key: "city", label: "Ville", value: "Lyon", note: null, reason: null, correctedAt: new Date("2026-06-01") },
      { key: "main_game", label: "Joue surtout à", value: "CS2", note: null, reason: null, correctedAt: null },
      { key: "languages", label: "Langues", value: null, note: null, reason: null, correctedAt: null },
      { key: "sport", label: "Sport", value: "Escalade", note: null, reason: "Une activité régulière.", correctedAt: null },
    ],
  };

  it("shows the card with its identifiers, corrections and reasons", () => {
    const prompt = buildSummaryPrompt(carded);
    expect(prompt).toContain("- age : Âge = 23 ans\n");
    expect(prompt).toContain("- city : Ville = Lyon · corrigé sur le site le 2026-06-01");
    expect(prompt).toContain("- sport : Sport = Escalade · ligne ajoutée : Une activité régulière.");
    expect(prompt).toContain("- #AAAAAA [identity · fait · 0.9 · 2026-11-03] A 24 ans depuis le 2 novembre.");
  });

  it("keeps only card values the dossier backs", () => {
    const kept = checkCard(
      [
        { key: "age", value: "24 ans", note: "depuis le 2 nov.", refs: ["#AAAAAA", "#ZZZZZZ"], unsure: false },
        // A value without a fragment of the list: dropped, the old one stays.
        { key: "main_game", value: "Valorant", note: null, refs: ["#ZZZZZZ"], unsure: false },
        // Corrected on the site in June, the fragment is from February: the person's word holds.
        { key: "city", value: "Grenoble", note: null, refs: ["#BBBBBB"], unsure: false },
        { key: "languages", value: null, note: null, refs: [], unsure: false },
        { key: "nope", value: "x", note: null, refs: ["#AAAAAA"], unsure: false },
        { key: "sport", value: null, note: null, refs: [], unsure: false },
      ],
      carded,
    );
    expect(kept).toEqual([
      { key: "age", value: "24 ans", note: "depuis le 2 nov.", refs: ["AAAAAA"], unsure: false, saidAt: new Date("2026-11-03") },
      { key: "sport", value: null, note: null, refs: [], unsure: false, saidAt: null },
    ]);
  });

  it("on a card written before, moves a backed value only for a new fragment", () => {
    const filled = {
      ...carded,
      cardFilled: true,
      facts: [...carded.facts, { ref: "CCCCCC", category: "games" as const, nature: "fact" as const, confidence: 0.8, content: "Joue à CS2 tous les soirs.", reportedByName: null, isNew: true }],
      card: carded.card.map((c) => (c.key === "age" ? { ...c, refs: ["AAAAAA"] } : c.key === "main_game" ? { ...c, refs: ["BBBBBB"] } : c)),
    };
    const kept = checkCard(
      [
        // Reworded from the same old fragment: dropped.
        { key: "age", value: "24 ans", note: null, refs: ["#AAAAAA"], unsure: false },
        // A new fragment says it: kept.
        { key: "main_game", value: "CS2 tous les soirs", note: null, refs: ["#CCCCCC"], unsure: false },
      ],
      filled,
    );
    expect(kept.map((k) => k.key)).toEqual(["main_game"]);
    // Still backed: never cleared, even with a new fragment around.
    expect(checkCard([{ key: "age", value: null, note: null, refs: [], unsure: false }], filled)).toEqual([]);
    // Its fragments are gone: it may be cleared.
    const gone = { ...filled, card: filled.card.map((c) => (c.key === "age" ? { ...c, refs: ["DDDDDD"] } : c)) };
    expect(checkCard([{ key: "age", value: null, note: null, refs: [], unsure: false }], gone).map((k) => k.key)).toEqual(["age"]);
  });

  const check = { name: "Léo", summary: "Dev du bot, a cassé le .env une fois.", tagline: null, changes: ["Retiré : « A cassé le .env. » (raison : faux)", "Fusionné dans un autre fragment, qui le garde : « Joue à CS2. »"] };

  it("rereads a summary against what changed since", () => {
    const prompt = buildSummaryCheckPrompt(check);
    expect(prompt).toContain("Fiche : Dev du bot, a cassé le .env une fois.\nPhrase : (aucune)");
    expect(prompt).toContain("- Retiré : « A cassé le .env. » (raison : faux)\n- Fusionné dans");
  });

  it("says whether to rewrite, and asks for it when no model answers", async () => {
    expect((await checkSummary(runtime({ rewrite: true, why: " Parle encore du .env. " }), check)).check).toEqual({ rewrite: true, why: "Parle encore du .env." });
    expect((await checkSummary(runtime({ rewrite: false, why: "Rien de retiré n'y est." }), check)).check?.rewrite).toBe(false);
    expect((await checkSummary(runtime("nope"), check)).check).toBeNull();
  });
});

describe("reflect", () => {
  const reflection: ReflectionInput = {
    now: new Date(Date.UTC(2026, 10, 20, 22)),
    timezone: "Europe/Paris",
    state: { ...INITIAL_SELF_STATE, opinions: ["CS2 > Valorant"] },
    conversations: [{ channelName: "général", messages: [msg("11", "1", "salut", 1)] }],
    learned: [{ name: "Tom", nature: "probable_joke", content: "Se dit terroriste." }],
    relationshipChanges: [{ name: "Tom", affinityDelta: 2, trustDelta: -1, reason: "sympa" }],
  };

  it("numbers the current state and lists the day", () => {
    const prompt = buildReflectionPrompt(reflection);
    expect(prompt).toContain("Nous sommes le vendredi 20 novembre 2026.");
    expect(prompt).toContain("Opinions :\n1. CS2 > Valorant");
    expect(prompt).toContain("Blagues récurrentes :\n(aucune)");
    expect(prompt).toContain("- Tom : Se dit terroriste. (blague probable)");
    expect(prompt).toContain("- Tom : affinité +2, confiance -1 (sympa)");
    expect(prompt).toContain("### #général · 20 novembre");
    expect(prompt).toContain("## Les conversations du jour");
    const quiet = buildReflectionPrompt({ ...reflection, state: { ...INITIAL_SELF_STATE, notes: "" }, conversations: [], learned: [], relationshipChanges: [] });
    expect(quiet).toContain("(rien de neuf)");
    expect(quiet).toContain("(rien de notable)");
    expect(quiet).toContain("Notes : (aucune)");
  });

  it("gives the feedback to weigh, with the trust in each author", () => {
    const prompt = buildReflectionPrompt({
      ...reflection,
      state: { ...INITIAL_SELF_STATE, resolutions: ["je pique moins"] },
      feedback: [{ name: "Léa", trust: 70, content: "Trop agressif." }, { name: "Max", trust: null, content: "Tais-toi." }],
    });
    expect(prompt).toContain("Résolutions :\n1. je pique moins");
    expect(prompt).toContain("1. Léa (ta confiance : 70/50) : Trop agressif.");
    expect(prompt).toContain("2. Max (ta confiance : inconnue) : Tais-toi.");
    expect(buildReflectionPrompt(reflection)).toContain("## Les retours qu'on t'a faits sur ta façon d'être\n(aucun)");
  });

  it("reads a whole history in awakening mode", async () => {
    const prompt = buildReflectionPrompt({ ...reflection, mode: "awakening", server: { id: "500", name: "Le Royaume", summary: null } });
    expect(prompt).toContain("## Le serveur\nNom : Le Royaume (ID 500).");
    expect(prompt).toContain("## Ce que tu as appris sur les membres");
    expect(prompt).toContain("## Les conversations marquantes du mois");
    const awakening = {
      mood: "m",
      opinions: { add: [], remove: [] },
      runningJokes: { add: [], remove: [] },
      notes: "",
      serverFacts: [
        { category: "in_jokes", nature: "fact", confidence: 3, content: " Le mot de passe 10codes. " },
        { category: "other", nature: "inference", confidence: 0.5, content: " " },
      ],
    };
    const model = mockModel(mockResult(text(JSON.stringify(awakening))));
    const outcome = await reflect(new AiRuntime(routes, mockResolver({ "openrouter:main": model })), { ...reflection, mode: "awakening" });
    expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain("première prise de conscience");
    expect(outcome.serverFacts).toEqual([{ category: "in_jokes", nature: "fact", confidence: 1, content: "Le mot de passe 10codes." }]);
  });

  it("returns the requested change", async () => {
    const change = { mood: "amusé", opinions: { add: ["x"], remove: [] }, runningJokes: { add: [], remove: [] }, notes: "n" };
    expect((await reflect(runtime(change), reflection)).change).toEqual(change);
    expect((await reflect(runtime("nope"), reflection)).change).toBeNull();
  });
});
