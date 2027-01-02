import { mindOf } from "@archive-9/game-protocol/mind";
import { SNAPSHOT_VERSION, type WorldSnapshot } from "@archive-9/game-protocol/snapshot";
import { parisDay, parisHour } from "../game/data/snapshot.js";
import { hash, pick, rng } from "../game/engine/boot.js";
import { madeUpBonds, madeUpMind, REFLECTION_HOURS, type MindSize } from "./mind.ts";
import { allGraves, gravesField } from "./graves.ts";
import { DESIGN_RELEASES } from "./releases.ts";

// Made-up servers, as the site would describe them. The first is the design's, number for number: the world built from it is the reference.

type Channel = WorldSnapshot["channels"][number];
type Person = WorldSnapshot["people"][number];
type Drawer = WorldSnapshot["drawers"][number];
type Seen = [name: string, minutes: number];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** The same made-up Discord ID for the same name, everywhere in the game. */
export const idOf = (name: string) => "13" + String(hash(name)).padStart(16, "0");
const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
const noDecision = { ignored: 0, silent: 0, replied: 0, reacted: 0, offline: 0, unit: 0 };

function empty(now: number): WorldSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    at: new Date(now).toISOString(),
    server: { id: null, name: null, firstMessageAt: null, today: { messages: 0, people: 0 }, record: null, members: { people: 0, bots: 0 }, lastArrival: null },
    people: [],
    channels: [],
    privateChannels: 0,
    huts: [],
    voice: { channels: [], bot: null },
    drawers: [],
    dossiers: [],
    fragments: { oldest: null, removed: 0 },
    graves: gravesField([], now),
    skills: { count: 0, permanent: 0, list: [] },
    notebook: { wishes: 0, gaps: 0 },
    today: { decisions: noDecision, images: 0, voiceWelcomes: 0, webSearches: 0, tools: [], files: { count: 0, names: [] }, tidy: { move: 0, merge: 0, delete: 0 }, fallbacks: [] },
    spending: { tasks: [], totalUsd: 0 },
    milestones: [],
    repliesMilestone: 100,
    releases: [],
    mind: mindOf({ history: [], pending: [], reviewed: [] }, REFLECTION_HOURS),
    relations: { people: [], moves: [] },
    models: { chains: [], pauses: [] },
    tokenPass: null,
    costs: [],
    bot: { bornAt: null, alive: false, paused: false, status: null, statusAt: null, mood: null, moodIcon: null, moodAt: null, startedAt: null },
    guestBook: [],
    databaseMs: 12,
  };
}

/** How a day goes, hour by hour: busy in the evening. */
const DAY_SHAPE = [3, 1.5, 0.6, 0.3, 0.2, 0.2, 0.4, 1, 2, 3, 3.5, 4, 6, 5, 4, 4, 4.5, 5.5, 6.5, 7, 8, 9, 8, 5.5];
const DAY_TOTAL = DAY_SHAPE.reduce((sum, x) => sum + x, 0);
/** What 90 days of `perDay` messages make of each hour of the day, people then bots, as the design drew them. */
function hoursOf(now: number, name: string, n: number, agents: boolean, people: number, bots: number, lively: boolean) {
  const r = rng(hash(name) + 7);
  const cur = parisHour(now);
  const series = (lastHour: number, perDay: number, more: boolean) => {
    const day = Math.max(perDay, lastHour);
    let usual = DAY_SHAPE.map((x) => ((day * x) / DAY_TOTAL) * (0.8 + 0.4 * r()));
    if (lastHour > 0) {
      const k = (more ? lastHour / 2 : lastHour * 1.25) / (usual[cur] ?? 1);
      usual = usual.map((u) => u * k);
    }
    const today = usual.map((u) => {
      const m = u * (0.3 + 1.4 * r());
      return Math.floor(m) + (r() < m % 1 ? 1 : 0);
    });
    return { usual: usual[cur] ?? 0, today };
  };
  const p = series(people, (n / 90) * (agents ? 0.4 : 1), lively);
  const b = series(bots, agents ? (n / 90) * 0.6 : 0, false);
  return { usual: p.usual + b.usual, hours: Array.from({ length: 24 }, (_, i) => (i === 23 ? people + bots : (p.today[(cur + 1 + i) % 24] ?? 0) + (b.today[(cur + 1 + i) % 24] ?? 0))) };
}

