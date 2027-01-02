import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, Vox, h2, simT, solid, vnoise } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_FAM, NS_M, natOff, natOn, set_NS_M } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { SITE } from "../../net/site.ts";
import { follow, tell } from "../../trial/shared.ts";
import { fiche } from "../ui/info-sheet.js";
import { groundAt } from "./land.js";
import { bay, bloom, egg, hud, keep, kept, lamp, light, limb, mix, nearWay, outing, raise, sculpt, sign, tone, way } from "./outings.js";
import { Glow, Rays, beacon, ceremony, clamp, out, playing, smooth, spray } from "./outings-finish.js";
import { play } from "./outings-sounds.js";
import { END, LEDGES, REST, SIDE, SLIDES } from "./ruins-plan.js";
import { tipBox } from "./surroundings.js";

/* ---------- the hanging ruins (a trial: trial/trials/ruines.ts) ----------
   A bay of the northern foothills: what is left of an aqueduct, stones that never came down, a temple on its rock. One climbs from ledge to ledge
   (ruins-plan.js: where each is and what its jump asks); who falls is put back on the last one. Two of them drift. */
const ZIP = [new T.Vector3(-57.4, 22.3, -202.6), new T.Vector3(-65, 2.6, -169)];
const WAY = [[-100.5, -44], [-93, -66], [-90, -92], [-80, -118], [-72, -146], [-64, -168], [-60, -186]], LINK = [[-31, -184], [-44, -180], [-60, -181]];
const L = outing({
  id: "ruines", name: "Les ruines suspendues", at: [-80, -201], r: 30, box: [-124, -230, -26, -40], flat: [[-114, -224, -46, -178]],
  ...bay([-116, -224, -46, -180], (x, z) => (x > -112 && x < -49 && z > -223) || Math.hypot(x + 80, z + 200) < 30),
  felled: (x, z) => (x > -114 && x < -47 && z < -184) || nearWay(WAY, 3)(x, z) || nearWay(LINK, 3)(x, z) || nearWay([[ZIP[0].x, ZIP[0].z], [ZIP[1].x, ZIP[1].z]], 4.5)(x, z),
  under: (p) => (p.y > 0.4 && p.z < -186 && p.x < -48 ? "stone" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const BIRD = { name: "L'oiseau de bronze", at: { x: SIDE[0], y: SIDE[2], z: SIDE[1] }, r: 2.1, hint: "Une pierre qui ne mène nulle part", text: () => "Un oiseau de bronze, tourné vers le château. Quelqu'un l'a posé là où personne ne passe." };
const STONE = ["#d9d3c4", "#c8c2b2", "#e4dfd2", "#b9b3a3"], OLD = ["#8f9a86", "#9aa38f", "#838e7b"], IVY = ["#4f7a3a", "#5f8a40", "#3f6a33"], RUNE = "#7ff5e0";
const leaf = (fn) => { const was = NS_M; set_NS_M({ def: NS_FAM.leaf3 }); try { fn(); } finally { set_NS_M(was); } };

export function* init() {
  yield* raise(L, function* (v, far, near) { LEDGES.forEach((l, i) => SLIDES.some((q) => q.i === i) || ledge(v, far, near, l, i)); yield; ledge(v, far, near, SIDE, 40); yield; great(v, near); yield; temple(v, far, near); yield; fallen(v, near); yield; stele(v, near); yield; yield* plinth(v, near); yield; way(v, WAY, 1.3); yield; way(v, LINK, 1.2); yield; for (const [x, z] of [[-97, -60], [-89, -88], [-80, -114], [-73.6, -140], [-65.6, -164], [-46, -181.6], [-56.6, -186]]) lamp(L, v, x, z); yield; });
  yield; sign(L, -102.6, -46.4, "Les ruines", [-93, -66]); yield; sign(L, -29, -181.4, "Les ruines", [-60, -181]); yield; slides(); yield; runes(); yield; mend(); yield; adrift(); yield; line(); yield; follow("ruines", heard); yield;
  camVolume({ name: "ruins", in: (p) => p.y > 1.4 && p.x > -114 && p.x < -47 && p.z < -186 && p.z > -224, dist: 12, pitch: [0.2, 0.8] });
  L.offer = offer; L.note = () => (said > 0 ? BIRD.text() : !run && !show && !built && at === END && Math.hypot(player.position.x - TX, player.position.z - TZ) < 2.1 ? "La pierre ne répond qu'à qui monte depuis le début du parcours." : null); L.step = step;
}

/* --- the ledges --- */
// a shaft of old masonry: courses a metre high, each a little off the one under it, darker and greener low down
function shaft(v, x, z, w, d, y0, y1, seed) {
  const a = v.auto; v.auto = false; surfAs(v, "stone", () => { for (let y = y0, k = 0; y < y1 - 0.01; y += 1, k++) { const h = Math.min(1, y1 - y), o = (h2(seed + k, 3) - 0.5) * 0.16, s = h2(seed, k) * 0.18; v.box(x - w / 2 + s / 2 + o, y, z - d / 2 + s / 2 - o, w - s, h, d - s, tone(mix(k < 3 ? OLD : STONE, seed, k), k, seed, 0.09)); } }); v.auto = a;
}
function ivy(near, x, z, w, d, top, n, seed, low = 0) { leaf(() => { for (let i = 0; i < n; i++) { const s = h2(seed, i) * 4 | 0, t = h2(i, seed) - 0.5, r = 0.4 + h2(i, seed + 5) * 0.7, l = 0.5 + h2(seed + 2, i) * 2.2, y = top - l - h2(i, seed + 9) * Math.min(top * 0.6, 5) * (i % 3 ? 0.3 : 1); if (y < low) continue; if (s < 2) near.box(x + t * (w - r) - r / 2, y, s ? z + d / 2 - 0.08 : z - d / 2 - 0.16, r, l, 0.24, mix(IVY, i, seed)); else near.box(s > 2 ? x + w / 2 - 0.08 : x - w / 2 - 0.16, y, z + t * (d - r) - r / 2, 0.24, l, r, mix(IVY, i, seed)); } }); }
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
  } else { stone(v, near, [x, z, y, w, d], i); solid(x - w / 2, y - 0.6, z - d / 2, w, 0.6, d); }
  v.auto = true;
}
// a stone that never fell: its flat top, the broken rock it was torn with
function stone(v, near, [x, z, y, w, d], i) {
  v.auto = false;
    surfAs(v, "stone", () => v.box(x - w / 2, y - 0.4, z - d / 2, w, 0.4, d, tone(STONE[2], i, 2))); natOn("rock"); for (let k = 0, r = w - 0.5; r > 0.4; k++, r -= 0.62) v.box(x - r / 2 + (h2(i, k) - 0.5) * 0.3, y - 0.95 - k * 0.52, z - r / 2 + (h2(k, i) - 0.5) * 0.3, r, 0.56, r, mix(["#7d776a", "#6f6a5f", "#88816f"], i, k)); natOff();
    leaf(() => { for (let k = 0; k < 5; k++) { const a = h2(i, k + 20) * w * 0.8 - w * 0.4, l = 0.4 + h2(k, i + 3) * 1.1; near.box(x + a - 0.2, y - 0.1 - l, k % 2 ? z + d / 2 - 0.05 : z - d / 2 - 0.12, 0.42, l, 0.18, mix(IVY, k, i)); } });
}
/* --- behind the course, against the cliff: the aqueduct's great arches, one of them broken --- */
function great(v, near) {
  const Z = -219, D = 3, TOP = 25; v.auto = false;
  for (const [k, x] of [-108, -94, -80, -66].entries()) { const h = k === 3 ? 17 : TOP; shaft(v, x, Z, 3.2, D, 0, h, 60 + k); solid(x - 1.6, 0, Z - D / 2, 3.2, h, D); ivy(near, x, Z, 3.2, D, h, 26, 60 + k); surfAs(v, "stone", () => v.box(x - 1.9, 0, Z - D / 2 - 0.3, 3.8, 1.2, D + 0.6, OLD[1]).box(x - 1.9, 15.4, Z - D / 2 - 0.3, 3.8, 0.7, D + 0.6, STONE[3])); }
  surfAs(v, "stone", () => {
    for (const [k, x] of [-101, -87, -73].entries()) for (let n = 0; n <= 18; n++) { if ((k === 2 && n > 6) || (k === 1 && n > 7 && n < 11)) continue; const a = Math.PI * (1 - n / 18), r = 5.4 + 0.7; const px = x + Math.cos(a) * r, py = 16.6 + Math.sin(a) * r; v.box(px - 0.75, py - 0.7, Z - D / 2 + 0.1, 1.5, 1.5, D - 0.2, tone(mix(STONE, n, k), n, k, 0.09)); }
    for (let x = -109.6; x < -66; x += 1.1) { const t = x + 0.55; if (t > -91.5 && t < -83.5) continue; if (t > -78) continue; v.box(x, 23.6, Z - D / 2 - 0.2, 1.08, 1.4, D + 0.4, tone(mix(STONE, x, 2), x, 1, 0.08)); if (h2(Math.round(x), 8) > 0.35) v.box(x, 25, Z - D / 2 - 0.2, 1.08, 0.8 + h2(Math.round(x), 9) * 0.6, 0.6, tone(STONE[1], x)).box(x, 25, Z + D / 2 - 0.4, 1.08, 0.7, 0.6, tone(STONE[0], x)); for (const s of [-101, -87]) if (Math.abs(t - s) < 5.4) { const y = 16.6 + Math.sqrt(Math.max(0, 46 - (t - s) ** 2)); if (y < 23.6 && !(s === -87 && Math.abs(t - s) < 3)) v.box(x, y - 0.3, Z - D / 2 + 0.2, 1.08, 23.9 - y, D - 0.4, tone(mix(STONE, x, 5), x, 3, 0.08)); } }
  }); v.auto = true;
  leaf(() => { for (let i = 0; i < 46; i++) { const x = -109 + h2(i, 71) * 30, l = 1 + h2(i, 72) * 4.5; if (x > -92.2 && x < -83.4) continue; near.box(x, 23.8 - l, Z + D / 2 + 0.1, 0.5 + h2(i, 73) * 0.6, l, 0.24, mix(IVY, i, 2)); } });
}
/* --- the temple on its rock: six columns, half a dome, the stone that wakes the others --- */
const TX = -56, TZ = -208, TY = 19.4, gaps = {}; let altar = null, high = null; // gaps: what the dome lost, by piece
function temple(v, far, near) {
  v.auto = false; natOn("rock"); for (let k = 0; k < 12; k++) { const r = 8.6 - k * 0.24 + (k > 8 ? (k - 8) * 0.62 : 0), y = k * 1.5; for (const [a, b, w, d] of [[-r / 2, -r / 2, r, r], [-r / 2 - 0.7, -r / 4, r + 1.4, r / 2], [-r / 4, -r / 2 - 0.7, r / 2, r + 1.4]]) v.box(TX + a + (h2(k, 3) - 0.5) * 0.5, y, TZ + b + (h2(k, 4) - 0.5) * 0.5, w, 1.52, d, mix(["#7d776a", "#6f6a5f", "#88816f", "#746f63"], k, a)); } natOff(); solid(TX - 4.2, 0, TZ - 4.2, 8.4, 18, 8.4);
  surfAs(v, "stone", () => { v.box(TX - 5, TY - 1.4, TZ - 5, 10, 0.9, 10, STONE[3]); for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) v.box(TX - 5 + i * 2, TY - 0.5, TZ - 5 + j * 2, 1.98, 0.5, 1.98, tone(mix(["#dcd6c8", "#cdc7b8", "#e6e1d4"], i, j), i, j, 0.05)); }); solid(TX - 5, TY - 1.4, TZ - 5, 10, 1.4, 10);
  const COLS = [[-3.6, -3.6, 6.4], [0, -4.2, 6.4], [3.6, -3.6, 6.4], [4.2, 0, 6.4], [3.6, 3.6, 3.1], [-3.6, 3.6, 1.6], [-4.2, 0, 4.4]];
  for (const [a, b, h] of COLS) { const x = TX + a, z = TZ + b; surfAs(v, "stone", () => { v.box(x - 0.65, TY, z - 0.65, 1.3, 0.3, 1.3, STONE[1]); for (let y = 0.3; y < h - 0.01; y += 1.02) { const s = 0.92 + (h2(a * 9, y) - 0.5) * 0.08; v.box(x - s / 2, TY + y, z - s / 2, s, Math.min(1, h - y), s, tone("#ece7da", a, y, 0.06)); } if (h > 6) v.box(x - 0.7, TY + h, z - 0.7, 1.4, 0.35, 1.4, "#e4dfd2"); }); solid(x - 0.55, TY, z - 0.55, 1.1, h, 1.1); ivy(near, x, z, 0.95, 0.95, TY + h, 5, Math.round(a * 13 + b), TY); }
  surfAs(v, "stone", () => { for (let n = 0; n < 40; n++) for (let k = 0; k < 6; k++) { const a = (n / 40) * Math.PI * 2, open = Math.sin(a) > -0.05 + (k > 3 ? 0.35 : 0) || (Math.cos(a) < -0.55 && k > 1) || h2(n, k + 30) > 0.93; const el = (k / 6) * 1.35, r = 4.3 * Math.cos(el), y = TY + 6.7 + (k ? 0.72 + 4 * (Math.sin(el) - Math.sin(1.35 / 6)) : 0); const q = [TX + Math.cos(a) * r - 0.5, y, TZ + Math.sin(a) * r - 0.5, 1, k ? 0.95 : 0.8, 1, tone(k ? "#7fb5a2" : "#e4dfd2", n, k, 0.07)]; if (open) { const id = Math.floor(n / 4) + (k > 2 ? 100 : 0); (gaps[id] ??= []).push(q); } else v.box(...q); } });
  // the altar and what sleeps in it
  surfAs(v, "stone", () => v.box(TX - 0.9, TY, TZ - 0.9, 1.8, 0.35, 1.8, STONE[1]).box(TX - 0.6, TY + 0.35, TZ - 0.6, 1.2, 0.75, 1.2, "#b8b09c").box(TX - 0.75, TY + 1.1, TZ - 0.75, 1.5, 0.16, 1.5, "#e4dfd2")); solid(TX - 0.8, TY, TZ - 0.8, 1.6, 3.6, 1.6); // (and the stone that hangs over it)
  far.box(TX - 0.62, TY + 0.6, TZ - 0.62, 1.24, 0.12, 1.24, RUNE, true); altar = light(L, TX, TY + 2.6, TZ, 26, 16, RUNE, "always"); high = light(L, TX, TY + 15, TZ, 0, 26, RUNE, "always");
  // the gallows of the line down
  v.box(ZIP[0].x - 1.1, TY, TZ + 4.4, 0.24, 3.2, 0.24, "#6b4a30").box(ZIP[0].x + 0.86, TY, TZ + 4.4, 0.24, 3.2, 0.24, "#6b4a30").box(ZIP[0].x - 1.3, TY + 3, TZ + 4.36, 2.6, 0.26, 0.32, "#7d5a3c"); v.box(ZIP[1].x - 0.16, 0, ZIP[1].z + 0.6, 0.32, 3.1, 0.32, "#6b4a30").box(ZIP[1].x - 0.4, 0, ZIP[1].z + 0.4, 0.8, 0.4, 0.8, "#5d6470"); v.auto = true; solid(ZIP[1].x - 0.2, 0, ZIP[1].z + 0.6, 0.4, 3, 0.4);
  tipBox(TX - 0.9, TY, TZ - 0.9, 1.8, 3, 1.8, plate);
}
/* --- who rebuilt it: said by the stone up there and by the stele where the course starts --- */
const spell = (s) => { const n = Math.round(s), m = Math.floor(n / 60); return m ? `${m} min ${String(n % 60).padStart(2, "0")} s` : `${n} s`; };
function plate() { return built ? fiche("Les ruines reconstruites", "Elles tiennent debout jusqu'à ce que quelqu'un reprenne le parcours.", ["Dernier bâtisseur", built.name], ["Chutes", String(built.falls)], ["Temps", spell(built.seconds)]) : fiche("Les ruines suspendues", "Monte de pierre en pierre jusqu'au temple et réveille la pierre d'éveil : tout se reconstruit, et ton nom reste ici."); }
const STELE = [-55.4, -189];
function stele(v, near) {
  const [x, z] = STELE; surfAs(v, "stone", () => v.box(x - 0.85, 0, z - 0.45, 1.7, 0.3, 0.9, STONE[3]).box(x - 0.65, 0.3, z - 0.24, 1.3, 1.5, 0.48, STONE[1]).box(x - 0.52, 1.8, z - 0.2, 1.04, 0.22, 0.4, STONE[2]).box(x - 0.3, 2.02, z - 0.16, 0.6, 0.16, 0.32, STONE[2])); solid(x - 0.75, 0, z - 0.35, 1.5, 2.1, 0.7);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const w = 0.07 + h2(r, c) * 0.07; if (h2(c + 3, r) > 0.16) near.box(x - 0.5 + c * 0.17, 1.52 - r * 0.25, z + 0.235, w, 0.13, 0.02, r ? "#5d6b66" : RUNE, r === 0); } near.box(x - 0.58, 0.42, z + 0.232, 1.16, 0.05, 0.02, "#8a7f68").box(x - 0.58, 1.72, z + 0.232, 1.16, 0.05, 0.02, "#8a7f68");
  for (const [a, b] of [[-0.95, 0.35], [-0.7, 0.62], [0.8, 0.5], [0.98, 0.2], [0.4, 0.66], [-1.05, -0.1]]) bloom(L, x + a, z + b, a < 0 ? "violet" : "white", 0); tipBox(x - 0.75, 0, z - 0.4, 1.5, 2.2, 0.8, plate);
}
/* --- on the ground: a paving the grass took back, drums and blocks that did fall --- */
function fallen(v, near) {
  v.auto = false; for (let x = -110; x < -52; x += 2) for (let z = -222; z < -184; z += 2) { const e = Math.min(1, (z + 222) / 6) * (h2(x, z) > 0.62 + 0.2 * Math.abs(Math.sin(x / 9)) ? 1 : 0); if (e) surfAs(v, "stone", () => v.box(x + 0.05, -0.1, z + 0.05, 1.9, 0.14 + h2(z, x) * 0.06, 1.9, tone(mix(OLD, x, z), z, x, 0.1))); } v.auto = true;
  for (const [x, z, w, h, d] of [[-72, -186, 2.4, 1.2, 1.2], [-79.6, -188, 1.3, 1.3, 1.3], [-88, -186.4, 1.2, 0.9, 2.6], [-97, -190, 2.2, 1.5, 1.6], [-107, -194, 1.6, 1.1, 1.6], [-90.6, -204, 3.2, 1.3, 1.3], [-82, -203, 1.4, 1.4, 1.4], [-71.6, -203.6, 1.3, 1, 2.8], [-65, -201, 1.9, 1.2, 1.4], [-78.6, -216, 1.6, 1.2, 1.6], [-74, -215.4, 2.6, 1.6, 1.6]]) { surfAs(v, "stone", () => v.box(x, -0.1, z, w, h, d, tone(mix(STONE, x, z), x, z, 0.1))); leaf(() => { for (let i = 0; i < 4; i++) near.box(x + h2(i, x) * (w - 0.5), h - 0.16, z + h2(x, i) * (d - 0.5), 0.55, 0.14, 0.55, mix(IVY, i, x)); }); }
  leaf(() => { for (let i = 0; i < 70; i++) { const x = -111 + h2(i, 81) * 60, z = -222 + h2(i, 82) * 36, s = 0.4 + h2(i, 83) * 0.7; if (i % 4) near.box(x, 0, z, s, s * 0.7, s, mix(IVY, i, 3)); } }); // ivy on the floor, and a flower or three where it lets the light in
  for (let i = 0; i < 46; i++) { const x = -110 + h2(i, 81) * 58, z = -221 + h2(i, 82) * 34; for (let k = 0; k < 3; k++) bloom(L, x + h2(i, k) * 0.9, z + h2(k, i) * 0.9, i % 3 ? "violet" : "cream", 0.04); }
}
/* --- the bronze bird: a heron-like thing about to leave, 1.5 m with its plinth. Cubes of 5 cm: feathers in rows, verdigris where the rain stays --- */
function* plinth(v, near) {
  const x = SIDE[0] - 0.55, z = SIDE[1] - 0.3, y = SIDE[2]; surfAs(v, "stone", () => v.box(x - 0.62, y, z - 0.62, 1.24, 0.18, 1.24, STONE[3]).box(x - 0.48, y + 0.18, z - 0.48, 0.96, 0.4, 0.96, STONE[1]).box(x - 0.56, y + 0.58, z - 0.56, 1.12, 0.14, 1.12, STONE[2]));
  for (const s of [-1, 1]) near.box(x - 0.3, y + 0.3, z + s * 0.485 - 0.01, 0.6, 0.05, 0.02, "#b8823a").box(x + s * 0.485 - 0.01, y + 0.3, z - 0.3, 0.02, 0.05, 0.6, "#b8823a");
  const g = new T.Group(), b = new Vox(), B = ["#b8975a", "#9c7b42", "#7f6233", "#5e4726"], GREEN = ["#6fa594", "#5a8f80"], U = 0.04;
  const body = egg(0, 0.72, -0.02, 0.19, 0.19, 0.36), chest = egg(0, 0.8, 0.2, 0.15, 0.19, 0.17), neck = [limb([0, 0.88, 0.28], [0, 1.1, 0.4], 0.1, 0.075), limb([0, 1.1, 0.4], [0, 1.32, 0.3], 0.075, 0.065)], head = egg(0, 1.38, 0.36, 0.085, 0.085, 0.13), beak = limb([0, 1.37, 0.46], [0, 1.31, 0.78], 0.045, 0.02), crest = [limb([0, 1.44, 0.3], [0, 1.52, 0.02], 0.04, 0.025), limb([0, 1.4, 0.26], [0, 1.4, -0.04], 0.035, 0.025)];
  const legs = [-1, 1].flatMap((s) => [limb([s * 0.09, 0.6, 0], [s * 0.1, 0.32, -0.06], 0.06, 0.042), limb([s * 0.1, 0.32, -0.06], [s * 0.1, 0.03, 0.04], 0.04), ...[-0.1, 0, 0.1].map((t) => limb([s * 0.1, 0.025, 0.04], [s * 0.1 + t, 0.025, 0.2], 0.036)), limb([s * 0.1, 0.025, 0.04], [s * 0.1, 0.025, -0.1], 0.036)]);
  // a wing half open: an arm up and back, long feathers hanging from it, each a little shorter than the one before
  const wings = [-1, 1].flatMap((s) => [limb([s * 0.17, 0.86, 0.14], [s * 0.46, 1.16, -0.06], 0.065, 0.05), limb([s * 0.46, 1.16, -0.06], [s * 0.62, 1.1, -0.42], 0.05, 0.035), ...Array.from({ length: 9 }, (_, i) => { const t = i / 8, a = t < 0.55 ? [s * (0.2 + 0.27 * (t / 0.55)), 0.86 + 0.3 * (t / 0.55), 0.1 - 0.16 * (t / 0.55)] : [s * (0.47 + 0.15 * ((t - 0.55) / 0.45)), 1.16 - 0.06 * ((t - 0.55) / 0.45), -0.06 - 0.36 * ((t - 0.55) / 0.45)], l = 0.34 + 0.3 * t; return limb(a, [a[0] + s * 0.06 * t, a[1] - l * (0.9 - 0.35 * t), a[2] - l * (0.35 + 0.5 * t)], 0.04, 0.028); })]);
  const tail = [-2, -1, 0, 1, 2].map((i) => limb([i * 0.03, 0.7, -0.3], [i * 0.1, 0.56 + Math.abs(i) * 0.02, -0.8 + Math.abs(i) * 0.05], 0.05, 0.035)), all = [body, chest, ...neck, head, beak, ...crest, ...legs, ...wings, ...tail], nx = (q) => Math.round(q / U);
  yield* sculpt(b, [0, 0, 0], U, [0.85, 1.6, 0.95], (px, py, pz) => all.some((f) => f(px, py, pz)), (px, py, pz, up) => {
    if (beak(px, py, pz) || crest.some((f) => f(px, py, pz))) return "#dcb668"; if (legs.some((f) => f(px, py, pz))) return B[3];
    if (vnoise(px * 9 + 40, pz * 9 + py * 7 + 40) > (up ? 0.66 : 0.74)) return GREEN[nx(py) & 1]; // in patches, where water sat
    const row = (nx(pz) + 60 + Math.floor(Math.abs(nx(px)) / 2)) % 4; return tone(B[Math.min(3, (row ? (row === 3 ? 2 : 1) : 0) + (up ? 0 : 1))], nx(px), nx(py), 0.04); }); // (rows of four: a feather's light edge, its web, its shade)
  for (const s of [-1, 1]) b.box(s * 0.085 - 0.02, 1.38, 0.38, 0.04, 0.04, 0.04, RUNE, true);
  g.add(b.build()); g.position.set(x, y + 0.72, z); g.rotation.y = Math.atan2(-x, -z); L.root.add(g); solid(x - 0.5, y, z - 0.5, 1, 2, 1); light(L, x + 0.4, y + 2.6, z + 0.4, 6, 4, "#ffdca0", "always");
}
/* --- the two that drift: each its own body, and what stands on it goes with it --- */
const movers = [];
function slides() {
  for (const s of SLIDES) { const l = LEDGES[s.i], v = new Vox(), g = new T.Group(), rock = [l[0], l[1]], reach = [Math.abs(s.x), Math.abs(s.z)]; l[0] = l[1] = 0; stone(v, v, l, s.i); l[0] = rock[0]; l[1] = rock[1]; g.add(v.build()); g.position.set(rock[0], 0, rock[1]); L.root.add(g); // (at home before anyone comes near: it only drifts then)
    // its collision box is known all along its way, then follows it
    const q = solid(rock[0] - l[3] / 2 - reach[0], l[2] - 0.6, rock[1] - l[4] / 2 - reach[1], l[3] + 2 * reach[0], 0.6, l[4] + 2 * reach[1]); movers.push({ ...s, l, g, q, rest: rock }); }
}
function drifting(p) {
  for (const m of movers) { const k = REDUCED ? 0 : Math.sin((Date.now() / 1000 / m.every) * Math.PI * 2), x = m.rest[0] + m.x * k, z = m.rest[1] + m.z * k, dx = x - m.l[0], dz = z - m.l[1]; // (by the clock: everyone sees it at the same place)
    if (PH.ground && on(m.l, p) && Math.abs(dx) + Math.abs(dz) < 1) { p.x += dx; p.z += dz; }
    m.l[0] = x; m.l[1] = z; m.g.position.set(x, 0, z); Object.assign(m.q, { 0: x - m.l[3] / 2, 2: z - m.l[4] / 2, 3: x + m.l[3] / 2, 5: z + m.l[4] / 2 }); }
}

