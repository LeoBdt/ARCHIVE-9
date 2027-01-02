import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { Vox, h2, pixTex, sh, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_FAM, NS_M, set_NS_M } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { glowOf } from "../look/wear.js";
import { fiche } from "../ui/info-sheet.js";
import { L_, haloTex } from "./lights.js";
import { CELL, COLS, COURT, ENTRY, FOX, MX0, MZ0, ROWS, inCourt, isGap, isOpen, middle, route } from "./maze-plan.js";
import { bay, bed, bloom, boards, egg, hud, keep, kept, lamp, lantern, light, limb, mix, nearWay, outing, painted, raise, rope as cord, sculpt, seat, seconds, sign, soft, tone, wall, way } from "./outings.js";
import { Glow } from "./outings-finish.js";
import { play } from "./outings-sounds.js";
import { tipBox } from "./surroundings.js";

/* ---------- the hedge maze (a trial: trial/trials/labyrinthe.ts) ----------
   West of the south road, behind a cleft in the rock: hedges 1.6 thick and 3.2 high (the camera takes them for walls), a court in the middle under
   a hut on posts. Its bell lights the way out. The plan is in maze-plan.js. */
const X1 = MX0 + COLS * CELL, Z1 = MZ0 + ROWS * CELL, TH = 1.6, H = 3.2, WAY = [[-4.6, 181], [-12, 186], [-22, 193.4], [-34, 199], [-41, 200]];
// the hut stands over the court, its posts in the hedges around: 7.2 by 7.5. Its stair keeps to the south end, two flights of eight steps of 0.33 (0.36 is
// climbed without a jump), so that both ways into the court, in its middle row, stay clear
const TX = MX0 + (COURT[0] + 1) * CELL, [HZ0, HZ1] = [202.4, 209.9], TZ = (HZ0 + HZ1) / 2, HW = 3.6, RISE = 0.33, UP = RISE * 16, EAVE = 3.5;
const BAY = bay([-88, 180, 0, 224], (x, z) => (x > MX0 - 2 && x < X1 + 8 && z > MZ0 - 6 && z < 224) || nearWay(WAY, 5)(x, z));
const L = outing({
  id: "labyrinthe", name: "Le labyrinthe de haies", at: [-62, 208], r: 27, box: [-90, 176, 0, 226], flat: [[-86, 190, -30, 224]], carve: BAY.carve, taken: BAY.taken,
  felled: (x, z) => nearWay(WAY, 4)(x, z) || (x > MX0 - 3 && x < X1 + 6 && z > MZ0 - 3), inside: (p) => p.x > MX0 && p.x < X1 + 3 && p.z > MZ0 - 3 && p.z < Z1,
  under: (p) => (p.y > 0.2 && Math.abs(p.x - TX) < 4 && p.z > HZ0 && p.z < 214 ? "wood" : p.x > MX0 && p.x < X1 && p.z > MZ0 ? "stone" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const FOXY = { name: "Le renard de pierre", at: { x: middle(...FOX)[0] - 0.4, y: 0, z: middle(...FOX)[1] + 0.3 }, r: 2, hint: "Dans le coin le plus loin de l'entrée", text: () => "Un renard de pierre, couché au bout du chemin. On dit qu'il connaît le raccourci et qu'il ne le dira pas." };
const GREEN = ["#2f6b34", "#356f38", "#2a6231"], leaf = (fn) => { const was = NS_M; set_NS_M({ def: NS_FAM.leaf3 }); try { fn(); } finally { set_NS_M(was); } };

export function* init() {
  yield* raise(L, function* (v, far, near) { floor(v, near); yield; leaf(() => hedges(v, far, near)); yield; hut(v, far, near); yield; yield* court(v, far, near); yield; yield* enclosure(v, far, near); yield; approach(v); yield; crooks(near); yield; });
  yield; sign(L, -7.4, 178.6, "Le labyrinthe", [-22, 190]); yield; lights(); yield;
  alley = camVolume({ name: "maze", in: (p) => p.y < 2.4 && p.x > MX0 && p.x < X1 - 0.5 && p.z > MZ0 && p.z < Z1, dist: 5.5, pitch: LOW.slice() });
  camVolume({ name: "mazehut", in: (p) => p.y > UP - 0.4 && Math.abs(p.x - TX) < HW + 0.3 && p.z > HZ0 && p.z < HZ1, dist: 7, pitch: [0.06, 0.2] }); // (under the eaves: 7 m at 0.2 is 1.4 over your head's 1.5, and they are at 3.5)
  L.offer = () => { const p = player.position; if (p.y > UP - 0.6 && Math.hypot(p.x - TX, p.z - TZ) < 2.4) return shown > 0.5 ? { text: "éteindre les lumières du chemin", run: dim } : { text: "sonner la cloche, elle montre la sortie", run: ring };
    return !kept("maze").fox && Math.hypot(p.x - FOXY.at.x, p.z - FOXY.at.z) < FOXY.r ? { text: "caresser le renard", run: pat, secret: true } : null; };
  L.note = () => (said > 0 ? FOXY.text() : null); L.step = step;
}

/* --- the ground: pale gravel between dark kerbs of earth --- */
function floor(v, near) {
  v.auto = false; for (let x = MX0; x < X1; x++) for (let z = MZ0; z < Z1; z++) v.top(x, 0.03, z, 1, 1, mix(["#cdbf9d", "#c4b592", "#d5c8a8"], x, z)); v.auto = true;
  for (let i = 0; i < 260; i++) near.box(MX0 + h2(i, 1) * 40, 0.03, MZ0 + h2(i, 2) * 28, 0.12, 0.05, 0.12, mix(["#a89a7a", "#e2d8bc", "#8d8168"], i));
}
/* --- the hedges: one body each, tufts on it, a trimmed top; balls and points at the crossings --- */
const laid = []; // where each stands: the plan carved on the hut's table
function hedge(v, near, x, z, w, d, gap) {
  laid.push([x, z, w, d]); if (gap) return arch(v, near, x, z, w, d);
  const g = mix(GREEN, x * 3.1, z), a = v.auto; v.auto = false;
  v.box(x, 0, z, w, H - 0.3, d, tone(g, x, z, 0.06)).box(x + 0.1, H - 0.3, z + 0.1, w - 0.2, 0.3, d - 0.2, sh(g, 1.2)); v.auto = a;
  const n = Math.round(Math.max(w, d) * 2.4); for (let i = 0; i < n; i++) { const along = w > d, s = 0.35 + h2(i, x + z) * 0.45, t = h2(i + 0.3, z - x), side = i % 2, y = 0.1 + h2(z, i + x) * (H - 0.9); near.box(along ? x + t * (w - s) : side ? x + w - 0.04 : x - 0.1, y, along ? (side ? z + d - 0.04 : z - 0.1) : z + t * (d - s), along ? s : 0.14, s * 0.8, along ? 0.14 : s, tone(g, i, x, 0.2)); if (h2(i, z) > 0.9) near.box(along ? x + t * (w - 0.2) : side ? x + w - 0.02 : x - 0.14, y + 0.2, along ? (side ? z + d - 0.02 : z - 0.14) : z + t * (d - 0.2), 0.16, 0.16, 0.16, "#f3f0e7"); }
  solid(x, 0, z, w, H, d);
}
// the shortcut: a low way cut through the hedge, behind a curtain of ivy in flower. What is closed over it stops you, the ivy gives way
function arch(v, near, x, z, w, d) {
  const g = mix(GREEN, x, z), y = 2.1; v.auto = false; v.box(x, y, z, w, H - 0.3 - y, d, g).box(x + 0.1, H - 0.3, z + 0.1, w - 0.2, 0.3, d - 0.2, sh(g, 1.2)); v.auto = true; solid(x, y, z, w, H - y, d);
  soft(() => { for (const e of [x - 0.06, x + w - 0.04]) for (let i = 0; i < 11; i++) { const l = 1.45 + h2(i, e) * 0.55, t = z + 0.02 + i * 0.216; near.box(e + (i % 2) * 0.05, y - l, t, 0.1, l + 0.2, 0.2, tone(g, i, e, 0.22)); for (let k = 0; k < 3; k++) if (h2(i * 3 + k, e) > 0.3) near.box(e - 0.05 + (e > x ? 0.08 : 0), y - l + h2(k, i) * l, t + 0.02, 0.12, 0.13, 0.12, "#f3f0e7"); } });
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
  for (let c = 0; c <= COLS; c++) for (let r = 0; r <= ROWS; r++) { const k = h2(c * 3 + 1, r * 5 + 2), x = MX0 + c * CELL, z = MZ0 + r * CELL; if (inCourt(c, r) && inCourt(c - 1, r - 1)) continue; if (k < 0.6 || c === 0 || r === 0 || c === COLS || r === ROWS) continue; const g = mix(GREEN, c, r); if (k < 0.8) for (const [y, w] of [[0, 0.7], [0.3, 1.15], [0.65, 1.3], [1.05, 1.05], [1.4, 0.6]]) far.box(x - w / 2, H + y, z - w / 2, w, 0.4, w, sh(g, 1 + y * 0.12)); else for (let i = 0; i < 6; i++) { const w = 1.3 - i * 0.2; far.box(x - w / 2, H + i * 0.42, z - w / 2, w, 0.43, w, sh(g, 0.96 + i * 0.05)); } }
}

/* --- the enclosure: the outer hedge stands on a kerb of stone, thicker every cell where it is clipped as a pillar, a ball or a point on each, a lip all
   along its top; at its foot, outside, a bed of flowers that keeps the neighbours' lawn off it --- */
const TRIM = ["#34753a", "#3c8042", "#2f6b34"], EDGE = TH / 2;
function* enclosure(v, far, near) {
  const ez = middle(...ENTRY)[1], gate = (x, z) => x > X1 - 1 && Math.abs(z - ez) < CELL / 2 + 0.3;
  // (a pillar swells outwards only: inside, the alley keeps its width)
  const swell = (n, lo, hi) => (n === lo ? -1 : n === hi ? 1 : 0), pillar = (x0, z0, corner) => { const w = corner ? 2.2 : 2.06, k = w / 2 - EDGE, x = x0 + swell(x0, MX0, X1) * k, z = z0 + swell(z0, MZ0, Z1) * k, g = tone(TRIM[2], x, z, 0.05); leaf(() => { v.box(x - w / 2, 0.3, z - w / 2, w, H - 0.1, w, g).box(x - w / 2 - 0.1, H + 0.2, z - w / 2 - 0.1, w + 0.2, 0.3, w + 0.2, TRIM[1]);
      if (corner) { far.box(x - 0.8, H + 0.5, z - 0.8, 1.6, 0.4, 1.6, TRIM[0]); for (let i = 0; i < 7; i++) { const q = 1.5 - i * 0.2; far.box(x - q / 2, H + 0.9 + i * 0.4, z - q / 2, q, 0.41, q, sh(TRIM[2], 0.96 + i * 0.05)); } } else for (const [y, q] of [[0, 0.7], [0.3, 1.15], [0.65, 1.3], [1.05, 1.05], [1.4, 0.6]]) far.box(x - q / 2, H + 0.5 + y, z - q / 2, q, 0.4, q, sh(TRIM[0], 0.94 + y * 0.14));
      for (let i = 0; i < 12; i++) { const s = 0.3 + h2(i, x) * 0.35, t = (h2(z, i) - 0.5) * (w - s), y = 0.5 + h2(i, z) * (H - 1), f = i % 4; near.box(f < 2 ? x + t - s / 2 : f === 2 ? x + w / 2 - 0.04 : x - w / 2 - 0.1, y, f > 1 ? z + t - s / 2 : f ? z + w / 2 - 0.04 : z - w / 2 - 0.1, f < 2 ? s : 0.14, s * 0.8, f < 2 ? 0.14 : s, tone(TRIM[i % 3], i, z, 0.16)); } });
    surfAs(v, "stone", () => v.box(x - w / 2 - 0.16, -0.05, z - w / 2 - 0.16, w + 0.32, 0.4, w + 0.32, "#a7a398")); solid(x - w / 2, 0, z - w / 2, w, H + 0.4, w); };
  for (let c = 0; c <= COLS; c++, yield) for (const r of [0, ROWS]) pillar(MX0 + c * CELL, MZ0 + r * CELL, c === 0 || c === COLS); for (let r = 1; r < ROWS; r++, yield) for (const c of [0, COLS]) if (c === 0 || Math.abs(MZ0 + r * CELL - ez) > 2.5) pillar(MX0 + c * CELL, MZ0 + r * CELL, false);
  // the kerb and the lip between two pillars, a soft edge of leaves over it
  const along = (x0, z0, x1, z1) => { const ns = x0 === x1, n = Math.round((ns ? z1 - z0 : x1 - x0) / CELL); for (let i = 0; i < n; i++) { const x = ns ? x0 : x0 + i * CELL + 1, z = ns ? z0 + i * CELL + 1 : z0; if (gate(x, z + 1)) continue; const w = ns ? TH : CELL - 2, d = ns ? CELL - 2 : TH, a = ns ? x - EDGE : x, b = ns ? z : z - EDGE;
      surfAs(v, "stone", () => v.box(a - (ns ? 0.18 : 0), -0.05, b - (ns ? 0 : 0.18), w + (ns ? 0.36 : 0), 0.34, d + (ns ? 0 : 0.36), "#98948a")); leaf(() => { v.box(a - (ns ? 0.12 : 0), H - 0.16, b - (ns ? 0 : 0.12), w + (ns ? 0.24 : 0), 0.3, d + (ns ? 0 : 0.24), TRIM[1]);
        for (let k = 0; k < 9; k++) { const s = 0.3 + h2(k, x + z) * 0.4, t = h2(x - z, k) * (CELL - 2 - s), side = k % 2, y = H - 0.24 + h2(k, 7) * 0.2; near.box(ns ? (side ? a + w + 0.02 : a - 0.16) : a + t, y, ns ? b + t : side ? b + d + 0.02 : b - 0.16, ns ? 0.14 : s, 0.24, ns ? s : 0.14, tone(TRIM[k % 3], k, x, 0.14)); near.box(ns ? a + 0.2 + h2(k, 3) * 1 : a + t, H + 0.12, ns ? b + t : b + 0.2 + h2(k, 3) * 1, s, 0.1, s, tone(TRIM[(k + 1) % 3], x, k, 0.12)); } }); } };
  along(MX0, MZ0, X1, MZ0); yield; along(MX0, Z1, X1, Z1); yield; along(MX0, MZ0, MX0, Z1); yield; along(X1, MZ0, X1, Z1); yield;
  // the beds: on the north, where the houses are, and on the east, by the way. A kind for each stretch, a tuft along the outer edge, a gap now and then
  const N0 = MZ0 - 1.24, E0 = X1 + 1.24, KIND = ["white", "violet", "cream", "red", "blue", "gold", "orange"];
  bed(L, [MX0 - 1, N0 - 1.05, X1 + 2.3, N0], (x, z) => (h2(Math.floor(x / 1.3), 5) < 0.16 ? null : z < N0 - 0.72 ? "" : KIND[Math.floor((x - MX0 + 2) / CELL) % 7])); yield;
  bed(L, [E0, N0, E0 + 1.05, Z1], (x, z) => (Math.abs(z - ez) < 4.6 || h2(Math.floor(z / 1.3), 9) < 0.16 ? null : x > E0 + 0.72 ? "" : KIND[Math.floor((z - MZ0 + 8) / CELL) % 7]));
}

/* --- the hut: eight posts, a floor of planks, a wide roof of green slates, the bell in its middle; benches, and a table with the maze carved on it --- */
const WOOD = ["#8a6a45", "#7d5e3b", "#94734c"], POST = "#5a3a1e", RAIL = "#a8875a"; let bell = null, ringing = 0;
const beam = (v, x, y, z, w, h, d, c = POST) => surfAs(v, "wood", () => v.box(x, y, z, w, h, d, c));
function hut(v, far, near) {
  const x0 = TX - HW, x1 = TX + HW; v.auto = false;
  for (const a of [x0 + 0.1, x1 - 0.5]) for (const z of [HZ0 + 0.1, 206.3, HZ1 - 0.5]) { // (the middle ones stand on the hedges' ends, north of the ways in)
    beam(v, a, 0, z, 0.4, UP + EAVE, 0.4); surfAs(v, "stone", () => v.box(a - 0.14, 0, z - 0.14, 0.68, 0.55, 0.68, "#8d8d98")); solid(a, 0, z, 0.4, UP + EAVE, 0.4);
    const s = a < TX ? 1 : -1; for (let k = 0; k < 4; k++) { near.box(s > 0 ? a + 0.4 + k * 0.22 : a - 0.22 - k * 0.22, UP - 1.15 + k * 0.22, z + 0.1, 0.24, 0.24, 0.2, POST); near.box(s > 0 ? a + 0.4 + k * 0.22 : a - 0.22 - k * 0.22, UP + EAVE - 0.95 + k * 0.22, z + 0.1, 0.24, 0.24, 0.2, POST); } }
  for (const z of [HZ0 + 0.12, 206.32, HZ1 - 0.48]) beam(v, x0, UP - 0.5, z, 2 * HW, 0.3, 0.36); for (const x of [x0 + 0.12, TX - 0.18, x1 - 0.48]) beam(v, x, UP + EAVE - 0.3, HZ0, 0.36, 0.3, HZ1 - HZ0); for (const z of [HZ0 + 0.12, TZ - 0.18, HZ1 - 0.48]) beam(v, x0, UP + EAVE - 0.28, z, 2 * HW, 0.26, 0.36);
  boards(v, [x0, UP - 0.2, HZ0, 2 * HW, 0.2, HZ1 - HZ0], 0, 0.45, WOOD, 3); solid(x0, UP - 0.5, HZ0, 2 * HW, 0.5, HZ1 - HZ0);
  stair(v, near); const [hx0, hx1] = [-65.15, -63.9]; // where the stair comes up
  rail(v, near, x0 + 0.1, HZ0 + 0.1, 2 * HW - 0.2, 0, UP); rail(v, near, x0 + 0.1, HZ0 + 0.1, 0, HZ1 - HZ0 - 0.2, UP); rail(v, near, x1 - 0.22, HZ0 + 0.1, 0, HZ1 - HZ0 - 0.2, UP); rail(v, near, hx1, HZ1 - 0.22, x1 - 0.1 - hx1, 0, UP); if (hx0 - x0 > 0.3) rail(v, near, x0 + 0.1, HZ1 - 0.22, hx0 - x0 - 0.1, 0, UP);
  // the roof: nine courses of slates stepping in, a lighter edge to each, boards under it
  surfAs(v, "slate", () => { for (let k = 0; k < 9; k++) { const a = HW + 0.9 - k * 0.5, b = (HZ1 - HZ0) / 2 + 0.9 - k * 0.5, y = UP + EAVE + k * 0.4; v.box(TX - a, y, TZ - b, 2 * a, 0.42, 2 * b, k % 2 ? "#2f7a6a" : "#2a6e60"); } });
  for (let k = 0; k < 9; k++) { const a = HW + 0.9 - k * 0.5, b = (HZ1 - HZ0) / 2 + 0.9 - k * 0.5, y = UP + EAVE + k * 0.4; for (const s of [-1, 1]) near.box(TX - a - 0.03, y - 0.02, TZ + s * b - 0.05, 2 * a + 0.06, 0.1, 0.1, "#3f9482").box(TX + s * a - 0.05, y - 0.02, TZ - b - 0.03, 0.1, 0.1, 2 * b + 0.06, "#3f9482"); }
  boards(v, [TX - HW - 0.8, UP + EAVE - 0.06, HZ0 - 0.8, 2 * HW + 1.6, 0.06, HZ1 - HZ0 + 1.6], 2, 0.5, ["#9c7a50", "#8f6f48"], 9);
  const top = UP + EAVE + 3.6; v.box(TX - 0.07, top, TZ - 0.07, 0.14, 2, 0.14, "#d9b84a").box(TX - 0.24, top, TZ - 0.24, 0.48, 0.24, 0.48, "#b8963a").box(TX - 0.2, top + 2, TZ - 0.2, 0.4, 0.4, 0.4, "#f5d76e"); soft(() => surfAs(v, "cloth", () => { for (let i = 0; i < 5; i++) v.box(TX + 0.07 + i * 0.34, top + 1 + i * 0.07, TZ - 0.04, 0.35, 0.9 - i * 0.15, 0.08, i % 2 ? "#b3202f" : "#c8303c"); }));
  // in it: a bench along each side, the table at the back, two lanterns
  for (const s of [-1, 1]) { const x = TX + s * (HW - 0.72) - 0.28; surfAs(v, "wood", () => { for (let i = 0; i < 3; i++) v.box(x + i * 0.19, UP + 0.46, 203.4, 0.17, 0.08, 3.6, tone(WOOD[i], i, s)); for (const z of [203.6, 205.05, 206.5]) v.box(x + 0.04, UP, z, 0.48, 0.46, 0.14, POST); }); solid(x, UP, 203.4, 0.56, 0.54, 3.6); for (const z of [204.1, 206.3]) seat(x + 0.28, UP + 0.54, z, s > 0 ? -Math.PI / 2 : Math.PI / 2); }
  { const w = 2, d = 1.4, x = TX - w / 2, z = HZ0 + 0.55, y = UP + 0.86, k = 0.0465; beam(v, x + 0.15, UP, z + 0.15, 0.16, 0.8, 0.16); beam(v, x + w - 0.31, UP, z + 0.15, 0.16, 0.8, 0.16); beam(v, x + 0.15, UP, z + d - 0.31, 0.16, 0.8, 0.16); beam(v, x + w - 0.31, UP, z + d - 0.31, 0.16, 0.8, 0.16); beam(v, x, y - 0.1, z, w, 0.1, d, "#b8925e"); solid(x, UP, z, w, 0.86, d);
    near.box(x + 0.05, y, z + 0.03, w - 0.1, 0.02, d - 0.06, "#d8c9a2"); for (const [a, b, q, e] of laid) near.box(x + 0.07 + (a - MX0 + 0.8) * k * 0.96, y + 0.02, z + 0.03 + (b - MZ0 + 0.8) * k * 0.96, q * k * 0.96, 0.07, e * k * 0.96, "#3a7a3c"); near.box(TX - 0.05, y + 0.02, z + 0.03 + (TZ - MZ0 + 0.8) * k * 0.96 - 0.05, 0.1, 0.13, 0.1, "#c8303c"); } // (the red peg: you are here)
  for (const x of [TX - 2.1, TX + 2.1]) lantern(L, far, near, x, UP + 2.25, HZ1 - 1.6, { top: UP + EAVE - 0.05, i: 20, d: 12, on: "always", s: 1.1 }); lantern(L, far, near, TX, UP - 1.5, 204.6, { top: UP - 0.19, i: 16, d: 9, on: "always" });
  v.auto = true; bell = bronze(); tipBox(TX - 0.8, UP + 1.3, TZ - 0.8, 1.6, 2, 1.6, () => fiche("La cloche du labyrinthe", "Sonne-la : les lumières te ramènent dehors. Encore une fois, et elles s'éteignent."));
}
// a handrail along x (d = 0) or z (w = 0), a post every 1.2 m, two bars under it
function rail(v, near, x, z, w, d, y) {
  const l = Math.max(w, d), n = Math.max(1, Math.round(l / 1.2)), t = 0.12; beam(v, x, y + 0.98, z, w || t, 0.12, d || t, RAIL); for (const h of [0.34, 0.66]) near.box(x + (w ? 0 : 0.03), y + h, z + (d ? 0 : 0.03), w || 0.06, 0.08, d || 0.06, "#7a5a3a");
  for (let i = 0; i <= n; i++) near.box(x + (w ? (i * (w - t)) / n : 0), y, z + (d ? (i * (d - t)) / n : 0), t, 1, t, POST); solid(x, y, z, w || t, 1.1, d || t);
}
// two flights and a landing: east along the south hedge, then back west and up to the hut's corner. Under each step its riser, on each side its string
function stair(v, near) {
  const S0 = -63.9, S1 = -60.2, run = (S1 - S0) / 7, A = [211.75, 213.1], B = [210.2, 211.5], E = -58.95, MID = RISE * 8;
  const slab = (x, y, z, w, d) => { boards(v, [x, y - 0.14, z, w, 0.14, d], w > d ? 0 : 2, 0.4, WOOD, x); solid(x, y - 0.3, z, w, 0.3, d); };
  for (let i = 0; i < 7; i++) for (const [[z0, z1], x, y] of [[A, S0 + i * run, (i + 1) * RISE], [B, S1 - (i + 1) * run, MID + (i + 1) * RISE]]) {
    surfAs(v, "wood", () => v.box(x - 0.03, y - 0.1, z0, run + 0.06, 0.1, z1 - z0, tone(WOOD[i % 3], i, z0)).box(y > MID ? x + run - 0.06 : x, y - RISE, z0 + 0.04, 0.06, RISE - 0.1, z1 - z0 - 0.08, "#6b4a2c")); solid(x, y - 0.33, z0, run, 0.33, z1 - z0);
    for (const z of [z0 - 0.06, z1 - 0.02]) beam(v, x, y - 0.42, z, run, 0.4, 0.08); }
  slab(S1, MID, B[0], E - S1, A[1] - B[0]); slab(-65.15, UP, HZ1, 1.25, B[1] - HZ1); // the landing, the head of the stair
  // what holds them up, what one holds on to
  for (const [x, z, h] of [[S1, B[0], MID], [S1, A[1] - 0.22, MID], [E - 0.22, B[0], MID], [E - 0.22, A[1] - 0.22, MID], [-65.15, B[1] - 0.22, UP]]) { beam(v, x, 0, z, 0.22, h - 0.14, 0.22); solid(x, 0, z, 0.22, h - 0.3, 0.22); }
  const hand = (x0, y0, x1, y1, z) => { cord(L, [x0, y0 + 1, z], [x1, y1 + 1, z], { w: 0.11, col: RAIL }); for (let i = 0; i <= 4; i++) { const t = i / 4, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; near.box(x - 0.05, y - 0.45, z - 0.05, 0.1, 1.45, 0.1, POST); } for (let i = 0; i < 8; i++) solid(x0 + ((x1 - x0) * (i + (x1 < x0 ? 1 : 0))) / 8, y0 + ((y1 - y0) * i) / 8, z - 0.06, Math.abs(x1 - x0) / 8, 1.3, 0.12); };
  hand(S0, RISE, S1, MID, A[0] - 0.02); hand(S1, MID + RISE, -63.9, UP, B[1] + 0.02); hand(S1, MID + RISE, -63.9, UP, B[0] - 0.02);
  rail(v, near, E - 0.12, B[0], 0, A[1] - B[0], MID); rail(v, near, S1, A[1] - 0.12, E - S1, 0, MID); rail(v, near, S1, B[0], E - S1, 0, MID); rail(v, near, -65.15, HZ1, 0, B[1] - HZ1, UP); rail(v, near, -65.15, B[1] - 0.12, 1.25, 0, UP);
}
// the bell: 1.1 wide at its lip, turned in steps, on a yoke that swings
function bronze() {
  const b = new Vox(), g = new T.Group(), disc = (r, y, h, c) => { const q = r * 0.42; b.box(-r, y, -q, 2 * r, h, 2 * q, c).box(-q, y, -r, 2 * q, h, 2 * r, c).box(-r * 0.76, y, -r * 0.76, r * 1.52, h, r * 1.52, c); };
  [[0.55, 0.1, "#c9a04a"], [0.5, 0.1, "#a67d30"], [0.43, 0.16, "#b88c38"], [0.38, 0.16, "#c0943e"], [0.36, 0.06, "#e0bc62"], [0.34, 0.2, "#b88c38"], [0.29, 0.12, "#a67d30"], [0.2, 0.08, "#8a6626"]].reduce((y, [r, h, c]) => (disc(r, y, h, c), y + h), -1.16);
  b.box(-0.09, -0.2, -0.09, 0.18, 0.22, 0.18, "#8a6626").box(-0.07, -1.28, -0.07, 0.14, 0.2, 0.14, "#4a4a55").box(-0.03, -1.1, -0.03, 0.06, 0.9, 0.06, "#4a4a55").box(-0.55, -0.02, -0.11, 1.1, 0.2, 0.22, "#5a3a1e").box(-0.025, -2.1, -0.025, 0.05, 0.84, 0.05, "#c9b083").box(-0.06, -2.2, -0.06, 0.12, 0.14, 0.12, "#a8875a");
  g.add(b.build()); g.position.set(TX, UP + EAVE - 0.3, TZ); L.root.add(g); solid(TX - 0.42, UP + 2.04, TZ - 0.42, 0.84, 1.1, 0.84); return g; // (its lip at 2.04: one walks under it, a jump stops there)
}
function* court(v, far, near) {
  // under the hut: two beds of flowers and a bench between them, against the north hedge
  for (const x of [-65, -60.4]) { wall(v, x, 0, 202.9, 1.4, 0.55, 1.1, "#8d8d98"); v.auto = false; v.box(x - 0.05, 0.55, 202.85, 1.5, 0.12, 1.2, "#9a9aa6"); v.auto = true; leaf(() => near.box(x + 0.12, 0.62, 203.05, 1.16, 0.2, 0.8, "#3a7a3c")); bed(L, [x + 0.12, 203.05, x + 1.28, 203.85], (a) => (a < x + 0.7 ? "red" : "white"), { y: 0.8, step: 0.24 }); }
  surfAs(v, "stone", () => v.box(-63.2, 0, 203, 2.4, 0.4, 0.6, "#8d8d98").box(-63.3, 0.4, 202.95, 2.6, 0.12, 0.72, "#a6a6b2")); for (const x of [-62.6, -61.4]) seat(x, 0.52, 203.3, 0);
  // the fox, asleep in his corner, nose under his tail: cubes of 4 cm
  const { x, z } = FOXY.at; wall(v, x - 0.95, 0, z - 0.65, 1.9, 0.4, 1.3, "#6b6b75"); v.auto = false; v.box(x - 1, 0.34, z - 0.7, 2, 0.1, 1.4, "#7d7d8c"); v.auto = true;
  { const body = egg(-0.14, 0.2, -0.1, 0.62, 0.26, 0.36), hip = egg(-0.44, 0.2, 0, 0.3, 0.26, 0.34), head = egg(0.44, 0.26, 0.2, 0.21, 0.17, 0.19), nose = limb([0.44, 0.2, 0.34], [0.36, 0.12, 0.58], 0.11, 0.05), paw = limb([0.5, 0.05, 0.1], [0.3, 0.05, 0.62], 0.07), ears = [limb([0.56, 0.38, 0.14], [0.64, 0.62, 0.1], 0.085, 0.03), limb([0.33, 0.38, 0.14], [0.27, 0.62, 0.1], 0.085, 0.03)], tail = [limb([-0.68, 0.12, 0.06], [-0.5, 0.13, 0.42], 0.1, 0.15), limb([-0.5, 0.13, 0.42], [-0.06, 0.12, 0.52], 0.15, 0.13)], tip = limb([-0.04, 0.12, 0.52], [0.2, 0.09, 0.5], 0.12, 0.04), all = [body, hip, head, nose, paw, ...ears, ...tail, tip];
    yield* sculpt(near, [x, 0.44, z], 0.04, [0.9, 0.7, 0.75], (a, b, c) => all.some((f) => f(a, b, c)), (a, b, c, up) => { const g = (n) => Math.round(n * 25) + 40;
      if (tip(a, b, c)) return "#aeb4c2"; if (nose(a, b, c)) return c > 0.56 ? "#2f323a" : "#a4aab8"; if (Math.abs(b - 0.27) < 0.022 && c > 0.3 && (Math.abs(a - 0.35) < 0.06 || Math.abs(a - 0.55) < 0.06)) return "#2f323a"; // its eyes, shut
      if (ears.some((f) => f(a, b, c)) && b > 0.52) return "#3f434e"; if (paw(a, b, c)) return "#4a4f5b"; if (up && body(a, b, c) && h2(g(a), g(c)) > 0.86) return "#5f7a4c"; const t = tail.some((f) => f(a, b, c)); return tone(t ? "#6a7080" : head(a, b, c) ? "#7c8292" : "#5d6371", g(a), g(b) + g(c), 0.05); }); solid(x - 0.8, 0.44, z - 0.5, 1.5, 0.5, 1.1); }
  light(L, x, 1.2, z, 9, 6, "#9fd8ff", () => L_.lamp); for (let i = 0; i < 7; i++) far.box(x - 1.2 + h2(i, 3) * 2.6, 0.03, z - 1 + h2(i, 5) * 2, 0.14, 0.14 + h2(i, 6) * 0.12, 0.14, "#8fd8ff", true);
  for (const [cc, rr] of [[0, 0], [2, 1], [1, 5], [3, 6], [7, 5], [9, 6], [7, 0], [9, 3]]) { const [a, b] = middle(cc, rr), [sx, sz] = SIDES.find(([p, q]) => !isOpen([cc, rr], [cc + p, rr + q])), e = CELL / 2 - TH / 2, lx = a + sx * (e - 0.32), lz = b + sz * (e - 0.32); // (on an arm of iron, from a side that has its hedge)
    far.box(lx - 0.17, 1.9, lz - 0.17, 0.34, 0.46, 0.34, "#ffc46b", "lamp"); near.box(lx - 0.23, 2.36, lz - 0.23, 0.46, 0.1, 0.46, "#2b2b35").box(lx - 0.2, 1.82, lz - 0.2, 0.4, 0.08, 0.4, "#2b2b35").box(Math.min(lx, lx + sx * 0.45) - 0.05, 2.46, Math.min(lz, lz + sz * 0.45) - 0.05, 0.1 + Math.abs(sx) * 0.45, 0.08, 0.1 + Math.abs(sz) * 0.45, "#2b2b35"); light(L, lx, 2.13, lz, 15, 9); }
}
/* --- the cleft from the road, and the arch of stone at the mouth --- */
function approach(v) {
  way(v, WAY, 1.6); for (const [x, z] of [[-14.6, 190.4], [-26, 192.6], [-35.4, 202.6], [-35.4, 196.8]]) lamp(L, v, x, z);
  const x = X1 + 0.9, z = middle(...ENTRY)[1]; for (const s of [-1, 1]) { const a = z + s * 1.9 - 0.6; wall(v, x, 0, a, 1.2, 4.2, 1.2, "#7d7d8c"); v.auto = false; v.box(x - 0.15, 0, a - 0.15, 1.5, 0.5, 1.5, "#6b6b75").box(x - 0.15, 4.2, a - 0.15, 1.5, 0.3, 1.5, "#9a9aa6").box(x + 0.25, 4.5, a + 0.25, 0.7, 0.7, 0.7, "#8d8d98").box(x + 0.1, 5.2, a + 0.1, 1, 0.22, 1, "#9a9aa6"); v.auto = true; }
  v.auto = false; v.box(x + 0.15, 4.2, z - 1.4, 0.9, 0.8, 2.8, "#7d7d8c").box(x + 0.05, 5, z - 1.5, 1.1, 0.25, 3, "#9a9aa6"); v.auto = true; const m = painted("Le labyrinthe", 3, 0.6); m.position.set(x + 1.08, 4.6, z); m.rotation.y = Math.PI / 2; L.root.add(m);
  // the gate is held to the hedge: a low wall on each side that steps down, a ball at its end, and slabs before it where the way arrives
  for (const s of [-1, 1]) for (const [k, h] of [[0, 2.1], [1, 1.6], [2, 1.15]]) { const l = 0.95, a = z + s * (2.5 + k * l) - (s < 0 ? l : 0); wall(v, x + 0.2, 0, a, 0.8, h, l, "#7d7d8c"); surfAs(v, "stone", () => v.box(x + 0.1, h, a, 1, 0.16, l, "#9a9aa6")); if (k === 2) { const b = a + l / 2; v.auto = false; v.box(x + 0.3, 1.31, b - 0.3, 0.6, 0.14, 0.6, "#8d8d98").box(x + 0.25, 1.45, b - 0.22, 0.7, 0.44, 0.44, "#a6a6b2").box(x + 0.38, 1.45, b - 0.35, 0.44, 0.44, 0.7, "#a6a6b2").box(x + 0.38, 1.38, b - 0.22, 0.44, 0.6, 0.44, "#b2b2bd"); v.auto = true; } }
  v.auto = false; surfAs(v, "stone", () => { for (let i = 0; i < 4; i++) for (let j = -2; j < 3; j++) { if (i === 3 && Math.abs(j) > 1) continue; v.box(x + 1.3 + i * 1.02, -0.06, z - 0.5 + j * 1.02, 0.97, 0.1 + h2(i, j + 9) * 0.03, 0.97, tone(mix(["#a7a398", "#98948a", "#b4afa2"], i, j), j, i, 0.06)); } }); v.auto = true;
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) bloom(L, x + 1.5 + h2(i, 2) * 1.1, z + s * (2.9 + h2(i, s + 3) * 2.2), i % 2 ? "white" : "red", 0);
}

/* --- the way out: every alley has its lantern, hung from a crook planted in a hedge, and they all sleep. The bell wakes those of the way, one after the other,
   for a minute and a half; the time you took to reach the middle --- */
const SIDES = [[-1, 0], [1, 0], [0, -1], [0, 1]], LOW = [0.1, 0.3], OVER = [1, 1.1]; // OVER: from your chest at 1.5, 1.2 m from a hedge 3.2 high, the eye passes over it above 0.96
const M4 = new T.Matrix4(), INK = new T.Color(), ASLEEP = new T.Color("#1c2b26"), AWAKE = new T.Color("#ffffff"), OUT = 90; let alley = null, glass = null, halo = null, flies = null, points = [], path = [], shown = 0, said = 0, clock = null, praise = 0;
// a crook of iron on the hedge beside each cell, leaning over its middle; its lantern 3.1 up: over your head, under the eye that looks down from the hut
const HANG = 3.05, IRON = "#2b2b35", BRASS = "#a8813a", beside = (c, r) => { const s = SIDES.find(([p, q], i) => !isOpen([c, r], [c + p, r + q]) && !(c === ENTRY[0] && r === ENTRY[1] && p === 1) && h2(c + i, r) > 0.3) ?? SIDES.find(([p, q]) => !isOpen([c, r], [c + p, r + q])) ?? SIDES[0]; return s; };
function crooks(near) {
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) { if (inCourt(c, r)) continue; const [x, z] = middle(c, r), [sx, sz] = beside(c, r), hx = x + sx * 1.75, hz = z + sz * 1.75, lx = x + sx * 0.62, lz = z + sz * 0.62; points.push({ c, r, x: lx, z: lz });
    near.box(hx - 0.05, H - 0.2, hz - 0.05, 0.1, 1.15, 0.1, IRON).box(hx - 0.1, H, hz - 0.1, 0.2, 0.1, 0.2, BRASS).box(Math.min(hx, lx) - 0.04, H + 0.88, Math.min(hz, lz) - 0.04, Math.abs(hx - lx) + 0.08, 0.08, Math.abs(hz - lz) + 0.08, IRON).box((hx * 2 + lx) / 3 - 0.035, H + 0.6, (hz * 2 + lz) / 3 - 0.035, 0.07, 0.3, 0.07, IRON).box(lx - 0.02, HANG + 0.62, lz - 0.02, 0.04, H + 0.9 - HANG - 0.62, 0.04, IRON);
    // its cage: a foot, four bars, a roof in two steps, a ring of brass
    near.box(lx - 0.2, HANG, lz - 0.2, 0.4, 0.07, 0.4, IRON).box(lx - 0.13, HANG - 0.06, lz - 0.13, 0.26, 0.06, 0.26, BRASS).box(lx - 0.22, HANG + 0.44, lz - 0.22, 0.44, 0.07, 0.44, IRON).box(lx - 0.14, HANG + 0.51, lz - 0.14, 0.28, 0.07, 0.28, IRON).box(lx - 0.06, HANG + 0.58, lz - 0.06, 0.12, 0.07, 0.12, BRASS); for (const a of [-0.19, 0.15]) for (const b of [-0.19, 0.15]) near.box(lx + a, HANG + 0.07, lz + b, 0.04, 0.37, 0.04, IRON); }
}
// its panes: a flame in leaded glass, seen on all four sides; asleep, a dark green that catches no eye
function panes() { return pixTex(12, 12, (g) => { const F = ["............", "............", ".....a......", "....aab.....", "....abb.....", "...aabbb....", "...abccb....", "...bbccbb...", "...bcccbb...", "...bbccbb...", "....bbbb....", "............"], K = { a: "#ffd27a", b: "#fff0b0", c: "#ffffff" }; for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) { const d = Math.hypot(x - 5.5, y - 7) / 8; g.fillStyle = K[F[y][x]] ?? (x % 11 === 0 || y % 11 === 0 || x === 6 && y < 2 ? "#7a4a1a" : `rgb(${Math.round(250 - d * 90)},${Math.round(178 - d * 110)},${Math.round(84 - d * 60)})`); g.fillRect(x, y, 1, 1); } }); }
function lights() {
  const mat = new T.MeshBasicMaterial({ map: panes(), toneMapped: false }); glowOf(mat, 1.9); glass = new T.InstancedMesh(new T.BoxGeometry(0.3, 0.37, 0.3), mat, points.length); glass.frustumCulled = false; glass.castShadow = false; glass.raycast = () => { /* the pointer goes through */ }; points.forEach((q, i) => { glass.setMatrixAt(i, M4.makeTranslation(q.x, HANG + 0.255, q.z)); glass.setColorAt(i, ASLEEP); }); L.near.add(glass);
  const way = route([4, 3], ENTRY).filter(([c, r]) => !inCourt(c, r)); path = way.map(([c, r]) => points.find((q) => q.c === c && q.r === r));
  path.forEach((q, i) => { q.n = i; q.k = 0; if (i % 2 === 0) q.light = light(L, q.x, HANG - 0.1, q.z, 0, 9, "#ffc26a", "always"); });
  halo = new T.Points(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(path.flatMap((q) => [q.x, HANG + 0.25, q.z]), 3)), new T.PointsMaterial({ map: haloTex, color: "#ffb45a", size: 3.4, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false })); halo.raycast = glass.raycast; halo.frustumCulled = false; halo.visible = false; L.root.add(halo); flies = new Glow(90, L.root);
}
function ring() {
  play("maze-bell", V(TX, UP + 2, TZ), 1); ringing = 1; shown = OUT; burst(V(TX, UP + 2.2, TZ), "#f5d76e", 24, 3.4); if (clock === null) return; const k = kept("maze"), was = k.best; if (!was || clock < was) { k.best = +clock.toFixed(1); keep(); } praise = 6; hud([["Le milieu", seconds(clock)], ...(was ? [["Ton meilleur", seconds(Math.min(was, clock))]] : [])]); clock = null;
}
function dim() { play("maze-bell", V(TX, UP + 2, TZ), 0.35, 0.9); ringing = 0.35; shown = 0.5; }
function pat() { kept("maze").fox = true; keep(); said = 8; snd("zn_chime", null, 0.5); burst(V(FOXY.at.x, 1.2, FOXY.at.z), "#9fd8ff", 16, 2.4); }
function step(dt) {
  const p = player.position, inside = p.x > MX0 && p.x < X1 && p.z > MZ0 && p.z < Z1; if (said > 0) said -= dt;
  if (praise > 0 && (praise -= dt) <= 0) hud(null); if (!inside) clock = p.x > X1 && L.d < 40 ? 0 : null; else if (clock !== null) clock += dt; // the clock runs from the arch
  ringing *= Math.exp(-dt * 0.55); bell.rotation.z = REDUCED ? 0 : Math.sin(L.clock * 4.2) * 0.5 * ringing;
  // in a dead end there is no room behind you: the camera climbs over the hedges, and comes down again on the way
  if (inside) { const c = Math.floor((p.x - MX0) / CELL), r = Math.floor((p.z - MZ0) / CELL), blind = !inCourt(c, r) && SIDES.filter(([a, b]) => isOpen([c, r], [c + a, r + b]) || (c === ENTRY[0] && r === ENTRY[1] && a === 1)).length < 2, k = 1 - Math.exp(-dt * 3); for (const i of [0, 1]) alley.pitch[i] += ((blind ? OVER : LOW)[i] - alley.pitch[i]) * k; }
  // they wake from the hut outwards, a tenth of a second apart; a brighter beat runs along them towards the gate, and a few sparks go the same way
  if (shown > 0 || halo.visible) {
    shown = Math.max(0, shown - dt); const t = REDUCED ? 0 : simT; let most = 0; flies.begin();
    for (const q of path) { const on = shown > 0.5 && OUT - shown > q.n * 0.1 ? 1 : 0; q.k += (on - q.k) * (1 - Math.exp(-dt * (on ? 9 : 4))); const beat = REDUCED ? 0.5 : Math.max(0, Math.sin(t * 2.6 - q.n * 0.55)) ** 4, i = points.indexOf(q); glass.setColorAt(i, INK.copy(ASLEEP).lerp(AWAKE, q.k).multiplyScalar(1 + 0.5 * beat * q.k)); if (q.light) q.light.i = (15 + 9 * beat) * q.k; most = Math.max(most, q.k);
      const next = path[q.n + 1]; if (next && !REDUCED) for (let k = 0; k < 2; k++) { const u = (t * 0.45 + k / 2 + h2(q.n, 3)) % 1, s = 0.1 * q.k * Math.sin(u * Math.PI); flies.put(q.x + (next.x - q.x) * u, HANG + 0.1 + Math.sin(u * 9 + q.n) * 0.16, q.z + (next.z - q.z) * u, s, s * 1.4, s, "#ffc85a", t * 3, 0); } }
    flies.end(); glass.instanceColor.needsUpdate = true; halo.material.opacity = 0.75 * most; halo.visible = most > 0.01;
  }
}
