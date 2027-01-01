import { ARCHIVE_IDS, birdLands, LATE_M, housesOf, LAND_IDS, onArrivalWay, PLOTS, SECRET_IDS, standsAt, throughDoor, type FoundKind } from "@archive-9/game-protocol/places";
import { toLook } from "@archive-9/game-protocol/look";
import { gameOptions } from "@archive-9/game-protocol/account";
import { PRICES } from "@archive-9/game-protocol/shop";
import { beforeAll, describe, expect, it } from "vitest";
import { buildWorld } from "../dev/no-browser.ts";
import { devWorld } from "../dev/worlds.ts";
import { vault } from "../game/world/chronicles-crypt.js";
import { archiveAt } from "../game/world/finale-archives.js";
import { buildings, outdoor, stations } from "../game/world/buildings.js";
import { groundAt as groundOf } from "../game/world/land.js";
import { A9 } from "../game/world/castle.js";
import { onLawn } from "../game/world/court.js";
import { floorAt } from "../game/actors/physics.js";
import { SECRETS } from "../game/world/surroundings.js";
import { PROGRESS, SUBS, ZONES, locate, secretId } from "../game/world/places.js";
import { PLACES_ALL } from "../game/world/town.js";
import { WEAR_SAVE } from "../game/actors/wear-player.js";
import { adopt, mine } from "../game/net/others.js";
import { CHOICES, OPT } from "../game/ui/options.js";
import { PLACES } from "../game/ui/map.js";
import { ROY, ROY_PRICE } from "../game/shop/shop.js";
import { PURSE } from "./purse.ts";

interface Point { x: number; y: number; z: number }
interface Place { id: string; name: string; zone: { id: string }; b?: Building; shape: (p: Point) => boolean }
interface Building { kind: string; name: string; closed?: boolean; mid: Point; door: Point; out: Point; w: number; d: number }

// The biggest made-up server: every plot taken, all the streets, the archives at their deepest with their cellar.
// What the server believes must be what the game says, or someone would find a place and never keep it.
const snapshot = devWorld("gros", Date.parse("2026-12-29T20:00:00.000Z"));
if (!snapshot) throw new Error("no such world");
const houses = housesOf(snapshot.channels);
const groundAt = groundOf as (x: number, z: number, y?: number) => number;
const at = (x: number, z: number, y: number): Point => ({ x, y, z });
/** Where feet can be there: on the ground, and on what is built over or under it. */
const levels = (x: number, z: number) => [groundAt(x, z), -14, -7.2, 0, 8.3, 12];
const around = (p: Point, r: number) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: p.x + r * Math.cos((k * Math.PI) / 4), y: p.y, z: p.z + r * Math.sin((k * Math.PI) / 4) }));

