import { T, rng, shuffled } from "../engine/boot.js";
import { GRID, R, Vox, add, h2, hv, scene, sh, solid, solids } from "../engine/three-setup.js";
import { SURF } from "../engine/surfaces.js";
import { NS_FAM, NS_M, NS_STAT, set_NS_M } from "../engine/surfaces-nature.js";
import { foliageBox } from "./trees-foliage-touch.js";
import { RL, reliefLift } from "./relief.js";
import { APPLE, deco } from "./land.js";

/* ---------- the trees chosen on the choice page (notes/maquette-jeu/choix/tex/31-parts-nature.js): shapes and material together ----------
   Fir « Rameaux » (treeFir: the meadows' firs, the dark pines of the north-east), mountain tree « Mélèze » (treeLarch: the range's slopes, the
   ledges of the pass), leafy tree « Feuillage détaillé » (treeLeafy: oaks, maples, blossom, apple trees, willows, birches), and the bushes in the
   same foliage (treeBush). 25-land.js's oak(), pine(), birch(), bush() call them.
   NO TWO ALIKE, NOTHING IN A ROW: every tree draws its own numbers from its place (treeSeed): height, tone, which way and how much it leans, where
   each bough, lobe, tuft and root goes. Lobes turn by the golden angle from a start of their own; nothing is mirrored.
   ON THE GRID: every edge is a multiple of 1/16 m (the game's point), most of 1/8 or 1/4.
   WHAT IT COSTS. A tree is 50 to 100 boxes, so the trees no longer go in the one mesh of the decor (drawn whole in every view): they are cut in
   squares of TREE_CELL metres, each one mesh of what gives the trees their outline (`main`: trunk, cores, boughs, lobes), and in squares of TREE_SUB
   metres for their small parts (`det`: tips, sprigs, lit tops, tufts, roots, snow). The card only draws the squares in view; the small parts cast
   no shadow and are drawn only nearer than the distance where a sprig of 0.25 m is 1.5 screen pixels (treesLod: 214 m on a 1200 px high window
   at Pixels ×1; measured there by tools/treelod.mjs: 264 pixels in a million change by more than 8 levels of 255, none by more than 40).
   FOR THE CAMERA AND YOUR FEET: `main` boxes are remembered like any Vox box (what hides you, what the pointer hits); `det` boxes are not (as the
   leaf tufts before them). Collision boxes follow Vox's own rule (under 2.6 m) on the trunk and on the body of the tree (a fir's cores, a
   crown's core, a bush's two boxes); boughs and lobes are foliage, you walk through their ends. (With a box on each bough a fir was a cross
   with four pockets at chest height: whoever walked into one had to back out; camtest's walk over the mill hill stopped there three times.)
   No box is 1.5 thick and 3 tall: a tree is never a thing the camera goes round (86-camera.js).
   #trees=det: the small parts at any distance · #trees=nodet: never · #trees=120: up to 120 m (tools/treelod.mjs measures the switch). Numbers: TREE_STAT (tools/treeperf.mjs, #natstat). */
