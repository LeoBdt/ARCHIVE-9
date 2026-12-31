import { EMOTES as KNOWN, PAID, PETS, PIECES } from "@archive-9/game-protocol/look";
import { WORLD } from "@archive-9/game-protocol/rules";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as pieces from "../actors/wear-pieces.js";
import { EMOTES } from "../emotes/emotes.js";
import mapCode from "../emotes/map.js?raw";
import premiumCode from "../emotes/premium.js?raw";
import zoneCode from "../emotes/zone.js?raw";
import * as boot from "../engine/boot.js";
import * as shop from "../shop/shop-lib.js";
import { RIM } from "../world/land.js";

// The server refuses what isn't in the protocol's lists: a piece, a pet or an emote added to the game is added there too.
describe("the protocol's lists and the game's", () => {
  beforeAll(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    boot.init();
    pieces.init();
    shop.init();
  });

  it("have the same pieces", () => {
    const items = pieces.WITEMS as Record<string, { id: string; rar?: string }[]>;
    expect(Object.fromEntries(Object.entries(items).map(([slot, list]) => [slot, list.map(({ id }) => id)]))).toEqual(PIECES);
    // The server lets everyone wear what the wardrobe gives, and nobody what the shop sells.
    expect(Object.fromEntries(Object.entries(items).map(([slot, list]) => [slot, list.filter(({ rar }) => rar).map(({ id }) => id)]))).toEqual(PAID);
  });

  it("have the same pets", () => {
    const pets = (shop.SHOPLIB as { FAM: { id: string }[] }).FAM.map(({ id }) => id);
    expect(pets.sort()).toEqual([...PETS].sort());
  });

  it("have the same emotes", () => {
    // The shows need a browser: their names are read in the code.
    const names = (code: string, pattern: RegExp) => [...code.matchAll(pattern)].map((match) => match[1] ?? "");
    const shows = [...names(premiumCode, /^ +prem\("(\w+)"/gm), ...names(zoneCode, /^ +zmDef\("(\w+)"/gm), ...names(mapCode, /^ +zmDef\("(\w+)"/gm)];
    expect([...EMOTES.map(({ id }) => id), ...shows].sort()).toEqual([...KNOWN].sort());
  });

  it("end the world at the same place", () => {
    expect(RIM).toBe(WORLD.radius);
  });
});
