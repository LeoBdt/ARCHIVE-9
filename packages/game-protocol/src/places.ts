import { biome } from "./land.ts";
import { ARRIVAL, RUN_SPEED } from "./rules.ts";

// Where the kingdom's places are, for the server: it draws nothing, and still has to know whether someone stands where they say
// they found something. The numbers are the game's own; apps/game/src/client/net/places.test.ts builds the world and compares.

export const FOUND_KINDS = ["zone", "sub", "secret", "archive"] as const;
/** A land, a place in it, a secret, one of the nine units. */
export type FoundKind = (typeof FOUND_KINDS)[number];

interface Point {
  x: number;
  y: number;
  z: number;
}
type Shape = (p: Point, m: number) => boolean;
/** Where each public channel's house stands: its number in PLOTS. */
export type Houses = ReadonlyMap<string, number>;

/** A page reads where you are ten times a second: at a run, you may have gone this much further when it says so. */
export const LATE_M = RUN_SPEED / 10;

const near =
  (x: number, z: number, r: number): Shape =>
  (p, m) =>
    Math.hypot(p.x - x, p.z - z) < r + m;
const box =
  (x: number, z: number, w: number, d: number): Shape =>
  (p, m) =>
    p.x > x - m && p.x < x + w + m && p.z > z - m && p.z < z + d + m;
const either =
  (...shapes: Shape[]): Shape =>
  (p, m) =>
    shapes.some((s) => s(p, m));
/** A land has no edge to widen: any point that close to you will do. */
const landIs =
  (n: number): Shape =>
  (p, m) =>
    [0, 1, 2, 3, 4, 5, 6, 7, 8].some((k) => biome(p.x + (k ? m * Math.cos(k * Math.PI / 4) : 0), p.z + (k ? m * Math.sin(k * Math.PI / 4) : 0)) === n);

/** Rooms you walk into, by the kind of their building: x, z, width, depth. The archives grow with the dossiers: this is as deep as they get. */
export const HALLS = {
  keep: [-11, -40, 22, 26],
  tri: [26, 20, 20, 16],
  waiting: [28, -8, 20, 16],
  atelier: [-48, -10, 22, 20],
  archives: [-48, -42, 30, 24.6],
  treasury: [26, -44, 22, 16],
  printery: [30, -24, 18, 12],
  spells: [-46, 23, 12, 10],
  shop: [12.1, 172.9, 12.8, 17.2],
  chronicles: [-27, 140, 18, 14],
} as const satisfies Record<string, [number, number, number, number]>;
const hall = (id: keyof typeof HALLS): Shape => {
  const [x, z, w, d] = HALLS[id];
  return box(x, z, w, d);
};
/** These two are out in the orchards; the others are in the castle. */
const OUTER_HALLS: readonly string[] = ["shop", "chronicles"];

/** The town's plots, in the order the channels take them (PLACES_ALL in world/town.js): their north-west corners. */
export const PLOTS: readonly (readonly [number, number])[] = [
  [27, 67], [-41, 67], [48, 67], [-62, 67], [48, 93], [-62, 93], [69, 67], [-83, 67], [6, 125], [27, 99],
  [-41, 99], [27, 125], [48, 125], [-62, 125], [69, 99], [-83, 99], [-83, 125], [6, 149], [-41, 175], [-62, 149],
  [48, 175], [-62, 175], [-83, 149], [69, 175], [-83, 175], [93, 125], [110, 99], [114, 125], [131, 99], [135, 125],
  [-104, 149], [-104, 175], [91, 175], [93, 149], [152, 99], [156, 125], [-125, 149], [-125, 175], [112, 175], [114, 149],
  [173, 99], [177, 125], [-146, 149], [-146, 175], [133, 175], [135, 149], [194, 99], [198, 125], [-167, 149], [-167, 175],
  [154, 175], [156, 149], [-188, 149], [-188, 175], [175, 175], [177, 149], [-209, 149], [-209, 175], [196, 175], [198, 149],
];
export const PLOT_SIZE = [14, 12] as const;
/** The streets' middles. The first two are always there, from end to end; the third comes with its first house. */
const STREETS = [86, 118, 168];
const STREET_ENDS = [-86, 90] as const;
const STREET_HALF = 3;
/** The grass kept clear around what is built. */
const CLEAR = 6;
const plot = (n: number): Shape => {
  const [x, z] = PLOTS[n] ?? [NaN, NaN];
  return box(x, z, ...PLOT_SIZE);
};