const TREE_STAT = { fir: 0, larch: 0, leafy: 0, birch: 0, bush: 0, main: 0, det: 0, solids: 0, moved: 0, clash: 0, chunks: 0, subs: 0, detShown: 0, detAt: 0 };
const TREE_PX = [1.5, 1]; // the small parts go under 1.5 pixels; one whorl in two of the range's larches under 1 (a bough is as thick as a sprig, but 1 to 2 m long: a line as long as it is a pixel thick)
const TREE_CELL = 64;
const TREE_SUB = 32;
// a fern: fronds that leave the ground together, rise and come back down to it, a dark stem under every leaflet of the first half: nothing of it hangs in the air
export function treeFern(v, x, y, z, k, greens) {
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + k + (h2(i, k) - 0.5) * 0.4, L = 0.38 + h2(k, i) * 0.24, H = 0.16 + h2(i, k + 3) * 0.16, N = 7, at = (j) => H * Math.sin((j / N) * 3.1);
    for (let j = 0; j < N; j++) {
      const t = (j + 0.5) / N, p = at(j), q = at(j + 1), s = Math.max(L / N + 0.012, 0.045 + 0.06 * Math.sin(t * 3.1)), g = greens[(i + j) % greens.length], px = x + Math.cos(a) * L * t, pz = z + Math.sin(a) * L * t, lo = Math.min(p, q);
      v.box(px - s / 2, y + lo, pz - s / 2, s, Math.abs(q - p) + 0.03, s, g); if (lo > 0.03 && j < 5) v.box(px - 0.02, y, pz - 0.02, 0.04, lo, 0.04, sh(g, 0.62), false, 51);
    }
  }
}
const TREE_SPRIG = 0.25;
let TREE;
export let TREE_FAM;
// five tones, as the tiles give their blocks (11-tiles.js): two firs side by side are never the same green
const TREE_TONE = [0.9, 0.95, 1, 1.05, 1.1], TREE_IN = [61, 62, 31, 47]; // TREE_IN: a part that grows out of a face (+x, -x, +z, -z) has no face against it
const t4 = (n) => Math.round(n * 4) / 4, t8 = (n) => Math.round(n * 8) / 8, t16 = (n) => Math.round(n * 16) / 16;
const treeSeed = (x, z) => 1 + Math.floor(h2(x * 0.731 + 11.3, z * 1.197 - 5.9) * 2147483000);
// where a tree's boxes go: a square of the land (the decor's trees), of the range (no shadow, as the rock they stand on), or the Vox it was
// asked in (the castle's yard, the rock over the cave, the pass). One lift for the whole tree: the ground under its trunk
function treeOpen(x, z, v, y0, mount, fw = 0, fd = 0, old = null) {
  const chunk = !TREE.built && (mount || v === deco); let c = null, e = null;
  if (chunk) {
    const key = (n) => (mount ? "m" : "s") + Math.floor(x / n) + "," + Math.floor(z / n), mk = () => { const q = new Vox(); q.surf = false; return q; }, k = key(TREE_CELL), ks = key(TREE_SUB);
    c = TREE.cells.get(k); if (!c) TREE.cells.set(k, (c = { main: mk(), shadow: !mount }));
    e = TREE.subs.get(ks); if (!e) TREE.subs.set(ks, (e = { det: mk(), mid: mount ? mk() : null }));
  }
  TREE.c = { main: c ? c.main : v, det: e ? e.det : v, mid: e ? e.mid ?? c.main : v, direct: !c, v, auto: v.auto, y0, nsm: NS_M, surf: SURF.auto, scope: RL.scope, q: [], sol: [], at: [x, z] };
  v.auto = false; SURF.auto = false; RL.scope = y0 > 0 || !RL.g ? 0 : reliefLift(x + fw / 2, 0, z + fd / 2, fw, fd);
  // WHERE THINGS STAND DOES NOT CHANGE: the land is sown by dice that ask the collision boxes whether a place is free (45-around.js). Until the
  // decor is built a tree answers with the boxes of the tree it replaces (`old`), so every tree, bush and rock stands where it stood; its real
  // boxes wait in TREE.pend and take their place in treesBuild()
  if (old && TREE.c.auto && !TREE.built) for (const q of old) if (treeAuto(...q)) TREE.hold.push(solid(...q));
}
const treeAuto = (x, y, z, w, h, d) => y < 2.6 && Math.min(w, d) >= 0.1 && (h >= 0.3 ? Math.max(w, d) >= 0.2 : h >= 0.1 && Math.min(w, d) >= 0.6); // Vox's own rule (10-three.js)
// A tree is drawn on a grid, so two trees whose crowns meet would often have faces in one plane, and those flicker (98-coplanar.js). Its boxes are
// first only listed; treeClose() then moves the whole tree by sixteenths of a metre (up to 3 up, 7 along x and z, the nearest first) until none of its
// faces lies in a face of a tree already standing, and only then builds it
const TREE_NONE = [0, 0, 0];
const TREE_NEAR = new Map();
let TREE_SHIFT;
function treeClose() {
  const o = TREE.c, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  // first its own small parts: one whose face lies in a face of another box of the tree grows by a point on that side (it stays where it is fixed)
  o.q.forEach((q, i) => { if (q[0] !== 1) return; const D = q.slice(2, 8); for (let t = 0, k; t < 6 && (k = o.q.reduce((m, p, j) => (m < 0 && j !== i && (p[0] !== 1 || j < i) ? treeClash(D, p.slice(2, 8), true) : m), -1)) >= 0; t++) { if (k < 3) D[k] -= 0.0625; D[(k % 3) + 3] += 0.0625; } for (let k = 0; k < 6; k++) q[k + 2] = D[k]; });
  // then its large ones (two boughs of one whorl start at the same height: their undersides, of two greens, lay in one plane): the later one grows
  // by 4 mm on that side, which no eye sees and no grid of sixteenths meets again
  o.q.forEach((q, i) => { if (q[0] === 1) return; const D = q.slice(2, 8); for (let t = 0, k; t < 6 && (k = o.q.reduce((m, p, j) => (m < 0 && j < i ? treeClash(D, p.slice(2, 8), true) : m), -1)) >= 0; t++) { if (k < 3) D[k] -= 0.004; D[(k % 3) + 3] += 0.004; } for (let k = 0; k < 6; k++) q[k + 2] = D[k]; });
  const B = o.q.map((q) => [q[2], o.y0 + q[3], q[4], q[5], q[6], q[7]]);
  for (const q of B) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k] + q[k + 3] + 0.1875); }
  const near = new Set(), cells = []; for (let i = Math.floor(b[0] / 16); i <= Math.floor(b[3] / 16); i++) for (let j = Math.floor(b[2] / 16); j <= Math.floor(b[5] / 16); j++) { const k = i + "," + j; cells.push(k); for (const t of TREE_NEAR.get(k) ?? []) if (t.b[0] < b[3] && t.b[3] > b[0] && t.b[1] < b[4] && t.b[4] > b[1] && t.b[2] < b[5] && t.b[5] > b[2]) near.add(t); }
  const M = 0.5; // (only boxes within reach of this tree, moved as far as it may be, can share a plane with it: the same answer, found sooner)
  const others = [...near].flatMap((t) => t.B).filter((p) => p[0] < b[3] + M && p[0] + p[3] > b[0] - M && p[1] < b[4] + M && p[1] + p[4] > b[1] - M && p[2] < b[5] + M && p[2] + p[5] > b[2] - M), A = [0, 0, 0, 0, 0, 0];
  const sh3 = TREE_SHIFT.find(([dx, dy, dz]) => !B.some((q) => { A[0] = q[0] + dx / 16; A[1] = q[1] + dy / 16; A[2] = q[2] + dz / 16; A[3] = q[3]; A[4] = q[4]; A[5] = q[5]; return others.some((p) => treeClash(A, p) >= 0); })) ?? TREE_NONE, [dx, dy, dz] = sh3.map((n) => n / 16);
  if (dx || dy || dz) TREE_STAT.moved++; if (others.length && sh3 === TREE_NONE) TREE_STAT.clash++;
  for (const q of B) { q[0] += dx; q[1] += dy; q[2] += dz; }
  // (in the pine wood no place of the 256 is clear of every neighbour: what still lies in a neighbour's face grows by the same 4 mm)
  if (others.length) B.forEach((D, i) => { const q = o.q[i]; for (let t = 0, k; t < 6 && (k = others.reduce((m, p) => (m < 0 ? treeClash(D, p, true) : m), -1)) >= 0; t++) { if (k < 3) { D[k] -= 0.004; q[k + 2] -= 0.004; } D[(k % 3) + 3] += 0.004; q[(k % 3) + 5] += 0.004; } });
  const me = { b, B, at: o.at }; for (const k of cells) { const a = TREE_NEAR.get(k); if (a) a.push(me); else TREE_NEAR.set(k, [me]); }
  for (const [det, fam, x, y, z, w, h, d, hex, faces] of o.q) {
    const v = det === 1 ? o.det : det ? o.mid : o.main, nb = v.bx?.length ?? 0;
    set_NS_M(TREE_FAM[fam] ?? null); v.box(x + dx, o.y0 + y + dy, z + dz, w, h, d, hex, false, faces);
    if (!det && !o.v.waste && (fam === "leaf3" || fam === "needle3")) foliageBox(x + dx, o.y0 + y + dy + (RL.scope ?? 0), z + dz, w, h, d, hex, fam === "needle3" ? 1 : 0); // foliage answers when you walk through it: 13-zzz-foliage.js
    if (det === 1) { TREE_STAT.det++; if (o.direct && v.bx) v.bx.length = nb; } else TREE_STAT.main++;
  }
  if (!o.v.waste) for (const [x, y, z, w, h, d] of o.sol) { TREE_STAT.solids++; if (TREE.built) solid(x + dx, o.y0 + y + dy, z + dz, w, h, d); else TREE.pend.push([x + dx, o.y0 + y + dy + RL.scope, z + dz, w, h, d]); }
  o.v.auto = o.auto; set_NS_M(o.nsm); SURF.auto = o.surf; RL.scope = o.scope; TREE.c = null;
}
// one box of the tree being built. det: 1 a small part, 2 one whorl in two of a tree of the range (TREE_PX), 0 the rest · fam: its tile (null: flat)
function treeBox(det, fam, x, y, z, w, h, d, hex, faces = 63) { TREE.c.q.push([det, fam, x, y, z, w, h, d, hex, faces]); }
// its collision box, by Vox's own rule, where the tree was asked in a Vox that makes them
function treeSolid(x, y, z, w, h, d) { if (TREE.c.auto && treeAuto(x, y, z, w, h, d)) TREE.c.sol.push([x, y, z, w, h, d]); }
// a part that grows out of a core [cx, cz, cw, cd] towards a (0: +x, 1: -x, 2: +z, 3: -z), from l0 to l1 away from its face, ww wide, oo along the face
const treeOut = (a, cx, cz, cw, cd, l0, l1, oo, ww) => (a === 0 ? [cx + cw + l0, cz + oo, l1 - l0, ww] : a === 1 ? [cx - l1, cz + oo, l1 - l0, ww] : a === 2 ? [cx + oo, cz + cd + l0, ww, l1 - l0] : [cx + oo, cz - l1, ww, l1 - l0]);
// two boxes [x, y, z, w, h, d] with faces that look the same way in one plane and overlap there would flicker: the axis of the first such pair
// (+ 3 when it is their far faces), or -1
function treeClash(A, B, side = false) {
  for (let k = 0; k < 3; k++) {
    const u = (k + 1) % 3, w = (k + 2) % 3, e = 1e-4, lo = Math.abs(A[k] - B[k]) < e;
    if ((lo || Math.abs(A[k] + A[k + 3] - B[k] - B[k + 3]) < e) && A[u] < B[u] + B[u + 3] - e && B[u] < A[u] + A[u + 3] - e && A[w] < B[w] + B[w + 3] - e && B[w] < A[w] + A[w + 3] - e) return side && !lo ? k + 3 : k;
  }
  return -1;
}

