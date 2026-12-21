import type { EventKind, FactCard, MachineStats, ScreenEvent, Snapshot } from "./events.ts";

// Made-up members and numbers, for the demo mode and the dev route.
const MEMBERS = ["Mira", "Kael", "Nox", "Sacha", "June", "Ilyes"];

function pick<T>(list: readonly T[]): T {
  const value = list[Math.floor(Math.random() * list.length)];
  if (value === undefined) throw new Error("empty list");
  return value;
}

const CATEGORIES = ["Musique", "Jeux", "Travail", "Humour", "Goûts", "Projets"];
const REFS = ["K7QX3M", "A1B2C3", "Q8W9E0", "Z5X6C7", "M4N5B6", "P0O9I8", "L2K3J4", "R7T8Y9", "H3G4F5"];

/** An analysis that kept `count` fragments; `first` opens someone's dossier. */
export function sampleAnalysis(count: number, first = false, at = new Date()): Extract<ScreenEvent, { kind: "fragment" }> {
  const items: FactCard[] = Array.from({ length: Math.min(10, count) }, (_, i) => ({ member: pick(MEMBERS), category: pick(CATEGORIES), ref: REFS[i % REFS.length] ?? "K7QX3M" }));
  const last = items.at(-1) ?? { member: "Mira", category: "Musique", ref: "K7QX3M" };
  return { kind: "fragment", at: at.toISOString(), ...last, count, items, firsts: first ? [last] : [] };
}

export function sampleEvent(kind: EventKind, at = new Date()): ScreenEvent {
  const iso = at.toISOString();
  switch (kind) {
    case "fragment": {
      const r = Math.random();
      return sampleAnalysis(r < 0.6 ? 1 + Math.floor(Math.random() * 4) : 5 + Math.floor(Math.random() * 5), r > 0.85, at);
    }
    case "skill":
      return { kind, at: iso, name: pick(["météo", "dé", "quiz", "sondage", "citation"]), author: pick(MEMBERS) };
    case "relation": {
      const delta = pick([1, 2, 3, 2, -1, -2]);
      return { kind, at: iso, member: pick(MEMBERS), delta, affinity: Math.round(Math.random() * 30) + delta };
    }
    case "reflection":
      return { kind, at: iso, label: 14.5, icon: "curious", mood: "Curieux, un peu fier de mes dossiers bien rangés.", midday: Math.random() < 0.5 };
    case "tidy":
      return { kind, at: iso, removed: 10, moved: 11, rewritten: 4, drawers: 0, members: ["Mira", "Kael", "Nox", "Sacha", "June", "Ilyes", "Lou"] };
    case "release":
      return { kind, at: iso, target: "core", label: "Novahe", previous: "Kaliro", sha: "a1b2c3d4e5f6", lines: ["IL RETIENT MIEUX LES PRÉNOMS", "NOUVEL ÉCRAN : LA CARTE DES LIENS", "SES COÛTS SONT PLUS CLAIRS"] };
    case "fallback":
      return { kind, at: iso };
    case "reply":
      return Math.random() < 0.25 ? { kind, at: iso, member: pick(MEMBERS), channel: "Salon", voice: true } : { kind, at: iso, member: pick(MEMBERS), channel: pick(["général", "jeux", "agents"]) };
    case "action":
      return { kind, at: iso, tool: pick(["pinMessage", "createChannel", "createPoll"]) };
    case "gap":
      return { kind, at: iso, wish: Math.random() < 0.5 };
    case "member":
      return { kind, at: iso, member: pick(MEMBERS) };
    case "budget":
      return Math.random() < 0.5 ? { kind, at: iso, level: 80, spent: 0.81, limit: 1 } : { kind, at: iso, level: 100, spent: 1.02, limit: 1 };
    case "deploy":
      return { kind, at: iso, sha: "a1b2c3d4e5f6", step: "pulled", name: "Novahe" };
  }
}

export function sampleSnapshot(): Snapshot {
  const hours = Array.from({ length: 24 }, (_, h) => (h >= 8 ? Math.round(40 * Math.max(0, Math.sin(((h - 8) / 15) * Math.PI)) + Math.random() * 6) : Math.round(Math.random() * 4)));
  const now = Date.now();
  const recent: ScreenEvent[] = (["fragment", "reply", "skill", "relation", "action"] as const).map((kind, i) => sampleEvent(kind, new Date(now - (i * 17 + 3) * 60_000)));
  return {
    counts: { fragments: 1284, relations: 37, skills: 14, messages: 48210, repliesToday: 63, costToday: 0.042, coreVersions: 9 },
    hours,
    self: { label: 14, icon: "neutral", mood: "Calme, un peu fier de mes dossiers bien rangés, et curieux de voir ce que Mira va encore inventer ce soir dans #jeux." },
    versions: { core: "Novahe", site: "1.4.0" },
    recent,
    links: {
      close: 14,
      neutral: 22,
      tense: 7,
      people: [["Mira", 38], ["Kael", 25], ["Nox", 12], ["Sacha", 30], ["June", -8], ["Ilyes", 20], ["Tom", 5], ["Léa", 44], ["Zoé", -15], ["Adam", 16], ["Inès", 33], ["Max", 2]].map(([member, affinity]) => ({ member: String(member), affinity: Number(affinity) })),
      others: Array.from({ length: 31 }, (_, i) => ((i * 37) % 70) - 20),
      last: { member: "Mira", delta: 0.3 },
    },
    top: {
      talkers: [{ member: "Kael", count: 142 }, { member: "Mira", count: 118 }, { member: "Nox", count: 77 }],
      channels: [{ name: "jeux", count: 210 }, { name: "général", count: 160 }, { name: "musique", count: 90 }],
      repliedTo: { member: "Mira", count: 23 },
    },
    // Went live on the 22nd, two months back.
    born: new Date(new Date().getFullYear(), new Date().getMonth() - 2, 22).toISOString(),
  };
}

const GB = 1024 ** 3;
let cpu = 18;
const history: number[] = Array.from({ length: 60 }, () => Math.round(10 + Math.random() * 20));

/** A server that wanders a little each time it is read. */
export function sampleMachine(): MachineStats {
  cpu = Math.max(3, Math.min(85, cpu + (Math.random() - 0.5) * 14));
  history.push(Math.round(cpu));
  history.shift();
  return {
    cpu: Math.round(cpu),
    memory: { used: 3.4 * GB, total: 8 * GB },
    disk: { used: 61 * GB, total: 234 * GB },
    temperature: Math.round(42 + cpu * 0.3),
    uptime: 3 * 86400 + 4 * 3600,
    load: Math.round(cpu) / 40,
    history: [...history],
    services: [{ name: "postgres", ok: true }, { name: "bot", ok: true }, { name: "web", ok: true }],
  };
}
