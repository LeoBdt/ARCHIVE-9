import { toWire, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { WORLD } from "@archive-9/game-protocol/rules";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { World } from "../../../world.ts";
import { devWorld } from "../../dev/worlds.ts";
import * as channels from "../data/channels.js";
import * as data from "../data/server-data.js";
import * as boot from "../engine/boot.js";
import { atOnce } from "../engine/slices.js";
import * as cellar from "./archive-cellar.js";
import { CELLAR } from "./archive-plan.js";
import * as land from "./land.js";
import * as lights from "./lights.js";
import * as places from "./places.js";
import * as slopes from "./relief-slopes.js";
import * as relief from "./relief.js";
import * as town from "./town.js";

/** These begin with what is tested here, then draw, which needs a browser. */
function untilItDraws(step: () => unknown) {
  try {
    const work = step();
    if (work && typeof work === "object" && "next" in work) (atOnce as (w: unknown) => void)(work);
  } catch {
    // The tests check that what they read is there.
  }
}

// A server with enough dossiers for the archives to have a cellar.
describe("a world with a cellar", () => {
  beforeAll(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    boot.init();
    (data.init as (snapshot: unknown) => void)(devWorld("ordinaire", Date.parse("2026-12-29T20:00:00.000Z")));
    for (const part of [channels, town, relief, slopes]) part.init();
    untilItDraws(land.init);
    untilItDraws(() => (cellar.buildCellar as (up: unknown) => unknown)({ shelves: [] }));
    untilItDraws(places.init);
    untilItDraws(lights.init);
    untilItDraws(cellar.init);
  });

  it("lets you stand on its lowest ground", () => {
    // Metre by metre, asked from under everything: a room dug lower one day is found too.
    let lowest = { x: 0, y: 0, z: 0 };
    for (let x = -WORLD.radius + 0.5; x < WORLD.radius; x++)
      for (let z = -WORLD.radius + 0.5; z < WORLD.radius; z++) {
        const y = (land.groundAt as (x: number, z: number, y?: number) => number)(x, z, -Infinity);
        if (y < lowest.y) lowest = { x, y, z };
      }
    expect(lowest.y).toBeLessThanOrEqual(CELLAR.FLOOR);

    const got: ServerMessage[] = [];
    const server = new World();
    const link = { send: (text: string) => got.push(JSON.parse(text) as ServerMessage), close: () => undefined };
    const player = server.enter({ id: "ticket", memberId: "1", name: "Someone", manyWindows: false, expiresAt: 0 }, link, 0);
    server.receive(player, { t: "warp", n: 0, at: 0, pose: toWire({ ...lowest, heading: 0, motion: "still" }) }, 0);
    expect(got.filter((message) => message.t === "back")).toEqual([]);
    // Positions are rounded to the centimetre.
    expect(WORLD.bottom).toBeLessThanOrEqual(lowest.y - 0.01);
  });

  it("has a default light for every place of the lights panel", () => {
    const now = lights.LUM as Record<string, object>;
    expect(Object.keys(now)).toContain("cellar");
    expect(lights.LUM0).toEqual(now);
    expect(Object.keys(now).filter((id) => lights.lumChanged(id))).toEqual([]);
  });
});
