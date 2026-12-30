import { T, V, fr, hash, rng, short } from "../engine/boot.js";
import { CH, PRIVATE } from "../data/server-data.js";
import { HIT, S, SPILLS, UNIT, Vox, add, dyn, mesh, sh, solid, stone } from "../engine/three-setup.js";
import { g4In } from "../engine/grain-named.js";
import { SURF, SURF_ROOM, surfAs, surfGuess, surfRoof } from "../engine/surfaces.js";
import { g4Slate } from "../engine/grain-named-rules.js";
import { g4Window } from "./built-details.js";
import { label } from "../engine/labels.js";
import { ROADS, SETBACK, SLOTS } from "./town.js";
import { EARTH, KEEP, cobble, deco, lantern } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { posteBookcase, posteCandle, posteChest } from "./stations.js";
import { layPlaza } from "./square-paving.js";
import { FM, fmRoof } from "./shapes.js";
import { html } from "../../ui/html.ts";

/* ---------- buildings ---------- */
// Each building: base (floor, low walls, door) and top (upper walls, ceiling, roof). Nothing is ever hidden: inside, the camera is inside (86-camera.js).
export const buildings = [], stations = [], outdoor = []; // from here on everything is built: a box's colour says its surface (12-surfaces.js)
export const F = 0.04; // floor level inside: rugs and furniture start here, nothing shares a face with the ground
const DIRS = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] };
export function hall(o) {
  FM.hall = { x0: o.x0, z0: o.z0, w: o.w, wall: o.wall, door: o.door === undefined ? "s" : o.door, DW: o.DW ?? 3, DH: o.DH ?? 2.6 }; // kept on the building by finish()
  // its walls are a room inside (not a shed's planks), its floor boards, or flagstones where it was bare stone
  const g = surfGuess(o.wall);
  SURF.hall = { x0: o.x0, z0: o.z0, x1: o.x0 + o.w, z1: o.z0 + o.d, wall: o.wall, floor: o.floor === "stone" ? "flag" : "wood", room: g === "wood" || o.door === null ? 0 : g === "plaster" ? SURF_ROOM + 1 : SURF_ROOM };
  // (a tiled floor is boards now: it sounds like boards under the feet, b.floorKind)
  try { const r = hallBuild(o); if (o.floor === "tiles") hall.floor = "wood"; return r; } finally { SURF.hall = null; }
}
function hallBuild({ x0, z0, w, d, h, wall, roof, door = "s", low = 3, roofKind = "gable", floor = "planks", tex = "stone", beams = null, lit = 99, DH = 2.6, DW = 3, wins = [], roofFlat = 0.3 }) {
  const base = new Vox(true), top = new Vox(), dark = sh(wall, 0.78); hall.dr = null; hall.floor = floor === "planks" ? "wood" : "stone";
  const put = (v, x, y, z, ww, hh, dd, s) => (tex === "stone" ? stone(v, x, y, z, ww, hh, dd, wall, s) : v.box(x, y, z, ww, hh, dd, wall));
  const fx = x0 + 1, fz = z0 + 1, fw = w - 2, fd = d - 2;
  if (floor === "planks") for (let x = 0; x < fw; x++) base.top(fx + x, F, fz, Math.min(1, fw - x), fd, ["#7a5a3a", "#6b4f32", "#74552f"][x % 3]);
  else for (let x = 0; x < fw; x += 2) for (let z = 0; z < fd; z += 2) base.top(fx + x, F, fz + z, Math.min(2, fw - x), Math.min(2, fd - z), floor === "tiles" ? (((x + z) / 2) % 2 ? "#d2c9b2" : "#8f8672") : ((x + z) / 2) % 2 ? "#8d8d98" : "#7d7d8c");
  // windows: holes in the upper walls, between the beams, never above the door. [where it starts along the wall, y, width, height]
  const holes = { n: [], s: [], w: [], e: [] };
  if (h - low >= 3) {
    for (let x = x0 + 3.6; x <= x0 + w - 4.4; x += 3.2) for (const s of ["n", "s"]) if (!(s === door && Math.abs(x + 0.6 - (x0 + w / 2)) < DW / 2 + 1)) holes[s].push([x, low + 1, 1.2, 1.6]);
    for (let z = z0 + 3.6; z <= z0 + d - 4.4; z += 3.2) for (const s of ["w", "e"]) if (!(s === door && Math.abs(z + 0.6 - (z0 + d / 2)) < DW / 2 + 1)) holes[s].push([z, low + 1, 1.2, 1.6]);
  }
  for (const [s, ...o] of wins) holes[s].push(o);
  // an upper wall with its holes cut out: one band between two edges of holes, one piece between two holes
  const upper = (s, x, z, ww, dd, seed) => {
    const X = ww > dd, hs = holes[s], ys = [...new Set([low, h, ...hs.flatMap((o) => [o[1], o[1] + o[3]])])].sort((p, q) => p - q), end = X ? x + ww : z + dd;
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1]; let a = X ? x : z;
      for (const o of [...hs.filter((o) => o[1] <= ya && o[1] + o[3] >= yb).sort((p, q) => p[0] - q[0]), [end, 0, 0]]) { if (o[0] - a > 0.01) { if (X) put(top, a, ya, z, o[0] - a, yb - ya, dd, seed + i); else put(top, x, ya, a, ww, yb - ya, o[0] - a, seed + i); } a = Math.max(a, o[0] + o[2]); }
    }
  };
  const seg = (x, z, ww, dd, s, sd) => { put(base, x, 0, z, ww, low, dd, s); upper(sd, x, z, ww, dd, s + 9); solid(x, 0, z, ww, h, dd); };
  const side = (s, x, z, ww, dd) => {
    if (s !== door) return seg(x, z, ww, dd, s.charCodeAt(0), s);
    upper(s, x, z, ww, dd, 5);
    const wood = "#4a2f18";
    if (ww > dd) {
      const a = x + ww / 2 - DW / 2, b = a + DW;
      put(base, x, 0, z, a - x, low, dd, 6); put(base, b, 0, z, x + ww - b, low, dd, 7); base.box(a, DH, z, DW, low - DH, dd, wall);
      solid(x, 0, z, a - x, h, dd); solid(b, 0, z, x + ww - b, h, dd); solid(a, DH, z, DW, h - DH, dd);
      base.box(a - 0.3, 0, z - 0.1, 0.36, DH + 0.3, dd + 0.2, wood).box(b - 0.06, 0, z - 0.1, 0.36, DH + 0.3, dd + 0.2, wood).box(a + 0.06, DH - 0.06, z - 0.1, DW - 0.12, 0.36, dd + 0.2, wood); // (the lintel between the jambs, not 6 cm into each: its two faces lay in theirs)
      base.top(a, F, z, DW, dd, "#6b6b75");
      hall.dr = { hx: a, hz: z + dd / 2, rot: 0, sgn: s === "s" ? -1 : 1, DW, DH };
      base.box(a - 0.2, 0, s === "s" ? z + dd : z - 0.8, DW + 0.4, 0.12, 0.8, "#7d7d8c");
    } else {
      const a = z + dd / 2 - DW / 2, b = a + DW;
      put(base, x, 0, z, ww, low, a - z, 6); put(base, x, 0, b, ww, low, z + dd - b, 7); base.box(x, DH, a, ww, low - DH, DW, wall);
      solid(x, 0, z, ww, h, a - z); solid(x, 0, b, ww, h, z + dd - b); solid(x, DH, a, ww, h - DH, DW);
      base.box(x - 0.1, 0, a - 0.3, ww + 0.2, DH + 0.3, 0.36, wood).box(x - 0.1, 0, b - 0.06, ww + 0.2, DH + 0.3, 0.36, wood).box(x - 0.1, DH - 0.06, a + 0.06, ww + 0.2, 0.36, DW - 0.12, wood);
      base.top(x, F, a, ww, DW, "#6b6b75");
      hall.dr = { hx: x + ww / 2, hz: a, rot: -Math.PI / 2, sgn: s === "e" ? 1 : -1, DW, DH };
      base.box(s === "e" ? x + ww : x - 0.8, 0, a - 0.2, 0.8, 0.12, DW + 0.4, "#7d7d8c");
    }
  };
  side("n", x0, z0, w, 1); side("s", x0, z0 + d - 1, w, 1); side("w", x0, z0 + 1, 1, d - 2); side("e", x0 + w - 1, z0 + 1, 1, d - 2);
  for (const [cx, cz] of [[x0 - 0.15, z0 - 0.15], [x0 + w - 1.15, z0 - 0.15], [x0 - 0.15, z0 + d - 1.15], [x0 + w - 1.15, z0 + d - 1.15]]) { base.box(cx, 0, cz, 1.3, low + 0.08, 1.3, dark); top.box(cx, low + 0.08, cz, 1.3, h - low + 0.1, 1.3, dark); }
  if (beams) {
    for (const y of [low + 0.1, h - 0.4]) top.box(x0 - 0.1, y, z0 - 0.1, w + 0.2, 0.3, d + 0.2, beams, false, 51);
    for (let x = x0 + 2.2; x < x0 + w - 1.5; x += 3.2) top.box(x, low + 0.4, z0 - 0.1, 0.3, h - low - 0.8, 0.1, beams).box(x, low + 0.4, z0 + d, 0.3, h - low - 0.8, 0.1, beams);
    for (let z = z0 + 2.2; z < z0 + d - 1.5; z += 3.2) top.box(x0 - 0.1, low + 0.4, z, 0.1, h - low - 0.8, 0.3, beams).box(x0 + w, low + 0.4, z, 0.1, h - low - 0.8, 0.3, beams);
  }
  // each hole gets its glass set back in the wall, a cross and a sill; a lit room throws a patch of light on the ground at night
  let k = 0;
  for (const s of [door, ...["s", "n", "e", "w"].filter((q) => q !== door)]) for (const [a, y, ww, hh] of holes[s] ?? []) {
    const g = k++ < lit ? "lit" : "dark", X = s === "n" || s === "s", o = s === "n" ? z0 : s === "s" ? z0 + d - 1 : s === "w" ? x0 : x0 + w - 1, out = s === "n" || s === "w" ? -1 : 1;
    const bx = (v, u, yy, t, lu, hy, lt, c, gl, f) => (X ? v.box(u, yy, t, lu, hy, lt, c, gl, f) : v.box(t, yy, u, lt, hy, lu, c, gl, f));
    bx(top, a, y, o + 0.45, ww, hh, 0.1, "#ffffff", g); g4Window(bx, top, X, a, y, ww, hh, o, tex !== "stone");
    bx(top, a - 0.15, y - 0.14, out > 0 ? o + 1 : o - 0.14, ww + 0.3, 0.14, 0.14, dark); // from the wall's face out: 10 cm of it lay in the hole's own floor
    if (g === "lit") SPILLS.push({ X, out, o: out > 0 ? o + 1 : o, a, ww, y });
  }
  hall.litN = Math.min(lit, k);
  hall.wins = Object.entries(holes).flatMap(([s, L]) => L.map(([a, y, ww, hh]) => ({ s, a, y, ww, hh, o: s === "n" ? z0 : s === "s" ? z0 + d : s === "w" ? x0 : x0 + w }))); // where shutters go (89-town-life.js)
  const roofH = roofOn(top, roofKind, x0, z0, w, d, h, roof, wall, { flat: roofFlat });
  // the ceiling: boards under the roof, on joists across the short side (what you see when you look up: nothing opens). CAM_CEIL, 87-rooms.js
  top.box(x0 + 1, h - 0.2, z0 + 1, w - 2, 0.2, d - 2, "#6b4f32", false, 8);
  if (w >= d) for (let x = x0 + 2; x < x0 + w - 1.3; x += 2) top.box(x, h - 0.5, z0 + 1, 0.3, 0.3, d - 2, "#4a2f18"); else for (let z = z0 + 2; z < z0 + d - 1.3; z += 2) top.box(x0 + 1, h - 0.5, z, w - 2, 0.3, 0.3, "#4a2f18");
  return { base, top, roofH };
}
// roofs, all made of courses of boxes: each kind gives a building its own outline. Returns the roof's height.
// gable: a ridge along the long side · hip: four slopes (`flat`: it stops as a terrace once that narrow) · gambrel: steep, then shallow
// monitor: a gable under a glazed lantern · sawtooth: factory sheds, a pane of glass (towards -x or -z: the yard) then a slope · spire · crenels
// Tiles, slates or thatch (the crenels and the lantern's walls stay what their colour says): thatch keeps its two tints, one per layer; tiles and slates are one colour
export function roofOn(v, kind, x0, z0, w, d, h, roof, ...a) {
  const n0 = v.bx?.length ?? 0, fam = surfRoof(roof), r2 = sh(roof, 0.85);
  const rh = surfAs(v, (hex) => { if (kind === "crenels" || (hex !== roof && hex !== r2)) return undefined; if (fam !== "thatch" && hex === r2) SURF.tint = roof; return fam; }, () => roofBuild(v, kind, x0, z0, w, d, h, roof, ...a));
  if (kind === "gable" || kind === "gambrel" || kind === "hip") fmRoof(v, n0, kind, roof);
  return rh;
}
function roofBuild(v, kind, x0, z0, w, d, h, roof, wall, { flat = 0.3 } = {}) {
  const r2 = sh(roof, 0.85), ax = w >= d, span = ax ? d : w, len = ax ? w : d, tint = (i) => (i % 2 ? roof : r2);
  // one course of a ridge roof: `s` across, `L` along (from `off`), at height y
  const course = (y, s, t, c, L = len + 1.6, off = -0.8, glow = false) => { const a = (span - s) / 2; if (ax) v.box(x0 + off, y, z0 + a, L, t, s, c, glow); else v.box(x0 + a, y, z0 + off, s, t, L, c, glow); };
  if (kind === "gable") { let i = 0; for (; span + 1.6 - i * 1.8 > 0.3; i++) course(h + i * 0.7, span + 1.6 - i * 1.8, 0.7, tint(i)); return i * 0.7; }
  if (kind === "hip") { let i = 0; for (; span + 1.6 - i * 1.8 > flat; i++) v.box(x0 - 0.8 + i * 0.9, h + i * 0.7, z0 - 0.8 + i * 0.9, w + 1.6 - i * 1.8, 0.7, d + 1.6 - i * 1.8, tint(i)); return i * 0.7; }
  if (kind === "gambrel") { let y = h, s = span + 1.6, i = 0; for (; i < 3; i++, y += 0.9, s -= 1) course(y, s, 0.9, tint(i)); for (; s > 0.3; i++, y += 0.5, s -= 2.4) course(y, s, 0.5, tint(i)); return y - h; }
  if (kind === "monitor") {
    let y = h, s = span + 1.6, i = 0; for (; s > span * 0.42; i++, y += 0.7, s -= 1.8) course(y, s, 0.7, tint(i));
    const L = len - 4; course(y, s - 0.5, 1.1, wall, L, 2); course(y + 0.2, s - 0.38, 0.7, "#ffffff", L - 1, 2.5, "lit");
    course(y + 1.1, s + 0.5, 0.35, roof, L + 0.8, 1.6); course(y + 1.45, (s + 0.5) / 2, 0.35, r2, L + 0.8, 1.6); return y + 1.8 - h;
  }
  if (kind === "sawtooth") {
    const n = Math.max(2, Math.round(len / 5.5)), L = (len + 1) / n, bx = (a, y, la, hh, c, glow) => (ax ? v.box(x0 - 0.5 + a, y, z0 - 0.5, la, hh, d + 1, c, glow) : v.box(x0 - 0.5, y, z0 - 0.5 + a, w + 1, hh, la, c, glow));
    for (let t = 0; t < n; t++) { for (let k = 0; k < 4; k++) bx(t * L + (k * L) / 4, h, L / 4, 0.6 * (4 - k), tint(k)); if (ax) v.box(x0 - 0.56 + t * L, h + 0.8, z0 + 0.4, 0.06, 1.4, d - 0.8, "#ffffff", "lit"); else v.box(x0 + 0.4, h + 0.8, z0 - 0.56 + t * L, w - 0.8, 1.4, 0.06, "#ffffff", "lit"); }
    return 2.4;
  }
  if (kind === "spire") { let i = 0; const m = Math.min(w, d) + 1.2, kx = (w + 1.2) / m, kz = (d + 1.2) / m; /* (a shaft longer than wide: both sides reach the tip together) */ for (; m - 2 * i > 0.3; i++) v.box(x0 - 0.6 + i * kx, h + i * 1.5, z0 - 0.6 + i * kz, w + 1.2 - 2 * i * kx, 1.5, d + 1.2 - 2 * i * kz, tint(i)); return i * 1.5; }
  if (kind === "crenels") { const dark = sh(wall, 0.78); v.box(x0 - 0.5, h, z0 - 0.5, w + 1, 0.5, d + 1, dark); for (let x = 0; x < w + 1; x += 2) v.box(x0 - 0.5 + x, h + 0.5, z0 - 0.5, 1, 1, 1, wall).box(x0 - 0.5 + x, h + 0.5, z0 + d - 0.5, 1, 1, 1, wall); for (let z = 2; z < d; z += 2) v.box(x0 - 0.5, h + 0.5, z0 - 0.5 + z, 1, 1, 1, wall).box(x0 + w - 0.5, h + 0.5, z0 - 0.5 + z, 1, 1, 1, wall); }
  return 1.4;
}
// a closed wing against a building: it changes its plan (an L, a T, a corner tower) and nobody walks in.
// Its foot stands with the base, the rest goes into the top. wins: [side, where along the wall, y, width, height]
export function wing(base, top, { x0, z0, w, d, h, wall, roof, roofKind = "gable", low = 3, tex = "stone", seed = 3, wins = [], roofFlat }) {
  const put = (v, y, hh) => (tex === "stone" ? stone(v, x0, y, z0, w, hh, d, wall, seed) : v.box(x0, y, z0, w, hh, d, wall));
  put(base, 0, low); put(top, low, h - low); solid(x0, 0, z0, w, h, d);
  for (const [s, a, y, ww, hh] of wins) {
    const X = s === "n" || s === "s", o = s === "n" ? z0 - 0.05 : s === "s" ? z0 + d : s === "w" ? x0 - 0.05 : x0 + w, v = y < low ? base : top, dark = sh(wall, 0.6);
    const bx = (u, yy, lu, hy, t, c, glow) => (X ? v.box(u, yy, o + (t < 0 ? -0.03 : 0), lu, hy, 0.05 + Math.abs(t), c, glow) : v.box(o + (t < 0 ? -0.03 : 0), yy, u, 0.05 + Math.abs(t), hy, lu, c, glow));
    bx(a, y, ww, hh, 0, "#ffffff", "lit"); g4In("fenetres", () => "iron3", () => bx(a + ww / 2 - 0.05, y, 0.1, hh, 0.03 * (s === "n" || s === "w" ? -1 : 1), "#4a4a56")); bx(a - 0.12, y - 0.14, ww + 0.24, 0.14, 0.1 * (s === "n" || s === "w" ? -1 : 1), dark);
  }
  return roofOn(top, roofKind, x0, z0, w, d, h, roof, wall, { flat: roofFlat });
}
// a real door: closed, it swings open when someone comes close, away from him (sgn: outwards; way: 1 outwards, -1 inwards, 90-loop.js)
function doorLeaf({ hx, hz, rot, sgn, DW, DH }) {
  const v = new Vox(), n = Math.round(DW / 0.5), w = DW / n;
  // the letter flap: what travels alone (letters, replies, scrolls) goes through it, the door stays shut. A real hole in the planks, HL..HR × 0.74..1.4
  const HL = DW / 2 - 0.6, HR = DW / 2 + 0.6, c = (k) => (k % 2 ? "#6b4527" : "#74502c");
  for (let k = 0; k < n; k++) {
    const x0 = k * w, x1 = x0 + w - 0.03; if (x1 <= HL || x0 >= HR) { v.box(x0, 0.05, -0.08, w - 0.03, DH - 0.1, 0.16, c(k)); continue; }
    v.box(x0, 0.05, -0.08, w - 0.03, 0.69, 0.16, c(k)).box(x0, 1.4, -0.08, w - 0.03, DH - 1.45, 0.16, c(k));
    if (x0 < HL) v.box(x0, 0.74, -0.08, HL - x0, 0.66, 0.16, c(k)); if (x1 > HR) v.box(HR, 0.74, -0.08, x1 - HR, 0.66, 0.16, c(k));
  }
  v.box(0, 0.5, -0.11, DW, 0.16, 0.22, "#2b2b35").box(0, DH - 0.8, -0.11, DW, 0.16, 0.22, "#2b2b35").box(DW - 0.5, DH / 2 - 0.1, -0.16, 0.16, 0.3, 0.32, "#d9b84a");
  // its brass frame
  v.box(HL - 0.06, 0.68, -0.1, 1.32, 0.065, 0.2, "#d9b84a").box(HL - 0.06, 1.395, -0.1, 1.32, 0.065, 0.2, "#d9b84a").box(HL - 0.06, 0.745, -0.1, 0.065, 0.65, 0.2, "#d9b84a").box(HR - 0.005, 0.745, -0.1, 0.065, 0.65, 0.2, "#d9b84a");
  const g = add(v.build()); g.position.set(hx, 0, hz); g.rotation.y = rot;
  const flap = new T.Group(), bar = (w, h, x, y) => { const m = mesh(w, h, 0.08, "#8a6a3a"); m.position.set(x, y, 0); flap.add(m); };
  // an open grille, hung by its top: two rails and five bars 6 cm thick, 22 cm of air between them, so a letter (0.7 wide) is seen coming
  bar(1.2, 0.06, 0, -0.03); bar(1.2, 0.06, 0, -0.62); for (let k = 0; k < 5; k++) bar(0.06, 0.54, -0.57 + k * 0.285, -0.33); flap.position.set(DW / 2, 1.4, 0); g.add(flap);
  const q = [hx, 0, hz, hx, DH, hz]; dyn.push(q);
  return { g, rot, sgn, way: 1, k: 0, open: false, at: V(hx, 1.2, hz), q, hx, hz, DW, DH, flap, fk: 0, mail: false, ms: 1, mid: V(hx + (DW / 2) * Math.cos(rot), 0, hz - (DW / 2) * Math.sin(rot)), nx: Math.sin(rot), nz: Math.cos(rot) };
}
export function finish(b, base, top) {
  b.group = new T.Group(); b.low ??= 3; b.top = top.build(); const bm = base.build();
  bm.traverse((m) => (m.userData.b = b)); b.top.traverse((m) => (m.userData.b = b));
  b.group.add(bm, b.top); add(b.group); buildings.push(b);
  const [ox, oz] = DIRS[b.side]; b.out = V(ox, 0, oz); b.mid = V(b.x0 + b.w / 2, 0, b.z0 + b.d / 2);
  b.door = V(b.mid.x + ox * (b.w / 2 + 1), 0, b.mid.z + oz * (b.d / 2 + 1));
  b.yaw = Math.atan2(ox, oz); b.stations = [];
  if (hall.dr) { b.leaf = doorLeaf(hall.dr); hall.dr = null; }
  b.floorKind = hall.floor ?? "grass"; hall.floor = null; b.litN = hall.litN ?? 0; hall.litN = 0; b.wins = hall.wins ?? []; hall.wins = null;
  // what hall() was asked: the rooms' walls are dressed from it (shapes-rooms.js)
  b.fmHall = FM.hall && FM.hall.x0 === b.x0 && FM.hall.z0 === b.z0 && FM.hall.w === b.w ? FM.hall : null; FM.hall = null;
  return b;
}
// a « poste »: something to look at closely. Same mechanics everywhere: click it, the camera goes there, its objects answer the mouse.
export let MARK;
export function station(b, name, cam, look, o = {}) {
  const st = { b, name, cam, look, hots: [], ...o }; (b ? b.stations : outdoor).push(st); stations.push(st);
  if (typeof name === "function") Object.defineProperty(st, "name", { get: name });
  const m = new T.Mesh(UNIT, MARK); m.scale.setScalar(b ? 0.4 : 0.8); m.rotation.set(0.62, 0.78, 0); m.position.copy(o.mark ?? look.clone().add(V(0, 1.7, 0))); m.userData.hot = { st }; st.marker = add(m); st.my = m.position.y; m.visible = false;
  // quiet: no red diamond, the thing itself is the way in (a shelf among thirty)
  if (o.quiet) m.scale.setScalar(0);
  return st;
}
// A hot object: an invisible box of a « poste » that answers the mouse. item = {
//   tip(hit?)  html. Without `hit`: the object's line in the panel. With hit = { point: Vector3 (world), object: this box, part }: what is exactly under the mouse.
//   parts      optional, an array (or a function returning one) of { box: [x, y, z, w, h, d] (world, like hot()), tip() }: the part the mouse ray
//              crosses first lights up alone and its tip() is shown (bars of a chart, gauges, columns). Or simply call hot() once per bar.
//   bars()     optional [[0..1, colour]] drawn under the line; click(hit), root (pulled out on hover), quiet (no line in the panel) }
export function hot(st, x, y, z, w, h, d, item) { const m = new T.Mesh(UNIT, HIT); m.scale.set(w, h, d); m.position.set(x + w / 2, y + h / 2, z + d / 2); m.userData.hot = { st, item }; add(m); st.hots.push(m); return m; }
export const stLabel = (st, text, pos) => label(text, pos, "", () => S.st === st, 40);
// furniture (into `deco` unless told otherwise)
export const table = (x, z, w, d, h = 0.9, c = "#6b4527", v = deco) => { v.box(x, F + h - 0.14, z, w, 0.14, d, c); for (const [a, b] of [[0.08, 0.08], [w - 0.28, 0.08], [0.08, d - 0.28], [w - 0.28, d - 0.28]]) v.box(x + a, F, z + b, 0.2, h - 0.14, 0.2, sh(c, 0.8)); solid(x, 0, z, w, h, d); };
export const rugs = [];
export const rug = (x, z, w, d, c, c2 = "#d9b84a", v = deco) => { rugs.push([x, z, x + w, z + d]); v.top(x, F + 0.02, z, w, d, c2); v.top(x + 0.25, F + 0.03, z + 0.25, w - 0.5, d - 0.5, c); };
export const candle = (x, y, z, v = deco) => posteCandle(v, x, y, z);
export const stool = (x, z, v = deco) => (solid(x, 0, z, 0.6, 0.5, 0.6), v).box(x, F + 0.4, z, 0.6, 0.1, 0.6, "#6b4527").box(x + 0.05, F, z + 0.05, 0.1, 0.4, 0.1, "#4a2f18").box(x + 0.45, F, z + 0.45, 0.1, 0.4, 0.1, "#4a2f18").box(x + 0.45, F, z + 0.05, 0.1, 0.4, 0.1, "#4a2f18").box(x + 0.05, F, z + 0.45, 0.1, 0.4, 0.1, "#4a2f18");
export const chest = (x, z, v = deco) => { posteChest(v, x, z); solid(x, 0, z, 1.3, 0.85, 0.8); };
// a bookcase along x or z, open towards `face` (+1 / -1)
export function bookcase(x, z, len, along, face, h = 2.6, v = deco) {
  posteBookcase(v, x, z, len, along, face, h); return void (along === "x" ? solid(x, 0, z, len, h, 0.52) : solid(x, 0, z, 0.52, h, len));

}

