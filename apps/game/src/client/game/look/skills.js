import * as T from "three";
import { Vox, cam, h2, sh, simT } from "../engine/three-setup.js";
import { EXT, spells } from "../world/castle.js";
import { drawBooks } from "../world/waiting-room-spell-tower.js";
import { LOOK } from "./hook.js";
import { glowOf } from "./wear.js";
import { ST, any } from "./state.js";

/* ---------- the spell tower's things, seen from close by ----------
   The orb (what ARCHIVE-9 knows how to do, over its stand; its big sister is on the roof), the book that leaves the lectern when a skill is accepted,
   the one that comes from the keep when a skill is learned in a conversation, and the books on the shelves. They were bare boxes, or nearly. Same sizes, one drawing each as before: only what is on them is new. */

/* --- the orb: a ball of violet glass in 9 × 9 × 9 cells between two brass caps: a night sky, darker at the foot, a paler veil across it and a few stars --- */
const N = 9, GLASS = ["#4a2f8f", "#6440b4", "#8259d6", "#a87ff2", "#f1e4ff"].map((h) => new T.Color(h)), BRASS = ["#d9b84a", "#ffe9a0"].map((h) => new T.Color(h));
function orbGeometry() {
  const p = [], n = [], c = [], mid = (N - 1) / 2, out = (x, y, z) => Math.hypot(x - mid, y - mid, z - mid) > 4.45, col = new T.Color();
  const SIDES = [[1, 0, 0, 0.86], [-1, 0, 0, 0.8], [0, 1, 0, 1.12], [0, -1, 0, 0.58], [0, 0, 1, 0.94], [0, 0, -1, 0.74]];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
    if (out(x, y, z)) continue; const cap = Math.abs(y - mid) > 3.5, star = y > 2 && h2(x * 13 + y * 5, z * 11 + y * 3) > 0.93;
    const veil = Math.sin(Math.atan2(z - mid, x - mid) * 2 + y * 0.75), s = y * 0.3 + (veil > 0.45 ? 1 : 0) + (h2(x * 7 + y, z * 5 + y * 3) - 0.5) * 0.7, tone = cap ? BRASS[y > mid ? 1 : 0] : star ? GLASS[4] : GLASS[Math.max(0, Math.min(3, Math.floor(s)))];
    for (const [i, j, k, light] of SIDES) {
      if (!out(x + i, y + j, z + k)) continue; const u = i ? [0, 1, 0] : [1, 0, 0], v = k ? [0, 1, 0] : [0, 0, 1], o = [x + 0.5 + i / 2, y + 0.5 + j / 2, z + 0.5 + k / 2];
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([e, f]) => [0, 1, 2].map((d) => (o[d] + (u[d] * e + v[d] * f) / 2) / N - 0.5)), front = (u[1] * v[2] - u[2] * v[1]) * i + (u[2] * v[0] - u[0] * v[2]) * j + (u[0] * v[1] - u[1] * v[0]) * k > 0;
      col.copy(cap && !j ? BRASS[0] : tone).multiplyScalar(light); for (const w of front ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { p.push(...q[w]); n.push(i, j, k); c.push(col.r, col.g, col.b); }
    }
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(n, 3)); g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); return g;
}

