import { ChannelType, Collection, type Guild } from "discord.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as store from "@archive-9/db";
import { roomsOf, VoiceRooms } from "./rooms.ts";

vi.mock("@archive-9/db", () => ({ writeBotState: vi.fn(() => Promise.resolve()) }));
const written = vi.mocked(store.writeBotState);

interface Seat {
  id: string;
  channelId: string | null;
  bot?: boolean;
  muted?: boolean;
}
const guild = (seats: Seat[]) =>
  ({
    channels: { cache: new Collection([["20", { id: "20", type: ChannelType.GuildVoice }], ["10", { id: "10", type: ChannelType.GuildVoice }], ["30", { id: "30", type: ChannelType.GuildText }]]) },
    voiceStates: { cache: new Collection(seats.map((s) => [s.id, { ...s, member: { user: { bot: s.bot === true } } }])) },
  }) as unknown as Guild;

const db = Object.create(null) as store.Database;
const rooms = () => new VoiceRooms(db, { warn: vi.fn() });
afterEach(() => {
  written.mockClear();
});

describe("who is in voice", () => {
  it("lists every voice channel, the empty ones too, and no bot", () => {
    expect(roomsOf(guild([{ id: "b", channelId: "10" }, { id: "a", channelId: "10" }, { id: "bot", channelId: "10", bot: true }, { id: "gone", channelId: null }]))).toEqual([
      { channelId: "10", members: ["a", "b"] },
      { channelId: "20", members: [] },
    ]);
  });

  it("writes when someone comes or leaves, never when nothing changes", async () => {
    const voice = rooms();
    await voice.publish(guild([{ id: "a", channelId: "10" }]));
    await voice.publish(guild([{ id: "a", channelId: "10", muted: true }]));
    await voice.publish(guild([{ id: "a", channelId: "10" }, { id: "bot", channelId: "10", bot: true }]));
    expect(written).toHaveBeenCalledTimes(1);
    await voice.publish(guild([]));
    expect(written).toHaveBeenCalledTimes(2);
    expect(written.mock.lastCall?.slice(1)).toEqual(["voice_rooms", [{ channelId: "10", members: [] }, { channelId: "20", members: [] }]]);
  });

  it("tries again at the next move when a write failed", async () => {
    const voice = rooms();
    written.mockRejectedValueOnce(new Error("down"));
    await voice.publish(guild([]));
    await voice.publish(guild([]));
    expect(written).toHaveBeenCalledTimes(2);
  });
});
