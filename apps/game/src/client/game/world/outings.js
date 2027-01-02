import * as T from "three";
import { V, pick, rng } from "../engine/boot.js";
import { S, Vox, add, cam, h2, nearSolids, sh, solid, stone } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_FAM, NS_M } from "../engine/surfaces-nature.js";
import { SEATS } from "../actors/seats-list.js";
import { player } from "../actors/people.js";
import { mapOpen } from "../camera/views.js";
import { fiche, hereKey } from "../ui/info-sheet.js";
import { KINDS, flower, planted } from "./flowers.js";
import { PLACES } from "../ui/map.js";
import { addRules } from "../../ui/html.ts";
import { MH, groundAt, inWater, lineDist, mIdx, onTrail } from "./land.js";
import { L_, haloTex, src } from "./lights.js";
import { MORE } from "./more-hook.js";
import { landAt, showBanner } from "./places.js";
import { warm } from "./outings-sounds.js";
import { RL, reliefAt } from "./relief.js";
import { PIXFONT } from "./square.js";
import { posteLamp } from "./stations.js";
import { aloft, tipBox } from "./surroundings.js";

/* ---------- places made only to walk to, climb and play in (trials: hippodrome, grand-arbre, labyrinthe, epave, ruines, observatoire) ----------
   They say nothing of the server and count for nothing. What they share is here: the bay each one takes from the mountains, the way that leads
   to it, its sign, its lamps, its name when you arrive, its pin on the map, what E does there and what it keeps on this browser. */

/* --- the bay: a floor level with the kingdom's, and the rock around it stepped back so that it is a hollow, not a well. The range behind stays whole --- */
const LEDGE = [8, 14, 22, 30, 38, 46, 56, 64];
/* a hollow in the cut rock, lower than all there is around it, would keep who falls in (a jump gives 1.56 m, a step of rock is 2): each is filled to
   where it spills. cells: index -> [x, z]; wall(x, z): a cell one can't leave by, whatever its height */
export function fillHollows(cells, wall) {
  const spill = new Map(); for (const k of cells.keys()) if (MH[k]) spill.set(k, Infinity);
  const at = (x, z) => { const k = mIdx(x, z); return k < 0 || wall?.(x, z) ? Infinity : (spill.get(k) ?? MH[k]); };
  for (let again = true; again; ) { again = false; for (const [k, s] of spill) { const [x, z] = cells.get(k), n = Math.max(MH[k], Math.min(at(x - 4, z), at(x + 4, z), at(x, z - 4), at(x, z + 4))); if (n < s) { spill.set(k, n); again = true; } } }
  for (const [k, s] of spill) if (s < Infinity) MH[k] = s;
}
export function bay([x0, z0, x1, z1], inside) {
  const was = new Set(), R = LEDGE.length, H = 4;
  return {
    taken: (x, z) => was.has(mIdx(x, z)),
    carve() {
      const cells = []; for (let x = Math.floor(x0 / H) * H + 2; x < x1; x += H) for (let z = Math.floor(z0 / H) * H + 2; z < z1; z += H) if (inside(x, z)) cells.push([x, z]);
      const best = new Map(); for (const [x, z] of cells) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const k = mIdx(x + i * H, z + j * H), d = Math.round(Math.hypot(i, j)); if (k >= 0 && d <= R && d < (best.get(k)?.[0] ?? 99)) best.set(k, [d, x + i * H, z + j * H]); }
      for (const [k, [d, x, z]] of best) { if (!MH[k]) continue; if (!d) { was.add(k); MH[k] = 0; } else MH[k] = Math.max(4, Math.min(MH[k], LEDGE[d - 1] + 2 * Math.round(h2(x * 0.37, z * 0.61) * 3 - 1.5))); }
      fillHollows(new Map([...best].map(([k, [, x, z]]) => [k, [x, z]])));
    },
  };
}