function channel(now: number, name: string, category: string | null, n: number, people: number, bots: number, lively: boolean, here: Seen[], id = idOf(name)): Channel {
  const byBots = category === "AGENTS" ? Math.floor(n * 0.6) : 0;
  const lastHour = people + bots;
  const day = hoursOf(now, name, n, category === "AGENTS", people, bots, lively);
  return {
    id,
    place: 0,
    listened: true,
    name,
    category,
    messages: { people: n - byBots, bots: byBots },
    lastHour: { people, bots },
    usual: lastHour === 0 ? day.usual : lively ? lastHour / 2 : lastHour * 1.25,
    lastAt: n > 0 ? new Date(now - (here[0]?.[1] ?? 600) * MINUTE).toISOString() : null,
    hours: day.hours,
    here: here.map(([who, ago]) => ({ memberId: idOf(who), at: new Date(now - ago * MINUTE).toISOString() })),
  };
}

/** How much they wrote today: more for who is « here » and has a big dossier. */
function wroteToday(now: number, name: string, channels: readonly Channel[], fragments: number): number {
  const last = lastOf(now, name, channels);
  if (!last || Date.parse(last.at) < now - (parisHour(now) * 60 + new Date(now).getMinutes()) * MINUTE) return 0;
  const id = idOf(name);
  const r = rng(hash(name) + 17);
  return channels.some((c) => c.here.some((h) => h.memberId === id)) ? 6 + Math.floor(r() * 46 * Math.sqrt((fragments + 4) / 40)) : 1 + Math.floor(r() * 9);
}

/** Their last message: where they are « here », else for about half of them a salon drawn from their name, within the day. */
function lastOf(now: number, name: string, channels: readonly Channel[]): Person["last"] {
  const id = idOf(name);
  const seen = channels.flatMap((c) => c.here.filter((h) => h.memberId === id).map((h) => ({ channelId: c.id, at: h.at }))).sort((a, b) => b.at.localeCompare(a.at))[0];
  if (seen) return seen;
  const r = rng(hash(name) + 17);
  const weighed = channels.flatMap((c) => Array<Channel>(Math.ceil(Math.sqrt(c.messages.people + c.messages.bots) / 10)).fill(c));
  if (weighed.length === 0) return null;
  const { id: channelId } = pick(weighed, r) as Channel;
  if (r() >= 0.55) return null;
  return { channelId, at: new Date(now - (46 + r() * (24 * 60 - 47)) * MINUTE).toISOString() };
}

/** Who has a picture, of those in game/dev/pictures: « a_ » for one that moves, and « absente » can't be read. */
const PICTURED: Record<string, string> = { Nico: "chat", Lou: "montagne", Malik: "absente", Jade: "a_robot", Glyphrain: "a_robot" };
const wrote = (today: number, fragments: number) => ({ messages: today && today + (fragments + 3) * 37, today });
const person = (now: number, name: string, channels: readonly Channel[], over: Partial<Person> = {}, fragments = 0): Person => ({ id: idOf(name), name, avatar: PICTURED[name] ?? null, isBot: false, inGuild: true, played: true, last: lastOf(now, name, channels), ...wrote(over.isBot ? 0 : wroteToday(now, name, channels, fragments), fragments), ...over });

/** When a dossier last changed, from its name: one in three within two days, the others over the months since it was opened. */
function changedAt(now: number, name: string) {
  const r = rng(hash(name) + 29);
  return new Date(now - (r() < 0.34 ? r() * 2 : 2 + r() ** 2 * 120) * DAY).toISOString();
}

