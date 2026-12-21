import { UNIT_IDS } from "@archive-9/core";
import { GatewayIntentBits, Routes } from "discord.js";
import { describe, expect, it } from "vitest";
import { unitAvatarPng, unitBannerPng } from "../discord/avatar.ts";
import { lightClient, unitBio, unitMayCall } from "./accounts.ts";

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
    expect(size(unitBannerPng(3))).toEqual([960, 384]);
  });
});
