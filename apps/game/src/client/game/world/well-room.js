import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, Vox, add, h2, pixTex, sh, simT, solid, stone } from "../engine/three-setup.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { SPR } from "../actors/units.js";
import { player } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { camRoom } from "../camera/camera.js";
import { WELL } from "../data/server-data.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { torchAt } from "./flames.js";
import { water } from "./land.js";
import { LUM, LUM0, L_, src } from "./lights.js";
import { RL } from "./relief.js";
import { critters, tipBox } from "./surroundings.js";
import { DEPTH, floats, springWater, treasures } from "./well-treasures.js";
import { WELL_MIRROR } from "../look/mirror.js";

/* ---------- the room under the well ----------
   What is thrown in the court's well falls here: a gold coin for each wish it noted, a silver one for each thing it could not do (WELL, the same two
   counts the well itself says). They lie in a round pool, under the only light of day there is, before a head of ARCHIVE-9 that listens.
   You fall in by the well, onto its pail. The pail is the way up as well: step off it, step back on, and it is hauled to the kerb.
   Someone keeps the place: what fills it is in well-treasures.js.
   Nothing else is under there: the crypt ends at z -14, the archives' cellar at x -16, the sewers begin at x 55. */
export const FL = -12, BED = -12.7, WL = -12.22, LOW = -5; // floor, the pool's bed, its water, where the shaft opens in the vault
const CZ = 12, R = 9, POOL = 3.6, PLINTH = 1.35, PAIL = 0.8, RIM = 1.12, UP = 2.6;
/** What is laid flat leaves the well open: [x0, z0, x1, z1]. */
export const WELL_HOLE = [-1.1, CZ - 1.1, 1.1, CZ + 1.1];
const oct = (x, z) => { const a = Math.abs(x), b = Math.abs(z - CZ); return Math.max(a, b, (a + b) * 0.7071); };
const nook = (x, z) => Math.abs(x) < 4 && z > CZ - R - 3.6 && z < CZ - R + 1; // where the head is
// (by whole cells, as the masonry is drawn: the slanted walls are steps)
const mid = (v) => Math.floor(v) + 0.5, inRoom = (x, z) => oct(mid(x), mid(z)) < R || nook(mid(x), mid(z)), inHole = (x, z) => x > WELL_HOLE[0] && x < WELL_HOLE[2] && z > WELL_HOLE[1] && z < WELL_HOLE[3];
// the vault, in steps, from the shaft down to the walls; lower over the nook
const roof = (o) => LOW - Math.min(3.2, Math.floor(Math.max(0, o - 1.6) * 0.9) * 0.4 + Math.floor(Math.max(0, o - 6)) * 0.4), NOOK = LOW - 1.6, HEAD_Z = CZ - R - 1.4;
// where a camera may stand, m from the stone. A step of a slanted wall comes half a cell's diagonal inside its line
const air = (x, y, z, m) => {
  const a = Math.abs(x), b = Math.abs(z - CZ), o = oct(x, z);
  if (a < 4 - m && z > HEAD_Z + m && z < CZ - R + 2) return y < (o + m < R ? roof(o + m + 0.5) : o - m < R ? Math.min(NOOK, roof(R)) : NOOK) - m + 1e-3;
  return Math.max(a, b) < R - DEPTH - m && (a + b) * 0.7071 < R - 0.7071 - m && y < roof(o + m + 0.5) - m + 1e-3;
};
// a step under the water all round, against the bank and against the plinth: one walks out of the pool anywhere
const STEP = (FL + BED) / 2, stepAt = (o) => o >= POOL - 0.5 || o < PLINTH + 0.5;
const floorOf = (x, z) => { const o = oct(x, z); return o >= POOL || o < PLINTH ? FL : stepAt(o) ? STEP : BED; };
// pull: until the chain is heard again. The sound lasts 2.6 s, the way up 5: played once, it stopped halfway
const pail = { y: FL + 0.18, to: null, left: false, wait: 0, pull: 0 }, CHAIN = 2.5;
const onPail = (p) => Math.abs(p.x) < PAIL && Math.abs(p.z - CZ) < PAIL;
export function wellGround(x, z, y) {
  if (inHole(x, z)) return Math.abs(x) < PAIL && Math.abs(z - CZ) < PAIL && y > pail.y - 0.5 ? pail.y : FL;
  return y < LOW && inRoom(x, z) ? floorOf(x, z) : null;
}
const below = (p) => p.y < -0.6 && (inHole(p.x, p.z) || (p.y < LOW && inRoom(p.x, p.z)));
export const wellUnder = (p) => (below(p) ? (p.y < FL - 0.3 ? "water" : onPail(p) ? "wood" : "stone") : null);

