import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, Vox, h2, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_FAM, NS_M, natOff, natOn, set_NS_M } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { groundAt } from "./land.js";
import { L_ } from "./lights.js";
import { bay, hud, keep, kept, lamp, light, mix, nearWay, outing, raise, sign, tone, way } from "./outings.js";
import { tipBox } from "./surroundings.js";

/* ---------- the hanging ruins (a trial: trial/trials/ruines.ts) ----------
   A bay of the northern foothills: what is left of an aqueduct, stones that never came down, a temple on its rock. One climbs from ledge to ledge
   (LEDGES: every gap under 3.5 m and every rise under 1.25, a walk's jump does 5.5 and 1.5); who falls is put back on the last one. */
// [x, z, how high its top is, width, depth, kind]: P a broken pillar, A a piece of arch, F a stone that floats, T the temple
const LEDGES = [
  [-60, -190, 0.9, 4, 4, "P"], [-64.6, -191.6, 2, 3, 3, "P"], [-69.2, -193.4, 3.1, 3, 3, "P"], [-75, -194, 4.2, 6.4, 2.6, "A"], [-81.8, -195, 5.3, 2.6, 2.6, "F"], [-86.8, -193.4, 6.4, 2.6, 2.6, "F"],
  [-91.6, -195, 7.5, 3.6, 3.6, "P"], [-96, -197.8, 8.6, 2.5, 2.5, "F"], [-100.2, -200.2, 9.7, 2.5, 2.5, "F"], [-104, -203.6, 10.8, 4, 4, "P"], [-103.6, -209.2, 11.9, 2.5, 2.5, "F"], [-99.8, -212.4, 12.9, 2.5, 2.5, "F"],
  [-93, -213, 13.4, 7.6, 1.3, "A"], [-85.4, -212, 14.4, 3.6, 3.6, "P"], [-80.2, -210.4, 15.5, 2.5, 2.5, "F"], [-75.6, -212.2, 16.5, 2.5, 2.5, "F"], [-70.4, -211, 17.4, 5.2, 2.4, "A"], [-64.4, -209.8, 18.4, 2.6, 2.6, "F"], [-56, -208, 19.4, 10, 10, "T"],
];
const REST = [6, 9, 13], END = LEDGES.length - 1, SIDE = [-109.4, -206.4, 11.4, 2.2, 2.2, "F"]; // the ones with a rope down · one stone aside from the course
const ZIP = [new T.Vector3(-57.4, 22.3, -202.6), new T.Vector3(-65, 2.6, -169)];
const WAY = [[-100.5, -44], [-93, -66], [-90, -92], [-80, -118], [-72, -146], [-64, -168], [-60, -186]], LINK = [[-31, -184], [-44, -180], [-60, -181]];
const L = outing({
  id: "ruines", name: "Les ruines suspendues", at: [-80, -201], r: 30, box: [-124, -230, -26, -40], flat: [[-114, -224, -46, -178]],
  ...bay([-116, -224, -46, -180], (x, z) => (x > -112 && x < -49 && z > -223) || Math.hypot(x + 80, z + 200) < 30),
  felled: (x, z) => (x > -114 && x < -47 && z < -184) || nearWay(WAY, 3)(x, z) || nearWay(LINK, 3)(x, z) || nearWay([[ZIP[0].x, ZIP[0].z], [ZIP[1].x, ZIP[1].z]], 4.5)(x, z),
  under: (p) => (p.y > 0.4 && p.z < -186 && p.x < -48 ? "stone" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const BIRD = { name: "L'oiseau de bronze", at: { x: SIDE[0], y: SIDE[2], z: SIDE[1] }, r: 1.9, hint: "Une pierre qui ne mène nulle part", text: () => "Un oiseau de bronze, tourné vers le château. Quelqu'un l'a posé là où personne ne passe." };
const STONE = ["#d9d3c4", "#c8c2b2", "#e4dfd2", "#b9b3a3"], OLD = ["#8f9a86", "#9aa38f", "#838e7b"], IVY = ["#4f7a3a", "#5f8a40", "#3f6a33"], RUNE = "#7ff5e0";
const leaf = (fn) => { const was = NS_M; set_NS_M({ def: NS_FAM.leaf3 }); try { fn(); } finally { set_NS_M(was); } };

export function init() {
  raise(L, (v, far, near) => { LEDGES.forEach((l, i) => ledge(v, far, near, l, i)); ledge(v, far, near, SIDE, 40); great(v, near); temple(v, far, near); fallen(v, near); bird(near); way(v, WAY, 1.3); way(v, LINK, 1.2); for (const [x, z] of [[-97, -60], [-89, -88], [-80, -114], [-73.6, -140], [-65.6, -164], [-46, -181.6], [-56.6, -186]]) lamp(L, v, x, z); });
  sign(L, -102.6, -46.4, "Les ruines", [-93, -66]); sign(L, -29, -181.4, "Les ruines", [-60, -181]); runes(); thread(); adrift(); line();
  camVolume({ name: "ruins", in: (p) => p.y > 1.4 && p.x > -114 && p.x < -47 && p.z < -186 && p.z > -224, dist: 12, pitch: [0.2, 0.8] });
  L.offer = offer; L.note = () => (said > 0 ? BIRD.text() : null); L.step = step;
}

/* --- the ledges --- */
// a shaft of old masonry: courses a metre high, each a little off the one under it, darker and greener low down
function shaft(v, x, z, w, d, y0, y1, seed) {
  const a = v.auto; v.auto = false; surfAs(v, "stone", () => { for (let y = y0, k = 0; y < y1 - 0.01; y += 1, k++) { const h = Math.min(1, y1 - y), o = (h2(seed + k, 3) - 0.5) * 0.16, s = h2(seed, k) * 0.18; v.box(x - w / 2 + s / 2 + o, y, z - d / 2 + s / 2 - o, w - s, h, d - s, tone(mix(k < 3 ? OLD : STONE, seed, k), k, seed, 0.09)); } }); v.auto = a;
}
function ivy(near, x, z, w, d, top, n, seed) { leaf(() => { for (let i = 0; i < n; i++) { const s = h2(seed, i) * 4 | 0, t = h2(i, seed) - 0.5, r = 0.4 + h2(i, seed + 5) * 0.7, l = 0.5 + h2(seed + 2, i) * 2.2, y = top - l - h2(i, seed + 9) * Math.min(top * 0.6, 5) * (i % 3 ? 0.3 : 1); if (y < 0) continue; if (s < 2) near.box(x + t * (w - r) - r / 2, y, s ? z + d / 2 - 0.08 : z - d / 2 - 0.16, r, l, 0.24, mix(IVY, i, seed)); else near.box(s > 2 ? x + w / 2 - 0.08 : x - w / 2 - 0.16, y, z + t * (d - r) - r / 2, 0.24, l, r, mix(IVY, i, seed)); } }); }
function ledge(v, far, near, [x, z, y, w, d, kind], i) {
  if (kind === "T") return; v.auto = false;
  if (kind === "P") {
    shaft(v, x, z, w - 0.5, d - 0.5, 0, y - 0.45, i); surfAs(v, "stone", () => { v.box(x - w / 2, y - 0.45, z - d / 2, w, 0.45, d, tone(STONE[2], i)); if (y > 3) v.box(x - w / 2 + 0.1, y - 0.9, z - d / 2 + 0.1, w - 0.2, 0.3, d - 0.2, STONE[1]).box(x - w / 2 - 0.1, 0, z - d / 2 - 0.1, w + 0.2, 0.7, d + 0.2, OLD[0]); });
    solid(x - w / 2, 0, z - d / 2, w, y, d); ivy(near, x, z, w - 0.5, d - 0.5, y - 0.5, Math.round(6 + y * 1.6), i * 7);
    if (REST.includes(i)) { const bx = x - w / 2 + 0.35, bz = z - d / 2 + 0.35; v.box(bx - 0.25, y, bz - 0.25, 0.5, 0.8, 0.5, STONE[3]).box(bx - 0.36, y + 0.8, bz - 0.36, 0.72, 0.2, 0.72, "#3a3a44"); far.box(bx - 0.22, y + 1, bz - 0.22, 0.44, 0.34, 0.44, "#ffb45a", true); solid(bx - 0.3, y, bz - 0.3, 0.6, 1, 0.6); light(L, bx, y + 1.5, bz, 24, 13, "#ffb45a", "always"); const g = groundAt(x, z + d / 2 + 0.3); for (let q = g; q < y + 0.4; q += 0.5) near.box(x + w / 2 - 0.5, q, z + d / 2 + 0.06, 0.1, 0.51, 0.1, "#c9b083"); near.box(x + w / 2 - 0.6, y, z + d / 2 - 0.3, 0.3, 0.5, 0.3, "#6b4a30"); }
  } else if (kind === "A") {
    // a deck, the start of the arch under each end, one leg that still stands
    surfAs(v, "stone", () => { for (let k = 0; k < w; k++) { const l = Math.min(1, w - k); v.box(x - w / 2 + k, y - 0.7, z - d / 2 + h2(k, i) * 0.12, l, 0.7, d - h2(i, k) * 0.2, tone(mix(STONE, k, i), i, k, 0.08)); } for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const l = 1.5 - k * 0.36, e = x + s * (w / 2); v.box(s > 0 ? e - l : e, y - 1.15 - k * 0.5, z - d / 2 + 0.15, l, 0.52, d - 0.3, tone(mix(STONE, k, s), k, i, 0.08)); } });
    for (const s of [-1, 1]) { const e = x + s * (w / 2 - 0.75), low = s > 0 ? 0 : y - 5 - h2(i, 4) * 2; shaft(v, e, z, 1.5, d - 0.2, Math.max(0, low), y - 0.7, i * 3 + s); if (s > 0) solid(e - 0.75, 0, z - d / 2 + 0.1, 1.5, y - 0.7, d - 0.2); ivy(near, e, z, 1.5, d - 0.2, y - 0.6, 9, i * 11 + s); }
    solid(x - w / 2, y - 0.7, z - d / 2, w, 0.7, d);
  } else {
    // a stone that never fell: its flat top, the broken rock it was torn with, a line of letters all around
    surfAs(v, "stone", () => v.box(x - w / 2, y - 0.4, z - d / 2, w, 0.4, d, tone(STONE[2], i, 2))); natOn("rock"); for (let k = 0, r = w - 0.5; r > 0.4; k++, r -= 0.62) v.box(x - r / 2 + (h2(i, k) - 0.5) * 0.3, y - 0.95 - k * 0.52, z - r / 2 + (h2(k, i) - 0.5) * 0.3, r, 0.56, r, mix(["#7d776a", "#6f6a5f", "#88816f"], i, k)); natOff();
    solid(x - w / 2, y - 0.6, z - d / 2, w, 0.6, d); leaf(() => { for (let k = 0; k < 5; k++) { const a = h2(i, k + 20) * w * 0.8 - w * 0.4, l = 0.4 + h2(k, i + 3) * 1.1; near.box(x + a - 0.2, y - 0.1 - l, k % 2 ? z + d / 2 - 0.05 : z - d / 2 - 0.12, 0.42, l, 0.18, mix(IVY, k, i)); } });
  }
  v.auto = true;
}
/* --- behind the course, against the cliff: the aqueduct's great arches, one of them broken --- */
function great(v, near) {
  const Z = -219, D = 3, TOP = 25; v.auto = false;
  for (const [k, x] of [-108, -94, -80, -66].entries()) { const h = k === 3 ? 17 : TOP; shaft(v, x, Z, 3.2, D, 0, h, 60 + k); solid(x - 1.6, 0, Z - D / 2, 3.2, h, D); ivy(near, x, Z, 3.2, D, h, 26, 60 + k); surfAs(v, "stone", () => v.box(x - 1.9, 0, Z - D / 2 - 0.3, 3.8, 1.2, D + 0.6, OLD[1]).box(x - 1.9, 15.4, Z - D / 2 - 0.3, 3.8, 0.7, D + 0.6, STONE[3])); }
  surfAs(v, "stone", () => {
    for (const [k, x] of [-101, -87, -73].entries()) for (let n = 0; n <= 18; n++) { if ((k === 2 && n > 6) || (k === 1 && n > 7 && n < 11)) continue; const a = Math.PI * (1 - n / 18), r = 5.4 + 0.7; const px = x + Math.cos(a) * r, py = 16.6 + Math.sin(a) * r; v.box(px - 0.75, py - 0.7, Z - D / 2 + 0.1, 1.5, 1.5, D - 0.2, tone(mix(STONE, n, k), n, k, 0.09)); }
    for (let x = -109.6; x < -66; x += 1.1) { const t = x + 0.55; if (t > -91.5 && t < -83.5 && h2(Math.round(x * 3), 1) > 0.25) continue; if (t > -78) continue; v.box(x, 23.6, Z - D / 2 - 0.2, 1.08, 1.4, D + 0.4, tone(mix(STONE, x, 2), x, 1, 0.08)); if (h2(Math.round(x), 8) > 0.35) v.box(x, 25, Z - D / 2 - 0.2, 1.08, 0.8 + h2(Math.round(x), 9) * 0.6, 0.6, tone(STONE[1], x)).box(x, 25, Z + D / 2 - 0.4, 1.08, 0.7, 0.6, tone(STONE[0], x)); for (const s of [-101, -87]) if (Math.abs(t - s) < 5.4) { const y = 16.6 + Math.sqrt(Math.max(0, 46 - (t - s) ** 2)); if (y < 23.6 && !(s === -87 && Math.abs(t - s) < 3)) v.box(x, y - 0.3, Z - D / 2 + 0.2, 1.08, 23.9 - y, D - 0.4, tone(mix(STONE, x, 5), x, 3, 0.08)); } }
  }); v.auto = true;
  leaf(() => { for (let i = 0; i < 46; i++) { const x = -109 + h2(i, 71) * 34, l = 1 + h2(i, 72) * 4.5; near.box(x, 23.8 - l, Z + D / 2 + 0.1, 0.5 + h2(i, 73) * 0.6, l, 0.24, mix(IVY, i, 2)); } });
}
/* --- the temple on its rock: six columns, half a dome, the stone that wakes the others --- */
const TX = -56, TZ = -208, TY = 19.4;
function temple(v, far, near) {
  v.auto = false; natOn("rock"); for (let k = 0; k < 12; k++) { const r = 8.6 - k * 0.24 + (k > 8 ? (k - 8) * 0.62 : 0), y = k * 1.5; for (const [a, b, w, d] of [[-r / 2, -r / 2, r, r], [-r / 2 - 0.7, -r / 4, r + 1.4, r / 2], [-r / 4, -r / 2 - 0.7, r / 2, r + 1.4]]) v.box(TX + a + (h2(k, 3) - 0.5) * 0.5, y, TZ + b + (h2(k, 4) - 0.5) * 0.5, w, 1.52, d, mix(["#7d776a", "#6f6a5f", "#88816f", "#746f63"], k, a)); } natOff(); solid(TX - 4.2, 0, TZ - 4.2, 8.4, 18, 8.4);
  surfAs(v, "stone", () => { v.box(TX - 5, TY - 1.4, TZ - 5, 10, 0.9, 10, STONE[3]); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) v.box(TX - 5 + i * 2, TY - 0.5, TZ - 5 + j * 2, 1.98, 0.5, 1.98, tone(mix(["#dcd6c8", "#cdc7b8", "#e6e1d4"], i, j), i, j, 0.05)); }); solid(TX - 5, TY - 1.4, TZ - 5, 10, 1.4, 10);
  const COLS = [[-3.6, -3.6, 6.4], [0, -4.2, 6.4], [3.6, -3.6, 6.4], [4.2, 0, 6.4], [3.6, 3.6, 3.1], [-3.6, 3.6, 1.6], [-4.2, 0, 4.4]];
  for (const [a, b, h] of COLS) { const x = TX + a, z = TZ + b; surfAs(v, "stone", () => { v.box(x - 0.65, TY, z - 0.65, 1.3, 0.3, 1.3, STONE[1]); for (let y = 0.3; y < h - 0.01; y += 1.02) { const s = 0.92 + (h2(a * 9, y) - 0.5) * 0.08; v.box(x - s / 2, TY + y, z - s / 2, s, Math.min(1, h - y), s, tone("#ece7da", a, y, 0.06)); } if (h > 6) v.box(x - 0.7, TY + h, z - 0.7, 1.4, 0.35, 1.4, "#e4dfd2"); }); solid(x - 0.55, TY, z - 0.55, 1.1, h, 1.1); ivy(near, x, z, 0.95, 0.95, TY + h, 5, Math.round(a * 13 + b)); }
  surfAs(v, "stone", () => { for (let n = 0; n < 40; n++) for (let k = 0; k < 6; k++) { const a = (n / 40) * Math.PI * 2, open = Math.sin(a) > -0.05 + (k > 3 ? 0.35 : 0) || (Math.cos(a) < -0.55 && k > 1) || h2(n, k + 30) > 0.93; if (open) continue; const el = (k / 6) * 1.35, r = 4.3 * Math.cos(el), y = TY + 6.75 + (k ? 4 * Math.sin(el) : 0); v.box(TX + Math.cos(a) * r - 0.5, y, TZ + Math.sin(a) * r - 0.5, 1, k ? 0.95 : 0.8, 1, tone(k ? "#7fb5a2" : "#e4dfd2", n, k, 0.07)); } });
  // the altar and what sleeps in it
  surfAs(v, "stone", () => v.box(TX - 0.9, TY, TZ - 0.9, 1.8, 0.35, 1.8, STONE[1]).box(TX - 0.6, TY + 0.35, TZ - 0.6, 1.2, 0.75, 1.2, "#b8b09c").box(TX - 0.75, TY + 1.1, TZ - 0.75, 1.5, 0.16, 1.5, "#e4dfd2")); solid(TX - 0.8, TY, TZ - 0.8, 1.6, 1.25, 1.6); far.box(TX - 0.62, TY + 0.6, TZ - 0.62, 1.24, 0.12, 1.24, RUNE, true); light(L, TX, TY + 2.6, TZ, 26, 16, RUNE, "always");
  // the gallows of the line down
  v.box(ZIP[0].x - 1.1, TY, TZ + 4.4, 0.24, 3.2, 0.24, "#6b4a30").box(ZIP[0].x + 0.86, TY, TZ + 4.4, 0.24, 3.2, 0.24, "#6b4a30").box(ZIP[0].x - 1.3, TY + 3, TZ + 4.36, 2.6, 0.26, 0.32, "#7d5a3c"); v.box(ZIP[1].x - 0.16, 0, ZIP[1].z + 0.6, 0.32, 3.1, 0.32, "#6b4a30").box(ZIP[1].x - 0.4, 0, ZIP[1].z + 0.4, 0.8, 0.4, 0.8, "#5d6470"); v.auto = true; solid(ZIP[1].x - 0.2, 0, ZIP[1].z + 0.6, 0.4, 3, 0.4);
  tipBox(TX - 0.9, TY, TZ - 0.9, 1.8, 3, 1.8, () => fiche("La pierre d'éveil", "Elle tient toutes les autres en l'air. Personne ne sait depuis quand."));
}
/* --- on the ground: a paving the grass took back, drums and blocks that did fall --- */
function fallen(v, near) {
  v.auto = false; for (let x = -110; x < -52; x += 2) for (let z = -222; z < -184; z += 2) { const e = Math.min(1, (z + 222) / 6) * (h2(x, z) > 0.62 + 0.2 * Math.abs(Math.sin(x / 9)) ? 1 : 0); if (e) surfAs(v, "stone", () => v.box(x + 0.05, -0.1, z + 0.05, 1.9, 0.14 + h2(z, x) * 0.06, 1.9, tone(mix(OLD, x, z), z, x, 0.1))); } v.auto = true;
  for (const [x, z, w, h, d] of [[-72, -186, 2.4, 1.2, 1.2], [-79.6, -188, 1.3, 1.3, 1.3], [-88, -186.4, 1.2, 0.9, 2.6], [-97, -190, 2.2, 1.5, 1.6], [-107, -194, 1.6, 1.1, 1.6], [-90.6, -204, 3.2, 1.3, 1.3], [-82, -203, 1.4, 1.4, 1.4], [-71.6, -203.6, 1.3, 1, 2.8], [-65, -201, 1.9, 1.2, 1.4], [-78.6, -216, 1.6, 1.2, 1.6], [-74, -215.4, 2.6, 1.6, 1.6]]) { surfAs(v, "stone", () => v.box(x, -0.1, z, w, h, d, tone(mix(STONE, x, z), x, z, 0.1))); leaf(() => { for (let i = 0; i < 4; i++) near.box(x + h2(i, x) * (w - 0.5), h - 0.16, z + h2(x, i) * (d - 0.5), 0.55, 0.14, 0.55, mix(IVY, i, x)); }); }
  leaf(() => { for (let i = 0; i < 70; i++) { const x = -111 + h2(i, 81) * 60, z = -222 + h2(i, 82) * 36, s = 0.4 + h2(i, 83) * 0.7; near.box(x, 0, z, s, s * 0.7, s, mix(i % 4 ? IVY : ["#c9a3d6", "#8fd6e0"], i, 3)); } });
}
function bird(near) { const [x, z, y] = SIDE; near.box(x - 0.3, y, z - 0.3, 0.6, 0.5, 0.6, STONE[1]).box(x - 0.16, y + 0.5, z - 0.24, 0.32, 0.34, 0.5, "#b8823a").box(x - 0.11, y + 0.74, z + 0.1, 0.22, 0.26, 0.24, "#cf9a4a").box(x - 0.05, y + 0.82, z + 0.32, 0.1, 0.08, 0.14, "#8a5a2a").box(x - 0.26, y + 0.6, z - 0.3, 0.1, 0.2, 0.5, "#8a5f2c").box(x + 0.16, y + 0.6, z - 0.3, 0.1, 0.2, 0.5, "#8a5f2c").box(x - 0.1, y + 0.6, z - 0.5, 0.2, 0.1, 0.32, "#8a5f2c"); }

/* --- what moves: the letters that light up under you, the stones adrift, the line down --- */
let beam = null, letters = null, drift = [], bar = null, said = 0, woke = 0; const ON = new T.Color(RUNE), OFF = new T.Color("#4a9a90"), C = new T.Color(), M = new T.Matrix4(), lit = [];
function runes() {
  const at = []; [...LEDGES, SIDE].forEach(([x, z, y, w, d, kind], i) => { if (kind === "T") return; for (const [a, b, l, q] of [[0, d / 2, w, 0], [0, -d / 2, w, 0], [w / 2, 0, d, 1], [-w / 2, 0, d, 1]]) at.push([i, x + a, y - 0.2, z + b, q ? 0.06 : l * 0.72, q ? l * 0.72 : 0.06]); });
  letters = new T.InstancedMesh(new T.BoxGeometry(1, 0.12, 1), new T.MeshBasicMaterial({ toneMapped: false }), at.length); letters.userData.at = at; letters.raycast = () => { /* the pointer goes through */ }; at.forEach(([, x, y, z, w, d], k) => { letters.setMatrixAt(k, M.makeScale(w, 1, d).setPosition(x, y, z)); letters.setColorAt(k, OFF); }); letters.frustumCulled = false; L.near.add(letters);
}
// a thread of light over the temple: what one sees of it from the castle
function thread() { const m = new T.MeshBasicMaterial({ color: RUNE, transparent: true, opacity: 0.1, depthWrite: false, blending: T.AdditiveBlending, fog: false }); beam = new T.Group(); for (const [w, h] of [[0.22, 60], [0.5, 44], [0.9, 26]]) { const b = new T.Mesh(new T.BoxGeometry(w, h, w), m); b.position.y = h / 2; b.raycast = () => { /* the pointer goes through */ }; beam.add(b); } beam.position.set(TX, TY + 1.3, TZ); beam.userData.m = m; L.root.add(beam); }
function adrift() { // what hangs in the air for the eye only, well over the course
  for (let g = 0; g < 3; g++) { const v = new Vox(); for (let i = 0; i < 6; i++) { const n = g * 6 + i, x = -108 + h2(n, 90) * 50, z = -218 + h2(n, 91) * 26, y = 22 + h2(n, 92) * 12, s = 0.7 + h2(n, 93) * 1.5; surfAs(v, "stone", () => v.box(x, y, z, s * 1.5, s * 0.6, s, tone(mix(STONE, n), n)).box(x + s * 0.2, y - s * 0.5, z + s * 0.12, s, s * 0.52, s * 0.7, tone(mix(STONE, n, 4), n, 2)).box(x + s * 0.45, y - s * 0.85, z + s * 0.26, s * 0.5, s * 0.36, s * 0.4, STONE[3])); } const m = v.build(false); L.root.add(m); drift.push(m); }
}
function line() {
  const d = ZIP[1].clone().sub(ZIP[0]), l = d.length(), m = new T.Mesh(new T.BoxGeometry(0.07, 0.07, l), new T.MeshLambertMaterial({ color: "#c9b083" })); m.position.copy(ZIP[0]).add(ZIP[1]).multiplyScalar(0.5); m.lookAt(ZIP[1]); L.root.add(m);
  bar = new T.Group(); const b = new T.Mesh(new T.BoxGeometry(0.9, 0.09, 0.09), new T.MeshLambertMaterial({ color: "#8a6a4a" })), r = new T.Mesh(new T.BoxGeometry(0.06, 0.6, 0.06), b.material); b.position.y = -0.6; r.position.y = -0.3; bar.add(b, r); bar.position.copy(ZIP[0]); L.root.add(bar);
}

/* --- the course: where you last stood, the fall that puts you back there, the ways down --- */
let at = -1, falls = 0, back = 0, zip = null, rope = null, top = 0; const on = ([x, z, y, w, d], p) => Math.abs(p.y - y) < 0.12 && Math.abs(p.x - x) < w / 2 + 0.3 && Math.abs(p.z - z) < d / 2 + 0.3;
function offer() {
  const p = player.position; if (zip || rope) return null;
  if (at === END && Math.hypot(p.x - ZIP[0].x, p.z - ZIP[0].z) < 1.7) return { text: "se laisser filer jusqu'en bas", run: () => { zip = { t: 0 }; snd("cloth2", null, 0.5); } };
  if (at === END && Math.hypot(p.x - TX, p.z - TZ) < 2.1) return { text: "réveiller la pierre", run: wake };
  if (!kept("ruins").bird && p.distanceTo(BIRD.at) < BIRD.r) return { text: "regarder l'oiseau de bronze", run: () => { kept("ruins").bird = true; keep(); said = 8; snd("bookFlip2", null, 0.5); burst(V(SIDE[0], SIDE[2] + 1, SIDE[1]), "#f5d76e", 18, 2.6); } };
  if (PH.ground && at > 0 && at !== END && (REST.includes(at) || back > 0)) return { text: "redescendre à la corde", run: down }; return null;
}
function down() { const l = LEDGES[at]; rope = { z: l[1] + l[4] / 2 + 0.6, x: l[5] === "P" ? l[0] + l[3] / 2 - 0.45 : l[0] }; snd("cloth1", null, 0.5); }
function wake() { woke = 6; snd("magic_3", null, 0.7); burst(V(TX, TY + 2, TZ), RUNE, 40, 5); const k = kept("ruins"); if (k.best == null || falls < k.best) { k.best = falls; keep(); } }
function put(i) { const [x, z, y] = LEDGES[i], n = LEDGES[Math.min(END, i + 1)]; player.position.set(x, y + 0.02, z); player.rotation.y = Math.atan2(n[0] - x, n[1] - z); PH.vy = 0; PH.ground = true; burst(V(x, y + 0.4, z), RUNE, 14, 2.2); snd("cloth1", null, 0.5); }
function step(dt, close) {
  beam.userData.m.opacity = 0.05 + 0.13 * L_.lamp + (woke > 0 ? 0.25 * Math.min(1, woke / 2) : 0);
  if (said > 0) said -= dt; if (back > 0) back -= dt; if (!close) { if (at >= 0) { at = -1; falls = 0; hud(null); } return; }
  const p = player.position; if (S.tp || S.intro) { zip = rope = null; at = -1; }
  const limbs = player.userData.limbs, arms = (a) => { if (limbs) limbs[2].rotation.x = limbs[3].rotation.x = a; };
  if (zip) { // it gathers speed, slows down before the post
    const l = ZIP[0].distanceTo(ZIP[1]); zip.v = Math.min(13, (zip.v ?? 2) + 9 * dt); zip.t += Math.min(zip.v, 3 + (1 - zip.t) * 30) * dt / l; const t = Math.min(1, zip.t); bar.position.lerpVectors(ZIP[0], ZIP[1], t); p.set(bar.position.x, bar.position.y - 2.5, bar.position.z); player.rotation.y = Math.atan2(ZIP[1].x - ZIP[0].x, ZIP[1].z - ZIP[0].z); PH.vy = 0; PH.ground = false; arms(-3);
    if (t >= 1) { zip = null; at = -1; falls = 0; p.y = Math.max(p.y, groundAt(p.x, p.z)); }
  } else if (bar.position.distanceTo(ZIP[0]) > 0.05) bar.position.lerp(ZIP[0], 1 - Math.exp(-dt * 1.2));
  if (rope) { const g = groundAt(rope.x, rope.z); p.x += (rope.x - p.x) * Math.min(1, dt * 14); p.z += (rope.z - p.z) * Math.min(1, dt * 14); PH.vy = 0; PH.ground = false; if (Math.abs(p.z - rope.z) < 0.15) p.y = Math.max(g, p.y - 7 * dt); arms(-2.6); if (p.y <= g + 0.01) { rope = null; at = -1; falls = 0; back = 0; PH.ground = true; } }
  if (!zip && !rope) {
    if (PH.ground) { const i = LEDGES.findIndex((l) => on(l, p)); if (i >= 0) { if (i !== at && !lit[i]) { lit[i] = 1; snd("gem_shine", null, 0.3, 0.8 + i * 0.04); } at = i; } else if (at === 0 || at === 1) { at = -1; } }
    if (at > 1 && p.y < LEDGES[at][2] - 3) { falls++; back = 6; put(at); }
  }
  top = at > 0 ? at : 0; hud(at > 0 ? [["Pierre", `${top} / ${END}`], ["Chutes", String(falls)], ...(kept("ruins").best != null ? [["Record", `${kept("ruins").best} chute${kept("ruins").best > 1 ? "s" : ""}`]] : [])] : null);
  // the letters: lit where you have been, all of them in a wave when the stone wakes
  if (at < 0) lit.length = 0; if (woke > 0) woke -= dt; letters.userData.at.forEach(([i], k) => { const w = woke > 0 ? Math.max(0, Math.sin((6 - woke) * 3 - (END - Math.min(i, END)) * 0.35)) : 0, n = i === at + 1 && at >= 0 ? 0.45 + 0.35 * Math.sin(simT * 5) : 0, a = Math.max(lit[i] ? 1 : 0, w, n, 0.12); letters.setColorAt(k, C.copy(OFF).lerp(ON, a).multiplyScalar(0.6 + a)); }); letters.instanceColor.needsUpdate = true;
  if (!REDUCED) drift.forEach((m, k) => { m.position.y = Math.sin(simT * 0.5 + k * 2.1) * 0.7; });
}
