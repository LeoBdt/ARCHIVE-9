import { atOnce } from "../engine/slices.js";
import { potFlower } from "./flowers.js";
import { T, V, pick, rng } from "../engine/boot.js";
import { HASH, NONE, Vox, nearSolids, scene, sh, simT } from "../engine/three-setup.js";
import { SURF } from "../engine/surfaces.js";
import { g3Fit } from "../engine/grain-fitted.js";
import { groundAt } from "./land.js";
import { RL } from "./relief.js";
import { FIG_INK, FIG_PAPER, FIG_PAPER2, FIG_SEAL, figH, figQ } from "../actors/figures.js";
import { F, buildings, stations } from "./buildings.js";
import { partsOf } from "../camera/views.js";
import { hotBox } from "../ui/pointing.js";

/* ---------- the « postes »: furniture, tools and fixed papers drawn at the grain of the rest (16 points a metre) ----------
   Léo's picks of 25/12 (choix/textures.html): « Poste et outils » 3 « Poste complet », « Lampadaire » 3 « Lanterne fleurie », and the « Objets
   riches » drawing for the papers that never move (sheets on the furniture, the books of the bookcases, the scrolls of the archives, the sewers' heap).
   Two ways in:
   - by FAMILY, for every piece of furniture that is plain boxes (about a hundred « postes », each written by hand in its own file): every Vox
     that is built is looked at once it stands in the world (posteDetail), each of its boxes is sorted by colour and shape into a family (a
     cabinet or a counter, a top, a leg, a post on a piece of furniture, a board, an iron block, a tool's handle, a sheet or a pile of paper)
     and the family's builder draws the detail over it: plinth, rails, stiles, panels and brass pulls, a worn edge and pegs, feet and stretchers,
     rivets, ferrules, lines of ink. Only inside a building or around a « poste ». The furniture itself is not touched: same boxes, same
     footprint, same collisions; what is added is a mesh of its own (a child of the furniture's, so it follows it and goes with it), with no
     collision, and the camera and the mouse do not know it (no userData.bx).
   - by HAND where the pick shows the thing itself: the Tri's counter (ink pad in its tin, paper, ink and quill, bell, braces and pegs of the
     gallows, the stamp on its chain), candles, bookcases, lamp posts, the sewers' heap, the archives' scrolls.
   No two faces of different colours share a plane: what is laid on a face stands 4 mm or more off every plane it could share (#postecheck
   counts them in what is drawn here; #coplanar in the whole world).
   #postestat: counts per family and per « poste » (body[data-postestat]). */
export let POSTE;
export const P_E = 0.03125, P_BRASS = "#d9b84a", P_IRON = "#2b2b35", P_IRON2 = "#3a3a44", P_RIVET = "#6b6b78", P_NAIL = "#2a1a0e";
// which faces of a box are drawn (FACES, 10-three.js): +x 1, -x 2, +y 4, -y 8, +z 16, -z 32
export const P_NOFOOT = 63 & ~8, P_SIDES = 63 & ~4 & ~8, P_UP = 4;
// a colour's family. Browns are wood but the ones that are something else here (a book, copper, skin, hair); near-blacks of the screens and of ink are not iron
const P_NOTWOOD = new Set(["#7a5400", "#b87333", "#5c3a24", "#2b1d14", "#a8642b", "#8d5a3b", "#b8862e", "#c68863", "#4a3520"]), P_IRONS = new Set(["#2b2b35", "#3a3a44", "#33333b", "#474750", "#474753"]), P_PAPERS = new Set(["#f3f0e7", "#e9e4d6", "#e0d9c6", "#d8d0ba", "#e6dfcc"]);
const posteFams = new Map();
function posteFam(hex) {
  let f = posteFams.get(hex);
  if (f === undefined) {
    if (P_IRONS.has(hex)) f = "iron"; else if (P_PAPERS.has(hex)) f = "paper";
    else if (typeof hex !== "string" || P_NOTWOOD.has(hex)) f = null;
    else { const { h, s, l } = new T.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, T.SRGBColorSpace), deg = h * 360; f = deg >= 15 && deg <= 48 && s > 0.2 && l >= 0.12 && l <= 0.5 ? "wood" : null; }
    posteFams.set(hex, f);
  }
  return f;
}
// a Vox of this file: never looked at again by posteDetail. flat: no material on it (a data object, brass, iron)
export const posteVox = (flat = false) => { const v = new Vox(); v.poste = true; if (flat) v.surf = false; return v; };
// a thing drawn by hand: its box is told, so that the families leave it alone (skip) and the counts know a « poste » has it (marks)
const posteMark = (fam, x0, y0, z0, x1, y1, z1, skip = true) => { POSTE.marks.push([x0, y0, z0, x1, y1, z1, fam]); if (skip) POSTE.skip.push([x0, y0, z0, x1, y1, z1]); POSTE.n[fam] = (POSTE.n[fam] ?? 0) + 1; };
// the Vox of what is drawn by hand in a place (built once, 84-zz-poste-run.js)
const posteHand = (name) => { let v = POSTE.hand.get(name); if (!v) POSTE.hand.set(name, (v = posteVox())); return v; };

/* --- around every « poste »: the box of its hot parts, grown by 0.6 m (and down to the floor) --- */
export function posteRegs() {
  if (POSTE.regs && POSTE.regN === stations.length && simT - POSTE.regAt < 5) return POSTE.regs;
  const bb = new T.Box3(), one = new T.Box3(); POSTE.regN = stations.length; POSTE.regAt = simT;
  return (POSTE.regs = stations.map((st) => { bb.makeEmpty(); for (const m of st.hots) if (m.scale.x) bb.union(one.setFromObject(m)); if (bb.isEmpty()) bb.setFromCenterAndSize(st.look, V(2, 2, 2));
    // what answers the mouse there, part by part: a box that is one of them is a datum (a share, a count), never dressed as furniture
    const data = []; for (const m of st.hots) { if (!m.scale.x) continue; data.push(hotBox(m)); try { for (const pt of partsOf(m.userData.hot?.item ?? {})) if (pt.box) data.push([pt.box[0], pt.box[1], pt.box[2], pt.box[0] + pt.box[3], pt.box[1] + pt.box[4], pt.box[2] + pt.box[5]]); } catch { /* parts that can't be read are left out */ } }
    return { st, data, q: [bb.min.x - 0.6, bb.min.y - 1.4, bb.min.z - 0.6, bb.max.x + 0.6, bb.max.y + 0.6, bb.max.z + 0.6] }; }));
}
// is a box (world) one of the data of the « postes »: it shares more than half of itself and of a hot part
function posteIsData(x0, y0, z0, x1, y1, z1) {
  const vol = (x1 - x0) * (y1 - y0) * (z1 - z0);
  for (const r of posteRegs()) { const q = r.q; if (x0 > q[3] || x1 < q[0] || y0 > q[4] || y1 < q[1] || z0 > q[5] || z1 < q[2]) continue;
    for (const b of r.data) { const ix = Math.min(x1, b[3]) - Math.max(x0, b[0]), iy = Math.min(y1, b[4]) - Math.max(y0, b[1]), iz = Math.min(z1, b[5]) - Math.max(z0, b[2]); if (ix <= 0 || iy <= 0 || iz <= 0) continue; const i = ix * iy * iz; if (i / (vol + (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]) - i) > 0.5) return true; } }
  return false;
}
// the « poste » a point belongs to, else the building it stands in, else nothing (the open: left as it is)
function posteScope(x, y, z) {
  for (const s of POSTE.skip) if (x > s[0] && x < s[3] && y > s[1] && y < s[4] && z > s[2] && z < s[5]) return null;
  for (const r of posteRegs()) { const q = r.q; if (x >= q[0] && x <= q[3] && y >= q[1] && y <= q[4] && z >= q[2] && z <= q[5]) return r.st; }
  for (const b of buildings) if (b.x0 !== undefined && x >= b.x0 && x <= b.x0 + b.w && z >= b.z0 && z <= b.z0 + b.d) return b;
  return null;
}
// does something stand on a floor: the ground (or below it: a cellar), or a slab that stops people within 0.35 m under its foot (a storey)
function posteOnFloor(x, y, z) {
  if (y - groundAt(x, z) <= 0.35) return true;
  for (const q of nearSolids(x, z)) if (x > q[0] && x < q[3] && z > q[2] && z < q[5] && q[4] <= y + 0.02 && q[4] >= y - 0.35) return true;
  return false;
}
// is a space free of every box of one Vox (cells of 1 m; the few very large boxes apart)
function posteFree(bx) {
  const G = new Map(), big = [];
  bx.forEach((q, i) => { if (q[6] !== "a" && q[6] !== "g") return; const i0 = Math.floor(q[0]), i1 = Math.floor(q[3]), j0 = Math.floor(q[2]), j1 = Math.floor(q[5]); if ((i1 - i0 + 1) * (j1 - j0 + 1) > 48) return big.push(i); for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = a * 8192 + b; (G.get(k) ?? G.set(k, []).get(k)).push(i); } });
  const hit = (i, x0, y0, z0, x1, y1, z1) => { const q = bx[i]; return q[0] < x1 - 1e-3 && q[3] > x0 + 1e-3 && q[1] < y1 - 1e-3 && q[4] > y0 + 1e-3 && q[2] < z1 - 1e-3 && q[5] > z0 + 1e-3; };
  return (x0, y0, z0, x1, y1, z1, but = null) => {
    for (const i of big) if (i !== but && !but?.has?.(i) && hit(i, x0, y0, z0, x1, y1, z1)) return false;
    for (let a = Math.floor(x0); a <= Math.floor(x1); a++) for (let b = Math.floor(z0); b <= Math.floor(z1); b++) for (const i of G.get(a * 8192 + b) ?? NONE) if (i !== but && !but?.has?.(i) && hit(i, x0, y0, z0, x1, y1, z1)) return false;
    return true;
  };
}