/* --- the salons (channel_directory): AGENTS towers, TEXTUEL timber houses, stalls without category --- */
// a salon's footprint by kind [w, d]: room for the day's chart (24 columns) on the back wall and a table with everyone around it
const SALON = { house: [14, 12], tower: [11, 11], stall: [10, 8] };
export const parisHour = () => +new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(new Date());
export const smokers = [], orbs = [], flags = [], riders = [];
export const flag = (x, y, z, c, w = 1.8, hgt = 1.1) => { const pv = new T.Group(); pv.position.set(x, y, z); const pole = mesh(0.16, 2.9, 0.16, "#2b2b35"); pole.position.y = -0.75; const sw = new T.Group(), m = mesh(w, hgt, 0.1, c); m.position.set(w / 2 + 0.08, 0, 0); sw.add(m); pv.add(pole, sw); add(pv); flags.push(sw); riders.push(pv); return m; };
// each salon's colours come from the channel's id, never its name: a channel renamed keeps its house
export const HW = ["#f3f0e7", "#ecdcb8", "#dfe6ea", "#f0d9cf", "#e3e8d2"], HR = ["#8a2a33", "#7a3a22", "#8f3a2a", "#26404f", "#1f4a40", "#6b3a5a", "#b8862e"], HB = ["#5a3a1e", "#4a2f18", "#3a2a18"], TW = ["#7d7d8c", "#8d8d98", "#6f7480", "#857d8c"], TR = ["#3d2a4f", "#26404f", "#5a2a4a", "#1f4a40", "#75232b"], AWN = ["#b3202f", "#1d4f7a", "#1f6a45", "#7a5400", "#6b3a5a"];
// --- the day's chart of a salon: 24 columns on a pixel canvas, one scale for today's bars and the usual notches ---
// prod: per hour of the site's day and per channel, today's messages and the 90-day mean of that hour. The site has both for the whole
// server (royaumeStats: hours.today / hours.usual, from the messages table) and per channel for the current hour only (channels[].usual):
// the per-channel 24 h series is the same query grouped by channel, to add to /api/royaume/salons/:id. People and bots apart (?bots=1).
// Here: made up around the real fields (n, last hour, livelier than usual), an evening-heavy day.
const DAY_SHAPE = [3, 1.5, 0.6, 0.3, 0.2, 0.2, 0.4, 1, 2, 3, 3.5, 4, 6, 5, 4, 4, 4.5, 5.5, 6.5, 7, 8, 9, 8, 5.5], USUAL_DAYS = 90;
function mockHours(c) {
  const r = rng(hash(c.name) + 7), cur = parisHour(), tot = DAY_SHAPE.reduce((s, x) => s + x, 0);
  const series = (lastHour, perDay, lively) => {
    perDay = Math.max(perDay, lastHour); let usual = DAY_SHAPE.map((x) => ((perDay * x) / tot) * (0.8 + 0.4 * r()));
    // the hour we are in agrees with what the salon says of itself (last hour, livelier than usual or not)
    if (lastHour > 0) { const k = (lively ? lastHour / 2 : lastHour * 1.25) / usual[cur]; usual = usual.map((u) => u * k); }
    const today = usual.map((u) => { const m = u * (0.3 + 1.4 * r()); return Math.floor(m) + (r() < m % 1 ? 1 : 0); });
    return { today, usual };
  };
  const agents = c.cat === "AGENTS";
  return { p: series(c.hp, (c.n / USUAL_DAYS) * (agents ? 0.4 : 1), c.lively), b: series(c.hb, agents ? (c.n / USUAL_DAYS) * 0.6 : 0, 0) };
}
// what the chart shows now: people, plus the bots when they are shown; the hour we are in is the live count
function salonHours(c) {
  const cur = parisHour(), b = S.bots ? 1 : 0, { p, b: q } = c.hours;
  const today = p.today.map((v, h) => (h === cur ? c.hp + b * c.hb : v + b * q.today[h])), usual = p.usual.map((v, h) => v + b * q.usual[h]);
  return { cur, today, usual };
}
// canvas, in pixels: a margin for the scale, 24 columns of 9 (a bar of 7), 50 of height, a band for the hours
const BOARD = { W: 248, H: 76, left: 28, col: 9, bar: 7, top: 8, base: 58 };
export const GLYPH = { 0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001001001", 8: "111101111101111", 9: "111101111001111", h: "100100111101101" };
// 3 × 5 digits, doubled: they stay sharp at the game's low resolution
function boardText(g, text, x, y, col) { g.fillStyle = col; for (const ch of String(text)) { const m = GLYPH[ch]; if (m) for (let i = 0; i < 15; i++) if (m[i] === "1") g.fillRect(x + (i % 3) * 2, y + Math.floor(i / 3) * 2, 2, 2); x += 8; } }
// the top of the scale: the first of 1, 2, 5, 10, 20, 50… that holds everything
const niceMax = (m) => { if (!(m < 1e9)) return 1; for (let p = 1; ; p *= 10) for (const k of [1, 2, 5]) if (k * p >= m) return k * p; };
export const msgs = (n) => `${fr(n)} message${n > 1 ? "s" : ""}`;
// the same as a figure of a fiche: the count, then « messages » and what follows
export const msgsFig = (n, rest = "") => [`message${n > 1 ? "s" : ""}${rest}`, fr(n)];
export const oneDec = (n) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
export function drawBoard(b) {
  const { g, tex } = b.board, { W, H, left, col, bar, top, base } = BOARD, { cur, today, usual } = salonHours(b.c), span = base - top;
  const max = niceMax(Math.max(1, ...usual, ...today.slice(0, cur + 1))), y = (v) => base - Math.round((v / max) * span);
  g.fillStyle = "#2b2b35"; g.fillRect(0, 0, W, H); g4Slate(g, W, H, 1);
  g.fillStyle = "#3d3d4a"; g.fillRect(left + (cur * col), top - 2, col, span + 2);
  g.fillStyle = "#4a4a58"; g.fillRect(left, top, 24 * col, 1); g.fillRect(left, y(max / 2), 24 * col, 1);
  boardText(g, max, left - 4 - String(max).length * 8, top - 2, "#e9e9ee");
  for (let h = 0; h < 24; h++) {
    const x = left + h * col + 1;
    // hours to come stay empty: only their usual notch, dimmer
    if (h <= cur && today[h] > 0) { const yy = Math.min(base - 1, y(today[h])); g.fillStyle = h === cur ? "#ffb3b8" : "#ff4757"; g.fillRect(x, yy, bar, base - yy); }
    g.fillStyle = h <= cur ? "#f0e6c8" : "#8f8a78"; g.fillRect(x - 1, Math.min(base - 2, y(usual[h]) - 1), bar + 2, 2);
    if (h % 6 === 0) { g.fillStyle = "#e9e9ee"; g.fillRect(x + 3, base + 1, 1, 3); boardText(g, `${h}h`, x + 4 - (String(h).length + 1) * 4, base + 6, "#e9e9ee"); }
  }
  g.fillStyle = "#bdbdc8"; g.fillRect(left, base, 24 * col, 1);
  g.fillStyle = "#ffb3b8"; g.fillRect(left + cur * col + 1, base + 2, bar, 2);
  tex.needsUpdate = true; b.board.key = `${cur}${S.bots}${b.c.hp}${b.c.hb}`;
}
// who is inside: someone who wrote less than 15 min ago is still talking (the analysis calls a conversation finished after 15 min of calm:
// packages/core/src/schedule.ts, finishedAfterMs); up to 45 min they are still around, by the door (royaume.ts, HERE_MS)
export const TALK_MIN = 15;
export let WORLD_DECO;
const HUTS = 3;
// one seat every 0.9 around the table (a person is 0.7 wide), on the three sides away from the door's lane
export const SEAT_PITCH = 0.9, SEAT_ARC = 2.1;

export function init() {
SURF.auto = true;
// a « poste »: something to look at closely. Same mechanics everywhere: click it, the camera goes there, its objects answer the mouse.
MARK = new T.MeshBasicMaterial({ color: "#ff4757" });
// places along the streets, taken in order: 23-town.js (SLOTS, ROADS, SETBACK)
layPlaza();
WORLD_DECO = deco;
CH.forEach((c, i) => {
  // what stands around the house (path, lantern, bench…): with the world, or in the house's own group when it is still to be built (89-town-life.js)
  const deco = c.site ? (c.yard = new Vox(true)) : WORLD_DECO;
  c.hours = mockHours(c); // the podium of the square counts every channel, housed or not
  const s = SLOTS[i]; if (!s) return; // no place left: it is on the board of 46-unhoused.js
  const kind = c.cat === "AGENTS" ? "tower" : c.cat ? "house" : "stall", hs = hash(c.id), stall = kind === "stall";
  const [w, d] = SALON[kind];
  const h = kind === "tower" ? 7 + 2 * Math.log10(c.n + 1) : kind === "house" ? 5 + 1.6 * Math.log10(c.n + 1) : 3;
  const x0 = s.x - w / 2, z0 = s.north ? s.rz - SETBACK - d : s.rz + SETBACK, side = s.north ? "s" : "n", oz = s.north ? 1 : -1;
  const b = { kind: "salon", c, x0, z0, w, d, h, side, name: short(c.name), road: V(s.x, 0, s.rz) };
  const lit = Math.min(10, Math.ceil((c.hp + c.hb) / 2));
  let base, top;
  if (stall) {
    base = new Vox(true); top = new Vox(); b.roofC = AWN[hs % AWN.length];
    const cz = s.north ? z0 : z0 + d - 1.2;
    base.box(x0 + 0.4, 0, cz, w - 0.8, 1.1, 1.2, "#6b4527").box(x0 - 0.1, 1.1, cz - 0.1, w + 0.2, 0.12, 1.4, "#8a6a3a"); // the counter between the two posts: their faces were in one plane solid(x0, 0, cz, w, 1.2, 1.2);
    for (let k = 0; k < Math.floor((w - 0.6) / 1.3); k++) base.box(x0 + 0.5 + k * 1.3, 1.22, cz + 0.3, 0.8, 0.4, 0.6, ["#b3202f", "#f5d76e", "#1f6a45", "#c4a0ff", "#e9e4d6"][(k + i) % 5]);
    for (const [x, z] of [[x0, z0], [x0 + w - 0.4, z0], [x0, z0 + d - 0.4], [x0 + w - 0.4, z0 + d - 0.4]]) { base.box(x, 0, z, 0.4, 3, 0.4, "#5a3a1e"); solid(x, 0, z, 0.4, 3, 0.4); }
    SURF.auto = "cloth";
    for (let k = 0; k < w + 1; k++) top.box(x0 - 0.5 + k, 3 + (k % 2 ? 0 : 0.02), z0 - 0.6, 1, 0.3, d + 1.2, k % 2 ? "#f3f0e7" : b.roofC).box(x0 - 0.5 + k, 2.6, s.north ? z0 + d + 0.5 : z0 - 0.6, 1, 0.4, 0.1, k % 2 ? "#f3f0e7" : b.roofC);
    SURF.auto = true;
    b.roofH = 0.5; b.low = 2.4; b.airy = true; // no walls: the camera treats it as the open (86-camera.js)
  } else {
    let roofH; ({ base, top, roofH } = hall({ x0, z0, w, d, h, wall: kind === "tower" ? TW[hs % TW.length] : HW[hs % HW.length], roof: (b.roofC = kind === "tower" ? TR[(hs >>> 3) % TR.length] : HR[(hs >>> 3) % HR.length]), door: side, roofKind: kind === "tower" ? "spire" : "gable", tex: kind === "tower" ? "stone" : "plain", beams: kind === "house" ? HB[(hs >>> 6) % HB.length] : null, lit: S.bots ? lit : Math.min(10, Math.ceil(c.hp / 2)), floor: kind === "tower" ? "stone" : "planks" }));
    b.roofH = roofH;
    if (kind === "house") { const cx = x0 + w - 2.6; top.box(cx, h, z0 + 1.4, 1.2, roofH + 1.2, 1.2, "#6b6b75").box(cx - 0.1, h + roofH + 1.2, z0 + 1.3, 1.4, 0.25, 1.4, "#3a3a44"); if (c.lively) smokers.push(V(cx + 0.6, h + roofH + 1.8, z0 + 2)); }
    if (kind === "tower") orbs.push({ c, p: V(s.x, h + roofH + 0.7, z0 + d / 2) });
  }
  finish(b, base, top);
  if (!stall) b.flag = flag(kind === "tower" ? x0 + 0.4 : x0 + 1.4, h + (kind === "tower" ? 2.4 : b.roofH + 1.6), z0 + d / 2, c.cat === "AGENTS" ? "#3d2a4f" : "#b3202f");
  // dirt path to the door, a lantern on the far side from the south road
  for (let k = 0; k < SETBACK - 3; k++) deco.top(s.x - 1.5, 0.05, s.north ? s.rz - 3 - 1 - k : s.rz + 3 + k, 3, 1, EARTH.path[k % 3]); KEEP.push([s.x - 2, s.north ? s.rz - SETBACK - 0.5 : s.rz + 3, s.x + 2, s.north ? s.rz - 3 : s.rz + SETBACK + 0.5]);
  lantern(s.x + s.sx * (w / 2 + 1.2), s.rz + oz * -4.2, deco);
  // inside. Along z everything is placed by its distance `t` from the back wall (the one facing the door): zAt(t, depth of the thing)
  const inner = new Vox(true), back = s.north ? z0 + 1 : z0 + d - 1, zAt = (t, dd = 0) => (oz > 0 ? back + t : back - t - dd);
  // the chart on the back wall (a stall: standing before its counter, lower: it must fit under the awning's edge at 2.6), as wide as the wall lets it,
  // never taller than a raised arm can point at; you read it from 6.2 away, or from as far as the room goes (the view of a « poste » stays 1.4 inside)
  const BH = Math.min(stall ? 1.7 : 2.6, ((w - 2.6) * BOARD.H) / BOARD.W), BW = (BH * BOARD.W) / BOARD.H, bx = b.mid.x - BW / 2, by = stall ? 0.55 : 0.9;
  const bt = stall ? 1.3 : 0.02, bz = zAt(bt, 0.2), face = oz > 0 ? bz + 0.2 : bz, wood = "#5a3a1e";
  inner.box(bx, by, bz, BW, BH, 0.2, "#2b2b35").box(bx - 0.16, by - 0.16, bz - 0.03, BW + 0.32, 0.16, 0.26, wood).box(bx - 0.16, by + BH, bz - 0.03, BW + 0.32, 0.16, 0.26, wood).box(bx - 0.16, by, bz - 0.03, 0.16, BH, 0.26, wood).box(bx + BW, by, bz - 0.03, 0.16, BH, 0.26, wood);
  if (stall) { inner.box(bx + 0.3, 0, bz, 0.2, by, 0.2, wood).box(bx + BW - 0.5, 0, bz, 0.2, by, 0.2, wood); solid(bx, 0, bz, BW, by + BH, 0.2); }
  {
    const cvs = document.createElement("canvas"); cvs.width = BOARD.W; cvs.height = BOARD.H;
    const tex = new T.CanvasTexture(cvs); tex.magFilter = tex.minFilter = T.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = T.SRGBColorSpace;
    // lit like the room, and a little by itself: readable at night
    const m = new T.Mesh(new T.PlaneGeometry(BW, BH), new T.MeshLambertMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.3 }));
    m.position.set(b.mid.x, by + BH / 2, face + oz * 0.012); m.rotation.y = oz > 0 ? 0 : Math.PI; add(m);
    b.board = { m, g: cvs.getContext("2d"), tex, key: "" }; drawBoard(b);
  }
  // the pile of all that was ever said, in the corner by the door
  const layers = Math.max(1, Math.round(4.2 * Math.log10(c.n + 1))), px_ = x0 + 1.5, pz = zAt(d - 2 - 1.8, 1.2);
  if (!stall) { inner.box(px_ - 0.1, F, pz - 0.1, 1.4, 0.16, 1.2, "#4a2f18"); for (let y = 0; y < layers; y++) inner.box(px_ + (y % 3) * 0.03, F + 0.16 + y * 0.09, pz + (y % 2) * 0.04, 1.15, 0.07, 0.95, y % 2 ? "#f3f0e7" : "#e0d9c6"); solid(px_ - 0.1, 0, pz - 0.1, 1.4, 0.3 + layers * 0.09, 1.2); }
  // where those who talk sit: a table off the door's lane, stools around it. A stall: they stand under the awning, either side of the chart
  b.seats = [];
  let tb = null;
  if (!stall) {
    const tw = kind === "tower" ? 1.8 : 2.6, td = kind === "tower" ? 1.2 : 1.4, tcx = b.mid.x + (w - 2) / 4 + (kind === "tower" ? 0.25 : 0.3), tt = d - 2 - 2.6, tcz = zAt(tt);
    table(tcx - tw / 2, tcz - td / 2, tw, td, 0.8, "#7a5a3a", inner); tb = { x: tcx - tw / 2, z: tcz - td / 2, w: tw, d: td, cx: tcx, cz: tcz };
    const rx = tw / 2 + 0.75, rz = td / 2 + 0.75, n = Math.floor((2 * SEAT_ARC * (rx + rz)) / 2 / SEAT_PITCH);
    for (let k = 0; k < n; k++) { const a = -SEAT_ARC + ((k + 0.5) * 2 * SEAT_ARC) / n, p = V(tcx + rx * Math.cos(a), 0, tcz + rz * Math.sin(a)); stool(p.x - 0.3, p.z - 0.3, inner); b.seats.push({ p, sit: true, to: V(tcx, 0, tcz), mug: V(tcx + (rx - 1.05) * Math.cos(a), F + 0.8, tcz + (rz - 1.05) * Math.sin(a)) }); }
  } else for (let k = 0; k < 6; k++) { const sgn = k % 2 ? -1 : 1, p = V(b.mid.x + sgn * (w / 2 - 1.3 - Math.floor(k / 2) * SEAT_PITCH), 0, zAt(bt + 1.6 + Math.floor(k / 2) * 0.5)); b.seats.push({ p, sit: false, to: V(b.mid.x, 0, p.z) }); }
  b.inside = add(inner.build());
  const people = () => c.hp + (S.bots ? c.hb : 0), shown = () => (b.guests ?? c.here);
  b.tip = () => fiche(c.name, ["messages", fr(c.n)], ["dans la dernière heure", people()], c.lively ? html`<em>plus vivant que d'habitude</em>` : "", shown().join(", ") || "personne en ce moment");
  const cy = by + BH / 2, st = station(b, "Le tableau du jour", V(b.mid.x, cy + 0.9, face + oz * Math.min(6.2, d - 2.4 - bt - 0.2)), V(b.mid.x, cy, face), { mark: V(b.mid.x, by + BH + 0.9, face + oz * 0.3), line: "" });
  // one column, one part to point at: its hour, today's count, the usual one
  const cols = Array.from({ length: 24 }, (_, hI) => {
    const u = (BOARD.left + (hI + 0.5) * BOARD.col) / BOARD.W, cw = (BOARD.col / BOARD.W) * BW, x = (oz > 0 ? bx + u * BW : bx + BW - u * BW) - cw / 2;
    return { box: [x, by, oz > 0 ? face + 0.02 : face - 0.14, cw, BH, 0.12], tip: () => { const { cur, today, usual } = salonHours(c); return fiche(`${hI} h${hI === cur ? ", en cours" : ""}`, hI <= cur && msgsFig(today[hI]), ["habituel", oneDec(usual[hI])]); } };
  });
  hot(st, bx, by, bz, BW, BH, 0.2, { parts: cols, bars: () => { const { cur, today, usual } = salonHours(c), m = Math.max(1, today[cur], usual[cur]); return [[today[cur] / m, "#ff4757"], [usual[cur] / m, "#e0d9c6"]]; }, tip: () => { const { cur, today, usual } = salonHours(c); return fiche(c.name, [`${cur} h`, msgs(today[cur])], ["habituel", oneDec(usual[cur])], ["Depuis minuit", msgs(today.slice(0, cur + 1).reduce((a, v) => a + v, 0))], c.lively ? html`<em>Plus vivant que d'habitude</em>` : ""); } });
  if (!stall) {
    hot(st, px_ - 0.1, 0, pz - 0.1, 1.4, 2.2, 1.2, { frame: false, tip: () => fiche("Tout ce qui s'est dit ici", ["messages depuis l'ouverture du salon", fr(c.n)]) });
    hot(st, tb.x, 0.6, tb.z, tb.w, 1, tb.d, { frame: false, tip: () => { const t = shown().filter((n) => c.ago[n] < TALK_MIN), o = shown().filter((n) => c.ago[n] >= TALK_MIN); return fiche("Ici en ce moment", t.length ? `À table : ${t.join(", ")}` : "Personne à table", o.length ? `Devant la porte : ${o.join(", ")}` : ""); } });
  }
});
// private salons: closed cabins by the east road, never named. Their land (TOWN_KEEP, town.js) holds HUTS of them: the next one would stand on the second street's places
for (let i = 0; i < Math.min(PRIVATE, HUTS); i++) {
  const x0 = 98 + (i % 2) * 3, z0 = 72 + i * 12;
  const { base, top, roofH } = hall({ x0, z0, w: 7, d: 7, h: 4, wall: "#5a3a1e", roof: "#3a3a44", door: null, tex: "plain", lit: 0 });
  base.box(x0 - 0.12, 0, z0 + 2.3, 0.12, 2.6, 2.4, "#3a2a18").box(x0 - 0.2, 1.2, z0 + 3.3, 0.1, 0.4, 0.4, "#2b2b35");
  const b = { kind: "private", closed: true, x0, z0, w: 7, d: 7, h: 4, roofH, side: "w", name: "salon privé", road: V(90, 0, ROADS[0]) };
  b.tip = () => fiche("Un salon privé", "Ses lettres passent au Tri comme les autres. Rien d'autre ne se voit.");
  finish(b, base, top);
}
for (let x = 90; x < 97; x++) for (let z = 83; z < 89; z++) cobble(x, z); KEEP.push([90, 83, 97, 89]);
}
