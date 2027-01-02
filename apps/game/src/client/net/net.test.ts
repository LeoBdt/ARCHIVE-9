import { CLOSE, TICK_MS, type Pose, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServerClock } from "./clock.ts";
import { ANSWER_MS, Connection, type Status } from "./connection.ts";
import { Track } from "./track.ts";

const at = (x: number, heading = 0): Pose => ({ x, y: 0, z: 0, heading, motion: "walk" });
const still = (x: number): Pose => ({ ...at(x), motion: "still" });

describe("the server's clock", () => {
  it("trusts the shortest round trip", () => {
    const clock = new ServerClock();
    clock.start(9_000, 0);
    expect(clock.now(100)).toBe(9_100);
    clock.add(0, 10_300, 400);
    expect(clock.now(400)).toBe(10_500);
    clock.add(1_000, 11_020, 1_040);
    clock.add(2_000, 12_900, 3_000);
    expect(clock.now(20_000)).toBe(30_000);
  });

  it("gets to a better reading without a leap", () => {
    const clock = new ServerClock();
    clock.start(0, 0);
    clock.add(0, 80, 100);
    expect(clock.now(100)).toBe(130);
    clock.add(1_000, 1_005, 1_010);
    let last = clock.now(1_010);
    for (let local = 1_020; local <= 5_000; local += 10) {
      const now = clock.now(local);
      expect(now - last).toBeGreaterThan(9.8);
      expect(now - last).toBeLessThan(10.2);
      last = now;
    }
    expect(last).toBeCloseTo(5_000);
  });
});