/* --- the families' builders. o: the Vox the detail goes to, q: the box [x0, y0, z0, x1, y1, z1], c: its colour --- */
// how far a box's rings stand proud of it: up to 9 mm less than `e`, from where the box is (two pieces of furniture side by side, or one on
// the other, never draw their rings in one plane)
const posteProud = (q, e) => e - (Math.abs(Math.round(q[0] * 97 + q[1] * 57 + q[2] * 131)) % 13) * 0.0007;
// a box laid on one of the four standing faces of q (f: 0 +x, 1 -x, 2 +z, 3 -z), a metres along it, its back face not drawn
function posteOn(o, q, f, a, y, len, hgt, deep, col, glow = false) {
  if (f === 0) o.box(q[3], y, q[2] + a, deep, hgt, len, col, glow, 63 & ~2); else if (f === 1) o.box(q[0] - deep, y, q[2] + a, deep, hgt, len, col, glow, 63 & ~1);
  else if (f === 2) o.box(q[0] + a, y, q[5], len, hgt, deep, col, glow, 63 & ~32); else o.box(q[0] + a, y, q[2] - deep, len, hgt, deep, col, glow, 63 & ~16);
}
// the air just in front of a standing face, between a0 and a1 along it
const posteAir = (free, q, f, a0, a1, y0, y1, i, deep = 0.06) => (f === 0 ? free(q[3] + 0.005, y0, q[2] + a0, q[3] + deep, y1, q[2] + a1, i) : f === 1 ? free(q[0] - deep, y0, q[2] + a0, q[0] - 0.005, y1, q[2] + a1, i) : f === 2 ? free(q[0] + a0, y0, q[5] + 0.005, q[0] + a1, y1, q[5] + deep, i) : free(q[0] + a0, y0, q[2] - deep, q[0] + a1, y1, q[2] - 0.005, i));
// a cabinet, a counter, a desk's body, a pedestal: a dark plinth, a rail under the top, four corner posts, a stile between two panels (one panel
// every 1.6 m or so, as on the Tri's counter: 5.2 m, three panels), a moulding round each panel, and on the side people stand at (front) a brass pull
function posteCab(o, q, c, free, i, front) {
  const [x0, y0, z0, x1, y1, z1] = q, w = x1 - x0, h = y1 - y0, d = z1 - z0, E = posteProud(q, P_E), dark = sh(c, 0.62), lite = sh(c, 1.16), rail = h < 0.7 ? 0.0625 : 0.125, post = Math.min(0.125, Math.min(w, d) / 4);
  const ya = y0 + rail + 0.004, yb = y1 - rail - 0.004;
  o.surf = "wood";
  o.box(x0 - E, y0 + 0.004, z0 - E, w + 2 * E, rail, d + 2 * E, dark, false, P_NOFOOT).box(x0 - E, yb, z0 - E, w + 2 * E, rail, d + 2 * E, lite, false, P_NOFOOT);
  for (const [px, pz] of [[x0 - E, z0 - E], [x1 - post, z0 - E], [x0 - E, z1 - post], [x1 - post, z1 - post]]) o.box(px, ya, pz, post + E, yb - ya, post + E, lite, false, P_SIDES);
  for (let f = 0; f < 4; f++) {
    const L = f < 2 ? d : w; if (L < 0.45 || !posteAir(free, q, f, L * 0.2, L * 0.8, y0 + h * 0.3, y1 - h * 0.3, i)) continue;
    const Li = L - 2 * post, nb = Math.max(1, Math.round(Li / 1.6)), bay = (Li - (nb - 1) * 0.125) / nb;
    for (let k = 0; k < nb; k++) {
      const a0 = post + k * (bay + 0.125), m = Math.min(0.0625, bay / 6);
      o.surf = "wood"; if (k) posteOn(o, q, f, a0 - 0.125, ya, 0.125, yb - ya, E, lite);
      o.surf = false;
      posteOn(o, q, f, a0 + m, yb - m - 0.03, bay - 2 * m, 0.03, 0.012, sh(c, 0.74)); posteOn(o, q, f, a0 + m, ya + m, bay - 2 * m, 0.03, 0.012, sh(c, 1.3));
      if (bay >= 0.5 && yb - ya >= 0.4) { posteOn(o, q, f, a0 + m, ya + m + 0.03, 0.03, yb - ya - 2 * m - 0.06, 0.012, sh(c, 1.3)); posteOn(o, q, f, a0 + bay - m - 0.03, ya + m + 0.03, 0.03, yb - ya - 2 * m - 0.06, 0.012, sh(c, 0.74)); }
      if (f === front && bay >= 0.45 && yb - ya >= 0.4) posteOn(o, q, f, a0 + bay / 2 - 0.0625, (ya + yb) / 2 - 0.03, 0.125, 0.0625, 0.06, P_BRASS);
    }
  }
}
// a top (a table's, a counter's, a shelf's): a darker band round its edge that leaves a pale line above and below (the worn edge), four pegs
// where its corners are bare, and under it, between its legs, an apron
function posteTop(o, q, c, free, i, legs) {
  const [x0, y0, z0, x1, y1, z1] = q, w = x1 - x0, h = y1 - y0, d = z1 - z0, e = posteProud(q, 0.016);
  o.surf = "wood";
  if (h >= 0.08) o.box(x0 - e, y0 + 0.02, z0 - e, w + 2 * e, h - 0.04, d + 2 * e, sh(c, 0.76), false, P_SIDES);
  if (legs.length >= 3 && Math.min(w, d) >= 0.5) { const but = new Set([i, ...legs]); if (free(x0 + 0.09, y0 - 0.125, z0 + 0.09, x1 - 0.09, y0 - 0.004, z1 - 0.09, but)) o.box(x0 + 0.09, y0 - 0.125, z0 + 0.09, w - 0.18, 0.121, d - 0.18, sh(c, 0.7), false, 63 & ~4); }
  o.surf = false;
  if (Math.min(w, d) >= 0.6) for (const [px, pz] of [[x0 + 0.0625, z0 + 0.0625], [x1 - 0.125, z0 + 0.0625], [x0 + 0.0625, z1 - 0.125], [x1 - 0.125, z1 - 0.125]]) if (free(px - 0.02, y1 + 0.001, pz - 0.02, px + 0.0825, y1 + 0.05, pz + 0.0825, i)) o.box(px, y1, pz, 0.0625, 0.006, 0.0625, sh(c, 0.45), false, P_UP);
}
// a stool's seat: a cushion, when nothing lies on it
function posteCushion(o, q, free, i) {
  const [x0, , z0, x1, y1, z1] = q; if (!free(x0 + 0.05, y1 + 0.001, z0 + 0.05, x1 - 0.05, y1 + 0.1, z1 - 0.05, i)) return false;
  o.surf = false; o.box(x0 + 0.03, y1, z0 + 0.03, x1 - x0 - 0.06, 0.0625, z1 - z0 - 0.06, "#8a2a33").box(x0 + 0.09, y1 + 0.0625, z0 + 0.09, x1 - x0 - 0.18, 0.02, z1 - z0 - 0.18, "#a83a44", false, P_NOFOOT); return true;
}
// a leg: a darker foot, and a bracket under the top it carries
function posteLeg(o, q, c, under) {
  const [x0, y0, z0, x1, y1, z1] = q, e = posteProud(q, 0.024); o.surf = false;
  o.box(x0 - e, y0 + 0.004, z0 - e, x1 - x0 + 2 * e, 0.0625, z1 - z0 + 2 * e, sh(c, 0.6), false, P_NOFOOT);
  if (under) o.box(x0 - e, y1 - 0.0665, z0 - e, x1 - x0 + 2 * e, 0.0625, z1 - z0 + 2 * e, sh(c, 1.22), false, P_SIDES);
}
// four legs of one table: a stretcher across each short side and a long one between them (an H); two legs: one stretcher
function posteStretch(o, bx, legs, free) {
  const used = new Set(), key = (q) => [q[1], q[4], q[3] - q[0], q[5] - q[2]].map((n) => n.toFixed(2)).join(), by = new Map();
  for (const l of legs) (by.get(key(bx[l.i])) ?? by.set(key(bx[l.i]), []).get(key(bx[l.i]))).push(l);
  let n = 0;
  for (const set of by.values()) for (const A of set) {
    if (used.has(A.i)) continue; const a = bx[A.i], w = a[3] - a[0], d = a[5] - a[2], h = a[4] - a[1], sy = a[1] + (h < 0.5 ? 0.125 : 0.1875), c = sh(A.hex, 0.92), t = Math.min(0.09, w - 0.02, d - 0.02);
    const nextX = set.filter((B) => !used.has(B.i) && Math.abs(bx[B.i][2] - a[2]) < 0.02 && bx[B.i][0] > a[3] && bx[B.i][0] - a[3] < 4).sort((p, q) => bx[p.i][0] - bx[q.i][0])[0];
    const nextZ = set.filter((B) => !used.has(B.i) && Math.abs(bx[B.i][0] - a[0]) < 0.02 && bx[B.i][2] > a[5] && bx[B.i][2] - a[5] < 4).sort((p, q) => bx[p.i][2] - bx[q.i][2])[0];
    const D = nextX && nextZ ? set.find((B) => !used.has(B.i) && Math.abs(bx[B.i][0] - bx[nextX.i][0]) < 0.02 && Math.abs(bx[B.i][2] - bx[nextZ.i][2]) < 0.02) : null;
    const but = new Set([A.i, nextX?.i, nextZ?.i, D?.i]);
    // along z between two legs that share an x, along x between two that share a z
    const barZ = (p, q) => { const x = p[0] + w / 2 - t / 2; if (q[2] - p[5] < 0.2 || !free(x, sy, p[5], x + t, sy + 0.0625, q[2], but)) return false; o.box(x, sy, p[5], t, 0.0625, q[2] - p[5], c, false, 63 & ~16 & ~32); n++; return true; };
    const barX = (p, q) => { const z = p[2] + d / 2 - t / 2; if (q[0] - p[3] < 0.2 || !free(p[3], sy, z, q[0], sy + 0.0625, z + t, but)) return false; o.box(p[3], sy, z, q[0] - p[3], 0.0625, t, c, false, 63 & ~1 & ~2); n++; return true; };
    o.surf = false;
    if (D) {
      const b = bx[nextX.i], cc = bx[nextZ.i], dd = bx[D.i]; for (const l of [A, nextX, nextZ, D]) used.add(l.i);
      if (b[0] - a[3] >= cc[2] - a[5]) { // long along x: the short sides run along z
        const ok = barZ(a, cc) && barZ(b, dd), z = (a[5] + cc[2]) / 2 - t / 2, xa = a[0] + w / 2 + t / 2, xb = b[0] + w / 2 - t / 2;
        if (ok && h >= 0.5 && free(xa, sy + 0.004, z, xb, sy + 0.06, z + t, but)) { o.box(xa, sy + 0.004, z, xb - xa, 0.055, t, c, false, 63 & ~1 & ~2); n++; }
      } else {
        const ok = barX(a, b) && barX(cc, dd), x = (a[3] + b[0]) / 2 - t / 2, za = a[2] + d / 2 + t / 2, zb = cc[2] + d / 2 - t / 2;
        if (ok && h >= 0.5 && free(x, sy + 0.004, za, x + t, sy + 0.06, zb, but)) { o.box(x, sy + 0.004, za, t, 0.055, zb - za, c, false, 63 & ~16 & ~32); n++; }
      }
    } else if (nextX && bx[nextX.i][0] - a[3] <= 2.4) { used.add(A.i); used.add(nextX.i); barX(a, bx[nextX.i]); } else if (nextZ && bx[nextZ.i][2] - a[5] <= 2.4) { used.add(A.i); used.add(nextZ.i); barZ(a, bx[nextZ.i]); }
  }
  return n;
}
// a post that stands on a piece of furniture (a gallows, a frame): a plate under its foot
function postePost(o, q, c) { o.surf = false; o.box(q[0] - 0.0625, q[1] + 0.004, q[2] - 0.0625, q[3] - q[0] + 0.125, 0.0625, q[5] - q[2] + 0.125, sh(c, 0.8), false, P_NOFOOT); }
// a board, a panel, a thin door: a nail (wood) or a rivet (iron) in each corner of its two large faces, where the corner is bare
function posteBoard(o, q, c, free, i, iron) {
  const thinX = q[3] - q[0] <= q[5] - q[2], L = thinX ? q[5] - q[2] : q[3] - q[0], col = iron ? P_RIVET : P_NAIL; let n = 0; o.surf = false;
  for (const f of thinX ? [0, 1] : [2, 3]) for (const a of [0.0625, L - 0.125]) for (const y of [q[1] + 0.0625, q[4] - 0.125]) if (posteAir(free, q, f, a - 0.01, a + 0.0725, y - 0.01, y + 0.0725, i, 0.03)) { posteOn(o, q, f, a, y, 0.0625, 0.0625, 0.012, col); n++; }
  return n;
}
// an iron block (a machine's body, a safe, a stove): a paler rim under its top, a rivet in each corner of its bare faces
function posteBlock(o, q, c, free, i) {
  const [x0, y0, z0, x1, y1, z1] = q, e = posteProud(q, 0.016); o.surf = false;
  o.box(x0 - e, y1 - 0.0665, z0 - e, x1 - x0 + 2 * e, 0.0625, z1 - z0 + 2 * e, sh(c, 1.45), false, P_SIDES);
  for (let f = 0; f < 4; f++) { const L = f < 2 ? z1 - z0 : x1 - x0; for (const a of [0.0625, L - 0.125]) for (const y of [y0 + 0.0625, y1 - 0.1875]) if (posteAir(free, q, f, a - 0.01, a + 0.0725, y - 0.01, y + 0.0725, i, 0.03)) posteOn(o, q, f, a, y, 0.0625, 0.0625, 0.012, P_RIVET); }
}
// a beam that lies there (a curb, a rail, a frame's side, a shelf's edge): a bolt (iron) or a peg (wood) on its top near each end, where bare
function posteBar(o, q, c, free, i, iron) {
  const alongX = q[3] - q[0] >= q[5] - q[2], L = alongX ? q[3] - q[0] : q[5] - q[2], A = alongX ? q[5] - q[2] : q[3] - q[0], t = Math.min(0.0625, A - 0.02); let n = 0; o.surf = false;
  if (t < 0.03) return 0;
  for (const a of [0.125, L - 0.125 - t]) { const x = alongX ? q[0] + a : q[0] + (A - t) / 2, z = alongX ? q[2] + (A - t) / 2 : q[2] + a; if (free(x - 0.01, q[4] + 0.001, z - 0.01, x + t + 0.01, q[4] + 0.04, z + t + 0.01, i)) { o.box(x, q[4], z, t, 0.012, t, iron ? P_RIVET : sh(c, 0.5), false, P_NOFOOT); n++; } }
  return n;
}
// a tool's handle, a pole: two iron ferrules
function posteStick(o, q) {
  const s = [q[3] - q[0], q[4] - q[1], q[5] - q[2]], ax = s.indexOf(Math.max(...s)), e = 0.012; o.surf = false;
  for (const u of [0.12, 0.84]) { const b = [q[0] - e, q[1] - e, q[2] - e, s[0] + 2 * e, s[1] + 2 * e, s[2] + 2 * e]; b[ax] = q[ax] + s[ax] * u; b[ax + 3] = 0.0625; o.box(...b, P_RIVET, false, 63 & ~(ax === 0 ? 3 : ax === 1 ? 12 : 48)); }
}
// a sheet or a pile of paper that lies there for good: lines of ink on the top one; a pile shows the edges of its sheets, a coloured slip
// and (0.5 m wide or more) a wax seal: the drawing of the piles that travel (figPile, 31-figures.js)
function posteSheet(o, q, c, free, i) {
  const [x0, y0, z0, x1, y1, z1] = q, w = x1 - x0, h = y1 - y0, d = z1 - z0; if (!free(x0 + 0.06, y1 + 0.001, z0 + 0.06, x1 - 0.06, y1 + 0.06, z1 - 0.06, i)) return false;
  const alongX = w >= d, L = alongX ? w : d, A = alongX ? d : w, ink = sh(c, 0.5), t = A < 0.45 ? 0.02 : 0.03; o.surf = false;
  [0.7, 0.5, 0.62, 0.36].slice(0, A < 0.34 ? 3 : 4).forEach((k, j, all) => { const a = A * (0.2 + (0.6 * j) / (all.length - 1)) - t / 2, len = figQ(L * 0.72 * k) || 0.0625; if (alongX) o.box(x0 + L * 0.14, y1, z0 + a, len, 0.004, t, ink, false, P_UP); else o.box(x0 + a, y1, z0 + L * 0.14, t, 0.004, len, ink, false, P_UP); });
  if (h < 0.09) return true;
  for (let k = 1, n = Math.min(4, Math.floor(h / 0.06)); k <= n; k++) o.box(x0 - 0.006, y0 + (k * h) / (n + 1) - 0.008, z0 - 0.006, w + 0.012, 0.016, d + 0.012, sh(c, 0.8), false, P_SIDES);
  o.box(x1 - 0.004, y0 + h * 0.5, z0 + d * 0.3, 0.0625, 0.03, 0.125, ["#ff4757", "#f5d76e", "#4aa3ff"][Math.floor(figH(x0, z0, 3) * 3)], false, P_NOFOOT);
  if (Math.min(w, d) >= 0.5) o.box(x1 - 0.3, y1, z1 - 0.3, 0.1875, 0.02, 0.1875, FIG_SEAL, false, P_NOFOOT).box(x1 - 0.24, y1 + 0.02, z1 - 0.24, 0.0625, 0.01, 0.0625, sh(FIG_SEAL, 1.3), false, P_NOFOOT);
  return true;
}

