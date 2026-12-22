import { AiRuntime, CHAIR_SYSTEM, meetingSystem, parseRoute, PLAN_SYSTEM, reflectSystem, type Routes } from "@archive-9/ai";
import { UNIT_IDS, type UnitId } from "@archive-9/core";
import { activeUnitNotes, createDb, decideUnitNote, forgetMember, insertMessages, journalRows, listMeetings, readBotStateKey, recordDecision, recordEvent, saveSetting, upsertMember, writeUnitNote, type UnitTask, type UnitTaskInput } from "@archive-9/db";
import type * as Db from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { MockLanguageModelV4 } from "ai/test";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { daysBetween, localTime, MEETING_KEY, Meetings, planDate, type MeetingsDeps, type MeetingState } from "./meeting.ts";

/** Writes the database refuses, by name. */
const refused = vi.hoisted(() => new Set<string>());
vi.mock("@archive-9/db", async (original) => {
  const real = await original<typeof Db>();
  const unless = <A extends unknown[], T>(name: string, write: (...args: A) => Promise<T>) => (...args: A) => (refused.has(name) ? Promise.reject(new Error("database down")) : write(...args));
  return { ...real, saveMeeting: unless("saveMeeting", real.saveMeeting), appendTurns: unless("appendTurns", real.appendTurns), recordEvent: unless("recordEvent", real.recordEvent) };
});
const url = process.env.TEST_DATABASE_URL;
const chain = parseRoute("openrouter:mock:free");
const routes: Routes = { triage: chain, reply: chain, analysis: chain, reflection: chain, vision: chain, embedding: chain, voice: chain };
const GUILD = "g";

describe("the plan's dates", () => {
  it("means tomorrow on the local clock, whatever the clocks do that night", () => {
    const evening = new Date("2026-12-22T21:30:00Z");
    expect(planDate("now", evening, "Europe/Paris", 22)).toEqual(evening);
    expect(planDate("10:00", evening, "Europe/Paris", 22).toISOString()).toBe("2026-12-23T09:00:00.000Z");
    // Past midnight, an evening meeting still means the day that starts; one called at 9 means the next.
    expect(planDate("10:00", new Date("2026-12-22T23:30:00Z"), "Europe/Paris", 22).toISOString()).toBe("2026-12-23T09:00:00.000Z");
    expect(planDate("10:00", new Date("2026-12-23T08:00:00Z"), "Europe/Paris", null).toISOString()).toBe("2026-12-24T09:00:00.000Z");
    // Summer time starts on 28 March 2027, winter time on 31 October 2027.
    expect(localTime("2027-03-28", "10:00", "Europe/Paris").toISOString()).toBe("2027-03-28T08:00:00.000Z");
    expect(localTime("2027-10-31", "10:00", "Europe/Paris").toISOString()).toBe("2027-10-31T09:00:00.000Z");
  });
});

describe("the days between two evenings", () => {
  it("counts days on the calendar, not in hours", () => {
    expect(daysBetween(new Date("2026-12-21T21:05:00Z"), new Date("2026-12-22T21:01:00Z"), "Europe/Paris")).toBe(1);
    expect(daysBetween(new Date("2026-12-22T09:00:00Z"), new Date("2026-12-22T21:00:00Z"), "Europe/Paris")).toBe(0);
  });
});

