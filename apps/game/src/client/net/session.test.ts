import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { toLook, type Look } from "@archive-9/game-protocol/look";
import { TICK_MS, toWire, type Pose, type WirePlayer } from "@archive-9/game-protocol/protocol";
import { SIGNS_BURST, SIGNS_PER_S } from "@archive-9/game-protocol/rules";
import { beforeEach, describe, expect, it } from "vitest";
import { Session, type Mine, type Stage } from "./session.ts";

const at = (x: number, motion: Pose["motion"] = "still"): Pose => ({ x, y: 0, z: 0, heading: 0, motion });
const LOOK: Look = toLook({ head: "hat" });
const ADA: WirePlayer = { id: 2, memberId: "20", name: "ada", pose: toWire(at(0)), look: LOOK, pet: null, seat: null, emote: null };

let mine: Mine;
let sent: ClientMessage[];
let calls: unknown[][];
let online: ReadonlySet<string>;
let session: Session;
let time: number;

const note = (name: string) => (...args: unknown[]) => void calls.push([name, ...args]);
const stage: Stage = { mine: () => mine, put: note("put"), stand: note("stand"), dress: note("dress"), place: note("place"), pet: note("pet"), petPlays: note("petPlays"), sit: note("sit"), emote: note("emote"), drop: note("drop"), playing: (ids) => { online = ids; }, book: note("book"), adopt: note("adopt") };
const frame = (ms = TICK_MS) => {
  time += ms;
  session.frame(time, ms / 1000, true);
};
const said = (t: ClientMessage["t"]) => sent.filter((message) => message.t === t);
const shown = (name: string) => calls.filter(([call]) => call === name);
const enter = (players: WirePlayer[] = []) => {
  session.receive({ t: "welcome", id: 1, memberId: "10", account: null, now: 100_000 + time, pose: toWire(at(9)), players }, time);
};

beforeEach(() => {
  mine = { away: false, pose: at(0), skin: { head: "crown" }, pet: null, petPlayedAt: 0, seat: null, emote: null };
  [sent, calls, time] = [[], [], 5_000];
  session = new Session(stage, (message) => {
    sent.push(message);
    return true;
  });
});

describe("what the page says of you", () => {
  it("starts with where the game put you, not where the server had you", () => {
    enter();
    frame();
    expect(sent[0]).toMatchObject({ t: "warp", n: 0, pose: toWire(at(0)) });
    expect(sent[1]).toMatchObject({ t: "look", look: { head: "crown" } });
    expect(shown("put")).toEqual([]);
    frame();
    expect(sent).toHaveLength(2);
  });

  it("walks by moves, and warps when the game moves you, once a second at most", () => {
    enter();
    frame();
    mine.pose = at(1);
    frame();
    expect(said("move")).toHaveLength(1);
    mine.pose = at(80);
    frame();
    // Too soon after the first one: nothing leaves, the server would refuse a move from there.
    mine.pose = at(80.1);
    frame();
    expect([said("move").length, said("warp").length]).toEqual([1, 1]);
    frame(1_200);
    expect(said("warp")).toHaveLength(2);
  });

  it("says nothing of where you are while the bird carries you", () => {
    enter();
    frame();
    mine = { ...mine, away: true, pose: at(30) };
    frame(2_000);
    expect(sent.filter(({ t }) => t === "move" || t === "warp")).toHaveLength(1);
    mine = { ...mine, away: false, pose: at(60) };
    frame();
    expect(said("warp").at(-1)).toMatchObject({ pose: toWire(at(60)) });
  });

  it("goes on sending while you move, even on the spot, and says when you stop", () => {
    enter();
    frame();
    mine.pose = at(1, "walk");
    frame();
    frame();
    expect(said("move")).toHaveLength(2);
    mine.pose = at(1);
    for (let i = 0; i < 5; i++) frame();
    expect(said("move")).toHaveLength(3);
  });

  it("says you stand when the page is hidden or the bird takes you, once", () => {
    enter();
    frame();
    mine.pose = at(1, "run");
    frame();
    session.rest(time + 5);
    session.rest(time + 6);
    expect(said("move").map((move) => "pose" in move && move.pose)).toEqual([toWire(at(1, "run")), toWire(at(1))]);
    frame();
    mine = { ...mine, away: true };
    frame();
    frame();
    expect(said("move").at(-1)).toMatchObject({ pose: toWire(at(1)) });
    expect(said("move")).toHaveLength(4);
  });

  it.each([[60, 60], [75, 60], [120, 60], [144, 60], [50, 50]])("on a screen of %i Hz, sends %i positions a second", (hz, sends) => {
    enter();
    frame();
    for (let i = 1; i <= hz * 4; i++) {
      mine.pose = at(i / hz, "walk");
      frame(1000 / hz);
    }
    expect(Math.abs(said("move").length / 4 - sends)).toBeLessThan(1);
  });

  it("says your pet again each time you have it play, and nothing of it after a new connection", () => {
    mine.pet = "renard";
    enter();
    frame();
    expect(said("pet")).toHaveLength(1);
    mine.petPlayedAt = time + 1;
    frame();
    frame();
    expect(said("pet")).toEqual([{ t: "pet", pet: "renard" }, { t: "pet", pet: "renard" }]);
    enter();
    frame();
    frame();
    expect(said("pet")).toHaveLength(3);
  });

  it("obeys the server", () => {
    enter();
    frame();
    session.receive({ t: "back", n: 1, pose: toWire(at(4)) }, time);
    expect(shown("put")).toEqual([["put", at(4)]]);
    mine.pose = at(4.1);
    frame();
    expect(sent.at(-1)).toMatchObject({ t: "move", n: 1 });
    session.receive({ t: "sit", id: 1, seat: null }, time);
    expect(shown("stand")).toHaveLength(1);
  });

  it("says each change once, and all of them again to a new connection", () => {
    enter();
    mine = { ...mine, pet: "zip", seat: 3, emote: { id: "gigue", since: time - 500 } };
    frame();
    frame();
    const changes = [{ t: "pet", pet: "zip" }, { t: "sit", seat: 3 }, { t: "emote", emote: { id: "gigue", at: 104_500 } }];
    expect(sent.slice(2)).toEqual(changes);
    enter();
    frame(2_000);
    expect(sent.slice(-3)).toEqual(changes);
  });

  it("never says more changes than the server lets through, and ends on the last one", () => {
    enter();
    const seconds = 20;
    for (let i = 0; i < seconds * 60; i++) {
      mine.pet = i % 2 ? "zip" : "roy";
      frame();
    }
    const count = sent.filter(({ t }) => t !== "warp").length;
    expect(count).toBeLessThanOrEqual(SIGNS_BURST + SIGNS_PER_S * seconds);
    mine.pet = "cle";
    frame(1_000);
    expect(said("pet").at(-1)).toEqual({ t: "pet", pet: "cle" });
  });
});