/* --- one place --- */
// o: { id, name, at: [x, z], r: how near its name shows, box, and the hooks of MORE.lands }. offer(): what E does right here, { text, run } or null (secret: it finds something hidden, and is said in gold). step(dt, near)
const AWAY = 30, busy = () => S.tp || S.st || S.follow || S.intro || mapOpen();
export function outing(o) {
  const L = Object.assign(o, { left: -99, here: false, clock: 0, glow: null, near: null, d: 999 });
  L.line = () => { const q = L.offer && !busy() ? L.offer() : null; return q ? hereKey(q.key ?? "E", q.text, q.secret) : L.note?.() ?? null; };
  L.tick = (dt) => {
    if (!L.built) return; const p = player.position; L.clock += dt; L.d = Math.hypot(p.x - o.at[0], p.z - o.at[1]);
    const inIt = o.inside ? o.inside(p) : L.d < o.r;
    if (inIt && !busy()) { if (!L.here && L.clock - L.left > AWAY) showBanner("sub", { id: "outing-" + o.id, name: o.name, zone: landAt(p) }, true); L.here = true; L.left = L.clock; } else if (L.here && L.clock - L.left > 3) L.here = false;
    if (L.near) L.near.visible = Math.hypot(cam.position.x - o.at[0], cam.position.z - o.at[1]) < (o.seen ?? 130);
    if (L.glow) { L.glow.visible = L_.lamp > 0.02; L.glow.material.opacity = 0.9 * L_.lamp; }
    if (L.d < o.r + 50) warm(); L.step?.(dt, L.d < o.r + 50);
  };
  MORE.lands.push(L);
  addEventListener("keydown", (e) => { if (e.repeat || e.key.toLowerCase() !== "e" || !L.offer || busy()) return; const q = L.offer(); if (!q) return; e.stopImmediatePropagation(); q.run(); }, true);
  return L;
}
// What is drawn stops you, by itself: each box is remembered, and once the place stands those that nothing solid covers get a body of their own.
// Not the leaves, nor what soft() builds (a cloth in the wind, a flame), nor what is smaller than a hand's reach: under HELD in every direction
// it would only catch your feet (a step of 0.36 is climbed without a jump)
const HELD = 0.36, FLUSH = 0.12; let loose = 0;
export function soft(fn) { loose++; try { return fn(); } finally { loose--; } }
class Body extends Vox {
  box(...a) {
    const n = this.bx?.length ?? 0; super.box(...a); const leaf = loose || (NS_M && (NS_M.def === NS_FAM.leaf3 || NS_M.def === NS_FAM.leaf));
    for (let i = n; i < (this.bx?.length ?? 0); i++) if (leaf) this.bx[i].soft = true; else (this.held ??= []).push(this.bx[i]); return this;
  }
}
// boxes that continue each other along one axis become one
function joined(list, axis) {
  const rows = new Map(), [a, b] = [0, 1, 2].filter((k) => k !== axis), K = (q) => [q[a], q[a + 3], q[b], q[b + 3]].map((n) => Math.round(n * 200)).join();
  for (const q of list) { const k = K(q), r = rows.get(k); if (r) r.push(q); else rows.set(k, [q]); }
  return [...rows.values()].flatMap((r) => { r.sort((p, q) => p[axis] - q[axis]); const out = [r[0].slice(0, 6)]; for (const q of r.slice(1)) { const l = out[out.length - 1]; if (q[axis] <= l[axis + 3] + 0.03) l[axis + 3] = Math.max(l[axis + 3], q[axis + 3]); else out.push(q.slice(0, 6)); } return out; });
}
function* embody(...voxes) {
  let list = voxes.flatMap((v) => v.held ?? []).filter((q) => Math.max(q[3] - q[0], q[4] - q[1], q[5] - q[2]) >= HELD && q[4] - q[1] > 0.02 && q[4] > groundAt((q[0] + q[3]) / 2, (q[2] + q[5]) / 2, q[4]) + FLUSH);
  for (const axis of [1, 0, 2]) { yield; list = joined(list, axis); } const E = 0.04; let n = 0, read = 0;
  for (const q of list) { if (!(read++ % 50)) yield; if (!nearSolids((q[0] + q[3]) / 2, (q[2] + q[5]) / 2).some((s) => s[0] <= q[0] + E && s[1] <= q[1] + E && s[2] <= q[2] + E && s[3] >= q[3] - E && s[4] >= q[4] - E && s[5] >= q[5] - E)) { solid(q[0], q[1], q[2], q[3] - q[0], q[4] - q[1], q[5] - q[2]); n++; } }
  return n;
}
// it goes up: make(v, far, near) fills three Vox, what gives its outline, what casts no shadow, what is only drawn from near by
export function* raise(L, make) {
  L.lamps = []; L.cords = []; RL.scope = 0; try {
    const v = new Body(true), far = new Body(), near = new Body(), plants = new Vox(); plants.surf = plants.auto = false; plants.soft = true; L.v = v; L.plants = { v: plants, r: rng(L.id.length * 977 + 5) }; L.root = new T.Group(); L.root.name = "outing-" + L.id; L.near = new T.Group();
    yield* make(v, far, near) ?? []; L.root.add(v.build()); yield; L.root.add(far.build(false)); yield; L.near.add(near.build(false)); yield; if (plants.planted) L.near.add(plants.build(false)); L.root.add(L.near); add(L.root); yield* embody(v, far, near);
  } finally { RL.scope = null; }
  if (L.cords.length) L.near.add(cords(L.cords));
  if (L.lamps.length) { L.glow = new T.Points(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(L.lamps.flat(), 3)), new T.PointsMaterial({ map: haloTex, color: "#ffb45a", size: 4.2, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false })); L.glow.raycast = () => { /* the pointer goes through */ }; L.root.add(L.glow); }
  const pin = [L.name, V(L.at[0], groundAt(...L.at), L.at[1])]; pin.walk = true; PLACES.push(pin); L.built = true;
}
// a rope from a to b, straight between its two ends, or hanging by `sag` metres at its middle: real lengths, turned the way it goes
export function rope(L, a, b, { w = 0.07, sag = 0, col = "#b8a070" } = {}) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = sag ? Math.max(4, Math.round(l / 0.8)) : 1, at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) L.cords.push([at(i / n), at((i + 1) / n), w, col]); return at;
}
function cords(list) {
  const m = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial(), list.length), o = new T.Object3D(), c = new T.Color(); m.raycast = () => { /* the pointer goes through */ }; m.frustumCulled = false; m.castShadow = true;
  list.forEach(([a, b, w, col], i) => { o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); o.lookAt(...b); o.scale.set(w, w, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + w * 0.6); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(col)); }); aloft.push(m); return m;
}
// a lantern of iron and glass, its light in it, hung by a chain up to `top` (or standing, without). (x, z) its middle, y its foot
export function lantern(L, far, near, x, y, z, { top = null, i = 22, d = 11, on = "always", s = 1, col = "#ffb45a", glass = "#ffc46b" } = {}) {
  const w = 0.3 * s, h = 0.42 * s, iron = "#2b2b35", e = w / 2 + 0.05;
  far.box(x - w / 2, y + 0.07, z - w / 2, w, h, w, glass, on === "lamp" ? "lamp" : true); near.box(x - e - 0.04, y, z - e - 0.04, 2 * e + 0.08, 0.08, 2 * e + 0.08, iron).box(x - e - 0.04, y + 0.06 + h, z - e - 0.04, 2 * e + 0.08, 0.07, 2 * e + 0.08, iron).box(x - w / 3, y + 0.13 + h, z - w / 3, (2 * w) / 3, 0.1, (2 * w) / 3, "#3a3a44");
  for (const [a, b] of [[-e, -e], [e - 0.05, -e], [-e, e - 0.05], [e - 0.05, e - 0.05]]) near.box(x + a, y + 0.06, z + b, 0.05, h + 0.02, 0.05, iron);
  if (top !== null) near.box(x - 0.025, y + 0.2 + h, z - 0.025, 0.05, Math.max(0.05, top - y - 0.2 - h), 0.05, iron); light(L, x, y - 0.12, z, i, d, col, on);
}
// boards side by side, as a floor or a wall: [x, y, z, w, h, d] cut every `step` along `axis` (0 x, 1 y, 2 z), a hair of shadow between two
export function boards(v, [x, y, z, w, h, d], axis, step, cols, seed = 0) {
  const o = [x, y, z], s = [w, h, d], n = Math.max(1, Math.round(s[axis] / step)), q = s[axis] / n, was = v.auto; v.auto = false;
  surfAs(v, "wood", () => { for (let i = 0; i < n; i++) { const a = o.slice(), b = s.slice(); a[axis] += i * q; b[axis] = q - 0.015; v.box(...a, ...b, tone(mix(cols, i, seed), i, seed, 0.07)); } }); v.auto = was;
}