/** Which plot each rank gets, in the ranks' order; the last ones have none when the land is full. */
export function placesOf(ranks: readonly number[], count: number): (number | undefined)[] {
  const own = new Set(ranks.filter((r) => r < count));
  const gaps = Array.from({ length: count }, (_, k) => k).filter((k) => !own.has(k));
  return ranks.map((r) => (r < count ? r : gaps.shift()));
}

/** `channels`: every public one the bot ever listened to, with its rank among all of them. */
export function housesOf(channels: readonly { id: string; place: number }[]): Houses {
  const plots = placesOf(
    channels.map((c) => c.place),
    PLOTS.length,
  );
  return new Map(
    channels.flatMap((c, k) => {
      const n = plots[k];
      return n === undefined ? [] : [[c.id, n] as const];
    }),
  );
}

/** The square with the first two streets, then every house and every street that grew past it. */
function inTown(p: Point, m: number, houses: Houses): boolean {
  if (box(-92, 59, 206, 84)(p, m)) return true;
  const used = [...houses.values()];
  if (used.some((n) => plot(n)(p, m + CLEAR))) return true;
  return STREETS.some((street, k) => {
    const middles = used.flatMap((n) => {
      const [x = 0, z = 0] = PLOTS[n] ?? [];
      return Math.abs(z + PLOT_SIZE[1] / 2 - street) < 16 ? [x + PLOT_SIZE[0] / 2] : [];
    });
    if (k === 2 && !middles.length) return false;
    const west = Math.min(STREET_ENDS[0], ...middles.map((x) => x - 3));
    const east = Math.max(STREET_ENDS[1], ...middles.map((x) => x + 3));
    return box(west, street - STREET_HALF, east - west, 2 * STREET_HALF)(p, m + CLEAR);
  });
}

/** The square over the sewers, part of the castle. */
const sewerSquare = box(59, 15, 30, 26);
/** The top of their stair, where one goes in and comes out. */
const stairHead = box(83.6, 32.6, 5, 3);
/** Under it and the meadow (world/sewers-plan.js in the client): the stair and its landing, the cistern, the hideout, the store, the gallery, the sluice. */
const under =
  (top: number, room: Shape): Shape =>
  (p, m) =>
    // The meadow over the cistern is at 0, the stair's first step at -0.33.
    p.y < Math.min(top + m, -0.1) && room(p, m);
const sewers = either(
  under(-1, either(box(66.4, 31, 17.2, 4.6), box(62, -9, 40, 40))),
  under(-8.8, either(box(55.5, -6.5, 6.5, 11), box(102, 4, 12.4, 14), box(87, -34.2, 6, 25.2))),
  under(-6, box(83, -46, 14, 11.8)),
);
const TENTS = [
  [-17.5, 66.5],
  [-10, 66.5],
  [18, 66.5],
  [18, 77],
] as const;
/** Under the archives, as far as it can go under the courtyard. */
const cellar: Shape = (p, m) => p.y < -2.1 + m && box(-50, -45.4, 34, 92.4)(p, m);
const crypt: Shape = (p, m) => p.y < -0.5 + m && either(box(-10, -38, 20, 24), box(10, -33, 2.5, 3), box(12.5, -33.5, 3, 15))(p, m);