describe("what the page shows of the others", () => {
  it("draws nobody before knowing what they look like", () => {
    enter([{ ...ADA, look: null }]);
    frame();
    expect(calls).toEqual([]);
    expect(online).toEqual(new Set(["10", "20"]));
    session.receive({ t: "look", id: 2, look: LOOK }, time);
    frame();
    frame();
    expect(shown("dress")).toEqual([["dress", 2, "ada", LOOK]]);
    expect(shown("place")).toHaveLength(2);
  });

  it("shows a newcomer as they are, then what changes", () => {
    enter();
    const emote = { id: "gigue", at: 101_000 } as const;
    session.receive({ t: "join", player: { ...ADA, pet: "zip", seat: 2, emote } }, time);
    frame();
    expect(calls.map(([name]) => name)).toEqual(["dress", "sit", "place", "pet", "emote"]);
    expect(shown("emote")[0]?.[4]).toBe(true);
    calls = [];
    session.receive({ t: "emote", id: 2, emote: { id: "salut", at: 100_000 + time } }, time);
    session.receive({ t: "pet", id: 2, pet: null }, time);
    session.receive({ t: "sit", id: 2, seat: null }, time);
    frame(500);
    expect(calls.map(([name]) => name)).toEqual(["sit", "place", "pet", "emote"]);
    expect(shown("emote")).toEqual([["emote", 2, "salut", 0.5, false]]);
  });

  it("moves them, and takes them away", () => {
    enter([ADA]);
    frame();
    session.receive({ t: "moves", now: 100_000 + time, moves: [[2, 0, ...toWire(at(3, "run"))]] }, time);
    frame(200);
    frame(200);
    expect(calls.at(-1)?.slice(0, 4)).toEqual(["place", 2, at(3, "run"), 0.2]);
    session.receive({ t: "leave", id: 2 }, time);
    expect(calls.at(-1)).toEqual(["drop", 2]);
    expect(online).toEqual(new Set(["10"]));
    expect(session.size).toBe(0);
  });

  it("knows when someone stands still for want of news, and how long a round trip takes", () => {
    enter([ADA]);
    expect(session.trip).toBeNull();
    session.receive({ t: "pong", at: time - 24, now: 0 }, time);
    expect(session.trip).toBe(24);
    const step = (x: number, motion?: Pose["motion"]) => {
      session.receive({ t: "moves", now: 100_000 + time, moves: [[2, 0, ...toWire(at(x, motion))]] }, time);
      frame();
    };
    for (let i = 0; i < 30; i++) step(i / 10, "walk");
    expect(session.waits(time)).toBe(false);
    for (let i = 0; i < 20; i++) frame();
    expect(session.waits(time)).toBe(true);
    // They say they stopped: nothing more is expected of them.
    step(3);
    for (let i = 0; i < 60; i++) frame();
    expect(session.waits(time)).toBe(false);
  });

  it("starts afresh after a cut", () => {
    enter([ADA]);
    frame();
    enter([]);
    expect(shown("drop")).toEqual([["drop", 2]]);
  });
});

describe("someone else's pet", () => {
  it("plays when it is said again, not when it comes or changes", () => {
    enter([ADA]);
    session.receive({ t: "pet", id: 2, pet: "renard" }, time);
    frame();
    session.receive({ t: "pet", id: 2, pet: "souris" }, time);
    frame();
    expect(shown("petPlays")).toEqual([]);
    session.receive({ t: "pet", id: 2, pet: "souris" }, time);
    frame();
    frame();
    expect(shown("petPlays")).toEqual([["petPlays", 2]]);
    session.receive({ t: "pet", id: 2, pet: null }, time);
    session.receive({ t: "pet", id: 2, pet: null }, time);
    frame();
    expect(shown("petPlays")).toHaveLength(1);
  });
});
