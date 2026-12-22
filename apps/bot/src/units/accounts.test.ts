import { UNIT_IDS, type UnitJob } from "@archive-9/core";
import { createDb, readBotStateKey } from "@archive-9/db";
import { createTestDatabase } from "@archive-9/db/test-utils";
import { GatewayIntentBits, Routes } from "discord.js";
import { pino } from "pino";
import { describe, expect, it } from "vitest";
import { unitAvatarPng, unitBannerPng } from "../discord/avatar.ts";
import { BIO_MAX, lightClient, STATUS_MAX, statusText, unitBio, UnitAccounts, unitMayCall, type StatusContext } from "./accounts.ts";

const url = process.env.TEST_DATABASE_URL;

const CHANNEL = "400000000000000001";
const MESSAGE = "400000000000000002";
const GUILD = "400000000000000003";
const USER = "400000000000000004";

describe("a unit's account", () => {
  it("may only connect, dress up, speak, react and show it types", () => {
    const yes: [string, string][] = [
      ["GET", Routes.gatewayBot()],
      ["PATCH", Routes.user()],
      ["PATCH", Routes.currentApplication()],
      ["POST", Routes.channelMessages(CHANNEL)],
      ["POST", Routes.channelTyping(CHANNEL)],
      ["PUT", Routes.channelMessageOwnReaction(CHANNEL, MESSAGE, encodeURIComponent("🫡"))],
    ];
    for (const [method, route] of yes) expect(unitMayCall(method, route), `${method} ${route}`).toBe(true);
    const no: [string, string][] = [
      ["DELETE", Routes.channelMessage(CHANNEL, MESSAGE)],
      ["PATCH", Routes.channelMessage(CHANNEL, MESSAGE)],
      ["GET", Routes.channelMessages(CHANNEL)],
      ["PATCH", Routes.channel(CHANNEL)],
      ["DELETE", Routes.channel(CHANNEL)],
      ["POST", Routes.guildChannels(GUILD)],
      ["PUT", Routes.guildBan(GUILD, USER)],
      ["DELETE", Routes.guildMember(GUILD, USER)],
      ["PATCH", Routes.guildMember(GUILD, USER)],
      ["PUT", Routes.guildMemberRole(GUILD, USER, CHANNEL)],
      ["PUT", Routes.channelPermission(CHANNEL, USER)],
      ["POST", Routes.guildRoles(GUILD)],
      ["POST", Routes.channelWebhooks(CHANNEL)],
      // No DM: opening one is a call of its own.
      ["POST", Routes.userChannels()],
    ];
    for (const [method, route] of no) expect(unitMayCall(method, route), `${method} ${route}`).toBe(false);
  });

  it("stops anything else before it leaves, on every client", async () => {
    for (const unit of UNIT_IDS) {
      const client = lightClient(unit);
      await expect(client.rest.put(Routes.guildBan(GUILD, USER)), `ARCHIVE-${String(unit)}`).rejects.toThrow(/a unit may not call PUT/);
      await expect(client.rest.delete(Routes.channel(CHANNEL))).rejects.toThrow(/may not call DELETE/);
      await client.destroy();
    }
  });

  it("keeps the server and its channels, not its members, even before it knows itself", async () => {
    const client = lightClient(5);
    const members = [1, 2, 3].map((i) => ({ user: { id: `${USER}${String(i)}`, username: `u${String(i)}`, discriminator: "0", avatar: null }, roles: [], joined_at: "2024-01-01T00:00:00Z", deaf: false, mute: false, flags: 0 }));
    const payload = { id: GUILD, name: "s", owner_id: USER, roles: [], emojis: [], stickers: [], features: [], channels: [{ id: CHANNEL, type: 0, name: "labo", position: 0, permission_overwrites: [] }], members, threads: [], presences: [], voice_states: [], stage_instances: [], guild_scheduled_events: [] };
    (client.guilds as unknown as { _add: (data: unknown) => void })._add(payload);
    expect(client.guilds.cache.get(GUILD)?.channels.cache.size).toBe(1);
    expect(client.guilds.cache.get(GUILD)?.members.cache.size).toBeLessThanOrEqual(1);
    await client.destroy();
  });

  it("asks for no privileged intent, and voice only for 7", async () => {
    for (const unit of UNIT_IDS) {
      const client = lightClient(unit);
      const { intents } = client.options;
      for (const bit of [GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildPresences, GatewayIntentBits.GuildMessages, GatewayIntentBits.DirectMessages]) expect(intents.has(bit)).toBe(false);
      expect(intents.has(GatewayIntentBits.GuildVoiceStates)).toBe(unit === 7);
      await client.destroy();
    }
  });

  it("has a bio that fits Discord's 400 characters, and pictures at the right size", () => {
    for (const unit of UNIT_IDS) expect(unitBio(unit, "https://archives.example.org").length).toBeLessThanOrEqual(400);
    // The size in a PNG's header.
    const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];
    expect(size(unitAvatarPng(3))).toEqual([528, 528]);
    expect(size(unitBannerPng(3))).toEqual([1360, 480]);
  });

  it("keeps its own words in the bio while they fit, with the site's page", () => {
    const site = "https://archives.example.org/";
    expect(unitBio(3, site, "Je range, ça m'apaise.")).toBe("Je range, ça m'apaise.\nhttps://archives.example.org/equipe");
    expect(unitBio(3, null, "Je range.")).toBe("Je range.");
    expect(unitBio(3, site, "a".repeat(BIO_MAX))).toBe(unitBio(3, site));
  });
});

