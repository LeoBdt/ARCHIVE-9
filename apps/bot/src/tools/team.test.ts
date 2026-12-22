import { addUnitTask, createDb, upsertMember, writeUnitNote } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import type { Message } from "discord.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext, Word } from "./context.ts";
import { createColleagueTool, createOrderTool, createTeamTools } from "./team.ts";

const url = process.env.TEST_DATABASE_URL;
const LOU = "100000000000000001";
const opts = { toolCallId: "t", messages: [], context: {} };
const give = vi.fn();
const hold = vi.fn();
const isAdmin = vi.fn();

function context(over: Partial<ToolContext> = {}): ToolContext {
  return {
    addressed: true,
    guildId: "g",
    timezone: "Europe/Paris",
    target: { id: "m1", author: { id: LOU, bot: false }, guildId: "g", channelId: "c1" } as unknown as Message,
    directory: new Map([[LOU, { id: LOU, name: "Alice", isBot: false, names: [] }]]),
    findMembers: () => [],
    settings: { budgets: () => ({}) },
    orders: { give, isAdmin, words: (t: { private: boolean }) => Promise.resolve(t.private ? "une demande privée" : "le rangement du dossier d'Alice") },
    meetings: { hold },
    siteUrl: "https://site.test/",
    ...over,
  } as unknown as ToolContext;
}
const run = async (tool: { execute?: unknown }, input: unknown) => (await (tool.execute as (i: unknown, o: unknown) => Promise<unknown>)(input, opts)) as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  isAdmin.mockResolvedValue(true);
  hold.mockResolvedValue({ ok: true, meetingId: "x" });
});

describe("orders given in a conversation", () => {
  const starts = { ok: true, state: "starts", behind: null, taskId: "t", facts: ["12 fragments"], announces: true };

  it("tells who announces the start, so it is said once", async () => {
    const answered = Promise.resolve(true);
    give.mockResolvedValueOnce(starts);
    const byChief = await run(createTeamTools(context({ answered })).askUnit, { unit: "concierge" });
    expect(give).toHaveBeenCalledWith({ unit: 3, memberId: LOU }, expect.anything(), { by: 9, answered });
    expect(byChief).toMatchObject({ ok: true, only: "le dossier d'Alice, et rien d'autre", state: expect.stringContaining("transmis à ARCHIVE-3") as string, note: expect.stringContaining("ne l'annonce pas à sa place") as string });
    give.mockResolvedValueOnce({ ...starts, announces: false });
    const byUnit = await run(createOrderTool(context({ unit: 3 }), 3).takeOrder, {});
    expect(give).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), { by: 3, answered: undefined });
    expect(byUnit).toMatchObject({ state: "ça commence maintenant", note: expect.stringContaining("dis que tu t'y mets") as string });
  });

  it("says what an order waits for, and passes a refusal on", async () => {
    give.mockResolvedValueOnce({ ...starts, state: "waits", behind: "le tour du soir" });
    expect(await run(createTeamTools(context()).askUnit, { unit: "concierge" })).toMatchObject({ state: "pas commencé : ça attend derrière le tour du soir" });
    give.mockResolvedValueOnce({ ok: false, reason: "réservé aux admins" });
    expect(await run(createTeamTools(context()).askUnit, { unit: "concierge" })).toEqual({ ok: false, refused: "réservé aux admins" });
    expect(await run(createTeamTools(context({ addressed: false })).askUnit, { unit: "concierge" })).toMatchObject({ ok: false });
  });
});

