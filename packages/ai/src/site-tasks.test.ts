import { describe, expect, it } from "vitest";
import { INITIAL_SELF_STATE } from "./canned.ts";
import { reflect } from "./reflection.ts";
import { parseRoute } from "./routes.ts";
import { AiRuntime, type Routes } from "./runtime.ts";
import { answerMindComment, buildChangelogPrompt, buildCorrectionPrompt, buildSkillRequestPrompt, planCorrection, planSkill, screenLine, writeChangelog, writeScreenLines } from "./site-tasks.ts";
import { buildDossierTidyPrompt, checkDossierTidy, planDossierTidy } from "./tidy.ts";
import { mockModel, mockResolver, mockResult, text } from "./test-utils.ts";

const route = parseRoute("openrouter:main");
const routes: Routes = { triage: route, reply: route, analysis: route, reflection: route, vision: route, embedding: route, voice: route };
const runtime = (output: unknown) => new AiRuntime(routes, mockResolver({ "openrouter:main": mockModel(mockResult(text(JSON.stringify(output)))) }));
const broken = () => new AiRuntime(routes, mockResolver({ "openrouter:main": mockModel(mockResult(text("pas du JSON"))) }));

const correction = {
  name: "Dave",
  editorName: "Léo",
  byOwner: false,
  before: "Joue à LoL en ranked.",
  after: "Ne joue plus à LoL, il est passé sur Valorant.",
  reason: "il a arrêté",
  facts: [
    { ref: "AAAAA1", category: "games", content: "Joue en ranked le soir." },
    { ref: "BBBBB2", category: "tastes", content: "Déteste la coriandre." },
  ],
  categories: [
    { key: "games", label: "Jeux" },
    { key: "other", label: "Divers" },
  ],
};

describe("a correction from the site", () => {
  it("says who changed what, as data", () => {
    const prompt = buildCorrectionPrompt(correction);
    expect(prompt).toContain("Léo (admin), sur le dossier de Dave");
    expect(prompt).toContain("Avant : Joue à LoL en ranked.\nAprès : Ne joue plus");
    expect(prompt).toContain("#AAAAA1 · games · Joue en ranked le soir.");
    expect(buildCorrectionPrompt({ ...correction, after: null, byOwner: true })).toContain("Retiré : Joue à LoL");
  });

  it("keeps only known fragments and drawers", async () => {
    const outcome = await planCorrection(
      runtime({ retract: [{ ref: "#aaaaa1", why: "venait de LoL" }, { ref: "#ZZZZZ9", why: "?" }], add: [{ category: "nope", content: "Joue à Valorant." }, { category: "games", content: "x" }], say: "Compris." }),
      correction,
    );
    expect(outcome.value).toEqual({ retract: [{ ref: "AAAAA1", why: "venait de LoL" }], add: [{ category: "other", content: "Joue à Valorant." }], say: "Compris." });
    expect((await planCorrection(broken(), correction)).value).toBeNull();
  });
});

describe("a skill taught from the site", () => {
  const input = { requesterName: "Léo", text: "Réagis avec 🌧️ quand on parle de pluie.", now: new Date("2026-11-24T14:00:00Z"), timezone: "Europe/Paris", channels: ["général", "météo"] };

  it("gives the channels and the current skill when editing", () => {
    expect(buildSkillRequestPrompt(input)).toContain("Salons : #général, #météo");
    const edit = buildSkillRequestPrompt({ ...input, current: { name: "pluie", kind: "triggered", triggers: ["pluie"], rule: "Réagis.", channel: "météo", member: null } });
    expect(edit).toContain("## La skill actuelle (modification)\nNom : pluie\nType : triggered (pluie)");
    expect(edit).toContain("Salon : #météo");
  });

  it("returns its plan", async () => {
    const plan = { accept: true, refusal: "", name: "pluie", kind: "triggered", triggers: ["pluie"], rule: "Réagis avec 🌧️.", until: null, channel: null, onlyRequester: false, understood: "Compris.", example: "« il pleut » → 🌧️" };
    expect((await planSkill(runtime(plan), input)).value).toMatchObject({ name: "pluie", kind: "triggered" });
  });
});