/** The room as a discovery, in the shape of SECRETS (surroundings.js). Not one of them yet: the server has to know it first (packages/game-protocol,
    places.ts), by its height too, or anyone at the well would have found it. */
export const WELL_ROOM = { name: "La chambre des vœux", at: { x: 0, y: FL, z: CZ }, r: R, under: LOW, hint: "Là où tombe ce qu'on confie au puits", text: () => `${WELL.wish} vœux et ${WELL.gap} choses qu'il n'a pas su faire dorment sous le puits.` };

/** The well's water, over the shaft: nothing shows of what is under it. You fall through it, and from under it there is none. Half a metre, as it always was. */
export const WELL_TOP = 0.5;
let root; const tips = [], W = { coins: null, n: -1, k: 0, rope: null, bucket: null, shine: [], was: false };

export function* init() {
  root = new T.Group(); RL.scope = 0;
  try {
    const g = yield* built(); yield; root.add(g[0], g[1]); root.add(pool()); W.bucket = bucket(); root.add(W.bucket); root.add(shaft(), gleam()); coins(); W.floats = floats(root);
    tips.push(tipBox(-POOL, BED, CZ - POOL, 2 * POOL, 0.75, 2 * POOL, () => fiche("Au fond du puits", ["vœux notés", WELL.wish], ["choses qu'il n'a pas su faire", WELL.gap], "Une pièce d'or pour un vœu, une d'argent pour un manque.")),
      tipBox(-PAIL, FL, CZ - PAIL, 2 * PAIL, 1.5, 2 * PAIL, () => fiche("Le seau", "Monte dedans, il te ramène en haut.")),
      tipBox(-3, FL, CZ - R - 3.4, 6, 5, 1.6, () => fiche("Celui qui écoute", "Tout ce qu'on dit au-dessus du puits arrive ici.")));
  } finally { RL.scope = null; }
  add(root); add(W.rope); add(lid()); root.visible = false; for (const t of tips) t.removeFromParent();
  camRoom({ name: "la chambre du puits" }, { box: [-R, FL, HEAD_Z, R, LOW, CZ + R], far: R, gates: [], under: true, cut: true, top: FL + 4, air, holds: (p) => p.y < WELL_TOP - 1.9 && below(p) });
  critters.push({ tick });
}

