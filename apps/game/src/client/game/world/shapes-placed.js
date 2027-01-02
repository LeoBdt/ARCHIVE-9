import { T, hash } from "../engine/boot.js";
import { onLawn } from "./court.js";
import { HIT, NONE, Vox, add, afterYou, nearSolids, onTop, scene, sh, vnoise } from "../engine/three-setup.js";
import { bloom, potFlower } from "./flowers.js";
import { fleurOk } from "./flower-ground.js";
import { g4In } from "../engine/grain-named.js";
import { SEATS } from "../actors/seats-list.js";
import { SURF, surfAs, surfGuess, surfMean } from "../engine/surfaces.js";
import { FM, FM_PN, fmBuild, fmCount, fmH, fmNat, fmQuietly, fmRaw, fq16 } from "./shapes.js";
import { MAIN_W, ROADS, ROAD_X, STREET_W, TRAIL_W, onStreet } from "./town.js";
import { RL, plainAt } from "./relief.js";
import { COBBLE, CX, CZ, EARTH, KEEP, MZ, TRAILS, biome, groundAt, inField, inMoat, inWater, onBrook, segDist } from "./land.js";
import { HB, HW, buildings, outdoor } from "./buildings.js";
import { LATER } from "./trails.js";
import { landSays } from "./more-hook.js";
import { surfaceAt } from "../actors/physics.js";
import { hides } from "../camera/camera.js";

/* ---------- the shapes of the chosen proposals, once the world stands (13-zz-formes.js says what and why) ---------- */
/* --- every box of the world, read once: a shape is laid only where nothing else stands --- */
export function fmIndex() {
  const G = 8, grid = new Map(), big = [], bb = new T.Box3();
  const put = (b) => { const i0 = Math.floor(b[0] / G), i1 = Math.floor(b[3] / G), j0 = Math.floor(b[2] / G), j1 = Math.floor(b[5] / G); if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return big.push(b); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 4096 + j, a = grid.get(k); if (a) a.push(b); else grid.set(k, [b]); } };
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const e = o.matrixWorld.elements;
    if (o.userData.bx) { if (Math.abs(e[0] - 1) + Math.abs(e[5] - 1) + Math.abs(e[10] - 1) + Math.abs(e[2]) + Math.abs(e[8]) > 1e-6) return; for (const q of o.userData.bx) put([q[0] + e[12], q[1] + e[13], q[2] + e[14], q[3] + e[12], q[4] + e[13], q[5] + e[14]]); }
    // what answers the mouse at a « poste », and the flat pictures hung on a wall (a chart, a notice)
    else if (o.isMesh && ((o.material === HIT && o.userData.hot?.item) || o.geometry?.type === "PlaneGeometry")) { bb.setFromObject(o); if (bb.max.x - bb.min.x < 30 && bb.max.z - bb.min.z < 30) put([bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z]); }
  });
  const hit = (b, q, e) => q[0] < b[3] - e && q[3] > b[0] + e && q[1] < b[4] - e && q[4] > b[1] + e && q[2] < b[5] - e && q[5] > b[2] + e;
  // is this volume [x0, y0, z0, x1, y1, z1] clear of everything (touching is clear)
  return (q, e = 0.004) => { for (let i = Math.floor(q[0] / G); i <= Math.floor(q[3] / G); i++) for (let j = Math.floor(q[2] / G); j <= Math.floor(q[5] / G); j++) for (const b of grid.get(i * 4096 + j) ?? NONE) if (hit(b, q, e)) return false; for (const b of big) if (hit(b, q, e)) return false; return true; };
}
// a face of a wall: it runs along x (ax 0) or along z (ax 2) from a0 to a1, in the plane p, and looks towards s (+1 or -1) on the other axis
export const fmFace = (ax, s, p, a0, a1) => ({ ax, s, p, a0, a1 });
export const fmVol = (F, a, b, y0, y1, o0, o1) => { const t0 = F.s > 0 ? F.p + o0 : F.p - o1, t1 = t0 + o1 - o0; return F.ax === 0 ? [a, y0, t0, b, y1, t1] : [t0, y0, a, t1, y1, b]; };
// a box on a face: a to b along it, y0 to y1, o0 to o1 out of its plane. The face against the wall is never drawn (drop: more faces left out)
export function fmOn(v, F, a, b, y0, y1, o0, o1, hex, drop = 0) {
  const [x0, , z0, x1, , z1] = fmVol(F, a, b, y0, y1, o0, o1), back = F.ax === 0 ? (F.s > 0 ? 32 : 16) : F.s > 0 ? 2 : 1;
  return v.box(x0, y0, z0, x1 - x0, y1 - y0, z1 - z0, hex, false, 63 & ~back & ~drop);
}
// the stretches of a face where a band (y0 to y1, o0 to o1 out) is free, tried `step` by `step`
export function fmRuns(free, F, a0, a1, y0, y1, o0, o1, step = 0.5, skip = null) {
  const out = []; let from = null;
  for (let a = a0; a < a1 - 1e-6; a += step) { const b = Math.min(a1, a + step), ok = free(fmVol(F, a, b, y0, y1, o0 + 0.01, o1)) && !(skip && skip(a, b)); if (ok && from === null) from = a; if (!ok && from !== null) { out.push([from, a]); from = null; } }
  if (from !== null) out.push([from, a1]); return out;
}
export const fmPlain = (v, fn) => g4In("corniches", (hex) => (surfGuess(hex) === "stone" ? "soft3" : null), () => surfAs(v, false, fn));