/* --- the fir « Rameaux »: tiers of uneven height and width, each pushed off the trunk's axis, the trunk showing between them; a tier is a core
   and four boughs of four lengths that end lower than they start, this year's growth lit on top, a sprig under or beside --- */
export function treeFir(x0, z0, s0, v, C, y0 = 0) {
  const x = t16(x0), z = t16(z0);
  const r = rng(treeSeed(x, z)), s = 0.9 + s0 * 0.7, tone = TREE_TONE[Math.floor(r() * 5)], G = [sh(C[0], tone), sh(C[1], tone)], R3 = () => (Math.floor(r() * 3) - 1) * 0.25;
  // one fir in two leans: a sixteenth or an eighth of a metre more at each tier, its own way
  const la = r() * 6.2832, lk = r() < 0.5 ? 0 : r() < 0.5 ? 0.0625 : 0.125, lx = (i) => t16(Math.cos(la) * lk * i), lz = (i) => t16(Math.sin(la) * lk * i);
  treeOpen(x0, z0, v, y0, false, 0, 0, [[x0 - 0.3, 0, z0 - 0.3, 0.6, 1.5 * s, 0.6], ...[0, 1, 2, 3, 4].map((k) => { const w = (3.2 - k * 0.6) * s; return [x0 - w / 2, (1.2 + k) * s, z0 - w / 2, w, s, w]; })]); TREE_STAT.fir++;
  let y = t4(1.1 * s), w = t4(3.2 * s), i = 0; const tiers = [];
  for (; w > 0.7; i++) { const hh = [0.75, 1, 1, 1.25][Math.floor(r() * 4)]; tiers.push([y, w, hh, R3(), R3(), (i + (r() < 0.25 ? 1 : 0)) % 2]); y += hh + 0.125; w = t4(w - (0.42 + r() * 0.34) * s); }
  const n = tiers.length;
  // the trunk, one piece per tier when it leans (its foot goes a step into the ground: the land is in steps of 0.25)
  if (!lk) treeBox(0, "bark2", x - 0.25, -0.25, z - 0.25, 0.5, y + 0.25, 0.5, "#4a2f18", 55);
  else for (let k = 0; k < n; k++) { const a = k ? tiers[k][0] : -0.25, b = k < n - 1 ? tiers[k + 1][0] : y; treeBox(0, "bark2", x - 0.25 + lx(k), a, z - 0.25 + lz(k), 0.5, b - a, 0.5, "#4a2f18", k ? 63 : 55); }
  treeSolid(x - 0.25, 0, z - 0.25, 0.5, tiers[0][0], 0.5);
  tiers.forEach(([ty, tw, hh, rx, rz, ci], k) => {
    const cw = Math.max(0.75, t4(tw * 0.5)), tx = lx(k), tz = lz(k); let ox = rx + tx, oz = rz + tz;
    // a core's side never lies in the trunk's own side
    if (Math.abs(ox - cw / 2 - tx + 0.25) < 1e-4) ox -= 0.125; else if (Math.abs(ox + cw / 2 - tx - 0.25) < 1e-4) ox += 0.125;
    if (Math.abs(oz - cw / 2 - tz + 0.25) < 1e-4) oz -= 0.125; else if (Math.abs(oz + cw / 2 - tz - 0.25) < 1e-4) oz += 0.125;
    const cx = x - cw / 2 + ox, cz = z - cw / 2 + oz;
    treeBox(0, "needle3", cx, ty, cz, cw, hh, cw, G[1]); treeSolid(cx, ty, cz, cw, hh, cw);
    for (let a = 0; a < 4; a++) {
      const len = Math.max(0.25, t4(tw * (0.2 + 0.2 * r()))), bw = Math.max(0.5, t4(cw * (0.55 + 0.4 * r()))), o = t4((cw - bw) * r()), bh = hh - 0.25, c = G[(ci + (a & 1)) % 2], tip = Math.max(0.25, t4(len * 0.4));
      const B = (det, fam, l0, l1, yy, hgt, ww, oo, cc, f) => { const [bx, bz, bW, bD] = treeOut(a, cx, cz, cw, cw, l0, l1, oo, ww); treeBox(det, fam, bx, yy, bz, bW, hgt, bD, cc, f); return [bx, yy, bz, bW, hgt, bD]; };
      B(0, "needle3", 0, len, ty + 0.25, bh, bw, o, c, TREE_IN[a]);
      B(1, "needle3", len, len + tip, ty, Math.max(0.25, bh - 0.25), Math.max(0.25, bw - 0.25), o + (r() < 0.5 ? 0 : 0.25), c);
      B(1, null, Math.min(len - 0.25, t4(len * r() * 0.5)), len, ty + 0.25 + bh, 0.125, Math.max(0.25, bw - 0.25), o + (r() < 0.5 ? 0 : 0.25), sh(c, 1.22), 55);
      if (r() < 0.7) { const tl = t4(r() * len); B(1, "needle3", tl, tl + 0.375, ty - 0.125 + (r() < 0.5 ? 0 : 0.4375), 0.375, 0.25, o - 0.125 + (r() < 0.5 ? bw : 0), G[1]); }
    }
  });
  const ex = lx(n - 1), ez = lz(n - 1);
  // the top: it wraps the trunk's end (a point wider each side, a point lower: the trunk's top is inside it, and lies in no other face)
  treeBox(0, "needle3", x - 0.3125 + ex, y - 0.0625, z - 0.3125 + ez, 0.625, 0.6875, 0.625, G[0]); treeBox(0, "needle3", x - 0.125 + ex + R3() / 2, y + 0.625, z - 0.125 + ez + R3() / 2, 0.25, 0.5, 0.25, G[1], 55);
  treeClose();
}

