import { describe, expect, it } from "vitest";
import { SNAPSHOT_VERSION, worldSnapshot, type WorldSnapshot } from "./snapshot.ts";

const TOM = "100000000000000001";
const ROOM = "200000000000000001";
const at = "2026-12-30T10:00:00.000Z";

const empty: WorldSnapshot = {
  version: SNAPSHOT_VERSION,
  at,
  server: { id: null, name: null, firstMessageAt: null, today: { messages: 0, people: 0 }, record: null, members: { people: 0, bots: 0 }, lastArrival: null },
  people: [],
  channels: [],
  privateChannels: 0,
  huts: [],
  voice: { channels: [], bot: null },
  drawers: [],
  dossiers: [],
  fragments: { oldest: null, removed: 0 },
  graves: { dryRun: false, newest: [], days: [], merges: { done: 0, today: 0, waiting: 0 }, waiting: 0 },
  skills: { count: 0, permanent: 0, list: [] },
  today: { decisions: { ignored: 0, silent: 0, replied: 0, reacted: 0, offline: 0, unit: 0 }, images: 0, voiceWelcomes: 0, webSearches: 0, tools: [], files: { count: 0, names: [] }, tidy: { move: 0, merge: 0, delete: 0 }, fallbacks: [] },
  notebook: { wishes: 0, gaps: 0 },
  spending: { tasks: [], totalUsd: 0 },
  milestones: [],
  repliesMilestone: 100,
  releases: [],
  mind: { hours: { midday: 12, evening: 22 }, versions: [], lists: { resolutions: 0, opinions: 0, jokes: [] }, feedback: { pending: 0, reviewed: [] } },
  relations: { people: [], moves: [] },
  models: { chains: [], pauses: [] },
  tokenPass: null,
  costs: [],
  bot: { bornAt: null, alive: false, paused: false, status: null, statusAt: null, mood: null, moodIcon: null, moodAt: null, startedAt: null },
  guestBook: [],
  databaseMs: 0,
};
const channel: WorldSnapshot["channels"][number] = {
  id: ROOM,
  place: 0,
  listened: true,
  name: "blabla",
  category: null,
  messages: { people: 3, bots: 1 },
  lastHour: { people: 1, bots: 0 },
  usual: 0.4,
  lastAt: at,
  hours: Array.from({ length: 24 }, () => 0),
  here: [{ memberId: TOM, at }],
};
const accepts = (snapshot: unknown) => worldSnapshot.safeParse(snapshot).success;

describe("the world's snapshot", () => {
  it("may be a server where nothing happened yet, or a full one", () => {
    expect(accepts(empty)).toBe(true);
    expect(accepts({ ...empty, channels: [channel], dossiers: [{ memberId: TOM, openedAt: at, changedAt: at, summaryAt: null, drawers: { tastes: 2 } }] })).toBe(true);
  });

  it("refuses a name in place of an ID", () => {
    expect(accepts({ ...empty, channels: [{ ...channel, id: "blabla" }] })).toBe(false);
    expect(accepts({ ...empty, channels: [{ ...channel, here: [{ memberId: "Tom", at }] }] })).toBe(false);
    expect(accepts({ ...empty, dossiers: [{ memberId: "Tom", openedAt: at, changedAt: at, summaryAt: null, drawers: {} }] })).toBe(false);
  });

  it("refuses anything it doesn't know, so nothing slips in unseen", () => {
    expect(accepts({ ...empty, privateNames: ["secret"] })).toBe(false);
    expect(accepts({ ...empty, channels: [{ ...channel, topic: "Parlez ici." }] })).toBe(false);
    expect(accepts({ ...empty, relations: { people: [{ memberId: TOM, affinity: 1, trust: 25, week: 0, weekTrust: 0, feeling: "Drôle." }], moves: [] } })).toBe(false);
    const stone = { id: "00000000-0000-4000-8000-000000000001", op: "delete", status: "done", run: "nightly", at, ref: "K7QX3M", memberId: TOM, drawer: "tastes", reason: null, merged: [] };
    expect(accepts({ ...empty, graves: { ...empty.graves, newest: [stone] } })).toBe(true);
    expect(accepts({ ...empty, graves: { ...empty.graves, newest: [{ ...stone, content: "Aime le café." }] } })).toBe(false);
    const line = { memberId: TOM, kind: "sub", id: "mill" }, secret = { memberId: TOM, kind: "secret" };
    expect(accepts({ ...empty, guestBook: [line, secret] })).toBe(true);
    expect(accepts({ ...empty, guestBook: [{ ...secret, id: "la-grotte" }] })).toBe(false);
    expect(accepts({ ...empty, guestBook: [{ ...line, at }] })).toBe(false);
    expect(accepts({ ...empty, version: SNAPSHOT_VERSION - 1 })).toBe(false);
    expect(accepts({ ...empty, version: SNAPSHOT_VERSION + 1 })).toBe(false);
  });
});