/* --- stone: a band, corbels, a battered foot, quoins --- */
// a string course: a lighter band of smooth stone proud of the face
function fmBand(v, free, F, a0, a1, y0, y1, o0, o1, hex, skip) { for (const [a, b] of fmRuns(free, F, a0, a1, y0, y1, o0, o1, 0.5, skip)) { fmPlain(v, () => fmOn(v, F, a, b, y0, y1, o0, o1, hex)); fmCount("bands"); } }
// corbels: a block 0.25 wide every 0.75 m (the choice page's own step), under whatever overhangs (its top is not drawn)
function fmCorbels(v, free, F, a0, a1, y0, y1, o1, hex) {
  for (let a = a0 + 0.25; a + 0.25 <= a1 - 0.25 + 1e-6; a += 0.75) if (free(fmVol(F, a, a + 0.25, y0, y1, 0.01, o1 + 0.15))) { fmPlain(v, () => fmOn(v, F, a, a + 0.25, y0, y1, 0, o1, hex, 4)); fmCount("corbels"); }
}
// a battered foot, where the wall stands in the moat: 0.25 m proud up to half a metre above the yard, 0.125 m up to a metre (the choice page's two steps)
function fmTalus(v, free, F, a0, a1, hex, ends) {
  const wet = (a, b) => { const m = (a + b) / 2, t = F.p + F.s * 0.6; return !(F.ax === 0 ? inMoat(m, t) : inMoat(t, m)); };
  surfAs(v, "stone", () => {
    for (const [a, b] of fmRuns(free, F, a0 - ends * 0.25, a1 + ends * 0.25, 0.05, 0.5, 0, 0.25, 0.5, wet)) { fmOn(v, F, a, b, -1.5, 0.5, 0, 0.25, sh(hex, 0.9), 8); fmCount("talus"); }
    for (const [a, b] of fmRuns(free, F, a0 - ends * 0.125, a1 + ends * 0.125, 0.5, 1, 0, 0.125, 0.5, wet)) fmOn(v, F, a, b, 0.5, 1, 0, 0.125, sh(hex, 0.95), 8);
  });
}
// quoins up a corner: long and short stones in turn, a texel proud of the two faces, smooth (the choice page's keep)
function fmQuoins(v, free, cx, cz, sx, sz, y0, y1, hex) {
  const e = 0.0625;
  fmPlain(v, () => { for (let y = y0, i = 0; y + 0.5 <= y1 + 1e-6; y += 0.5, i++) {
    const a = i % 2 ? 1 : 0.5, b = i % 2 ? 0.5 : 1, x = sx > 0 ? cx - e : cx - a + e, z = sz > 0 ? cz - e : cz - b + e;
    if (!free([sx > 0 ? cx - 0.2 : cx + 0.01, y, z, sx > 0 ? cx - 0.01 : cx + 0.2, y + 0.47, z + b]) || !free([x, y, sz > 0 ? cz - 0.2 : cz + 0.01, x + a, y + 0.47, sz > 0 ? cz - 0.01 : cz + 0.2])) continue;
    // (a quoin stands a texel proud of the corner: the camera that stops where the tower's own box lets it see you was a texel short, and you were
    // hidden with no silhouette, camtest « narrow towers » bare 6 -> 276. Its box is told to the camera, hides(): the silhouette, rule 8)
    v.box(x, y, z, a, 0.47, b, hex); hides([x, y, z, x + a, y + 0.47, z + b]); fmCount("quoins");
  } });
}
// a tower of wx × wz: o = { hex, slab: where its top slab starts, over: how far the slab overhangs, y0: where the quoins start, talus, bands: [y] }
export function fmTower(v, free, x, z, wx, wz, o) {
  const Fs = [fmFace(0, -1, z, x, x + wx), fmFace(0, 1, z + wz, x, x + wx), fmFace(2, -1, x, z, z + wz), fmFace(2, 1, x + wx, z, z + wz)], ov = o.over;
  for (const F of Fs) {
    const c = F.ax === 0 ? 1 : 0; // the two faces along x take the corners
    if (o.talus) fmTalus(v, free, F, F.a0, F.a1, o.hex, c);
    for (const y of o.bands ?? []) fmBand(v, free, F, F.a0 - c * 0.125, F.a1 + c * 0.125, y, y + 0.25, 0, 0.125, sh(o.hex, 1.12));
    fmCorbels(v, free, F, F.a0, F.a1, o.slab - 0.25, o.slab, ov - 0.0625, sh(o.hex, 0.74));
    // the cordon runs round the slab, under its top: the choice page's one lay in the plane of the walk and flickered
    fmBand(v, free, F, F.a0 - ov - c * 0.125, F.a1 + ov + c * 0.125, o.slab + 0.25, o.slab + 0.4375, ov, ov + 0.125, sh(o.hex, 1.08));
  }
  for (const [cx, cz, sx, sz] of [[x, z, 1, 1], [x + wx, z, -1, 1], [x, z + wz, 1, -1], [x + wx, z + wz, -1, -1]]) fmQuoins(v, free, cx, cz, sx, sz, o.y0, o.slab - 0.25, sh(o.hex, 1.1));
}
// a stretch of rampart (40-castle.js: 2 m thick, merlons on its outer edge): the foot in the moat, a cordon on its corbels under the merlons
export function fmWall(v, free, x, z, w, d, h, hex) {
  const X = w > d, lo = X ? Math.max(x, -(CX - 4)) : Math.max(z, -(CZ - 4)), hi = X ? Math.min(x + w, CX - 4) : Math.min(z + d, CZ - 4), neg = X ? z < 0 : x < 0;
  const faces = X ? [fmFace(0, -1, z, lo, hi), fmFace(0, 1, z + d, lo, hi)] : [fmFace(2, -1, x, lo, hi), fmFace(2, 1, x + w, lo, hi)];
  for (const F of faces) {
    if ((F.s < 0) === neg) fmTalus(v, free, F, lo + 0.25, hi - 0.25, hex, 0); // (the corner is the tower's own foot)
    for (const [a, b] of fmRuns(free, F, lo, hi, h - 0.5625, h - 0.125, 0, 0.3, 0.75)) { fmPlain(v, () => fmOn(v, F, a, b, h - 0.3125, h - 0.125, 0, 0.125, sh(hex, 1.08))); fmCount("bands"); fmCorbels(v, free, F, a - 0.125, b + 0.125, h - 0.5625, h - 0.3125, 0.125, sh(hex, 0.74)); }
  }
}
// the keep (40-castle.js): its four walls between the corner towers, then the towers
export function fmKeep(v, free, b) {
  const K = "#6b6b75", { x0, z0, w, d, h } = b, zf = z0 + d, holes = (s) => b.wins.filter((q) => q.s === s).map((q) => [q.a - 0.45, q.a + q.ww + 0.45, q.y - 0.3, q.y + q.hh + 0.35]), wins = b.wins.filter((q) => q.s === "s").map((q) => ["s", q.a, q.y, q.ww, q.hh]);
  const Fs = [fmFace(0, 1, zf, x0 + 1, x0 + w - 1), fmFace(0, -1, z0, x0 + 1, x0 + w - 1), fmFace(2, -1, x0, z0 + 1, zf - 1), fmFace(2, 1, x0 + w, z0 + 1, zf - 1)];
  Fs.forEach((F, i) => {
    const H = holes("snwe"[i]), cut = (y0, y1) => (a, e) => H.some((q) => a < q[1] && e > q[0] && y0 < q[3] && y1 > q[2]);
    surfAs(v, "keep", () => { for (const [a, b] of fmRuns(free, F, F.a0, F.a1, 0.05, 0.75, 0, 0.125)) { fmOn(v, F, a, b, 0, 0.75, 0, 0.125, sh(K, 0.86), 8); fmCount("plinth"); } });
    for (let y = 4; y < h - 1; y += 4) fmBand(v, free, F, F.a0, F.a1, y, y + 0.25, 0, 0.125, sh(K, 1.12), cut(y, y + 0.25));
    fmCorbels(v, free, F, F.a0, F.a1, h - 0.375, h, 0.375, sh(K, 0.74));
    fmBand(v, free, F, F.a0, F.a1, h + 0.1875, h + 0.375, 0.5, 0.625, sh(K, 1.08));
  });
  // the windows of the front: jambs and a hood (hall() gave them a sill)
  { const F = Fs[0], qc = sh(K, 1.1); fmPlain(v, () => { for (const [, a, y, ww, hh] of wins) {
    for (const [p, q, ya, yb, o] of [[a - 0.25, a, y, y + hh, 0.09], [a + ww, a + ww + 0.25, y, y + hh, 0.09], [a - 0.375, a + ww + 0.375, y + hh, y + hh + 0.25, 0.1875]]) if (free(fmVol(F, p, q, ya, yb, 0.01, o))) { fmOn(v, F, p, q, ya, yb, 0, o, qc); fmCount("surrounds"); }
  } }); }
  const bands = []; for (let y = 4; y < h + 1; y += 4) bands.push(y);
  for (const [x, z] of [[x0 - 3, z0 - 3], [x0 + w - 1, z0 - 3], [x0 - 3, zf - 1], [x0 + w - 1, zf - 1]]) {
    fmTower(v, free, x, z, 4, 4, { hex: "#5d5d68", slab: h + 2.4, over: 0.3, y0: 0.75, bands });
    surfAs(v, "keep", () => { for (const F of [fmFace(0, -1, z, x, x + 4), fmFace(0, 1, z + 4, x, x + 4), fmFace(2, -1, x, z, z + 4), fmFace(2, 1, x + 4, z, z + 4)]) { const c = F.ax === 0 ? 0.125 : 0; for (const [a, b] of fmRuns(free, F, F.a0 - c, F.a1 + c, 0.05, 0.75, 0, 0.125)) fmOn(v, F, a, b, 0, 0.75, 0, 0.125, sh("#5d5d68", 0.86), 8); } });
  }
}