/* --- does a bough at (x, z), `alt` metres up, carry snow? THE ONE PLACE THAT DECIDES (the seasons to come change this function, nothing else:
   winter would lower the line, summer answer no). Today: only in altitude (Léo, 26/12), from the height where the land itself starts to carry
   snow. The land's own data: the pass lays snow on its ledges from 18 m up (45-zz-pass.js), the range's caps start at 46 m (25-land.js), and no
   larch grows over 26 m in the range or 30 m on the pass: with the caps' line no tree would ever carry any. So: the lower of the land's two lines.
   The dice are thrown before this is asked: a tree keeps every other bough, sprig and step where it was. #snow=all: everywhere, as before --- */
let TREE_SNOW;
function treeSnowy(x, z, alt) { TREE_SNOW.asked++; const yes = TREE_SNOW.all || alt >= TREE_SNOW.line; if (yes) TREE_SNOW.kept++; return yes; }

/* --- the mountain tree « Mélèze »: the trunk shows all the way up, thin whorls of boughs with gaps between them, snow on a few.
   sc: its size (1: 7 to 9 m; the pass's ledges carry small ones) --- */
export function treeLarch(x0, z0, v, y0 = 0, sc = 1, mount = false) {
  const x = t16(x0), z = t16(z0);
  // a ledge of the pass is also a cell of the range: no second larch within a metre of one that stands there (two trunks 0.4 m apart, boughs in each other)
  if (!mount && (TREE_NEAR.get(Math.floor(x / 16) + "," + Math.floor(z / 16)) ?? []).some((t) => Math.hypot(t.at[0] - x, t.at[1] - z) < 1)) return;
  const r = rng(treeSeed(x, z)), tone = TREE_TONE[Math.floor(r() * 5)], L = [sh("#4f8a3c", tone), sh("#74ab48", tone)], H = t4((7 + r() * 2) * sc), tw = sc < 0.7 ? 0.25 : 0.375, hw = tw / 2, rs = Math.min(1, 0.5 + 0.5 * sc);
  // the trunk steps an eighth of a metre sideways once or twice on its way up (or not at all), its own way
  const nseg = 1 + Math.floor(r() * 3), dx = Math.floor(r() * 3) - 1, dz = Math.floor(r() * 3) - 1, seg = (yy) => Math.min(nseg - 1, Math.floor((yy / H) * nseg));
  treeOpen(x0, z0, v, y0, mount); TREE_STAT.larch++;
  for (let k = 0; k < nseg; k++) { const a = k ? t8((H * k) / nseg) : -0.25, b = k < nseg - 1 ? t8((H * (k + 1)) / nseg) : H; treeBox(0, "bark2", x - hw + dx * k * 0.125, a, z - hw + dz * k * 0.125, tw, b - a, tw, "#5a4030", k ? 63 : 55); }
  treeSolid(x - hw, 0, z - hw, tw, Math.min(H, 2.5), tw);
  for (let y = t8(1.5 * sc), i = 0; y < H - 0.25; y += 0.625 + (r() < 0.4 ? 0.25 : 0), i++) {
    const reach = (1.9 * (1 - y / (H + 1)) + 0.4) * rs, k = seg(y), cx = x - hw + dx * k * 0.125, cz = z - hw + dz * k * 0.125;
    // the needles around the trunk: a full crown (bare boughs on a pole looked dead: Léo, 27/12), narrower towards the top, each whorl off its own way
    { const w = Math.max(tw + 0.25, t8(reach * (1.1 + 0.3 * r()))), ox = t16((r() - 0.5) * 0.25), oz = t16((r() - 0.5) * 0.25), hh = r() < 0.5 ? 0.75 : 0.9375; treeBox(0, "needle3", cx + hw - w / 2 + ox, y - 0.1875, cz + hw - w / 2 + oz, w, hh, w, L[i % 2 ? 0 : 1], 63); }
    for (let a = 0; a < 4; a++) {
      if (r() < 0.1) continue;
      const len = t4(reach * (0.65 + 0.35 * r())), bw = r() < 0.5 ? 0.5 : 0.75, o = hw - bw / 2 + t8((r() - 0.5) * 0.25), c = L[(i + a) % 2], sprig = r() < 0.6, snow = r() < 0.12 && treeSnowy(x, z, y0 + y); if (len < 0.25) continue;
      // (the boughs along z two points lower than those along x: wider than the trunk, two neighbours of a whorl meet at its corner, and their tops, or the snow on one, would lie in one plane)
      const B = (det, fam, l0, l1, yy, hgt, cc, f) => { const [bx, bz, bW, bD] = treeOut(a, cx, cz, tw, tw, l0, l1, o, bw); treeBox(det, fam, bx, yy - (a >> 1) * 0.125, bz, bW, hgt, bD, cc, f); };
      B(i % 2 ? 2 : 0, "needle3", 0, len, y, 0.25, c, TREE_IN[a]); B(1, "needle3", len, len + 0.25, y - 0.125, 0.25, c, TREE_IN[a]);
      if (sprig && t4(len * 0.3) < len) B(1, "needle3", t4(len * 0.3), Math.min(len, t4(len * 0.3) + 0.375), y - 0.25, 0.25, L[0], 59); // (never past the bough's end: its sides would lie in the tip's)
      if (snow) B(1, null, t4(len * 0.2), len, y + 0.25, 0.0625, "#eef0f4", 55);
    }
  }
  treeBox(0, "needle3", x - 0.125 + dx * (nseg - 1) * 0.125, H, z - 0.125 + dz * (nseg - 1) * 0.125, 0.25, 0.5, 0.25, L[1], 55);
  treeClose();
}