/** A dossier of n fragments, spread over the drawers from its name; never in the drawer of someone else. */
function dossier(now: number, name: string, n: number, i: number, all: readonly Pick<Drawer, "key" | "memberId">[], weigh: (drawer: number) => number = () => 1): WorldSnapshot["dossiers"][number] {
  const counts: Record<string, number> = {};
  const drawers = all.filter((d) => d.memberId === null || d.memberId === idOf(name)).flatMap((d, k) => Array<string>(weigh(k)).fill(d.key));
  for (let k = 0; k < n; k++) {
    const key = drawers[hash(name + String(k)) % drawers.length];
    if (key) counts[key] = (counts[key] ?? 0) + 1;
  }
  return { memberId: idOf(name), openedAt: new Date(Date.UTC(2026, 7, 15) + i * DAY).toISOString(), changedAt: changedAt(now, name), summaryAt: new Date(now - (1 + (hash(name) % 9)) * DAY).toISOString(), drawers: counts };
}
/** As on the real server: tastes, projects and habits fill up, a few drawers hold a handful. */
const REAL_SPREAD = [2, 6, 3, 2, 5, 6, 3, 4, 2, 1, 2, 4, 1];

const spending = (tasks: [task: string, spentUsd: number, passCalls: number, capUsd: number | null][]) => tasks.map(([task, spentUsd, passCalls, capUsd]) => ({ task, spentUsd, passCalls, capUsd }));
const KINGDOM = "Le Royaume";

type Link = WorldSnapshot["models"]["chains"][number]["links"][number];
/** Each link with its calls of the last 30 days: past the first, every call is a fallback. */
const chain = (task: string, ...links: [id: string, calls: number][]) => ({ task, links: links.map(([id, calls], k): Link => ({ id, calls, fallbacks: k ? calls : 0 })) });
const PASS = "gateway:deepseek/deepseek-v4.1-flash-1214";
const DEEPSEEK = "openrouter:deepseek/deepseek-v4.1-flash";
const costs = (list: [name: string, costUsd: number, replies: number][]) => list.map(([name, costUsd, replies]) => ({ memberId: idOf(name), costUsd, replies }));

const TOOLS = Object.entries({ makeFile: 4, searchWeb: 11, createPoll: 2, renameChannel: 1, addReaction: 27, setReminder: 6 }).map(([tool, count]) => ({ tool, count }));