/* --- a house (35-buildings.js: plaster and beams): the storey leans out, joist ends, shutters, window boxes --- */
const FM_JET = 0.1875; // three texels, as on the choice page
function fmHouse(b, free) {
  const c = b.c; if (b.kind !== "salon" || !c.cat || c.cat === "AGENTS" || b.airy) return;
  const hs = hash(c.id), wall = HW[hs % HW.length], beam = HB[(hs >>> 6) % HB.length], { x0, z0, w, d, h } = b, low = b.low ?? 3, J = FM_JET, v = new Vox(), sv = new Vox(), yb = low + 0.3125, mid = b.mid.x;
  const Fs = { n: fmFace(0, -1, z0, x0, x0 + w), s: fmFace(0, 1, z0 + d, x0, x0 + w), w: fmFace(2, -1, x0, z0, z0 + d), e: fmFace(2, 1, x0 + w, z0, z0 + d) };
  const shut = sh(b.roofC, 0.8), shut2 = sh(b.roofC, 0.6), FLW = ["red", "gold", "white", "violet", "pink"];
  fmRaw(() => { for (const s of ["n", "s", "w", "e"]) {
    const F = Fs[s], c2 = F.ax === 0 ? 1 : 0, front = s === b.side, wins = b.wins.filter((q) => q.s === s && q.y >= yb);
    // the board over the door keeps its wall: the skin stops either side of it (40-castle.js: 2.6 m wide with its frame, up to 6 m)
    // (a window's hole starts under hall()'s sill, which shows in it; the bay runs from the face of one of hall()'s studs to past the other: both stand in it)
    const holes = wins.map((q) => [q.a, q.y - 0.15, q.ww, q.hh + 0.15]); if (front) holes.push([mid - 1.6, yb, 3.55, Math.min(h, 6.1) - yb]);
    // the skin of plaster: one band between two edges of holes, one piece between two holes (as hall() cuts its upper walls)
    const ys = [...new Set([yb, h, ...holes.flatMap((o) => [o[1], Math.min(h, o[1] + o[3])])])].sort((p, q) => p - q), A0 = F.a0 - c2 * J, A1 = F.a1 + c2 * J;
    surfAs(v, "plaster", () => { for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yc = ys[i + 1]; let a = A0;
      for (const o of [...holes.filter((o) => o[1] <= ya + 1e-6 && o[1] + o[3] >= yc - 1e-6).sort((p, q) => p[0] - q[0]), [A1, 0, 0]]) { if (o[0] - a > 0.01) { fmOn(v, F, a, o[0], ya, yc, 0, J, wall); fmCount("jetty pieces"); } a = Math.max(a, o[0] + o[2]); }
    } });
    const bay = (a, e) => front && a < mid + 1.94 && e > mid - 1.59;
    surfAs(v, "timber", () => {
      // the bressummer the storey sits on, and the band under the roof
      for (const [a, e] of fmRuns(free, F, F.a0 - c2 * 0.25, F.a1 + c2 * 0.25, low + 0.02, yb, 0.15, 0.25)) fmOn(v, F, a, e, low, yb, 0, 0.25, sh(beam, 1.1)); // (tried beyond hall()'s own band and corner posts, 0.15 m proud: they end up inside it)
      for (const [a, e] of fmRuns(free, F, A0 - c2 * 0.0625, A1 + c2 * 0.0625, h - 0.4, h - 0.1, J, J + 0.0625, 0.5, bay)) fmOn(v, F, a, e, h - 0.4, h - 0.1, J, J + 0.0625, beam);
      // the studs, where hall() had them (they are under the skin now)
      for (let a = F.a0 + 2.2; a < F.a1 - 1.5; a += 3.2) if (!bay(a, a + 0.3) && h - 0.4 - yb > 0.3) fmOn(v, F, a, a + 0.3, yb, h - 0.4, J, J + 0.0625, beam, 12);
    });
    // the ends of the joists under the overhang, on the street's side
    if (front) fmPlain(v, () => { for (let a = F.a0 + 0.25; a + 0.1875 < F.a1; a += 0.75) if (free(fmVol(F, a, a + 0.1875, low - 0.1875, low, 0.16, 0.4))) { fmOn(v, F, a, a + 0.1875, low - 0.1875, low, 0, 0.25, sh(beam, 0.85), 4); fmCount("joist ends"); } });
    for (const q of wins) {
      if (bay(q.a - 0.6, q.a + q.ww + 0.6)) continue;
      // two leaves, each half the window (closed, they meet: 89-town-life.js), two ledges across each
      surfAs(sv, "wood", () => { for (const a of [q.a - q.ww / 2, q.a + q.ww]) { fmOn(sv, F, a, a + q.ww / 2, q.y, q.y + q.hh, J, J + 0.0625, shut); fmCount("shutters"); } });
      fmPlain(sv, () => { for (const a of [q.a - q.ww / 2, q.a + q.ww]) for (const y of [q.y + 0.25, q.y + q.hh - 0.375]) fmOn(sv, F, a + 0.0625, a + q.ww / 2 - 0.0625, y, y + 0.125, J + 0.0625, J + 0.09375, shut2); });
      // a box of flowers under the windows of the street
      if (front) { surfAs(v, "wood", () => fmOn(v, F, q.a - 0.0625, q.a + q.ww + 0.0625, q.y - 0.3125, q.y - 0.0625, J, J + 0.25, "#6b4527"));
        fmPlain(v, () => { for (let i = 0; i < 5; i++) { const a = q.a + 0.04 + (i * (q.ww - 0.2)) / 4, k = Math.floor(fmH(hs % 977, q.a, i) * 3); potFlower((da, y, dO, w, h, d, c) => fmOn(v, F, a + 0.0625 + da - w / 2, a + 0.0625 + da + w / 2, q.y - 0.0625 + y, q.y - 0.0625 + y + h, J + 0.125 + dO - d / 2, J + 0.125 + dO + d / 2, c, 8), FLW[(hs + (i % 2) * (1 + (hs >>> 5) % 3) + (k === 2 ? 2 : 0)) % 5], 0.05 + (i % 2) * 0.05 + (k === 1 ? 0.05 : 0), fmH(q.a, hs % 977, i), 0.55, false); }
          fmOn(v, F, q.a, q.a + q.ww, q.y - 0.0625, q.y, J + 0.03, J + 0.23, "#35703a", 8); }); fmCount("window boxes"); }
      q.o += F.s * J; // closed shutters are hung on the skin too
    }
  } });
  // posts up the corners of the storey (hall()'s are under the skin)
  surfAs(v, "timber", () => fmRaw(() => { for (const [cx, cz] of [[x0 - J - 0.0625, z0 - J - 0.0625], [x0 + w + J + 0.0625 - 0.375, z0 - J - 0.0625], [x0 - J - 0.0625, z0 + d + J + 0.0625 - 0.375], [x0 + w + J + 0.0625 - 0.375, z0 + d + J + 0.0625 - 0.375]]) v.box(cx, yb, cz, 0.375, h - 0.4 - yb, 0.375, sh(beam, 0.78), false, 51); }));
  // a flue on the chimney (35-buildings.js): its cap is at h + roofH + 1.2
  fmPlain(v, () => fmRaw(() => v.box(x0 + w - 2.6 + 0.3, h + b.roofH + 1.45, z0 + 1.4 + 0.3, 0.6, 0.03, 0.6, "#16161c", false, 4)));
  v.bx = null; onTop(b, v).children.at(-1).userData.fm = true;
  const g = fmBuild(sv); g.traverse((m) => (m.userData.b = b)); b.top.add(g); b.fShut = g; g.visible = !c.shut;
  fmCount("houses");
}