/* --- the leafy tree « Feuillage détaillé »: a trunk with roots and two forks, a core and lobes all around it by the golden angle (never two
   facing each other), each its size, height and tone, the dark under each, a lit top, small tufts that stick out.
   C: [trunk, leaves, lighter, darker, top] · kind 1: a birch (a thin white trunk with dark marks, a small crown high up) · r: the land's own
   dice, thrown as many times as oak() and birch() did, so that everything laid after a tree stays where it was --- */
const TREE_BIRCH = ["#e9e4d6", "#8fbf4a", "#a4cc5a", "#7aad42", "#b4d86a"];
const TREE_LEAFY = [{ tw: 0.625, th: 2.4, y0: 2.1, cw: 2.4, ch: 1.7, n: 7, k: 1, sv: 0.6 }, { tw: 0.4375, th: 3.6, y0: 3, cw: 1.75, ch: 1.4, n: 5, k: 0.68, sv: 0.5 }];
export function treeLeafy(x0, z0, r0, v, C0, kind = 0, y0 = 0) {
  const x = t16(x0), z = t16(z0);
  const P = TREE_LEAFY[kind], s = 0.9 + r0() * P.sv, apple = C0 === APPLE; if (apple) for (let k = 0; k < 14; k++) r0();
  if (kind) C0 = TREE_BIRCH;
  const r = rng(treeSeed(x, z)), tone = TREE_TONE[Math.floor(r() * 5)], C = C0.map((c, i) => (i ? sh(c, tone) : c)), hw = P.tw / 2, th = t4(P.th * s), yb = t4(P.y0 * s), sk = s * P.k;
  // it leans: the crown stands up to 0.375 m off the foot, the upper half of the trunk half of that
  const la = r() * 6.2832, lk = Math.floor(r() * 4) * 0.125, kx = x + t8(Math.cos(la) * lk), kz = z + t8(Math.sin(la) * lk), ux = t16((kx - x) / 2), uz = t16((kz - z) / 2), cut = t4(th * 0.55);
  treeOpen(x0, z0, v, y0, false, 0, 0, y0 ? null : kind ? [[x0 - 0.22, 0, z0 - 0.22, 0.44, 3.6 * s, 0.44]] : [[x0 - 0.35, 0, z0 - 0.35, 0.7, 2.4 * s, 0.7], [x0 - 1.9 * s, 2.2 * s, z0 - 1.9 * s, 3.8 * s, 1.5 * s, 3.8 * s], [x0 - 2.3 * s, 2.6 * s, z0 - 0.9 * s, 0.5 * s, 0.9 * s, 1.8 * s], [x0 + 1.8 * s, 2.5 * s, z0 - 1 * s, 0.5 * s, 0.9 * s, 2 * s]]); TREE_STAT[kind ? "birch" : "leafy"]++;
  treeBox(0, "bark2", x - hw, -0.25, z - hw, P.tw, cut + 0.25, P.tw, C[0], 55); treeBox(0, "bark2", x - hw + ux, cut, z - hw + uz, P.tw, th - cut, P.tw, C[0]);
  treeSolid(x - hw, 0, z - hw, P.tw, Math.min(th, 2.5), P.tw);
  // roots on three of its four sides, forks on two (an arm, then a stub that goes up into the crown)
  const sides = shuffled([0, 1, 2, 3], r);
  for (const a of sides.slice(0, 3)) { const [bx, bz, bW, bD] = treeOut(a, x - hw, z - hw, P.tw, P.tw, 0, 0.25, t16(r() * (P.tw - 0.25)), 0.25); treeBox(1, "bark2", bx, -0.25, bz, bW, 0.375 + Math.floor(r() * 2) * 0.125, bD, sh(C[0], 0.9), 55 & TREE_IN[a]); }
  if (!kind) for (const a of [sides[3], sides[Math.floor(r() * 3)]]) {
    const al = 0.375 + Math.floor(r() * 3) * 0.125, fy = th - 0.5 - Math.floor(r() * 3) * 0.25, cxu = x - hw + ux, czu = z - hw + uz, oo = t16(r() * (P.tw - 0.25));
    const A = treeOut(a, cxu, czu, P.tw, P.tw, 0, al, oo, 0.25), U = treeOut(a, cxu, czu, P.tw, P.tw, al - 0.25, al, oo, 0.25);
    treeBox(0, "bark2h", A[0], fy, A[1], A[2], 0.25, A[3], C[0], TREE_IN[a]); treeBox(0, "bark2", U[0], fy + 0.25, U[1], U[2], 0.5 + Math.floor(r() * 2) * 0.25, U[3], C[0], 55);
  }
  else for (let k = 0; k < 5; k++) { const a = Math.floor(r() * 4), [bx, bz, bW, bD] = treeOut(a, x - hw, z - hw, P.tw, P.tw, 0, 0.0625, t16(r() * (P.tw - 0.25)), 0.25); treeBox(1, null, bx, t8(0.4 + (k + r() * 0.7) * (cut - 0.6) / 5), bz, bW, 0.125, bD, "#33333b", TREE_IN[a]); }
  const cw = t4(P.cw * s), ch = t4(P.ch * s), core = [kx - cw / 2 + (Math.floor(r() * 3) - 1) * 0.125, yb + 0.25, kz - cw / 2 + (Math.floor(r() * 3) - 1) * 0.125, cw, ch, cw], all = [core], lobes = [];
  treeBox(0, "leaf3", ...core, C[1]); treeSolid(...core);
  for (let i = 0, a0 = r() * 6.2832; i < P.n; i++) {
    const a = a0 + i * 2.39996 + r() * 0.7, dist = (0.75 + r() * 0.65) * sk, lw = t4((1.5 + r() * 1.1) * sk), ld = t4((1.5 + r() * 1.1) * sk), lh = t4((0.9 + r() * 0.8) * sk), ly = t4(yb + r() * 1.5 * sk + (i === P.n - 1 ? 1.2 * sk : 0));
    const b = [kx + t4(Math.cos(a) * dist - lw / 2), ly, kz + t4(Math.sin(a) * dist - ld / 2), lw, lh, ld], c = C[ly > yb + 1.1 * sk ? (r() < 0.5 ? 2 : 4) : r() < 0.5 ? 1 : 3];
    // moved by a point at a time until none of its faces lies in a face of the core or of a lobe before it
    for (let t = 0, k; t < 12 && (k = all.reduce((m, o) => (m < 0 ? treeClash(b, o) : m), -1)) >= 0; t++) b[k] += 0.0625;
    all.push(b); lobes.push(b); const [lx, yy, lz] = b;
    treeBox(0, "leaf3", lx, yy, lz, lw, lh, ld, c); // (no collision box: a lobe reaches 2.7 m from the trunk where the old crown reached 1.9, and on a slope it stopped whoever walked up beside the tree)
    treeBox(1, null, lx + 0.125, yy - 0.125, lz + 0.125, lw - 0.25, 0.125, ld - 0.25, sh(C[3], 0.72), 59);
    treeBox(1, "leaf3", lx + (r() < 0.5 ? 0.125 : 0.375), yy + lh, lz + (r() < 0.5 ? 0.125 : 0.375), Math.max(0.25, lw - 0.625), 0.125, Math.max(0.25, ld - 0.625), C[4], 55);
    for (let t = 0; t < 3; t++) {
      const sz = r() < 0.5 ? 0.375 : 0.5, side = Math.floor(r() * 4), u = t8(r() * ((side < 2 ? ld : lw) - sz)), ty = t8(yy + r() * Math.max(0, lh - sz)), tc = r() < 0.5 ? c : sh(c, 1.08), [bx, bz, bW, bD] = treeOut(side, lx, lz, lw, ld, 0, 0.1875, u, sz);
      treeBox(1, "leaf3", bx, ty, bz, bW, sz, bD, tc, TREE_IN[side]);
    }
  }
  // apples: seven, each on a side of a lobe
  if (apple) for (let k = 0; k < 7; k++) { const [lx, ly, lz, lw, lh, ld] = lobes[k % lobes.length], side = Math.floor(r() * 4), [bx, bz, bW, bD] = treeOut(side, lx, lz, lw, ld, 0, 0.0625, t8(r() * ((side < 2 ? ld : lw) - 0.25)), 0.25); treeBox(1, null, bx, t8(ly + r() * (lh - 0.25)), bz, bW, 0.25, bD, "#b3202f", TREE_IN[side]); }
  treeClose();
}