describe("where the server believes someone found something", () => {
  let built: Awaited<ReturnType<typeof buildWorld>>;
  beforeAll(async () => {
    built = await buildWorld(snapshot);
  }, 200_000);

  it("knows every place of the game, and no other", () => {
    expect((ZONES as { id: string }[]).map((z) => z.id).sort()).toEqual([...LAND_IDS].sort());
    expect((SECRETS as object[]).map((s) => secretId(s) as string).sort()).toEqual([...SECRET_IDS].sort());
    expect((PLACES_ALL as { q: number[] }[]).map((s) => s.q.slice(0, 2))).toEqual(PLOTS.map((p) => [...p]));
    for (const id of ["nowhere", "salon-100000000000000000", "constructor", "salon-"]) expect(standsAt("sub", id, at(0, 0, 0), houses)).toBe(false);
  });

  it("agrees with the game everywhere someone can stand", () => {
    const refused = new Set<string>();
    const far = new Set<string>();
    const seen = new Set<string>();
    for (let x = -314; x <= 314; x += 2)
      for (let z = -314; z <= 314; z += 2) {
        if (Math.hypot(x, z) > 316) continue;
        for (const y of levels(x, z)) {
          const p = at(x + 0.37, z + 0.41, y);
          const here: { zone: { id: string }; sub: { id: string } | null } = locate(p);
          const is: [FoundKind, string][] = [["zone", here.zone.id], ...(here.sub ? [["sub", here.sub.id] as [FoundKind, string]] : [])];
          for (const [kind, id] of is) {
            seen.add(`${kind} ${id}`);
            // The server may last have seen them a tenth of a second ago.
            if (![p, ...around(p, LATE_M * 0.99)].every((q) => standsAt(kind, id, q, houses))) refused.add(`${kind} ${id}`);
          }
          // Those the server says yes to are at the place, or no more than a few steps from it.
          for (const id of ["keep", "archives", "tri", "mill", "farm", "graveyard", "cave", "belvedere", "sewers", "well", "shop"]) {
            if (!standsAt("sub", id, p, houses)) continue;
            const place = (SUBS as Place[]).find((s) => s.id === id);
            if (![0, 1, 2, 3].some((r) => around(p, r).some((q) => [q.y, q.y + 2, q.y - 2].some((h) => place?.shape({ ...q, y: h }))))) far.add(id);
          }
        }
      }
    expect([...refused]).toEqual([]);
    expect([...far]).toEqual([]);
    // Every place was walked through, but the crypt, an admin's.
    const all = [...(ZONES as { id: string }[]).map((z) => `zone ${z.id}`), ...(SUBS as Place[]).map((s) => `sub ${s.id}`)];
    expect(all.filter((id) => !seen.has(id))).toEqual([]);
    // 37 to 74 s on the CI's machines for the same work: as long as the world gets above.
  }, 200_000);

  it("gives a secret within its reach, not from further", () => {
    for (const s of SECRETS as { at: Point; r: number }[]) {
      const id = secretId(s) as string;
      for (const q of around(s.at, s.r)) expect(standsAt("secret", id, q, houses)).toBe(true);
      for (const q of around(s.at, s.r + LATE_M + 0.1)) expect(standsAt("secret", id, q, houses)).toBe(false);
    }
  });

  it("lets a unit be met at its feet, on its own floor", () => {
    const met = new Map<string, Building | undefined>();
    for (const st of [...(stations as object[]), ...(outdoor as object[])] as { b?: Building }[]) {
      const k = archiveAt(st) as number | null;
      if (k) met.set(String(k), st.b);
    }
    expect([...met.keys()].sort()).toEqual(ARCHIVE_IDS);
    const feet = Object.fromEntries(Object.entries(A9 as Record<string, { position: Point }>).map(([k, u]) => [k, u.position]));
    const may = (k: string, p: Point) => standsAt("archive", k, p, houses);
    for (const [k, b] of met) {
      const foot = feet[k];
      if (!foot) throw new Error(`no unit ${k}`);
      // The throne is on a dais: you stand below it.
      const y = b ? 0 : foot.y;
      if (!b) expect(floorAt(foot.x - 2, foot.z, y + 0.3), `unit ${k}'s deck`).toBeCloseTo(y, 1);
      for (const p of around({ ...foot, y }, 1)) expect(may(k, p), `unit ${k}, at its feet`).toBe(true);
      // The floors above and below.
      for (const h of [-7.2, 8.3, ...(b ? [] : [0, foot.y - 2])]) expect(may(k, { ...foot, y: h }), `unit ${k} from ${String(h)} m`).toBe(false);
      if (!b) {
        for (const p of around(foot, 7)) expect(may(k, p), `unit ${k}, off its deck`).toBe(false);
        continue;
      }
      // Anywhere in the room, never through its walls.
      const [w, d] = [b.w / 2, b.d / 2];
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
        expect(may(k, at(b.mid.x + i * (w - 1), b.mid.z + j * (d - 1), 0)), `unit ${k}, in its room`).toBe(true);
        expect(may(k, at(b.mid.x + i * (w + 0.3), b.mid.z + j * (d + 0.3), 0)), `unit ${k}, behind its wall`).toBe(false);
      }
    }
    // From one unit's feet, only those of the same room.
    const together = Object.entries(feet).map(([k, p]) => ARCHIVE_IDS.filter((id) => may(id, met.get(k) ? { ...p, y: 0 } : p)));
    expect(together).toEqual([["1"], ["2"], ["3"], ["4", "9"], ["5"], ["6"], ["7"], ["8"], ["4", "9"]]);
  });

  it("has the castle's lawns inside its walls only", () => {
    expect(onLawn(-14, 14)).toBe(true);
    expect(onLawn(0, 28)).toBe(false);
    for (let x = -300; x <= 300; x += 3) for (let z = -300; z <= 300; z += 3) if (Math.abs(x) > 50 || Math.abs(z) > 48) expect(onLawn(x, z)).toBe(false);
  });

  it("lets the bird land where the map sends it, once the place is known", () => {
    const every = () => true;
    for (const [name, to, b] of PLACES as [string, Point, Building?][]) {
      expect(birdLands(to, every, houses), name).toBe(true);
      const place = (SUBS as Place[]).find((s) => s.name === name || (b !== undefined && s.b === b));
      const id = place?.id ?? (b === vault ? "crypt" : null);
      const zone = (locate(to) as { zone: { id: string } }).zone.id;
      expect(birdLands(to, (kind, found) => kind === "secret" || (id ? kind === "sub" && found === id : kind === "zone" && found === zone), houses), name).toBe(true);
      expect(birdLands(to, (kind) => kind === "secret", houses), name).toBe(false);
      expect(birdLands(to, (kind) => kind !== "secret", houses), name).toBe(false);
    }
    expect(birdLands(at(118, -108, 0), every, houses)).toBe(false);
  });

  it("takes what another machine changed", () => {
    built.onPage(() => {
      const look = toLook({ head: "crown", top: { style: "coat" } });
      const at = "2026-12-31T10:00:00.000Z";
      // Only once the server says it is theirs.
      adopt({ pet: "renard" });
      expect(mine().pet).toBeNull();
      PURSE.own({ piece: ["head:crown"], emote: [], pet: ["renard"] });
      adopt({ look, pet: "renard", options: { amb: false, grain: "a", mix: { music: 0.3 } }, notes: { entered: true, photo: true, finales: { places: at }, petKey: "used", playedS: 900, walkedM: 40 } });
      expect(OPT).toMatchObject({ amb: false, grain: "a", mix: { music: 0.3 } });
      expect(WEAR_SAVE).toMatchObject({ entree: true, ia: "yes" });
      expect(PROGRESS).toMatchObject({ finales: { places: at }, petKey: "used", playedS: 900, walkedM: 40 });
      const now = mine();
      expect(toLook(now.skin)).toEqual(look);
      expect(now.pet).toBe("renard");
      adopt({ pet: null });
      expect(mine().pet).toBeNull();
    });
  });

  it("has the purse the server tells, and no other", () => {
    built.onPage(() => {
      const shop = ROY as { balance: number; shop: string; down: boolean; st: { moves: unknown[] }; owns: (kind: string, id: string) => boolean; waits: (kind: string, id: string) => boolean; give: (kind: string, id: string) => void; letterDue: (paidHere: boolean) => boolean };
      expect(shop).toMatchObject({ balance: 0, shop: "wait", down: true });
      expect(shop.letterDue(false)).toBe(false);
      // The server never answered: the shop says so, and offers to ask again.
      PURSE.silent = true;
      expect(shop.shop).toBe("down");
      const at = "2027-01-01T10:00:00.000Z";
      const prices = structuredClone(PRICES);
      prices.pet.rare = 12_000;
      const waiting = { kind: "pet", id: "nuage", amount: -10_000, at, state: "answer" } as const;
      PURSE.receive({ shop: "open", kept: true, balance: 1_234, prices, owned: { piece: ["head:crown"], emote: ["dragon"], pet: [] }, moves: [waiting, { kind: "secret", id: "la-grotte", amount: 150, at, state: "done" }, { kind: "emote", id: "dragon", amount: -16_000, at, state: "done" }, { kind: "piece", id: "hair:twin", amount: -300, at, state: "refused" }] });
      expect(shop).toMatchObject({ balance: 1_234, shop: "open", down: false });
      expect(ROY_PRICE).toMatchObject({ pet: { rare: 12_000, donne: 0 } });
      expect([shop.owns("outfit", "head:crown"), shop.owns("emote", "dragon"), shop.owns("pet", "renard"), shop.waits("pet", "nuage")]).toEqual([true, true, false, true]);
      expect(shop.st.moves).toMatchObject([{ n: -10_000, t: expect.stringMatching(/^Familier /) as string, s: "en attente de Royaume Games" }, { t: "Secret trouvé : La grotte", n: 150, s: "reçu" }, { t: "Émote Dragon", n: -16_000 }, { t: "Tenue Couettes", off: true, s: "refusé, rien n'a été payé" }]);
      expect(shop.letterDue(true)).toBe(true);
      // The page can't give itself anything.
      shop.give("pet", "renard");
      shop.down = true;
      expect([shop.owns("pet", "renard"), shop.down]).toEqual([false, false]);
    });
  });

  it("keeps every Option a player can choose", () => {
    const shapes = gameOptions.shape as Record<string, { safeParse: (value: unknown) => { success: boolean } }>;
    const offered = (CHOICES as [string, string, [unknown, string][] | (() => [unknown, string][]), string?][]).filter((c) => c[3] !== "dev");
    for (const [name, key, list] of offered) for (const [value] of typeof list === "function" ? list() : list) expect(shapes[key]?.safeParse(value).success, `${name} ${String(value)}`).toBe(true);
    expect(new Set([...offered.map((c) => c[1]), "mix"])).toEqual(new Set(Object.keys(shapes)));
  });

  it("lets the doors do what they do", () => {
    for (const b of (buildings as Building[]).filter((x) => !x.closed)) {
      const deep = Math.max(0, (b.out.x ? b.w : b.d) / 2 - 5.5);
      const inside = at(b.mid.x + b.out.x * deep, b.mid.z + b.out.z * deep, 0);
      // S.near, engine/loop.js: E works 4.5 m from the door.
      for (const from of around(b.door, 4.4)) expect(throughDoor(from, inside, houses), b.name).toBe(true);
      const out = at(b.door.x + b.out.x * 2.1, b.door.z + b.out.z * 2.1, 0);
      for (const from of [b.mid, inside]) expect(throughDoor(from, out, houses), b.name).toBe(true);
    }
    // The sewers are left from any of their rooms, the sluice at the far end too, and entered at the foot of the stair.
    const [sewers] = (buildings as (Building & { kind: string; foot: [number, number, number] })[]).filter((b) => b.kind === "sewers");
    if (!sewers) throw new Error("no sewers");
    const { door, foot } = sewers;
    const head = at(door.x + 2.1, door.z, 0);
    for (const [x, y, z] of [[90, -14, -40], [88, -14, -20], [110, -14, 11], [58, -14, -1], [82, -14, 11], foot] as [number, number, number][]) expect(throughDoor(at(x, z, y), head, houses), String([x, z])).toBe(true);
    for (const from of around(door, 4.4)) expect(throughDoor(from, at(foot[0], foot[2], foot[1]), houses)).toBe(true);
    expect(throughDoor(at(90, -40, 0), head, houses)).toBe(false);
    expect(throughDoor(at(0, 100, 0), at(0, -20, 0), houses)).toBe(false);
    for (const z of [272, 232, 196]) expect(onArrivalWay(at(0, z, 0))).toBe(true);
  });
});
