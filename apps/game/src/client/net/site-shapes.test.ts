import { describe, expect, it } from "vitest";
import { devSite } from "../dev/site.ts";
import { devWorld } from "../dev/worlds.ts";
import { affairShape, dossierShape, gravesShape, journalShape, machineShape, meShape, mindShape, moveKey, placeShape, relationsShape, skillsShape, systemShape, versionsShape, waitingShape } from "./site-shapes.ts";

const NOW = Date.parse("2026-12-30T10:00:00.000Z");
const at = "2026-12-30T10:00:00.000Z";
const ask = (path: string, world = "maquette") => devSite(path, world, NOW);

describe("the made-up answers", () => {
  it.each(["maquette", "vide", "gros", "ordinaire"])("of %s are read like the site's", (world) => {
    for (const [path, shape] of [["/me", meShape], ["/skills", skillsShape], ["/versions", versionsShape], ["/systeme", systemShape], ["/waiting", waitingShape], ["/esprit", mindShape], ["/relations", relationsShape]] as const) expect(shape.safeParse(ask(path, world)).error, path).toBeUndefined();
    const owner = devWorld(world, NOW)?.dossiers[0]?.memberId;
    if (owner) expect(dossierShape.safeParse(ask(`/dossiers/${owner}`, world)).error).toBeUndefined();
  });

  it("have as many fragments in each drawer as the snapshot says", () => {
    const first = devWorld("ordinaire", NOW)?.dossiers[0];
    const cards = dossierShape.parse(ask(`/dossiers/${first?.memberId ?? ""}`, "ordinaire"));
    expect(Object.fromEntries([...cards.drawers].map(([key, list]) => [key, list.length]))).toEqual(first?.drawers);
  });

  it.each(["maquette", "gros", "ordinaire"])("of %s have the words of what stands in the keep", (name) => {
    const world = devWorld(name, NOW);
    // The page asks a little after the world was built.
    const mind = mindShape.parse(devSite("/esprit", name, NOW + 90_000));
    const bonds = relationsShape.parse(devSite("/relations", name, NOW + 90_000));
    expect(world?.mind.versions.length).toBeGreaterThan(0);
    for (const v of world?.mind.versions ?? []) expect(mind.versions.get(v.version)?.mood).toBeTruthy();
    expect(mind.history[0]?.state.runningJokes).toHaveLength(world?.mind.lists.jokes.length ?? -1);
    expect(world?.relations.moves.length).toBeGreaterThan(0);
    for (const m of world?.relations.moves ?? []) expect(bonds.moves.get(moveKey({ memberId: m.memberId, createdAt: m.at, affinityDelta: m.affinity, trustDelta: m.trust }))?.reason).toBeTruthy();
  });

  it("leave the other routes and the other servers to the site", () => {
    expect(ask("/journal")).toBeUndefined();
    expect(ask("/dossiers")).toBeUndefined();
    expect(ask("/skills", "site")).toBeUndefined();
    expect(ask("/dossiers/123")).toBeNull();
  });
});

describe("skills", () => {
  it("are kept by ID, without their names: some come from private channels", () => {
    const skills = skillsShape.parse([{ id: "a", name: "secret", channelName: "staff", rule: "x", kind: "permanent", authorId: null, author: null, uses: 3, createdAt: at }]);
    expect(Object.fromEntries(skills)).toEqual({ a: { kind: "permanent", authorId: null, author: "quelqu'un", uses: 3, at: NOW } });
  });
});

describe("versions", () => {
  const one = { kind: "core", label: "1", sha: "abc", comment: null, items: [{ text: "x" }], commits: [], createdAt: "2026-12-01T10:00:00.000Z" };

  it("come newest first, without the sides that have no lectern", () => {
    expect(versionsShape.parse([one, { ...one, label: "2", createdAt: at }, { ...one, kind: "game" }]).map((r) => r.label)).toEqual(["2", "1"]);
  });
});

describe("the system page", () => {
  it("gives the limits by area, and a credit that may be unknown", () => {
    const system = systemShape.parse({ openrouter: { balanceUsd: null, takenAt: null }, pass: null, limits: { items: [{ area: "a", origin: "eye", name: "n", value: "1" }], areas: [["a", "Un"], ["b", "Deux"]], origins: [["eye", "à l'œil"]] } });
    expect(system.credit.balanceUsd).toBeNull();
    expect(system.areas).toEqual([{ key: "a", label: "Un", list: [["n", "1", "eye"]] }, { key: "b", label: "Deux", list: [] }]);
    expect(system.origins.get("eye")).toBe("à l'œil");
  });
});

describe("its mind", () => {
  it("may come from a time without resolutions", () => {
    const { versions } = mindShape.parse({ history: [{ version: 1, createdAt: at, state: { mood: "calme", notes: "", opinions: [], runningJokes: [] } }], pending: [], reviewed: [] });
    expect(versions.get(1)?.resolutions).toEqual([]);
  });
});

