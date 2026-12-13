/** One fragment, as the screen may show it: who, which drawer, its reference. */
export interface FactCard {
  member: string;
  category: string;
  ref: string;
}

/** A deployment, step by step: images downloaded, containers restarting, back up, or failed. */
export type DeployStep = "pulled" | "restarting" | "up" | "failed";

/** What the screen is told about, already stripped of anything private. */
export type ScreenEvent =
  /** One analysis: its newest fragment, how many it kept, a few of them, and who got their first one. */
  | { kind: "fragment"; at: string; member: string; category: string; ref: string; count: number; items: FactCard[]; firsts: FactCard[]; total?: number }
  | { kind: "skill"; at: string; name: string; author: string | null; total?: number }
  | { kind: "relation"; at: string; member: string; delta: number; affinity: number; total?: number }
  | { kind: "reflection"; at: string; label: number; icon: string | null; mood: string | null; midday: boolean }
  | { kind: "tidy"; at: string; merged: number; deleted: number; moved: number; other: number }
  /** `lines`: what changed, three short lines for le direct, on the core's. */
  | { kind: "release"; at: string; target: "core" | "site"; label: string; previous: string | null; sha?: string; lines?: string[]; total?: number }
  /** Where a deployment stands, as the host's deploy script writes it. */
  | { kind: "deploy"; at: string; sha: string; step: DeployStep; name: string | null }
  | { kind: "fallback"; at: string }
  /** `voice`: a welcome said out loud in a voice channel, not a written reply. */
  | { kind: "reply"; at: string; member: string; channel: string | null; voice?: boolean; total?: number }
  | { kind: "action"; at: string; tool: string }
  | { kind: "gap"; at: string; wish: boolean }
  | { kind: "member"; at: string; member: string }
  /** The replies' spending over 24 h crossed 80 % or all of its limit. */
  | { kind: "budget"; at: string; level: 80 | 100; spent: number; limit: number };

/**
 * `total` is the count right after the event, on the newest one of its kind the server sends:
 * fragments, relations, skills, replies today, core versions. The screen sees milestones with it.
 */
export type EventKind = ScreenEvent["kind"];

export const EVENT_KINDS: readonly EventKind[] = ["fragment", "skill", "relation", "reflection", "tidy", "release", "fallback", "reply", "action", "gap", "member", "budget"];

/** Pushed on the stream: an event to play, or a hint that the numbers moved. */
export type StreamMessage = { type: "event"; event: ScreenEvent } | { type: "refresh" };

export interface Snapshot {
  counts: {
    fragments: number;
    relations: number;
    skills: number;
    /** Messages archived from the server's channels, over the retention period. */
    messages: number;
    repliesToday: number;
    costToday: number;
    coreVersions: number;
  };
  /** Messages per hour of the day over the last 24 h, index 0 is midnight. */
  hours: number[];
  self: { label: number; icon: string | null; mood: string | null } | null;
  versions: { core: string | null; site: string | null; screen?: string | null };
  /** Newest first. */
  recent: ScreenEvent[];
  /** Its relations for the map: the 12 it talked with last by name, the others as dots. */
  links: {
    close: number;
    neutral: number;
    tense: number;
    people: { member: string; affinity: number }[];
    /** The affinity of everyone else, up to 80. */
    others: number[];
    last: { member: string; delta: number } | null;
  };
  /** Since midnight: who wrote the most, the busiest channels, whom it answered the most. */
  top: {
    talkers: { member: string; count: number }[];
    channels: { name: string; count: number }[];
    repliedTo: { member: string; count: number } | null;
  };
  /** Its first self: the day it went live, for its monthly birthday. */
  born: string | null;
  /** Each member's Discord profile picture by the name the screen shows, for those who have one. */
  faces?: Record<string, string>;
  /** The last few minutes' deployment, so a page that reloads mid-update picks it up again. */
  update?: UpdateState | null;
}

/** The newest deployment's steps (oldest first) and its core version once the bot wrote it. */
export interface UpdateState {
  sha: string | null;
  /** The version name the deployed commit will have. */
  name: string | null;
  steps: { step: DeployStep; at: string }[];
  release: { sha: string; label: string; previous: string | null; lines: string[]; at: string } | null;
}

/** The server everything runs on, sampled every 2 s. */
export interface MachineStats {
  /** Percent over the last 2 s. */
  cpu: number | null;
  memory: { used: number; total: number } | null;
  disk: { used: number; total: number } | null;
  /** Hottest sensor, °C. */
  temperature: number | null;
  /** Seconds since the server started. */
  uptime: number | null;
  load: number | null;
  /** CPU percent, oldest first, up to 2 minutes. */
  history: number[];
  services: { name: string; ok: boolean }[];
}
