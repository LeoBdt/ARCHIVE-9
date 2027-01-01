import { PRIVATE_DM_MARK } from "@archive-9/core";
import type { JournalRows, UnitMeeting, UnitTask } from "@archive-9/db";
import { describe, expect, it } from "vitest";
import { buildJournal, type JournalContext } from "./journal.ts";
import { teamUnits } from "./team.ts";
import type { JournalLife } from "./unit-life.ts";

type Usage = JournalRows["usage"][number];
type Decision = JournalRows["decisions"][number];

const at = new Date("2026-12-12T20:00:00Z");
const usage = (runId: string, task: string, over: Partial<Usage> = {}): Usage => ({
  id: `${runId}-${task}`,
  runId,
  task,
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  servedModel: null,
  upstreamProvider: null,
  fallbackReason: null,
  inputTokens: 1000,
  outputTokens: 100,
  reasoningTokens: 0,
  costUsd: 0.01,
  durationMs: 1200,
  status: "ok",
  error: null,
  detail: null,
  replyMessageIds: null,
  version: null,
  createdAt: at,
  ...over,
} as Usage);
const decision = (runId: string, over: Partial<Decision> = {}): Decision => ({
  id: `d-${runId}`,
  runId,
  messageId: "300000000000000001",
  channelId: "200000000000000001",
  channelName: "jeux",
  guildId: "100000000000000001",
  authorId: "400000000000000001",
  authorName: "Nico",
  authorAvatar: null,
  outcome: "replied",
  reason: null,
  addressed: true,
  interest: 8,
  content: "on était combien au raid ?",
  details: { sent: "Six." },
  askedAt: at,
  createdAt: at,
  ...over,
});
const rows = (over: Partial<JournalRows> = {}): JournalRows => ({ closed: new Map(), usage: [], decisions: [], events: [], settings: [], operations: [], facts: [], corrections: [], versions: [], verdicts: [], removed: [], passReadings: [], ...over });
const ctx = (viewer: { id: string; isAdmin: boolean }): JournalContext => ({
  viewer,
  open: new Set(["200000000000000001"]),
  channelNames: new Map(),
  names: new Map(),
});
const member = ctx({ id: "400000000000000009", isAdmin: false });
const admin = ctx({ id: "400000000000000008", isAdmin: true });