function design(now: number): WorldSnapshot {
  const rooms: [string, string | null, number, number, number, boolean, Seen[]][] = [
    ["🧠┃agent-1", "AGENTS", 8082, 9, 31, true, [["Nico", 1], ["Glyphrain", 2], ["Lou", 9]]],
    ["🎯┃agent-2", "AGENTS", 4000, 3, 12, false, [["Malik", 4], ["Glyphrain", 4]]],
    ["🚀┃agent-3", "AGENTS", 2296, 0, 4, false, [["Cum Slayer", 12]]],
    ["🧑‍💻┃tech", "TEXTUEL", 2277, 14, 0, true, [["Théo", 0], ["Yanis", 3], ["Bastien", 21]]],
    ["🖍️┃blabla", "TEXTUEL", 1181, 11, 1, true, [["Lou", 2], ["Jade", 2], ["Kurt", 6], ["Inès", 33]]],
    ["🍳┃cuisine", "TEXTUEL", 444, 0, 0, false, []],
    ["📝┃reviews", "AGENTS", 276, 0, 0, false, []],
    ["🎵┃wrapped-2026", null, 252, 2, 0, false, [["Camille", 8]]],
    ["🏋️┃sport", "TEXTUEL", 158, 1, 0, false, [["Sacha", 38]]],
    ["🗳️┃politique-2027", null, 66, 0, 0, false, []],
    ["📸┃media", "TEXTUEL", 60, 0, 0, false, []],
    ["💰┃finance", "TEXTUEL", 50, 0, 0, false, []],
    ["🕹️┃game", "TEXTUEL", 35, 3, 0, true, [["Sacha", 5], ["Malik", 11]]],
    ["🌞┃vacance", "TEXTUEL", 34, 0, 0, false, []],
    ["✉️┃tier-list", "TEXTUEL", 17, 0, 0, false, []],
    ["💚┃santé", "TEXTUEL", 16, 0, 0, false, []],
    ["🎤┃musique", "TEXTUEL", 11, 0, 0, false, []],
  ];
  const channels = rooms.map(([name, category, n, people, bots, lively, here]) => channel(now, name, category, n, people, bots, lively, here));
  const drawers = [["Blagues internes", "#8a2a33"], ["Anecdotes", "#1d4f7a"], ["Goûts", "#1f6a45"], ["Travail", "#7a5400"], ["Liens", "#5a3a1e"], ["Projets", "#3d2a4f"], ["Santé", "#26404f"]].map(([label = "", color = ""], i) => ({ key: `tiroir-${i}`, label, color, memberId: null }));
  const fragments: [string, number][] = [[KINGDOM, 312], ["Nico", 71], ["Lou", 58], ["Malik", 44], ["Inès", 37], ["Sacha", 31], ["Jade", 24], ["Théo", 22], ["Kurt", 19], ["Yanis", 15], ["Camille", 12], ["Léa", 11], ["Hugo", 9], ["Maëlle", 9], ["Enzo", 8], ["Clara", 7], ["Tom", 6], ["Noé", 6], ["Sarah", 5], ["Jules", 5], ["Manon", 4], ["Axel", 4], ["Zoé", 3], ["Rayan", 3], ["Emma", 3], ["Loris", 2], ["Anaïs", 2], ["Bastien", 2], ["Élise", 1], ["Mathis", 1], ["Romane", 1]];
  const bots = ["Glyphrain", "Cum Slayer"];
  const skills = ["météo", "tier-list", "rappel", "dé", "sondage-vocal", "résumé-soirée", "anniversaires", "traduction-glyphrain", "pile-ou-face", "citation-du-jour", "wrapped", "compte-à-rebours", "recette", "blague-du-grille-pain", "qui-est-en-vocal", "classement", "horoscope-bidon", "minuteur", "définition", "note-de-frais", "playlist", "quiz", "planning-raid"];
  return {
    ...empty(now),
    server: {
      id: idOf(KINGDOM),
      name: KINGDOM,
      firstMessageAt: "2026-08-14T17:02:00.000Z",
      today: { messages: 1161, people: 17 },
      record: { day: "2026-12-07", messages: 1904, people: 17 },
      members: { people: 30, bots: 2 },
      lastArrival: { memberId: idOf("Élise"), at: "2026-12-17T18:00:00.000Z" },
    },
    people: [...fragments.slice(1).map(([name, n]) => person(now, name, channels, {}, n)), ...bots.map((name) => person(now, name, channels, { isBot: true }))],
    channels,
    privateChannels: 3,
    voice: { channels: ["Vocal 1", "Vocal 2"].map((name, i) => ({ id: idOf(name), name, category: "VOCAUX", members: i ? [] : ["Lou", "Jade", "Kurt"].map(idOf) })), bot: { channelId: idOf("Vocal 1"), people: 3 } },
    drawers,
    dossiers: fragments.map(([name, n], i) => dossier(now, name, n, i, drawers)),
    fragments: { oldest: { ref: "K7QX3M", at: "2026-08-22T18:00:00.000Z" }, removed: 14 },
    skills: { count: skills.length, permanent: Math.ceil(skills.length / 5), list: skills.map((name, i) => ({ id: uuid(i), name })) },
    notebook: { wishes: 7, gaps: 12 },
    today: { decisions: { ...noDecision, ignored: 912, silent: 64, replied: 158, reacted: 27 }, images: 9, voiceWelcomes: 3, webSearches: 11, tools: TOOLS, files: { count: 4, names: ["regles-du-vocal.pdf", "resume-soiree-19-12.pdf", "tier-list-grille-pains.pdf", "planning-raid.pdf"] }, tidy: { move: 6, merge: 3, delete: 2 }, fallbacks: [] },
    spending: {
      tasks: spending([["triage", 0.043, 0, 0.2], ["reply", 0.31, 150, 1], ["analysis", 0.046, 50, 0.1], ["reflection", 0.021, 12, null], ["vision", 0.012, 0, 0.1], ["embedding", 0.002, 0, null], ["voice", 0.06, 0, 0.5], ["web", 0.04, 0, 0.25]]),
      totalUsd: 41.87,
    },
    releases: DESIGN_RELEASES.map((x) => ({ kind: x.kind, label: x.label, at: x.createdAt, changes: x.items.length })),
    models: {
      chains: [
        chain("triage", ["openrouter:openai/gpt-oss-120b@cerebras|google-vertex|deepinfra", 9300], ["groq:openai/gpt-oss-20b", 41]),
        chain("reply", [PASS, 2140], [DEEPSEEK, 19], ["openrouter:openai/gpt-oss-120b", 3], ["openrouter:openrouter/free", 1]),
        chain("analysis", [PASS, 1310], [DEEPSEEK, 0]),
        chain("vision", [PASS, 40], [DEEPSEEK, 2], ["openrouter:google/gemini-3.1-flash-lite", 0]),
        chain("reflection", [PASS, 62], [DEEPSEEK, 0]),
        chain("embedding", ["openrouter:baai/bge-m3", 1800]),
      ],
      pauses: [],
    },
    tokenPass: {
      takenAt: new Date(now - 0.2 * HOUR).toISOString(),
      grantedUsd: 5,
      usedUsd: 1.54,
      monthStartsAt: new Date(now - 96 * HOUR).toISOString(),
      monthEndsAt: new Date(now + 648 * HOUR).toISOString(),
      window: { startedAt: new Date(now - 2 * HOUR).toISOString(), endsAt: new Date(now + 3 * HOUR).toISOString(), usedUsd: 0.62, limitUsd: 1, calls: 212 },
    },
    costs: costs([["Nico", 3.1, 140], ["Lou", 2.65, 121], ["Malik", 2.2, 102], ["Sacha", 1.75, 83], ["Inès", 1.3, 64], ["Jade", 0.85, 45], ["Théo", 0.55, 26], ["Kurt", 0.31, 12]]),
    bot: {
      bornAt: ["2026-09-02T16:12:00.000Z", ...DESIGN_RELEASES.filter((r) => r.kind === "core").map((r) => r.createdAt)].sort()[0] ?? null,
      alive: true,
      paused: false,
      status: "Je relis la soirée de #blabla, il y a du lourd sur le sondage du vocal.",
      statusAt: new Date(now - HOUR).toISOString(),
      mood: "curieux",
      moodIcon: "curious",
      moodAt: new Date(now - HOUR).toISOString(),
      startedAt: new Date(now - DAY).toISOString(),
    },
  };
}

