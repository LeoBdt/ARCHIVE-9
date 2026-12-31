import { ChannelType, Collection, PermissionFlagsBits, PermissionsBitField, type Guild } from "discord.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as store from "@archive-9/db";
import { roomsOf, VoiceRooms } from "./rooms.ts";

const LEFT = "forgotten";
vi.mock("@archive-9/db", () => ({
  writeBotState: vi.fn(() => Promise.resolve()),
  optedOutIds: vi.fn((_db: unknown, ids: string[]) => Promise.resolve(new Set(ids.filter((id) => id === "forgotten")))),
}));
const written = vi.mocked(store.writeBotState);

interface Seat {
  id: string;
  channelId: string | null;
  bot?: boolean;
  muted?: boolean;
}
const channel = (id: string, type: ChannelType, open = true) => ({
  id,
  type,
  isVoiceBased: () => type === ChannelType.GuildVoice || type === ChannelType.GuildStageVoice,
  permissionsFor: () => new PermissionsBitField(open ? PermissionFlagsBits.ViewChannel : 0n),
});
const CHANNELS = [channel("20", ChannelType.GuildStageVoice), channel("10", ChannelType.GuildVoice), channel("30", ChannelType.GuildText), channel("40", ChannelType.GuildVoice, false)];
const guild = (seats: Seat[]) =>
  ({
    roles: { everyone: {} },
    channels: { cache: new Collection(CHANNELS.map((c) => [c.id, c])) },
    voiceStates: { cache: new Collection(seats.map((s) => [s.id, { ...s, member: { user: { bot: s.bot === true } } }])) },
  }) as unknown as Guild;

const db = Object.create(null) as store.Database;
const rooms = () => new VoiceRooms(db, { warn: vi.fn() });
const said = () => written.mock.calls.map(([, key, value]) => [key, (value as { rooms: unknown }).rooms]);
afterEach(() => {
  written.mockClear();
});

describe("who is in voice", () => {
  it("lists the public voice channels, stages and empty ones too, and no bot", () => {
    expect(roomsOf(guild([{ id: "b", channelId: "10" }, { id: "a", channelId: "10" }, { id: "bot", channelId: "10", bot: true }, { id: "gone", channelId: null }, { id: "c", channelId: "20" }, { id: "hidden", channelId: "40" }]))).toEqual([
      { channelId: "10", members: ["a", "b"] },
      { channelId: "20", members: ["c"] },
    ]);
  });

  it("writes when someone comes or leaves, never when nothing changes nor for a private channel", async () => {
    const voice = rooms();
    await voice.publish(guild([{ id: "a", channelId: "10" }]));
    await voice.publish(guild([{ id: "a", channelId: "10", muted: true }]));
    await voice.publish(guild([{ id: "a", channelId: "10" }, { id: "bot", channelId: "10", bot: true }, { id: "b", channelId: "40" }]));
    expect(written).toHaveBeenCalledTimes(1);
    await voice.publish(guild([]));
    expect(said()[1]).toEqual(["voice_rooms", [{ channelId: "10", members: [] }, { channelId: "20", members: [] }]]);
  });

  it("never writes who left the archive", async () => {
    await rooms().publish(guild([{ id: "a", channelId: "10" }, { id: LEFT, channelId: "10" }]));
    expect(said()).toEqual([["voice_rooms", [{ channelId: "10", members: ["a"] }, { channelId: "20", members: [] }]]]);
  });

  it("says it again on a beat while someone is there only", async () => {
    const voice = rooms();
    const busy = guild([{ id: "a", channelId: "10" }]);
    await voice.publish(busy);
    await voice.publish(busy, true);
    expect(written).toHaveBeenCalledTimes(2);
    await voice.publish(guild([]));
    await voice.publish(guild([]), true);
    expect(written).toHaveBeenCalledTimes(3);
  });

  it("leaves nobody behind when it stops, whatever comes after", async () => {
    const voice = rooms();
    await voice.publish(guild([{ id: "a", channelId: "10" }]));
    await voice.stop();
    await voice.publish(guild([{ id: "a", channelId: "10" }]), true);
    expect(said().at(-1)).toEqual(["voice_rooms", []]);
    expect(written).toHaveBeenCalledTimes(2);
  });

  it("tries again at the next move when a write failed", async () => {
    const voice = rooms();
    written.mockRejectedValueOnce(new Error("down"));
    await voice.publish(guild([]));
    await voice.publish(guild([]));
    expect(written).toHaveBeenCalledTimes(2);
  });
});