describe("a comment on its mind", () => {
  it("answers in a few sentences", async () => {
    const outcome = await answerMindComment(runtime({ say: "  Tu as raison à moitié.  " }), { authorName: "Léo", about: "blague : x", comment: "usée", state: INITIAL_SELF_STATE });
    expect(outcome.value).toBe("Tu as raison à moitié.");
    expect((await answerMindComment(broken(), { authorName: "Léo", about: "x", comment: "y", state: INITIAL_SELF_STATE })).value).toBeNull();
  });
});

describe("the changelog", () => {
  it("keeps lines tied to real commits", async () => {
    const commits = [{ sha: "abcdef1234567", title: "feat(web): recherche", body: "- tri par date\n- tri par affinité" }, { sha: "1234567abcdef", title: "fix(web): le tri", body: "" }];
    const outcome = await writeChangelog(
      runtime({ comment: "Plus de tris.", items: [{ type: "new", text: "Tri par date.", sha: "abcdef1" }, { type: "new", text: "Le tri ne saute plus.", sha: "1234567" }, { type: "new", text: "Inventé.", sha: "0000000" }] }),
      { kind: "site", label: "1.1.0", commits },
    );
    expect(outcome.value).toEqual({ comment: "Plus de tris.", items: [{ type: "new", text: "Tri par date.", sha: "abcdef1" }, { type: "fixed", text: "Le tri ne saute plus.", sha: "1234567" }] });
    expect((await writeChangelog(broken(), { kind: "site", label: "1.1.0", commits })).value).toBeNull();
  });

  it("tells each side which files are its own when a commit touched both", () => {
    const both = { sha: "abcdef1234567", title: "feat(site): nouvelle navigation", body: "- deux barres\n- le carnet change de page dans le persona", files: ["packages/ai/src/prompts/persona.ts"], elsewhere: true };
    const prompt = buildChangelogPrompt({ kind: "core", label: "Novahe", commits: [both] });
    expect(prompt).toContain("Version du bot : Novahe");
    expect(prompt).toContain("Fichiers du bot : packages/ai/src/prompts/persona.ts");
    expect(prompt).toContain("Ce commit touche aussi un autre côté : ne garde que ce qui concerne le côté du bot.");
    expect(prompt).toContain("préfixe feat");
    expect(buildChangelogPrompt({ kind: "site", label: "1.2.0", commits: [{ ...both, files: ["apps/web/src/client/nav.ts"], elsewhere: false }] })).not.toContain("touche aussi");
  });

  it("tells a side what another side already wrote for a shared commit, and drops a copy", async () => {
    const both = { sha: "abcdef1234567", title: "feat: l'attente suit le rattrapage", body: "", files: ["apps/bot/src/catchup.ts"], elsewhere: true };
    const already = [{ side: "site" as const, sha: "abcdef1", text: "La page « En attente » suit le rattrapage paquet par paquet." }];
    const prompt = buildChangelogPrompt({ kind: "core", label: "Novahe", commits: [both], already });
    expect(prompt).toContain("Déjà écrit pour ce commit, ne le répète pas :\n- (journal du site) La page « En attente » suit le rattrapage paquet par paquet.");
    const outcome = await writeChangelog(
      runtime({ comment: "Ok.", items: [{ type: "changed", text: "La page En attente suit le rattrapage, paquet par paquet !", sha: "abcdef1" }, { type: "changed", text: "Le rattrapage dit où il en est.", sha: "abcdef1" }] }),
      { kind: "core", label: "Novahe", commits: [both], already },
    );
    expect(outcome.value?.items.map((i) => i.text)).toEqual(["Le rattrapage dit où il en est."]);
  });
});

describe("the version in three lines for le direct", () => {
  it("keeps three short lines without a full stop, dropping the ones too long", async () => {
    const commits = [{ sha: "abcdef1234567", title: "feat(direct): la mise à jour en trois actes", body: "" }];
    const outcome = await writeScreenLines(runtime({ lines: ["Il retient mieux les prénoms.", "La mise à jour suit les vraies étapes du déploiement", "", "Une de trop", "Et encore une"] }), commits);
    expect(outcome.value).toEqual(["Il retient mieux les prénoms", "Une de trop", "Et encore une"]);
    expect(outcome.value?.every((l) => l.length <= 32)).toBe(true);
    expect((await writeScreenLines(broken(), commits)).value).toBeNull();
  });

  it("drops a line too long rather than cutting it", () => {
    expect(screenLine("Anticonstitutionnellementissimement!")).toBe("");
    expect(screenLine("  SES COÛTS   SONT PLUS CLAIRS ")).toBe("SES COÛTS SONT PLUS CLAIRS");
  });
});