describe("what a status says", () => {
  const names = { memberName: (id: string) => (id === "1" ? "Lou" : null), channelName: (id: string) => (id === "c1" ? "général" : null) };
  const job = (over: Partial<UnitJob>): UnitJob => ({ unit: 3, kind: "tidy", since: "", ...over });
  const at = (over: Partial<StatusContext>): StatusContext => ({ jobs: [], held: [], last: null, line: null, ...names, ...over });

  it("tells the work under way", () => {
    expect(statusText("work", at({ jobs: [job({ memberId: "1", index: 3, of: 12 })], line: "Se repose." }))).toBe("range le dossier de Lou, 3 sur 12");
    expect(statusText("work", at({ held: [{ kind: "read", channelIds: ["c1"] }] }))).toBe("lit #général");
    expect(statusText("work", at({ jobs: [job({ kind: "search" })] }))).toBe("cherche sur le web");
    expect(statusText("work", at({ held: [{ kind: "voice" }] }))).toBe("en vocal");
    // The meeting lasts: the work done meanwhile says more.
    expect(statusText("work", at({ held: [{ kind: "meeting" }, { kind: "read", channelIds: ["c1"] }] }))).toBe("lit #général");
  });

  it("never tells a private channel or a DM, nor who was there", () => {
    expect(statusText("work", at({ jobs: [job({ kind: "reply", guildId: "g", channelId: "c1", memberId: "1" })] }))).toBe("répond à Lou dans #général");
    expect(statusText("work", at({ jobs: [job({ kind: "reply", guildId: "g", channelId: "staff", memberId: "1" })] }))).toBe("répond à quelqu'un");
    expect(statusText("work", at({ jobs: [job({ kind: "reply", guildId: null, channelId: "c1", memberId: "1" })] }))).toBe("répond à quelqu'un");
    expect(statusText("work", at({ held: [{ kind: "read", channelIds: ["staff"] }] }))).toBe("lit des conversations");
  });

  it("rests with its own line, else its last work, whole or not at all", () => {
    const last = job({ memberId: "1" });
    expect(statusText("free", at({ line: "Se repose.", last }))).toBe("Se repose.");
    expect(statusText("free", at({ last }))).toBe("a rangé le dossier de Lou");
    expect(statusText("free", at({}))).toBeNull();
    const long = { ...at({ jobs: [job({ kind: "triage", guildId: "g", channelId: "c1" })] }), channelName: () => "x".repeat(STATUS_MAX) };
    expect(statusText("work", long)).toBe("trie un message");
  });
});

describe.skipIf(!url)("what a unit wrote about itself", () => {
  it("is still there after a restart, the lines that don't fit left out", async () => {
    const test = await createTestDatabase(url ?? "");
    const conn = createDb(test.url, { max: 2 });
    const make = () => new UnitAccounts({ db: conn.db, log: pino({ level: "silent" }), tokens: new Map(), guildId: GUILD, siteUrl: null });
    const accounts = make();
    await accounts.setBio(3, "Je range.");
    await accounts.setLine(3, "Se repose.");
    await accounts.setLine(3, "a".repeat(STATUS_MAX + 1));
    expect(accounts.line(3)).toBe("Se repose.");
    // Writing one keeps the other, in a bot that just started too.
    await make().setLine(3, "Compte les cartons.");
    expect(await readBotStateKey(conn.db, "unit_self_3")).toEqual({ bio: "Je range.", line: "Compte les cartons." });
    // Whoever leaves goes from what it says of itself, and only them.
    const last = make();
    await last.setBio(4, "Je pense à Lou.");
    await last.setLine(4, "Regarde la mer.");
    await last.setLine(3, "Range chez LOU.");
    await last.forget(["lou", null, "a"]);
    expect(await readBotStateKey(conn.db, "unit_self_3")).toEqual({ bio: "Je range.", line: null });
    expect(await readBotStateKey(conn.db, "unit_self_4")).toEqual({ bio: null, line: "Regarde la mer." });
    await conn.close();
    await test.drop();
  });
});
