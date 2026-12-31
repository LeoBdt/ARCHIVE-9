import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { h2, sh, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_FAM, NS_M, set_NS_M } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { CELL, COLS, COURT, ENTRY, FOX, MX0, MZ0, ROWS, inCourt, isGap, isOpen, middle, route } from "./maze-plan.js";
import { bay, hud, keep, kept, lamp, light, mix, nearWay, outing, painted, raise, seconds, sign, tone, wall, way } from "./outings.js";
import { tipBox } from "./surroundings.js";

/* ---------- the hedge maze (a trial: trial/trials/labyrinthe.ts) ----------
   West of the south road, behind a cleft in the rock: hedges 1.6 thick and 3.2 high (the camera takes them for walls), a court in the middle with a
   small tower. Its bell lights the way out. The plan is in maze-plan.js. */
const X1 = MX0 + COLS * CELL, Z1 = MZ0 + ROWS * CELL, TH = 1.6, H = 3.2, WAY = [[-4.6, 181], [-12, 186], [-22, 193.4], [-34, 199], [-41, 200]];
const TX = MX0 + (COURT[0] + 1) * CELL, TZ = MZ0 + COURT[1] * CELL + 2.3, UP = 5.2; // the tower, on the north side of its court
const BAY = bay([-88, 180, 0, 224], (x, z) => (x > MX0 - 2 && x < X1 + 8 && z > MZ0 - 6 && z < 224) || nearWay(WAY, 5)(x, z));
const L = outing({
  id: "labyrinthe", name: "Le labyrinthe de haies", at: [-62, 208], r: 27, box: [-90, 176, 0, 226], flat: [[-86, 190, -30, 224]], carve: BAY.carve, taken: BAY.taken,
  felled: (x, z) => nearWay(WAY, 4)(x, z) || (x > MX0 - 3 && x < X1 + 6 && z > MZ0 - 3), inside: (p) => p.x > MX0 && p.x < X1 + 3 && p.z > MZ0 - 3 && p.z < Z1,
  under: (p) => (p.y > 0.4 && Math.hypot(p.x - TX, p.z - TZ) < 12 ? "wood" : p.x > MX0 && p.x < X1 && p.z > MZ0 ? "stone" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const FOXY = { name: "Le renard de pierre", at: { x: middle(...FOX)[0] - 0.4, y: 0, z: middle(...FOX)[1] + 0.3 }, r: 2, hint: "Dans le coin le plus loin de l'entrée", text: () => "Un renard de pierre, couché au bout du chemin. On dit qu'il connaît le raccourci et qu'il ne le dira pas." };
const GREEN = ["#2f6b34", "#356f38", "#2a6231"], leaf = (fn) => { const was = NS_M; set_NS_M({ def: NS_FAM.leaf3 }); try { fn(); } finally { set_NS_M(was); } };

export function init() {
  raise(L, (v, far, near) => { floor(v, near); leaf(() => hedges(v, far, near)); tower(v, far, near); court(v, far, near); approach(v, far); });
  sign(L, -7.4, 178.6, "Le labyrinthe", [-22, 190]); lights();
  camVolume({ name: "maze", in: (p) => p.y < 2.4 && p.x > MX0 && p.x < X1 - 0.5 && p.z > MZ0 && p.z < Z1, dist: 5.5, pitch: [0.1, 0.3] });
  L.offer = () => { const p = player.position; return p.y > UP - 0.6 && Math.hypot(p.x - TX, p.z - TZ) < 2.4 ? { text: "sonner la cloche, elle montre la sortie", run: ring } : !kept("maze").fox && Math.hypot(p.x - FOXY.at.x, p.z - FOXY.at.z) < FOXY.r ? { text: "caresser le renard", run: pat } : null; };
  L.note = () => (said > 0 ? FOXY.text() : null); L.step = step;
}

/* --- the ground: pale gravel between dark kerbs of earth --- */
function floor(v, near) {
  v.auto = false; for (let x = MX0; x < X1; x++) for (let z = MZ0; z < Z1; z++) v.top(x, 0.03, z, 1, 1, mix(["#cdbf9d", "#c4b592", "#d5c8a8"], x, z)); v.auto = true;
  for (let i = 0; i < 260; i++) near.box(MX0 + h2(i, 1) * 40, 0.03, MZ0 + h2(i, 2) * 28, 0.12, 0.05, 0.12, mix(["#a89a7a", "#e2d8bc", "#8d8168"], i));
}
/* --- the hedges: one body each, tufts on it, a trimmed top; balls and points at the crossings --- */
function hedge(v, near, x, z, w, d, gap) {
  const g = mix(GREEN, x * 3.1, z), a = v.auto; v.auto = false;
  v.box(x, 0, z, w, H - 0.3, d, tone(g, x, z, 0.06)).box(x + 0.1, H - 0.3, z + 0.1, w - 0.2, 0.3, d - 0.2, sh(g, 1.2)); v.auto = a;
  const n = Math.round(Math.max(w, d) * 2.4); for (let i = 0; i < n; i++) { const along = w > d, s = 0.35 + h2(i, x + z) * 0.45, t = h2(i + 0.3, z - x), side = i % 2, y = 0.1 + h2(z, i + x) * (H - 0.9); near.box(along ? x + t * (w - s) : side ? x + w - 0.04 : x - 0.1, y, along ? (side ? z + d - 0.04 : z - 0.1) : z + t * (d - s), along ? s : 0.14, s * 0.8, along ? 0.14 : s, tone(g, i, x, 0.2)); if (h2(i, z) > (gap ? 0.35 : 0.9)) near.box(along ? x + t * (w - 0.2) : side ? x + w + 0.08 : x - 0.2, y + 0.2, along ? (side ? z + d + 0.08 : z - 0.2) : z + t * (d - 0.2), 0.16, 0.16, 0.16, "#f3f0e7"); }
  if (!gap) solid(x, 0, z, w, H, d);
}
function hedges(v, far, near) {
  const h = TH / 2, end = (c, r) => c < 0 || r < 0 || c >= COLS || r >= ROWS;
  const shut = (a, b) => (end(...a) || end(...b) ? !(a[0] === ENTRY[0] && a[1] === ENTRY[1] && b[0] === COLS) : !isOpen(a, b));
  // walls along x (between two rows) and along z (between two columns), in runs as long as they go
  for (let r = 0; r <= ROWS; r++) for (let c = 0, from = null; c <= COLS; c++) { const s = c < COLS && shut([c, Math.min(r, ROWS - 1)], [c, r === ROWS ? ROWS : r - 1]); if (s && from === null) from = c; if (!s && from !== null) { hedge(v, near, MX0 + from * CELL - h, MZ0 + r * CELL - h, (c - from) * CELL + TH, TH); from = null; } }
  for (let c = 0; c <= COLS; c++) for (let r = 0, from = null; r <= ROWS; r++) {
    const a = [Math.min(c, COLS - 1), r], b = [c === COLS ? COLS : c - 1, r], gap = r < ROWS && c > 0 && c < COLS && isGap(a, b), s = r < ROWS && !gap && shut(a, b); if (gap) hedge(v, near, MX0 + c * CELL - h + 0.03, MZ0 + r * CELL + h, TH - 0.06, CELL - TH, true);
    if (s && from === null) from = r; if (!s && from !== null) { // (2 cm off the others' planes)
      hedge(v, near, MX0 + c * CELL - h + 0.02, MZ0 + from * CELL - h + 0.02, TH - 0.04, (r - from) * CELL + TH - 0.04); from = null; } }
  for (let c = 0; c <= COLS; c++) for (let r = 0; r <= ROWS; r++) { const k = h2(c * 3 + 1, r * 5 + 2), x = MX0 + c * CELL, z = MZ0 + r * CELL; if (inCourt(c, r) && inCourt(c - 1, r - 1)) continue; if (k < 0.6) continue; const g = mix(GREEN, c, r); if (k < 0.8) for (const [y, w] of [[0, 0.7], [0.3, 1.15], [0.65, 1.3], [1.05, 1.05], [1.4, 0.6]]) far.box(x - w / 2, H + y, z - w / 2, w, 0.4, w, sh(g, 1 + y * 0.12)); else for (let i = 0; i < 6; i++) { const w = 1.3 - i * 0.2; far.box(x - w / 2, H + i * 0.42, z - w / 2, w, 0.43, w, sh(g, 0.96 + i * 0.05)); } }
}

/* --- the tower: four posts, a straight flight from the south end of the court, a green roof, a bell --- */
function tower(v, far, near) {
  const w = 1.7, W = ["#8a6a45", "#7d5e3b"], ST = 15, z0 = TZ + w;
  for (const [a, b] of [[-w, -w], [w - 0.3, -w], [-w, w - 0.3], [w - 0.3, w - 0.3]]) { v.box(TX + a, 0, TZ + b, 0.3, UP + 3, 0.3, "#5a3a1e").box(TX + a - 0.12, 0, TZ + b - 0.12, 0.54, 0.5, 0.54, "#8d8d98"); }
  v.auto = false; surfAs(v, "wood", () => { for (let i = 0; i < 7; i++) v.box(TX - w + i * 0.486, UP - 0.22, TZ - w, 0.47, 0.22, 2 * w, tone(W[i % 2], i, 1)); }); v.auto = true; solid(TX - w, UP - 0.3, TZ - w, 2 * w, 0.3, 2 * w);
  for (let i = 0; i < ST; i++) { const y = UP - (i + 1) * (UP / (ST + 1)), z = z0 + i * 0.5; v.auto = false; surfAs(v, "wood", () => v.box(TX - 0.8, y - 0.16, z, 1.6, 0.16, 0.56, tone(W[i % 2], i, 3))); v.auto = true; solid(TX - 0.8, y - 0.34, z, 1.6, 0.34, 0.52); for (const s of [-1, 1]) near.box(TX + s * 0.8 - 0.05, y - 0.35, z, 0.1, 0.35, 0.56, "#5a3a1e"); if (i % 3 === 0) for (const s of [-1, 1]) near.box(TX + s * 0.8 - 0.05, y, z + 0.2, 0.1, 1, 0.1, "#5a3a1e"); for (const s of [-1, 1]) near.box(TX + s * 0.8 - 0.06, y + 0.95, z - 0.04, 0.12, 0.09, 0.6, "#a8875a"); }
  for (const [x, z, a, b] of [[-w, -w, 2 * w, 0.12], [-w, -w, 0.12, 2 * w], [w - 0.12, -w, 0.12, 2 * w], [-w, w - 0.12, w - 0.85, 0.12], [0.85, w - 0.12, w - 0.85, 0.12]]) { v.auto = false; v.box(TX + x, UP + 0.95, TZ + z, a, 0.12, b, "#a8875a").box(TX + x, UP + 0.45, TZ + z, a, 0.1, b, "#7a5a3a"); v.auto = true; solid(TX + x, UP, TZ + z, a, 1.1, b); }
  v.auto = false; surfAs(v, "slate", () => { for (let k = 0; k < 7; k++) { const q = 2.4 - k * 0.34; v.box(TX - q, UP + 3 + k * 0.42, TZ - q, 2 * q, 0.44, 2 * q, k % 2 ? "#2f7a6a" : "#2a6e60"); } }); v.box(TX - 0.06, UP + 5.9, TZ - 0.06, 0.12, 1.6, 0.12, "#d9b84a").box(TX - 0.22, UP + 7.4, TZ - 0.22, 0.44, 0.44, 0.44, "#f5d76e"); surfAs(v, "cloth", () => { for (let i = 0; i < 4; i++) v.box(TX + 0.06 + i * 0.35, UP + 6.5 + i * 0.09, TZ - 0.04, 0.36, 0.8 - i * 0.18, 0.08, i % 2 ? "#b3202f" : "#c8303c"); }); v.auto = true;
  far.box(TX - 1.3, UP + 2.2, TZ - 1.3, 0.4, 0.5, 0.4, "#ffc46b", "lamp"); light(L, TX - 1.1, UP + 2.3, TZ - 1.1, 26, 16);
}
function court(v, far, near) {
  // benches of stone, four beds, urns: a garden for the one who got there
  const [x0, z0] = [MX0 + COURT[0] * CELL + 0.8, MZ0 + COURT[1] * CELL + 0.8], x1 = x0 + 6.4, z1 = z0 + 10.4;
  for (const [x, z] of [[x0 + 0.2, z1 - 1.3], [x1 - 1.3, z1 - 1.3], [x0 + 0.2, z1 - 2.9], [x1 - 1.3, z1 - 2.9]]) { v.box(x, 0, z, 1.1, 0.6, 1.1, "#8d8d98").box(x + 0.1, 0.6, z + 0.1, 0.9, 0.16, 0.9, "#9a9aa6"); leaf(() => near.box(x + 0.15, 0.74, z + 0.15, 0.8, 0.5, 0.8, "#3a7a3c")); for (let i = 0; i < 10; i++) near.box(x + 0.1 + h2(i, x) * 0.8, 1.1 + h2(i, z) * 0.3, z + 0.1 + h2(z, i) * 0.8, 0.2, 0.18, 0.2, mix(["#e05a6a", "#f5d76e", "#f3f0e7"], i, x)); }
  // the fox, asleep in his corner
  const { x, z } = FOXY.at, c = "#8a8f9c", d = "#767b88"; wall(v, x - 0.9, 0, z - 0.6, 1.9, 0.4, 1.2, "#6b6b75"); v.auto = false; v.box(x - 0.7, 0.4, z - 0.35, 1.1, 0.5, 0.75, c).box(x + 0.25, 0.4, z - 0.05, 0.5, 0.45, 0.5, c).box(x + 0.68, 0.42, z + 0.08, 0.2, 0.2, 0.24, d).box(x + 0.32, 0.85, z - 0.02, 0.14, 0.2, 0.12, d).box(x + 0.32, 0.85, z + 0.32, 0.14, 0.2, 0.12, d).box(x - 0.6, 0.4, z + 0.35, 1, 0.3, 0.3, d).box(x + 0.3, 0.4, z + 0.42, 0.3, 0.24, 0.24, "#b9bdc8"); v.auto = true;
  light(L, x, 1.8, z, 9, 6, "#9fd8ff"); for (let i = 0; i < 7; i++) far.box(x - 1.2 + h2(i, 3) * 2.6, 0.03, z - 1 + h2(i, 5) * 2, 0.14, 0.14 + h2(i, 6) * 0.12, 0.14, "#8fd8ff", true);
  for (const [cc, rr] of [[0, 0], [2, 1], [1, 5], [3, 6], [7, 5], [9, 6], [7, 0], [9, 3]]) { const [a, b] = middle(cc, rr); far.box(a - 1.12, 1.9, b - 0.18, 0.34, 0.46, 0.34, "#ffc46b", "lamp"); near.box(a - 1.18, 2.36, b - 0.24, 0.46, 0.1, 0.46, "#2b2b35").box(a - 1.3, 2.46, b - 0.05, 0.5, 0.08, 0.1, "#2b2b35"); light(L, a - 0.7, 2.1, b, 15, 9); }
}
/* --- the cleft from the road, and the arch of stone at the mouth --- */
function approach(v, far) {
  way(v, WAY, 1.6); for (const [x, z] of [[-14.6, 190.4], [-26, 192.6], [-35.4, 202.6], [-35.4, 196.8]]) lamp(L, v, x, z);
  const x = X1 + 0.9, z = middle(...ENTRY)[1]; for (const s of [-1, 1]) { const a = z + s * 1.9 - 0.6; wall(v, x, 0, a, 1.2, 4.2, 1.2, "#7d7d8c"); v.auto = false; v.box(x - 0.15, 0, a - 0.15, 1.5, 0.5, 1.5, "#6b6b75").box(x - 0.15, 4.2, a - 0.15, 1.5, 0.3, 1.5, "#9a9aa6").box(x + 0.25, 4.5, a + 0.25, 0.7, 0.7, 0.7, "#8d8d98").box(x + 0.1, 5.2, a + 0.1, 1, 0.22, 1, "#9a9aa6"); v.auto = true; }
  v.auto = false; v.box(x + 0.15, 4.2, z - 1.4, 0.9, 0.8, 2.8, "#7d7d8c").box(x + 0.05, 5, z - 1.5, 1.1, 0.25, 3, "#9a9aa6"); v.auto = true; const m = painted("Le labyrinthe", 3, 0.6); m.position.set(x + 1.08, 4.6, z); m.rotation.y = Math.PI / 2; L.root.add(m);
  far.box(TX - 0.03, UP + 2.5, TZ - 0.03, 0.06, 0.5, 0.06, "#2b2b35"); for (const [y, w] of [[2.3, 0.3], [2.05, 0.44], [1.85, 0.56]]) far.box(TX - w / 2, UP + y, TZ - w / 2, w, 0.26, w, "#e0b83a");
  tipBox(TX - 1.5, UP, TZ - 1.5, 3, 3, 3, () => fiche("La tour du labyrinthe", "Sonne la cloche : les lumières te ramènent dehors."));
}

/* --- the way out: a string of small lights over the path, for a minute and a half; the time you took to reach the middle --- */
const N = 120, OUT = 90; let trail = null, points = [], shown = 0, said = 0, clock = null, praise = 0;
function lights() {
  trail = new T.InstancedMesh(new T.BoxGeometry(0.26, 0.26, 0.26), new T.MeshBasicMaterial({ color: "#ffe27a" }), N); trail.frustumCulled = false; trail.visible = false; trail.raycast = () => { /* the pointer goes through */ }; L.root.add(trail);
  const p = [[TX, TZ + 9], ...route([4, 3], ENTRY).map((c) => middle(...c)), [X1 + 3, middle(...ENTRY)[1]]]; let left = 0; for (let i = 0; i < p.length - 1; i++) { const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); for (let s = left; s < l; s += 1.3) points.push([p[i][0] + ((p[i + 1][0] - p[i][0]) * s) / l, p[i][1] + ((p[i + 1][1] - p[i][1]) * s) / l]); left = 0; } if (points.length > N) points = points.filter((_, i) => i % 2 === 0); trail.count = Math.min(N, points.length);
}
function ring() {
  snd("bell_4", V(TX, UP + 2, TZ), 0.8); shown = OUT; burst(V(TX, UP + 2.4, TZ), "#f5d76e", 14, 3); if (clock === null) return; const k = kept("maze"), was = k.best; if (!was || clock < was) { k.best = +clock.toFixed(1); keep(); } praise = 6; hud([["Le milieu", seconds(clock)], ...(was ? [["Ton meilleur", seconds(Math.min(was, clock))]] : [])]); clock = null;
}
function pat() { kept("maze").fox = true; keep(); said = 8; snd("zn_chime", null, 0.5); burst(V(FOXY.at.x, 1.2, FOXY.at.z), "#9fd8ff", 16, 2.4); }
const M4 = new T.Matrix4();
function step(dt) {
  const p = player.position, inside = p.x > MX0 && p.x < X1 && p.z > MZ0 && p.z < Z1; if (said > 0) said -= dt;
  if (praise > 0 && (praise -= dt) <= 0) hud(null); if (!inside) clock = p.x > X1 && L.d < 40 ? 0 : null; else if (clock !== null) clock += dt; // the clock runs from the arch
  if (shown > 0) { shown -= dt; const t = REDUCED ? 0 : simT; trail.visible = true; for (let i = 0; i < trail.count; i++) { const w = Math.max(0, Math.sin(t * 3 - i * 0.5)) * 0.8 + 0.7, k = Math.min(1, shown, (OUT - shown) * 8 - i * 0.12) * w; M4.makeScale(Math.max(0, k), Math.max(0, k), Math.max(0, k)).setPosition(points[i][0], (i % 2 ? 1.2 : 3.9) + Math.sin(t * 2 + i) * 0.12, points[i][1]); trail.setMatrixAt(i, M4); } trail.instanceMatrix.needsUpdate = true; } else trail.visible = false;
}