/* --- what moves: the letters that light up under you, the stones adrift, the line down --- */
let letters = null, drift = [], bar = null, said = 0; const ON = new T.Color(RUNE), OFF = new T.Color("#4a9a90"), C = new T.Color(), M = new T.Matrix4(), lit = [];
function runes() {
  const at = []; [...LEDGES, SIDE].forEach(([x, z, y, w, d, kind], i) => { if (kind === "T") return; for (const [a, b, l, q] of [[0, d / 2, w, 0], [0, -d / 2, w, 0], [w / 2, 0, d, 1], [-w / 2, 0, d, 1]]) at.push([i, x + a, y - 0.2, z + b, q ? 0.06 : l * 0.72, q ? l * 0.72 : 0.06]); });
  letters = new T.InstancedMesh(new T.BoxGeometry(1, 0.12, 1), new T.MeshBasicMaterial({ toneMapped: false }), at.length); letters.userData.at = at; letters.raycast = () => { /* the pointer goes through */ }; at.forEach(([, x, y, z, w, d], k) => { letters.setMatrixAt(k, M.makeScale(w, 1, d).setPosition(x, y, z)); letters.setColorAt(k, OFF); }); letters.frustumCulled = false; letters.castShadow = false; L.near.add(letters);
}
/* --- the finish. What the dome lost hangs around it, asleep; the stone wakes, every piece flies home, the light goes up, runs down the course from stone to
   stone, and a crown closes over it all. What stays, until someone takes the course again: the dome whole, its seams lit, the column and its crown, seen from the castle --- */