/* --- one Vox that stands in the world: its boxes sorted into families, the detail built and hung on it --- */
function posteDetail({ g, bx }) {
  g.updateWorldMatrix(true, false); const e = g.matrixWorld.elements;
  // turned or scaled: someone, a unit, a door ajar; they are drawn elsewhere (31-figures.js)
  if (Math.abs(e[0] - 1) > 1e-6 || Math.abs(e[5] - 1) > 1e-6 || Math.abs(e[10] - 1) > 1e-6 || Math.abs(e[1]) + Math.abs(e[2]) + Math.abs(e[4]) + Math.abs(e[6]) + Math.abs(e[8]) + Math.abs(e[9]) > 1e-6) return;
  // a building's own shell (its walls, its roof, its timbers: finish(), 35-buildings.js) is no furniture
  if (g.parent?.parent === scene && buildings.some((b) => b.group === g.parent)) return;
  const ox = e[12], oy = e[13], oz = e[14], cand = [];
  for (let i = 0; i < bx.length; i++) {
    const q = bx[i]; if (q[6] !== "a" || q[9] !== 63) continue; const fam = posteFam(q[10]); if (!fam) continue;
    const w = q[3] - q[0], h = q[4] - q[1], d = q[5] - q[2], lo = Math.min(w, d), hi = Math.max(w, d); let kind = null;
    if (h <= 0 || hi > 10) continue;
    const E = 1e-4, small = (w <= 0.12 + E) + (h <= 0.12 + E) + (d <= 0.12 + E), board = lo <= 0.2 + E && hi >= 0.9 - E && h >= 0.6 - E && h <= 3.2, bar = h <= 0.36 + E && lo <= 0.36 + E && lo >= 0.06 - E && hi >= 0.9 - E && h >= 0.05;
    if (fam === "paper") { if (h <= 0.31 && lo >= 0.25 - E && hi <= 1.3 + E) kind = "sheet"; }
    else if (fam === "iron") { if (board) kind = "board"; else if (bar) kind = "bar"; else if (lo >= 0.4 - E && h >= 0.4 - E && hi <= 4 && h <= 2.4) kind = "block"; }
    else if (small >= 2) { if (Math.max(w, h, d) >= 0.5 - E && Math.max(w, h, d) <= 2.4 && Math.min(w, h, d) >= 0.04 - E) kind = "stick"; }
    else if (board) kind = "board";
    else if (hi > 6.5) kind = bar ? "bar" : null;
    else if (h <= 0.2 + E && h >= 0.04 - E && lo >= 0.45 - E && hi >= 0.6 - E) kind = "top";
    else if (bar) kind = "bar";
    else if (hi <= 0.32 + E && lo >= 0.08 - E && h >= 0.3 - E) kind = h <= 1.3 + E ? "leg" : h <= 3.4 ? "post" : null;
    else if (h >= 0.45 - E && h <= 1.7 + E && lo >= 0.45 - E) kind = "cab";
    if (!kind) continue;
    const st = posteScope(ox + (q[0] + q[3]) / 2, oy + (q[1] + q[4]) / 2, oz + (q[2] + q[5]) / 2); if (!st) continue;
    if (kind !== "sheet" && st.hots && posteIsData(ox + q[0], oy + q[1], oz + q[2], ox + q[3], oy + q[4], oz + q[5])) continue;
    cand.push({ i, q, hex: q[10], kind, st });
  }
  if (!cand.length) return;
  const free = posteFree(bx), o = posteVox(), count = (k, n = 1) => { if (n) POSTE.n[k] = (POSTE.n[k] ?? 0) + n; };
  const log = POSTE.keep ? (c) => (POSTE.log ??= []).push([c.kind, c.st.name ?? "", ...c.q.slice(0, 6).map((n, k) => +(n + [ox, oy, oz][k % 3]).toFixed(2)), c.hex]) : () => { /* nothing keeps the log */ };
  // what stands on what: the legs under a top, the top or the cabinet under a post
  const tops = cand.filter((c) => c.kind === "top" || c.kind === "cab"), on = (c, t) => Math.abs(t.q[4] - c.q[1]) < 0.03 && (c.q[0] + c.q[3]) / 2 > t.q[0] && (c.q[0] + c.q[3]) / 2 < t.q[3] && (c.q[2] + c.q[5]) / 2 > t.q[2] && (c.q[2] + c.q[5]) / 2 < t.q[5];
  const under = (c, t) => Math.abs(c.q[4] - t.q[1]) < 0.03 && (c.q[0] + c.q[3]) / 2 > t.q[0] && (c.q[0] + c.q[3]) / 2 < t.q[3] && (c.q[2] + c.q[5]) / 2 > t.q[2] && (c.q[2] + c.q[5]) / 2 < t.q[5];
  const legs = cand.filter((c) => c.kind === "leg");
  for (const c of cand) {
    const { q, hex, i } = c;
    if (c.kind === "cab") {
      // on a shelf, on a table, on another box, hung in the air: something put there (often a datum: a share, a sack), not a piece of furniture
      if (tops.some((t) => t !== c && on(c, t)) || !free(q[0] + 0.05, q[1] - 0.25, q[2] + 0.05, q[3] - 0.05, q[1] - 0.004, q[5] - 0.05, i) || !posteOnFloor(ox + (q[0] + q[3]) / 2, oy + q[1], oz + (q[2] + q[5]) / 2)) continue;
      // the side people stand at: the one that looks most towards where the « poste » is seen from
      let front = -1; if (c.st.cam && c.st.hots) { const dx = c.st.cam.x - ox - (q[0] + q[3]) / 2, dz = c.st.cam.z - oz - (q[2] + q[5]) / 2, long = q[5] - q[2] >= q[3] - q[0]; front = long ? (dx > 0 ? 0 : 1) : dz > 0 ? 2 : 3; }
      posteCab(o, q, hex, free, i, front); count("cab"); log(c);
    } else if (c.kind === "top") {
      const mine = legs.filter((l) => under(l, c)); posteTop(o, q, hex, free, i, mine.map((l) => l.i)); count("top");
      if (mine.length === 4 && q[3] - q[0] <= 0.75 && q[5] - q[2] <= 0.75 && mine[0].q[4] - mine[0].q[1] <= 0.5 && posteCushion(o, q, free, i)) count("cushion");
    } else if (c.kind === "leg") { posteLeg(o, q, hex, tops.some((t) => under(c, t))); count("leg"); }
    else if (c.kind === "post") { if (tops.some((t) => on(c, t))) { postePost(o, q, hex); count("post"); } }
    else if (c.kind === "board") count("nail", posteBoard(o, q, hex, free, i, posteFam(hex) === "iron"));
    else if (c.kind === "block") { posteBlock(o, q, hex, free, i); count("block"); log(c); }
    else if (c.kind === "bar") count("bolt", posteBar(o, q, hex, free, i, posteFam(hex) === "iron"));
    else if (c.kind === "stick") { posteStick(o, q); count("stick"); }
    else if (c.kind === "sheet") { if (posteSheet(o, q, hex, free, i)) count("sheet"); }
  }
  count("stretcher", posteStretch(o, bx, legs, free));
  if (!o.bx) return;
  const was = SURF.hall; SURF.hall = null; const og = o.build(false); SURF.hall = was;
  og.userData.poste = true; POSTE.groups++; POSTE.boxes += o.bx.length; og.traverse((m) => { if (m.isMesh) POSTE.tris += m.geometry.attributes.position.count / 3; });
  const b = g.children[0]?.userData.b; if (b) og.traverse((m) => (m.userData.b = b));
  // the tools (#coplanar, #postestat) read the boxes; the game does not: neither the camera nor the mouse knows this mesh
  if (POSTE.keep) POSTE.ovs.push({ o, g, og }); else { delete og.userData.bx; delete og.userData.vox; }
  g.add(og);
}
// the boxes already stand at their height: what was built without the relief's lift is dressed without it too
function dressed(en) { const was = RL.scope; RL.scope = en.scope; try { posteDetail(en); } finally { RL.scope = was; } }
// called every frame (84-zz-poste-run.js): the Vox built since, once they stand in the world
export const posteFlush = () => { if (POSTE.q.length) atOnce(posteFlushing()); };
export function* posteFlushing() {
  if (!POSTE.q.length) return;
  const rest = [];
  for (const en of POSTE.q) { yield; let top = en.g; while (top.parent) top = top.parent; if (top === scene) dressed(en); else if (++en.age < 900) rest.push(en); }
  POSTE.q = rest;
}