/* --- a book. o: { w: depth, spine to edge · hh · t: thickness · c }, its spine towards +x, around its own middle --- */
// the mark of a skill, on both boards: a bolt when words set it off, a star when it is always on, a plain spark while nobody said which. Its colour goes over white: it glows in the full tier
const MARK = { triggered: ["....#..", "...##..", "..##...", ".#####.", "...##..", "..##...", "..#...."], permanent: ["...#...", ".#.#.#.", "..###..", "#######", "..###..", ".#.#.#.", "...#..."], any: ["...#...", "...#...", "..###..", "###.###", "..###..", "...#...", "...#..."] };
const PAPER = "#e9e0c8", GOLD = "#d9b84a", HOT = 2.6;
function book({ w, hh, t, c }, kind) {
  const v = new Vox(); v.surf = false; const x0 = -w / 2, y0 = -hh / 2, z0 = -t / 2, dark = sh(c, 0.72), pale = sh(c, 1.35), b = 0.04;
  v.box(x0, y0, z0, w - 0.03, hh, b, c).box(x0, y0, -z0 - b, w - 0.03, hh, b, c).box(-x0 - 0.07, y0, z0, 0.05, hh, t, dark); // the boards, the spine
  v.box(x0 + 0.03, y0 + 0.03, z0 + b, w - 0.1, hh - 0.06, t - 2 * b, PAPER); for (let i = 0; i < 4; i++) { const z = z0 + b + 0.04 + (i * (t - 2 * b - 0.08)) / 3.4; v.box(x0 + 0.027, y0 + 0.03, z, w - 0.1, hh - 0.057, 0.012, sh(PAPER, 0.8)); } // the pages
  for (const y of [0.05, 0.36, hh - 0.09]) v.box(-x0 - 0.075, y0 + y, z0 - 0.006, 0.065, 0.04, t + 0.012, y === 0.36 ? pale : GOLD); v.box(-x0 - 0.02, y0 + 0.13, z0 + 0.09, 0.02, 0.16, t - 0.18, GOLD).box(-x0, y0 + 0.17, z0 + 0.13, 0.005, 0.03, t - 0.26, dark).box(-x0, y0 + 0.22, z0 + 0.13, 0.005, 0.03, t - 0.26, dark); // its bands, its title
  v.box(x0 - 0.012, y0 + hh / 2 - 0.05, z0 - 0.01, 0.1, 0.09, t + 0.02, GOLD).box(x0 - 0.02, y0 + hh / 2 - 0.02, -0.04, 0.02, 0.03, 0.08, "#8a6420").box(x0 + 0.1, y0 - 0.02, 0.02, 0.05, 0.05, 0.02, "#b3202f"); // the clasp, the ribbon
  for (const s of [-1, 1]) { const z = s < 0 ? z0 - 0.008 : -z0; for (const [x, y] of [[x0, y0], [x0, -y0 - 0.07], [-x0 - 0.14, y0], [-x0 - 0.14, -y0 - 0.07]]) v.box(x, y, z, 0.07, 0.07, 0.008, GOLD); v.box(x0 + 0.045, y0 + 0.12, z, w - 0.17, hh - 0.24, 0.004, dark); }
  const from = v.q.a[0].length, u = 0.036, rows = MARK[kind] ?? MARK.any;
  for (const s of [-1, 1]) rows.forEach((r, j) => { for (const m of r.matchAll(/#+/g)) v.box(-0.04 - 3.5 * u + m.index * u, 3.5 * u - (j + 1) * u, s < 0 ? z0 - 0.012 : -z0 + 0.004, m[0].length * u, u, 0.008, "#c4a0ff"); });
  const g = v.build(false), a = g.children[0].geometry.attributes.color; for (let i = from; i < a.array.length; i++) a.array[i] *= HOT; g.children[0].receiveShadow = false; return g;
}
// the same one on its shelf, where it shows its spine, its top and a little of its sides. face: the way the spine looks
function shelved(v, { p, w, hh, along, c }) {
  const out = along === "z" ? 0 : p.z < 28 ? 1 : 2, [dx, dz] = [w[0], w[2]], t = out ? dx : dz, d = out ? dz : dx, dark = sh(c, 0.72);
  // a box told from the spine: e in from it, y up, a across
  const put = (e, y, a, de, h, da, hex) => (out === 0 ? v.box(p.x + d - e - de, p.y + y, p.z + a, de, h, da, hex) : out === 1 ? v.box(p.x + a, p.y + y, p.z + d - e - de, da, h, de, hex) : v.box(p.x + a, p.y + y, p.z + e, da, h, de, hex));
  put(0.02, 0, 0, d - 0.02, hh, 0.04, c); put(0.02, 0, t - 0.04, d - 0.02, hh, 0.04, c); put(0.02, 0, 0.04, 0.05, hh, t - 0.08, dark); put(0.07, 0.03, 0.04, d - 0.1, hh - 0.06, t - 0.08, PAPER);
  for (const y of [0.05, 0.36, hh - 0.09]) put(0.004, y, 0.02, 0.016, 0.04, t - 0.04, y === 0.36 ? sh(c, 1.35) : GOLD); put(0, 0.13, 0.09, 0.02, 0.16, t - 0.18, GOLD); put(-0.004, 0.17, 0.13, 0.004, 0.03, t - 0.26, dark); put(-0.004, 0.22, 0.13, 0.004, 0.03, t - 0.26, dark);
}

/* --- on its way: the book turns its spine to the room as it nears its place, and neither it nor the orb comes against the eye --- */
const D = new T.Vector3(), Q = new T.Quaternion(), NEAR = 2.2; let flying = null, lift = 0, last = 0; const onRoad = new Set();
function lectern(b, kind) {
  const g = new T.Group(), inner = book({ w: 0.46, hh: b.hh, t: 0.4, c: b.c }, kind); inner.userData.turn = b.along === "z" ? 0 : b.p.z < 28 ? -Math.PI / 2 : Math.PI / 2; g.add(inner); flying = { g, inner, at: simT }; return g;
}
// the one that comes on foot from the keep, for a skill learned in a conversation: the traveller of the game (data/flows.js) with this book on
function carried(o, b) { const m = book({ w: 0.46, hh: b.hh, t: 0.4, c: b.c }).children[0]; for (const old of [...o.children]) if (old !== o.userData.hit) { old.traverse((x) => x.geometry?.dispose()); old.removeFromParent(); } o.add(m); onRoad.add({ o, m, y: b.hh / 2 }); }
// where a thing must be drawn, in its own frame, to stay NEAR metres from the eye
function away(o, k) { D.copy(o.position).sub(cam.position); const d = D.length(), push = Math.max(0, NEAR - d) * k; return (d > 0.01 ? D.multiplyScalar(push / d) : D.set(0, push, 0)).applyQuaternion(Q.copy(o.quaternion).invert()); }
const RISE = 0.9, FLY = 1.3; // (the seconds bookRises gives it)
export function skillsFrame() {
  const dt = Math.min(0.1, Math.max(0, simT - last)); last = simT; if (!any()) return;
  if (flying && !flying.g.parent && simT > flying.at + 0.2) { flying.inner.traverse((m) => m.geometry?.dispose()); flying = null; }
  if (flying) {
    const { g, inner, at } = flying, k = Math.min(1, Math.max(0, (simT - at - RISE) / FLY)), e = k * k * (3 - 2 * k); inner.rotation.set(0, e * (inner.userData.turn - (g.rotation.y % (2 * Math.PI)) + (g.rotation.y > 3 ? 2 * Math.PI : 0)), Math.sin(Math.PI * k) * 0.3);
    inner.position.copy(away(g, Math.min(1, (1 - k) * 4)));
  }
  for (const c of onRoad) { if (!c.o.parent) { onRoad.delete(c); continue; } c.m.position.copy(away(c.o, 1)); c.m.position.y += c.y; }
  // the view of the books stands a metre and a half from the orb, right behind it: it goes up out of the way, and comes down again
  const o = spells.orb, want = Math.hypot(o.position.x - cam.position.x, o.position.z - cam.position.z) < 2.6 && cam.position.y < 4.5 ? 1 : 0; lift += (want - lift) * (1 - Math.exp(-dt * 5)); o.position.y += lift * 1.7;
}
export function initSkills() {
  const geo = orbGeometry(), mat = new T.MeshBasicMaterial({ vertexColors: true }), orbs = [spells.orb, EXT.orb], own = orbs.map((o) => [o.geometry, o.material]); glowOf(mat, 1.35); let was = false;
  ST.listen.push(() => { const now = any(); if (now === was) return; was = now; LOOK.book = now ? lectern : null; LOOK.shelf = now ? shelved : null; LOOK.carried = now ? carried : null; orbs.forEach((o, i) => { [o.geometry, o.material] = now ? [geo, mat] : own[i]; }); drawBooks(); });
}