const WAKE = { hit: 1.5, home: 2, each: 0.1, fly: 0.75, run: 3.3, per: 0.13, crown: 5, sign: 5.9, len: 9.6 }; // seconds
const GOLD = "#ffcf6a", HOVER = TY + 3.1; let pieces = [], eye = null, sky = null, sparks = null, show = null, rays = null, spin = 0;
// built: who finished last ({ name, falls, seconds }), until someone takes the course again. grown: how much of it stands, 0 to 1
let built = kept("ruins").last ?? null, grown = built ? 1 : 0;
function heard(by) { if (!by === !built && by?.name === built?.name && by?.seconds === built?.seconds) return; const was = built; built = by; keepLast(); if (!was !== !by && L.d < 90 && !show) { play(by ? "wake" : "missed", V(TX, TY, TZ), by ? 0.7 : 0.5); if (!by) play("stone", V(TX, TY, TZ), 0.6, 0.7); } }
function keepLast() { kept("ruins").last = built; keep(); }
function mend() {
  pieces = Object.values(gaps).map((list, i) => {
    const v = new Vox(), c = [0, 1, 2].map((k) => list.reduce((n, q) => n + q[k] + q[k + 3] / 2, 0) / list.length);
    surfAs(v, "stone", () => { for (const [x, y, z, w, h, d, col] of list) v.box(x - c[0], y - c[1], z - c[2], w, h, d, col); }); list.forEach(([x, y, z, w, , d], k) => { if (k % 2 === 0) v.box(x - c[0] - 0.02, y - c[1], z - c[2] - 0.02, w + 0.04, 0.08, d + 0.04, RUNE, true); });
    const g = v.build(); L.root.add(g); return { g, c, a: h2(i, 41) * 6.283, r: 7.6 + h2(i, 42) * 3.4, y: TY + 8.6 + h2(i, 43) * 6, n: i }; });
  pieces.sort((p, q) => p.c[1] - q.c[1] || p.n - q.n).forEach((p, i) => (p.n = i)); // home from the bottom up
  const s = new Vox(); surfAs(s, "stone", () => s.box(-0.42, -0.42, -0.42, 0.84, 0.84, 0.84, "#3f5a5e")); for (const a of [-0.2, 0.14]) { s.box(-0.44, a, -0.44, 0.88, 0.07, 0.88, RUNE, true); s.box(a, -0.44, -0.44, 0.07, 0.88, 0.88, RUNE, true); } s.box(-0.24, -0.5, -0.24, 0.48, 1, 0.48, GOLD, true);
  eye = s.build(); L.root.add(eye); sky = beacon(L.root, TX, HOVER + 0.6, TZ, { ring: 12.6, wide: 5.6, col: RUNE, gold: GOLD }); sparks = new Glow(330, L.root); rays = new Rays(80, L.root);
}
// t: seconds into the finish, null the rest of the time. Away from it all goes by `grown`: piece after piece from the bottom up, and down again
function shine(t, dt) {
  if (t !== null) grown = 1; else if (grown !== (built ? 1 : 0)) grown = REDUCED ? (built ? 1 : 0) : clamp(grown + (built ? dt : -dt) / 2.6);
  const now = simT, W = WAKE, wild = t === null ? 0 : smooth(t / W.hit); spin += t !== null && t < W.home + 2 ? 0.03 + wild * 0.05 : REDUCED ? 0 : 0.0016;
  for (const p of pieces) { const go = t === null ? smooth(grown * 2.4 - (p.n / pieces.length) * 1.4) : out((t - W.home - p.n * W.each) / W.fly), a = p.a + spin, r = p.r + (t !== null && go < 1 ? Math.sin(wild * 3.14) * 2 : 0), bob = REDUCED ? 0 : Math.sin(now * 0.6 + p.n) * 0.4 * (1 - go);
    p.g.position.set(TX + Math.cos(a) * r + (p.c[0] - TX - Math.cos(a) * r) * go, p.y + bob + (p.c[1] - p.y) * go + Math.sin(go * 3.14) * 1.5, TZ + Math.sin(a) * r + (p.c[2] - TZ - Math.sin(a) * r) * go); p.g.rotation.set((1 - go) * 0.5 * Math.sin(p.a * 3), (1 - go) * (a * 1.5), (1 - go) * 0.4 * Math.cos(p.a * 5)); }
  const up = t === null ? smooth(grown) : smooth(t / 1.3), turn = now * (REDUCED ? 0 : 0.5) + wild * 9; eye.position.set(TX, TY + 1.72 + up * (HOVER - TY - 1.72) + (REDUCED ? 0 : Math.sin(now * 1.3) * 0.05 * up), TZ); eye.rotation.set(up * 0.6, turn, up * 0.6);
  // the beam sleeps low over the altar, goes out as the stone draws breath, and shoots up
  const beat = 0.16 + 0.05 * Math.sin(now * 1.6); if (t === null) sky(now, beat + (0.7 - beat) * smooth(grown), 0.13 + 0.87 * out(grown * 2 - 1), grown * 2 - 1); else if (t < W.hit) sky(now, beat * (1 - smooth(t / 0.8)), 0.13, 0); else sky(now, 0.7 + 0.3 * (1 - smooth((t - 7) / 2)) + 0.5 * Math.max(0, 1 - (t - W.hit) / 0.5), out((t - W.hit) / 0.7), smooth((t - W.crown) / 1.1));
  const flash = t === null || t < W.hit ? 0 : Math.exp(-(t - W.hit) * 1.4); altar.i = t !== null && t < W.hit ? 26 * (1 - 0.8 * wild) : (t === null ? 26 + 18 * grown : 44) + 130 * flash; altar.d = 16 + (t === null ? 8 * grown : 8) + 16 * flash;
  high.i = 34 * (t === null ? clamp(grown * 2 - 1) : smooth((t - W.crown) / 1.1)) + 60 * flash; // what the column and its crown throw on the dome
  sparks.begin(); rays.begin(now); if (t !== null) {
    if (t < W.hit) for (let i = 0; i < 90; i++) { const u = (t - h2(i, 51) * 0.9) / 0.6; if (u < 0 || u > 1) continue; const a = h2(i, 52) * 6.283 + u * 2.4, r = (5 + h2(i, 53) * 9) * (1 - u) ** 1.5; sparks.put(TX + Math.cos(a) * r, HOVER + (h2(i, 54) - 0.3) * 9 * (1 - u), TZ + Math.sin(a) * r, 0.16, 0.16, 0.16 + 0.9 * (1 - u) * u, i % 3 ? RUNE : GOLD, -a, 0.3); } // drawn in
    spray(sparks, t, W.hit, TX, HOVER, TZ, 130, 15, 9, [GOLD, RUNE, "#ffffff"], 5); for (const p of pieces) spray(sparks, t, W.home + p.n * W.each + W.fly * 0.8, p.c[0], p.c[1], p.c[2], 7, 4, 4, [GOLD, RUNE], p.n + 20);
    { const u = (t - W.hit) / 2.2; if (u > 0 && u < 1) for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.283, r = 2 + 46 * out(u), x = TX + Math.cos(a) * r, z = TZ + Math.sin(a) * r, s = 1 - u, y = r < 5 ? TY : groundAt(x, z); rays.put(x, y, z, 0.5 + r * 0.045, 2.6 * s + 0.4, i % 2 ? RUNE : GOLD, 0.9 * s); if (i % 2) sparks.put(x, y + 0.5 + s, z, 0.3 * s, 0.4 * s, 0.3 * s, GOLD, a + t * 3, 0.2); } } // a ring over the land
    LEDGES.forEach(([x, z, y, w, d], i) => { const u = (t - W.run - (END - i) * W.per) / 0.9; if (i === END || u < 0 || u > 1) return; const h = 9 * Math.sin(Math.min(1, u * 1.4) * 1.57), s = 1 - u; rays.put(x, y, z, Math.min(w, d) * 0.36, h, i % 2 ? GOLD : RUNE, 1.1 * s); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) sparks.put(x + (a * w) / 2.3, y + h * 0.6 * u + 0.3, z + (b * d) / 2.3, 0.2 * s, 0.34 * s, 0.2 * s, i % 2 ? GOLD : RUNE, t * 4, 0.2); });
  } sparks.end(); rays.end();
}
function wake() {
  const k = kept("ruins"), was = k.best, W = WAKE, mine = falls, better = was == null || mine < was, time = clock; if (better) k.best = mine; SITE.me.read(); run = false;
  const done = () => { built = { name: SITE.me.read().data?.name ?? "Toi", falls: mine, seconds: Math.round(time * 10) / 10 }; grown = 1; keepLast(); }; tell("ruines", "end", mine); // (the server answers with its own time and your name)
  if (REDUCED) { done(); play("wake", null, 0.5); play("crown", null, 0.4); return; }
  const many = (n) => `chute${n > 1 ? "s" : ""}`; // (told after the finish: until then it is as it was)
  done(); show = ceremony({ len: W.len, draw: shine, done: () => { show = null; }, // (who wakes it next is heard meanwhile)
    keys: [[0.9, -50.8, 25.6, -200.2, TX, 21.6, TZ], [W.hit, -51.6, 24.6, -201.4, TX, 22.1, TZ], [2.2, -53, 26.5, -189, TX, 27, TZ], [3.6, -64, 30, -181, -57, 27.5, TZ], [5, -80, 33, -171, -74, 22, -206], [6.3, -77, 32, -170, -76, 35, TZ], [W.len, -74, 31, -167, -73, 36, TZ]] /* at the end the temple stands right of the banner */,
    cues: [[0, () => play("gather", null, 0.5)], [W.hit, () => play("wake", null, 0.75)], ...pieces.map((p) => [W.home + p.n * W.each + W.fly * 0.85, () => { play("stone", null, 0.5, 0.8); if (p.n % 2 === 0) play("harp-" + (1 + Math.round((p.n * 7) / Math.max(1, pieces.length - 1))), null, 0.34); }]), ...LEDGES.slice(0, END).map((l, i) => [W.run + (END - i) * W.per + 0.5, () => play("stone", null, 0.3, 1.15)]), [W.crown, () => play("crown", null, 0.6)]],
    sign: { at: W.sign, title: "Les ruines s'éveillent", counts: [[`${END} / ${END}`, "pierres"], [String(mine), many(mine)], [spell(time), "de montée"], ...(was == null ? [] : [[String(Math.min(was, mine)), better ? "nouveau record" : "ton record"]])], date: "", say: "Le dôme est refermé. Sa lumière se voit depuis le château." } });
}
function adrift() { // what hangs in the air for the eye only, well over the course
  for (let g = 0; g < 3; g++) { const v = new Vox(); for (let i = 0; i < 6; i++) { const n = g * 6 + i, x = -108 + h2(n, 90) * 50, z = -218 + h2(n, 91) * 26, y = 22 + h2(n, 92) * 12, s = 0.7 + h2(n, 93) * 1.5; surfAs(v, "stone", () => v.box(x, y, z, s * 1.5, s * 0.6, s, tone(mix(STONE, n), n)).box(x + s * 0.2, y - s * 0.5, z + s * 0.12, s, s * 0.52, s * 0.7, tone(mix(STONE, n, 4), n, 2)).box(x + s * 0.45, y - s * 0.85, z + s * 0.26, s * 0.5, s * 0.36, s * 0.4, STONE[3])); } const m = v.build(false); L.root.add(m); drift.push(m); }
}
function line() {
  const d = ZIP[1].clone().sub(ZIP[0]), l = d.length(), m = new T.Mesh(new T.BoxGeometry(0.07, 0.07, l), new T.MeshLambertMaterial({ color: "#c9b083" })); m.position.copy(ZIP[0]).add(ZIP[1]).multiplyScalar(0.5); m.lookAt(ZIP[1]); L.root.add(m);
  bar = new T.Group(); const b = new T.Mesh(new T.BoxGeometry(0.9, 0.09, 0.09), new T.MeshLambertMaterial({ color: "#8a6a4a" })), r = new T.Mesh(new T.BoxGeometry(0.06, 0.6, 0.06), b.material); b.position.y = -0.6; r.position.y = -0.3; bar.add(b, r); bar.position.copy(ZIP[0]); L.root.add(bar);
}