/* --- flowers: the castle court's own, shapes, colours and all (flowers.js). They nod in the wind and step aside from your legs; only from raise() --- */
const TUFTS = ["#356f38", "#2c6032", "#3a7a3c"];
/** One flower of that house's kind ("white", "red", "gold", "orange", "blue", "cream", "violet"), its foot at y. */
export function bloom(L, x, z, name, y = reliefAt(x, z)) { const { v, r } = L.plants, [kind, colours] = KINDS[name], c = pick(colours, r), up = { box: (a, b, ...q) => v.box(a, b + y, ...q) }; planted(v, x, z, () => flower(up, x, z, kind, c, r)); }
/** A low tuft of leaves. */
export function tuft(L, x, z, y = reliefAt(x, z), s = 1) { const { v, r } = L.plants, w = (0.34 + r() * 0.16) * s, h = (0.14 + r() * 0.12) * s; planted(v, x, z, () => v.box(x - w / 2, y, z - w / 2, w, h, w, pick(TUFTS, r))); }
/** A bed: tufts and flowers, one place every `step` metres wherever inside(x, z) gives the name of a flower ("" for a tuft alone). */
export function bed(L, [x0, z0, x1, z1], inside, { y, step = 0.42 } = {}) { const { r } = L.plants; for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) { const a = x + (r() - 0.5) * step * 0.7, b = z + (r() - 0.5) * step * 0.7, name = inside(a, b); if (name === null || name === undefined) continue; if (!name || r() < 0.35) tuft(L, a, b, y); if (name) bloom(L, a, b, name, y); } }