describe("a dossier", () => {
  const fact = { ref: "K7QX3M", category: "gouts", nature: "fact", confidence: 0.8, content: "t", reportedByName: null, sourceMessageId: "1", source: "https://discord.com/channels/1/2/3", number: 2, createdAt: at };

  const head = { tagline: "Parle peu.", messages: 12, firstSeenAt: at, stats: { peers: ["Lou", "Jade", "Inès", "Théo"].map((name, i) => ({ name, n: 9 - i })) } };

  it("is headed by what the site says of its person", () => {
    expect(dossierShape.parse({ ...head, facts: [] }).top).toEqual({ tagline: "Parle peu.", messages: 12, since: NOW, peers: [["Lou", 9], ["Jade", 8], ["Inès", 7]] });
    expect(dossierShape.parse({ ...head, tagline: null, stats: null, facts: [] }).top.peers).toEqual([]);
  });

  it("has its fragments by drawer, in the order they came", () => {
    const cards = dossierShape.parse({ ...head, facts: [fact, { ...fact, ref: "AAAAAA", number: 1 }, { ...fact, category: "liens", ref: "BBBBBB" }] });
    expect(cards.drawers.get("gouts")?.map((f) => f.ref)).toEqual(["AAAAAA", "K7QX3M"]);
    expect(cards.drawers.get("liens")?.[0]).toMatchObject({ conf: 4, at: NOW, messageId: "1", nat: ["FAIT", ""], link: "https://discord.com/channels/1/2/3" });
  });

  it("stamps who said it, and only links to Discord", () => {
    const [card] = dossierShape.parse({ ...head, facts: [{ ...fact, nature: "reported", reportedByName: "Lou", source: "javascript:alert(1)" }] }).drawers.get("gouts") ?? [];
    expect(card).toMatchObject({ nat: ["SELON LOU", ""], link: null });
  });
});

describe("the graveyard's register", () => {
  it.each(["maquette", "gros", "ordinaire"])("has on each day of %s as many fragments as the snapshot counts", (name) => {
    const all = devWorld(name, NOW)?.graves.days ?? [];
    const days = all.filter((_, i) => i % Math.ceil(all.length / 4) === 0 || i === all.length - 1);
    expect(days.length).toBeGreaterThan(0);
    for (const { day, count } of days) expect(gravesShape.parse(ask(`/jeu/cimetiere/${day}`, name)), day).toHaveLength(count);
  });
});

it("reads the host's gauges, some of which may be missing", () => {
  const services = [{ name: "bot", ok: true }];
  expect(machineShape.parse({ cpu: null, memory: { used: 1, total: 2 }, disk: null, temperature: null, uptime: 60, load: 0.2, history: [], services })).toEqual({ cpu: null, memory: { used: 1, total: 2 }, disk: null, temperature: null, uptime: 60, services });
});

describe("where a message was written", () => {
  it("is said only when the site shows the message", () => {
    const message = { found: true, hidden: false, isDm: false, channelName: "tech" };
    expect(placeShape.parse(message).place).toBe("tech");
    for (const kept of [{ ...message, hidden: true }, { ...message, isDm: true }, { ...message, found: false }, { found: true, channelName: "tech" }]) expect(placeShape.parse(kept).place).toBeNull();
  });
});

describe("the waiting room", () => {
  it("never keeps what can name a private channel", () => {
    const view = { ...(ask("/waiting") as object), conversations: [{ where: "#staff", hidden: true }], voice: { channel: "staff" }, catchup: { channel: "staff" } };
    const read = waitingShape.parse(view);
    expect(Object.keys(read).sort()).toEqual(["cooling", "redo", "reflection", "requests", "rules", "tidy", "vectors"]);
    expect(JSON.stringify(read)).not.toContain("staff");
  });

  it("may not know when the next reflection is", () => {
    expect(waitingShape.parse({ ...(ask("/waiting") as object), reflection: { at: null, kind: null, hour: 0, eveningAt: null } }).reflection.at).toBeNull();
  });
});

describe("the journal", () => {
  const row = { key: "run:1", at, kind: "reflection", unit: 9, what: "w", source: "s", costUsd: 0, passUsd: 0.1, via: "pass", private: null, messageId: null, discord: null, steps: [{ kind: "reflection", what: "w" }] };
  const whole = (sections: unknown[], hero: unknown = null) => affairShape.parse({ ...row, hero, facts: null, calls: [], steps: [{ kind: "reflection", at, what: "w", costUsd: 0, model: null, durationMs: null, sections }] });

  it("gives the day's rows", () => {
    expect(journalShape.parse({ day: "2026-12-30", today: "2026-12-30", first: "2026-11-01", rows: [row] }).rows[0]).toMatchObject({ key: "run:1", at: NOW, via: "pass" });
  });

  it("turns every block of an affair into a paragraph or a list", () => {
    const sections = whole([
      { t: "long", h: "Carnet", text: "a" },
      { t: "lock", text: "b" },
      { t: "changes", items: [["ajout", "rien", "x", ""], ["blague", "x", "y", "parce que"]] },
      { t: "feedback", items: [["Lou", "bof", "ADOPTÉ", ""]] },
      { t: "list", items: ["z"], bad: true },
    ]).steps[0]?.sections;
    expect(sections).toEqual([{ t: "p", h: "Carnet", text: "a" }, { t: "p", text: "b" }, { t: "list", items: ["ajout : x", "blague : x → y (parce que)"] }, { t: "list", items: ["Lou : bof · ADOPTÉ"] }, { t: "list", items: ["z"] }]);
  });

  it("leaves what the models received and gave back, and blocks it doesn't know, to the site", () => {
    expect(whole([{ t: "raw", h: "Ce que le modèle a reçu", text: "long" }, { t: "new" }]).steps[0]?.sections).toEqual([]);
  });

  it("reads the three heads of an affair", () => {
    expect(whole([], { t: "convo", who: "Lou", whoId: "1", avatar: null, where: "#x", at: null, ask: "?", sent: "!" }).hero).toEqual({ talk: { who: "Lou", whoId: "1", at: null, ask: "?", sent: "!" } });
    expect(whole([], { t: "diff", key: "Seuil", before: "1", after: "2" }).hero).toEqual({ block: { t: "p", h: "Seuil", text: "1 → 2" } });
    expect(whole([], { t: "text", h: "En bref", icon: "bulb", text: "t" }).hero).toEqual({ block: { t: "p", h: "En bref", text: "t" } });
  });
});
