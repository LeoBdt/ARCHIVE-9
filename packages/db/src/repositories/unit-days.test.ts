import { UNIT_MEMORY_CHARS, UNIT_NOTE_ROOM } from "@archive-9/core";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.ts";
import { decisions, factCorrections, feedback, members, messages, profileFacts, unitMeetings } from "../schema.ts";
import { createTestDatabase } from "../test-utils.ts";
import { recordAiUsage, type AiUsageInput } from "./ai-usage.ts";
import { saveSetting } from "./settings.ts";
import { describeTasks, dossierOwners, everyMemberName, exchangesWithUnit, lastEveningMeetingAt, unitCompany, unitDays, unitNoteRoom, unitPace, unreadChannels } from "./unit-days.ts";
import { addUnitTask, decideUnitNote, dropUnitNote, endUnitTask, endedUnitTasks, openMeeting, writeUnitNote } from "./unit-life.ts";

const base = process.env.TEST_DATABASE_URL;
const DAY = 24 * 60 * 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const call = (over: Partial<AiUsageInput>): AiUsageInput => ({ runId: randomUUID(), task: "triage", provider: "openrouter", model: "m", upstreamProvider: null, fallbackReason: null, inputTokens: 1, outputTokens: 1, reasoningTokens: 0, costUsd: 0, durationMs: 1, status: "ok", error: null, ...over });