/* --- what they are made of --- */
export const EARTHS = ["#b59c6c", "#a98f60", "#bfa779"];
// a way of beaten earth along a line, on whatever height the land has; not over a trail that is there already
export function way(v, line, w = 1.3) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of line) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const auto = v.auto; v.auto = false;
  for (let x = Math.floor(x0 - 3); x <= x1 + 3; x++) for (let z = Math.floor(z0 - 3); z <= z1 + 3; z++) {
    const a = x + 0.5, b = z + 0.5; if (lineDist(line, a, b) > w + h2(x, z) * 0.35 || onTrail(a, b, -0.2) || inWater(a, b) || groundAt(a, b) !== reliefAt(a, b)) continue;
    v.top(x, reliefAt(a, b) + 0.03, z, 1, 1, EARTHS[Math.floor(h2(z, x) * 3)]);
  }
  v.auto = auto;
}
export const nearWay = (line, w = 2.6) => (x, z) => lineDist(line, x, z) < w;
// a lamp post like the kingdom's: its light, its halo
export function lamp(L, v, x, z, y = reliefAt(x, z)) { posteLamp((...a) => v.box(...a), x, y, z); solid(x, y, z, 0.25, 3.2, 0.25); light(L, x + 0.12, y + 2.9, z + 0.12, 24, 15); }
export function light(L, x, y, z, i = 24, d = 15, col = "#ffb45a", on = "lamp") { const s = src(V(x, y, z), col, i, d, null, on); if (on === "lamp") L.lamps.push([x, y, z]); return s; }
// words painted on a plank, in the game's own letters
export function painted(text, w, h, { ink = "#f3f0e7", bg = "#3a2a18", px = 32 } = {}) {
  const c = document.createElement("canvas"), tex = new T.CanvasTexture(c); c.width = Math.round(w * px); c.height = Math.round(h * px); tex.colorSpace = T.SRGBColorSpace; tex.magFilter = T.NearestFilter; tex.minFilter = T.LinearFilter; tex.generateMipmaps = false;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: tex })); m.raycast = () => { /* the pointer goes through */ };
  const paint = (t) => { const g = c.getContext("2d"), rows = [t].flat(); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; let s = Math.floor((c.height / rows.length) * 0.72); g.font = PIXFONT(s); const wide = Math.max(...rows.map((r) => g.measureText(r.toUpperCase()).width)); if (wide > c.width * 0.92) { s = Math.floor((s * c.width * 0.92) / wide); g.font = PIXFONT(s); } rows.forEach((r, i) => g.fillText(r.toUpperCase(), c.width / 2, ((i + 0.55) * c.height) / rows.length)); tex.needsUpdate = true; };
  let now = text; m.userData.say = (t) => { now = t; paint(t); }; paint(text); document.fonts?.load?.(PIXFONT(16)).then(() => paint(now), () => { /* the fallback font stays */ }); return m;
}
// a signpost of its own, one arm turned towards where it leads
export function sign(L, x, z, name, [tx, tz]) {
  const y = reliefAt(x, z), g = new T.Group(), v = new Vox(), a = Math.atan2(tz - z, tx - x); RL.scope = 0; // (its height is the land's already)
  L.root.add(((q) => (q.box(x - 0.14, y, z - 0.14, 0.28, 2.3, 0.28, "#4a2f18").box(x - 0.24, y, z - 0.24, 0.48, 0.25, 0.48, "#3a3a44").box(x - 0.2, y + 2.3, z - 0.2, 0.4, 0.12, 0.4, "#3a3a44"), q.build()))(new Vox())); solid(x - 0.14, y, z - 0.14, 0.28, 2.3, 0.28);
  v.box(-0.35, 0, -0.06, 3.35, 0.46, 0.12, "#3a2a18").box(3, 0.08, -0.06, 0.18, 0.3, 0.12, "#3a2a18").box(3.18, 0.16, -0.06, 0.16, 0.14, 0.12, "#3a2a18").box(-0.35, 0.4, -0.075, 3.35, 0.07, 0.15, "#8a6a3a").box(-0.35, -0.01, -0.075, 3.35, 0.07, 0.15, "#8a6a3a");
  g.add(v.build()); for (const f of [1, -1]) { const m = painted(name, 2.8, 0.32); m.position.set(1.56, 0.23, f * 0.068); m.rotation.y = f > 0 ? 0 : Math.PI; g.add(m); }
  g.position.set(x, y + 1.66, z); g.rotation.y = -a; L.root.add(g); tipBox(x - 0.5, y, z - 0.5, 1, 2.4, 1, () => fiche("Par ici", name)); RL.scope = null;
}
export const seat = (x, y, z, yaw, w) => SEATS.push({ x, y, z, yaw, w });
// a wall of courses, with its collision in one piece
export function wall(v, x, y, z, w, h, d, c, stand = true) { const a = v.auto; v.auto = false; stone(v, x, y, z, w, h, d, c); v.auto = a; if (stand) solid(x, y, z, w, h, d); }
export const mix = (list, a, b = 0) => list[Math.floor(h2(a, b) * list.length) % list.length], tone = (c, a, b = 0, k = 0.1) => sh(c, 1 - k + h2(a + 0.7, b - 3.1) * 2 * k);