/* --- the streets: a gutter of darker setts down the middle (the choice page: 0.375 m wide, 16 % darker) --- */
function fmGutters(v) {
  const clear = (x, z) => !nearSolids(x, z).some((q) => q[1] < 0.3 && q[4] > 0.1 && x > q[0] - 0.3 && x < q[3] + 0.3 && z > q[2] - 0.3 && z < q[5] + 0.3);
  const lay = (X, a0, a1, mid, hex) => { let from = null; for (let a = a0; a <= a1; a++) { const ok = a < a1 && (X ? clear(a + 0.5, mid) : clear(mid, a + 0.5)); if (ok && from === null) from = a; if (!ok && from !== null) { if (X) v.top(from, 0.09, mid - 0.1875, a - from, 0.375, hex); else v.top(mid - 0.1875, 0.09, from, 0.375, a - from, hex); fmCount("gutter m", a - from); from = null; } } };
  fmRaw(() => surfAs(v, "cobble", () => {
    SURF.run = 0; for (const rz of ROADS) { const c = sh(surfMean(COBBLE.street), 0.68); lay(true, Math.floor(ROAD_X[rz][0]), -MAIN_W, rz, c); lay(true, MAIN_W, Math.floor(ROAD_X[rz][1]), rz, c); }
    // the main road, from the moat to the pass, but for the crossings (framed in dark stone, 25-land.js)
    SURF.run = 2; { const c = sh(surfMean(COBBLE.main), 0.68); let a = MZ; for (const rz of [...ROADS].sort((p, q) => p - q)) { lay(false, a, rz - STREET_W, 0, c); a = rz + STREET_W; } lay(false, a, 203, 0, c); }
    SURF.run = null;
  }));
}