/* --- a bush, in the same foliage: its two boxes as before (same place, same collision), then lobes on its sides, tufts, a lit top.
   (x, z): its corner, as bush() always took it --- */
export function treeBush(x0, z0, s, v, c0) {
  const x = t16(x0), z = t16(z0);
  const r = rng(treeSeed(x, z)), c = sh(c0, TREE_TONE[Math.floor(r() * 5)]), w = t8(1.4 * s), d = t8(1.4 * s * (0.85 + r() * 0.3)), h = t8(0.8 * s);
  treeOpen(x0, z0, v, 0, false, 1.4 * s, 1.4 * s, [[x0, 0, z0, 1.4 * s, 0.8 * s, 1.4 * s], [x0 + 0.25 * s, 0.8 * s, z0 + 0.2 * s, 0.9 * s, 0.4 * s, 0.9 * s]]); TREE_STAT.bush++;
  treeBox(0, "leaf3", x, -0.25, z, w, h + 0.25, d, c, 55); treeSolid(x, 0, z, w, h, d);
  const cw = t8(0.9 * s), cd = t8(0.9 * s * (0.8 + r() * 0.3)), chh = t8(0.4 * s), cx = x + 0.125 + t8(r() * (w - cw - 0.25)), cz = z + 0.125 + t8(r() * (d - cd - 0.25)), top = sh(c, 1.22);
  treeBox(0, "leaf3", cx, h, cz, cw, chh, cd, top, 55); treeSolid(cx, h, cz, cw, chh, cd);
  treeBox(1, "leaf3", cx + 0.125, h + chh, cz + 0.125, Math.max(0.125, cw - 0.375), 0.125, Math.max(0.125, cd - 0.375), sh(c, 1.36), 55);
  for (let i = 0, n = 3 + Math.floor(r() * 2); i < n; i++) { // lobes on the sides of the body
    const side = Math.floor(r() * 4), along = side < 2 ? d : w, lw = Math.min(along, 0.375 + Math.floor(r() * 3) * 0.125), lh = Math.min(h - 0.125, 0.375 + Math.floor(r() * 2) * 0.125); if (lh < 0.125) continue;
    const [bx, bz, bW, bD] = treeOut(side, x, z, w, d, 0, 0.125 + Math.floor(r() * 2) * 0.125, t8(r() * (along - lw)), lw);
    treeBox(1, "leaf3", bx, t8(0.125 + r() * (h - lh - 0.125)), bz, bW, lh, bD, r() < 0.5 ? c : sh(c, r() < 0.5 ? 0.93 : 1.08), TREE_IN[side]);
  }
  for (let i = 0; i < 2; i++) { const side = Math.floor(r() * 4), along = side < 2 ? cd : cw, [bx, bz, bW, bD] = treeOut(side, cx, cz, cw, cd, 0, 0.125, t8(r() * Math.max(0, along - 0.25)), Math.min(0.25, along)); treeBox(1, "leaf3", bx, h + t8(r() * Math.max(0, chh - 0.25)), bz, bW, Math.min(0.25, chh), bD, r() < 0.5 ? top : sh(top, 1.08), TREE_IN[side]); }
  treeClose();
}