// something carved: a grid of cubes of u metres filled where inside(x, y, z) says so (metres, from the middle of its foot), only the faces that show.
// colour(x, y, z, face up?) gives each cube its own. The thread is given back after each layer: a bird of 4 cm cubes is three million sums
export function* sculpt(v, [ox, oy, oz], u, [rx, ry, rz], inside, colour) {
  const I = Math.ceil(rx / u), J = Math.ceil(ry / u), K = Math.ceil(rz / u), W = 2 * I + 2, D = 2 * K + 2, on = new Uint8Array(W * D * (J + 2)), k = (i, j, l) => i + I + 1 + (l + K + 1) * W + (j + 1) * W * D;
  for (let j = 0; j < J; j++) { for (let i = -I; i < I; i++) for (let l = -K; l < K; l++) if (inside((i + 0.5) * u, (j + 0.5) * u, (l + 0.5) * u)) on[k(i, j, l)] = 1; yield; }
  for (let j = 0; j < J; j++) { soft(() => { for (let i = -I; i < I; i++) for (let l = -K; l < K; l++) { if (!on[k(i, j, l)]) continue; const f = (on[k(i + 1, j, l)] ? 0 : 1) | (on[k(i - 1, j, l)] ? 0 : 2) | (on[k(i, j + 1, l)] ? 0 : 4) | (on[k(i, j - 1, l)] ? 0 : 8) | (on[k(i, j, l + 1)] ? 0 : 16) | (on[k(i, j, l - 1)] ? 0 : 32); if (f) v.box(ox + i * u, oy + j * u, oz + l * u, u, u, u, colour((i + 0.5) * u, (j + 0.5) * u, (l + 0.5) * u, !!(f & 4)), false, f); } }); yield; }
}
// inside an egg of radii (a, b, c) around (x0, y0, z0)
export const egg = (x0, y0, z0, a, b, c) => (x, y, z) => ((x - x0) / a) ** 2 + ((y - y0) / b) ** 2 + ((z - z0) / c) ** 2 < 1;
// how near a line from p to q, over its thickness there (w0 at p, w1 at q): inside under 1
export const limb = (p, q, w0, w1 = w0) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; return (x, y, z) => { const t = Math.max(0, Math.min(1, ((x - p[0]) * d[0] + (y - p[1]) * d[1] + (z - p[2]) * d[2]) / l)); return Math.hypot(x - p[0] - d[0] * t, y - p[1] - d[1] * t, z - p[2] - d[2] * t) < w0 + (w1 - w0) * t; }; };

