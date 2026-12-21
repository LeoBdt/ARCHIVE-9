import { createDb, ensureScreenRole, SCREEN_DB_ROLE } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { fold, readSnapshot, readSource, readUpdate, withTotals, type Item } from "./feed.ts";

const url = process.env.TEST_DATABASE_URL;
const MIRA = "100000000000000001";
const GONE = "100000000000000002";
const SECRET = "100000000000000003";
const PASSWORD = "screenpassword123456";

describe("fold", () => {
  const at = (min: number) => new Date(Date.UTC(2026, 10, 28, 20, min));
  const tidy = (min: number, op: "merge" | "delete" | "move"): Item => ({
    id: `t${min}${op}`,
    at: at(min),
    // A merge here folds 2 fragments into the kept one.
    event: { kind: "tidy", at: at(min).toISOString(), removed: op === "merge" ? 2 : op === "delete" ? 1 : 0, moved: op === "move" ? 1 : 0, rewritten: 0, drawers: 0, members: [] },
  });

  it("makes one tidy out of an evening's operations, and keeps a later one apart", () => {
    const out = fold([tidy(2, "delete"), tidy(0, "merge"), tidy(1, "move"), tidy(40, "delete")]);
    expect(out.map((i) => i.event)).toMatchObject([
      { kind: "tidy", removed: 3, moved: 1 },
      { kind: "tidy", removed: 1, moved: 0 },
    ]);
  });

  it("names whose dossiers a tidy went through, each once", () => {
    const named = (min: number, who: string): Item => ({ ...tidy(min, "move"), id: `n${String(min)}`, event: { ...tidy(min, "move").event, members: [who] } as Item["event"] });
    const [one] = fold([named(0, "Mira"), named(1, "Kael"), named(2, "Mira")]);
    expect(one?.event).toMatchObject({ kind: "tidy", moved: 3, members: ["Mira", "Kael"] });
  });

  it("makes one event of an analysis, with who got their first fragment", () => {
    const card = (member: string, ref: string) => ({ member, category: "Jeux", ref });
    const frag = (sec: number, member: string, first: boolean): Item => {
      const at = new Date(Date.UTC(2026, 10, 28, 20, 0, sec));
      const c = card(member, `R${String(sec)}`);
      return { id: `f${String(sec)}`, at, event: { kind: "fragment", at: at.toISOString(), ...c, count: 1, items: [c], firsts: first ? [c] : [] } };
    };
    const out = fold([frag(2, "Kael", true), frag(0, "Mira", false), frag(1, "Kael", true), frag(90, "Nox", false)]);
    expect(out).toHaveLength(2);
    expect(out[0]?.event).toMatchObject({ kind: "fragment", member: "Kael", ref: "R2", count: 3, firsts: [{ member: "Kael" }] });
    expect(out[0]?.event.kind === "fragment" && out[0].event.items.map((i) => i.ref)).toEqual(["R0", "R1", "R2"]);
    expect(out[1]?.event).toMatchObject({ member: "Nox", count: 1 });
  });

  it("puts the count right after on the newest event of each counted kind", () => {
    const counts = { fragments: 50, relations: 10, skills: 5, messages: 0, repliesToday: 100, costToday: 0, coreVersions: 10 };
    const frag = (id: string, min: number): Item => {
      const c = { member: "Mira", category: "Jeux", ref: id };
      return { id, at: at(min), event: { kind: "fragment", at: at(min).toISOString(), ...c, count: 1, items: [c], firsts: [] } };
    };
    const items = withTotals([frag("a", 0), frag("b", 5), { id: "r", at: at(6), event: { kind: "release", at: at(6).toISOString(), target: "site", label: "1.4", previous: null } }], counts);
    expect(items.map((i) => (i.event as { total?: number }).total)).toEqual([undefined, 50, undefined]);
  });

  it("tells a run of fallbacks once", () => {
    const fb = (min: number): Item => ({ id: `f${min}`, at: at(min), event: { kind: "fallback", at: at(min).toISOString() } });
    expect(fold([fb(0), fb(1), fb(3), fb(20)])).toHaveLength(2);
  });
});