/** The drawers every server starts with, then `more` of its own; the last `personal` of them belong to one person each. */
function realDrawers(more: number, personal: readonly string[] = []): WorldSnapshot["drawers"] {
  const base = [["Identité", "#e9e9ee"], ["Goûts", "#ff9f5a"], ["Jeux", "#7cc4ff"], ["Humour", "#f5c04a"], ["Habitudes", "#5ad1c9"], ["Projets", "#6ee7a8"], ["Liens", "#ff4757"], ["Anecdotes", "#ff7ab6"], ["Blagues internes", "#c4a0ff"], ["Façon d'écrire", "#a0b4ff"], ["Parcours", "#d6b38a"], ["Avis", "#9be36b"], ["Divers", "#b9b9c3"]];
  return [
    ...base.map(([label = "", color = ""], i) => ({ key: `base-${i}`, label, color, memberId: null })),
    ...Array.from({ length: more }, (_, i) => ({ key: `plus-${i}`, label: `Tiroir ${i + 1}`, color: "#e6a1ff", memberId: null })),
    ...personal.map((name, i) => ({ key: `perso-${i}`, label: `À part ${i + 1}`, color: "#7ae0ff", memberId: idOf(name) })),
  ];
}

/** DMs under way with these, null for one that isn't yours to read. */
const talking = (now: number, who: readonly (string | null)[]): WorldSnapshot["huts"] =>
  who.map((name, i) => ({ room: `d${(name === null ? String(i + 1) : idOf(name)).slice(-16).padStart(16, "0")}`, memberId: name && idOf(name), name: null, lastAt: new Date(now - (i + 1) * 3 * MINUTE).toISOString() }));

/** `rooms` channels and `members` people, a few of them talking now. */
function crowd(now: number, rooms: number, members: number) {
  const names = Array.from({ length: members }, (_, i) => `Membre ${i + 1}`);
  const r = rng(41);
  const channels = Array.from({ length: rooms }, (_, i) => {
    const talking = i % 5 === 0;
    const here: Seen[] = talking ? Array.from({ length: 1 + (i % 4) }, (_, k) => [names[(i * 7 + k * 3) % members] ?? "", k * 9 + 1]) : [];
    return channel(now, `salon-${i + 1}`, i % 9 === 4 ? null : i % 7 === 0 ? "AGENTS" : "TEXTUEL", Math.floor(3 + r() ** 3 * 9000), talking ? 1 + (i % 12) : 0, 0, i % 10 === 0, here);
  });
  return { names, channels };
}