/* --- what is kept on this browser: best times, what was found --- */
const KEY = "a9-outings"; let book = null;
export function kept(name) { if (!book) { try { book = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { book = {}; } } return (book[name] ??= {}); }
export function keep() { try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* no room: it is kept for this visit */ } }

/* --- the slip of paper at the top of the screen while something is going on (a race, a run) --- */
let slip = null;
export function hud(rows) {
  if (!slip) { if (!rows) return; addRules(`#outing{position:fixed;left:50%;top:16px;transform:translateX(-50%);display:none;gap:22px;padding:9px 20px 8px;background:#f3f0e7;color:#26221d;border:2px solid #16161c;box-shadow:4px 4px 0 #0a0a0d80;font:700 20px/1.15 "Silkscreen",monospace;text-transform:uppercase;white-space:nowrap;pointer-events:none;z-index:6}#outing span{display:block;text-align:center}#outing small{display:block;font:400 11px/1.3 "Silkscreen",monospace;color:#5a2a22}`); slip = document.createElement("div"); slip.id = "outing"; document.body.append(slip); }
  slip.style.display = rows ? "flex" : "none"; if (rows) L_put(rows);
}
const L_put = (rows) => { rows.forEach(([k, t], i) => { let e = slip.children[i]; if (!e) { e = document.createElement("span"); e.append(document.createElement("small"), document.createTextNode("")); slip.append(e); } if (e.firstChild.textContent !== k) e.firstChild.textContent = k; if (e.lastChild.nodeValue !== t) e.lastChild.nodeValue = t; }); while (slip.children.length > rows.length) slip.lastChild.remove(); };
export const seconds = (t) => `${t.toFixed(1).replace(".", ",")} s`;