/* --- the masonry: an octagon of 18 m, a stepped vault that rises to the shaft, eight pillars, the pool, the head in its nook --- */
function* built() {
  light(); const v = new Vox(), far = new Vox(), st = ["#6f7480", "#666b77", "#5e636f", "#747986"], dk = "#4c505c", lt = "#8a8f9c";
  for (let x = -11; x < 11; x++, yield) for (let z = CZ - 14; z < CZ + 11; z++) {
    const cx = x + 0.5, cz = z + 0.5, n = h2(x, z);
    if (!inRoom(cx, cz)) { if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => inRoom(cx + a, cz + b))) stone(v, x, FL - 1, z, 1, LOW - FL + 1.4, 1, st[Math.floor(n * 4)]); continue; }
    const y = nook(cx, cz) && oct(cx, cz) >= R ? NOOK : roof(oct(cx, cz)); if (Math.max(Math.abs(cx), Math.abs(cz - CZ)) > 1.1) v.box(x, y, z, 1, LOW + 0.6 - y, 1, sh(st[Math.floor(h2(z, x) * 4)], 0.9));
    if (oct(cx, cz) >= POOL) v.top(x, FL, z, 1, 1, oct(cx, cz) < POOL + 1 ? lt : st[Math.floor(n * 4)]);
  }
  // the pool: its bed, the bank, the plinth under the shaft
  v.box(-POOL - 1, BED - 0.3, CZ - POOL - 1, 2 * POOL + 2, 0.3, 2 * POOL + 2, "#142c38");
  for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) { const x = i / 2 + 0.25, z = CZ + j / 2 + 0.25, o = oct(x, z); if (o >= POOL && o < POOL + 0.75) v.box(x - 0.25, BED, z - 0.25, 0.5, FL - BED + 0.002, 0.5, o < POOL + 0.4 ? "#9298a6" : lt); else if (o < PLINTH) v.box(x - 0.25, BED, z - 0.25, 0.5, FL - BED, 0.5, lt); else if (stepAt(o)) v.box(x - 0.25, BED, z - 0.25, 0.5, STEP - BED, 0.5, "#33505c"); }
  yield;
  // pillars, their feet and capitals, and a rib from each to the shaft
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) * Math.PI) / 4, x = Math.cos(a) * 7, z = CZ + Math.sin(a) * 7; stone(v, x - 0.4, FL, z - 0.4, 0.8, 5, 0.8, lt); solid(x - 0.45, FL, z - 0.45, 0.9, 6, 0.9);
    v.box(x - 0.6, FL, z - 0.6, 1.2, 0.4, 1.2, dk).box(x - 0.55, FL + 0.4, z - 0.55, 1.1, 0.15, 1.1, lt).box(x - 0.55, FL + 4.4, z - 0.55, 1.1, 0.3, 1.1, lt).box(x - 0.7, FL + 4.7, z - 0.7, 1.4, 0.5, 1.4, dk);
    for (let q = 1; q <= 5; q++) { const t = q / 6, rx = x * (1 - t * 0.75), rz = CZ + (z - CZ) * (1 - t * 0.75), y = FL + 5.05 + 1.5 * Math.sin((t * Math.PI) / 2); v.box(rx - 0.35, y, rz - 0.35, 0.7, 0.6, 0.7, dk); }
  }
  // the shaft, lined, with a wet band and moss
  for (const [x, z, w, d] of [[-1.35, CZ - 1.35, 2.7, 0.27], [-1.35, CZ + 1.08, 2.7, 0.27], [-1.35, CZ - 1.08, 0.27, 2.16], [1.08, CZ - 1.08, 0.27, 2.16]]) for (let y = LOW - 0.5; y < -0.06; y += 0.9) v.box(x, y, z, w, Math.min(0.9, -0.06 - y), d, sh(st[Math.floor(h2(y * 3, x + z) * 4)], y < -2 ? 0.8 : 0.95));
  v.box(-1.5, LOW - 0.55, CZ - 1.5, 3, 0.35, 0.42, lt).box(-1.5, LOW - 0.55, CZ + 1.08, 3, 0.35, 0.42, lt).box(-1.5, LOW - 0.55, CZ - 1.08, 0.42, 0.35, 2.16, lt).box(1.08, LOW - 0.55, CZ - 1.08, 0.42, 0.35, 2.16, lt);
  yield;
  // the head that listens: the sprite's rows, as at the gate, a third of a metre a pixel; its eyes burn low
  const P = 0.4, z0 = CZ - R - 3, base = FL + 0.7; stone(v, -3.6, FL, z0 - 0.6, 7.2, 0.7, 2.6, dk); solid(-3.6, FL, z0 - 0.6, 7.2, 6, 2.2);
  SPR[9].forEach((row, r) => { if (r < 1 || r > 11) return; for (let c = 0; c < 16;) { const ch = row[c]; let e = c; while (e < 16 && row[e] === ch) e++; const x = (c - 8) * P, w = (e - c) * P, y = base + (11 - r) * P, deep = "VEg".includes(ch) ? 0.22 : 0; c = e; if (ch === ".") continue; if (ch === "E") far.box(x, y + 0.06, z0, w, P - 0.12, 1.3 - deep + 0.03, "#ff4757", true); v.box(x, y, z0 - 0.3, w, P, 1.6 - deep, { w: "#9aa0ae", k: "#7b808d", V: "#33363f", E: "#22242b", g: "#565b67", r: "#8a2a33" }[ch] ?? "#7b808d"); } });
  // before it, a step with candles; others along the walls, and two torches
  v.box(-3, FL, CZ - R - 0.6, 6, 0.3, 1, lt); solid(-3, FL, CZ - R - 0.6, 6, 0.3, 1);
  const candle = (x, y, z, h) => { v.box(x - 0.08, y, z - 0.08, 0.16, h, 0.16, "#e9e0c8").box(x - 0.14, y, z - 0.14, 0.28, 0.05, 0.28, "#cfc4a4"); far.box(x - 0.045, y + h + 0.02, z - 0.045, 0.09, 0.16, 0.09, "#ffcf7a", true); };
  for (let i = 0; i < 13; i++) { const x = -2.7 + i * 0.45; if (Math.abs(x) > 0.5) candle(x + h2(i, 1) * 0.12, FL + 0.3, CZ - R - 0.4 + h2(i, 2) * 0.6, 0.18 + h2(i, 5) * 0.4); }
  for (const [x, z] of [[-7.6, CZ + 1.5], [-7.7, CZ + 0.9], [7.6, CZ - 1.3], [7.4, CZ - 0.6], [7.7, CZ + 0.1], [-3, CZ + 7.8], [-2.4, CZ + 7.7]]) candle(x, FL, z, 0.2 + h2(x, z) * 0.35);
  torchAt2(v, -8.97, CZ + 3.2, "+x"); torchAt2(v, 8.97, CZ + 3.2, "-x");
  // what came down in time: roots through the vault, moss at the foot of the walls, a few stones
  natOn("dead"); for (let i = 0; i < 12; i++) { const a = h2(i, 4) * 6.28, r = 2 + h2(i, 6) * 5.6, x = Math.cos(a) * r, z = CZ + Math.sin(a) * r, l = 0.5 + h2(i, 9) * 1.9, y = roof(oct(x, z)); far.box(x, y - l, z, 0.1, l + 0.1, 0.1, "#5a4632").box(x + 0.1, y - l * 0.6, z, 0.07, l * 0.6, 0.07, "#4a3a2a"); } natOff();
  natOn("bush"); for (let i = 0; i < 70; i++) { const a = h2(i, 14) * 6.28, x = Math.cos(a) * 8.6, z = CZ + Math.sin(a) * 8.6; if (oct(x, z) > R - 0.2 || nook(x, z)) continue; far.box(x - 0.3, FL, z - 0.3, 0.2 + h2(i, 3) * 0.45, 0.04 + h2(i, 7) * 0.09, 0.2 + h2(i, 2) * 0.4, i % 2 ? "#2f4f3a" : "#284636"); } for (const s of [-1, 1]) for (let i = 0; i < 5; i++) far.box(s > 0 ? 1.0 : -1.08, -4.6 + i * 0.9, CZ - 0.9 + h2(i, s) * 1.4, 0.08, 0.5, 0.4, "#3f6e4a"); natOff();
  yield; treasures(v, far, { FL, WL, BED, LOW, CZ, R, POOL, oct, roof, lamp: (x, y, z, c, i, d) => lamp(x, y, z, c, i, d, 1) });
  yield; const near = v.build(); yield; return [near, far.build(false)];
}
function torchAt2(v, x, z, out) { root.add(torchAt(v, x, FL + 2.6, z, out)); }