describe.skipIf(!url)("a meeting", () => {
  let conn: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const db = () => conn.db;
  const empty = () => conn.client`truncate unit_meetings, unit_notes, unit_tasks, ai_usage, bot_events, decisions, messages, members cascade`;
  /** What each model call answers, null for something unusable. */
  let script: {
    chair: (prompt: string, n: number) => unknown;
    turn: (unit: UnitId, prompt: string) => unknown;
    plan: (prompt: string) => unknown;
    reflect: (unit: UnitId, prompt: string) => unknown;
  };
  let planned: UnitTaskInput[] = [];
  let profile: [UnitId, string, string][] = [];
  let calls: { step: string; unit: UnitId; prompt: string }[] = [];
  let paused = false;
  let replyCap = 1;
  /** The same task already waits: nothing is added. */
  let twin = false;
  /** Who the site showed as about to speak, at each call. */
  let shown: (UnitId | null | undefined)[] = [];

  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      const [first, ...rest] = options.prompt;
      const system = typeof first?.content === "string" ? first.content : "";
      const prompt = rest.flatMap((m) => (typeof m.content === "string" ? [m.content] : m.content.flatMap((p) => (p.type === "text" ? [p.text] : [])))).join("\n");
      const eight = UNIT_IDS.filter((u) => u !== 9);
      const speaker = eight.find((u) => meetingSystem(u) === system);
      const thinker = eight.find((u) => reflectSystem(u) === system);
      const step = system === CHAIR_SYSTEM ? "chair" : system === PLAN_SYSTEM ? "plan" : speaker ? "turn" : "reflect";
      calls.push({ step, unit: speaker ?? thinker ?? 9, prompt });
      if (step !== "reflect") shown.push((await readBotStateKey<MeetingState>(db(), MEETING_KEY))?.next);
      const answer = await (step === "chair" ? script.chair(prompt, calls.filter((c) => c.step === "chair").length) : step === "plan" ? script.plan(prompt) : speaker ? script.turn(speaker, prompt) : script.reflect(thinker ?? 9, prompt));
      return {
        content: [{ type: "text" as const, text: answer === null ? "je sèche" : JSON.stringify(answer) }],
        finishReason: { unified: "stop" as const, raw: undefined },
        usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
        warnings: [],
      };
    },
  });
  const directory = [{ id: "c1", name: "général", category: null, isPublic: true }, { id: "c2", name: "staff", category: null, isPublic: false }];
  const make = () =>
    new Meetings({
      db: db(),
      ai: new AiRuntime(routes, () => ({ model, providerOptions: {} })),
      log: pino({ level: "silent" }),
      settings: {
        value: {
          get paused() {
            return paused;
          },
          reflectionHours: { midday: 0, evening: 0 },
          channelDirectory: directory,
        },
        budgets: () => ({ reply: replyCap }),
        isListened: (_id: string, category: string | null) => category === "cat",
      },
      accounts: {
        line: () => null,
        setBio: (u: UnitId, text: string) => (profile.push([u, "bio", text]), Promise.resolve()),
        setLine: (u: UnitId, text: string) => (profile.push([u, "line", text]), Promise.resolve()),
      },
      discord: { guilds: { cache: new Map([[GUILD, { channels: { cache: new Map([["c1", { parentId: "cat" }], ["c2", { parentId: "cat" }]]) } }]]) } },
      selfId: "909",
      guildId: GUILD,
      timezone: "Europe/Paris",
      version: "test",
      plan: (input: UnitTaskInput) => (planned.push(input), Promise.resolve(twin ? null : ({ id: `00000000-0000-0000-0000-00000000000${String(planned.length)}` } as UnitTask))),
    } as unknown as MeetingsDeps);
  const last = async () => {
    const [meeting] = await listMeetings(db(), 1);
    if (!meeting) throw new Error("no meeting");
    return { ...meeting, who: meeting.turns.map((t) => t.unit), text: meeting.turns.map((t) => t.text) };
  };
  const reflection = (notes: { kind: string; content: string; fact?: string; expects?: string; who?: string; replaces?: string }[], drop: string[] = []) => ({
    notes: notes.map((n) => ({ reason: "Il s'est passé quelque chose.", fact: null, expects: null, who: null, replaces: null, ...n })),
    drop,
    bio: "J'aime mon travail.",
    status: "Se repose.",
  });

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    conn = createDb(test.url, { max: 2 });
  });
  beforeEach(async () => {
    refused.clear();
    await empty();
    await upsertMember(db(), { id: "1", username: "lou", displayName: "Lou", isBot: false, isKnownAiBot: false });
    await saveSetting(db(), "channelDirectory", directory, null);
    await insertMessages(db(), ["c1", "c2"].map((channelId) => ({ id: `m${channelId}`, guildId: GUILD, channelId, authorId: "1", content: "salut", replyToId: null, mentionedIds: [], createdAt: new Date() })));
    // 8 saw an error, 5 came back empty-handed: they have something to say. The others have nothing.
    await recordEvent(db(), { kind: "error", summary: "La recherche du Journal a planté", data: {} });
    await recordDecision(db(), { messageId: "mc1", channelId: "c1", channelName: "général", guildId: GUILD, authorId: "1", outcome: "replied", content: "cherche", details: { steps: [{ tool: "searchWeb", summary: "", input: { query: "horaires de la piscine" }, output: { refused: "le moteur ne répondait pas." } }] } });
    planned = [];
    profile = [];
    calls = [];
    shown = [];
    paused = false;
    replyCap = 1;
    twin = false;
    const lines: Partial<Record<UnitId, string>> = { 5: "La piscine m'a résisté, je retente demain.", 8: "Le Journal a planté, je regarde pourquoi." };
    script = {
      chair: (_p, n) => (n === 1 ? { say: "On s'y met. Le Mécano, c'est quoi cette erreur ?", next: 8, close: false } : n === 2 ? { say: "L'Éclaireur, et la piscine ?", next: 5, close: false } : { say: "C'est clair, on clôt.", next: null, close: true }),
      turn: (unit) => ({ say: lines[unit] ?? "Rien.", to: null }),
      plan: () => ({ say: "On garde ça simple.", items: [] }),
      reflect: () => reflection([]),
    };
  });
  afterAll(async () => {
    await conn.close();
    await drop();
  });

  it("talks for real: the chief gives the word, a colleague answers, then the plan and what each keeps", async () => {
    const meetings = make();
    let live: UnitId[] = [];
    script.turn = async (unit, prompt) => {
      if (unit === 8) return prompt.includes("On te demande") && prompt.includes("en panne chez toi") ? { say: "Oui, il est tombé au même moment. Je vérifie les deux demain.", to: null } : { say: "La recherche du Journal a planté, je n'ai pas encore la cause.", to: null };
      // Saved as it goes: the site follows it live.
      live = (await last()).who;
      return { say: "Je suis rentré de la piscine sans les horaires. Le Mécano, le moteur était en panne chez toi aussi ?", to: 8 };
    };
    script.chair = (_p, n) =>
      [
        { say: "On s'y met. Le Mécano, le Journal a planté : qu'est-ce qui s'est passé ?", next: 8, close: false },
        { say: "Trouve-la demain, ça m'intéresse. L'Éclaireur, et ces horaires de piscine ?", next: 5, close: false },
      ][n - 1] ?? { say: "Bon. On vérifie le moteur avant de lui faire confiance.", next: null, close: true };
    script.plan = (prompt) => ({
      say: "Le Mécano vérifie tout à 10:00, l'Éclaireur retente la piscine à 11:00.",
      items: [
        { choice: /- (c\d+) ·.*health_check/.exec(prompt)?.[1] ?? null, unit: 8, kind: "health_check", about: null, why: "Le Journal a planté.", at: "10:00" },
        { choice: null, unit: 5, kind: "web_search", about: "horaires de la piscine", why: "Le moteur ne répondait pas.", at: "11h" },
      ],
    });
    script.reflect = (unit) => (unit === 5 ? reflection([{ kind: "method", content: "Si le moteur ne répond pas, je le dis et je retente.", fact: "f1", expects: "moins de sorties sans résultat" }, { kind: "self", content: "Je me méfie des piscines." }]) : reflection([{ kind: "memory", content: "L'Éclaireur m'a demandé si le moteur était en panne." }]));

    const held = await meetings.hold(null);
    // Not two at once.
    expect(await meetings.hold("1")).toEqual({ ok: false, reason: "l'équipe est déjà en réunion" });
    await meetings.idle();
    const meeting = await last();
    if (process.env.SHOW_MEETING) console.log(meeting.turns.map((t) => `ARCHIVE-${String(t.unit)} : ${t.text}`).join("\n"));
    expect(held).toEqual({ ok: true, meetingId: meeting.id });
    expect(meeting).toMatchObject({ status: "done", calledBy: null, who: [9, 8, 9, 5, 8, 9, 9] });
    expect(live).toEqual([9, 8, 9]);
    expect(shown).toEqual([9, 8, 9, 5, 8, 9, 9]);
    expect(await readBotStateKey(db(), MEETING_KEY)).toEqual({ id: meeting.id, next: null });
    // Only what can be done, and nothing of the private channel.
    const offered = calls.find((c) => c.step === "plan")?.prompt ?? "";
    expect(offered).toContain("#général");
    expect(offered).not.toContain("staff");
    expect(planned).toMatchObject([
      { unit: 8, kind: "health_check", target: {}, origin: "meeting", meetingId: meeting.id, why: "Le Journal a planté." },
      { unit: 5, kind: "web_search", target: { about: "horaires de la piscine" }, origin: "meeting" },
    ]);
    expect(meeting.plan.map((p) => p.kind)).toEqual(["health_check", "web_search"]);
    // Each keeps its own; a method remembers the day it was written.
    expect(await activeUnitNotes(db(), 8)).toMatchObject([{ kind: "memory", meetingId: meeting.id, before: null }]);
    expect((await activeUnitNotes(db(), 5)).map((n) => [n.kind, n.before?.unit ?? null])).toEqual([["method", 5], ["self", null]]);
    expect(profile.map(([u, what]) => [u, what])).toEqual([[8, "bio"], [8, "line"], [5, "bio"], [5, "line"]]);
    // Every model call leads to the meeting, and the Journal says it took place.
    const day = await journalRows(db(), new Date(Date.now() - 60_000), new Date(Date.now() + 60_000));
    expect(new Set(day.usage.map((u) => u.runId))).toEqual(new Set([meeting.id]));
    // One evening meeting an evening, restart included; an admin may still call one.
    expect(await make().hold(null)).toEqual({ ok: false, reason: "la réunion du soir a déjà eu lieu" });
    expect((await meetings.hold("1")).ok).toBe(true);
    await meetings.idle();
  });

  it("changes a unit once a day at most, a second meeting included", async () => {
    let n = 0;
    script.reflect = (unit) => (unit === 5 ? reflection([{ kind: "self", content: `J'aime la pluie ${"beaucoup ".repeat(++n)}.` }, { kind: "memory", content: `On s'est vus ${"encore ".repeat(n)}.` }]) : reflection([]));
    const meetings = make();
    for (let i = 0; i < 2; i++) {
      await meetings.hold("1");
      await meetings.idle();
      calls = calls.filter((c) => c.step !== "chair");
    }
    expect(await activeUnitNotes(db(), 5, "self")).toHaveLength(1);
    expect(await activeUnitNotes(db(), 5, "memory")).toHaveLength(2);
  });

  it("lets the chief press on once everyone spoke, three turns each at most, then closes", async () => {
    script.chair = (prompt) => {
      const next = /ARCHIVE-(\d)/.exec(prompt.slice(prompt.indexOf("Ont déjà parlé")))?.[1];
      return prompt.includes("C'est le moment de clore") ? { say: "Stop.", next: null, close: true } : { say: "Et la cause ?", next: Number(next), close: false };
    };
    script.turn = () => ({ say: "Je creuse.", to: null });
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    const { who, text } = await last();
    const times = Map.groupBy(who.filter((u) => u !== 9), (u) => u);
    expect([...times.values()].map((l) => l.length)).toEqual(Array.from({ length: 8 }, () => 3));
    expect(text.at(-2)).toBe("Stop.");
  });

  it("goes on with the reply cap spent, on free models only", async () => {
    replyCap = 0;
    const meetings = make();
    expect((await meetings.hold(null)).ok).toBe(true);
    await meetings.idle();
    expect(await last()).toMatchObject({ status: "done", who: [9, 8, 9, 5, 9, 9] });
  });

  it("doesn't let the chief close before those who have something spoke", async () => {
    script.chair = (_p, n) => (n === 1 ? { say: "Le Mécano, à toi.", next: 8, close: false } : { say: "Fini.", next: null, close: true });
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    expect((await last()).who).toEqual([9, 8, 5, 9, 9]);
  });

  it("goes on in order without its chief, and without a unit whose model fails", async () => {
    script.chair = () => null;
    script.plan = () => null;
    script.turn = (unit) => (unit === 5 ? null : { say: "Le Journal a planté.", to: null });
    const meetings = make();
    await meetings.hold(null);
    await meetings.idle();
    const meeting = await last();
    expect(meeting).toMatchObject({ status: "done", plan: [], who: [9, 8, 9, 9] });
    expect(meeting.text.at(-1)).toContain("chacun reprend son travail habituel");
    // The one who said nothing keeps nothing.
    expect([...new Set(calls.filter((c) => c.step === "reflect").map((c) => c.unit))]).toEqual([8]);
  });

  it("says so when no one could speak", async () => {
    script.turn = () => null;
    const meetings = make();
    await meetings.hold(null);
    await meetings.idle();
    const meeting = await last();
    expect(meeting.status).toBe("stopped");
    expect(meeting.text.at(-1)).toContain("Personne n'a pu parler");
    expect(planned).toEqual([]);
  });

  it("stops when everything is paused", async () => {
    script.turn = () => {
      paused = true;
      return { say: "Je regarde ça.", to: null };
    };
    const meetings = make();
    await meetings.hold(null);
    await meetings.idle();
    expect(calls.map((c) => c.step)).toEqual(["chair", "turn"]);
    expect((await last()).status).toBe("stopped");
    expect(await meetings.hold("1")).toEqual({ ok: false, reason: "tout est en pause" });
  });

  it("refuses a search about a member, and doesn't announce it", async () => {
    script.plan = () => ({ say: "L'Éclaireur cherche Lou demain.", items: [{ choice: null, unit: 5, kind: "web_search", about: "lou instagram", why: "Pour voir.", at: "now" }] });
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    expect(planned).toEqual([]);
    const { text, who } = await last();
    expect(text.some((t) => t.includes("cherche Lou"))).toBe(false);
    expect(who.at(-1)).toBe(5);
    expect(text.at(-1)).toContain("on ne cherche jamais un membre sur le web");
  });

  it("closes what a restart cut short", async () => {
    script.turn = () => new Promise(() => undefined);
    const held = await make().hold("1");
    while (!calls.some((c) => c.step === "turn")) await new Promise((r) => setTimeout(r, 10));
    calls = [];
    expect(await readBotStateKey(db(), MEETING_KEY)).toMatchObject({ next: 8 });
    const again = make();
    await vi.waitFor(async () => {
      expect(await readBotStateKey(db(), MEETING_KEY)).toMatchObject({ next: null });
    });
    script.turn = () => ({ say: "Je regarde ça.", to: null });
    expect((await again.hold("1")).ok).toBe(true);
    await again.idle();
    const meetings = await listMeetings(db(), 5);
    expect(meetings.map((m) => m.status)).toEqual(["done", "stopped"]);
    expect(meetings[1]?.id).toBe(held.ok ? held.meetingId : null);
  });

  it("doesn't open for a day without anything to tell", async () => {
    await empty();
    expect(await make().hold(null)).toEqual({ ok: false, reason: "personne n'a rien à raconter aujourd'hui" });
    expect(await listMeetings(db(), 1)).toEqual([]);
  });

  it("tells a unit how long its self has stood still", async () => {
    await writeUnitNote(db(), { unit: 5, kind: "self", content: "J'aime la pluie.", reason: "r" });
    await conn.client`update unit_notes set created_at = now() - interval '9 days'`;
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    expect(calls.find((c) => c.step === "reflect" && c.unit === 5)?.prompt).toContain("depuis 9 jours");
    expect(calls.find((c) => c.step === "reflect" && c.unit === 8)?.prompt).not.toContain("Rien n'a bougé");
  });

  it("keeps nothing of someone who leaves the archive during the meeting", async () => {
    await upsertMember(db(), { id: "2", username: "zelie", displayName: "Zélie", isBot: false, isKnownAiBot: false });
    script.turn = async (unit) => {
      if (unit === 8) return { say: "Zélie m'a dit que le Journal avait planté.", to: null };
      // The turn being written when they leave still names them.
      await forgetMember(db(), "2");
      return { say: "Zelie cherchait la piscine, et moi aussi.", to: null };
    };
    script.plan = () => ({ say: "On rappelle Zélie.", items: [{ choice: null, unit: 5, kind: "talk", about: "la piscine de Zélie", why: "Elle attend.", at: "now" }] });
    script.reflect = () => reflection([{ kind: "memory", content: "Zélie m'a fait rire." }, { kind: "memory", content: "La piscine ferme tôt." }]);
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    const meeting = await last();
    expect(meeting.status).toBe("done");
    expect(JSON.stringify(meeting)).not.toMatch(/z[ée]lie/i);
    expect(planned).toEqual([]);
    expect(calls.filter((c) => c.step === "plan" || c.step === "reflect").some((c) => /z[ée]lie/i.test(c.prompt))).toBe(false);
    expect((await activeUnitNotes(db())).map((n) => n.content)).toEqual(["La piscine ferme tôt.", "La piscine ferme tôt."]);
    const [kept] = await conn.client<{ n: number }[]>`select count(*)::int as n from ai_exchanges where (request::text || steps::text) ~* 'z(é|e)lie'`;
    expect(kept?.n).toBe(0);
  });

  it("doesn't bring back what they said, quoted without their name", async () => {
    await upsertMember(db(), { id: "2", username: "zelie", displayName: "Zélie", isBot: false, isKnownAiBot: false });
    await conn.client`insert into feedback (author_id, content) values ('2', 'tu parles comme un vieux grille-pain')`;
    script.turn = async (unit) => {
      if (unit === 8) return { say: "On m'a dit : tu parles comme un vieux grille-pain.", to: null };
      await forgetMember(db(), "2");
      return { say: "La piscine m'a résisté.", to: null };
    };
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    const { text } = await last();
    expect(text.join(" ")).toContain("La piscine m'a résisté.");
    expect(text.join(" ")).not.toContain("grille-pain");
    expect(calls.findLast((c) => c.step === "chair")?.prompt).not.toContain("grille-pain");
  });

  it("saves with the next turn one the database missed", async () => {
    script.turn = (unit) => {
      if (unit === 8) refused.add("appendTurns");
      else refused.clear();
      return { say: unit === 8 ? "Le Journal a planté." : "La piscine m'a résisté.", to: null };
    };
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    expect((await last()).who).toEqual([9, 8, 9, 5, 9, 9]);
  });

  it("clears what was written after they left, too", async () => {
    await upsertMember(db(), { id: "2", username: "zelie", displayName: "Zélie", isBot: false, isKnownAiBot: false });
    // The last reflection is under way: nothing of it can be checked before it answers.
    script.reflect = async (unit) => {
      if (unit === 5) await forgetMember(db(), "2");
      return reflection([{ kind: "memory", content: unit === 5 ? "Zélie nage bien." : "Le moteur tient." }]);
    };
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    expect((await activeUnitNotes(db())).map((n) => n.content)).toEqual(["Le moteur tient."]);
  });

  it("doesn't save nor announce a task that already waits", async () => {
    twin = true;
    script.plan = () => ({ say: "L'Éclaireur retente la piscine.", items: [{ choice: null, unit: 5, kind: "web_search", about: "horaires de la piscine", why: "Pas de réponse.", at: "now" }] });
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    const meeting = await last();
    expect(planned).toHaveLength(1);
    expect(meeting.plan).toEqual([]);
    expect(meeting.text.at(-1)).toContain("Pas de plan particulier");
  });

  it("is over even when its end couldn't be saved, and done when only the Journal failed", async () => {
    script.plan = () => {
      refused.add("saveMeeting");
      return { say: "On garde ça simple.", items: [] };
    };
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    expect((await last()).status).toBe("running");
    refused.clear();
    script.plan = () => {
      refused.add("recordEvent");
      return { say: "On garde ça simple.", items: [] };
    };
    calls = [];
    await meetings.hold("1");
    await meetings.idle();
    expect((await listMeetings(db(), 2)).map((m) => m.status)).toEqual(["done", "stopped"]);
    expect(calls.filter((c) => c.step === "reflect")).toHaveLength(2);
  });

  it("keeps an accepted method until an admin says yes to what replaces it, one proposal at a time", async () => {
    // 2 has something to tell: a reading that failed.
    const accepted = await writeUnitNote(db(), { unit: 2, kind: "method", content: "Je note les surnoms.", reason: "r" });
    if (!accepted.ok) throw new Error(accepted.reason);
    await decideUnitNote(db(), accepted.note.id, "accept", "1");
    await conn.client`update unit_notes set created_at = now() - interval '3 days', decided_at = now() - interval '3 days'`;
    script.chair = (_p, n) => (n === 1 ? { say: "Le Greffier, à toi.", next: 2, close: false } : { say: "Fini.", next: null, close: true });
    script.reflect = (unit) => (unit === 2 ? reflection([], ["n1"]) : reflection([]));
    const meetings = make();
    await meetings.hold("1");
    await meetings.idle();
    expect(await activeUnitNotes(db(), 2, "method")).toMatchObject([{ content: "Je note les surnoms." }]);

    await writeUnitNote(db(), { unit: 2, kind: "method", content: "Je ne note plus les surnoms.", reason: "r", replaces: accepted.note.id });
    await conn.client`update unit_notes set created_at = now() - interval '2 days' where status = 'proposed'`;
    script.reflect = (unit) => (unit === 2 ? reflection([{ kind: "method", content: "Je demande avant.", fact: "f1", expects: "moins de corrections", replaces: "n1" }]) : reflection([]));
    calls = [];
    await meetings.hold("1");
    await meetings.idle();
    expect(calls.find((c) => c.step === "reflect" && c.unit === 2)?.prompt).toContain("Je ne note plus les surnoms.");
    const [waiting] = await conn.client<{ n: number }[]>`select count(*)::int as n from unit_notes where status = 'proposed'`;
    expect(waiting?.n).toBe(1);
  });
});