describe("buildJournal", () => {
  it("puts a reply and its calls together, readable in an open channel", () => {
    const { affairs, rawAllowed } = buildJournal(rows({ usage: [usage("r1", "triage"), usage("r1", "reply")], decisions: [decision("r1")] }), member);
    expect(affairs).toHaveLength(1);
    expect(affairs[0]).toMatchObject({ key: "run:r1", kind: "reply", private: null });
    expect(affairs[0]?.calls).toHaveLength(2);
    expect(rawAllowed.has("run:r1")).toBe(true);
  });

  it("keeps someone else's DM to its outcome", () => {
    const dm = decision("r2", { guildId: null, channelId: "200000000000000002" });
    const { affairs, rawAllowed } = buildJournal(rows({ usage: [usage("r2", "reply")], decisions: [dm] }), member);
    expect(affairs[0]).toMatchObject({ private: "dm", hero: null });
    expect(JSON.stringify(affairs[0])).not.toContain("raid");
    expect(rawAllowed.has("run:r2")).toBe(false);
  });

  it("shows a DM to admins, unless it was made private", () => {
    const dm = decision("r3", { guildId: null, channelId: "200000000000000002" });
    expect(buildJournal(rows({ usage: [usage("r3", "reply")], decisions: [dm] }), admin).affairs[0]?.private).toBeNull();
    const secret = decision("r4", { guildId: null, channelId: "200000000000000002", details: { private: true } });
    expect(buildJournal(rows({ usage: [usage("r4", "reply")], decisions: [secret] }), admin).affairs[0]?.private).toBe("dm");
  });

  describe("the images of a private DM", () => {
    const image = usage("r8", "vision", { detail: `image image · ${PRIVATE_DM_MARK}`, model: "yeux" });
    const dm = decision("r8", { guildId: null, details: { sent: "Beau chat.", private: true } });

    it("show with the answer to its member, as their own step", () => {
      const { affairs, rawAllowed, usageIds } = buildJournal(rows({ usage: [image, usage("r8", "reply")], decisions: [dm] }), ctx({ id: dm.authorId, isAdmin: false }));
      expect(affairs).toHaveLength(1);
      expect(affairs[0]?.steps).toMatchObject([{ kind: "vision", what: "Image regardée", costUsd: 0.01 }, { kind: "reply", costUsd: 0.01 }]);
      expect(new Set(affairs[0]?.steps.map((x) => x.model)).size).toBe(2);
      expect(rawAllowed.has("run:r8")).toBe(true);
      expect(usageIds.get("run:r8")).toContain(image.id);
    });

    it("open nothing to an admin, before the answer is decided either", () => {
      for (const decisions of [[dm], []]) {
        const { affairs, rawAllowed } = buildJournal(rows({ usage: [image], decisions }), admin);
        expect(affairs).toMatchObject([{ private: "dm", source: "Message privé" }]);
        expect(rawAllowed.size).toBe(0);
      }
    });

    it("still count for ARCHIVE-6, without a name", () => {
      const units = teamUnits(rows({ usage: [image, usage("r8", "reply")], decisions: [dm] }), [], admin, { summaries: { total: 0, stale: 0 }, version: null });
      expect(units.find((u) => u.id === 6)?.works.map((w) => w.what)).toEqual(["Image regardée pour une réponse en MP"]);
    });
  });

  it("shows its author their own DM", () => {
    const dm = decision("r5", { guildId: null, channelId: "200000000000000002", details: { private: true } });
    const self = ctx({ id: "400000000000000001", isAdmin: false });
    expect(buildJournal(rows({ usage: [usage("r5", "reply")], decisions: [dm] }), self).affairs[0]?.private).toBeNull();
  });

  it("leaves vectors out", () => {
    expect(buildJournal(rows({ usage: [usage("e1", "embedding")] }), admin).affairs).toHaveLength(0);
  });

  it("hides admin-only events from members", () => {
    const event = { id: "ev1", kind: "restart", memberId: null, memberName: null, summary: "Redémarrage", data: {}, adminOnly: true, private: false, createdAt: at } as JournalRows["events"][number];
    expect(buildJournal(rows({ events: [event] }), member).affairs).toHaveLength(0);
    expect(buildJournal(rows({ events: [event] }), admin).affairs).toHaveLength(1);
  });

  it("shows one pass of the analysis as one affair, with its halves and when it comes back", () => {
    const call = (id: string, detail: string, over: Partial<Usage> = {}) => usage("a1", "analysis", { id, detail, reasoningTokens: 40, ...over });
    const list = [
      call("u1", "120 messages · morceau 1/2"),
      call("u2", "90 messages · morceau 2/2 · sortie inutilisable, coupé en deux", { status: "error", error: "rejected output: empty answer (no JSON)" }),
      call("u3", "45 messages · morceau 2/2, moitié 1/2"),
      call("u4", "45 messages · morceau 2/2, moitié 2/2 · messages remis en attente, prochain essai à 21:14", { status: "error", error: "rejected output: empty answer (no JSON)" }),
    ];
    const { affairs } = buildJournal(rows({ usage: list }), admin);
    expect(affairs).toHaveLength(1);
    expect(affairs[0]).toMatchObject({ kind: "analysis", what: "Analyse de 165 messages en 2 morceaux, puis messages remis en attente, prochain essai à 21:14" });
    expect(affairs[0]?.steps.map((s) => s.what)).toEqual([
      "Analyse de 120 messages",
      "Analyse de 90 messages : sortie inutilisable, coupé en deux",
      "Analyse de 45 messages",
      "Analyse de 45 messages : messages remis en attente, prochain essai à 21:14",
    ]);
    expect(affairs[0]?.steps[0]?.sections).toContainEqual({ t: "p", h: "Tokens", text: "Raisonnement 40 tokens, réponse 60 tokens" });
  });

  it("counts what the analysis withheld for safety, never what it was", () => {
    const list = [usage("a3", "analysis", { id: "w1", detail: "40 messages · 2 infos écartées pour sécurité : mot de passe, clé" })];
    const [affair] = buildJournal(rows({ usage: list }), admin).affairs;
    expect(affair?.what).toBe("Analyse de 40 messages : 2 infos écartées pour sécurité");
    expect(affair?.steps.at(-1)).toMatchObject({ kind: "fragment", what: "2 infos écartées pour sécurité : mot de passe, clé" });
  });

  it("says why the analysis read then, on each call", () => {
    const list = [usage("a4", "analysis", { id: "r1", detail: "12 messages · lu : 2 conversations finies, 1 qui remplit un paquet" })];
    const [affair] = buildJournal(rows({ usage: list }), admin).affairs;
    expect(affair?.what).toBe("Analyse de 12 messages");
    expect(affair?.steps[0]?.sections).toContainEqual({ t: "p", h: "Pourquoi maintenant", text: "2 conversations finies, 1 qui remplit un paquet" });
  });

  it("shows a failed reflection among the reflections, each try with its error and the next one", () => {
    const bad = { status: "error", error: "No object generated: could not parse the response. (fin : stop)", reasoningTokens: 0 } as const;
    const list = [
      usage("r1", "reflection", { id: "r1i", detail: "enquête : 2 requêtes, 0 lecture de code" }),
      usage("r1", "reflection", { id: "r1a", detail: "evening · essai 1 sur 3 · sortie illisible, nouvel essai tout de suite", ...bad }),
      usage("r1", "reflection", { id: "r1b", detail: "evening · essai 2 sur 3 · sortie illisible, nouvel essai tout de suite", ...bad }),
      usage("r1", "reflection", { id: "r1c", detail: "evening · essai 3 sur 3 · réflexion reportée, prochain essai à 23:05", ...bad }),
    ];
    const [affair] = buildJournal(rows({ usage: list }), admin).affairs;
    expect(affair).toMatchObject({ kind: "error", what: "Réflexion du soir ratée, prochain essai à 23:05", source: "Tâche du soir" });
    // In the reflections tab too: its main step is a reflection.
    expect(affair?.steps.at(-1)).toMatchObject({ kind: "reflection" });
    expect(affair?.steps.map((s) => s.what)).toEqual([
      "Enquête : 2 requêtes, 0 lecture de code",
      "Essai 1 sur 3 : sortie illisible, nouvel essai tout de suite",
      "Essai 2 sur 3 : sortie illisible, nouvel essai tout de suite",
      "Essai 3 sur 3 : réflexion reportée, prochain essai à 23:05",
      "Réflexion du soir ratée, prochain essai à 23:05",
    ]);
    expect(affair?.steps[1]?.sections).toContainEqual({ t: "p", h: "Tokens", text: "Raisonnement 0 tokens, réponse 100 tokens" });
    expect(affair?.steps.at(-1)?.sections).toContainEqual({ t: "p", h: "Ensuite", text: "Réflexion reportée, prochain essai à 23:05." });
  });

  it("tells the evening tidy that went on without the reflection", () => {
    const e = { id: "e1", kind: "tidy", memberId: null, memberName: null, summary: "Rangement sans réflexion ce soir : 9 dossiers rangés, la réflexion reprend à 23:05", data: { error: "evening reflection produced no usable output" }, adminOnly: false, private: false, createdAt: at };
    const [affair] = buildJournal(rows({ events: [e] }), member).affairs;
    expect(affair).toMatchObject({ kind: "fragment", source: "Rangement", what: e.summary });
  });

  it("tells who removed a fragment, why, and the text that went", () => {
    const c = { id: "c1", factId: "f1", ref: "K7QX3M", memberId: "400000000000000001", memberName: "Nico", content: "Habite à Lyon.", newContent: null, reason: "j'ai déménagé", source: "site", by: "400000000000000008", byName: "Léo", createdAt: at };
    const [affair] = buildJournal(rows({ corrections: [c] }), member).affairs;
    expect(affair).toMatchObject({ what: "#K7QX3M retiré du dossier de Nico, par Léo (admin)", hero: { t: "text", h: "Le fragment retiré", text: "Habite à Lyon." } });
    expect(affair?.steps[0]?.sections).toContainEqual({ t: "p", h: "Pourquoi", text: "j'ai déménagé" });
    const own = buildJournal(rows({ corrections: [{ ...c, by: null, byName: null, source: "discord" }] }), member).affairs[0];
    expect(own?.what).toBe("#K7QX3M retiré du dossier de Nico, à la demande de Nico");
  });

  it("says when a failed analysis tries again, not just that it failed", () => {
    const failed = usage("a2", "analysis", { detail: "120 messages · messages remis en attente, prochain essai à 22:05", status: "error", error: "Service Unavailable" });
    expect(buildJournal(rows({ usage: [failed] }), admin).affairs[0]).toMatchObject({ kind: "error", what: "Analyse : messages remis en attente, prochain essai à 22:05" });
  });

  it("shows a tidy in parts as one affair per dossier", () => {
    const list = [
      usage("t1", "analysis", { id: "t1a", detail: "rangement Tom, morceau 1/2" }),
      usage("t1", "analysis", { id: "t1b", detail: "rangement Tom, morceau 2/2 · repris au prochain rangement", status: "error", error: "rejected output: empty answer (no JSON)" }),
    ];
    const { affairs } = buildJournal(rows({ usage: list }), admin);
    expect(affairs).toHaveLength(1);
    expect(affairs[0]).toMatchObject({ kind: "fragment", what: "Rangement : Tom, une partie attend le prochain rangement" });
    expect(affairs[0]?.steps.map((s) => s.what)).toEqual(["Rangement, morceau 1/2", "Rangement, morceau 2/2 : repris au prochain rangement"]);
  });

  const fact = (over: Partial<JournalRows["facts"][number]> = {}): JournalRows["facts"][number] => ({
    id: "f1",
    ref: "K7QX3M",
    memberId: "400000000000000001",
    memberName: "Nico",
    drawer: "Jeux",
    content: "Joue à Baldur's Gate 3 depuis sa sortie.",
    confidence: 0.9,
    nature: "fact",
    sourceMessageIds: [],
    reportedBy: null,
    createdAt: at,
    replaces: false,
    ...over,
  });
  const op = (over: Partial<JournalRows["operations"][number]> = {}): JournalRows["operations"][number] => ({
    id: "o1",
    memberId: "400000000000000001",
    memberName: "Nico",
    factId: "f0",
    ref: "K7QX3M",
    content: null,
    op: "merge",
    status: "applied",
    reason: "Deux fragments disent la même chose.",
    details: { merged: [{ id: "f9", ref: "K7QX3N", content: "Joue à BG3." }], after: "Joue à Baldur's Gate 3 depuis sa sortie." },
    run: "nightly",
    createdAt: new Date("2026-12-10T21:00:00Z"),
    decidedAt: at,
    decidedBy: "400000000000000008",
    decidedByName: "Léo",
    createdInSpan: false,
    decidedInSpan: true,
    ...over,
  });

  it("never shows a merged fragment as a new one", () => {
    const { affairs } = buildJournal(rows({ facts: [fact({ replaces: true })], operations: [op()] }), member);
    expect(affairs.map((a) => a.what)).toEqual(["Léo a validé le rangement du dossier de Nico : #K7QX3N fusionné dans #K7QX3M : « Joue à Baldur's Gate 3 depuis sa sortie. »"]);
  });

  it("says which fragments a merge took away, with their text and why", () => {
    const [affair] = buildJournal(rows({ operations: [op()] }), member).affairs;
    expect(affair?.steps[0]?.sections).toContainEqual({
      t: "changes",
      h: "Le fragment, en détail",
      items: [["#K7QX3N fusionné dans #K7QX3M", "« Joue à BG3. »", "« Joue à Baldur's Gate 3 depuis sa sortie. »", "Deux fragments disent la même chose."]],
    });
  });

  it("shows a moved fragment's text and its drawers", () => {
    const moved = op({ op: "move", status: "done", createdInSpan: true, decidedAt: null, decidedBy: null, decidedInSpan: false, content: "Joue le soir.", details: { from: "jeux", to: "loisirs" }, reason: "mieux rangé" });
    const [affair] = buildJournal(rows({ operations: [moved] }), member).affairs;
    expect(affair?.steps[0]?.sections).toContainEqual({ t: "changes", h: "Le fragment, en détail", items: [["#K7QX3M déplacé", "« Joue le soir. » jeux", "loisirs", "mieux rangé"]] });
  });

  it("says what the analysis took back, with the fragment's identifier", () => {
    const back = op({ op: "delete", status: "done", run: "analysis", reason: "Il a arrêté.", details: { before: "Joue au padel." }, createdAt: at, decidedAt: null, decidedBy: null, decidedByName: null, createdInSpan: true, decidedInSpan: false });
    expect(buildJournal(rows({ operations: [back] }), member).affairs.map((a) => a.what)).toEqual(["Analyse, dossier de Nico : #K7QX3M retiré : « Joue au padel. »"]);
  });

  it("still shows a fragment learned outside the analysis", () => {
    expect(buildJournal(rows({ facts: [fact()] }), member).affairs[0]?.what).toBe("#K7QX3M ajouté au dossier de Nico");
  });

  it("leaves out a decision taken on another day", () => {
    expect(buildJournal(rows({ operations: [op({ createdInSpan: true, decidedInSpan: false })] }), member).affairs).toHaveLength(1);
  });

  it("sums up the day's tidy in one line, each dossier a step", () => {
    const t = (n: number) => new Date(Date.parse("2026-12-18T22:05:00Z") + n * 60_000);
    const list = [
      usage("n1", "analysis", { id: "n1a", detail: "rangement Nico", createdAt: t(0) }),
      usage("n2", "analysis", { id: "n2a", detail: "rangement Tom", createdAt: t(1) }),
    ];
    const operations = [
      op({ id: "a", memberName: "Nico", op: "merge", status: "done", createdAt: t(0), createdInSpan: true, decidedAt: null, decidedInSpan: false, details: { merged: [{ id: "x", ref: "X", content: "x" }, { id: "y", ref: "Y", content: "y" }], after: "z" } }),
      op({ id: "b", memberName: "Tom", op: "move", status: "done", createdAt: t(1), createdInSpan: true, decidedAt: null, decidedInSpan: false, details: { from: "jeux", to: "loisirs" } }),
    ];
    const { affairs } = buildJournal(rows({ usage: list, operations }), admin);
    const bilan = affairs.find((a) => a.key.startsWith("tidy:"));
    expect(bilan?.what).toBe("Bilan du rangement : 2 dossiers, 2 fragments en moins, 1 changé de tiroir");
    expect(bilan?.steps.map((s) => [s.what, s.sections[0]])).toEqual([
      ["Rangement : Nico", { t: "p", h: "Bilan", text: "2 fragments en moins" }],
      ["Rangement : Tom", { t: "p", h: "Bilan", text: "1 changé de tiroir" }],
    ]);
  });

  it("puts the card values with the summary that wrote them", () => {
    const list = [usage("s1", "analysis", { id: "s1a", detail: "dossier 400000000000000001", createdAt: at })];
    const field = (key: string, label: string, before: string | null, after: string | null) => op({ id: key, op: "field_set", status: "done", factId: null, ref: null, run: "analysis", reason: "réécrit avec le rapport", details: { field: { key, label, before, after, refs: ["K7QX3M"] } }, createdAt: at, decidedAt: null, decidedBy: null, decidedByName: null, createdInSpan: true, decidedInSpan: false });
    const names = new Map([["400000000000000001", "Nico"]]);
    const { affairs } = buildJournal(rows({ usage: list, operations: [field("age", "Âge", null, "24 ans"), field("city", "Ville", "Lyon", "Grenoble")] }), { ...admin, names });
    expect(affairs).toHaveLength(1);
    expect(affairs[0]?.what).toBe("Résumé du dossier de Nico refait");
    expect(affairs[0]?.steps[0]?.sections).toContainEqual({ t: "list", h: "Sa carte", items: ["Âge : « 24 ans », d'après #K7QX3M", "Ville : « Lyon » → « Grenoble », d'après #K7QX3M"] });
  });

  it("shows a card corrected or hidden on the site as its own row, with who did it", () => {
    const names = new Map([["400000000000000001", "Nico"], ["400000000000000008", "Léo"]]);
    const base = { factId: null, ref: null, status: "done", run: "site", createdAt: at, decidedAt: null, decidedBy: null, decidedByName: null, createdInSpan: true, decidedInSpan: false } as const;
    const fix = op({ ...base, id: "c", op: "field_set", reason: "J'ai déménagé.", details: { field: { key: "city", label: "Ville", before: "Lyon", after: "Grenoble", by: "400000000000000001" } } });
    const hide = op({ ...base, id: "h", op: "field_hide", reason: "", details: { field: { key: "age", label: "Âge", hidden: true, by: "400000000000000008" } } });
    const { affairs } = buildJournal(rows({ operations: [fix, hide] }), { ...member, names });
    expect(affairs.map((a) => a.what)).toEqual(["Nico a corrigé Ville sur la carte de Nico", "Léo a masqué Âge sur le dossier de Nico (admin)"]);
    expect(affairs[0]?.hero).toEqual({ t: "diff", key: "Ville", before: "Lyon", after: "Grenoble" });
  });

  it("counts the lines a tidy added to a card", () => {
    const list = [usage("n1", "analysis", { id: "n1a", detail: "rangement Nico", createdAt: at })];
    const line = op({ id: "l", op: "field_add", status: "done", factId: null, ref: null, details: { field: { key: "sport", label: "Sport", after: "Escalade en salle", refs: ["K7QX3M"] } }, createdAt: at, decidedAt: null, decidedBy: null, decidedByName: null, createdInSpan: true, decidedInSpan: false });
    const [affair] = buildJournal(rows({ usage: list, operations: [line] }), admin).affairs;
    expect(affair?.steps.at(-1)?.sections[0]).toEqual({ t: "list", h: "Ce que j'ai fait", items: ["ligne ajoutée à la carte : Sport = « Escalade en salle », d'après #K7QX3M"] });
  });

  it("counts what an analysis kept, updated and retracted", () => {
    const list = [usage("a9", "analysis", { id: "a9a", detail: "199 messages", createdAt: at })];
    const facts = [fact({ id: "n1" }), fact({ id: "n2", ref: "K7QX3N" }), fact({ id: "u1", ref: "K7QX3P", replaces: true })];
    const removed = [{ id: "r1", ref: "K7QX3R", memberId: "400000000000000001", memberName: "Nico", content: "Habite à Lyon.", deletedAt: at }];
    const { affairs } = buildJournal(rows({ usage: list, facts, removed }), admin);
    expect(affairs[0]?.what).toBe("Analyse de 199 messages : 2 fragments gardés, 1 mis à jour, 1 retiré");
    expect(affairs[0]?.steps.map((s) => s.what)).toContain("K7QX3R retiré du dossier de Nico");
    const onlyUpdate = buildJournal(rows({ usage: list, facts: [fact({ replaces: true })] }), admin);
    expect(onlyUpdate.affairs[0]?.what).toBe("Analyse de 199 messages : 1 fragment mis à jour");
  });

  it("says who served a reply: the Token Pass, with its window, or OpenRouter while the pass rests", () => {
    const pass = { provider: "gateway", model: "deepseek/deepseek-v4.1-flash-1214", costUsd: 0, costSource: "token-pass", passUsd: 0.021, passDebitUsd: 0.0021, passExact: true, cachedInputTokens: 13_000 } as Partial<Usage>;
    const readings = [{ takenAt: new Date(at.getTime() - 60_000), startedAt: new Date(at.getTime() - 2 * 3_600_000), endsAt: new Date(at.getTime() + 3 * 3_600_000), usedUsd: 0.04, limitUsd: 1 }];
    const [onPass] = buildJournal(rows({ usage: [usage("p1", "reply", pass)], decisions: [decision("p1")], passReadings: readings }), { ...admin, timezone: "UTC" }).affairs;
    expect(onPass).toMatchObject({ via: "pass", passUsd: 0.0021, costUsd: 0 });
    expect(onPass?.facts).toEqual([
      ["Modèle", "DeepSeek V4.1 Flash -1214"],
      ["Fournisseur", "Token Pass (Vercel)"],
      ["Token Pass", "0,0021 $ du pass (0,021 $ au prix public)"],
      ["Fenêtre de 5 h", "4 % utilisés, jusqu'à 23:00"],
      ["Durée", "1,2 s"],
    ]);
    const fallback = { provider: "openrouter", model: "deepseek/deepseek-v4.1-flash", upstreamProvider: "deepinfra", costUsd: 0.0004, fallbackReason: "gateway:deepseek/deepseek-v4.1-flash-1214 pass_window" } as Partial<Usage>;
    const [secours] = buildJournal(rows({ usage: [usage("p2", "reply", fallback)], decisions: [decision("p2")], passReadings: readings }), { ...admin, timezone: "UTC" }).affairs;
    expect(secours?.via).toBe("fallback");
    expect(secours?.facts).toContainEqual(["Pourquoi le secours", "Fenêtre de 5 h du pass pleine, retour à 23:00"]);
    expect(secours?.calls[0]).toMatchObject({ model: "DeepSeek V4.1 Flash · OpenRouter (Deepinfra)", fallback: "secours : fenêtre du pass pleine" });
  });

  describe("the work of a task", () => {
    const TASK = "10000000-0000-4000-8000-000000000001";
    const HELD = "20000000-0000-4000-8000-000000000001";
    const later = (minutes: number) => new Date(at.getTime() + minutes * 60_000);
    const task = (over: Partial<UnitTask> = {}): UnitTask => ({
      id: TASK, unit: 3, kind: "tidy_dossier", target: { memberId: "400000000000000001" }, origin: "order", why: null, askedBy: "400000000000000001", channelId: "200000000000000001", messageId: "300000000000000001", private: false, meetingId: null,
      status: "done", dueAt: at, startedAt: later(1), endedAt: later(4), result: "Dossier de Nico : 2 changements.", createdAt: at, ...over,
    });
    const meeting: UnitMeeting = { id: HELD, calledBy: null, days: [], turns: [], plan: [], status: "done", startedAt: new Date("2026-12-11T21:00:00Z"), endedAt: new Date("2026-12-11T21:10:00Z") };
    const life = (tasks: UnitTask[], meetings: UnitMeeting[] = []): JournalLife => ({ from: new Date("2026-12-11T23:00:00Z"), to: new Date("2026-12-12T23:00:00Z"), serverId: "1", tasks: new Map(tasks.map((t) => [t.id, t])), meetings: new Map(meetings.map((m) => [m.id, m])), notes: [] });
    const names = new Map([["400000000000000001", "Nico"]]);
    const seenBy = (who: JournalContext, tasks: UnitTask[], meetings?: UnitMeeting[]) => ({ ...who, names, channelNames: new Map([["200000000000000001", "archive-3"]]), life: life(tasks, meetings) });
    const tidy = (detail = "rangement Nico") => usage(TASK, "analysis", { id: `u-${detail}`, detail, createdAt: later(2) });
    const order = (over: Partial<JournalRows["events"][number]> = {}) => ({ id: "ev1", kind: "unit_order", memberId: "400000000000000001", memberName: "Nico", summary: "Ordre : ranger un dossier", data: { unit: 3, targetId: "400000000000000001", taskId: TASK }, adminOnly: false, private: false, createdAt: at, ...over });

    it("is one affair: the order, its start, the tidy and its result", () => {
      const { affairs, rawStep } = buildJournal(rows({ usage: [tidy()], events: [order()] }), seenBy(admin, [task()]));
      expect(affairs).toHaveLength(1);
      expect(affairs[0]).toMatchObject({ key: `run:${TASK}`, kind: "fragment", unit: 3, what: "Rangement : Nico", origin: { text: "Demandé par Nico" }, messageId: "300000000000000001" });
      expect(affairs[0]?.steps.map((s) => s.what)).toEqual(["Demandé par Nico dans #archive-3 : Rangement du dossier de Nico", "Commencé", "Rangement : Nico", "Terminé"]);
      expect(affairs[0]?.steps.at(-1)?.sections).toContainEqual({ t: "p", h: "Résultat", text: "Dossier de Nico : 2 changements." });
      expect(affairs[0]?.facts?.slice(0, 3)).toEqual([["Demandé par", "Nico"], ["Où", "#archive-3"], ["Du début à la fin", "3 min 0 s"]]);
      // What the model received goes with the tidy, not with the end.
      expect(rawStep.get(`run:${TASK}`)).toBe(2);
    });

    it("keeps together the jobs of one run", () => {
      const read = task({ unit: 2, kind: "read_channel", target: { channelId: "200000000000000001" }, result: "12 messages lus." });
      const { affairs } = buildJournal(rows({ usage: [tidy("12 messages"), tidy("dossier 400000000000000001"), usage(TASK, "reply", { detail: "unité 2 · bilan", createdAt: later(3) })] }), seenBy(admin, [read]));
      expect(affairs).toHaveLength(1);
      expect(affairs[0]).toMatchObject({ kind: "analysis", unit: 2, what: "Analyse de 12 messages" });
      expect(affairs[0]?.calls).toHaveLength(3);
      expect(affairs[0]?.steps.map((s) => s.what)).toEqual(expect.arrayContaining(["Résumé du dossier de Nico refait", "Bilan"]));
    });

    it("leads to the meeting that planned it, and leaves the evening's round alone", () => {
      const planned = task({ origin: "meeting", askedBy: null, messageId: null, channelId: null, meetingId: HELD, why: "Trop de doublons." });
      const { affairs } = buildJournal(rows({ usage: [tidy(), usage("n1", "analysis", { detail: "rangement Tom" })] }), seenBy(member, [planned], [meeting]));
      expect(affairs.map((a) => [a.what, a.origin])).toEqual([
        ["Rangement : Nico", { text: "Plan de la réunion du 11/12", to: `/equipe?reunion=${HELD}` }],
        ["Rangement : Tom", { text: "Tour du soir" }],
      ]);
      expect(affairs[0]?.steps[0]).toMatchObject({ kind: "meeting", sections: [{ h: "Pourquoi", text: "Trop de doublons." }] });
    });

    it("says where a task stands before any work shows", () => {
      const say = (over: Partial<UnitTask>) => buildJournal(rows({}), seenBy(member, [task({ endedAt: null, result: null, ...over })])).affairs[0]?.what;
      expect(say({ status: "waiting", startedAt: null })).toBe("Rangement du dossier de Nico, en attente");
      expect(say({ status: "running" })).toBe("Rangement du dossier de Nico, en cours");
      expect(say({ status: "failed", endedAt: later(2) })).toBe("Rangement du dossier de Nico, raté");
    });

    it("keeps an order given in DM to who gave it, admins included", () => {
      const secret = task({ private: true, channelId: "300", unit: 5, kind: "web_search", target: { about: "un cadeau" }, result: "Trois idées de cadeau." });
      const told = { usage: [usage(TASK, "reply", { detail: "unité 5 · recherche" })], events: [order({ private: true })] };
      const [stub, ...none] = buildJournal(rows(told), seenBy(admin, [secret])).affairs;
      expect(none).toEqual([]);
      expect(stub).toMatchObject({ what: "Travail demandé en MP", private: "dm" });
      expect(JSON.stringify(stub)).not.toMatch(/cadeau|Nico/);
      expect(buildJournal(rows(told), seenBy(admin, [secret])).rawAllowed.size).toBe(0);
      const self = ctx({ id: "400000000000000001", isAdmin: false });
      expect(buildJournal(rows(told), seenBy(self, [secret])).affairs[0]).toMatchObject({ what: "Recherche sur le web (un cadeau)", private: null });
      // Work on what everyone reads shows as it always did, without saying someone asked.
      const [shown] = buildJournal(rows({ usage: [tidy()], events: [order({ private: true })] }), seenBy(admin, [task({ private: true })])).affairs;
      expect(shown?.what).toBe("Rangement : Nico");
      expect(shown?.origin).toBeUndefined();
      expect(JSON.stringify(shown)).not.toContain("Demandé");
    });

    it("doesn't say who gave an order in a private channel to those who can't see it", () => {
      const told = { usage: [tidy()], events: [order()] };
      const asked = task({ askedBy: "400000000000000002", why: "Tom le veut." });
      const all = (who: JournalContext) => {
        const seen = seenBy(who, [asked]);
        return buildJournal(rows(told), { ...seen, open: new Set(), names: new Map([...names, ["400000000000000002", "Tom"]]) }).affairs;
      };
      const [shown, ...none] = all(member);
      expect(none).toEqual([]);
      expect(shown).toMatchObject({ what: "Rangement : Nico", origin: { text: "Demande d'un salon privé" }, messageId: null, discord: null });
      expect(shown?.steps[0]?.what).toBe("Demande d'un salon privé : Rangement du dossier d'un membre");
      expect(shown?.facts?.[0]).toEqual(["Demandé dans", "un salon privé"]);
      expect(JSON.stringify(shown)).not.toMatch(/Tom|archive-3/);
      expect(all(admin)[0]).toMatchObject({ origin: { text: "Demandé par Tom" } });
      const works = teamUnits(rows(told), [], { ...seenBy(member, [asked]), open: new Set(), names: new Map([...names, ["400000000000000002", "Tom"]]) }, { summaries: { total: 0, stale: 0 }, version: null }).find((u) => u.id === 3)?.works;
      expect(works?.[0]?.what).toMatch(/, demande d'un salon privé$/);
      expect(JSON.stringify(works)).not.toContain("Tom");
    });

    it("still shows an order from before tasks as its own row, and doesn't call its tidy the evening's", () => {
      const old = order({ data: { unit: 3, targetId: "400000000000000001" } });
      const { affairs } = buildJournal(rows({ usage: [usage("o1", "analysis", { detail: "rangement Nico", createdAt: later(1) })], events: [old] }), seenBy(member, []));
      expect(affairs.map((a) => [a.what, a.kind, a.origin])).toEqual([["Rangement : Nico", "fragment", undefined], ["Ordre : ranger un dossier", "system", undefined]]);
    });
  });
});