function big(now: number): WorldSnapshot {
  const { names, channels } = crowd(now, 80, 150);
  const drawers = realDrawers(4, names.slice(0, 3));
  return {
    ...design(now),
    server: { ...design(now).server, members: { people: 150, bots: 2 }, lastArrival: { memberId: idOf("Membre 150"), at: new Date(now - DAY).toISOString() } },
    people: [...names.map((name) => person(now, name, channels)), ...["Robot 1", "Robot 2"].map((name) => person(now, name, channels, { isBot: true }))],
    channels,
    privateChannels: 12,
    huts: talking(now, ["Membre 2", "Membre 9", null]),
    voice: { channels: Array.from({ length: 6 }, (_, i) => ({ id: idOf(`Vocal ${i + 1}`), name: `Vocal ${i + 1}`, category: "VOCAUX", members: names.slice(i * 5, i * 5 + ([2, 0, 1, 0, 8, 3][i] ?? 0)).map(idOf) })), bot: { channelId: idOf("Vocal 5"), people: 8 } },
    drawers,
    dossiers: [dossier(now, KINGDOM, 2400, 0, drawers), ...names.map((name, i) => dossier(now, name, 1 + (hash(name) % 120), i + 1, drawers))],
    fragments: { oldest: { ref: "K7QX3M", at: "2026-08-22T18:00:00.000Z" }, removed: 900 },
    skills: { count: 120, permanent: 20, list: Array.from({ length: 110 }, (_, i) => ({ id: uuid(i), name: `skill-${i + 1}` })) },
    notebook: { wishes: 60, gaps: 140 },
    today: { decisions: { ignored: 6200, silent: 300, replied: 900, reacted: 120, offline: 4, unit: 60 }, images: 80, voiceWelcomes: 30, webSearches: 40, tools: TOOLS.map((t) => ({ ...t, count: t.count * 9 })), files: { count: 31, names: Array.from({ length: 5 }, (_, i) => `fichier-${i + 27}.pdf`) }, tidy: { move: 14, merge: 9, delete: 6 }, fallbacks: [{ task: "reply", id: DEEPSEEK, count: 37, last: { at: new Date(now - 12 * MINUTE).toISOString(), why: "pass_month" } }, { task: "triage", id: "groq:openai/gpt-oss-20b", count: 4, last: { at: new Date(now - HOUR).toISOString(), why: "error" } }] },
    // As many as the Versions page loads: more than the wall holds, over more months than a shelf's level.
    releases: Array.from({ length: 500 }, (_, i) => ({ kind: (["core", "site", "screen"] as const)[i % 3] ?? "core", label: `v${500 - i}`, at: new Date(now - i * 1.5 * DAY).toISOString(), changes: i % 9 })),
    models: { chains: design(now).models.chains, pauses: [{ id: PASS, reason: "pass_month", until: new Date(now + 9 * DAY).toISOString() }] },
    costs: costs(names.slice(0, 8).map((name, i) => [name, 9 - i, 300 - i * 20])),
  };
}

/** The big one with fifty bots, all out: four pictures in turn, one that can't be read, one without. */
function robots(now: number): WorldSnapshot {
  const world = big(now);
  const pictures = ["a_robot", "chat", "montagne", "lettre", "absente", null];
  const bots = Array.from({ length: 50 }, (_, i) => person(now, `Robot ${i + 1}`, world.channels, { isBot: true, avatar: pictures[i % pictures.length] ?? null, last: { channelId: world.channels[i]?.id ?? "", at: new Date(now - (6 + i) * MINUTE).toISOString() } }));
  return { ...world, server: { ...world.server, members: { people: 150, bots: bots.length } }, people: [...world.people.filter((p) => !p.isBot), ...bots] };
}

