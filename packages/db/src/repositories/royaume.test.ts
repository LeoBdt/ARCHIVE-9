import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { createTestDatabase } from "../test-utils.ts";
import { applyAnalysis } from "./learning.ts";
import { ensureServerProfile, syncGuildMembers } from "./members.ts";
import { saveMessage } from "./messages.ts";
import { royaumeRoom, royaumeStats } from "./royaume.ts";

const url = process.env.TEST_DATABASE_URL;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
// A Sunday, 23:30 in Paris.
const NOW = new Date("2026-12-20T22:30:00Z");
const TOM = "100000000000000001";
const LOU = "100000000000000002";
const GLYPH = "100000000000000003";
const SERVER = "900000000000000001";
const directory = [
  { id: "c1", name: "🧠┃agent-1", category: "AGENTS", topic: "Parlez aux agents.", isPublic: true },
  { id: "c2", name: "🖍️┃blabla", category: "TEXTUEL", isPublic: true },
  { id: "p1", name: "secret", category: null, isPublic: false },
  { id: "v1", name: "vocal", category: null, isPublic: true, voice: true },
];

describe.skipIf(!url)("royaume", () => {
  let conn: ReturnType<typeof createDb>;
  let db: ReturnType<typeof createDb>["db"];
  let drop: () => Promise<void>;
  const stats = (bots: boolean) => royaumeStats(db, { timezone: "Europe/Paris", directory, listened: new Set(["c2"]), bots, now: NOW });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    db = conn.db;
    await syncGuildMembers(db, [
      { id: TOM, username: "tom", displayName: "Tom", isBot: false, isKnownAiBot: false },
      { id: LOU, username: "lou", displayName: "Lou", isBot: false, isKnownAiBot: false },
      { id: GLYPH, username: "glyph", displayName: "Glyphrain", isBot: true, isKnownAiBot: true },
    ]);
    await ensureServerProfile(db, SERVER, "Le Royaume");
    let n = 0;
    const say = (authorId: string, channelId: string, at: Date, extra: { replyToId?: string; mentionedIds?: string[] } = {}) =>
      saveMessage(db, { id: `m${String(++n)}`, guildId: "g", channelId, authorId, content: "salut", replyToId: extra.replyToId ?? null, mentionedIds: extra.mentionedIds ?? [], createdAt: at });
    await say(TOM, "c2", new Date(NOW.getTime() - 100 * DAY));
    for (let i = 0; i < 4; i++) await say(LOU, "c2", new Date(`2026-12-04T11:0${String(i)}:00Z`));
    await say(TOM, "c2", new Date(NOW.getTime() - 7 * DAY));
    await say(TOM, "c2", new Date(NOW.getTime() - 7 * DAY + MIN));
    await say(TOM, "p1", new Date(NOW.getTime() - 30 * MIN));
    await say(TOM, "c2", new Date(NOW.getTime() - 20 * MIN));
    await say(LOU, "c2", new Date(NOW.getTime() - 10 * MIN), { replyToId: "m9" });
    await say(GLYPH, "c1", new Date(NOW.getTime() - 5 * MIN), { mentionedIds: [TOM] });
    await applyAnalysis(db, {
      facts: [
        { memberId: SERVER, category: "in_jokes", nature: "fact", confidence: 0.9, content: "« prêt samedi » veut dire jamais.", sourceMessageIds: ["m10"], reportedBy: null, replacesRef: null },
        { memberId: TOM, category: "relationships", nature: "fact", confidence: 0.9, content: "Colocataire de Lou.", sourceMessageIds: ["m9"], reportedBy: null, replacesRef: null },
      ],
      retractions: [],
      relationships: [],
      analysedIds: [],
      at: NOW,
    });
  });

  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("counts today, the record and the hours, without the bots", async () => {
    const s = await stats(false);
    expect(s.today).toEqual({ n: 3, people: 2 });
    expect(s.record).toEqual({ day: "2026-12-04", n: 4, people: 1 });
    expect(s.hour).toBe(23);
    expect(s.hours.today[23]).toBe(3);
    // Last Sunday's two messages, over the 12 Sundays of 90 days.
    expect(s.hours.usual[23]).toBeCloseTo(2 / 12);
    expect(s.members).toEqual({ people: 2, bots: 1 });
    expect(s.firstAt?.getTime()).toBe(NOW.getTime() - 100 * DAY);
    expect(s.privateChannels).toBe(1);
  });

  it("gives each public channel its numbers and who is at its door, never the private ones", async () => {
    const s = await stats(false);
    expect(s.channels.map((c) => c.name)).toEqual(["🖍️┃blabla"]);
    const c2 = s.channels[0];
    expect(c2).toMatchObject({ n: 9, lastHour: 2, listened: true, topic: null });
    expect(c2?.usual).toBeCloseTo(2 / 90);
    expect(c2?.here.map((p) => p.name)).toEqual(["Lou", "Tom"]);
    const withBots = await stats(true);
    expect(withBots.channels.map((c) => c.name)).toEqual(["🖍️┃blabla", "🧠┃agent-1"]);
    expect(withBots.channels[1]).toMatchObject({ topic: "Parlez aux agents.", listened: false, here: [{ name: "Glyphrain", isBot: true }] });
    expect(withBots.today.n).toBe(4);
  });

  it("pairs people by replies and mentions, with what their Liens drawer says", async () => {
    const s = await stats(false);
    expect(s.pairCount).toBe(1);
    expect(s.pairs[0]).toMatchObject({ n: 1, link: { content: "Colocataire de Lou." } });
    expect(s.pairs[0]?.link?.memberId).toBe(s.pairs[0]?.a.name === "Tom" ? s.pairs[0].a.id : s.pairs[0]?.b.id);
    expect([s.pairs[0]?.a.name, s.pairs[0]?.b.name].sort()).toEqual(["Lou", "Tom"]);
    expect((await stats(true)).pairCount).toBe(2);
  });

  it("shows the server's dossier: its jokes and what was noted today, with their channel", async () => {
    const s = await stats(false);
    expect(s.server).toMatchObject({ id: SERVER, name: "Le Royaume", facts: 1, jokes: { total: 1 } });
    expect(s.server?.jokes.latest[0]).toMatchObject({ channel: "🖍️┃blabla", category: "in_jokes" });
    expect(s.server?.noted).toHaveLength(1);
  });

  it("opens a channel's sheet: who writes there and what came from it", async () => {
    const room = await royaumeRoom(db, "c2", { bots: false, name: "🖍️┃blabla", now: NOW });
    expect(room.writers.map((w) => [w.name, w.n])).toEqual([
      ["Lou", 5],
      ["Tom", 3],
    ]);
    expect(room.fragments.map((f) => f.content)).toEqual(["« prêt samedi » veut dire jamais."]);
  });
});
