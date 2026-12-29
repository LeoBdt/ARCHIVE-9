import { CLOSE, toWire, type Pose, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { RUN_SPEED, WORLD } from "@archive-9/game-protocol/rules";
import type { Ticket } from "@archive-9/game-protocol/ticket";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { RENEW_MS, RESUME_MS, SPEED_SLACK_S, World } from "./world.ts";

const ticket = (memberId: string, manyWindows = false): Ticket => ({ id: randomUUID(), memberId, name: `name of ${memberId}`, manyWindows, expiresAt: 0 });
const at = (x: number, z: number, y = 0): Pose => ({ x, y, z, heading: 0, motion: "walk" });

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
    expect(ada.last("moves")).toEqual({ t: "moves", now: 100, moves: [[first.id, 10, 100, 0, 200, 0, 1]] });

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
    for (const [stamp, ago] of [[9_990, 10], [10_500, 0], [1_000, 0]] as const) {
      world.receive(first, { t: "move", n: 0, at: stamp, pose: toWire(at(0, stamp / 10_000)) }, 10_000);
      world.tick(10_000);
      expect(ada.last("moves")?.moves[0]?.[1]).toBe(ago);
    }
  });

  it("keeps one window per account, the last one, where the other stood", () => {
    const world = new World();
    const [old, next] = [page(), page()];
    const player = world.enter(ticket("1"), old.link, 0);
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(5, 5)) }, 100);
    world.enter(ticket("1"), next.link, 200);
    expect(old.closed).toEqual([CLOSE.elsewhere]);
    expect(world.size).toBe(1);
    expect(next.last("welcome")).toMatchObject({ players: [], pose: [500, 0, 500, 0, 0] });
  });

  it("lets a ticket that says so open several", () => {
    const world = new World();
    const [one, two] = [page(), page()];
    world.enter(ticket("1", true), one.link, 0);
    world.enter(ticket("1", true), two.link, 0);
    expect(world.size).toBe(2);
    expect(one.last("join")?.player.pose).not.toEqual(one.last("welcome")?.pose);
  });

  it("resumes on the spot after a cut, for a while", () => {
    const world = new World();
    const player = world.enter(ticket("1"), page().link, 0);
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(5, 5)) }, 100);
    world.leave(player, 1_000);
    const back = page();
    world.leave(world.enter(ticket("1"), back.link, 2_000), 2_000);
    expect(back.last("welcome")?.pose.slice(0, 3)).toEqual([500, 0, 500]);
    const late = page();
    world.enter(ticket("1"), late.link, 2_000 + RESUME_MS);
    expect(late.last("welcome")?.pose.slice(0, 3)).not.toEqual([500, 0, 500]);
  });

  it("gives no new run to someone who reconnects", () => {
    const world = new World();
    const most = RUN_SPEED * SPEED_SLACK_S;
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
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(player.pose.x, player.pose.z + RUN_SPEED * SPEED_SLACK_S + 1)) }, 0);
    expect(me.last("back")).toEqual({ t: "back", n: 1, pose: start });
    world.receive(player, { t: "move", n: 0, at: 0, pose: toWire(at(1, 1)) }, 10);
    expect(toWire(player.pose)).toEqual(start);
    world.receive(player, { t: "move", n: 1, at: 0, pose: toWire(at(1, 1)) }, 20);
    expect(player.pose).toMatchObject({ x: 1, z: 1 });
    for (const pose of [at(1, 1, WORLD.height + 1), at(1, 1, -1)]) world.receive(player, { t: "move", n: player.back, at: 0, pose: toWire(pose) }, 30);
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
});
