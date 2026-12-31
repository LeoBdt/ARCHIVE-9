import { SEW } from "./sewers-hook.js";
import { LOAD2 } from "../ui/loading2/switch.js";
import { biome } from "@archive-9/game-protocol/land";
import { REDUCED, T, V, pick, rng } from "../engine/boot.js";
import { CH } from "../data/server-data.js";
import { Vox, add, afterYou, h2, pixTex, sh, simT, solid, stone, vnoise } from "../engine/three-setup.js";
import { g4In } from "../engine/grain-named.js";
import { tileMap } from "../engine/tiles.js";
import { SURF, surfAs, surfMean } from "../engine/surfaces.js";
import { g3Built } from "../engine/grain-fitted.js";
import { g4Sludge, g4Water } from "../engine/grain-named-rules.js";
import { natCrop, natOff, natOn } from "../engine/surfaces-nature.js";
import { FM, fmPatchTile } from "./shapes.js";
import { treeBush, treeFir, treeLarch, treeLeafy } from "./trees.js";
import { snd } from "../sound/sound.js";
import { MAIN_W, PLAZA, ROADS, ROAD_X, SHOP_PATH, SHOP_PLOT, SLOTS, STREET_W, TOWN_CLEAR, TRAIL_W, onStreet, townLay } from "./town.js";
import { plainAt, reliefAt, reliefLay } from "./relief.js";
import { CELLAR, archiveLay, cellarCut as cellarHole, cutOut, underCellar } from "./archive-plan.js";
import { SQ } from "./squares-hook.js";
import { MORE } from "./more-hook.js";
import { passCarve } from "./pass-carve.js";
import { rl2Dip, reliefGround } from "./relief-slopes.js";
import { posteBarrel, posteCrate, posteLamp } from "./stations.js";
import { player } from "../actors/people.js";

/* ---------- world: ground, moat, roads, nature ---------- */
export const CX = 52, CZ = 48, MX = 60, MZ = 56, WORLD = 224;
export const inCastle = (x, z) => x >= -CX && x < CX && z >= -CZ && z < CZ;
export const inMoat = (x, z) => x >= -MX && x < MX && z >= -MZ && z < MZ && !inCastle(x, z);
// the lake, cut along whole 1 × 1 cells like all water (see inWater)
const inLake = (x, z) => ((Math.floor(x) + 122.5) / 24) ** 2 + ((Math.floor(z) + 18.5) / 17) ** 2 < 1;
// the sewers: a pit east of the moat. A ledge all around (y -2), the sludge channel in the middle
export const SW = { x0: 64, x1: 84, z0: 20, z1: 36 }, FIELDS = [[-132, 72, 34, 30], [24, 140, 42, 22], [120, 58, 28, 24]], RIM = 316;
export const inSewer = (x, z) => x >= SW.x0 && x < SW.x1 && z >= SW.z0 && z < SW.z1;
export const inSludge = (x, z) => x >= SW.x0 + 3 && x < SW.x1 - 3 && z >= SW.z0 + 3 && z < SW.z1 - 3;
export const nearSewer = (x, z) => x > SW.x0 - 5 && x < SW.x1 + 5 && z > SW.z0 - 5 && z < SW.z1 + 5;
/* --- crops: you walk in them, not on them. Nothing stops you; the soil is the ground; they lean away from you and sway in the wind.
   One instanced mesh per field; the bending is done on the graphics card from your position (uP), nothing moves on the CPU.
   h: height of a tuft (you are 1.9 tall: knee 0.5, waist 1.05); step: along a row; row: between rows; bend / squash: how much they give way.
   gate: the side of the fence that opens and where along it (the side that faces the road or the trail you come by) --- */