/* --- the land: the edge of the trails, then what grows --- */
function* fmLand(free) {
  const pv = new Vox(), key = (x, z) => (x + 512) * 1024 + z + 512, path = new Set(), N = FM_PN, O = -N / 2;
  for (const L of TRAILS) for (let i = 0; i < L.length - 1; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1]; for (let x = Math.floor(Math.min(ax, bx)) - 3; x <= Math.max(ax, bx) + 3; x++) for (let z = Math.floor(Math.min(az, bz)) - 3; z <= Math.max(az, bz) + 3; z++) {
    if (path.has(key(x, z)) || segDist(x + 0.5, z + 0.5, L[i], L[i + 1]) >= TRAIL_W || !plainAt(x + 0.5, z + 0.5) || onStreet(x + 0.5, z + 0.5)) continue; path.add(key(x, z));
  } }
  // what may grow at (x, z), m from anything: open grass, no building, no way, no water, no field, no seat, no « poste », nothing solid
  const stRects = outdoor.flatMap((st) => st.hots.map((m) => [m.position.x - m.scale.x / 2 - 0.6, m.position.z - m.scale.z / 2 - 0.6, m.position.x + m.scale.x / 2 + 0.6, m.position.z + m.scale.z / 2 + 0.6]));
  const inR = (L, x, z, m) => L.some(([a, b, c, d]) => x > a - m && x < c + m && z > b - m && z < d + m);
  const clearOf = (x, z, m) => { const g = groundAt(x, z); for (const [dx, dz] of [[0, 0], [-m, -m], [m, -m], [-m, m], [m, m]]) for (const q of nearSolids(x + dx, z + dz)) if (q[1] < g + 2 && q[4] > g - 0.2 && x + m > q[0] && x - m < q[3] && z + m > q[2] && z - m < q[5]) return false; return true; };
  const wild = (x, z, m) => !landSays("felled", x, z) && plainAt(x, z) && !onLawn(x, z) && surfaceAt({ x, y: groundAt(x, z), z }) === "grass" && !path.has(key(Math.floor(x), Math.floor(z))) && inField(x, z) < 0 && !buildings.some((b) => x > b.x0 - m - 0.5 && x < b.x0 + b.w + m + 0.5 && z > b.z0 - m - 0.5 && z < b.z0 + b.d + m + 0.5)
    && !inR(KEEP, x, z, m) && !inR(RL.manual, x, z, m) && !inR(stRects, x, z, 0) && !inR(LATER, x, z, m) && !onBrook(x, z, m) && !onStreet(x, z, 0.45) && !(Math.abs(x) < MAIN_W + 0.45 && z >= MZ && z < 208) && !SEATS.some((s) => Math.hypot(s.x - x, s.z - z) < 1.2) && clearOf(x, z, Math.max(m, 0.15));
  // how far every metre is from a way or from water (cells, two sweeps): what grows is denser there
  const near = new Uint8Array(N * N).fill(200), wet = new Uint8Array(N * N);
  for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) { const x = i + O, z = j + O; if (inWater(x + 0.5, z + 0.5)) { near[i + j * N] = 0; wet[i + j * N] = 1; } else if (path.has(key(x, z)) || onStreet(x + 0.5, z + 0.5) || (Math.abs(x + 0.5) < MAIN_W && z >= MZ && z < 208)) near[i + j * N] = 0; }
  const sweep = (A) => { for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = i + j * N; A[k] = Math.min(A[k], A[k - 1] + 1, A[k - N] + 1, A[k - N - 1] + 1.4, A[k - N + 1] + 1.4); } for (let j = N - 2; j > 0; j--) for (let i = N - 2; i > 0; i--) { const k = i + j * N; A[k] = Math.min(A[k], A[k + 1] + 1, A[k + N] + 1, A[k + N + 1] + 1.4, A[k + N - 1] + 1.4); } };
  { yield; const A = Float32Array.from(near), W = Float32Array.from(wet, (q) => (q ? 0 : 200)); sweep(A); yield; sweep(W); yield; for (let k = 0; k < N * N; k++) { near[k] = Math.min(200, A[k]); wet[k] = Math.min(200, W[k]); } }

  yield;
  // 1. the trails' edge: it moves by a quarter of a metre from one metre to the next, a worn strip of darker grass along it, tufts
  const chunks = new Map(), CH_ = 48, chunk = (x, z) => { const k = key(Math.floor(x / CH_), Math.floor(z / CH_)); let c = chunks.get(k); if (!c) { chunks.set(k, (c = new Vox())); c.soft = true; } return c; };
  const TUFT = [["#4a8a3a", "#5f9a48", "#3f7a36"], ["#8f8436", "#a89a3c", "#7a7230"], ["#33663a", "#3d7440", "#2b5632"], ["#58a04c", "#6fb35a", "#468a40"], ["#5f9438", "#74a349", "#4f7f30"]];
  // a tuft: two or three blades a texel wide, never the same twice (heights, the side the short blade stands on)
  const taken = new Set(), room = (x, z, r = 0.2) => { const L = []; for (let i = Math.floor((x - r) * 4); i <= Math.floor((x + r) * 4); i++) for (let j = Math.floor((z - r) * 4); j <= Math.floor((z + r) * 4); j++) { const k = i * 8192 + j; if (taken.has(k)) return false; L.push(k); } if (!free([x - 0.15, groundAt(x, z) + 0.02, z - 0.15, x + 0.15, groundAt(x, z) + 0.3, z + 0.15])) return false; for (const k of L) taken.add(k); return true; };
  const tuft = (x, z, salt) => {
    if (!room(x + 0.03, z + 0.03)) return;
    const v = chunk(x, z), C = TUFT[biome(x, z)], hh = fq16(0.125 + fmH(x, z, salt) * 0.25), k = Math.floor(fmH(z, x, salt + 1) * 4), dx = k & 1 ? 0.0625 : -0.0625, dz = k & 2 ? 0.0625 : -0.0625;
    x = fq16(x); z = fq16(z);
    v.box(x, 0, z, 0.0625, hh, 0.0625, C[fmH(x, z, salt + 2) < 0.5 ? 0 : 1], false, 55).box(x + dx, 0, z + dz, 0.0625, Math.max(0.0625, hh - 0.0625), 0.0625, C[2], false, 55);
    if (fmH(x, z, salt + 3) < 0.35) v.box(x - dx, 0, z + (k & 1 ? dz : 0), 0.0625, Math.max(0.0625, hh - 0.125), 0.0625, C[1], false, 55);
    fmCount("tufts");
  };
  const edgeOk = (x, z) => plainAt(x + 0.5, z + 0.5) && !onStreet(x + 0.5, z + 0.5) && !(Math.abs(x + 0.5) < MAIN_W + 0.5 && z >= MZ) && !inWater(x + 0.5, z + 0.5) && !buildings.some((b) => x + 1 > b.x0 - 0.5 && x < b.x0 + b.w + 0.5 && z + 1 > b.z0 - 0.5 && z < b.z0 + b.d + 0.5) && clearOf(x + 0.5, z + 0.5, 0.5);
  let n = 0; for (const k of path) {
    if (!(++n & 31)) yield;
    const x = Math.floor(k / 1024) - 512, z = (k % 1024) - 512;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz; if (path.has(key(nx, nz)) || !edgeOk(nx, nz)) continue;
      const j = Math.floor(fmH(x * 2 + dx, z * 2 + dz, 3) * 3) * 0.25, W = 0.375;
      // a tile of the neighbour's metre: from `a` to `b` away from the path's edge
      const lay = (a, b, y, hex) => (dx > 0 ? pv.top(nx + a, y, nz, b - a, 1, hex) : dx < 0 ? pv.top(nx + 1 - b, y, nz, b - a, 1, hex) : dz > 0 ? pv.top(nx, y, nz + a, 1, b - a, hex) : pv.top(nx, y, nz + 1 - b, 1, b - a, hex));
      if (j) fmNat("earth", () => lay(-0.0625, j, 0.04, EARTH.path[0])); // (a centimetre over the path's own tiles: the fallen leaves of the east lie at theirs; a texel over them, or the grass shows through the slit as a green line)
      fmNat("grass", () => lay(j, j + W, 0.015, "#3a5a2c")); fmCount("edge m");
      for (let t = 0; t < 2; t++) if (fmH(x + dx * 0.37, z + dz * 0.37, t + 4) < 0.6) {
        const al = fmH(x - dz, z + dx, t + 11) * 0.875, off = j + 0.03 + fmH(z + dz, x - dx, t + 17) * 0.3;
        const tx = dx > 0 ? nx + off : dx < 0 ? nx + 1 - off : nx + al, tz = dz > 0 ? nz + off : dz < 0 ? nz + 1 - off : nz + al;
        if (clearOf(tx, tz, 0.15)) tuft(tx, tz, 30 + t);
      }
    }
  }
  // 2. (no cart ruts: long dark lines over the tiles, refused by Léo, 27/12)
  add(afterYou(fmBuild(pv)));

  // 3. what grows: flowers (0.05 a square metre near a way or water, as on the choice page; by clumps in the open), tufts on the banks and along
  // the kerbs, stones by the water and here and there
  const FLOWER = ["gold", "white", "violet", "pink"], STONE = ["#8d8d98", "#7d7d8c", "#9a958c"];
  for (let j = 2; j < N - 2; j++, yield) for (let i = 2; i < N - 2; i++) {
    const x0 = i + O, z0 = j + O, k = i + j * N, dn = near[k], dw = wet[k];
    if (dn === 0) continue;
    const clump = vnoise(x0 / 11 + 3, z0 / 11 + 9), pf = dn <= 8 ? 0.05 : Math.max(clump > 0.52 ? 0.028 : 0.004, 0.05 * (1 - (dn - 8) / 6));
    const pt = dw <= 2 ? 0.45 : dn <= 1.5 && !path.has(key(x0 - 1, z0)) && !path.has(key(x0 + 1, z0)) && !path.has(key(x0, z0 - 1)) && !path.has(key(x0, z0 + 1)) ? 0.22 : 0, ps = dw <= 2 ? 0.07 : 0.0015;
    const h1 = fmH(x0, z0, 61), h2_ = fmH(x0, z0, 62), h3 = fmH(x0, z0, 63);
    if (h1 >= pf && h2_ >= pt && h3 >= ps) continue;
    if (biome(x0, z0) === 2 && fmH(x0, z0, 64) < 0.5) continue; // under the dark pines half as much grows
    if (h1 < pf) {
      const x = fq16(x0 + 0.0625 + fmH(x0, z0, 65) * 0.8125), z = fq16(z0 + 0.0625 + fmH(x0, z0, 66) * 0.8125);
      if (wild(x, z, 0.2) && room(x + 0.03, z + 0.03) && fleurOk(x + 0.03, z + 0.03)) {
        // a colour by drifts of 6 m, one flower in four of another; a little lower than those of a bed
        const ci = fmH(x0, z0, 67) < 0.25 ? Math.floor(fmH(x0, z0, 68) * 4) : Math.floor(vnoise(x0 / 6 + 1, z0 / 6 + 5) * 3.99), v = chunk(x, z);
        bloom(v, x + 0.03, z + 0.03, FLOWER[ci], 0, fmH(x0, z0, 69) < 0.4 ? 0.7 : 0.85);
        fmCount("flowers");
      }
    }
    if (h2_ < pt) { const x = x0 + 0.1 + fmH(x0, z0, 71) * 0.8, z = z0 + 0.1 + fmH(x0, z0, 72) * 0.8; if (wild(x, z, 0.15)) tuft(x, z, 73); }
    if (h3 < ps) {
      const ss = fq16(0.1875 + fmH(x0, z0, 81) * 0.25), x = fq16(x0 + fmH(x0, z0, 82) * 0.5), z = fq16(z0 + fmH(x0, z0, 83) * 0.5);
      if (wild(x + ss / 2, z + ss / 2, 0.3) && room(x + ss / 2, z + ss / 2, ss / 2 + 0.1)) { chunk(x, z).box(x, 0, z, ss, fq16(ss * 0.5), Math.max(0.125, fq16(ss * 0.8)), STONE[Math.floor(fmH(x0, z0, 84) * 3)], false, 55); fmCount("stones"); }
    }
  }
  // one mesh per 48 m of land, shown within FM_SEE of the camera: beyond, a flower's head (0.25 m) is about two pixels of a 1200 px window
  for (const [k, v] of chunks) {
    if (!v.q.a) continue;
    const cx = (Math.floor(k / 1024) - 512 + 0.5) * CH_, cz = ((k % 1024) - 512 + 0.5) * CH_, g = fmBuild(v), lod = new T.LOD();
    g.position.set(-cx, 0, -cz); lod.position.set(cx, 0, cz); lod.addLevel(g, 0); lod.addLevel(new T.Object3D(), FM_SEE); FM.lods.push(lod); add(afterYou(lod)); fmCount("chunks");
  }
}
const FM_SEE = 120;

function* placed() {
  const free = fmIndex(); yield;
  { const v = new Vox(); for (const fn of FM.later) { fmRaw(() => fn(v, free)); yield; } fmGutters(v); yield; add(fmBuild(v)); } yield;
  for (const b of buildings) { fmHouse(b, free); yield; }
  yield* fmLand(free);
}
export function* init() { yield* fmQuietly(placed()); }
