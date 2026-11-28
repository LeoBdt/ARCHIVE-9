import type { EventKind, ScreenEvent, Snapshot } from "./events.ts";

// Made-up members and numbers, for the demo mode and the dev route.
const MEMBERS = ["Mira", "Kael", "Nox", "Sacha", "June", "Ilyes"];

function pick<T>(list: readonly T[]): T {
  const value = list[Math.floor(Math.random() * list.length)];
  if (value === undefined) throw new Error("empty list");
  return value;
}

export function sampleEvent(kind: EventKind, at = new Date()): ScreenEvent {
  const iso = at.toISOString();
  switch (kind) {
    case "fragment":
      return { kind, at: iso, member: pick(MEMBERS), category: pick(["Musique", "Jeux", "Travail", "Humour", "Goûts"]), ref: "K7QX3M" };
    case "skill":
      return { kind, at: iso, name: pick(["météo", "dé", "quiz", "sondage", "citation"]), author: pick(MEMBERS) };
    case "relation": {
      const delta = pick([1, 2, 3, 2, -1, -2]);
      return { kind, at: iso, member: pick(MEMBERS), delta, affinity: Math.round(Math.random() * 30) + delta };
    }
    case "reflection":
      return { kind, at: iso, label: 14.5, icon: "curious", mood: "Curieux, un peu fier de mes dossiers bien rangés." };
    case "tidy":
      return { kind, at: iso, merged: 3, deleted: 6, moved: 4, other: 0 };
    case "release":
      return { kind, at: iso, target: "core", label: "Mirys", previous: "Novahe" };
    case "fallback":
      return { kind, at: iso };
    case "reply":
      return { kind, at: iso, member: pick(MEMBERS), channel: pick(["général", "jeux", "agents"]) };
    case "action":
      return { kind, at: iso, tool: pick(["pinMessage", "createChannel", "createPoll"]) };
    case "gap":
      return { kind, at: iso, wish: Math.random() < 0.5 };
  }
}

export function sampleSnapshot(): Snapshot {
  const hours = Array.from({ length: 24 }, (_, h) => (h >= 8 ? Math.round(40 * Math.max(0, Math.sin(((h - 8) / 15) * Math.PI)) + Math.random() * 6) : Math.round(Math.random() * 4)));
  const now = Date.now();
  const recent: ScreenEvent[] = (["fragment", "reply", "skill", "relation", "action"] as const).map((kind, i) => sampleEvent(kind, new Date(now - (i * 17 + 3) * 60_000)));
  return {
    counts: { fragments: 1284, relations: 37, skills: 14, messages: 48210, repliesToday: 63, costToday: 0.042 },
    hours,
    self: { label: 14, icon: "neutral", mood: "Calme. Je range mes dossiers." },
    versions: { core: "Novahe", site: "1.4.0" },
    recent,
  };
}