/* --- by hand --- */
// a candle: a brass dish, the wax and a run of it, the wick, a flame of two tones
export function posteCandle(v, x, y, z) {
  v.box(x - 0.0625, y, z - 0.0625, 0.25, 0.03, 0.25, P_BRASS).box(x, y + 0.03, z, 0.125, 0.25, 0.125, "#e9e4d6").box(x + 0.09, y + 0.15, z + 0.03, 0.05, 0.12, 0.0625, "#d6d0c0").box(x + 0.05, y + 0.28, z + 0.05, 0.02, 0.05, 0.02, "#16161c");
  v.box(x + 0.03125, y + 0.3, z + 0.03125, 0.0625, 0.125, 0.0625, "#ffc46b", true).box(x + 0.0475, y + 0.425, z + 0.0475, 0.03, 0.05, 0.03, "#ff9b3d", true);
  posteMark("candle", x - 0.07, y - 0.01, z - 0.07, x + 0.2, y + 0.5, z + 0.2, false); return v;
}
// a bookcase along x or z, open towards `face`, in the footprint and under the collision it had (len × h × 0.52): two sides, the back between
// them, a plinth and a cornice, a shelf every 0.625; books of two to four points wide with their pages seen from above, a label, a dark band
// and, on four in ten, a gold one; here and there three books lying flat. Spines only where they show (no back, no foot)
const P_BOOKS = ["#8a2a33", "#1d4f7a", "#1f6a45", "#7a5400", "#3d2a4f", "#26404f", "#e9e4d6"];
export function posteBookcase(v, x, z, len, along, face, h) {
  const r = rng(Math.round(x * 7 + z * 13) + 71), X = along === "x", wood = "#4a2f18", D = 0.52, u = 0.0625, was = v.surf;
  // o: how far from the back
  const b = (a, y, o, l, hh, t, c, f = 63) => (X ? v.box(x + a, y, z + (face > 0 ? o : D - o - t), l, hh, t, c, false, f) : v.box(x + (face > 0 ? o : D - o - t), y, z + a, t, hh, l, c, false, f));
  const front = X ? (face > 0 ? 16 : 32) : face > 0 ? 1 : 2, back = X ? (face > 0 ? 32 : 16) : face > 0 ? 2 : 1;
  v.surf = "wood";
  b(0.125, F, 0, len - 0.25, h, 0.0625, wood); b(0, F, 0, 0.125, h, D, wood); b(len - 0.125, F, 0, 0.125, h, D, wood);
  b(-0.03, F + h, -0.02, len + 0.06, 0.125, D + 0.05, sh(wood, 1.2)); b(0.125, F + 0.004, 0.0625, len - 0.25, 0.121, D - 0.0825, sh(wood, 0.75), 63 & ~back);
  for (let y = 0.125; y < h; y += 0.625) {
    v.surf = "wood"; b(0.125, F + y, 0.0625, len - 0.25, 0.0625, D - 0.0825, "#5a3a1e", 63 & ~back); v.surf = false; if (y + 0.6 > h) break;
    for (let a = 0.1875; a < len - 0.4;) {
      const wd = u * (2 + Math.floor(r() * 3)), hh = Math.round((0.3125 + r() * 0.1875) / u) * u, c = pick(P_BOOKS, r), q = r(), y0 = F + y + 0.0625;
      if (q < 0.08 && a < len - 1) { for (let i = 0; i < 3; i++) { const cc = pick(P_BOOKS, r); b(a + i * 0.03, y0 + i * 0.125, 0.125, 0.4375 - i * 0.03, 0.125, 0.3125, cc, 63 & ~8 & ~back); b(a + i * 0.03 + 0.03, y0 + i * 0.125 + 0.03, 0.4375, 0.375 - i * 0.03, 0.0625, 0.006, FIG_PAPER, front); } a += 0.5; continue; } // a few lying flat
      if (q > 0.86) { a += wd + u; continue; }
      g3Fit("book", () => b(a, y0, 0.125, wd, hh, 0.3125, c, 63 & ~8 & ~back)); b(a + 0.015, y0 + hh, 0.135, wd - 0.03, 0.006, 0.28, FIG_PAPER, P_UP);
      b(a, y0 + Math.round((hh * 0.6) / u) * u, 0.4375, wd, 0.0625, 0.006, c === "#e9e4d6" ? "#8a2a33" : "#e6d9a8", front); b(a, y0 + 0.0625, 0.4375, wd, 0.03, 0.006, sh(c, 0.6), front);
      if (r() < 0.4 && hh >= 0.4375) b(a, y0 + hh - 0.09, 0.4375, wd, 0.03, 0.006, "#f5d76e", front);
      a += wd + (r() < 0.15 ? u : 0);
    }
  }
  v.surf = was;
  if (X) posteMark("bookcase", x - 0.05, 0, z - 0.05, x + len + 0.05, F + h + 0.3, z + D + 0.05); else posteMark("bookcase", x - 0.05, 0, z - 0.05, x + D + 0.05, F + h + 0.3, z + len + 0.05);
}
// a lamp post, « Lanterne fleurie »: a foot in two steps, the shaft and its two rings, a tray, four uprights round the glass and a bar across
// the panes, a roof in two steps with its finial, a rest for the lamplighter's ladder and an arm with a hanging basket of flowers (the side it
// hangs on comes from where the post stands). put: (x, y, z, w, h, d, colour, material) of whoever builds it. The glass is the box it was
// (the one box of the lamps' material: the halo and the light sit on its middle, 82-zz-halos.js)
export function posteLamp(put, x, y, z) {
  const cx = x + 0.125, cz = z + 0.125, gx = x - 0.12, gz = z - 0.12, k = Math.floor(figH(x, z, 3) * 4) % 4, I = P_IRON, I2 = P_IRON2;
  put(cx - 0.25, y, cz - 0.25, 0.5, 0.125, 0.5, I2); put(cx - 0.1875, y + 0.125, cz - 0.1875, 0.375, 0.25, 0.375, I, false, P_NOFOOT); put(cx - 0.09375, y + 0.375, cz - 0.09375, 0.1875, 2.125, 0.1875, I, false, P_SIDES);
  put(cx - 0.125, y + 1.1, cz - 0.125, 0.25, 0.0625, 0.25, I2); put(cx - 0.125, y + 2.25, cz - 0.125, 0.25, 0.0625, 0.25, I2);
  put(cx - 0.3125, y + 2.5, cz - 0.3125, 0.625, 0.1, 0.625, I); put(gx, y + 2.6, gz, 0.5, 0.6, 0.5, "#ffc46b", "lamp");
  for (const [a, b] of [[-0.03, -0.03], [0.4675, -0.03], [-0.03, 0.4675], [0.4675, 0.4675]]) put(gx + a, y + 2.6, gz + b, 0.0625, 0.6, 0.0625, I, false, P_SIDES);
  put(gx - 0.0125, y + 2.875, gz - 0.0125, 0.525, 0.03, 0.525, I);
  put(cx - 0.375, y + 3.2, cz - 0.375, 0.75, 0.0625, 0.75, I); put(cx - 0.25, y + 3.2625, cz - 0.25, 0.5, 0.125, 0.5, I2, false, P_NOFOOT); put(cx - 0.125, y + 3.3875, cz - 0.125, 0.25, 0.0625, 0.25, I, false, P_NOFOOT); put(cx - 0.03125, y + 3.45, cz - 0.03125, 0.0625, 0.125, 0.0625, I, false, P_NOFOOT);
  // what hangs on one side, turned to it: (dx, dz) from the post's middle
  const side = (dx, dy, dz, w, h, d, c) => (k === 0 ? put(cx + dx, y + dy, cz + dz, w, h, d, c) : k === 1 ? put(cx - dx - w, y + dy, cz + dz, w, h, d, c) : k === 2 ? put(cx + dz, y + dy, cz + dx, d, h, w, c) : put(cx + dz, y + dy, cz - dx - w, d, h, w, c));
  // the basket's arm and the ladder's rest are one straight bar (they stood 6 cm apart, one over the other)
  const ya = 2.375; side(0.09375, ya, -0.03125, 0.49875, 0.0625, 0.0625, I); side(0.09375, ya - 0.1875, -0.03125, 0.0625, 0.1875, 0.0625, I); side(0.53, 2, -0.03125, 0.0625, ya - 2, 0.0625, "#55555f"); side(0.4375, 1.8125, -0.125, 0.25, 0.1875, 0.25, "#6b4527");
  side(0.42, 1.98, -0.14, 0.285, 0.05, 0.28, "#35703a"); side(0.41, 1.86, -0.09, 0.04, 0.14, 0.08, "#2f6b34"); side(0.675, 1.84, 0.02, 0.04, 0.16, 0.08, "#3a7a3a"); // leaves that hang over its rim
  ["red", "gold", "white"].forEach((name, i) => potFlower((dx, dy, dz, w, h, d, c) => side([0.49, 0.64, 0.52][i] + dx - w / 2, 2.02 + dy, [-0.07, -0.02, 0.08][i] + dz - d / 2, w, h, d, c), name, 0.05 + i * 0.02, figH(x, z, i + 11), 0.42, false));
  side(-0.4375, 2.375, -0.03125, 0.34375, 0.0625, 0.0625, I);
  POSTE.n.lamp = (POSTE.n.lamp ?? 0) + 1;
}
// a crumpled sheet of the sewers' heap, in the 0.4 × 0.3 × 0.4 it had: facets of three papers, a crease, a word still showing (the wad that
// travels has 11 boxes, 31-figures.js; the heap has up to 300 of these 6)
const P_WAD = ["#d8d0ba", "#c2baa4", "#b3ab96", "#e6dfcc"];
export function posteWad(v, x, y, z, i) {
  v.poste = true;
  v.box(x + 0.05, y, z + 0.05, 0.3, 0.25, 0.3, P_WAD[i % 4], false, P_NOFOOT).box(x, y + 0.0625, z + 0.1, 0.4, 0.125, 0.2, P_WAD[(i + 1) % 4]).box(x + 0.1, y + 0.05, z, 0.2, 0.19, 0.4, P_WAD[(i + 2) % 4]);
  v.box(x + 0.12, y + 0.25, z + 0.12, 0.16, 0.05, 0.16, P_WAD[(i + 3) % 4], false, P_NOFOOT).box(x + 0.094, y + 0.12, z - 0.006, 0.212, 0.02, 0.412, "#8f8873", false, P_SIDES).box(x + 0.15, y + 0.3, z + 0.17, 0.1, 0.004, 0.02, FIG_INK, false, P_UP);
}
// a fragment's scroll in its drawer of the archives (drawShelf, 40-castle.js), seen from its end: the roll as it was (its box, its place), the
// turns of the paper and the tip of its rod on the end, and a ribbon round it in the drawer's colour (it was a flat tab of that colour)
// (h: 0.13, less where a full drawer piles them up)
export function posteScroll(v, t, w, f, col) {
  v.poste = true;
  const h = t.h, x = t.p.x, y = t.p.y, z = t.p.z, zf = f > 0 ? z + 0.15 : z - 0.15, fr = f > 0 ? 16 : 32, bk = f > 0 ? 32 : 16;
  v.box(x - w / 2, y - h / 2, z - 0.15, w, h, 0.3, "#e9e4d6", false, 55);
  v.box(x - w / 2 - 0.006, y - h / 2 - 0.006, f > 0 ? zf - 0.1 : zf + 0.04, w + 0.012, h + 0.012, 0.06, col, false, 63 & ~8 & ~bk);
  if (w >= 0.06) v.box(x - w * 0.3, y - h / 2 + 0.025, f > 0 ? zf : zf - 0.006, w * 0.6, h - 0.05, 0.006, "#c4bfb0", false, fr).box(x - 0.015, y - 0.015, f > 0 ? zf + 0.006 : zf - 0.03, 0.03, 0.03, 0.024, "#6b4527", false, 63 & ~bk);
}
// the Tri's counter, as picked (« Poste complet »), on the counter that stands there (33 to 34.6 by 25.4 to 30.6, its top at F + 1.22; the
// porter behind it at x 36.2, people before it at x < 33). The body's panels and pulls, the top's edge and the posts' plates come from the
// families; here: the ink pad in its tin with the lid up, six sheets and their lines, the ink, its label and a quill, a bell, the braces and
// the pegs of the stamp's gallows
export function posteTri(ox, oz) {
  const v = posteHand("Le Tri"), T0 = F + 1.22, TIM = "#4a2f18"; v.surf = false;
  v.box(ox - 0.5625, T0, oz - 2.25, 0.75, 0.0625, 0.5625, P_IRON).box(ox - 0.5, T0 + 0.0625, oz - 2.1875, 0.625, 0.03, 0.4375, "#8a1f2b", false, P_NOFOOT).box(ox - 0.4375, T0 + 0.0925, oz - 2.125, 0.1875, 0.005, 0.3125, "#a83040", false, P_UP);
  // the pad's back plate stays a quarter of a metre high: at half a metre it stood between the camera and the chest of whoever walks behind the counter
  v.box(ox + 0.1875, T0, oz - 2.25, 0.0625, 0.25, 0.5625, P_IRON).box(ox + 0.17, T0 + 0.0725, oz - 2.19, 0.0175, 0.125, 0.44, "#55555f", false, 63 & ~1);
  for (let i = 0; i < 6; i++) v.box(ox - 0.625 + figQ((figH(i, 1) - 0.5) * 0.125), T0 + i * 0.0625, oz + 1.5625 + figQ((figH(i, 2) - 0.5) * 0.125), 0.875, 0.0625, 0.6875, i % 2 ? FIG_PAPER : FIG_PAPER2, false, i ? P_NOFOOT : 63);
  for (let i = 0; i < 4; i++) v.box(ox - 0.5, T0 + 0.375, oz + 1.75 + i * 0.125, [0.6, 0.45, 0.55, 0.3][i], 0.004, 0.04, FIG_INK, false, P_UP);
  v.box(ox + 0.3125, T0, oz - 1.4375, 0.1875, 0.1875, 0.1875, "#16161c").box(ox + 0.375, T0 + 0.1875, oz - 1.375, 0.0625, 0.0625, 0.0625, "#6b4527", false, P_NOFOOT).box(ox + 0.33, T0 + 0.06, oz - 1.25, 0.15, 0.08, 0.008, FIG_PAPER, false, 63 & ~32);
  for (let i = 0; i < 4; i++) v.box(ox + 0.4375 + i * 0.03, T0 + 0.25 + i * 0.09, oz - 1.36 - i * 0.05, 0.03 + (i > 1 ? 0.06 : 0), 0.1, 0.05 + i * 0.02, i ? "#e9e9ee" : "#c9c9d2");
  v.box(ox - 0.5, T0, oz + 0.9, 0.25, 0.03, 0.25, "#6b4527").box(ox - 0.47, T0 + 0.03, oz + 0.93, 0.19, 0.125, 0.19, P_BRASS, false, P_NOFOOT).box(ox - 0.41, T0 + 0.155, oz + 0.99, 0.0625, 0.0625, 0.0625, sh(P_BRASS, 1.2), false, P_NOFOOT);
  // the gallows that is there: posts 0.2 square at z 27.05 and 28.75, the beam's foot at F + 3.3
  const yb = F + 3.3 - 0.375;
  for (const [zs, s] of [[-0.75, 1], [0.75, -1]]) for (let i = 0; i < 2; i++) v.box(ox - 0.0625, yb + i * 0.1875, oz + (s > 0 ? zs + i * 0.1875 : zs - (i + 1) * 0.1875), 0.125, 0.1875, 0.1875, sh(TIM, 1.15));
  for (const zs of [-0.875, 0.8125]) v.box(ox - 0.2125, F + 3.39, oz + zs, 0.0125, 0.0625, 0.0625, P_NAIL, false, 63 & ~1).box(ox + 0.2, F + 3.39, oz + zs, 0.0125, 0.0625, 0.0625, P_NAIL, false, 63 & ~2);
  for (const [a, b, c, d] of [[-0.6, -2.3, 0.3, -1.6], [-0.7, 1.5, 0.35, 2.35], [0.28, -1.5, 0.75, -1.2], [-0.55, 0.85, -0.2, 1.2]]) posteMark("tri", ox + a, T0 - 0.02, oz + b, ox + c, T0 + 0.7, oz + d);
}
// the stamp, hung in the group that goes down and up (90-loop.js moves it; its foot is the rubber's): the rubber, its block with a label, a
// brass collar, a turned handle, and a chain of ten links up through the beam (the rod was 1.5 long: the chain reaches the beam when the stamp is down)
export function posteStamp(g) {
  const s = posteVox(true);
  s.box(-0.3125, 0, -0.3125, 0.625, 0.0625, 0.625, "#b3202f").box(-0.3125, 0.0625, -0.3125, 0.625, 0.1875, 0.625, "#8a2a33", false, P_SIDES).box(-0.34, 0.25, -0.34, 0.68, 0.0625, 0.68, P_BRASS);
  s.box(-0.09, 0.3125, -0.09, 0.18, 0.1875, 0.18, "#6b4527", false, P_SIDES).box(-0.125, 0.5, -0.125, 0.25, 0.0625, 0.25, "#5a3a1e").box(-0.09, 0.5625, -0.09, 0.18, 0.125, 0.18, "#6b4527", false, P_SIDES).box(-0.15, 0.6875, -0.15, 0.3, 0.125, 0.3, "#7a5230");
  s.box(-0.3175, 0.0925, -0.0625, 0.005, 0.125, 0.125, "#f3f0e7", false, 2);
  for (let i = 0; i < 10; i++) s.box(i % 2 ? -0.05 : -0.025, 0.8125 + i * 0.125, i % 2 ? -0.025 : -0.05, i % 2 ? 0.1 : 0.05, 0.125, i % 2 ? 0.05 : 0.1, i % 2 ? "#3a3a44" : "#55555f");
  POSTE.stampVox = s; g.add(s.build()); POSTE.n.stamp = 1;
}
// a chest in the box it had (1.3 × 0.85 × 0.8, its lock towards +z): a plinth, the body, a dark seam under the lid, two iron bands over
// lid and body with their rivets, a brass lock plate and its keyhole, an iron handle on each end
export function posteChest(v, x, z) {
  const c = "#6b4527", was = v.surf; v.surf = "wood";
  v.box(x, F, z, 1.3, 0.0625, 0.8, sh(c, 0.7)).box(x, F + 0.0625, z, 1.3, 0.5375, 0.8, c).box(x - 0.03, F + 0.63, z - 0.03, 1.36, 0.22, 0.86, "#5a3a1e");
  v.surf = false; v.box(x - 0.03, F + 0.6, z - 0.03, 1.36, 0.03, 0.86, sh("#5a3a1e", 0.6), false, P_SIDES);
  for (const a of [0.1875, 1]) { v.box(x + a, F + 0.004, z - 0.04, 0.125, 0.866, 0.88, P_IRON, false, P_NOFOOT); for (const yy of [0.125, 0.7]) v.box(x + a + 0.03, F + yy, z + 0.84, 0.0625, 0.0625, 0.02, P_RIVET, false, 63 & ~32); }
  v.box(x + 0.5625, F + 0.42, z + 0.8, 0.1875, 0.25, 0.07, P_BRASS, false, 63 & ~32).box(x + 0.625, F + 0.47, z + 0.87, 0.0625, 0.0625, 0.005, "#16161c", false, 16);
  v.box(x - 0.04, F + 0.3, z + 0.275, 0.04, 0.0625, 0.25, P_IRON, false, 63 & ~1).box(x + 1.3, F + 0.3, z + 0.275, 0.04, 0.0625, 0.25, P_IRON, false, 63 & ~2);
  v.surf = was; posteMark("chest", x - 0.06, 0, z - 0.06, x + 1.36, F + 0.95, z + 0.9);
}
// a barrel in the box it had (0.9 × 1.15 × 0.9, as wide as its hoops were): staves standing, a bulge in the middle, three hoops, a bung, the
// lid and its two seams
export function posteBarrel(v, x, z) {
  const c = "#6b4527", was = v.surf; v.surf = "wood";
  v.box(x, 0, z, 0.9, 1.15, 0.9, c).box(x - 0.04, 0.3125, z - 0.04, 0.98, 0.5, 0.98, sh(c, 1.06));
  v.surf = false;
  for (const yy of [0.125, 0.875]) v.box(x - 0.03, yy, z - 0.03, 0.96, 0.125, 0.96, P_IRON2);
  v.box(x - 0.07, 0.53, z - 0.07, 1.04, 0.0625, 1.04, P_IRON2).box(x + 0.3875, 0.62, z + 0.94, 0.125, 0.125, 0.03, "#3a2a18", false, 63 & ~32);
  v.box(x + 0.075, 1.15, z + 0.075, 0.75, 0.03, 0.75, "#5a3a1e", false, P_NOFOOT).box(x + 0.435, 1.18, z + 0.075, 0.03, 0.005, 0.75, "#3a2a18", false, P_UP).box(x + 0.075, 1.18, z + 0.28, 0.75, 0.005, 0.03, "#3a2a18", false, P_UP);
  v.surf = was; posteMark("barrel", x - 0.08, -0.5, z - 0.08, x + 0.98, 1.3, z + 0.98);
}
// a crate of side s in the box it had: boards, a batten up each corner, a frame round its top and its foot, a brace in steps and a label
// with a line of ink on the side that looks towards +z
export function posteCrate(v, x, z, s, y) {
  const c2 = "#5a3a1e", was = v.surf, n = Math.max(0, Math.round((s - 0.25) / 0.125)); v.surf = "wood";
  v.box(x, y, z, s, s, s, "#8a6a3a");
  v.surf = false;
  for (const [a, b] of [[-0.03, -0.03], [s - 0.095, -0.03], [-0.03, s - 0.095], [s - 0.095, s - 0.095]]) v.box(x + a, y + 0.125, z + b, 0.125, s - 0.25, 0.125, c2, false, P_SIDES);
  v.box(x - 0.03, y + s - 0.125, z - 0.03, s + 0.06, 0.14, s + 0.06, c2).box(x - 0.03, y, z - 0.03, s + 0.06, 0.125, s + 0.06, c2, false, P_NOFOOT);
  for (let i = 0; i < n; i++) v.box(x + 0.125 + i * 0.125, y + 0.125 + i * ((s - 0.25) / n), z + s, 0.125, (s - 0.25) / n, 0.03, c2, false, 63 & ~32);
  v.box(x + 0.3 * s, y + 0.5 * s, z + s + 0.03, 0.4 * s, 0.2 * s, 0.006, FIG_PAPER, false, 63 & ~32).box(x + 0.35 * s, y + 0.585 * s, z + s + 0.036, 0.3 * s, 0.03, 0.003, FIG_INK, false, 16);
  v.surf = was; posteMark("crate", x - 0.06, y - 0.3, z - 0.06, x + s + 0.06, y + s + 0.1, z + s + 0.08);
}
// a register on its shelf (drawChronicle, 47-chronicles-admin.js), its spine towards +z, over the box it is: the pages seen from above, two
// gold bands and a dark one across the spine, a brass corner at its foot
export function posteSpine(v, x, y, z, w, h, d, c) {
  v.box(x + 0.03, y + h, z + 0.02, w - 0.06, 0.006, d - 0.06, FIG_PAPER, false, P_UP);
  v.box(x, y + 0.08, z + d, w, 0.04, 0.006, "#f5d76e", false, 16).box(x, y + h - 0.07, z + d, w, 0.03, 0.006, "#f5d76e", false, 16).box(x, y + 0.16, z + d, w, 0.03, 0.006, sh(c, 0.6), false, 16);
  v.box(x + 0.01, y + 0.01, z + d, 0.0625, 0.05, 0.01, P_BRASS, false, 63 & ~32).box(x + w - 0.0725, y + 0.01, z + d, 0.0625, 0.05, 0.01, P_BRASS, false, 63 & ~32);
  POSTE.n.register = (POSTE.n.register ?? 0) + 1;
}