/** Everyday oddities: names shared by two, someone who left, someone who costs without a dossier, a bot with one, a single model, no Token Pass, hardly anything known of the bot, nobody talking. */
function ordinary(now: number): WorldSnapshot {
  const { names, channels: rooms } = crowd(now, 24, 44);
  const quiet = rooms.map((c) => ({ ...c, here: [], lastHour: { people: 0, bots: 0 }, hours: [...c.hours.slice(0, 23), 0] }));
  const channels = [...quiet, channel(now, "salon-3", "TEXTUEL", 12, 0, 0, false, [], idOf("another salon-3"))];
  // Two with a drawer of their own, one with as many as the real server's record: 15.
  const drawers = realDrawers(0, [names[0], names[1], ...Array<string | undefined>(15).fill(names[3])].filter((n) => n !== undefined));
  // As many dossiers and fragments as the real server (38, 2854 in all, the biggest 444): a few big ones, then a long tail.
  const sizes = [444, 310, 265, 227, 194, 166, 142, 122, 104, 89, 77, 65, 56, 48, 41, 35, 30, 26, 22, 19, 16, 14, 12, 10, 9, 7, 6, 5, 5, 4, 3, 3, 3, 2, 2];
  const held = (name: string, n: number, i: number) => dossier(now, name, n, i, drawers, (k) => REAL_SPREAD[k] ?? 3);
  const twin = { ...person(now, "Membre 2, le second", channels), name: "Membre 2" };
  return {
    ...empty(now),
    bot: design(now).bot,
    server: { ...design(now).server, name: "Un serveur", members: { people: 44, bots: 1 }, lastArrival: null },
    people: [...names.map((name, i) => person(now, name, channels, { inGuild: i !== 5 })), twin, person(now, "Robot", channels, { isBot: true }), person(now, KINGDOM + " bis", channels, { name: KINGDOM })],
    channels,
    privateChannels: 5,
    huts: talking(now, ["Membre 2", null]),
    voice: { channels: ["Vocal", "Vocal du fond", "Musique"].map((name) => ({ id: idOf(name), name, category: null, members: [] })), bot: null },
    drawers,
    dossiers: [...sizes.flatMap((n, i) => (names[i] ? [held(names[i], n, i)] : [])), held("Robot", 6, 41), held(KINGDOM, 260, 42), held("Membre 2, le second", 5, 43)],
    fragments: { oldest: { ref: "K7QX3M", at: "2026-08-22T18:00:00.000Z" }, removed: 240 },
    skills: { count: 9, permanent: 0, list: Array.from({ length: 7 }, (_, i) => ({ id: uuid(i), name: `skill-${i + 1}` })) },
    notebook: { wishes: 1, gaps: 2 },
    today: { decisions: { ignored: 310, silent: 12, replied: 44, reacted: 6, offline: 0, unit: 3 }, images: 2, voiceWelcomes: 0, webSearches: 1, tools: TOOLS.slice(0, 2).map((t) => ({ ...t, count: 1 })), files: { count: 1, names: [] }, tidy: { move: 0, merge: 1, delete: 0 }, fallbacks: [] },
    spending: { tasks: spending([["triage", 0.02, 40, 0.2], ["reply", 0.2, 30, 1], ["analysis", 0.01, 20, 0.1]]), totalUsd: 12.4 },
    releases: [{ kind: "core", label: "Mirys", at: new Date(now - DAY).toISOString(), changes: 2 }],
    models: { chains: [chain("reply", [DEEPSEEK, 12])], pauses: [] },
    costs: costs([["Membre 42", 0.4, 21], ["Membre 1", 0.02, 3]]),
  };
}

/** The same server in its first days: five dossiers, its own among them. */
const young = (now: number): WorldSnapshot => ({ ...ordinary(now), dossiers: ordinary(now).dossiers.slice(-5) });

const WORLDS: Record<string, (now: number) => WorldSnapshot> = { maquette: design, vide: empty, petit: young, gros: big, robots, ordinaire: ordinary };

/** What its mind holds, how many people it has a bond with (the first of the list) and what moved this week. */
const MINDS: Record<string, MindSize & { known: number; moves: number }> = {
  maquette: { versions: 30, resolutions: 6, opinions: 8, jokes: 7, pending: 3, reviewed: 9, known: 31, moves: 14 },
  gros: { versions: 30, resolutions: 8, opinions: 10, jokes: 10, pending: 20, reviewed: 60, known: 152, moves: 40 },
  ordinaire: { versions: 1, resolutions: 0, opinions: 1, jokes: 1, pending: 1, reviewed: 0, known: 5, moves: 1 },
};