const CROPS = [
  { kind: "cereal", h: 1.05, step: 0.55, row: 1.1, stalk: "#b39a3c", head: "#e2c455", bend: 0.9, squash: 0.35, gate: ["e", 84] },
  { kind: "cabbage", h: 0.45, step: 0.9, row: 1.2, stalk: "#4f8a3a", head: "#8fc06a", bend: 0.5, squash: 0.15, gate: ["w", 151] },
  { kind: "cereal", h: 0.8, step: 0.55, row: 1.1, stalk: "#b07a36", head: "#dca048", bend: 0.9, squash: 0.35, gate: ["w", 70] },
];
export const inField = (x, z) => FIELDS.findIndex(([a, b, w, d]) => x > a && x < a + w && z > b && z < b + d);
export let CROP_U;
let RUSTLE;
// the crypt under the keep (the admins' room, 47-chronicles-admin.js): a closed box under the ground. y: its floor, top: its ceiling.
// It is reached by a stair well in the court, along the keep's east wall (open to the sky), then a passage under that wall.
export const CRYPT = { x0: -10, x1: 10, z0: -38, z1: -14, y: -5, top: -0.5 };
// where the ground is the crypt's floor: the room, the passage (its ceiling at -2), the stair well
export const CRYPT_WAYS = [[CRYPT.x0, CRYPT.z0, CRYPT.x1, CRYPT.z1], [10, -33, 12.5, -30], [12.5, -33.5, 15.5, -18.5]];
// what is laid flat over the castle's holes: the cellar's stair, and the well when it is one (well-room.js)
export const cellarCut = (r) => (MORE.well ? cellarHole(r).flatMap((q) => cutOut(q, MORE.well)) : cellarHole(r));
// the castle's foundation stops over all of it (walls included); the court's paving only over the well
const CRYPT_CUT = [-10.5, -38.5, 16, -13.5], CRYPT_WELL = [12, -34, 16, -18];
export const inCrypt = (x, z) => x >= CRYPT.x0 && x < CRYPT.x1 && z >= CRYPT.z0 && z < CRYPT.z1;
export const underCrypt = (x, z) => CRYPT_WAYS.some(([a, b, c, d]) => x >= a && x < c && z >= b && z < d);
/* ---------- the land: a flat kingdom inside a ring of mountains (one height per 4 × 4 cell) ---------- */
// dirt trails from the roads' ends to what there is to find, and the brook from the pond to the lake
export const TRAILS = [
  [[-86, 86], [-90, 70], [-102, 60], [-105, 34], [-101, 4], [-96.5, -15]],
  [[-96.5, -21], [-100, -40], [-124, -62], [-140.5, -70.9], [-148, -70.9], [-164, -71], [-171, -76], [-171, -79]],
  [[90, 86], [94, 66], [92, 44], [96, 8], [102, -58], [102, -92], [118, -95]],
  [[102, -92], [96, -128], [64, -170], [42, -186.5]],
  [[-86, 118], [-104, 122], [-124, 125]],
  [[90, 118], [88, 132], [84, 143]],
], BROOK = [[-147, -79], [-141, -62], [-137, -46], [-131, -33]];
export const segDist = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
export const lineDist = (L, x, z) => { let d = 1e9; for (let i = 0; i < L.length - 1; i++) d = Math.min(d, segDist(x, z, L[i], L[i + 1])); return d; };
export const onTrail = (x, z, m = 0) => TRAILS.some((L) => lineDist(L, x, z) < TRAIL_W + m), onBrook = (x, z, m = 0) => lineDist(BROOK, x, z) < 2.1 + m;
// water is cut along whole 1 × 1 cells, so the shore you see is the one you walk on: the lake, the pond (it reaches the cliff under the waterfall), the brook
export const POND = [-158, -84, 12, 10];
const inPond = (x, z) => { const X = Math.floor(x) + 0.5, Z = Math.floor(z) + 0.5; return ((X - POND[0]) / POND[2]) ** 2 + ((Z - POND[1]) / POND[3]) ** 2 < 1 || (X > -172 && X < -168 && Z > -88 && Z < -80); };
const inBrook = (x, z) => x > -152 && x < -126 && z > -84 && z < -28 && lineDist(BROOK, Math.floor(x) + 0.5, Math.floor(z) + 0.5) < 1.6;
export const inWater = (x, z) => inLake(x, z) || inPond(x, z) || inBrook(x, z);
export const MC = 4, MN = 160, MO = -320, MH = new Float32Array(MN * MN), CAVE = new Map();
export const mIdx = (x, z) => { const i = Math.floor((x - MO) / MC), j = Math.floor((z - MO) / MC); return i < 0 || j < 0 || i >= MN || j >= MN ? -1 : i + j * MN; };
export const mountAt = (x, z) => { const k = mIdx(x, z); return k < 0 ? 90 : MH[k]; }; // where the houses and the streets go (23-town.js): the mountains leave them their ground
// how far from the town's ground (0 on it): the rock rises from there at 45 degrees at most, no wall over a garden
const townDist = (x, z) => { let d = 1e9; for (const [a, b, c, e] of TOWN_CLEAR) d = Math.min(d, Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - e))); return d; };
// carve: set (or change) the height of every cell of a rectangle
const carve = (x0, z0, x1, z1, h) => { for (let x = x0; x < x1; x += MC) for (let z = z0; z < z1; z += MC) { const k = mIdx(x + 2, z + 2); if (k >= 0) MH[k] = typeof h === "function" ? h(MH[k]) : h; } };
const atLeast = (n) => (h) => Math.max(h, n); // 24-relief.js: the height of the open land, once the town and the rock are known
// y: where your feet are. Only the archives' cellar and the new sewers ask: the courtyard and the meadow lie over them
export const groundAt = (x, z, y = 0) => (SEW.live && SEW.ground(x, z, y) !== null ? SEW.ground(x, z, y) : MORE.ground?.(x, z, y) ?? groundOf(x, z, y));
const groundOf = (x, z, y) => (underCellar(x, z, y) ? CELLAR.FLOOR : inMoat(x, z) ? -1.1 : inWater(x, z) ? -0.9 : !SEW.live && inSludge(x, z) ? -2.75 : !SEW.live && inSewer(x, z) ? -2 : underCrypt(x, z) ? CRYPT.y : mountAt(x, z) || reliefAt(x, z));
// the mountains are built in seventeen pieces that fade one by one: sixteen slices of the ring, and the rock around the cave
const partAt = (x, z) => (x >= -200 && x < -172 && z >= -104 && z < -64 ? 16 : Math.floor(((Math.atan2(z, x) + Math.PI) / (2 * Math.PI)) * 16) % 16);
// how high the rock stands at (x, z) for the camera. In the cave its rock is open, cut at 2.2 like the walls of a room
export const inCave = (p) => CAVE.has(mIdx(p.x, p.z));
// the land changes as you walk: 0 meadows, 1 autumn woods (east), 2 dark pines (north-east), 3 birches and blossom (west), 4 orchards and farmland (south)
export { biome };
export const GROUND = [["#38622f", "#3f6e36", "#447a3a", "#4a7f3e", "#528a44"], ["#5a6a2f", "#657532", "#6f7d36", "#7a8438", "#868a3c"], ["#274a2c", "#2c5230", "#315a34", "#366238", "#3b6a3c"], ["#3f7a3e", "#478545", "#4f904b", "#589a52", "#62a45a"], ["#4a7a35", "#55853a", "#5f8f3f", "#6a9944", "#74a349"]];
// where nature must not grow (fields, yards, door paths, things built outdoors, where the map drops you): [x0, z0, x1, z1]
export const KEEP = [[-100, -24, -92, -12], [-169, -74, -163, -68]];
// flagstone lanes of the courtyard: from the gate to the keep, and to every door
const inLane = (x, z) => (x >= -4 && x < 4 && z >= -14 && z < 48) || (z >= -2 && z < 2 && x >= -26 && x < 28) || (z >= 26 && z < 30 && x >= -36 && x < 26) || (x >= -18 && x < -14 && z >= -14 && z < 2) || (z >= -14 && z < -12 && x >= -36 && x < -14) || (x >= -36 && x < -34 && z >= -22 && z < -12) || (x >= 16 && x < 20 && z >= -38 && z < 2) || (z >= -38 && z < -34 && x >= 16 && x < 26) || (z >= -20 && z < -16 && x >= 16 && x < 30) || Math.hypot(x + 1, z + 1 - 12) < 7.5;
// everything static and small (props, furniture) goes in `deco`, built once the world is laid out
// flora: flowers, tufts, reeds, lily pads: you walk through them
export let deco;
export let flora; // (plants: not hard ground, 10-zz-fleurs.js)
export const barrel = (x, z, v = deco) => { posteBarrel(v, x, z); solid(x, 0, z, 0.9, 1.15, 0.9); };
export const crate = (x, z, s = 1, y = 0, v = deco) => { posteCrate(v, x, z, s, y); if (!y) solid(x, 0, z, s, s, s); };
export const lanterns = [];
export const bush = (x, z, s = 1, v = deco, c = "#2f6b34") => { return treeBush(x, z, s, v, c);  };
export const lantern = (x, z, v = deco) => { posteLamp((...a) => v.box(...a), x, 0, z); solid(x, 0, z, 0.25, 3.2, 0.25); lanterns.push(V(x + 0.12, 2.9, z + 0.12)); };
export const planter = (x, z, w, d, v = deco) => { v.box(x, 0, z, w, 0.5, d, "#7d7d8c").box(x + 0.2, 0.5, z + 0.2, w - 0.4, 0.05, d - 0.4, "#4a3a26"); solid(x, 0, z, w, 0.5, d); const r = rng(Math.round(x * 13 + z * 7) + 500); for (let i = 0; i < w * d * 1.6; i++) { const fx = x + 0.3 + r() * (w - 0.8), fz = z + 0.3 + r() * (d - 0.8); v.box(fx, 0.55, fz, 0.12, 0.3, 0.12, "#2f6b34").box(fx - 0.06, 0.85, fz - 0.06, 0.24, 0.2, 0.24, pick(["#b3202f", "#f5d76e", "#e9e9ee", "#c4a0ff"], r)); } };
export const banner = (x, y, z, along, c, v = deco, len = 4) => surfAs(v, (hex) => (hex === c ? "cloth" : undefined), () => { if (along === "x") v.box(x, y - len, z, 1.4, len, 0.12, c).box(x, y - len - 0.4, z, 0.5, 0.4, 0.12, c).box(x + 0.9, y - len - 0.4, z, 0.5, 0.4, 0.12, c).box(x - 0.15, y, z - 0.05, 1.7, 0.18, 0.22, "#5a3a1e"); else v.box(x, y - len, z, 0.12, len, 1.4, c).box(x, y - len - 0.4, z, 0.12, 0.4, 0.5, c).box(x, y - len - 0.4, z + 0.9, 0.12, 0.4, 0.5, c).box(x - 0.05, y, z - 0.15, 0.22, 0.18, 1.7, "#5a3a1e"); });
// trees: [trunk, leaves, lighter, darker, top]. Oaks in the meadows, maples in the east, cherry blossom and birches in the west, apple trees in the south
export const OAK = ["#5a3a1e", "#2f6b34", "#3a7a3a", "#285c30", "#4a8a44"], BLOSSOM = ["#4a2f2a", "#e58fb1", "#f2a7c3", "#cc7a9c", "#f9c4d8"], APPLE = ["#5a3a1e", "#3a7a3a", "#4a8a44", "#2f6b34", "#58994e"], WILLOW = ["#5a4a2e", "#7aad42", "#8fbf4a", "#6a9a3a", "#a4cc5a"];
export const AUTUMN = [["#5a3a1e", "#c8622a", "#d9772b", "#a84a22", "#e0913a"], ["#5a3a1e", "#b3402a", "#c4502e", "#8f3222", "#d9652f"], ["#5a3a1e", "#d9a53a", "#e0b83a", "#b8862e", "#edd05a"]], DARKPINE = ["#16483a", "#123c30"];
export const oak = (x, z, r, v = deco, C = OAK) => { return treeLeafy(x, z, r, v, C);  };
export const pine = (x, z, r, v = deco, C = ["#1f6a45", "#1a5a3a"]) => { return treeFir(x, z, r(), v, C);  };
export const birch = (x, z, r, v = deco) => { return treeLeafy(x, z, r, v, null, 1);  };
export const dead = (x, z, r, v = deco) => { natOn("dead"); const s = 0.9 + r() * 0.5; v.box(x - 0.25, 0, z - 0.25, 0.5, 3.4 * s, 0.5, "#4a3a2e").box(x + 0.25, 2 * s, z - 0.1, 1.1 * s, 0.2, 0.2, "#4a3a2e").box(x + 1.1 * s, 2 * s, z - 0.1, 0.2, 0.9 * s, 0.2, "#4a3a2e").box(x - 1.2 * s, 2.7 * s, z - 0.1, 1 * s, 0.2, 0.2, "#4a3a2e").box(x - 0.1, 3 * s, z + 0.25, 0.2, 0.2, 0.9 * s, "#4a3a2e"); natOff(); };
export const fence = (x0, z0, x1, z1, v = deco) => g3Built(() => { if (x0 === x1) solid(x0 - 0.15, 0, Math.min(z0, z1), 0.3, 1.1, Math.abs(z1 - z0)); else solid(Math.min(x0, x1), 0, z0 - 0.15, Math.abs(x1 - x0), 1.1, 0.3); const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 2); for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n; v.box(x - 0.12, 0, z - 0.12, 0.24, 1.1, 0.24, "#5a3a1e"); } if (x0 === x1) v.box(x0 - 0.06, 0.45, Math.min(z0, z1), 0.12, 0.14, Math.abs(z1 - z0), "#6b4527").box(x0 - 0.06, 0.85, Math.min(z0, z1), 0.12, 0.14, Math.abs(z1 - z0), "#6b4527"); else v.box(Math.min(x0, x1), 0.45, z0 - 0.06, Math.abs(x1 - x0), 0.14, 0.12, "#6b4527").box(Math.min(x0, x1), 0.85, z0 - 0.06, Math.abs(x1 - x0), 0.14, 0.12, "#6b4527"); });
// (the tile draws the setts, each its tone: a whole metre in the way's mean colour. The ruts run along the streets, x, and along the main road, z)
export const cobble = (x, z, v = deco, pal = COBBLE.main) => {  SURF.run = pal === COBBLE.street ? 0 : 2; v.top(x, 0.08, z, 1, 1, surfMean(pal)); SURF.run = null; return v; };
// the ways by rank, the paler the higher: the main road, the streets, the frame and the heart of a crossing, the kerbs; a trail and its verge
export const COBBLE = { bed: "#7a7262", main: ["#a89f8b", "#c2b79e", "#b3aa95", "#9a927f"], street: ["#968e7c", "#aba18a", "#a0977f", "#8b8371"], frame: ["#6f685a", "#787061"], heart: ["#d2c9b2", "#c8bea5"], kerb: ["#6b6b75", "#5f5f69"] };
export const EARTH = { path: ["#b59c6c", "#a98f60", "#bfa779"], verge: ["#5c5334", "#544b2f"] };
// the grass: one 64 px texture over 16 m (a texel is 0.25 m, three screen pixels at the usual 27 m), blades and specks that multiply the tile's own
// green. No triangle more; it fades to a flat tone far away (mipmaps), so it never shimmers. Kept within 14 % of the tile: things to click stay out
export let grassMat;
export let water, sludge;
// a crop's material: the tuft leans away from you (within 1.7, from its foot up) and sways with a wave that crosses the field.
// The shadow pass gets the same bend (its own depth material), so a tuft's shadow follows it.
export function cropMat(c, depth) {
  const m = depth ? new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }) : new T.MeshLambertMaterial({ vertexColors: true }), U = { ...CROP_U, uB: { value: c.bend }, uS: { value: c.squash } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); natCrop(s, c, depth);
    s.vertexShader = "uniform vec3 uP; uniform float uT, uB, uS, uW;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      { vec4 bw = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec2 dv = bw.xz - uP.xz; float d = length(dv), k = clamp(1.0 - d / 1.7, 0.0, 1.0) * step(abs(bw.y - uP.y), 1.5), hy = clamp(transformed.y, 0.0, 1.2);
        transformed.xz += (d > 0.01 ? dv / d : vec2(0.0)) * k * hy * hy * uB + vec2(sin(uT * 1.6 + bw.x * 0.31 + bw.z * 0.17), cos(uT * 1.2 + bw.z * 0.27)) * 0.07 * uW * hy;
        transformed.y *= 1.0 - uS * k; }`);
  };
  return m;
}
// one field of one crop: tufts on rows across the soil, each a little bigger or smaller, a little lighter or darker
function cropField(c, fx, fz, fw, fd, seed) {
  const v = new Vox(), h = c.h, NB = 55; // no bottom face
  if (c.kind === "cereal") v.box(-0.2, 0, -0.2, 0.4, 0.72 * h, 0.4, c.stalk, false, NB).box(-0.24, 0.62 * h, -0.24, 0.48, 0.38 * h, 0.48, c.head, false, NB).box(-0.05, h, -0.05, 0.1, 0.12, 0.1, c.head, false, NB);
  else v.box(-0.42, 0.02, -0.12, 0.84, 0.16, 0.24, sh(c.stalk, 0.85), false, NB).box(-0.12, 0.02, -0.42, 0.24, 0.16, 0.84, sh(c.stalk, 0.85), false, NB).box(-0.3, 0, -0.3, 0.6, 0.3, 0.6, c.stalk, false, NB).box(-0.21, 0.3, -0.21, 0.42, 0.15, 0.42, c.head, false, NB);
  const geo = v.build(false).children[0].geometry, r = rng(77 + seed), spots = [];
  for (let z = fz + c.row / 2; z < fz + fd; z += c.row) for (let x = fx + c.step / 2; x < fx + fw; x += c.step) spots.push([x + (r() - 0.5) * 0.16, z + (r() - 0.5) * 0.12]);
  const m = new T.InstancedMesh(geo, cropMat(c, false), spots.length), M = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), p = new T.Vector3(), tint = new T.Color();
  spots.forEach(([x, z], k) => { const g = 0.85 + r() * 0.3; m.setMatrixAt(k, M.compose(p.set(x, 0.02 + reliefAt(x, z), z), q, s.set(0.9 + r() * 0.2, g, 0.9 + r() * 0.2))); m.setColorAt(k, tint.setScalar(0.88 + r() * 0.2)); });
  m.customDepthMaterial = cropMat(c, true); m.castShadow = m.receiveShadow = true;
  // your position for the bend, the clock for the wind; walking in tall crops rustles (once per frame, whichever field is drawn first)
  m.onBeforeRender = () => {
    CROP_U.uP.value.copy(player.position); CROP_U.uT.value = REDUCED ? 0 : simT;
    if (RUSTLE.t === simT) return; RUSTLE.t = simT; const p0 = player.position, f = inField(p0.x, p0.z), moved = RUSTLE.last.distanceTo(p0); RUSTLE.last.copy(p0);
    if (f >= 0 && CROPS[f].h >= 0.7 && moved > 0.02 && simT - RUSTLE.at > 0.32) { RUSTLE.at = simT; snd(pick(["cloth1", "cloth2", "cloth3"]), null, 0.16, 1.25 + Math.random() * 0.3); }
  };
  // drawn after you: what stands in front of your legs hides them, it never shows your dithered shape through (see ghost)
  add(afterYou(m));
}
export const groundPoint = (x, z) => ({ x, y: groundAt(x, z), z });

export function init() {
CROP_U = { uP: { value: new T.Vector3(0, -99, 0) }, uT: { value: 0 }, uW: { value: 1 } };
RUSTLE = { t: -1, at: 0, last: new T.Vector3() };
townLay(CH.map((c, i) => c.place ?? i)); archiveLay();
// the foot of the mountains wanders between 174 and 198 from the keep; never across a trail
for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
  const x = MO + i * MC + 2, z = MO + j * MC + 2, a = Math.atan2(z, x), t = (Math.hypot(x, z) - 186 - 12 * (vnoise(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 9) * 2 - 1)) / 64;
  if (t > 0 && !TRAILS.some((L) => lineDist(L, x, z) < 5)) MH[i + j * MN] = Math.min(84, 2 * Math.floor(townDist(x, z) / 2), 4 + 2 * Math.round(Math.min(t, 1.7) ** 0.85 * 30 * (0.45 + 0.75 * (1 - Math.abs(vnoise(x / 34 + 3, z / 34 + 7) * 2 - 1)) + 0.3 * vnoise(x / 11, z / 11))));
}
// the south pass (the road leaves the kingdom there), the belvedere on the north cliff, the waterfall and its cave in the west, a glade, the farm's bay, the graveyard's clearing, a rock for the old watchtower
carve(-8, 168, 8, 304, 0); carve(-16, 184, -8, 204, atLeast(14)); carve(8, 184, 16, 204, atLeast(14));
// outside the gate (88-arrival.js): the gorge you come by (16 wide, out to the plain), a forecourt 40 × 32 under the gate's wall (17 high: its rock is faced in 45-around.js), cliffs over both
carve(-20, 212, 20, 244, 0); for (const s of [-1, 1]) { const a = (x0, x1) => (s < 0 ? [-x1, -x0] : [x0, x1]), c = (x0, z0, x1, z1, h) => carve(a(x0, x1)[0], z0, a(x0, x1)[1], z1, h); c(8, 204, 20, 212, 17); c(20, 200, 28, 248, atLeast(24)); c(8, 244, 20, 252, atLeast(24)); c(8, 252, 16, 304, atLeast(20)); }
passCarve(); // 24-zz-pass-carve.js: the pass as a valley, the range's outer side
MORE.carve?.();
carve(...SHOP_PLOT, 0); // the shop's plot, level with the road (23-town.js)
carve(-64, -188, 64, -168, 0); carve(-12, -204, 16, -188, 12); carve(-28, -224, 32, -204, atLeast(22)); carve(-28, -204, -12, -188, atLeast(18)); carve(16, -204, 48, -188, atLeast(16));
carve(-176, -104, -140, -64, 0); carve(-200, -104, -172, -64, atLeast(26)); carve(-188, -88, -172, -80, 0);
for (let x = -188; x < -172; x += MC) for (let z = -88; z < -80; z += MC) CAVE.set(mIdx(x + 2, z + 2), [5.2, 26]);
MORE.cave?.();
carve(-148, 112, -120, 140, 0); carve(20, 136, 96, 168, 0); carve(100, -124, 136, -92, 0); carve(168, -28, 184, -12, 8);
reliefLay();
// everything static and small (props, furniture) goes in `deco`, built once the world is laid out
// flora: flowers, tufts, reeds, lily pads: you walk through them
deco = new Vox(true);
flora = new Vox(); flora.soft = true;
// the grass: one 64 px texture over 16 m (a texel is 0.25 m, three screen pixels at the usual 27 m), blades and specks that multiply the tile's own
// green. No triangle more; it fades to a flat tone far away (mipmaps), so it never shimmers. Kept within 14 % of the tile: things to click stay out
grassMat = (() => {
  const t = pixTex(64, 64, (c) => { const r3 = rng(77), g = (n) => `rgb(${n},${n},${n})`; for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { c.fillStyle = g(228 + Math.floor(r3() * 3) * 7); c.fillRect(i, j, 1, 1); } for (let k = 0; k < 330; k++) { c.fillStyle = g(r3() < 0.55 ? 206 : 255); c.fillRect(Math.floor(r3() * 64), Math.floor(r3() * 63), 1, 2); } });
  t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter;
  const m = new T.MeshLambertMaterial({ vertexColors: true, map: t }); m.color.setScalar(1.27);  // 1.27 = 1 / the texture's mean (linear): the land keeps its brightness
  // the grass in flower chosen on the choice page (11-tiles.js, "grass3": 256 texels over the same 16 m, 16 points a metre; a byte of 127.5 is × 1).
  // Far away it fades to its mean before it turns to noise, by the tiles' own rule (tile(), 11-tiles.js)
  m.map = tileMap("grass3"); m.color.setScalar(2);
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", `{ vec2 gx = dFdx(vMapUv) * 16.0, gy = dFdy(vMapUv) * 16.0; float la = length(gx), lb = length(gy), mpp = max(max(min(la, lb), max(la, lb) * 0.25), 1e-6);
    diffuseColor.rgb *= mix(vec3(0.5), texture2D(map, vMapUv).rgb, smoothstep(0.75, 1.5, 0.0625 / mpp)); }`);
    // the patches of one green, a metre each (13-zz-formes.js): vMapUv is the place over 16 m
    if (FM.patch) { s.uniforms.fmPatch = { value: FM.patch }; s.fragmentShader = "uniform sampler2D fmPatch;\n" + s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.rgb *= texture2D(fmPatch, vMapUv * (16.0 / 448.0) + 0.5).rgb * 2.0;"); } };
  return m;
})();
{
  const v = new Vox(), gv = new Vox(), r = rng(5); // gv: the grass, with its own material (grassMat)
  gv.soft = true; // (the grass, whatever the colour of its season: not hard ground, 10-zz-fleurs.js)
  // beyond the mountains: plain grass to the horizon
  natOn("far");
  v.top(-460, 0, -460, 920, 236, "#3f6e36").top(-460, 0, 224, 920, 236, "#3f6e36").top(-460, 0, -224, 236, 448, "#3f6e36").top(224, 0, -224, 236, 448, "#3f6e36");
  natOff(); natOn("cave");
  // the ground, one 4 × 4 tile at a time: its green says where you are (see biome). Nothing under the mountains, rock in the cave, 1 × 1 tiles around water
  for (let x = -WORLD; x < WORLD; x += 4, LOAD2.at("land", 0.05 + (0.35 * (x + WORLD)) / (2 * WORLD))) for (let z = -WORLD; z < WORLD; z += 4) {
    if (inMoat(x, z) || inCastle(x, z) || inSewer(x + 2, z + 2) || mountAt(x + 2, z + 2) > 0) continue;
    const n = vnoise(x / 30 + 7, z / 30 + 3) * 0.72 + vnoise(x / 9, z / 9) * 0.28 + (r() - 0.5) * 0.14, k = Math.max(0, Math.min(4, Math.floor(n * 5)));
    const c = CAVE.has(mIdx(x + 2, z + 2)) ? ["#3f444e", "#454a55", "#4a4f5a", "#454a55", "#50555f"][k] : GROUND[biome(x + 2 + (r() - 0.5) * 14, z + 2 + (r() - 0.5) * 14)][k];
    let wet = false; for (let a = 0; a < 16 && !wet; a++) wet = inWater(x + (a & 3), z + (a >> 2));
    if ((!CAVE.has(mIdx(x + 2, z + 2)))) { const pal = GROUND.find((p) => p[k] === c); if (pal) fmPatchTile(x, z, 4, pal, k); } // each metre its own green
    const gr = CAVE.has(mIdx(x + 2, z + 2)) ? v : gv; if (!wet) { reliefGround(gr, v, x, z, 4, c); continue; }
    for (let a = 0; a < 16; a++) if (!inWater(x + (a & 3), z + (a >> 2))) reliefGround(gr, v, x + (a & 3), z + (a >> 2), 1, c);
  }
  natOff(); natOn("wild");
  // moat bed and banks, castle foundation, lake bed
  { const [a, b, c, d] = CRYPT_CUT; for (const [x0, z0, x1, z1] of [[-MX, -MZ, MX, b], [-MX, d, MX, MZ], [-MX, b, a, d], [c, b, MX, d]].flatMap(cellarCut)) v.box(x0, -2, z0, x1 - x0, 0.5, z1 - z0, "#16324a"); }
  for (const [x, z, w, d] of [[-MX - 1, -MZ - 1, 2 * MX + 2, 1], [-MX - 1, MZ, 2 * MX + 2, 1], [-MX - 1, -MZ, 1, 2 * MZ], [MX, -MZ, 1, 2 * MZ]]) v.box(x, -2, z, w, 1.99, d, "#5a4a32");
  { const [a, b, c, d] = CRYPT_CUT; for (const [x0, z0, x1, z1] of [[-CX, -CZ, CX, b], [-CX, d, CX, CZ], [-CX, b, a, d], [c, b, CX, d]].flatMap(cellarCut)) stone(v, x0, -2, z0, x1 - x0, 1.99, z1 - z0, "#6b6b75", 3); }
  v.box(-148, -1.4, -37, 52, 0.4, 38, "#16324a");
  // the water's edge, cell by cell: the bed of the pond and the brook, a bank wherever land meets water
  const wetCells = [];
  for (let x = -180; x < -94; x++) for (let z = -100; z < 4; z++) {
    if (inWater(x, z)) { if (!(x >= -148 && x < -96 && z >= -37 && z < 1)) { wetCells.push([x, z]); v.top(x, -0.95, z, 1, 1, "#16324a"); } continue; }
    const f = (inWater(x + 1, z) ? 1 : 0) | (inWater(x - 1, z) ? 2 : 0) | (inWater(x, z + 1) ? 16 : 0) | (inWater(x, z - 1) ? 32 : 0);
    if (f) v.box(x, -1, z, 1, 1, 1, mountAt(x + 0.5, z + 0.5) > 0 ? "#4d545f" : "#5a4a32", false, f);
  }
  natOff();
  SURF.auto = "flag"; // 12-surfaces.js: the flagstones of the yard, then the cobbles, then what is built over and under the moat
  // courtyard paving: 2 × 2 slabs, darker flagstones on the lanes
  if (SQ.court) SQ.court.pave(v, gv, CRYPT_WELL);
  else for (let x = -CX; x < CX; x += 2) for (let z = -CZ; z < CZ; z += 2) {
    if (x >= CRYPT_WELL[0] && x < CRYPT_WELL[2] && z >= CRYPT_WELL[1] && z < CRYPT_WELL[3]) continue;
    // one tone for the yard and one for the lanes: the tile draws the flagstones, each its own tone (a slab of 2 m in its own colour under them was a grid)
    for (const [a, b, c, d] of cellarCut([x, z, x + 2, z + 2])) v.top(a, 0, b, c - a, d - b, (inLane(x, z) ? "#958c77" : "#b6ac94"));
  }
  SURF.auto = "cobble";
  // cobbled roads: the main one from the drawbridge, then the streets (23-town.js). Kerbs on both sides, open at the crossings, the square and the doors;
  // a crossing is framed in dark stone, with a pale heart: you see it from afar, and on the map
  // a bed of dark earth under the stones: the joints are not bright grass

  for (let z = MZ; z < 208; z++) {
    const rz = ROADS.find((q) => Math.abs(z + 0.5 - q) < STREET_W);
    for (let x = -MAIN_W; x < MAIN_W; x++) cobble(x, z, v, rz === undefined ? COBBLE.main : Math.abs(x + 0.5) > 3 || Math.abs(z + 0.5 - rz) > 2 ? COBBLE.frame : Math.abs(x + 0.5) < 1 && Math.abs(z + 0.5 - rz) < 1 ? COBBLE.heart : COBBLE.main);
    if (rz === undefined && !(z >= PLAZA[1] && z < PLAZA[3]) && z < 203) for (const x of [-MAIN_W - 0.4, MAIN_W]) if (!(x > 0 && z >= SHOP_PATH[0] && z < SHOP_PATH[1])) v.box(x, 0, z, 0.4, 0.16, 1, COBBLE.kerb[z % 2]);
  }
  for (const rz of ROADS) for (let x = Math.floor(ROAD_X[rz][0]); x < ROAD_X[rz][1]; x++) {
    if (Math.abs(x + 0.5) < MAIN_W) continue;
    for (let z = rz - STREET_W; z < rz + STREET_W; z++) cobble(x, z, v, COBBLE.street);
    for (const s of [-1, 1]) if (Math.abs(x + 0.5) > MAIN_W + 0.4 && !(rz === ROADS[0] && s < 0 && x >= PLAZA[0] && x < PLAZA[2]) && !SLOTS.some((q) => q.rz === rz && q.north === s < 0 && Math.abs(x + 0.5 - q.x) < 1.6)) v.box(x, 0, s < 0 ? rz - STREET_W - 0.4 : rz + STREET_W, 1, 0.16, 0.4, COBBLE.kerb[x & 1]);
  }
  SURF.auto = true;
  // drawbridge
  for (let z = CZ; z < MZ; z++) v.box(-4, -0.3, z + 0.04, 8, 0.4, 0.92, z % 2 ? "#5a3a1e" : "#6b4527");
  for (const x of [-4.3, 4]) { v.box(x, -0.3, CZ + 4, 0.3, 0.7, MZ - CZ - 4, "#4a2f18"); // from where the gate towers end: inside them the rail's side lay in the tower's own face
    for (const z of [CZ + 0.4, MZ - 0.8]) { v.box(x - 0.1, 0.1, z, 0.5, 1.3, 0.5, "#4a2f18"); solid(x - 0.1, 0.1, z, 0.5, 1.3, 0.5); } }
  solid(-4, -1.2, CZ, 8, 1.3, MZ - CZ);
  // sewers: mossy walls, the ledge, steps down along the south side, the big pipe the Tri's chute comes out of
  if (!SEW.on) g4In("egouts", (hex, w, h) => ({ "#4f5a45": "rock3", "#445040": "rock3", "#6b4a3a": "brick3", "#5a3d30": "brick3", "#5d6458": h ? "rock3" : "rtop3", "#535a4e": "rtop3", "#69705f": "rtop3" })[hex], () => {
    const { x0: a, x1: b, z0: c, z1: d } = SW, D = -3.2, moss = "#4f5a45", moss2 = "#445040", brick = "#6b4a3a", brick2 = "#5a3d30", led = "#5d6458";
    v.box(a, D - 0.3, c, b - a, 0.3, d - c, "#232a1a");
    for (let k = 0; k < 4; k++) { const y = D + k * 0.8, hh = k === 3 ? 0.78 : 0.8, cl = k % 2 ? moss : moss2; v.box(a - 1, y, c - 1, b - a + 2, hh, 1, cl).box(a - 1, y, d, b - a + 2, hh, 1, cl).box(a - 1, y, c, 1, hh, d - c, cl).box(b, y, c, 1, hh, d - c, cl); }
    for (const [x, z, w, dd] of [[a, c, b - a, 3], [a, d - 3, b - a, 3], [a, c + 3, 3, d - c - 6], [b - 3, c + 3, 3, d - c - 6]]) { v.box(x, D, z, w, 1.2, dd, led); for (let k = 0; k < w * dd / 5; k++) v.top(x + h2(k, x + z) * (w - 1), -1.99, z + h2(x + z, k) * (dd - 1), 1, 1, h2(k, k + z) < 0.5 ? "#535a4e" : "#69705f"); }
    for (let i = 0; i < 7; i++) { const top = -0.28 * (i + 1); v.box(b - 1 - i, D, d - 3, 1, top - D, 3, i % 2 ? "#7d7d8c" : "#6b6b75"); solid(b - 1 - i, D, d - 3, 1, top - D, 3); }
    // the big pipe (west wall): brick arch, bars, the trickle; a small one in the north wall
    v.box(a, -2, 25.8, 0.7, 2, 0.8, brick).box(a, -2, 29.4, 0.7, 2, 0.8, brick).box(a, -0.5, 25.8, 0.7, 0.5, 4.4, brick2).box(a, -2, 26.6, 0.12, 1.5, 2.8, "#0a0a0d");
    for (let z = 26.9; z < 29.4; z += 0.6) v.box(a + 0.12, -2, z, 0.1, 1.5, 0.1, "#7a4a2a");
    solid(a, -2, 25.8, 0.7, 2, 0.8); solid(a, -2, 29.4, 0.7, 2, 0.8); solid(a, -2, 26.6, 0.25, 1.5, 2.8); solid(71.2, -1.6, c, 1.6, 1.3, 0.5);
    v.top(a + 0.1, -1.98, 27.2, 3, 1.6, "#5a6b2a").box(a + 3, -2.7, 27.2, 0.12, 0.72, 1.6, "#6f7a2e");
    v.box(71.2, -1.6, c, 1.6, 1.3, 0.5, brick).box(71.5, -1.4, c + 0.5, 1, 0.9, 0.06, "#0a0a0d").top(71.6, -1.98, c + 0.1, 0.8, 3, "#5a6b2a");
    // moss, a few crates gone soft, a ladder of rungs on the east wall
    for (let k = 0; k < 26; k++) { const t = h2(k, 3) * 2 * (b - a + d - c), on = t < b - a ? [a + t, c + 0.02] : t < 2 * (b - a) ? [a + t - (b - a), d - 0.08] : t < 2 * (b - a) + d - c ? [a + 0.02, c + t - 2 * (b - a)] : [b - 0.08, c + t - 2 * (b - a) - (d - c)]; v.box(on[0], -2 + h2(k, 9) * 1.6, on[1], t < 2 * (b - a) ? 0.9 : 0.06, 0.3, t < 2 * (b - a) ? 0.06 : 0.9, "#3f6e36"); }
  });
  // the Tri's drain, seen all the way: out of its east wall, through the rampart, over the moat on two piers, into the bank (it comes out in the sewers)
  for (let k = 0; k < 2; k++) deco.box(46 + k * 2, 0, 27.3, 2, 1.1, 1.4, k % 2 ? "#6b4a3a" : "#5a3d30").box(46.9 + k * 2, -0.02, 27.24, 0.3, 1.18, 1.52, "#3a3a44");
  for (let k = 0; k < 4; k++) { const y = 0.5 - k * 0.42; deco.box(52 + k * 2.1, y, 27.3, 2.1, 1.3, 1.4, k % 2 ? "#6b4a3a" : "#5a3d30").box(52 + k * 2.1 - 0.06, y - 0.06, 27.24, 0.3, 1.42, 1.52, "#3a3a44"); }
  for (const x of [54.6, 57.6]) stone(deco, x, -1.5, 27.4, 1, 1.7, 1.2, "#6b6b75", 6);
  deco.box(60.3, -0.9, 27.1, 1.4, 1.5, 1.8, "#5a4a32");
  SURF.auto = false;
  // the mountains: strata on the cliffs, grass on the foothills, snow up high, pines on the lower slopes
  {
    natOn("rock");
    const out = (x, z) => Math.hypot(x, z) > 300 && (Math.abs(x) > WORLD || Math.abs(z) > WORLD);
    // no pine on what is built on the rock: the belvedere, the old watchtower
    const bare = (x, z) => (x > -12 && x < 16 && z > -204 && z < -188) || (x > 168 && x < 184 && z > -28 && z < -12);
    const solidH = (i, j) => (i < 0 || j < 0 || i >= MN || j >= MN || out(MO + i * MC + 2, MO + j * MC + 2) ? 0 : CAVE.get(i + j * MN)?.[1] ?? MH[i + j * MN]);
    const parts = Array.from({ length: 17 }, () => ({ v: new Vox(), box: [1e9, 0, 1e9, -1e9, 0, -1e9] })), ROCK = ["#5d6470", "#535a66", "#666d78", "#6b5d52", "#5a616c", "#4d545f"];
    for (let j = 0; j < MN; j++, LOAD2.at("land", 0.5 + (0.3 * j) / MN)) for (let i = 0; i < MN; i++) {
      const k = i + j * MN, cv = CAVE.get(k), h = cv ? cv[1] : MH[k], x = MO + i * MC, z = MO + j * MC; if (!h || out(x + 2, z + 2)) continue;
      // a neighbour of another piece counts as open air: every piece is closed on its sides, so one that fades never shows a hollow (the cave's rock keeps its foot: see below)
      const pk = partAt(x + 2, z + 2), P = parts[pk], pv = P.v, n = h2(i * 0.37, j * 0.61), DIRS4 = [[i + 1, j, 1], [i - 1, j, 2], [i, j + 1, 16], [i, j - 1, 32]];
      const nb = DIRS4.map(([a, b]) => { const s = solidH(a, b); return s === 90 || partAt(MO + a * MC + 2, MO + b * MC + 2) === pk ? s : pk === 16 && !s ? 2.2 : 0; }), tint = [0.92, 0.98, 1.04, 1.1][Math.floor(n * 4)];
      P.box[0] = Math.min(P.box[0], x); P.box[2] = Math.min(P.box[2], z); P.box[3] = Math.max(P.box[3], x + 4); P.box[5] = Math.max(P.box[5], z + 4); P.box[4] = Math.max(P.box[4], h + 8);
      pv.top(x, h, z, 4, 4, h >= 46 + n * 10 ? (n < 0.5 ? "#e9e9ee" : "#d8dce6") : h <= 8 + n * 6 ? GROUND[biome(x + 2, z + 2)][n < 0.5 ? 1 : 0] : h <= 20 && n < 0.3 ? "#4a6a3e" : n < 0.5 ? "#7a7f8a" : "#6f7480");
      if (cv) pv.box(x, cv[0], z, 4, 0, 4, "#3a3f4a", false, 8);
      for (let y0 = cv ? cv[0] : Math.min(h, ...nb); y0 < h;) {
        const y1 = Math.min(h, pk === 16 && y0 < 2.2 ? 2.2 : (Math.floor(y0 / 4) + 1) * 4), f = (nb[0] < y1 ? 1 : 0) | (nb[1] < y1 ? 2 : 0) | (nb[2] < y1 ? 16 : 0) | (nb[3] < y1 ? 32 : 0);
        if (f) pv.box(x, y0, z, 4, y1 - y0, 4, y0 >= 50 + n * 8 ? "#cfd4de" : sh(ROCK[(Math.floor(y0 / 4) + (n < 0.2 ? 1 : 0) + rl2Dip(x, z)) % ROCK.length], tint), false, f);
        y0 = y1;
      }
      // the walls of the cave: the rock next to a cell you walk under shows its side down there (the lower part stays when the rest fades, like the walls of a room)
      if (!cv) DIRS4.forEach(([a, b, bit]) => { const c = CAVE.get(a + b * MN); if (c) { v.box(x, 0, z, 4, 2.2, 4, "#454a55", false, bit); pv.box(x, 2.2, z, 4, c[0] - 2.2, 4, "#4d525d", false, bit); } });
      // the rock around the cave, once faded, stays as a block cut at 2.2: its foot on the open sides, its cut top
      if (pk === 16 && !cv) { v.top(x, 2.2, z, 4, 4, n < 0.5 ? "#343842" : "#3a3e48"); DIRS4.forEach(([a, b, bit]) => { if (!solidH(a, b)) v.box(x, 0, z, 4, 2.2, 4, "#5d6470", false, bit); }); }
      if (!cv && h >= 6 && h <= 26 && n > 0.72 && !bare(x + 2, z + 2)) treeLarch(x + 1 + h2(i * 0.91, j * 0.53) * 2, z + 1 + h2(i * 0.47, j * 0.83) * 2, pv, h, 1, pk !== 16);
    }
    // they stand for good (the camera goes over them): only the rock around the cave opens, while you are in it
    parts.forEach((P) => { if (P.box[0] > 1e8) return; add(P.v.build(false)); });
    // under the mountains: bare rock, so a piece that fades leaves a floor and not a hole (one strip per run of cells)
    for (let j = 0; j < MN; j++) for (let i = 0, a = -1; i <= MN; i++) { const on = i < MN && MH[i + j * MN] > 0 && !out(MO + i * MC + 2, MO + j * MC + 2) && partAt(MO + i * MC + 2, MO + j * MC + 2) !== 16; if (on && a < 0) a = i; if (!on && a >= 0) { v.top(MO + a * MC, 0, MO + j * MC, (i - a) * MC, MC, j % 2 ? "#343842" : "#3a3e48"); a = -1; } }
    natOff();
  }
  natOn("earth");
  // the trails: packed earth 3 wide, a dark verge of 0.7 on each side (their border stones: 46-trails.js), one tile at a time
  { const done = new Set(); for (const L of TRAILS) for (let i = 0; i < L.length - 1; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1]; for (let x = Math.floor(Math.min(ax, bx)) - 3; x <= Math.max(ax, bx) + 3; x++) for (let z = Math.floor(Math.min(az, bz)) - 3; z <= Math.max(az, bz) + 3; z++) {
    const k = x * 4099 + z; if (done.has(k) || segDist(x + 0.5, z + 0.5, L[i], L[i + 1]) > 2.4) continue; done.add(k);
    const d = Math.min(...TRAILS.map((q) => lineDist(q, x + 0.5, z + 0.5))); if (d > (TRAIL_W) || !plainAt(x + 0.5, z + 0.5) || onStreet(x + 0.5, z + 0.5)) continue; // (the shapes: no verge of earth, a worn strip of grass along an edge that moves, 47-zz-formes.js)
    // over the water the tile has its edge (3 cm of earth), or the grass under it shows as a green line along the bank
    const rim = (inWater(x + 1, z) ? 1 : 0) | (inWater(x - 1, z) ? 2 : 0) | (inWater(x, z + 1) ? 16 : 0) | (inWater(x, z - 1) ? 32 : 0); if (rim && d < TRAIL_W) v.box(x, 0, z, 1, 0.03, 1, EARTH.path[Math.floor(h2(z, x) * 3)], false, rim);
    v.top(x, d < TRAIL_W ? 0.03 : 0.02, z, 1, 1, d < TRAIL_W ? EARTH.path[Math.floor(h2(z, x) * 3)] : EARTH.verge[Math.floor(h2(x, z) * 2)]);
  } } }
  natOff();
  add(v.build(false));
  { const g = gv.build(false).children[0], p = g.geometry.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / 16; uv[i * 2 + 1] = p.getZ(i) / 16; } g.geometry.setAttribute("uv", new T.BufferAttribute(uv, 2)); g.material = grassMat; add(g); }
  // the lake's jetty (trees, bushes, rocks and flowers come last: see scatter)
  g3Built(() => { for (let k = 0; k < 9; k++) deco.box(-99 - k, 0.05, -19, 0.9, 0.2, 2.4, k % 2 ? "#5a3a1e" : "#6b4527"); }); solid(-107.1, -1, -19, 9, 1.25, 2.4);
  // the fields: furrowed soil (in flora: drawn after you, so it never dithers your feet), crops you walk in (see CROPS), a fence with a gate, a haystack
  FIELDS.forEach(([fx, fz, fw, fd], i) => {
    const c = CROPS[i], [gs, ga] = c.gate, G = 1.6; // the gate: 3.2 wide, on the side that faces the way in
    solid(fx + fw + 3, 0, fz + 3, 2.6, 1.6, 2.6); KEEP.push([fx - 2, fz - 2, fx + fw + 7, fz + fd + 2]);
    natOn("earth");
    for (let z = fz; z < fz + fd; z += c.row) flora.top(fx, 0.02, z, fw, Math.min(c.row, fz + fd - z), "#5a3d25").top(fx, 0.025, z + c.row * 0.2, fw, Math.min(c.row * 0.6, fz + fd - z - c.row * 0.2), "#6e4c2e");
    natOff();
    const side = (s, x0, z0, x1, z1) => { if (s !== gs) return fence(x0, z0, x1, z1); if (x0 === x1) { fence(x0, z0, x0, ga - G); fence(x0, ga + G, x0, z1); for (const z of [ga - G, ga + G]) deco.box(x0 - 0.22, 0, z - 0.22, 0.44, 1.5, 0.44, "#4a2f18"); } else { fence(x0, z0, ga - G, z0); fence(ga + G, z0, x1, z0); for (const x of [ga - G, ga + G]) deco.box(x - 0.22, 0, z0 - 0.22, 0.44, 1.5, 0.44, "#4a2f18"); } };
    side("n", fx - 1, fz - 1, fx + fw, fz - 1); side("s", fx - 1, fz + fd + 1, fx + fw, fz + fd + 1); side("w", fx - 1, fz - 1, fx - 1, fz + fd + 1); side("e", fx + fw, fz - 1, fx + fw, fz + fd + 1);

    g4In("paille", () => "thatch3", () => deco.box(fx + fw + 3, 0, fz + 3, 2.6, 1.6, 2.6, "#d9b84a").box(fx + fw + 3.4, 1.6, fz + 3.4, 1.8, 0.8, 1.8, "#c9a63a"));

    cropField(c, fx, fz, fw, fd, i);
  });
  // water: one pixel texture that drifts (moat, lake)
  const tex = pixTex(32, 32, (c) => { c.fillStyle = "#2a6a9c"; c.fillRect(0, 0, 32, 32); const r3 = rng(9); for (let i = 0; i < 26; i++) { c.fillStyle = r3() < 0.5 ? "#3f86b8" : "#235a86"; c.fillRect(Math.floor(r3() * 28), Math.floor(r3() * 32), 2 + Math.floor(r3() * 4), 1); } for (let i = 0; i < 5; i++) { c.fillStyle = "#9fd0f0"; c.fillRect(Math.floor(r3() * 30), Math.floor(r3() * 32), 2, 1); } });
  g4Water(tex);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  const wm = new T.MeshLambertMaterial({ map: tex });
  const plane = (w, d, x, y, z) => { const g = new T.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 8, (uv.getY(i) * d) / 8); const m = new T.Mesh(g, wm); m.position.set(x, y, z); m.receiveShadow = true; return add(m); };
  plane(52, 38, -122, -0.5, -18);
  // the moat's water lies under the whole castle: the crypt's stair well is cut out of it (texture laid as one plane would lay it)
  { const p = [], nn = [], u = [], [a, b, c, d] = CRYPT_WELL; for (const [x0, z0, x1, z1] of [[-MX, -MZ, MX, b], [-MX, d, MX, MZ], [-MX, b, a, d], [c, b, MX, d]].flatMap(cellarCut)) for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) { p.push(x, -0.55, z); nn.push(0, 1, 0); u.push((x + MX) / 8, (MZ - z) / 8); } const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nn, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); const m = new T.Mesh(g, wm); m.receiveShadow = true; add(m); }
  // the pond and the brook: the same water laid cell by cell, its pattern lined up with the lake's
  { const p = [], nn = [], u = []; for (const [x, z] of wetCells) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { p.push(x + a, -0.5, z + b); nn.push(0, 1, 0); u.push((x + a) / 8 + 0.5, 0.125 - (z + b) / 8); } const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nn, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); const m = new T.Mesh(g, wm); m.receiveShadow = true; add(m); }
  water = tex;
  sludge = pixTex(32, 32, (c) => { c.fillStyle = "#5a6b2a"; c.fillRect(0, 0, 32, 32); const r3 = rng(21); for (let i = 0; i < 30; i++) { c.fillStyle = r3() < 0.5 ? "#6f7a2e" : "#46541f"; c.fillRect(Math.floor(r3() * 28), Math.floor(r3() * 32), 2 + Math.floor(r3() * 5), 1 + Math.floor(r3() * 2)); } for (let i = 0; i < 6; i++) { c.fillStyle = "#9bb04a"; c.fillRect(Math.floor(r3() * 30), Math.floor(r3() * 31), 2, 2); } });
  g4Sludge(sludge);
  sludge.wrapS = sludge.wrapT = T.RepeatWrapping;
  if (!SEW.on) { const g = new T.PlaneGeometry(14, 10); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 1.7); const m = new T.Mesh(g, new T.MeshLambertMaterial({ map: sludge })); m.position.set(74, -2.45, 28); m.receiveShadow = true; add(m); }
  if (!SEW.on) { fence(SW.x0 - 1.5, SW.z0 - 1.5, SW.x1 + 1.5, SW.z0 - 1.5); fence(SW.x0 - 1.5, SW.z1 + 1.5, SW.x1 + 1.5, SW.z1 + 1.5); fence(SW.x0 - 1.5, SW.z0 - 1.5, SW.x0 - 1.5, SW.z1 + 1.5); fence(SW.x1 + 1.5, SW.z0 - 1.5, SW.x1 + 1.5, SW.z1 - 3.5); }
}
}