/* --- the squares go up with the decor (the last big build: 47-chronicles-admin.js), then the small parts come and go with the distance --- */
export function* treesBuild() {
  if (TREE.built) return; TREE.built = true;
  // the boxes of the old trees leave, the real ones come (already lifted: RL.up = 0)
  { const gone = new Set(TREE.hold), keep = (a) => { let n = 0; for (const q of a) if (!gone.has(q)) a[n++] = q; a.length = n; }; keep(solids); for (const a of GRID.values()) keep(a); RL.busy++; RL.up = 0; try { for (const q of TREE.pend) solid(...q); } finally { RL.busy--; } TREE.hold.length = TREE.pend.length = 0; }
  for (const c of TREE.cells.values()) { add(c.main.build(c.shadow)); TREE_STAT.chunks++; yield; }
  // the smaller squares: their boxes are no one's business (never remembered), only where they are
  for (const e of TREE.subs.values()) {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const q of [...(e.det.bx ?? []), ...(e.mid?.bx ?? [])]) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k + 3]); }
    e.box = new T.Box3(new T.Vector3(b[0], b[1], b[2]), new T.Vector3(b[3], b[4], b[5]));
    e.det.bx = null; e.d = e.det.q.a ? add(e.det.build(false)) : null; if (e.mid) e.mid.bx = null; e.m = e.mid?.q.a ? add(e.mid.build(false)) : null; TREE_STAT.subs++; yield;
  }
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (rd, sc, camera, ...more) { before.call(this, rd, sc, camera, ...more); treesLod(camera); };
}
// the small parts of a square are drawn while a sprig of TREE_SPRIG metres is at least 1.5 pixels of the drawing (the criterion of the tiles'
// own fade, 11-tiles.js): under that they are a pixel now and then, and their mesh is not sent to the card
let TREE_V2;
function treesLod(camera) {
  if (!camera.isPerspectiveCamera) return;
  const px = (TREE_SPRIG * R.getSize(TREE_V2).y) / (2 * Math.tan((camera.fov * Math.PI) / 360)), f = TREE.force, lim = f === "det" ? 1e9 : f === "nodet" ? -1 : +f > 0 ? +f : px / TREE_PX[0], far = f === "det" ? 1e9 : f === "nodet" ? -1 : px / TREE_PX[1]; let n = 0;
  for (const c of TREE.subs.values()) { const d = c.box.distanceToPoint(camera.position); if (c.d) { c.d.visible = d < lim; if (d < lim) n++; } if (c.m) c.m.visible = d < far; }
  TREE_STAT.detShown = n; TREE_STAT.detAt = Math.round(lim); TREE_STAT.farAt = Math.round(far);
}