describe("tidying a dossier", () => {
  const day = new Date("2026-11-20T12:00:00Z");
  const fact = (rank: number, nature: "fact" | "probable_joke" = "fact", category = "other") => ({
    id: `id${String(rank)}`,
    ref: `R0000${String(rank)}`,
    number: rank,
    category,
    nature,
    confidence: 0.8,
    content: `fragment ${String(rank)}`,
    sources: 1,
    reportedByName: null,
    createdAt: day,
  });
  const input = {
    name: "Léa",
    isServer: false,
    summary: null,
    facts: [fact(1), fact(2), fact(3, "probable_joke"), fact(4), fact(5), fact(6), fact(7)],
    drawers: [
      { key: "games", label: "Jeux", personal: false, count: 0 },
      { key: "other", label: "Divers", personal: false, count: 7 },
    ],
    room: 1,
    lookalikes: [["id1", "id2"]] as [string, string][],
    timezone: "Europe/Paris",
  };

  it("lists the dossier by identifier, with the lookalike pairs", () => {
    const prompt = buildDossierTidyPrompt(input);
    expect(prompt).toContain("#R00001 ~ #R00002");
    expect(prompt).toContain("#R00007 · other · fait");
  });

  it("keeps one operation per fragment, known drawers and merges within one nature", () => {
    const checked = checkDossierTidy(
      {
        merges: [
          { keep: "#R00001", remove: ["#R00002"], content: null, why: "même chose" },
          { keep: "#R00004", remove: ["#R00003"], content: null, why: "une blague et un fait" },
        ],
        deletes: [{ ref: "#R00002", kind: "vide", by: null, why: "déjà fusionné" }, { ref: "#R00009", kind: "vide", by: null, why: "inconnu" }],
        rewrites: [{ ref: "#R00004", content: "mieux dit", why: "plus clair" }],
        moves: [{ ref: "#R00004", to: "games", why: "déjà réécrit" }, { ref: "#R00005", to: "nope", why: "x" }, { ref: "#r00005", to: "games", why: "un jeu" }],
        drawers: [{ label: "Sa moto", why: "trois fragments", refs: ["#R00005", "#R00006", "#R00007"] }],
        lines: [],
        dropLines: [],
      },
      input,
    );
    expect(checked.merges).toEqual([{ keepId: "id1", removeIds: ["id2"], content: null, why: "même chose" }]);
    expect(checked.deletes).toEqual([]);
    expect(checked.rewrites).toEqual([{ factId: "id4", content: "mieux dit", why: "plus clair" }]);
    expect(checked.drawers).toEqual([{ label: "Sa moto", why: "trois fragments", factIds: ["id5", "id6", "id7"] }]);
    expect(checked.moves).toEqual([]);
  });

  it("returns no plan when every model fails", async () => {
    expect((await planDossierTidy(broken(), input)).plan).toBeNull();
  });
});

describe("the midday reflection", () => {
  it("only touches the mood, the journal and the jokes, and picks a face", async () => {
    const outcome = await reflect(runtime({ mood: "calme", icon: "tired", runningJokes: { add: ["une"], remove: [] }, notes: "matinée tranquille" }), {
      mode: "midday",
      now: new Date(),
      timezone: "Europe/Paris",
      state: INITIAL_SELF_STATE,
      conversations: [],
      learned: [],
      relationshipChanges: [],
    });
    expect(outcome.change).toEqual({ mood: "calme", notes: "matinée tranquille", runningJokes: { add: ["une"], remove: [] }, opinions: { add: [], remove: [] } });
    expect(outcome.icon).toBe("tired");
  });

  it("keeps the evening's verdicts that point at real feedback", async () => {
    const outcome = await reflect(
      runtime({ mood: "m", opinions: { add: [], remove: [] }, runningJokes: { add: [], remove: [] }, notes: "n", verdicts: [{ n: 1, verdict: "adopted", why: "Trois personnes." }, { n: 5, verdict: "ignored", why: "?" }] }),
      { now: new Date(), timezone: "Europe/Paris", state: INITIAL_SELF_STATE, conversations: [], learned: [], relationshipChanges: [], feedback: [{ name: "Léa", trust: 70, content: "trop sec" }] },
    );
    expect(outcome.verdicts).toEqual([{ n: 1, verdict: "adopted", why: "Trois personnes." }]);
  });
});