/** GET /api/esprit on that server. */
export function devMind(name: string, now: number) {
  return madeUpMind(MINDS[name] ?? { versions: 0, resolutions: 0, opinions: 0, jokes: 0, pending: 0, reviewed: 0 }, now);
}

/** GET /api/relations on that server. */
export function devBonds(name: string, { people, dossiers }: Pick<WorldSnapshot, "people" | "dossiers">, now: number) {
  const facts = new Map(dossiers.map((d) => [d.memberId, Object.values(d.drawers).reduce((sum, n) => sum + n, 0)]));
  const size = MINDS[name];
  return madeUpBonds(people.slice(0, size?.known ?? 0).map((p) => ({ id: p.id, name: p.name, isBot: p.isBot, facts: facts.get(p.id) ?? null })), size?.moves ?? 0, now);
}

/** Its removals and merges, one by one. The design's has fragments of its own. */
function graves(name: string, world: WorldSnapshot, now: number) {
  const owners = [world.server.id ?? "", ...world.dossiers.map((d) => d.memberId).filter((id) => id !== world.server.id)];
  const { merge, delete: gone } = world.today.tidy;
  const own = name === "maquette" ? { sample: idOf } : name === "gros" ? { waiting: 9 } : {};
  return allGraves(now, world.server.id ? owners : [], world.drawers.map((d) => d.key), { removed: world.fragments.removed, merged: name === "gros" ? 40 : world.fragments.removed && 7, today: { merge, delete: gone }, ...own });
}

/** GET /api/jeu/cimetiere/:day on that server. */
export function devGraves(name: string, day: string, now: number) {
  const world = WORLDS[name]?.(now);
  const rows = world ? graves(name, world, now) : [];
  return { day, graves: rows.filter((g) => g.op === "delete" && g.status !== "planned" && parisDay(Date.parse(g.at)) === day).sort((a, b) => b.at.localeCompare(a.at)) };
}

/** The steps its counts went past, spread over its life: more and more often. */
function milestones(world: WorldSnapshot, now: number): WorldSnapshot["milestones"] {
  if (!world.bot.bornAt) return [];
  const born = Date.parse(world.bot.bornAt);
  const counts: [WorldSnapshot["milestones"][number]["kind"], step: number, n: number][] = [
    ["facts", 50, world.dossiers.reduce((sum, d) => sum + Object.values(d.drawers).reduce((s, n) => s + n, 0), 0)],
    ["relations", 10, world.people.filter((p) => !p.isBot && p.inGuild).length],
    ["skills", 5, world.skills.count],
    ["versions", 10, world.releases.filter((r) => r.kind === "core").length],
  ];
  return counts
    .flatMap(([kind, step, n]) => Array.from({ length: Math.floor(n / step) }, (_, i) => (i + 1) * step).map((value) => ({ kind, value, at: new Date(born + (now - born - DAY) * (value / n) ** 0.85).toISOString(), big: kind === "facts" && value % 100 === 0 })))
    .sort((a, b) => a.at.localeCompare(b.at));
}

export function devWorld(name: string, now = Date.now()): WorldSnapshot | null {
  const world = WORLDS[name]?.(now);
  if (!world) return null;
  const { people, moves } = devBonds(name, world, now);
  // On the ordinary server, a private channel or a deleted one left a gap in the town, and one is no longer listened to.
  const usual = name === "ordinaire";
  return {
    ...world,
    channels: world.channels.map((c, i) => ({ ...c, place: usual && i >= 4 ? i + 2 : i, listened: !(usual && i === 6) })),
    mind: mindOf(devMind(name, now), REFLECTION_HOURS),
    graves: gravesField(graves(name, world, now), now),
    milestones: milestones(world, now),
    relations: {
      people: people.map(({ id, affinity, trust, week, weekTrust }) => ({ memberId: id, affinity, trust, week, weekTrust })),
      moves: moves.map((m) => ({ memberId: m.memberId, affinity: m.affinityDelta, trust: m.trustDelta, at: m.createdAt })),
    },
  };
}