/** The other places, with the land each belongs to. */
const SPOTS: Record<string, { land: string; shape: Shape }> = {
  "keep-room": { land: "castle", shape: (p, m) => p.y > 7.1 - m && hall("keep")(p, m) },
  cellar: { land: "castle", shape: cellar },
  crypt: { land: "castle", shape: crypt },
  sewers: { land: "castle", shape: sewers },
  drawbridge: { land: "castle", shape: box(-6, 48, 12, 11) },
  well: { land: "castle", shape: near(0, 12, 5) },
  "voice-tents": { land: "town", shape: either(...TENTS.map(([x, z]) => box(x - 4, z - 4, 8, 8))) },
  cave: { land: "cherry-woods", shape: (p, m) => p.y < 4 + m && box(-188, -88, 15, 8)(p, m) },
  "willow-islet": { land: "cherry-woods", shape: near(-126, -18, 5) },
  waterfall: { land: "cherry-woods", shape: near(-166, -78, 20) },
  lake: { land: "cherry-woods", shape: (p, m) => ((p.x + 122.5) / (34 + m)) ** 2 + ((p.z + 18.5) / (27 + m)) ** 2 < 1 },
  graveyard: { land: "pine-woods", shape: box(100, -124, 36, 32) },
  "stone-circle": { land: "meadows", shape: near(-134, 126, 13) },
  mill: { land: "meadows", shape: near(-112, 63, 17) },
  farm: { land: "orchards", shape: box(20, 134, 78, 36) },
  "south-pass": { land: "orchards", shape: (p, m) => p.z > 176 - m && Math.abs(p.x) < 34 + m },
  watchtower: { land: "meadows", shape: near(160, -20, 15) },
  belvedere: { land: "foothills", shape: (p, m) => p.y > 10 - m && p.x > -13 - m && p.x < 16 + m && p.z < -185 + m },
};

/** No rock higher than 3 m stands nearer the middle: the server knows no ground, and asks no more of the foothills. */
export const FOOTHILLS_FROM = 170;

const LANDS: Record<string, (p: Point, m: number, houses: Houses) => boolean> = {
  castle: either(box(-60, -56, 120, 112), box(-6, 56, 12, 3), sewerSquare),
  town: inTown,
  foothills: (p, m) => Math.hypot(p.x, p.z) > FOOTHILLS_FROM - m,
  "rust-woods": landIs(1),
  "pine-woods": landIs(2),
  "cherry-woods": landIs(3),
  orchards: landIs(4),
  meadows: landIs(0),
};
export const LAND_IDS = Object.keys(LANDS);

/** Each within so many metres of its point (SECRETS in world/surroundings.js, the last one in world/dovecote.js). */
const SECRETS: Record<string, readonly [x: number, z: number, r: number]> = {
  "la-grotte": [-182, -84, 6],
  "le-cimetiere-des-fragments": [118, -108, 8],
  "le-belvedere": [2, -195, 9],
  "la-bouteille-a-la-mer": [-126, -18, 3.2],
  "le-cercle-de-pierres": [-134, 126, 5],
  "la-borne-zero": [7.4, 196, 4],
  "le-coffre-englouti": [6.3, 53.8, 2.2],
  "le-pigeonnier-oublie": [148.8, 34, 5],
};
export const SECRET_IDS = Object.keys(SECRETS);
/** The one that gives the map its bird. */
export const BIRD_SECRET = "le-pigeonnier-oublie";

/** Between the crypt's vault and the keep's upper room: the floor the halls are entered by. */
const onGroundFloor = (p: Point): boolean => p.y > -0.5 && p.y < 7.1;
const roomOf = (id: keyof typeof HALLS): Shape => {
  const room = hall(id);
  return (p) => onGroundFloor(p) && room(p, 0);
};
/** A deck, by its edges: from the last steps up to it, a jump included, not from the ground under it. */
const deck =
  (x: number, z: number, w: number, d: number, floor: number): Shape =>
  (p) =>
    p.y > floor - 1.2 && p.y < floor + 2.5 && box(x, z, w, d)(p, 0);
/**
 * Where each unit is met: in its own room, or on its own deck. No margin for a late position here: the page says where it stands before
 * it says who it met, and a metre and a half more would go through the walls.
 */
const UNITS: Record<string, Shape> = {
  "1": roomOf("tri"),
  "2": roomOf("atelier"),
  "3": roomOf("archives"),
  "4": roomOf("keep"),
  "5": deck(47.5, 43.5, 9, 9, 12.6),
  "6": roomOf("printery"),
  "7": deck(-4.1, 44.8, 8.2, 7.2, 5.5),
  "8": roomOf("treasury"),
  "9": roomOf("keep"),
};
export const ARCHIVE_IDS = Object.keys(UNITS);

const SALON = /^salon-(\d{17,20})$/;
const salonPlot = (id: string, houses: Houses) => houses.get(SALON.exec(id)?.[1] ?? "");