export function init() {
/* ---------- the « postes »: furniture, tools and fixed papers drawn at the grain of the rest (16 points a metre) ----------
   Léo's picks of 25/12 (choix/textures.html): « Poste et outils » 3 « Poste complet », « Lampadaire » 3 « Lanterne fleurie », and the « Objets
   riches » drawing for the papers that never move (sheets on the furniture, the books of the bookcases, the scrolls of the archives, the sewers' heap).
   Two ways in:
   - by FAMILY, for every piece of furniture that is plain boxes (about a hundred « postes », each written by hand in its own file): every Vox
     that is built is looked at once it stands in the world (posteDetail), each of its boxes is sorted by colour and shape into a family (a
     cabinet or a counter, a top, a leg, a post on a piece of furniture, a board, an iron block, a tool's handle, a sheet or a pile of paper)
     and the family's builder draws the detail over it: plinth, rails, stiles, panels and brass pulls, a worn edge and pegs, feet and stretchers,
     rivets, ferrules, lines of ink. Only inside a building or around a « poste ». The furniture itself is not touched: same boxes, same
     footprint, same collisions; what is added is a mesh of its own (a child of the furniture's, so it follows it and goes with it), with no
     collision, and the camera and the mouse do not know it (no userData.bx).
   - by HAND where the pick shows the thing itself: the Tri's counter (ink pad in its tin, paper, ink and quill, bell, braces and pegs of the
     gallows, the stamp on its chain), candles, bookcases, lamp posts, the sewers' heap, the archives' scrolls.
   No two faces of different colours share a plane: what is laid on a face stands 4 mm or more off every plane it could share (#postecheck
   counts them in what is drawn here; #coplanar in the whole world).
   #postestat: counts per family and per « poste » (body[data-postestat]). */
POSTE = { keep: /(?:^#|&)(?:postestat|postecheck|coplanar)(?:[=&]|$)/.test(HASH), q: [], ovs: [], n: {}, marks: [], skip: [], regs: null, regN: -1, regAt: -9, boxes: 0, tris: 0, groups: 0, hand: new Map() };
// every box a Vox keeps (bx) remembers its colour, in its own entry, and a Vox queues itself once built
{
  const box0 = Vox.prototype.box;
  Vox.prototype.box = function (x, y, z, w, h, d, hex, glow, faces) { const n = this.bx?.length ?? 0; box0.call(this, x, y, z, w, h, d, hex, glow, faces); if (this.bx && this.bx.length > n) this.bx[n][10] = hex; return this; };
  const build0 = Vox.prototype.build;
  Vox.prototype.build = function (shadow) { const g = build0.call(this, shadow); if (!this.poste && this.surf !== false && this.bx) POSTE.q.push({ g, bx: this.bx, age: 0, scope: RL.scope }); return g; };
}
}
