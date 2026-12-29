import { Vox, h2, hv, sh, solid, vnoise, set_solid } from "../engine/three-setup.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { ROADS, ROAD_X, SLOTS, STREET_ENDS, STREET_W } from "./town.js";
import { BROOK, FIELDS, MX, MZ, groundAt, inWater, lineDist, mountAt, nearSewer } from "./land.js";
import { tipBox, set_tipBox } from "./surroundings.js";
import { SIGNS, signpost, set_signpost } from "./trails.js";

/* ---------- relief: the countryside has height; the castle and the town stay flat ----------
   ONE function says how high the open land is: reliefAt(x, z), a lookup in a grid of 1 m cells filled once (reliefLay, called by 25-land.js once
   the town is laid and the mountains are carved). groundAt returns it, so everything that asks the ground follows: your feet, the light pools,
   the weather, the emotes' rings.
   THE SHAPE. A target height per cell (a few named landforms, below), floored to whole metres: the land is flat benches. Then no cell may stand
   more than one step above or under any of its eight neighbours, so a bench ends in a bank of four steps: terraces you walk up everywhere,
   never a wall, never a pit. A step is RL_S = 0.25 m: you climb 0.36 without jumping (85-physics.js), and 0.25 is one texel of the grass.
   RL_TOP = 3 m at most: the lowest rock of the ring stands 4 m high, so the mountains keep a wall of 1 m or more above the highest bench.
   FLAT AT 0, whatever the target says: the castle, the moat and 10 m around; the sewers; the town (the band between the streets' ends from the
   moat to the pass, 2 m past them; plus every house built + 4 m and every street laid + 2 m: read from SLOTS and ROAD_X, so it holds for 0, 17, 61 houses and
   the board beyond); the south pass; the water and its shores; the waterfall's glade; the graveyard's clearing; the standing stones.
   PADS: what is placed by hand outside those (the mill, a field, a haystack, the dovecote) stands on a levelled pad: one height under all of it,
   never more than the flat ground around allows (a town that grows next to a field lowers it by itself).
   WHAT STANDS ON THE GROUND FOLLOWS IT, with no line changed where it is built: Vox.box and solid() are wrapped here. A box whose foot is at
   ground level (y under 0.3) is lifted by the ground under its middle, and the boxes above it within 4 m (the widest crown reaches 3.5 m from
   its trunk) take the same lift: a tree, a lantern, a mill go up in one piece. A flat tile wider than a cell is cut along the steps.
   RL.manual: boxes where nothing is lifted (the belvedere's stairs: they start at 0 and must end on the ledge at 12; the ground of the bay
   covers their first steps). A new place built from its own ground function (46-graveyard.js) goes there too, and reads reliefAt() itself.
   What is not a box (a lamp's light, the sails, a secret's point) is lifted in 47-relief-after.js.
   #relief=off: none of this, the flat world as it was. Options → « Relief de la campagne ». #terrain and #reach: the checks (98-terraincheck.js). */
