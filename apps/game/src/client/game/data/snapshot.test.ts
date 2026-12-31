import { worldSnapshot, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { describe, expect, it } from "vitest";
import { devWorld } from "../../dev/worlds.ts";
import * as data from "./server-data.js";
import { dayHours, dealItems, fromSnapshot, placesOf, uniqueNames } from "./snapshot.js";

interface Day { h: number; usual: number | null; today: number[] }
interface Channel { hours: Day; id: string; name: string; cat: string | null; n: number; hp: number; hb: number; lively: number; here: string[]; ago: Record<string, number>; hereId: Record<string, string> }
interface Dossier { id: string | null; name: string; items: number[] }
interface Bond { id: string; name: string; isBot: boolean; affinity: number; trust: number; week: number; weekTrust: number }
interface World {
  MIND: { hours: { midday: number; evening: number }; history: { version: number; label: number; source: string; createdAt: string; icon: string | null; page: boolean; changes: { resolutions: number; added: number; removed: number } | null }[]; lists: { resolutions: number; opinions: number; jokes: number[] }; pending: number; reviewed: (string | null)[] };
  BONDS: { people: Bond[]; moves: { memberId: string; name: string; affinityDelta: number; trustDelta: number; createdAt: string }[] };
  CHAINS: Record<string, { id: string; calls: number; fallbacks: number }[]>;
  COSTS: { name: string; costUsd: number; replies: number }[];
  TOKEN_PASS: WorldSnapshot["tokenPass"];
  CH: Channel[];
  DOSSIERS: Dossier[];
  PEOPLE: { id: string; name: string; bot: boolean; inGuild: boolean; last: { c: Channel; ago: number } | null }[];
  BOTS: Set<string>;
  PRIVATE: number;
  VOICE: [string, string[], number][];
  DRAWERS: [string, string][];
  DEC: Record<string, number>;
  TASKS: { id: string; label: string; spent: number; cap: number | null; at: string }[];
  PASS_CALLS: { n: number };
  SKILLS: { n: number };
  SKILL_NAMES: string[];
  VERSIONS: [string, string][];
  SERVER: { members: number; first: string; firstAt: number | null; busiest: [string, number, number]; last: [string, string]; oldest: [string, string]; spentAll: number };
  removed: number;
  status: string;
  mood: [string, string, string];
}
const NOW = Date.parse("2026-12-30T10:00:00.000Z");
const made = (name: string): WorldSnapshot => {
  const world = devWorld(name, NOW);
  if (!world) throw new Error(`no world named ${name}`);
  return world;
};
const read = (snapshot: WorldSnapshot) => fromSnapshot(snapshot) as unknown as World;
const allDifferent = (names: string[]) => {
  expect(new Set(names).size).toBe(names.length);
};

describe("the made-up servers", () => {
  it.each(["maquette", "vide", "petit", "gros", "ordinaire"])("%s is what the site could send", (name) => {
    expect(worldSnapshot.safeParse(made(name)).error).toBeUndefined();
  });

  it("know no other name: the site answers those", () => {
    expect(devWorld("site")).toBeNull();
  });
});

describe("the design's server, read from its snapshot", () => {
  const world = read(made("maquette"));

  it("has its channels", () => {
    expect(world.CH).toHaveLength(17);
    expect(world.CH[0]).toEqual({
      id: "130000003212018563",
      name: "🧠┃agent-1",
      discordName: "🧠┃agent-1",
      place: 0,
      unheard: false,
      cat: "AGENTS",
      n: 8082,
      hours: { h: 11, usual: 20, today: expect.any(Array) as number[] },
      hp: 9,
      hb: 31,
      lively: 1,
      here: ["Nico", "Glyphrain", "Lou"],
      ago: { Nico: 1, Glyphrain: 2, Lou: 9 },
      hereId: { Nico: expect.stringMatching(/^13\d{16}$/) as string, Glyphrain: expect.any(String) as string, Lou: expect.any(String) as string },
    });
    expect(world.CH.map((c) => c.lively)).toEqual([1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
    expect(world.CH[7]).toMatchObject({ name: "🎵┃wrapped-2026", cat: null, n: 252, hp: 2, hb: 0 });
    expect(world.PRIVATE).toBe(3);
    expect(world.VOICE).toEqual([["Vocal 1", ["Lou", "Jade", "Kurt"], 3, "130000003231091953"], ["Vocal 2", [], 0, "130000003180759096"]]);
  });

  it("has its dossiers, each fragment in the drawer the design drew", () => {
    expect(world.DOSSIERS).toHaveLength(31);
    expect(world.DOSSIERS.slice(0, 4).map((d) => [d.name, d.items.length])).toEqual([["Le Royaume", 312], ["Nico", 71], ["Lou", 58], ["Malik", 44]]);
    // As the design wrote it: hash(name + i) % 7.
    expect(world.DOSSIERS[1]?.items.slice(0, 12)).toEqual([6, 4, 3, 1, 5, 3, 2, 0, 1, 6, 0, 2]);
    expect(world.DRAWERS[0]).toEqual(["Blagues internes", "#8a2a33"]);
  });

  it("has its figures", () => {
    expect(world.DEC).toMatchObject({ ignored: 912, silent: 64, replied: 158, reacted: 27, offline: 0 });
    expect(world.TASKS[1]).toEqual({ id: "reply", label: "réponses", spent: 0.31, cap: 1, at: "keep" });
    expect(world.TASKS.map((t) => t.id)).toEqual(["triage", "reply", "analysis", "vision", "reflection", "embedding"]);
    expect(world.PASS_CALLS.n).toBe(212);
    expect(world.VERSIONS).toEqual([["cœur", "3.4 « Ambre »"], ["site", "2.9"], ["écran", "1.6"]]);
    expect(world.SERVER).toMatchObject({ first: "14 août 2026", busiest: ["7 décembre", 1904, 17], members: 30, last: ["Élise", "17 décembre"], oldest: ["K7QX3M", "22 août"], spentAll: 41.87 });
    expect([...world.BOTS]).toEqual(["Glyphrain", "Cum Slayer"]);
    expect(world.mood).toEqual(["curieux", "#1d4f7a", "curious"]);
    expect([world.SKILLS.n, world.SKILL_NAMES.length]).toEqual([23, 23]);
  });
});

describe("names", () => {
  it("keep the oldest as it is and number the others", () => {
    const names = uniqueNames([{ id: "30000000000000000", name: "Tom" }, { id: "200000000000000000", name: "Tom" }, { id: "10000000000000000", name: "Tom" }, { id: "40000000000000000", name: "Tom (2)" }]);
    expect(Object.fromEntries(names)).toEqual({ "10000000000000000": "Tom", "30000000000000000": "Tom (3)", "200000000000000000": "Tom (4)", "40000000000000000": "Tom (2)" });
  });

  it("never take one the game uses itself", () => {
    const names = [...uniqueNames(["Le Royaume", "toi", "constructor", "__proto__"].map((name, i) => ({ id: `1000000000000000${i}`, name }))).values()];
    expect(names).toEqual(["Le Royaume (2)", "toi (2)", "constructor (2)", "__proto__ (2)"]);
  });

  it.each(["gros", "ordinaire"])("are all different on %s", (name) => {
    const world = read(made(name));
    allDifferent(world.CH.map((c) => c.name));
    allDifferent(world.PEOPLE.map((p) => p.name));
    allDifferent(world.DOSSIERS.map((d) => d.name));
  });
});

describe("a channel livelier than usual", () => {
  const lively = (people: number, bots: number, usual: number) => {
    const world = made("maquette");
    const first = world.channels[0];
    if (!first) throw new Error("no channel");
    return read({ ...world, channels: [{ ...first, lastHour: { people, bots }, usual }] }).CH[0]?.lively;
  };

  it("had more messages in the last hour, bots included, than on average at this hour", () => {
    expect(lively(2, 1, 2.9)).toBe(1);
    expect(lively(2, 1, 3)).toBe(0);
    expect(lively(0, 0, 0)).toBe(0);
  });
});

describe("a channel's day", () => {
  const hours = Array.from({ length: 24 }, (_, i) => i + 1);

  it("ends at the hour it was read, yesterday's hours left out", () => {
    expect(dayHours(hours, 2.5, Date.parse("2026-12-30T02:30:00.000Z"))).toEqual({ h: 3, usual: 2.5, today: [21, 22, 23, 24, ...Array<number>(20).fill(0)] });
  });

  it("holds the whole day at 23 h, and only the last hour at midnight", () => {
    expect((dayHours(hours, 0, Date.parse("2026-12-30T22:10:00.000Z"))).today).toEqual(hours);
    expect((dayHours(hours, 0, Date.parse("2026-12-30T23:10:00.000Z"))).today.filter(Boolean)).toEqual([24]);
  });
});

describe("the versions", () => {
  it("come newest first, with the size of their notes", () => {
    const world = made("maquette");
    const { RELEASES } = fromSnapshot(world) as unknown as { RELEASES: { kind: string; label: string; createdAt: string; changes: number }[] };
    expect(RELEASES).toHaveLength(17);
    expect(RELEASES.map((r) => r.createdAt)).toEqual(RELEASES.map((r) => r.createdAt).sort().reverse());
    expect(RELEASES[0]).toMatchObject({ kind: "site", label: "2.9", changes: 3 });
  });
});

describe("its mind and its bonds", () => {
  it("are the design's", () => {
    const { MIND, BONDS, CHAINS, COSTS } = read(made("maquette"));
    expect([MIND.history.length, MIND.lists.resolutions, MIND.lists.opinions, MIND.lists.jokes.length, MIND.pending, MIND.reviewed.length]).toEqual([30, 6, 8, 7, 3, 9]);
    // At 11:00 in Paris the last reflection was the evening's.
    expect(MIND.history[0]).toEqual({ version: 230, label: 76.5, source: "reflection", createdAt: expect.stringMatching(/^2026-12-29T21:0/) as string, icon: "curious", page: true, changes: expect.any(Object) as object });
    expect(MIND.history.at(-1)?.changes).toBeNull();
    expect([BONDS.people.length, BONDS.moves.length]).toEqual([31, 14]);
    expect(BONDS.people.filter((p) => p.isBot).map((p) => p.name)).toEqual(["Glyphrain"]);
    const nico = BONDS.people.find((p) => p.name === "Nico");
    const moved = BONDS.moves.filter((m) => m.name === "Nico").reduce((sum, m) => sum + m.affinityDelta, 0);
    expect(nico?.week).toBeCloseTo(moved);
    expect(CHAINS.reply?.map((l) => l.calls)).toEqual([2140, 19, 3, 1]);
    expect(COSTS[0]).toEqual({ name: "Nico", costUsd: 3.1, replies: 140 });
  });

  it("may be missing: every task has a chain, even without a link", () => {
    const { MIND, BONDS, CHAINS, COSTS, TOKEN_PASS } = read(made("vide"));
    expect(MIND).toMatchObject({ history: [], lists: { resolutions: 0, opinions: 0, jokes: [] }, pending: 0, reviewed: [] });
    expect([BONDS.people, BONDS.moves, COSTS, TOKEN_PASS]).toEqual([[], [], [], null]);
    expect(CHAINS).toEqual({ triage: [], reply: [], analysis: [], vision: [], reflection: [], embedding: [] });
  });

  it("go by the names the game shows, and leave out who isn't on the list", () => {
    const world = made("ordinaire");
    const twin = world.people.filter((p) => p.name === "Membre 2").map((p) => p.id);
    const bond = { affinity: 1, trust: 25, week: 0, weekTrust: 0 };
    const { BONDS, COSTS } = read({ ...world, relations: { people: [...twin, "999999999999999999"].map((memberId) => ({ memberId, ...bond })), moves: [] }, costs: [...world.costs, { memberId: "999999999999999999", costUsd: 1, replies: 1 }] });
    expect(BONDS.people.map((p) => p.name).sort()).toEqual(["Membre 2", "Membre 2 (2)"]);
    expect(COSTS.map((p) => p.name)).toEqual(["Membre 42", "Membre 1"]);
  });
});

describe("unusual servers", () => {
  it("may be empty: the server's dossier is there all the same", () => {
    const world = read(made("vide"));
    expect(world.DOSSIERS).toEqual([{ id: null, name: "Le Royaume", changedAt: 0, summaryAt: null, items: [] }]);
    expect([world.CH, world.VOICE, world.DRAWERS, world.PEOPLE]).toEqual([[], [], [], []]);
    expect(world.TASKS.every((t) => t.spent === 0 && t.cap === null)).toBe(true);
    expect(world.VERSIONS.map(([, label]) => label)).toEqual(["—", "—", "—"]);
    expect(world.SERVER).toMatchObject({ first: "—", firstAt: null, busiest: ["—", 0, 0], last: ["—", "—"], oldest: ["—", "—"] });
    expect(world.SKILL_NAMES).toHaveLength(1);
  });

  it("put the server's dossier first, whenever it was opened", () => {
    const { DOSSIERS } = read(made("ordinaire"));
    expect([DOSSIERS[0]?.name, DOSSIERS[0]?.items.length]).toEqual(["Le Royaume", 260]);
    expect(DOSSIERS[1]?.name).toBe("Membre 1");
  });

  it("don't name the skills of private channels, but count them", () => {
    const world = read(made("gros"));
    expect([world.SKILLS.n, world.SKILL_NAMES.length, world.SKILL_NAMES.at(-1)]).toEqual([120, 120, "skill d'un salon privé"]);
  });

  it("only tell the last message of those who wrote in the last 24 h", () => {
    const { PEOPLE } = read(made("gros"));
    const lately = PEOPLE.flatMap((p) => (p.last ? [p.last.ago] : []));
    expect(lately.length).toBeGreaterThan(0);
    expect(lately.length).toBeLessThan(PEOPLE.length);
    expect(Math.max(...lately)).toBeLessThan(24 * 60);
  });
});

describe("the lists made from a count", () => {
  it("deal every fragment to a drawer that has room", () => {
    const items = dealItems("Nico", [0, 5, 0, 1, 90]);
    expect([0, 1, 2, 3, 4].map((d) => items.filter((x) => x === d).length)).toEqual([0, 5, 0, 1, 90]);
    expect(dealItems("Nico", [])).toEqual([]);
  });
});

it("fills the data the game reads", () => {
  data.init(made("maquette"));
  expect(data.SEEN).toEqual({ images: 9, web: 11, voice: 3, files: 4 });
  expect(data.TOOLS).toEqual([["makeFile", 4], ["searchWeb", 11], ["createPoll", 2], ["renameChannel", 1], ["addReaction", 27], ["setReminder", 6]]);
  expect(data.HEALTH).toEqual([["Discord", "connecté"], ["Base", "12 ms"], ["Modèles", "8 sur 8 répondent"]]);
  expect(data.STATUS[0]).toMatch(/^Je relis la soirée/);
});

describe("places in the town", () => {
  it("are kept by the others when a channel leaves, and never shared", () => {
    expect(placesOf([0, 1, 3, 4], 10)).toEqual([0, 1, 3, 4]);
    expect(placesOf([0, 1, 3, 4, 7], 6)).toEqual([0, 1, 3, 4, 2]);
    expect(placesOf([0, 2, 9, 10, 11], 4)).toEqual([0, 2, 1, 3]);
    expect(placesOf([], 4)).toEqual([]);
  });

  it("follow the snapshot's ranks", () => {
    const world = fromSnapshot(made("ordinaire")) as unknown as { CH: { place: number }[] };
    expect(world.CH.slice(3, 6).map((c) => c.place)).toEqual([3, 6, 7]);
  });
});

it("draws someone from their ID, so a new name doesn't change their face", () => {
  const before = made("maquette");
  data.init(before);
  const one = before.people[0];
  if (!one) throw new Error("nobody");
  const drawn: number = data.seedOf(one.name) as number;
  data.init({ ...before, people: before.people.map((p) => (p.id === one.id ? { ...p, name: "Un autre nom" } : p)) });
  expect(data.seedOf("Un autre nom")).toBe(drawn);
});

describe("read again while you play", () => {
  const kept = () => ({ names: data.NAMES as Map<string, string>, rooms: new Map() });

  it("keeps each tool at its place on the table, and lays a new one where there is room", () => {
    const before = made("ordinaire");
    data.init(before);
    const laid = data.TOOLS as [string, number][];
    data.readAgain({ ...before, today: { ...before.today, tools: [{ tool: "createPoll", count: 1 }, { tool: "searchWeb", count: 3 }, { tool: "makeFile", count: 1 }] } }, kept());
    expect(laid).toEqual([["makeFile", 1], ["searchWeb", 3], ["createPoll", 1]]);
    // One the site no longer counts doesn't keep what was added while you played.
    data.readAgain({ ...before, today: { ...before.today, tools: [{ tool: "searchWeb", count: 4 }] } }, kept());
    expect(laid).toEqual([["makeFile", 0], ["searchWeb", 4], ["createPoll", 0]]);
  });

  it("says when the bot is away and which models rest", () => {
    const before = made("maquette");
    data.init(before);
    data.readAgain({ ...before, bot: { ...before.bot, alive: false }, models: { chains: [{ task: "reply", links: [{ id: "a", calls: 1, fallbacks: 0 }, { id: "b", calls: 1, fallbacks: 1 }] }], pauses: [{ id: "a", reason: "pass_month", until: before.at }] } }, kept());
    expect(data.HEALTH).toEqual([["Discord", "déconnecté, le bot ne répond pas"], ["Base", "12 ms"], ["Modèles", "1 sur 2 répond"]]);
  });

  it("moves people between the voice channels", () => {
    const before = made("maquette");
    data.init(before);
    const [first, second] = data.VOICE as [string, string[], number, string][];
    expect(first?.[1]).toEqual(["Lou", "Jade", "Kurt"]);
    data.readAgain({ ...before, voice: { ...before.voice, channels: before.voice.channels.map((c, i) => ({ ...c, members: i ? [before.people[0]?.id ?? ""] : [] })) } }, kept());
    expect([first?.[1], second?.[1]]).toEqual([[], [before.people[0]?.name]]);
  });
});