/* --- the course: where you last stood, the fall that puts you back there, the ways down --- */
// run: a climb that counts, from its second stone; clock: how long it has lasted
let at = -1, falls = 0, run = false, clock = 0, air = 0, zip = null, rope = null, top = 0; const on = ([x, z, y, w, d], p) => Math.abs(p.y - y) < 0.12 && Math.abs(p.x - x) < w / 2 + 0.3 && Math.abs(p.z - z) < d / 2 + 0.3;
function offer() {
  const p = player.position; if (zip || rope) return null;
  if (at === END && Math.hypot(p.x - ZIP[0].x, p.z - ZIP[0].z) < 1.7) return { text: "se laisser filer jusqu'en bas", run: () => { zip = { t: 0 }; snd("cloth2", null, 0.5); } };
  if (run && at === END && Math.hypot(p.x - TX, p.z - TZ) < 2.1) return { text: "réveiller la pierre", run: wake };
  if (!kept("ruins").bird && p.distanceTo(BIRD.at) < BIRD.r) return { text: "regarder l'oiseau de bronze", secret: true, run: () => { kept("ruins").bird = true; keep(); said = 8; snd("bookFlip2", null, 0.5); burst(V(SIDE[0], SIDE[2] + 2, SIDE[1]), "#f5d76e", 18, 2.6); } };
  if (PH.ground && REST.includes(at) && Math.hypot(p.x - ropeX(LEDGES[at]), p.z - ropeZ(LEDGES[at])) < 2.6) return { text: "redescendre à la corde", run: down }; return null;
}
const ropeX = (l) => l[0] + l[3] / 2 - 0.45, ropeZ = (l) => l[1] + l[4] / 2; // (where ledge() draws it, and nowhere else)
// the second stone: the climb counts from here, and what the last one rebuilt comes apart
function begin() { run = true; clock = 0; falls = 0; if (built) { built = null; keepLast(); play("missed", V(TX, TY, TZ), 0.5); play("stone", null, 0.5, 0.7); burst(V(TX, TY + 7, TZ), RUNE, 20, 4); } tell("ruines", "start"); }
function down() { const l = LEDGES[at]; rope = { z: ropeZ(l) + 0.6, x: ropeX(l) }; snd("cloth1", null, 0.5); }
function put(i) { const [x, z, y] = LEDGES[i], n = LEDGES[Math.min(END, i + 1)]; player.position.set(x, y + 0.02, z); player.rotation.y = Math.atan2(n[0] - x, n[1] - z); PH.vy = 0; PH.ground = true; burst(V(x, y + 0.4, z), RUNE, 14, 2.2); }
function step(dt, close) {
  const t = show && playing() === show ? show.t : null; if (t !== null) show.step(); else shine(null, dt); if (run && !S.tp) clock += dt;
  if (said > 0) said -= dt; if (!close) { if (at >= 0) { at = -1; falls = 0; run = false; hud(null); } return; }
  const p = player.position; drifting(p); if (S.tp || (S.intro && !show)) { zip = rope = null; at = -1; }
  const limbs = player.userData.limbs, arms = (a) => { if (limbs) limbs[2].rotation.x = limbs[3].rotation.x = a; };
  if (zip) { // it gathers speed, slows down before the post
    const l = ZIP[0].distanceTo(ZIP[1]); zip.v = Math.min(13, (zip.v ?? 2) + 9 * dt); zip.t += Math.min(zip.v, 3 + (1 - zip.t) * 30) * dt / l; const t = Math.min(1, zip.t); bar.position.lerpVectors(ZIP[0], ZIP[1], t); p.set(bar.position.x, bar.position.y - 2.5, bar.position.z); player.rotation.y = Math.atan2(ZIP[1].x - ZIP[0].x, ZIP[1].z - ZIP[0].z); PH.vy = 0; PH.ground = false; arms(-3);
    if (t >= 1) { zip = null; at = -1; falls = 0; run = false; p.y = Math.max(p.y, groundAt(p.x, p.z)); }
  } else if (bar.position.distanceTo(ZIP[0]) > 0.05) bar.position.lerp(ZIP[0], 1 - Math.exp(-dt * 1.2));
  if (rope) { const g = groundAt(rope.x, rope.z); p.x += (rope.x - p.x) * Math.min(1, dt * 14); p.z += (rope.z - p.z) * Math.min(1, dt * 14); PH.vy = 0; PH.ground = false; if (Math.abs(p.z - rope.z) < 0.15) p.y = Math.max(g, p.y - 7 * dt); arms(-2.6); if (p.y <= g + 0.01) { rope = null; at = -1; falls = 0; run = false; PH.ground = true; } }
  if (!zip && !rope) {
    const flew = PH.ground && air > 0.25; air = PH.ground ? 0 : air + dt; // (a quarter of a second: a jump, not a step down)
    if (PH.ground) { const i = LEDGES.findIndex((l) => on(l, p)); if (i >= 0) { if (i !== at) lit[i] = 1; if (flew) { play(i === at ? "landing" : "stone", null, i === at ? 0.35 : 0.6); if (i !== at && i % 3 === 0) play("landing", null, 0.25); } at = i; if (i === 0) { falls = 0; run = false; } if (i === 1 && !run) begin(); } else if (at === 0 || at === 1) { at = -1; run = false; } }
    if (at > 1 && p.y < LEDGES[at][2] - 3) { falls++; put(at); play("missed", null, 0.5); }
  }
  if (show) { player.rotation.y = Math.atan2(TX - p.x, TZ - p.z); arms(-2.7 * smooth((show.t - 0.6) / 0.7)); }
  top = at > 0 ? at : 0; hud(at > 0 && !show ? [["Pierre", `${top} / ${END}`], ["Chutes", String(falls)], ...(run ? [["Temps", spell(clock)]] : []), ...(kept("ruins").best != null ? [["Record", `${kept("ruins").best} chute${kept("ruins").best > 1 ? "s" : ""}`]] : [])] : null);
  // the letters: lit where you have been, all of them in a wave when the stone wakes
  if (at < 0) lit.length = 0; letters.userData.at.forEach(([i], k) => { const w = show ? Math.max(0, 1 - Math.abs(show.t - WAKE.run - (END - Math.min(i, END)) * WAKE.per - 0.3) / 0.5) * 1.6 : 0, rest = grown > 0.5 && !show || (show && show.t > WAKE.run + (END - Math.min(i, END)) * WAKE.per) ? 0.62 : 0.12, n = i === at + 1 && at >= 0 ? 0.45 + 0.35 * Math.sin(simT * 5) : 0, a = Math.max(lit[i] ? 1 : 0, w, n, rest); letters.setColorAt(k, C.copy(OFF).lerp(ON, a).multiplyScalar(0.6 + a)); });
  for (const m of movers) letters.userData.at.forEach(([i, x, y, z, w, d], k) => { if (i === m.i) letters.setMatrixAt(k, M.makeScale(w, 1, d).setPosition(x + m.l[0] - m.rest[0], y, z + m.l[1] - m.rest[1])); }); letters.instanceMatrix.needsUpdate = true; letters.instanceColor.needsUpdate = true;
  if (!REDUCED) drift.forEach((m, k) => { m.position.y = Math.sin(simT * 0.5 + k * 2.1) * 0.7; });
}