export let RELIEF_ON;
export const RL_S = 0.25, RL_N = 448, RL_O = -224, RL_TOP = 3;
// g: steps per cell · kind: 0 open land, 1 rock (not ours), 2 flat · scope: one lift for everything built meanwhile (a signpost) · raw: the ground itself is being laid
export const RL = { g: null, kind: null, rocky: null, pads: [], manual: [[11, -189, 41, -185], [102, -123, 134, -98.5]], ax: 1e9, az: 1e9, al: 0, busy: 0, up: 0, raw: 0, scope: null, bad: 0, off: [], stat: null, shape: null };
export const reliefAt = (x, z) => { const g = RL.g; if (!g) return 0; const i = Math.floor(x) - RL_O, j = Math.floor(z) - RL_O; return i < 0 || j < 0 || i >= RL_N || j >= RL_N ? 0 : g[i + j * RL_N] * RL_S; };
// open land: where the ground is the land itself (no rock, no water, no moat, no pit). In the flat world: where the ground is 0
export const plainAt = (x, z) => groundAt(x, z) === reliefAt(x, z);
export function reliefLay() {
  if (!RELIEF_ON) return;
  const N = RL_N, O = RL_O, INF = 100, kind = new Uint8Array(N * N), U = new Int8Array(N * N).fill(INF), rocky = new Uint8Array(N * N), want = new Int8Array(N * N);
  const cells = (q, f) => { for (let j = Math.max(0, Math.floor(q[1]) - O); j < Math.min(N, Math.ceil(q[3]) - O); j++) for (let i = Math.max(0, Math.floor(q[0]) - O); i < Math.min(N, Math.ceil(q[2]) - O); i++) f(i + j * N); };
  const boxD = (x, z, q) => Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - z, 0, z - q[3]));
  // --- flat at 0 ---
  const FLAT = [[94, 68, 112, 107], [-192, -106, -138, -62], [-144, 116, -124, 136]]; // the private cabins + 4 m, the graveyard's clearing + 2 m, the waterfall's glade + 2 m, the standing stones (their ring of 6.5 m, 10 m around its middle)
  for (const s of SLOTS) FLAT.push([s.q[0] - 4, s.q[1] - 4, s.q[2] + 4, s.q[3] + 4]);
  for (const rz of ROADS) FLAT.push([ROAD_X[rz][0] - 2, rz - STREET_W - 2, ROAD_X[rz][1] + 2, rz + STREET_W + 2]);
  const flat = (x, z) => (Math.abs(x) < MX + 10 && Math.abs(z) < MZ + 10) || nearSewer(x, z) || (x > STREET_ENDS[0] - 2 && x < STREET_ENDS[1] + 2 && z >= MZ && z < 200) || (Math.abs(x) < 40 && z > 172)
    || ((x + 122.5) / 30) ** 2 + ((z + 18.5) / 23) ** 2 < 1 || lineDist(BROOK, x, z) < 6;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i + O + 0.5, z = j + O + 0.5; kind[i + j * N] = mountAt(x, z) > 0 ? 1 : flat(x, z) || inWater(x, z) ? 2 : 0; }
  for (const q of FLAT) cells(q, (k) => { if (!kind[k]) kind[k] = 2; });
  // 2 m of shore around any water (its bank is a box at 0), and 1 m under a rock lower than 4 m
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
    const x = i + O + 0.5, z = j + O + 0.5, k = i + j * N;
    if (inWater(x, z)) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const n = k + a + b * N; if (!kind[n]) kind[n] = 2; }
    else if (kind[k] === 1 && mountAt(x, z) < RL_TOP + 1) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const n = k + a + b * N; if (!kind[n]) U[n] = Math.min(U[n], Math.max(0, Math.floor((mountAt(x, z) - 1) / RL_S))); }
  }
  for (let k = 0; k < N * N; k++) if (kind[k] === 2) U[k] = 0;
  // --- the landforms: a target in metres (its whole part is the bench) ---
  const [f0, , f2] = FIELDS, pad = ([x, z, w, d]) => [x - 2, z - 2, x + w + 1, z + d + 2];
  const MILL = [-135, 49, -105, 66], WHEAT = pad(f0), EAST = pad(f2), KNOLL = [-88, -96];
  const target = (x, z) => {
    if (RL.shape) return RL.shape(x, z, MILL, WHEAT, EAST, KNOLL); // 24-zz-relief2.js
    // w: the benches' edges wander 3 m either way · foot: where the ring's rock begins (the same line as 25-land.js)
    const w = (vnoise(x / 19 + 1, z / 19 + 5) - 0.5) * 6, a = Math.atan2(z, x), foot = 186 + 12 * (vnoise(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 9) * 2 - 1);
    const off = (q) => Math.max(0, boxD(x, z, q) - 2 + w) / 8; // a bench every 8 m away from a pad
    // la butte du moulin (3 m), la terrasse des blés and la terrasse de l'est (2 m), la butte des cerisiers (2 m, a round knoll north of the lake)
    const hills = Math.max(RL_TOP + 0.99 - off(MILL), 2.99 - off(WHEAT), 2.99 - off(EAST), 2.99 - Math.max(0, Math.hypot(x - KNOLL[0], z - KNOLL[1]) - 8 + w) / 10);
    // les contreforts: three benches over the last 24 m before the rock
    const hill = RL_TOP + 0.99 - Math.max(0, foot - Math.hypot(x, z) + w) / 8;
    return [Math.max(0, hills, hill), hill >= hills];
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = i + j * N; if (kind[k]) continue; const [t, rk] = target(i + O + 0.5, j + O + 0.5); want[k] = RL.shape ? Math.min(RL_TOP / RL_S, Math.floor(t / RL_S)) : Math.min(RL_TOP, Math.floor(t)) / RL_S; rocky[k] = rk ? 1 : 0; }
  // the highest (lower) or lowest (upper) field that stays within one step of each of its eight neighbours; rock is no ground: nothing passes through it
  const sweep = (A, s) => {
    const f = (k, n) => { if (kind[n] !== 1) A[k] = s > 0 ? Math.min(A[k], A[n] + 1) : Math.max(A[k], A[n] - 1); };
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = i + j * N; if (kind[k] === 1) continue; if (i) f(k, k - 1); if (j) { f(k, k - N); if (i) f(k, k - N - 1); if (i < N - 1) f(k, k - N + 1); } }
      for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = i + j * N; if (kind[k] === 1) continue; if (i < N - 1) f(k, k + 1); if (j < N - 1) { f(k, k + N); if (i < N - 1) f(k, k + N + 1); if (i) f(k, k + N - 1); } }
    }
    return A;
  };
  // --- the pads, one after the other: as high as asked, as low as the flat ground and the pads before it demand ---
  const L = new Int8Array(N * N).fill(-INF);
  const PADS = [["mill", MILL, RL_TOP], ["wheat", WHEAT, 2], ["east field", EAST, 2], ["dovecote", [144, 28, 158, 40]], ["graveyard", [98, -126, 138, -90], 2]]; // the graveyard on its knoll (46-graveyard.js reads reliefAt itself: its own footprint is in RL.manual)
  for (const [name, q, h] of PADS) {
    const cap = sweep(U.slice(), 1), low = sweep(L.slice(), -1); let lv = (h ?? RL_TOP) / RL_S, top = INF, min = -INF, n = 0;
    if (h === undefined) { const k = Math.floor((q[0] + q[2]) / 2) - O + (Math.floor((q[1] + q[3]) / 2) - O) * N; lv = kind[k] ? 0 : want[k]; }
    cells(q, (k) => { if (kind[k] === 1) return; n++; top = Math.min(top, cap[k]); min = Math.max(min, low[k]); });
    if (!n) continue; if (min > top) { RL.bad++; (RL.why ??= []).push(`pad ${name} ${min} > ${top}`); } lv = Math.min(Math.max(lv, min), top);
    cells(q, (k) => { if (kind[k] === 1) return; U[k] = L[k] = lv; if (!kind[k]) kind[k] = 3; });
    // a pad that could not go as high as asked: the bench around it (13 m: its 2 + 8 m and the 3 m its edge wanders) stops at the pad's height, not a step above
    if (h !== undefined && lv < h / RL_S) cells([q[0] - 13, q[1] - 13, q[2] + 13, q[3] + 13], (k) => { if (!kind[k]) U[k] = Math.min(U[k], lv); });
    RL.pads.push({ name, box: q, y: lv * RL_S });
  }
  // --- the grid: the benches under the caps, the pads' skirts, then the banks ---
  const g = new Int8Array(N * N), skirt = sweep(L.slice(), -1);
  for (let k = 0; k < N * N; k++) g[k] = kind[k] === 1 ? 0 : kind[k] === 2 ? 0 : kind[k] === 3 ? U[k] : Math.max(Math.min(want[k], U[k]), skirt[k]);
  sweep(g, 1);
  for (let k = 0; k < N * N; k++) { if (kind[k] === 1) g[k] = 0; if (kind[k] === 3) kind[k] = 0; }
  // what must be 0 by now: a step of more than one, a flat cell that rose, a pad that sank
  let max = 0, up = 0;
  for (let j = 1; j < N; j++) for (let i = 1; i < N - 1; i++) { const k = i + j * N; if (kind[k] === 1) continue; max = Math.max(max, g[k]); if (g[k]) up++; if (kind[k] === 2 && g[k]) { RL.bad++; (RL.why ??= []).push(`flat ${i + O},${j + O}`); } for (const n of [k - 1, k - N, k - N - 1, k - N + 1]) if (kind[n] !== 1 && Math.abs(g[k] - g[n]) > 1) { RL.bad++; (RL.why ??= []).push(`step ${i + O},${j + O} ${g[k]} ${g[n]}`); } }
  for (const p of RL.pads) cells(p.box, (k) => { if (kind[k] !== 1 && g[k] * RL_S !== p.y) { RL.bad++; (RL.why ??= []).push(`sunk ${p.name}`); } });
  RL.g = g; RL.kind = kind; RL.rocky = rocky; RL.stat = { step: RL_S, max: max * RL_S, raised: up, bad: RL.bad, why: (RL.why ?? []).slice(0, 8), pads: Object.fromEntries(RL.pads.map((p) => [p.name, p.y])) };
}
// does the ground keep one height under a rectangle
function reliefEven(x, z, w, d) {
  const h = reliefAt(x + 0.001, z + 0.001); for (let a = Math.floor(x); a < x + w; a++) for (let b = Math.floor(z); b < z + d; b++) if (reliefAt(a + 0.5, b + 0.5) !== h) return false; return true;
}
// the ground of a tile (4 × 4, or one cell near water): a top per run of cells at one height, the benches paler the higher and the banks darker (so the relief reads from
// straight above, on the map), and a side wherever the neighbour is lower: earth, or rock on the foothills. Never the grass's material on a side:
// its texture is laid by x and z only. gr: the grass (or the cave's floor), v: everything else
export function reliefGround(gr, v, x, z, w, c) {
  if (!RL.g) return gr.top(x, 0, z, w, w, c);
  RL.raw++;
  const N = RL_N, g = RL.g, at = (a, b) => { const i = a - RL_O, j = b - RL_O; return i < 0 || j < 0 || i >= N || j >= N ? 0 : RL.kind[i + j * N] === 1 ? 99 : g[i + j * N]; }, tone = (s) => (s ? sh(c, (1 + 0.04 * Math.floor(s / 4)) * (s % 4 ? 0.9 : 1)) : c); // a bench: 4 % paler per metre up · a step of a bank: 10 % darker (the grass's own low tone)
  if (w === 1 || reliefEven(x, z, w, w)) gr.top(x, at(x, z) * RL_S, z, w, w, tone(at(x, z)));
  else {
    // strips along z or along x, whichever needs fewer (a bank that runs east-west is four strips one way, sixteen the other)
    const runs = (along) => { const out = []; for (let a = 0; a < w; a++) for (let b = 0, from = 0; b < w; b++) { const h = along ? at(x + from, z + a) : at(x + a, z + from); if (b === w - 1 || (along ? at(x + b + 1, z + a) : at(x + a, z + b + 1)) !== h) { out.push(along ? [x + from, z + a, b + 1 - from, 1, h] : [x + a, z + from, 1, b + 1 - from, h]); from = b + 1; } } return out; };
    const A = runs(false), B = runs(true); for (const [px, pz, pw, pd, s] of A.length <= B.length ? A : B) gr.top(px, s * RL_S, pz, pw, pd, tone(s));
  }
  // the sides: one box face per run of cells with the same two heights
  for (const [dx, dz, bit] of [[1, 0, 1], [-1, 0, 2], [0, 1, 16], [0, -1, 32]]) for (let a = 0; a < w; a++) for (let b = 0, from = 0; b < w; b++) {
    const cx = (t) => (dx ? x + a : x + t), cz = (t) => (dx ? z + t : z + a), h = at(cx(from), cz(from)), n = at(cx(from) + dx, cz(from) + dz);
    if (b < w - 1 && at(cx(b + 1), cz(b + 1)) === h && at(cx(b + 1) + dx, cz(b + 1) + dz) === n) continue;
    if (n < h) { const rk = RL.rocky[cx(from) - RL_O + (cz(from) - RL_O) * N], len = b + 1 - from, k = h2(cx(from), cz(from)) < 0.5 ? 0 : 1; natOn(rk ? "stone" : "earth"); v.box(cx(from), n * RL_S, cz(from), dx ? 1 : len, (h - n) * RL_S, dx ? len : 1, rk ? ["#8d8d98", "#7d7d8c"][k] : ["#8a7350", "#7d6848"][k], false, bit); natOff(); }
    from = b + 1;
  }
  RL.raw--;
}
// how much a box of w × d built around (cx, cz) with its foot at y goes up. Under the ground level (a bed, a pit): nothing.
// Wider than a cell on uneven ground: the lowest ground under it, so it is set into the bank and never floats
export function reliefLift(cx, y, cz, w = 0, d = 0) {
  if (RL.scope !== null) return RL.scope;
  if (y < -0.35 || RL.manual.some(([a, b, c, e]) => cx > a && cx < c && cz > b && cz < e)) return 0;
  if (y < 0.3) {
    let up = reliefAt(cx, cz);
    if ((w > 1 || d > 1) && w * d <= 4096) for (let a = Math.floor(cx - w / 2); a < cx + w / 2; a++) for (let b = Math.floor(cz - d / 2); b < cz + d / 2; b++) if (RL.kind[a - RL_O + (b - RL_O) * RL_N] !== 1) up = Math.min(up, reliefAt(a + 0.5, b + 0.5));
    RL.ax = cx; RL.az = cz; return (RL.al = up);
  }
  return Math.abs(cx - RL.ax) < 4 && Math.abs(cz - RL.az) < 4 ? RL.al : reliefAt(cx, cz);
}
// a thing with its foot on the ground and wider than a cell: counted when the ground under it is not level within two steps (it is set into the bank by more than that on one side)
function reliefFoot(x, y, z, w, d, what) {
  if (y < -0.35 || y >= 0.3 || (w <= 1 && d <= 1) || w * d > 4096 || RL.scope !== null) return;
  let lo = 99, hi = -99; for (let a = Math.floor(x); a < x + w; a++) for (let b = Math.floor(z); b < z + d; b++) { if (RL.kind[a - RL_O + (b - RL_O) * RL_N] === 1) continue; const h = reliefAt(a + 0.5, b + 0.5); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  if (hi - lo > 2 * RL_S && !RL.manual.some(([a, b, c, e]) => x + w / 2 > a && x + w / 2 < c && z + d / 2 > b && z + d / 2 < e)) RL.off.push([what, Math.round(x), Math.round(z), +w.toFixed(1), +d.toFixed(1), hi - lo]);
}

// Assigned from other files.
export const set_reliefLay = (v) => (reliefLay = v);
export const set_reliefGround = (v) => (reliefGround = v);


export function init() {
/* ---------- relief: the countryside has height; the castle and the town stay flat ----------
   ONE function says how high the open land is: reliefAt(x, z), a lookup in a grid of 1 m cells filled once (reliefLay, called by 25-land.js once
   the town is laid and the mountains are carved). groundAt returns it, so everything that asks the ground follows: your feet, the light pools,
   the weather, the emotes' rings.
   THE SHAPE. A target height per cell (a few named landforms, below), floored to whole metres: the land is flat benches. Then no cell may stand
   more than one step above or under any of its eight neighbours, so a bench ends in a bank of four steps: terraces you walk up everywhere,
   never a wall, never a pit. A step is RL_S = 0.25 m: you climb 0.36 without jumping (85-physics.js), and 0.25 is one texel of the grass.
   RL_TOP = 3 m at most: the lowest rock of the ring stands 4 m high, so the mountains keep a wall of 1 m or more above the highest bench.
   FLAT AT 0, whatever the target says: the castle, the moat and 10 m around; the sewers; the town (the band between the streets' ends from the
   moat to the pass, 2 m past them; plus every house built + 4 m and every street laid + 2 m: read from SLOTS and ROAD_X, so it holds for 0, 17, 61 houses and
   the board beyond); the south pass; the water and its shores; the waterfall's glade; the graveyard's clearing; the standing stones.
   PADS: what is placed by hand outside those (the mill, a field, a haystack, the dovecote) stands on a levelled pad: one height under all of it,
   never more than the flat ground around allows (a town that grows next to a field lowers it by itself).
   WHAT STANDS ON THE GROUND FOLLOWS IT, with no line changed where it is built: Vox.box and solid() are wrapped here. A box whose foot is at
   ground level (y under 0.3) is lifted by the ground under its middle, and the boxes above it within 4 m (the widest crown reaches 3.5 m from
   its trunk) take the same lift: a tree, a lantern, a mill go up in one piece. A flat tile wider than a cell is cut along the steps.
   RL.manual: boxes where nothing is lifted (the belvedere's stairs: they start at 0 and must end on the ledge at 12; the ground of the bay
   covers their first steps). A new place built from its own ground function (46-graveyard.js) goes there too, and reads reliefAt() itself.
   What is not a box (a lamp's light, the sails, a secret's point) is lifted in 47-relief-after.js.
   #relief=off: none of this, the flat world as it was. Options → « Relief de la campagne ». #terrain and #reach: the checks (98-terraincheck.js). */
RELIEF_ON = (() => { const h = hv("relief"); if (h) return h !== "off"; try { return JSON.parse(localStorage.getItem("a9-opts") ?? "{}").relief !== false; } catch { return true; } })();
if (RELIEF_ON) {
  const box0 = Vox.prototype.box, solid0 = solid, tip0 = tipBox, sign0 = signpost;
  Vox.prototype.box = function (x, y, z, w, h, d, hex, glow, faces) {
    if (!RL.g || RL.raw) return box0.call(this, x, y, z, w, h, d, hex, glow, faces);
    // a flat tile on uneven ground (the shade under a tree, a path's slab): one piece per run of cells, each on its own step
    if (h === 0 && y > -0.35 && y < 0.3 && (w > 1 || d > 1) && w <= 64 && d <= 64 && RL.scope === null && !reliefEven(x, z, w, d)) {
      for (let a = Math.floor(x); a < x + w; a++) { const x0 = Math.max(x, a), x1 = Math.min(x + w, a + 1); for (let b = Math.floor(z), from = b; b < z + d; b++) if (b + 1 >= z + d || reliefAt(a + 0.5, b + 1.5) !== reliefAt(a + 0.5, from + 0.5)) { const z0 = Math.max(z, from), z1 = Math.min(z + d, b + 1); put(this, x0, y, z0, x1 - x0, 0, z1 - z0, hex, glow, faces, reliefLift(a + 0.5, y, from + 0.5)); from = b + 1; } }
      return this;
    }
    if (h > 0) reliefFoot(x, y, z, w, d, "box");
    return put(this, x, y, z, w, h, d, hex, glow, faces, reliefLift(x + w / 2, y, z + d / 2, w, d));
  };
  // the box is built where the flat world has it, so every rule of Vox.box judges it as before (what gets a collision box, what the camera
  // remembers); then its corners, its record and its collision box (RL.up, below) go up
  const put = (v, x, y, z, w, h, d, hex, glow, faces, up) => {
    const key = glow === true ? "g" : glow || "a", from = v.q[key]?.[0].length ?? 0, nb = v.bx?.length ?? 0;
    RL.busy++; RL.up = up; try { box0.call(v, x, y, z, w, h, d, hex, glow, faces); } finally { RL.busy--; }
    if (up) { const p = v.q[key][0]; for (let i = from + 1; i < p.length; i += 3) p[i] += up; if ((v.bx?.length ?? 0) > nb) { const b = v.bx[v.bx.length - 1]; b[1] += up; b[4] += up; } }
    return v;
  };
  // a collision box asked by hand follows the same rule (the ones a Vox makes by itself take their box's lift)
  set_solid(function (x, y, z, w, h, d) { if (!RL.g) return solid0(x, y, z, w, h, d); if (RL.busy) return solid0(x, y + RL.up, z, w, h, d); reliefFoot(x, y, z, w, d, "solid"); return solid0(x, y + reliefLift(x + w / 2, y, z + d / 2, w, d), z, w, h, d); });
  set_tipBox(function (x, y, z, w, h, d, tip) { return tip0(x, y + (RL.g ? reliefLift(x + w / 2, y, z + d / 2, w, d) : 0), z, w, h, d, tip); });
  // a signpost is one thing: its post, its arms (built apart, turned) and the names painted on them go up together
  set_signpost(function (x, z, arms) { const n = SIGNS.tp.length, up = reliefAt(x, z); RL.scope = up; try { sign0(x, z, arms); } finally { RL.scope = null; } for (let i = n + 1; i < SIGNS.tp.length; i += 3) SIGNS.tp[i] += up; });
}
}