export function init() {
TREE_V2 = new T.Vector2();
 // the small parts go under 1.5 pixels; one whorl in two of the range's larches under 1 (a bough is as thick as a sprig, but 1 to 2 m long: a line as long as it is a pixel thick)
TREE = { cells: new Map(), subs: new Map(), built: false, c: null, force: hv("trees"), hold: [], pend: [] };
TREE_FAM = Object.fromEntries(["bark2", "leaf3", "needle3", "bark2h"].map((n) => [n, { def: NS_FAM[n] }])); // Vox's own rule (10-three.js)
// A tree is drawn on a grid, so two trees whose crowns meet would often have faces in one plane, and those flicker (98-coplanar.js). Its boxes are
// first only listed; treeClose() then moves the whole tree by sixteenths of a metre (up to 3 up, 7 along x and z, the nearest first) until none of its
// faces lies in a face of a tree already standing, and only then builds it
TREE_SHIFT = (() => { const a = []; for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) a.push([x, y, z]); return a.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]); })();

/* --- does a bough at (x, z), `alt` metres up, carry snow? THE ONE PLACE THAT DECIDES (the seasons to come change this function, nothing else:
   winter would lower the line, summer answer no). Today: only in altitude (Léo, 26/12), from the height where the land itself starts to carry
   snow. The land's own data: the pass lays snow on its ledges from 18 m up (45-zz-pass.js), the range's caps start at 46 m (25-land.js), and no
   larch grows over 26 m in the range or 30 m on the pass: with the caps' line no tree would ever carry any. So: the lower of the land's two lines.
   The dice are thrown before this is asked: a tree keeps every other bough, sprig and step where it was. #snow=all: everywhere, as before --- */
TREE_SNOW = { line: 18, all: hv("snow") === "all", asked: 0, kept: 0 };
NS_STAT.tree = TREE_STAT;
}