describe("someone else's track", () => {
  /** Drawn 60 times a second from `from` to `to`, hearing each step [at, pose] `late` ms after it. */
  const watch = (track: Track, steps: [number, Pose][], to: number, late = 20) => {
    const [seen, heard] = [[] as { local: number; pose: Pose; lived: number }[], [...steps]];
    for (let local = 0; local <= to; local += TICK_MS) {
      for (let next = heard[0]; next && next[0] + late <= local; next = heard[0]) {
        track.add(next[1], next[0], next[0] + late);
        heard.shift();
      }
      seen.push({ local, ...track.at(local) });
    }
    return seen;
  };
  const walk = (from: number, to: number, start = 0) => Array.from({ length: Math.round((to - from) / TICK_MS) }, (_, i): [number, Pose] => [from + i * TICK_MS, at(start + 0.1 * i)]);

  it("walks evenly from one position to the next", () => {
    const seen = watch(new Track(still(0)), walk(100, 2_000), 1_900);
    const steps = seen.slice(1).map(({ pose }, i) => pose.x - (seen[i]?.pose.x ?? 0)).slice(20);
    for (const step of steps) expect(step).toBeCloseTo(0.1, 1);
    expect(seen.at(-1)?.pose.x).toBeGreaterThan(9);
  });

  it("doesn't slide after a stop", () => {
    const seen = watch(new Track(still(0)), [[100, still(1)], [5_000, at(2)]], 5_200);
    expect(seen.find(({ local }) => local > 4_990)?.pose.x).toBe(1);
    expect(seen.at(-1)?.pose.x).toBe(2);
  });

  it("holds its step while nothing comes, then stands", () => {
    const seen = watch(new Track(still(0)), walk(0, 500), 3_500);
    const waits = seen.filter(({ local }) => local > 700 && local < 2_400);
    expect(waits.every(({ pose, lived }) => pose.motion === "walk" && lived < 0.001)).toBe(true);
    expect(seen.at(-1)?.pose.motion).toBe("still");
  });

  it("follows the whole way after a hold-up", () => {
    const track = new Track(still(0));
    const steps = walk(0, 1_000);
    const seen: number[] = [];
    for (let local = 0; local < 2_000; local += TICK_MS) {
      // Nothing comes between 300 and 500.
      if (local < 300 || local > 500) for (let next = steps[0]; next && next[0] + 20 <= local; next = steps[0]) {
        track.add(next[1], next[0], local);
        steps.shift();
      }
      seen.push(track.at(local).pose.x);
    }
    for (const [i, x] of seen.slice(1).entries()) expect(x - (seen[i] ?? 0)).toBeLessThan(0.12);
    expect(seen.at(-1)).toBeCloseTo(5.9);
  });

  it("doesn't make up for a page that was stuck", () => {
    const seen = watch(new Track(still(0)), [...walk(0, 500), ...walk(1_500, 2_500, 3)], 2_600);
    const late = seen.filter(({ local, pose }) => local > 1_700 && local < 2_400 && Math.abs(pose.x - (3 + (local - 1_500) / TICK_MS / 10)) > 2);
    expect(late).toEqual([]);
  });

  it("turns the short way and jumps far", () => {
    const seen = watch(new Track(still(0)), [[100, at(0, 0.1)], [100 + TICK_MS, at(0, Math.PI * 2 - 0.1)], [100 + 2 * TICK_MS, at(50)]], 400);
    expect(Math.min(...seen.map(({ pose }) => Math.cos(pose.heading)))).toBeGreaterThan(0.99);
    expect([...new Set(seen.map(({ pose }) => pose.x))]).toEqual([0, 50]);
  });

  it("puts a newcomer where their first position says, whatever its time", () => {
    const track = new Track(still(0));
    track.at(0);
    track.add(still(9), -5_000, 10);
    track.at(20);
    expect(track.at(40).pose.x).toBe(9);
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
  const welcome: ServerMessage = { t: "welcome", memberId: "1", account: null, id: 1, now: 0, pose: [0, 0, 0, 0, 0], players: [] };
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

  it("asks for the server's figures only while someone looks, and only if it can give them", async () => {
    const pings = () => last().sent.filter((m) => m.t === "ping");
    const figures = { work: 0.2, rate: 60, memory: 41, up: 3, places: 60 };
    const pong: ServerMessage = { t: "pong", at: 0, now: 0 };
    await play();
    last().say(pong);
    // An older server cuts a ping it doesn't know: its welcome says nothing of them.
    connection.measure(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(pings().map((m) => Object.keys(m))).toEqual([["t", "at"], ["t", "at"]]);
    last().end(1006);
    await vi.advanceTimersByTimeAsync(1_000);
    last().say({ ...welcome, figures: true });
    last().say({ ...pong, figures });
    expect(pings()).toMatchObject([{ figures: true }]);
    expect(connection.meter?.server).toEqual(figures);
    expect(connection.cuts).toBe(1);
    connection.measure(false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(pings().slice(1).map((m) => Object.keys(m))).toEqual([["t", "at"]]);
    expect(connection.meter).toBeNull();
  });

  it("isn't fooled by figures turned on and off while a ping is on its way", async () => {
    connection.start();
    await vi.advanceTimersByTimeAsync(0);
    last().say({ ...welcome, figures: true });
    for (let i = 0; i < 6; i++) connection.measure(i % 2 === 0);
    connection.measure(true);
    expect(last().sent.filter((m) => m.t === "ping")).toHaveLength(1);
    last().say({ t: "pong", at: 0, now: 0 });
    await vi.advanceTimersByTimeAsync(4_999);
    connection.measure(false);
    connection.measure(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.at(-1)).toBe("playing");
  });

  it("counts what goes through, and the cuts of a game under way only", async () => {
    await play();
    connection.measure(true);
    const { sent = 0 } = connection.meter ?? {};
    connection.send({ t: "purse" });
    expect(connection.meter?.sent).toBe(sent + '{"t":"purse"}'.length);
    last().say({ t: "renew" });
    expect(connection.meter?.received).toBe('{"t":"renew"}'.length);
    last().end(CLOSE.elsewhere);
    expect(connection.cuts).toBe(0);
    await play();
    last().end(1006);
    // Refused at the door twice while the server starts again: still one cut.
    for (let tries = 0; tries < 2; tries++) {
      await vi.advanceTimersByTimeAsync(4_000);
      last().end(1006);
    }
    expect(connection.cuts).toBe(1);
  });

  it("notices a network that went silent", async () => {
    await play();
    last().say({ t: "pong", at: 0, now: 0 });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen.at(-1)).toBe("playing");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen.at(-1)).toBe("lost");
  });

  it("doesn't wait forever for a ticket", async () => {
    ticket = () => new Promise(() => undefined);
    connection.start();
    await vi.advanceTimersByTimeAsync(ANSWER_MS);
    expect(seen.at(-1)).toBe("lost");
    ticket = () => Promise.resolve("ticket");
    await vi.advanceTimersByTimeAsync(1_000);
    last().say(welcome);
    expect(seen.at(-1)).toBe("playing");
  });

  it("doesn't wait forever at the door", async () => {
    connection.start();
    await vi.advanceTimersByTimeAsync(ANSWER_MS);
    expect([seen.at(-1), last().readyState]).toEqual(["lost", 2]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    last().say(welcome);
    last().say({ t: "pong", at: 0, now: 0 });
    // In: nothing left to wait for.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen.at(-1)).toBe("playing");
  });

  it("asks again for a renewal that never came, within the minute the server waits", async () => {
    await play();
    ticket = () => new Promise(() => undefined);
    last().say({ t: "renew" });
    await vi.advanceTimersByTimeAsync(0);
    ticket = () => Promise.resolve("second");
    for (let s = 0; s < 55; s += 5) {
      last().say({ t: "pong", at: 0, now: 0 });
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(last().sent).toContainEqual({ t: "renew", ticket: "second" });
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
