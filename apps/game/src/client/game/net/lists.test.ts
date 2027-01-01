import { EMOTES as KNOWN, PAID, PETS, PIECES } from "@archive-9/game-protocol/look";
import { ITEM_NAMES } from "@archive-9/game-protocol/item-names";
import { EMOTES_SOLD, PETS_SOLD, PIECES_SOLD } from "@archive-9/game-protocol/shop";
import { WORLD } from "@archive-9/game-protocol/rules";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as pieces from "../actors/wear-pieces.js";
import { EMOTES } from "../emotes/emotes.js";
import mapCode from "../emotes/map.js?raw";
import premiumCode from "../emotes/premium.js?raw";
import zoneCode from "../emotes/zone.js?raw";
import * as boot from "../engine/boot.js";
import * as shop from "../shop/shop-lib.js";
import { CELLAR } from "../world/archive-plan.js";
import { CRYPT, RIM } from "../world/land.js";
import { BED } from "../world/sewers-plan.js";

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

  it("sell the same things, at the same rank", () => {
    const ranked = (all: [string, string][]) => Object.fromEntries([...new Set(all.map(([rank]) => rank))].map((rank) => [rank, all.filter(([r]) => r === rank).map(([, id]) => id).sort()]));
    const sold = (lists: Record<string, readonly string[]>) => ranked(Object.entries(lists).flatMap(([rank, ids]) => ids.map((id): [string, string] => [rank, id])));
    const items = pieces.WITEMS as Record<string, { id: string; rar?: string }[]>;
    expect(ranked(Object.entries(items).flatMap(([slot, list]) => list.flatMap(({ id, rar }): [string, string][] => (rar ? [[rar, `${slot}:${id}`]] : []))))).toEqual(sold(PIECES_SOLD));
    const { FAM } = shop.SHOPLIB as { FAM: { id: string; rar: string }[] };
    expect(ranked(FAM.filter(({ rar }) => rar !== "donne").map(({ id, rar }) => [rar, id]))).toEqual(sold(PETS_SOLD));
    const names = (code: string, pattern: RegExp) => [...code.matchAll(pattern)].map((match) => match[1] ?? "");
    const kinds = { premium: names(premiumCode, /^ +prem\("(\w+)"/gm), zone: names(zoneCode, /^ +zmDef\("(\w+)"/gm), map: names(mapCode, /^ +zmDef\("(\w+)"/gm) };
    expect(sold(kinds)).toEqual(sold(EMOTES_SOLD));
  });

  it("give them the same names", () => {
    const items = pieces.WITEMS as Record<string, { id: string; name: string; rar?: string }[]>;
    expect(Object.fromEntries(Object.entries(items).flatMap(([slot, list]) => list.filter(({ rar }) => rar).map(({ id, name }) => [`${slot}:${id}`, name])))).toEqual(ITEM_NAMES.piece);
    const { FAM } = shop.SHOPLIB as { FAM: { id: string; name: string; rar: string }[] };
    expect(Object.fromEntries(FAM.filter(({ rar }) => rar !== "donne").map(({ id, name }) => [id, name]))).toEqual(ITEM_NAMES.pet);
    expect(Object.fromEntries([premiumCode, zoneCode, mapCode].flatMap((code) => [...code.matchAll(/^ +(?:prem|zmDef)\("(\w+)", "([^"]+)"/gm)].map((match) => [match[1], match[2]])))).toEqual(ITEM_NAMES.emote);
  });

  it("end the world at the same place", () => {
    expect(RIM).toBe(WORLD.radius);
  });

  it("let you stand on the lowest ground there is", () => {
    // The server puts back whoever goes lower: a place dug deeper than this can't be entered.
    expect(WORLD.bottom).toBeLessThanOrEqual(Math.min(CRYPT.y, CELLAR.FLOOR, BED));
  });
});