function inSub(id: string, p: Point, m: number, houses: Houses): boolean {
  if (Object.hasOwn(HALLS, id)) return hall(id as keyof typeof HALLS)(p, m);
  if (Object.hasOwn(SPOTS, id)) return SPOTS[id]?.shape(p, m) ?? false;
  const n = salonPlot(id, houses);
  return n !== undefined && plot(n)(p, m);
}

const landOfHall = (id: string) => (OUTER_HALLS.includes(id) ? "orchards" : "castle");

/** A place brings its land with it, even where the land's own edge passes through. */
function inLand(id: string, p: Point, m: number, houses: Houses): boolean {
  if (!Object.hasOwn(LANDS, id)) return false;
  // What is built stands on a land without being it.
  const built = id !== "castle" && (LANDS.castle?.(p, -m, houses) === true || (id !== "town" && inTown(p, -m, houses)));
  if (!built && LANDS[id]?.(p, m, houses)) return true;
  return Object.keys(HALLS).some((h) => landOfHall(h) === id && inSub(h, p, m, houses)) || Object.values(SPOTS).some((s) => s.land === id && s.shape(p, m));
}

/** Whether someone standing there may say they found that. False for anything that isn't of this world. */
export function standsAt(kind: FoundKind, id: string, p: Point, houses: Houses, m: number = LATE_M): boolean {
  switch (kind) {
    case "zone":
      return inLand(id, p, m, houses);
    case "sub":
      return inSub(id, p, m, houses);
    case "secret": {
      const at = Object.hasOwn(SECRETS, id) ? SECRETS[id] : undefined;
      return at !== undefined && near(...at)(p, m);
    }
    case "archive":
      return Object.hasOwn(UNITS, id) && (UNITS[id]?.(p, m) ?? false);
  }
}

/** Where the bird sets you down outside a building, and what you must have found to be taken there. */
const PINS: readonly { x: number; z: number; kind: "zone" | "sub"; id: string }[] = [
  { x: 0, z: 66, kind: "zone", id: "town" },
  { x: 87, z: 34.5, kind: "sub", id: "sewers" },
  { x: 4, z: 17, kind: "sub", id: "well" },
  { x: 0, z: 196, kind: "sub", id: "south-pass" },
  { x: -112, z: 63, kind: "sub", id: "mill" },
  { x: -96, z: -17.8, kind: "sub", id: "lake" },
  { x: 84.5, z: 142, kind: "sub", id: "farm" },
  { x: -166, z: -71, kind: "sub", id: "waterfall" },
  { x: 18.4, z: -20, kind: "sub", id: "crypt" },
  // The map asks for the keep's upper room, the first of its two places.
  { x: 0, z: -11.4, kind: "sub", id: "keep-room" },
];
/** The bird stops this far from a door at most: 2.6 m, and a metre to spare. */
const DOORSTEP = 3.6;

/** Whether the bird may set someone down there, with what they found. */
export function birdLands(p: Point, found: (kind: FoundKind, id: string) => boolean, houses: Houses): boolean {
  if (!found("secret", BIRD_SECRET)) return false;
  if (PINS.some((pin) => Math.hypot(p.x - pin.x, p.z - pin.z) < 1 && found(pin.kind, pin.id))) return true;
  if (Object.keys(HALLS).some((id) => found("sub", id) && hall(id as keyof typeof HALLS)(p, DOORSTEP))) return true;
  return [...houses].some(([channel, n]) => found("sub", `salon-${channel}`) && plot(n)(p, DOORSTEP));
}

/** The way in by the south gate: from the bottom of the gorge to where the arrival ends. */
export const onArrivalWay = (p: Point): boolean => Math.abs(p.x - ARRIVAL.x) < 3 && p.z > 172 && p.z < 275;

/** In and out of the same building: a door puts you a few metres past its threshold. */
export function throughDoor(from: Point, to: Point, houses: Houses): boolean {
  const both = (shape: Shape) => shape(from, DOOR_M) && shape(to, DOOR_M);
  return Object.keys(HALLS).some((id) => both(hall(id as keyof typeof HALLS))) || both(either(cellar, hall("archives"))) || both(either(crypt, box(12, -34, 7, 16))) || both(either(sewers, stairHead)) || [...houses.values()].some((n) => both(plot(n)));
}
/** From the doorstep where the game offers the door to the furthest it leaves you behind it. */
const DOOR_M = 6;