describe("giving the word", () => {
  it("only to someone available, several if need be, in AGENTS", async () => {
    const word: Word = { to: [5, 8], given: [] };
    const tools = { ...createTeamTools(context({ word })), ...createColleagueTool(context({ word })) };
    expect(await run(tools.callUnit, { unit: 3, what: "le bazar ?" })).toMatchObject({ ok: false, refused: expect.stringContaining("5, 8") as string });
    expect(await run(tools.callUnit, { unit: 5, what: " la météo ? " })).toMatchObject({ ok: true });
    expect(word.given).toEqual([{ unit: 5, what: "la météo ?" }]);
    expect(await run(tools.callColleague, { unit: 8, what: "et toi ?" })).toMatchObject({ ok: true });
    expect(word.given.map((w) => w.unit)).toEqual([5, 8]);
    expect(await run(createTeamTools(context()).callUnit, { unit: 5, what: "yo" })).toMatchObject({ ok: false, refused: expect.stringContaining("AGENTS") as string });
  });

  it("under the message of whoever asked, when several people wait", async () => {
    const word: Word = { to: [5], given: [] };
    const other = { id: "77", author: { id: LOU, bot: false } } as unknown as Message;
    const tools = createTeamTools(context({ word, waiting: [other] }));
    expect(await run(tools.callUnit, { unit: 5, what: "la météo ?" })).toMatchObject({ ok: false, refused: expect.stringContaining("messageId") as string });
    expect(await run(tools.callUnit, { unit: 5, what: "la météo ?", messageId: "#77" })).toMatchObject({ ok: true });
    expect(word.given).toEqual([{ unit: 5, what: "la météo ?", message: other }]);
  });

  it("never for work ARCHIVE-9 already did, so nothing is said twice", async () => {
    const searched = context({ word: { to: [5, 6], given: [] }, webUses: { count: 1, pages: [], results: [], queries: ["narbonne"] } });
    expect(await run(createTeamTools(searched).callUnit, { unit: 5, what: "Narbonne" })).toMatchObject({ ok: false, refused: expect.stringContaining("réponds toi-même") as string });
    const made = context({ word: { to: [5, 6], given: [] }, send: { sentMessageIds: [], reacted: false, silenced: false, files: [{ name: "a.csv", data: Buffer.from("a") }] } });
    expect(await run(createTeamTools(made).callUnit, { unit: 6, what: "un CSV" })).toMatchObject({ ok: false, refused: expect.stringContaining("envoie-le toi-même") as string });
  });
});

describe("callMeeting", () => {
  it("is for admins, checked in code, and gives the page where it is followed", async () => {
    expect(await run(createTeamTools(context()).callMeeting, {})).toMatchObject({ ok: true, follow: "https://site.test/equipe" });
    expect(hold).toHaveBeenCalledExactlyOnceWith(LOU);
    hold.mockResolvedValueOnce({ ok: false, reason: "l'équipe est déjà en réunion" });
    expect(await run(createTeamTools(context()).callMeeting, {})).toEqual({ ok: false, refused: "l'équipe est déjà en réunion" });
    hold.mockClear();
    isAdmin.mockResolvedValue(false);
    expect(await run(createTeamTools(context()).callMeeting, {})).toMatchObject({ ok: false });
    isAdmin.mockResolvedValue(true);
    expect(await run(createTeamTools(context({ addressed: false })).callMeeting, {})).toMatchObject({ ok: false });
    expect(hold).not.toHaveBeenCalled();
  });
});

describe.skipIf(!url)("myTeam", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
    await upsertMember(conn.db, { id: LOU, username: "alice", displayName: "Alice", isBot: false, isKnownAiBot: false });
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("shows each one's tasks, method and what waits for an admin, a DM order staying in DM", async () => {
    const { db } = conn;
    await addUnitTask(db, { unit: 3, kind: "tidy_dossier", target: { memberId: LOU }, origin: "order", askedBy: LOU, private: true, dueAt: new Date() });
    await addUnitTask(db, { unit: 3, kind: "tidy_dossier", target: { memberId: "2" }, origin: "meeting", dueAt: new Date(Date.now() + 86_400_000) });
    await writeUnitNote(db, { unit: 3, kind: "method", content: "Garder les blagues.", reason: "on me l'a dit" });
    await writeUnitNote(db, { unit: 5, kind: "method", content: "Deux sources plutôt qu'une.", reason: "une erreur" });
    const team = async (over: Partial<ToolContext> = {}) => (await run(createTeamTools(context({ db, ...over })).myTeam, {})).team as { unit: string; tasks: string[]; method: string[]; awaitingAnAdmin?: string[] }[];
    const here = await team();
    expect(here[2]?.tasks).toEqual(["attend son tour : une demande privée", expect.stringMatching(/^prévu le .* : le rangement du dossier d'Alice \(plan de la réunion\)$/)]);
    expect(here[2]).toMatchObject({ method: [], awaitingAnAdmin: [expect.stringContaining("Garder les blagues.")] });
    expect(here[4]).toMatchObject({ tasks: [], method: ["Deux sources plutôt qu'une."] });
    expect(here[4]).not.toHaveProperty("awaitingAnAdmin");
    const inDm = { id: "m1", author: { id: LOU, bot: false }, guildId: null, channelId: "dm" } as unknown as Message;
    expect((await team({ target: inDm }))[2]?.tasks[0]).toBe("attend son tour : le rangement du dossier d'Alice");
  });
});
