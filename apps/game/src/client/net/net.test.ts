import { CLOSE, TICK_MS, type Pose, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerClock } from "./clock.ts";
import { Connection, type Status } from "./connection.ts";
import { DELAY_MS, Track } from "./track.ts";

const at = (x: number, heading = 0): Pose => ({ x, y: 0, z: 0, heading, motion: "walk" });

describe("the server's clock", () => {
  it("trusts the shortest round trip", () => {
    const clock = new ServerClock();
    clock.start(9_000, 0);
    expect(clock.now(100)).toBe(9_100);
    clock.add(0, 10_300, 400);
    expect(clock.now(400)).toBe(10_500);
    clock.add(1_000, 11_020, 1_040);
    clock.add(2_000, 12_900, 3_000);
    expect(clock.now(3_000)).toBe(13_000);
  });
});

describe("someone else's track", () => {
  it("walks from one position to the next", () => {
    const track = new Track(at(0), 0);
    track.add(at(1), TICK_MS);
    track.add(at(2), 2 * TICK_MS);
    expect(track.at(DELAY_MS + 0.5 * TICK_MS).x).toBeCloseTo(0.5);
    expect(track.at(DELAY_MS + 1.5 * TICK_MS).x).toBeCloseTo(1.5);
    expect(track.at(DELAY_MS + 9 * TICK_MS).x).toBe(2);
  });

  it("doesn't slide after a stop", () => {
    const track = new Track(at(0), 0);
    track.add(at(1), 10_000);
    expect(track.at(DELAY_MS + 10_000 - TICK_MS).x).toBe(0);
    expect(track.at(DELAY_MS + 10_000 - TICK_MS / 2).x).toBeCloseTo(0.5);
  });

  it("stops walking on the spot when nothing comes anymore", () => {
    const track = new Track(at(0), 0);
    track.add(at(1), TICK_MS);
    expect(track.at(DELAY_MS + 2 * TICK_MS).motion).toBe("walk");
    expect(track.at(DELAY_MS + 6 * TICK_MS)).toMatchObject({ x: 1, motion: "still" });
  });

  it("keeps walking through a position that comes late", () => {
    const track = new Track(at(0), 0);
    track.add(at(3), 3 * TICK_MS);
    expect(track.at(DELAY_MS + 1.5 * TICK_MS).x).toBeCloseTo(1.5);
  });

  it("turns the short way and jumps far", () => {
    const track = new Track(at(0, 0.1), 0);
    track.add(at(0, Math.PI * 2 - 0.1), TICK_MS);
    expect(Math.cos(track.at(DELAY_MS + TICK_MS / 2).heading)).toBeCloseTo(1);
    track.add(at(50), 2 * TICK_MS);
    expect(track.at(DELAY_MS + 1.9 * TICK_MS).x).toBe(0);
    expect(track.at(DELAY_MS + 2 * TICK_MS).x).toBe(50);
  });
});

class FakeSocket {
  readyState = 1;
  bufferedAmount = 0;
  sent: { t: string }[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  send(text: string) {
    this.sent.push(JSON.parse(text) as { t: string });
  }
  close() {
    this.readyState = 2;
  }
  say(message: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  end(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

describe("the connection", () => {
  let sockets: FakeSocket[];
  let seen: Status[];
  let ticket: () => Promise<string | null>;
  let connection: Connection;
  const welcome: ServerMessage = { t: "welcome", id: 1, now: 0, pose: [0, 0, 0, 0, 0], players: [] };
  const last = () => {
    const socket = sockets.at(-1);
    if (!socket) throw new Error("no socket");
    return socket;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    [sockets, seen] = [[], []];
    ticket = () => Promise.resolve("ticket");
    connection = new Connection({
      onStatus: (status) => seen.push(status),
      onMessage: () => undefined,
      askTicket: () => ticket(),
      openSocket: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket as unknown as WebSocket;
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const play = async () => {
    connection.start();
    await vi.advanceTimersByTimeAsync(0);
    last().say(welcome);
  };

  it("comes back by itself after a cut", async () => {
    await play();
    last().end(1006);
    expect(seen).toEqual(["connecting", "playing", "lost"]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    last().say(welcome);
    expect(seen.at(-1)).toBe("playing");
  });

  it("keeps trying while the site is away, less and less often", async () => {
    ticket = () => Promise.reject(new Error("down"));
    const asked = vi.spyOn(Math, "random").mockReturnValue(1);
    connection.start();
    await vi.advanceTimersByTimeAsync(60_000);
    // 0, 1, 3, 7, 15, 25, 35, 45, 55 s
    expect(asked).toHaveBeenCalledTimes(9);
    expect(sockets).toHaveLength(0);
    asked.mockRestore();
  });

  it("leaves when the page goes to sleep, comes back when asked", async () => {
    await play();
    connection.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
    expect(last().readyState).toBe(2);
    // Left before the ticket came: it opens nothing.
    connection.start();
    connection.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(1);
    await play();
    expect(sockets).toHaveLength(2);
    expect(seen.at(-1)).toBe("playing");
  });

  it("stops when the server says why", async () => {
    for (const [code, status] of [[CLOSE.elsewhere, "elsewhere"], [CLOSE.outdated, "outdated"], [CLOSE.full, "full"]] as const) {
      await play();
      const count = sockets.length;
      last().end(code);
      await vi.advanceTimersByTimeAsync(60_000);
      expect([seen.at(-1), sockets.length]).toEqual([status, count]);
    }
  });

  it("stops when the site gives no ticket", async () => {
    ticket = () => Promise.resolve(null);
    connection.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toEqual(["connecting", "refused"]);
  });

  it("notices a network that went silent", async () => {
    await play();
    last().say({ t: "pong", at: 0, now: 0 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen.at(-1)).toBe("playing");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen.at(-1)).toBe("lost");
  });

  it("brings a new ticket when asked, and doesn't pile up moves", async () => {
    await play();
    last().say({ t: "renew" });
    await vi.advanceTimersByTimeAsync(0);
    expect(last().sent.at(-1)).toEqual({ t: "renew", ticket: "ticket" });
    last().bufferedAmount = 10;
    const { length } = last().sent;
    expect(connection.send({ t: "move", n: 0, at: 0, pose: [0, 0, 0, 0, 0] })).toBe(false);
    expect(last().sent).toHaveLength(length);
  });
});