/* --- the pail: staves, two hoops, a bail, and its rope up to the windlass --- */
function bucket() {
  const g = new T.Group(), v = new Vox(), wood = ["#7a5230", "#6b4527", "#80583a"], P = PAIL;
  for (let i = 0; i < 6; i++) v.box(-P + (i * P) / 3, -0.12, -P, P / 3 - 0.02, 0.12, 2 * P, wood[i % 3]);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const a = -P + (i * P) / 3; v.box(a, -0.12, s > 0 ? P : -P - 0.08, P / 3 - 0.02, 0.38, 0.08, wood[(i + 1) % 3]).box(s > 0 ? P : -P - 0.08, -0.12, a, 0.08, 0.38, P / 3 - 0.02, wood[(i + 2) % 3]); }
  for (const s of [-1, 1]) v.box(-P - 0.1, 0.08, s > 0 ? P + 0.07 : -P - 0.11, 2 * P + 0.2, 0.08, 0.04, "#3a3a44").box(s > 0 ? P + 0.07 : -P - 0.11, 0.08, -P - 0.1, 0.04, 0.08, 2 * P + 0.2, "#3a3a44").box(s * (P + 0.04) - 0.04, 0.2, -0.04, 0.08, 2.1, 0.08, "#3a3a44");
  v.box(-P - 0.08, 2.3, -0.05, 2 * P + 0.16, 0.1, 0.1, "#3a3a44"); g.add(v.build());
  // (its rope shows from the court too, down into the water)
  W.rope = new T.Mesh(new T.BoxGeometry(0.09, 1, 0.09), new T.MeshLambertMaterial({ color: "#c9a66b" })); W.rope.position.z = CZ; g.position.set(0, pail.y, CZ); return g;
}

