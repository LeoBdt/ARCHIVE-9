import { toLook } from "@archive-9/game-protocol/look";
import { CLOSE, toWire, type Pose, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { ARRIVAL, HELD_MAX_S, RUN_SPEED, WARP_MS, WORLD } from "@archive-9/game-protocol/rules";
import type { Ticket } from "@archive-9/game-protocol/ticket";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { RENEW_MS, RESUME_MS, World } from "./world.ts";

const ticket = (memberId: string, manyWindows = false): Ticket => ({ id: randomUUID(), memberId, name: `name of ${memberId}`, manyWindows, expiresAt: 0 });
/** From where people arrive, in metres. */
const at = (x: number, z: number, y = 0): Pose => ({ x: ARRIVAL.x + x, y, z: ARRIVAL.z + z, heading: 0, motion: "walk" });
const wire = (x: number, z: number) => toWire(at(x, z)).slice(0, 3);
const LOOK = toLook({ hair: { shape: "bun" }, back: "cape" });

function page() {
  const got: ServerMessage[] = [];
  const closed: number[] = [];
  const link = { send: (text: string) => got.push(JSON.parse(text) as ServerMessage), close: (code: number) => closed.push(code) };
  const last = <T extends ServerMessage["t"]>(t: T) => got.findLast((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
  return { got, closed, link, last };
}

describe("the game's world", () => {
  it("shows two people to each other, moving then gone", () => {
    const world = new World();
    const [leo, ada] = [page(), page()];
    const first = world.enter(ticket("1"), leo.link, 0);
    const second = world.enter(ticket("2"), ada.link, 0);
    expect(leo.last("join")?.player).toMatchObject({ id: second.id, name: "name of 2" });
    expect(ada.last("welcome")).toMatchObject({ id: second.id, players: [{ id: first.id, name: "name of 1" }] });

    world.receive(first, { t: "move", n: 0, at: 90, pose: toWire(at(1, 2)) }, 100);
    world.tick(100);
    expect(ada.last("moves")).toEqual({ t: "moves", now: 100, moves: [[first.id, 10, ...toWire(at(1, 2))]] });

    // Nobody moved: nothing leaves.
    const before = ada.got.length;
    world.tick(200);
    expect(ada.got.length).toBe(before);

    world.leave(first, 300);
    expect(ada.last("leave")?.id).toBe(first.id);
  });

  it("believes a page's clock only within reason", () => {
    const world = new World();
    const [leo, ada] = [page(), page()];
    const first = world.enter(ticket("1"), leo.link, 0);
    world.enter(ticket("2"), ada.link, 0);
    for (const [stamp, ago] of [[9_990, 10], [10_500, -500], [1_000, 2_000], [20_000, -2_000]] as const) {
      world.receive(first, { t: "move", n: 0, at: stamp, pose: toWire(at(0, stamp / 10_000)) }, 10_000);
      world.tick(10_000);
      expect(ada.last("moves")?.moves[0]?.[1]).toBe(ago);
    }
  });

  it("passes on the whole way when moves come together, up to the longest hold-up", () => {
    const world = new World();
    const [leo, ada] = [page(), page()];
    const first = world.enter(ticket("1"), leo.link, 0);
    world.enter(ticket("2"), ada.link, 0);
    for (let i = 0; i < 3; i++) world.receive(first, { t: "move", n: 0, at: 900 + i * 17, pose: toWire(at(i, 0)) }, 1_000);
    world.tick(1_000);
    expect(ada.last("moves")?.moves).toEqual([0, 1, 2].map((i) => [first.id, 100 - i * 17, ...toWire(at(i, 0))]));
    for (let i = 0; i < 1_000; i++) world.receive(first, { t: "move", n: 0, at: 1_000 + i, pose: toWire(at(2, 0)) }, 2_000);
    world.tick(2_000);
    expect(ada.last("moves")?.moves).toHaveLength(120);
  });

  it("keeps one window per account, the last one, where the other stood", () => {
    const world = new World();
    const [old, next] = [page(), page()];
    const player = world.enter(ticket("1"), old.link, 0);
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(5, 5)) }, 100);
    world.enter(ticket("1"), next.link, 200);
    expect(old.closed).toEqual([CLOSE.elsewhere]);
    expect(world.size).toBe(1);
    expect(next.last("welcome")).toMatchObject({ players: [], pose: toWire({ ...at(5, 5), motion: "still" }) });
  });

  it("lets a ticket that says so open several", () => {
    const world = new World();
    const [one, two] = [page(), page()];
    world.enter(ticket("1", true), one.link, 0);
    world.enter(ticket("1", true), two.link, 0);
    expect(world.size).toBe(2);
  });

  it("resumes on the spot after a cut, for a while", () => {
    const world = new World();
    const player = world.enter(ticket("1"), page().link, 0);
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(5, 5)) }, 100);
    world.leave(player, 1_000);
    const back = page();
    world.leave(world.enter(ticket("1"), back.link, 2_000), 2_000);
    expect(back.last("welcome")?.pose.slice(0, 3)).toEqual(wire(5, 5));
    const late = page();
    world.enter(ticket("1"), late.link, 2_000 + RESUME_MS);
    expect(late.last("welcome")?.pose.slice(0, 3)).not.toEqual(wire(5, 5));
  });

  it("gives no new run to someone who reconnects", () => {
    const world = new World();
    const most = RUN_SPEED * HELD_MAX_S;
    let player = world.enter(ticket("1"), page().link, 0);
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(most - 1, 0)) }, 0);
    world.leave(player, 10);
    const back = page();
    player = world.enter(ticket("1"), back.link, 20);
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(most + 20, 0)) }, 30);
    expect(back.last("back")).toBeDefined();
  });

  it("lets someone run for as long as they like", () => {
    const world = new World();
    const me = page();
    const player = world.enter(ticket("1"), me.link, 0);
    for (let s = 0; s < 120; s += 0.1) {
      const angle = (s * RUN_SPEED) / 50;
      world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(Math.sin(angle) * 50, Math.cos(angle) * 50 - 47)) }, s * 1000);
    }
    expect(me.last("back")).toBeUndefined();
  });

  it("sends back who goes too fast or outside, and drops the moves already on their way", () => {
    const world = new World();
    const me = page();
    const player = world.enter(ticket("1"), me.link, 0);
    const start = toWire(player.pose);
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(0, RUN_SPEED * HELD_MAX_S + 1)) }, 0);
    expect(me.last("back")).toEqual({ t: "back", n: 1, pose: start });
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(1, 1)) }, 10);
    expect(toWire(player.pose)).toEqual(start);
    world.receive(player, { t: "move", n: 1, at: 0, pose: toWire(at(1, 1)) }, 20);
    expect(player.pose).toMatchObject({ x: at(1, 1).x, z: at(1, 1).z });
    for (const pose of [at(1, 1, WORLD.top + 1), at(1, 1, WORLD.bottom - 1)]) world.receive(player, { t: "move", n: player.back, at: 0, pose: toWire(pose) }, 30);
    expect(player.back).toBe(3);
  });

  it("asks for a new ticket, and drops who brings none", () => {
    const world = new World();
    const [good, gone] = [page(), page()];
    const stays = world.enter(ticket("1"), good.link, 0);
    world.enter(ticket("2"), gone.link, 0);
    world.tick(RENEW_MS + 1);
    world.tick(RENEW_MS + 2);
    expect(gone.got.filter((m) => m.t === "renew")).toHaveLength(1);
    world.renew(stays, RENEW_MS + 500);
    world.tick(2 * RENEW_MS + 1);
    expect(gone.closed).toEqual([CLOSE.expired]);
    expect(good.last("leave")).toBeDefined();
    expect(world.size).toBe(1);
    world.tick(2 * RENEW_MS + 501);
    expect(good.got.filter((m) => m.t === "renew")).toHaveLength(2);
  });

  it("lets the game move someone across the world, once a second", () => {
    const world = new World();
    const [me, ada] = [page(), page()];
    const player = world.enter(ticket("1"), me.link, 0);
    world.enter(ticket("2"), ada.link, 0);
    world.receive(player, { t: "warp", n: 0, at: 0, pose: toWire(at(0, -400)) }, 0);
    world.tick(1);
    expect(ada.last("moves")?.moves[0]?.slice(2, 5)).toEqual(wire(0, -400));
    // The run goes on from there, with no more reach than before.
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(1, -400)) }, 10);
    expect(me.last("back")).toBeUndefined();
    world.receive(player, { t: "warp", n: 0, at: 0, pose: toWire(at(0, 0)) }, WARP_MS - 1);
    expect(me.last("back")).toEqual({ t: "back", n: 1, pose: toWire(at(1, -400)) });
    world.receive(player, { t: "warp", n: 1, at: 0, pose: toWire(at(0, 0)) }, WARP_MS);
    expect(player.pose.z).toBe(ARRIVAL.z);
  });

  it("refuses a warp out of the world, or one more after reconnecting", () => {
    const world = new World();
    for (const pose of [{ ...at(0, 0), z: WORLD.radius + 1 }, at(0, 0, WORLD.top + 1), at(0, 0, WORLD.bottom - 1)]) {
      const me = page();
      world.receive(world.enter(ticket("1"), me.link, 0), { t: "warp", n: 0, at: 0, pose: toWire(pose) }, 0);
      expect(me.last("back")).toBeDefined();
    }
    const first = world.enter(ticket("2"), page().link, 0);
    world.receive(first, { t: "warp", n: 0, at: 0, pose: toWire(at(0, -100)) }, 100);
    world.leave(first, 200);
    const again = page();
    world.receive(world.enter(ticket("2"), again.link, 300), { t: "warp", n: 0, at: 0, pose: toWire(at(0, 0)) }, 400);
    expect(again.last("back")?.pose.slice(0, 3)).toEqual(wire(0, -100));
  });

  it("lets people walk to the very edge", () => {
    const world = new World();
    const me = page();
    const player = world.enter(ticket("1"), me.link, 0);
    const angle = 0.7;
    const edge = { ...at(0, 0), x: Math.sin(angle) * WORLD.radius, z: Math.cos(angle) * WORLD.radius };
    world.receive(player, { t: "warp", n: 0, at: 0, pose: toWire(edge) }, 0);
    expect(me.last("back")).toBeUndefined();
  });

  it("passes on what people wear, play and bring, and tells it to who comes later", () => {
    const world = new World();
    const [me, ada, late] = [page(), page(), page()];
    const player = world.enter(ticket("1"), me.link, 0);
    world.enter(ticket("2"), ada.link, 0);
    expect(ada.last("welcome")?.players[0]).toMatchObject({ look: null, pet: null, seat: null, emote: null });
    world.receive(player, { t: "look", look: LOOK }, 10);
    world.receive(player, { t: "pet", pet: "renard" }, 10);
    world.receive(player, { t: "sit", seat: 4 }, 10);
    // Begun in the future, by a page that reads the clock badly: now.
    world.receive(player, { t: "emote", emote: { id: "gigue", at: 5_000 } }, 1_000);
    const { id } = player;
    const emote = { id: "gigue", at: 1_000 };
    expect(ada.got.slice(-4)).toEqual([{ t: "look", id, look: LOOK }, { t: "pet", id, pet: "renard" }, { t: "sit", id, seat: 4 }, { t: "emote", id, emote }]);
    expect(me.last("look")).toBeUndefined();
    // The same pet again is its gesture: told again.
    world.receive(player, { t: "pet", pet: "renard" }, 1_100);
    expect(ada.got.at(-1)).toEqual({ t: "pet", id, pet: "renard" });
    world.enter(ticket("3"), late.link, 2_000);
    expect(late.last("welcome")?.players[0]).toMatchObject({ id, look: LOOK, pet: "renard", seat: 4, emote });
    world.receive(player, { t: "emote", emote: null }, 2_100);
    expect(ada.last("emote")).toEqual({ t: "emote", id, emote: null });
  });

  it("gives a place on a bench to the first who asks", () => {
    const world = new World();
    const [me, ada] = [page(), page()];
    const first = world.enter(ticket("1"), me.link, 0);
    const second = world.enter(ticket("2"), ada.link, 0);
    world.receive(first, { t: "sit", seat: 3 }, 0);
    world.receive(second, { t: "sit", seat: 3 }, 1);
    expect(ada.got.at(-1)).toEqual({ t: "sit", id: second.id, seat: null });
    expect(first.seat).toBe(3);
    // Free again once the first got up, or left.
    world.leave(first, 2);
    world.receive(second, { t: "sit", seat: 3 }, 3);
    expect(second.seat).toBe(3);
  });
});