describe.skipIf(!base)("the units' day", () => {
  let test: Awaited<ReturnType<typeof createTestDatabase>>;
  let conn: ReturnType<typeof createDb>;
  const day = async (unit: 1 | 2 | 3 | 5, since = new Date(Date.now() - DAY)) => {
    const [found] = await unitDays(conn.db, since, [unit]);
    if (!found) throw new Error("no day");
    return { signals: found.signals, figure: (label: string) => found.figures.find((f) => f.label === label)?.value };
  };

  beforeAll(async () => {
    test = await createTestDatabase(base ?? "");
    conn = createDb(test.url, { max: 2 });
    const { db } = conn;
    await db.insert(members).values([
      { id: "1", username: "lou", displayName: "Lou" },
      { id: "2", username: "partie", displayName: "Zélie", optedOutAt: new Date() },
      { id: "3", username: "max", displayName: "Max" },
    ]);
    await saveSetting(db, "channelDirectory", [{ id: "c1", name: "général", category: null, isPublic: true }, { id: "c2", name: "staff", category: null, isPublic: false }], null);
  });
  afterAll(async () => {
    await conn.close();
    await test.drop();
  });

  it("gives the eight a day, empty included", async () => {
    const days = await unitDays(conn.db, new Date());
    expect(days.map((d) => d.unit)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(days.flatMap((d) => d.signals)).toEqual([]);
    expect(days.flatMap((d) => d.figures).every((f) => f.value === 0)).toBe(true);
  });

  it("tells 1 the messages it judged wrong, without the private places nor those who left", async () => {
    const { db } = conn;
    const triage = (reason: string) => ({ triage: { transcript: "", reasoning: null, addressed: false, interest: 1, reason, model: "m", fallbackReason: null, durationMs: 1, inputTokens: 1, outputTokens: 1 } });
    for (const [authorId, channelId, channelName] of [["1", "c1", "général"], ["3", "c2", "staff"], ["2", "c1", "général"]] as const) {
      const runId = randomUUID();
      await recordAiUsage(db, [call({ runId })]);
      await db.insert(decisions).values([
        { runId, messageId: `m${authorId}`, channelId, channelName, guildId: "g", authorId, outcome: "silent", content: "tu fais quoi", details: triage("parle à quelqu'un d'autre"), createdAt: ago(10) },
        { runId: randomUUID(), messageId: `n${authorId}`, channelId, channelName, guildId: "g", authorId, outcome: "replied", addressed: true, content: "archive ?", createdAt: ago(9) },
      ]);
    }
    const one = await day(1);
    // Two are counted; only the one everyone could see is told.
    expect(one.figure("messages ratés, rappelés ensuite")).toBe(2);
    expect(one.signals).toEqual(["Message de Lou dans #général jugé pas pour ARCHIVE-9, et Lou a dû l'appeler juste après. Raison du tri : « parle à quelqu'un d'autre »."]);
  });

  it("tells 2 what members corrected, never what came from a DM", async () => {
    const { db } = conn;
    await db.insert(messages).values([
      { id: "pub", guildId: "g", channelId: "c1", authorId: "1", content: "x", createdAt: ago(60) },
      { id: "dm", guildId: null, channelId: "dm1", authorId: "1", content: "x", createdAt: ago(60) },
    ]);
    const facts = await db
      .insert(profileFacts)
      .values(["pub", "dm"].map((source) => ({ memberId: "1", category: "games", content: `Joue à ${source}`, confidence: 0.8, nature: "fact" as const, sourceMessageIds: [source] })))
      .returning();
    await db.insert(factCorrections).values(facts.map((f) => ({ memberId: "1", factId: f.id, content: f.content, reason: "c'était une blague", source: "discord" })));
    const two = await day(2);
    expect(two.figure("fragments corrigés ou retirés par des membres")).toBe(2);
    expect(two.signals).toEqual([`#${facts[0]?.ref ?? ""} de Lou retiré par Lou : « Joue à pub ». Raison : « c'était une blague ».`]);
  });

  it("quotes nothing said in a private channel, one of AGENTS included, nor without a source", async () => {
    const { db } = conn;
    await db.insert(messages).values({ id: "staff", guildId: "g", channelId: "c2", authorId: "1", content: "x", createdAt: ago(60) });
    const fact = { memberId: "1", category: "games", confidence: 0.8, nature: "fact" as const };
    const facts = await db
      .insert(profileFacts)
      .values([{ ...fact, content: "Dit au staff", sourceMessageIds: ["staff"] }, { ...fact, content: "Dit aux deux", sourceMessageIds: ["pub", "staff"] }, { ...fact, content: "Source effacée", sourceMessageIds: ["pub", "nowhere"] }, { ...fact, content: "Sans source" }])
      .returning();
    const before = (await day(2)).signals.length;
    await db.insert(factCorrections).values(facts.map((f) => ({ memberId: "1", factId: f.id, content: f.content, reason: "faux", source: "discord" })));
    const two = await day(2);
    expect(two.signals).toHaveLength(before);
    expect(two.figure("fragments corrigés ou retirés par des membres")).toBe(6);
    // Said about it when it spoke: in the open, then in the private channel, then on the site.
    await db.insert(feedback).values([
      { authorId: "1", content: "tu parles trop en public", sourceMessageId: "pub", source: "discord" },
      { authorId: "1", content: "tu parles trop au staff", sourceMessageId: "staff", source: "discord" },
      { authorId: "1", content: "tu parles trop sur le site", source: "site" },
    ]);
    const one = (await day(1)).signals.filter((l) => l.startsWith("Retour"));
    expect(one).toEqual(["Retour de Lou : « tu parles trop en public »", "Retour de Lou : « tu parles trop sur le site »"]);
    const talk = { guildId: "g", authorId: "3", outcome: "unit", inAgents: true, content: "salut", createdAt: ago(5) };
    await db.insert(decisions).values({ ...talk, messageId: "agents", channelId: "c2", channelName: "staff", details: { unit: 6, sent: "salut" } });
    expect(await unitCompany(db, 6, ago(60))).toEqual([]);
    expect(await exchangesWithUnit(db, 6, "3", { limit: 5 })).toEqual([]);
    const [six] = await unitDays(db, ago(60), [6]);
    expect(six?.signals).toEqual([]);
    expect(six?.figures.find((f) => f.label === "réponses données quand on lui parle")?.value).toBe(1);
  });

  it("tells the tasks ended, not the private ones", async () => {
    const { db } = conn;
    const orders = [
      { unit: 3, kind: "tidy_dossier", target: { memberId: "3" }, origin: "order", askedBy: "1" },
      { unit: 3, kind: "tidy_dossier", target: { memberId: "1" }, origin: "order", askedBy: "3", private: true },
      { unit: 3, kind: "tidy_dossier", target: { memberId: "2" }, origin: "meeting" },
    ] as const;
    for (const order of orders) await endUnitTask(db, (await addUnitTask(db, order)).id, "failed", "Le modèle ne répondait pas.");
    const three = await day(3);
    expect(three.signals).toHaveLength(1);
    expect(three.signals[0]).toMatch(/^Tâche ratée, demandée par Lou : .*Max.*\. Le modèle ne répondait pas\.$/);
    expect(await describeTasks(db, await endedUnitTasks(db, ago(60)))).toHaveLength(1);
    // They count all the same.
    expect(three.figure("tâches ratées")).toBe(3);
    // Nothing of a private channel, whether asked there or about it; a thread isn't in the directory either.
    const order = { unit: 2, kind: "read_channel", origin: "order", askedBy: "1" } as const;
    const closed = [await addUnitTask(db, { ...order, target: { channelId: "c2" }, channelId: "c1" }), await addUnitTask(db, { ...order, target: { channelId: "c1" }, channelId: "c2" }), await addUnitTask(db, { ...order, target: { channelId: "c1" }, channelId: "a-thread" })];
    expect(await describeTasks(db, closed)).toEqual([]);
    const open = await addUnitTask(db, { ...order, target: { channelId: "c1" }, channelId: "c1" });
    expect(await describeTasks(db, [open])).toMatchObject([{ askedBy: "Lou", what: expect.stringContaining("#général") as unknown }]);
    for (const { id } of [...closed, open]) await endUnitTask(db, id, "cancelled", "");
  });

  it("keeps whole lines within the size of a memory, and says how many are left", async () => {
    const steps = Array.from({ length: 60 }, (_, i) => ({ tool: "searchWeb", summary: "", input: { query: `une recherche assez longue pour tenir de la place, numéro ${String(i)}` }, output: { refused: "le moteur ne répond pas." } }));
    await conn.db.insert(decisions).values({ messageId: "w", channelId: "c1", channelName: "général", guildId: "g", authorId: "1", outcome: "replied", details: { steps }, createdAt: ago(5) });
    const { signals } = await day(5);
    expect(signals.at(-1)).toMatch(/^Et \d+ autres du même genre\.$/);
    expect(signals.slice(0, -1).join("").length).toBeLessThanOrEqual(UNIT_MEMORY_CHARS);
    expect(signals.slice(0, -1).every((l) => l.endsWith("le moteur ne répond pas."))).toBe(true);
  });

  it("remembers who spoke to a unit elsewhere, out of DMs and private channels", async () => {
    const { db } = conn;
    const talk = (messageId: string, channelId: string, guildId: string | null, minutes: number) => ({ messageId, channelId, guildId, authorId: "1", outcome: "unit", content: `question ${messageId}`, details: { unit: 5, sent: `réponse ${messageId}` }, createdAt: ago(minutes) });
    await db.insert(decisions).values([talk("a", "c1", "g", 30), talk("b", "c1", "g", 20), talk("c", "c2", "g", 10), talk("d", "dm", null, 5)]);
    expect((await exchangesWithUnit(db, 5, "1", { limit: 5 })).map((e) => [e.said, e.answered])).toEqual([["question a", "réponse a"], ["question b", "réponse b"]]);
    expect(await exchangesWithUnit(db, 5, "1", { limit: 1 })).toMatchObject([{ said: "question b" }]);
    expect(await exchangesWithUnit(db, 5, "1", { limit: 5, exceptChannelId: "c1" })).toEqual([]);
    expect(await exchangesWithUnit(db, 4, "1", { limit: 5 })).toEqual([]);
    expect(await unitCompany(db, 5, ago(60))).toEqual([{ id: "1", name: "Lou" }]);
  });

  it("knows the room left in the notes, the proposed ones counted", async () => {
    const { db } = conn;
    await writeUnitNote(db, { unit: 3, kind: "memory", content: "12345", reason: "r" });
    await writeUnitNote(db, { unit: 3, kind: "self", content: "123", reason: "r" });
    await writeUnitNote(db, { unit: 3, kind: "method", content: "1234567", reason: "r" });
    expect(await unitNoteRoom(db, 3)).toEqual({ memory: UNIT_NOTE_ROOM.memory - 5, self: UNIT_NOTE_ROOM.self - 3, method: UNIT_NOTE_ROOM.method - 7 });
    expect(await unitNoteRoom(db, 4)).toEqual(UNIT_NOTE_ROOM);
  });

  it("compares a method with the day it was written, once it is a day old", async () => {
    const { db } = conn;
    const [before] = await unitDays(db, new Date(Date.now() - DAY), [5]);
    if (!before) throw new Error("no day");
    const figures = before.figures.map((f) => (f.label === "sorties sans résultat" ? { ...f, value: 90 } : f));
    await writeUnitNote(db, { unit: 5, kind: "method", content: "Je retente une fois.", reason: "r", before: { ...before, figures } });
    expect((await day(5)).signals.some((l) => l.includes("Je retente une fois."))).toBe(false);
    await conn.client`update unit_notes set created_at = now() - interval '3 days' where unit = 5`;
    expect((await day(5)).signals[0]).toBe("Méthode « Je retente une fois. », en place depuis 3 jours. Le jour où elle a été écrite, puis aujourd'hui : sorties sans résultat 90, puis 60 ; réponses données quand on lui parle 4, puis 4.");
  });

  it("says when a unit last changed by itself, and since when it could", async () => {
    const { db } = conn;
    expect(await unitPace(db, 6)).toEqual({ self: null, method: null, first: null });
    const written = await writeUnitNote(db, { unit: 6, kind: "self", content: "J'aime le papier.", reason: "r" });
    if (!written.ok) throw new Error(written.reason);
    await conn.client`update unit_notes set created_at = now() - interval '4 days' where unit = 6`;
    const then = (await unitPace(db, 6)).self?.getTime() ?? 0;
    expect(then).toBeLessThan(Date.now() - 3 * DAY);
    // An admin taking it away isn't its own change; dropping it itself is one.
    await decideUnitNote(db, written.note.id, "remove", "1");
    expect((await unitPace(db, 6)).self?.getTime()).toBe(then);
    const other = await writeUnitNote(db, { unit: 6, kind: "self", content: "J'aime l'encre.", reason: "r" });
    if (!other.ok) throw new Error(other.reason);
    await conn.client`update unit_notes set created_at = now() - interval '4 days' where unit = 6`;
    await dropUnitNote(db, 6, other.note.id);
    expect((await unitPace(db, 6)).self?.getTime()).toBeGreaterThan(Date.now() - DAY);
  });

  it("gives the meeting what it chooses from", async () => {
    const { db } = conn;
    expect(await unreadChannels(db)).toEqual(expect.arrayContaining([{ channelId: "c1", count: 1 }, { channelId: "c2", count: 1 }]));
    expect([...(await dossierOwners(db, ["1", "2"]))]).toEqual([["1", "de Lou"]]);
    // Those who left are never searched either.
    expect(await everyMemberName(db)).toEqual(expect.arrayContaining(["Lou", "Zélie", "partie"]));
    await openMeeting(db, { calledBy: "1", days: [] });
    expect(await lastEveningMeetingAt(db)).toBeNull();
    const evening = await openMeeting(db, { calledBy: null, days: [] });
    expect((await lastEveningMeetingAt(db))?.getTime()).toBe(evening.startedAt.getTime());
    await db.delete(unitMeetings);
  });
});