// the water of the well itself: the kingdom's own drawing, seen from above only
function lid() {
  const s = 1.1, g = new T.PlaneGeometry(2 * s, 2 * s); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.55, uv.getY(i) * 0.55);
  const map = water.clone(); map.needsUpdate = true; W.map = map; const m = new T.Mesh(g, new T.MeshLambertMaterial({ map })); m.position.set(0, WELL_TOP, CZ); m.receiveShadow = true; return m;
}

/* --- the water, and the coins under it --- */
function pool() {
  const shape = [], u = []; for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) { const x = i / 2, z = CZ + j / 2; if (oct(x + 0.25, z + 0.25) >= POOL) continue; for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { shape.push(x + a / 2, WL, z + b / 2); u.push((x + a / 2) / 4, (z + b / 2) / 4); } }
  const run = springWater({ FL, WL, CZ, R, POOL }), quad = (at, s, t) => { for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { shape.push(...at(a, b)); u.push((a * s) / 4, (b * t) / 4); } };
  for (const [x, y, z, w, d] of run.flat) quad((a, b) => [x + a * w, y, z + b * d], w, d); for (const [x, y0, y1, z, w] of run.fall) quad((a, b) => [x + a * w, y1 - b * (y1 - y0), z], w, y1 - y0);
  const g = new T.BufferGeometry(), n = new Float32Array(shape.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute("position", new T.Float32BufferAttribute(shape, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(n, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2));
  const map = water.clone(); map.needsUpdate = true; W.stream = map; // (its own: the kingdom's water holds the sky, this one holds the room: look/water.js)
  const m = new T.Mesh(g, new T.MeshLambertMaterial({ map, transparent: true, opacity: 0.66, depthWrite: false, color: "#1d7f9e" })); m.renderOrder = 4; m.userData.wellWater = true; m.raycast = () => { /* the pointer goes through */ }; return m;
}
const MAX = 600, GOLD = new T.Color("#ffcf4a"), SILVER = new T.Color("#c8d8ea");
function coins() {
  const flat = new T.InstancedMesh(new T.BoxGeometry(0.3, 0.07, 0.3), new T.MeshLambertMaterial({ emissive: "#ffffff", emissiveIntensity: 0.16 }), MAX); flat.count = 0; flat.frustumCulled = false; flat.raycast = () => { /* the pointer goes through */ }; W.coins = flat; root.add(flat);
}
// one coin each, where the draw of its number puts it: those that were there never move
function drawCoins() {
  const n = WELL.wish + WELL.gap; if (n === W.n) return; const M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3(1, 1, 1), p = new T.Vector3(), put = (k, i, salt, c) => { const a = h2(i, salt) * 6.283, r = 1.95 + Math.sqrt(h2(i, salt + 3)) * 1.05; q.setFromEuler(e.set((h2(i, salt + 5) - 0.5) * 0.5, h2(i, salt + 7) * 3, (h2(i, salt + 9) - 0.5) * 0.5)); W.coins.setMatrixAt(k, M.compose(p.set(Math.cos(a) * r, BED + 0.05 + 0.05 * Math.floor(h2(i, salt + 11) * 3), CZ + Math.sin(a) * r), q, s)); W.coins.setColorAt(k, c); };
  let k = 0; for (let i = 0; i < WELL.wish && k < MAX; i++) put(k++, i, 21, GOLD); for (let i = 0; i < WELL.gap && k < MAX; i++) put(k++, i, 57, SILVER);
  W.coins.count = k; W.coins.instanceMatrix.needsUpdate = true; if (W.coins.instanceColor) W.coins.instanceColor.needsUpdate = true;
  if (W.n >= 0 && n > W.n && W.was) { burst(V(0.6, WL, CZ + 1.9), "#9fd0f0", 8); snd("metalPot2", V(0, FL, CZ), 0.6, 1.3); } W.n = n;
}

/* --- the light: the day that falls down the shaft, what the water sends up to the vault, the gold, the candles --- */
const ray = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, blending: T.AdditiveBlending });
function shaft() {
  const p = [], c = []; for (let i = 0; i < 5; i++) for (const ax of [0, 1]) { const t = -0.9 + i * 0.45, top = (u) => (ax ? [t, u * 1.05] : [u * 1.05, t]), low = (u) => (ax ? [t * 1.7, u * 1.9] : [u * 1.9, t * 1.7]);
    for (const [u, y] of [[-1, 1], [-1, 0], [1, 0], [-1, 1], [1, 0], [1, 1]]) { const [x, z] = y ? top(u) : low(u), k = y ? 0.05 : 0.006; p.push(x, y ? LOW + 0.4 : WL, CZ + z); c.push(k * 1.1, k, k * 0.82); } }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); const m = new T.Mesh(g, ray); m.renderOrder = 6; m.raycast = () => { /* the pointer goes through */ }; return m;
}
// ripples of light on the vault, over the pool only and gone at its bank: two drawings that slide one over the other
function gleam() {
  const t = pixTex(64, 64, (c) => { c.fillStyle = "#000"; c.fillRect(0, 0, 64, 64); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const a = (x / 64) * 6.283, b = (y / 64) * 6.283, k = Math.abs(Math.sin(a * 2 + Math.sin(b * 2) * 1.3) + Math.sin(b * 3 + Math.cos(a * 2) * 1.2)); if (k < 0.2) { c.fillStyle = k < 0.09 ? "#8fe6ff" : "#2f7f9c"; c.fillRect(x, y, 1, 1); } } }); t.wrapS = t.wrapT = T.RepeatWrapping;
  const p = [], u = [], c = []; for (let x = -4; x < 4; x++) for (let z = CZ - 4; z < CZ + 4; z++) { const y = roof(oct(x + 0.5, z + 0.5)) - 0.03; if (Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5 - CZ)) < 1.2) continue; for (const [a, b] of [[0, 0], [1, 1], [0, 1], [0, 0], [1, 0], [1, 1]]) { const k = Math.max(0, Math.min(1, (POOL - oct(x + a, z + b)) / 1.5)); p.push(x + a, y, z + b); u.push((x + a) / 4, (z + b) / 4); c.push(k, k, k); } }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); const o = new T.Group();
  for (const s of [1, -1]) { const map = t.clone(); map.needsUpdate = true; const m = new T.Mesh(g, new T.MeshBasicMaterial({ map, color: "#1b262b", vertexColors: true, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, blending: T.AdditiveBlending })); m.renderOrder = 6; m.raycast = () => { /* the pointer goes through */ }; o.add(m); W.shine.push([map, s]); }
  return o;
}
const on = (k = 1) => () => W.k * k, lamp = (x, y, z, col, i, d, f = 0, o = on()) => (src(V(x, y, z), col, i, d, "puits", o).fl = f);
function light() {
  const own = { name: "La chambre du puits", col: "#a8d4e8", dose: 0.3, int: 1, warm: 0.1, haze: 0.95, min: 0.34, hem: 0.2 }; LUM.puits = own; LUM0.puits = { ...own };
  lamp(0, FL + 3.4, CZ, "#cfe2ff", 15, 13, 0, () => W.k * (1 - 0.55 * L_.lamp)); lamp(0, WL + 0.35, CZ + 2.3, "#ffc04a", 2.2, 4.5); lamp(0, WL + 0.35, CZ - 2.3, "#ffc04a", 2.2, 4.5); lamp(0, FL + 1.5, CZ - R + 0.6, "#ff9a4a", 15, 8, 1);
  for (const s of [-1, 1]) lamp(s * 7.9, FL + 3.3, CZ + 3.2, "#ff9b3d", 14, 8, 1); lamp(0, FL + 3.4, CZ - R - 0.5, "#ff4757", 5, 5); lamp(0, FL + 2.4, CZ + R - 1.6, "#ffe0b0", 9, 6);
}