describe.skipIf(!url)("screen feed", () => {
  let owner: ReturnType<typeof createDb>;
  let screen: ReturnType<typeof createDb>;
  let drop: () => Promise<void>;
  const since = new Date(Date.now() - 3600_000);

  beforeAll(async () => {
    const test = await createTestDatabase(url ?? "");
    drop = test.drop;
    owner = createDb(test.url, { max: 2 });
    const sql = owner.client;
    await sql`insert into members (id, username, display_name, avatar, opted_out_at) values
      (${MIRA}, 'mira', 'Mira', 'abc', null), (${GONE}, 'gone', null, 'def', now()), (${SECRET}, 'secret', null, null, null)`;
    await sql`insert into messages (id, guild_id, channel_id, author_id, content, created_at) values
      ('m-guild', 'g', 'c', ${MIRA}, 'je joue de la basse', now()),
      ('m-dm', null, 'dm', ${SECRET}, 'un secret', now()),
      ('m-gone', 'g', 'c', ${GONE}, 'au revoir', now())`;
    const fact = (member: string, source: string, content: string) =>
      sql`insert into profile_facts (member_id, category, content, confidence, nature, source_message_ids)
        values (${member}, 'tastes', ${content}, 0.9, 'fact', ${[source]}) returning id`;
    await fact(MIRA, "m-guild", "joue de la basse");
    await fact(SECRET, "m-dm", "un secret");
    await fact(GONE, "m-gone", "part");
    // A rewrite: the old version points at the new one, which is not news.
    const [oldRow] = await fact(MIRA, "m-guild", "aime la musique");
    const [newRow] = await fact(MIRA, "m-guild", "aime beaucoup la musique");
    await sql`update profile_facts set superseded_by = ${String(newRow?.id)} where id = ${String(oldRow?.id)}`;
    await sql`insert into relationships (member_id, affinity) values (${MIRA}, 21)`;
    await sql`insert into relationship_events (member_id, affinity_delta, trust_delta, reason) values (${MIRA}, 3, 0, 'gentille')`;
    await sql`insert into decisions (message_id, channel_id, channel_name, guild_id, author_id, outcome) values
      ('m-guild', 'c', 'général', 'g', ${MIRA}, 'replied'),
      ('m-dm', 'dm', null, null, ${SECRET}, 'replied')`;
    await sql`insert into ai_usage (run_id, task, provider, model, fallback_reason, duration_ms, status, cost_usd)
      values (gen_random_uuid(), 'reply', 'groq', 'gpt-oss', 'rate limited', 900, 'ok', 0.002),
        (gen_random_uuid(), 'reply', 'groq', 'gpt-oss', 'claude budget_spent', 900, 'ok', 0)`;
    await sql`insert into members (id, username, display_name, is_bot, joined_at) values
      ('100000000000000004', 'june', 'June', false, now()), ('100000000000000005', 'robot', null, true, now())`;

    await ensureScreenRole(sql, PASSWORD);
    const screenUrl = new URL(test.url);
    screenUrl.username = SCREEN_DB_ROLE;
    screenUrl.password = PASSWORD;
    screen = createDb(screenUrl.toString(), { max: 2 });
  });

  afterAll(async () => {
    await screen.close();
    await owner.close();
    await drop();
  });

  it("can't read what was said, nor write anything", async () => {
    await expect(screen.client`select content from messages`).rejects.toThrow(/permission denied/);
    await expect(screen.client`select content from profile_facts`).rejects.toThrow(/permission denied/);
    await expect(screen.client`select * from settings`).rejects.toThrow(/permission denied/);
    await expect(screen.client`select value from screen_budgets`).resolves.toEqual([]);
    await expect(screen.client`insert into members (id, username) values ('1', 'x')`).rejects.toThrow(/permission denied/);
  });

  it("tells new fragments, but not one from a DM, an opted-out member or a new version", async () => {
    const items = await readSource(screen.client, "fragments", since);
    expect(items.map((i) => i.event)).toEqual([expect.objectContaining({ kind: "fragment", member: "Mira", category: "Goûts", count: 1 })]);
    // Her very first fragment: her dossier opens.
    expect(items[0]?.event).toMatchObject({ firsts: [{ member: "Mira" }] });
  });

  it("tells who just joined, not a bot", async () => {
    const joined = await readSource(screen.client, "members", since);
    expect(joined.map((i) => i.event)).toEqual([expect.objectContaining({ kind: "member", member: "June" })]);
  });

  it("tells the budget at 80 % and when it is spent, not below", async () => {
    const level = async (budget: number) => (await readSource(screen.client, "budget", since, 1, { budget }))[0]?.event;
    expect(await level(1)).toBeUndefined();
    expect(await level(0.0024)).toMatchObject({ kind: "budget", level: 80 });
    expect(await level(0.002)).toMatchObject({ kind: "budget", level: 100, spent: 0.002 });
  });

  it("takes the budget the bot applies when none is given", async () => {
    expect(await readSource(screen.client, "budget", since, 1)).toEqual([]);
    await owner.client`insert into settings (key, value) values ('budgets_in_force', ${JSON.stringify({ reply: 0.002, triage: 1, analysis: 1, vision: 1, voice: 1 })}::jsonb)`;
    expect((await readSource(screen.client, "budget", since, 1))[0]?.event).toMatchObject({ kind: "budget", level: 100, limit: 0.002 });
  });

  it("tells replies on the server only, and the fallback", async () => {
    const replies = await readSource(screen.client, "replies", since);
    expect(replies.map((i) => i.event)).toEqual([expect.objectContaining({ kind: "reply", member: "Mira", channel: "général" })]);
    await owner.client`insert into decisions (message_id, channel_id, channel_name, guild_id, author_id, outcome) values ('voice:1', 'v', '🔊 Salon', 'g', ${MIRA}, 'replied')`;
    const welcomes = await readSource(screen.client, "replies", since);
    expect(welcomes[0]?.event).toEqual(expect.objectContaining({ kind: "reply", member: "Mira", channel: "Salon", voice: true }));
    expect(welcomes[1]?.event).not.toHaveProperty("voice");
    await owner.client`delete from decisions where message_id = 'voice:1'`;
    expect(await readSource(screen.client, "fallbacks", since)).toHaveLength(1);
    const relations = await readSource(screen.client, "relations", since);
    expect(relations[0]?.event).toMatchObject({ kind: "relation", delta: 3, affinity: 21 });
  });

  it("updates a view left by an older bot: the role is ensured at every start", async () => {
    // As an older bot left it, without member_id.
    await owner.client.unsafe("drop view screen_tidy");
    await owner.client.unsafe("create view screen_tidy as select id, op, status, created_at, decided_at, 0 as merged from fact_operations");
    await expect(ensureScreenRole(owner.client, PASSWORD)).resolves.toBeUndefined();
  });

  it("counts a tidy like the journal: a merge of 3 takes 2 away, never shows the text", async () => {
    await owner.client`insert into fact_operations (member_id, op, status, reason, details, run) values
      (${MIRA}, 'merge', 'done', 'doublons', ${JSON.stringify({ merged: [{ id: "a", ref: "AAAAAA", content: "secret" }, { id: "b", ref: "BBBBBB", content: "secret" }] })}::jsonb, 'nightly'),
      (${MIRA}, 'delete', 'done', 'vide', '{}'::jsonb, 'nightly'),
      (${MIRA}, 'move', 'done', 'mieux là', '{}'::jsonb, 'nightly'),
      (${MIRA}, 'rewrite', 'done', 'plus clair', '{}'::jsonb, 'nightly'),
      (${MIRA}, 'delete', 'planned', 'en attente', '{}'::jsonb, 'nightly')`;
    await expect(screen.client`select details from fact_operations`).rejects.toThrow(/permission denied/);
    const [tidy] = fold(await readSource(screen.client, "tidy", since));
    expect(tidy?.event).toMatchObject({ kind: "tidy", removed: 3, moved: 1, rewritten: 1, drawers: 0, members: ["Mira"] });
    await owner.client`delete from fact_operations`;
  });

  it("counts what anyone can see", async () => {
    const snap = await readSnapshot(screen.client, "Europe/Paris");
    expect(snap.counts).toMatchObject({ fragments: 3, relations: 1, messages: 2, repliesToday: 2, coreVersions: 0 });
    expect(snap.counts.costToday).toBeCloseTo(0.002);
    expect(snap.hours).toHaveLength(24);
    expect(snap.recent.length).toBeGreaterThan(0);
  });

  it("draws its links and today's top from who and where, never a DM nor an opted-out member", async () => {
    const snap = await readSnapshot(screen.client, "Europe/Paris");
    expect(snap.links).toMatchObject({ close: 1, neutral: 0, tense: 0, people: [{ member: "Mira", affinity: 21 }], others: [], last: { member: "Mira", delta: 3 } });
    expect(snap.top).toEqual({ talkers: [{ member: "Mira", count: 1 }], channels: [{ name: "général", count: 2 }], repliedTo: { member: "Mira", count: 1 } });
    // Her picture; not the one of a member who left.
    expect(snap.faces).toEqual({ Mira: `https://cdn.discordapp.com/avatars/${MIRA}/abc.png?size=32` });
  });

  it("serves the snapshot, and plays made-up events only in development", async () => {
    const watcher = { subscribe: () => () => undefined, publish: () => undefined };
    const snapshot = () => readSnapshot(screen.client, "Europe/Paris");
    const machine = () => ({ cpu: 12, memory: null, disk: null, temperature: null, uptime: 60, load: 0.2, history: [12], services: [] });
    const prod = createApp({ snapshot, machine, watcher, clientDir: null, build: "test", dev: false });
    expect((await prod.request("/api/snapshot")).status).toBe(200);
    expect(await (await prod.request("/api/machine")).json()).toMatchObject({ cpu: 12, uptime: 60 });
    expect((await prod.request("/api/dev/skill", { method: "POST" })).status).toBe(404);
    const dev = createApp({ snapshot, machine, watcher, clientDir: null, build: "test", dev: true });
    expect((await dev.request("/api/dev/skill", { method: "POST" })).status).toBe(200);
    expect((await dev.request("/api/dev/nope", { method: "POST" })).status).toBe(400);
  });

  it("follows a deployment step by step, then its new version with three lines for the screen", async () => {
    const sha = "0101010101010101010101010101010101010101";
    expect(await readUpdate(screen.client)).toBeNull();
    await owner.client`insert into deploy_steps (sha, step, created_at) values
      (${sha}, 'pulled', now() - interval '20 seconds'), (${sha}, 'restarting', now() - interval '10 seconds')`;
    const steps = await readSource(screen.client, "deploys", since);
    expect(steps.map((i) => i.event)).toEqual([
      expect.objectContaining({ kind: "deploy", sha, step: "restarting", name: "Kaliro" }),
      expect.objectContaining({ kind: "deploy", sha, step: "pulled", name: "Kaliro" }),
    ]);
    expect(await readUpdate(screen.client)).toMatchObject({ sha, name: "Kaliro", steps: [{ step: "pulled" }, { step: "restarting" }], release: null });

    const lines = ["IL RETIENT MIEUX LES PRÉNOMS", "SES COÛTS SONT PLUS CLAIRS"];
    await owner.client`insert into releases (kind, label, sha, screen_lines) values ('core', 'Kaliro', ${sha}, ${JSON.stringify(lines)}::jsonb)`;
    const [release] = await readSource(screen.client, "releases", since);
    expect(release?.event).toMatchObject({ kind: "release", target: "core", label: "Kaliro", sha, lines });
    expect(await readUpdate(screen.client)).toMatchObject({ sha, release: { sha, label: "Kaliro", previous: null, lines } });
    // The snapshot carries it, for a page the new version reloads.
    expect((await readSnapshot(screen.client, "Europe/Paris")).update).toMatchObject({ sha, release: { label: "Kaliro" } });

    // Only the host writes steps, and only the four it knows.
    await expect(screen.client`insert into deploy_steps (sha, step) values ('x', 'up')`).rejects.toThrow(/permission denied/);
    await expect(owner.client`insert into deploy_steps (sha, step) values ('x', 'maybe')`).rejects.toThrow(/deploy_steps_step_check/);
  });
});