/* --- every frame: the pail, what shows, the place's own light --- */
function haul(dt, p) {
  const on = onPail(p) && Math.abs(p.y - pail.y) < 0.3 && PH.ground, away = Math.hypot(p.x, p.z - CZ);
  if (pail.to === null) {
    if (pail.y < LOW) { if (!on && away > 1.5 && p.y < LOW) pail.left = true; pail.wait = on ? pail.wait + dt : 0; if (on && pail.wait > (pail.left ? 0.7 : 6)) { pail.to = RIM; pail.pull = 0; } }
    else if (!on && away > 2.6) pail.to = FL + 0.18; // up there it goes down again once you are off
  }
  if (pail.to === null) return;
  const d = pail.to - pail.y, v = (d > 0 ? UP : 7) * dt; if (d > 0 && !on && away > 1.2) { pail.to = FL + 0.18; return; } // you got off on the way
  pail.y = Math.abs(d) <= v ? pail.to : pail.y + Math.sign(d) * v;
  if (on && d > 0) { p.y = pail.y; PH.vy = 0; if ((pail.pull -= dt) <= 0 && d > UP / 2) { pail.pull = CHAIN; snd("arr_chain", V(0, pail.y + 2, CZ), 0.5); } } if (pail.y === pail.to) { pail.to = null; pail.wait = 0; pail.left = false; }
}
function tick(dt) {
  const p = S.follow ? null : player.position; if (!p) return; const under = below(p), near = Math.hypot(p.x, p.z - CZ) < 16; if (!S.st && !S.tp && !S.intro) haul(Math.min(dt, 0.1), p);
  root.visible = under || near; if (under !== W.was) { W.was = under; for (const t of tips) if (under) add(t); else t.removeFromParent(); if (under) { snd("metalPot2", V(0, FL, CZ), 0.5, 0.6); } }
  const deep = under && p.y < LOW + 1.5; W.k += ((deep ? 1 : 0) - W.k) * (1 - Math.exp(-dt * 6)); if (W.k < 0.01) W.k = 0;
  if (deep) L_.force = "puits"; else if (L_.force === "puits") L_.force = null;
  const top = 3.3, low = pail.y + 2.35; W.rope.visible = top > low; W.rope.scale.y = Math.max(0.05, top - low); W.rope.position.y = (top + low) / 2; if (!REDUCED) W.map.offset.set(simT * 0.02, simT * 0.013);
  WELL_MIRROR.on = deep; if (!root.visible) return; W.floats({ WL, CZ }); if (!REDUCED) W.stream.offset.set(0, -simT * 0.05); drawCoins(); W.bucket.position.y = pail.y;
  ray.color.setScalar(1 - 0.6 * L_.lamp); const t = REDUCED ? 0 : simT; W.shine.forEach(([m, s]) => m.offset.set(s * t * 0.021, t * 0.017 * s + (s > 0 ? 0 : 0.37)));
}
