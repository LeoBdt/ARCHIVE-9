import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, Vox, add, h2, sh, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { person, player, stride } from "../actors/people.js";
import { PH } from "../actors/physics.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { Glow, ceremony, playing, smooth } from "./outings-finish.js";
import { play } from "./outings-sounds.js";
import { bay, bed, bloom, boards as planks, egg, hud, keep, kept, lamp, lantern, light, limb, mix, nearWay, outing, painted, raise, rope as cord, sculpt, seat, seconds, sign, soft, tone, wall, way } from "./outings.js";
import { tipBox } from "./surroundings.js";

/* ---------- the racecourse (a trial: trial/trials/hippodrome.ts) ----------
   The eastern meadows, north of the watchtower's rock: an oval of sand of 73 × 37 m with six hedges, stands on its north side, a bell at the line.
   The track is a line with a distance along it (s, from the finish line, eastwards) and a distance off it (o, outwards): everything stands by those two. */
const CX = 180, CZ = -58, HALF = 18, R = 15, W = 3.5, TURN = Math.PI * R, LAP = 4 * HALF + 2 * TURN, LAPS = 2;
const N_Z = CZ - R; // the north straight, in front of the stands
// from a place to the track: [s, o]
function onTrack(x, z) {
  const u = x - CX, w = z - CZ;
  if (Math.abs(u) <= HALF) return w < 0 ? [u >= 0 ? u : LAP + u, -w - R] : [HALF + TURN + (HALF - u), w - R];
  const e = u > 0, a = Math.atan2(w, u - (e ? HALF : -HALF)), d = Math.hypot(u - (e ? HALF : -HALF), w);
  return [e ? HALF + (a + Math.PI / 2) * R : HALF * 3 + TURN + ((a < 0 ? a + 2 * Math.PI : a) - Math.PI / 2) * R, d - R];
}
// and back: [x, z, the way it runs]
function at(s, o = 0) {
  s = ((s % LAP) + LAP) % LAP; const r = R + o;
  if (s < HALF) return [CX + s, CZ - r, 0]; if (s < HALF + TURN) { const a = (s - HALF) / R - Math.PI / 2; return [CX + HALF + Math.cos(a) * r, CZ + Math.sin(a) * r, a + Math.PI / 2]; }
  if (s < 3 * HALF + TURN) return [CX + HALF - (s - HALF - TURN), CZ + r, Math.PI]; if (s < 3 * HALF + 2 * TURN) { const a = (s - 3 * HALF - TURN) / R + Math.PI / 2; return [CX - HALF + Math.cos(a) * r, CZ + Math.sin(a) * r, a + Math.PI / 2]; }
  return [CX - LAP + s, CZ - r, 0];
}
const core = (x, z) => Math.hypot(Math.max(0, Math.abs(x - CX) - HALF), z - CZ), STAND = [160, -89, 200, -77];
const inStand = (x, z, m = 0) => x > STAND[0] - m && x < STAND[2] + m && z > STAND[1] - m && z < STAND[3] + m;
const WAY = [[100, -50], [112, -52], [124, -57], [138, -58]], GATE = 137, HEDGES = [HALF + TURN / 2, HALF + TURN + 9, HALF + TURN + 27, 3 * HALF + TURN * 1.5, LAP - 11, 13];
const BAY = bay([132, -96, 224, -30], (x, z) => core(x, z) < R + W + 5.5 || inStand(x, z, 2) || (x < 172 && Math.abs(z - CZ) < 14));

const L = outing({
  id: "hippodrome", name: "L'hippodrome", at: [180, -58], r: 42, box: [98, -98, 226, -28], flat: [[130, -92, 222, -36]], carve: BAY.carve, taken: BAY.taken,
  felled: (x, z) => core(x, z) < R + W + 4 || inStand(x, z, 3) || nearWay(WAY, 4.2)(x, z) || (x > 130 && x < 146 && Math.abs(z - CZ) < 7) || (x > 127 && x < 145 && z > -77 && z < -41), // (and round the paddock and the stall: a crown is 4 m wide)
  under: (p) => (p.y > 0.15 && inStand(p.x, p.z) ? "wood" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const LUCKY = { name: "Le fer du champion", at: { x: 191.2, y: 0, z: -86.6 }, r: 1.8, hint: "Derrière les tribunes, là où personne ne passe", text: () => "Un fer à cheval doré, perdu le jour de l'ouverture. Celui qui le portait court peut-être encore." };

export function* init() {
  yield* raise(L, function* (v, far, near) { yield* track(v, near); yield; stands(v, far); yield; finish(v, far); yield; infield(v, far, near); yield; approach(v, far, near); yield; yield* paddock(v, far, near); yield; drinks(v, far, near); yield; });
  yield; sign(L, 103.6, -46.6, "L'hippodrome", [124, -57]); yield; boards(); yield; ghostUp(); yield; barrier(); yield; heads(); yield; lamps = new Glow(30, L.root); yield; slips = new Glow(150, L.root, true); yield;
  L.offer = offer; L.step = step;
}

/* --- the sand, the two rails, the hedges --- */
const SAND = ["#cfae7c", "#c8a673", "#d5b586"], WHITE = "#f3f0e7";
function* track(v, near) {
  v.auto = false; natOn("earth");
  for (let x = CX - 38; x < CX + 38; x++, yield) for (let z = CZ - 20; z < CZ + 20; z++) {
    const o = [0, 1, 2, 3].map((i) => Math.abs(core(x + 0.25 + (i & 1) * 0.5, z + 0.25 + (i >> 1) * 0.5) - R)), c = mix(SAND, x, z);
    if (o.every((d) => d < W)) v.top(x, 0.04, z, 1, 1, c); else o.forEach((d, i) => { if (d < W) v.top(x + (i & 1) * 0.5, 0.04, z + (i >> 1) * 0.5, 0.5, 0.5, c); });
  }
  natOff();
  // where they ran: three darker furrows, raked along the way
  for (let s = 0; s < LAP; s += 0.5, yield) for (const o of [-1.7, 0.1, 1.8]) if (h2(s, o) > 0.24) { const [x, z] = at(s, o + Math.sin(s * 0.13 + o) * 0.25); near.top(x - 0.2, 0.05, z - 0.2, 0.42, 0.42, h2(o, s) > 0.5 ? "#c19f6d" : "#c5a370"); }
  // the line: two rows of black and white squares
  for (let i = 0; i < 14; i++) for (const k of [0, 1]) v.top(CX - 0.5 + k * 0.5, 0.055, N_Z - W + i * 0.5, 0.5, 0.5, (i + k) % 2 ? "#26262e" : WHITE);
  v.auto = true;
  // the rails: a post every 2.5 m, a flat top. Open at the gate in the west, and between the line and the stands
  for (const [o, y] of [[W + 0.35, 1.05], [-W - 0.35, 0.95]]) {
    const len = LAP * ((R + o) / R), n = Math.round(len / 0.5); let last = null;
    for (let i = 0; i < n; i++, yield) {
      const s = (i / n) * LAP, [x, z] = at(s, o); if (o > 0 ? (z < CZ - R && Math.abs(x - CX) < 4) || (x < CX - HALF - R && Math.abs(z - CZ) < 3) : Math.abs(z - CZ) < 1.6 && x < CX) { last = null; continue; }
      const straight = Math.abs(x - CX) < HALF; if (straight && i % 5) { /* the straight's rail is one plank per span */ } else if (straight) { const x1 = at(s + (2.5 * LAP) / len, o)[0], a = Math.max(CX - HALF, Math.min(x, x1)), b = Math.min(CX + HALF, Math.max(x, x1)); rail(v, a, z - 0.07, b - a, 0.14, y); }
      else rail(v, x - 0.3, z - 0.3, 0.6, 0.6, y, last); last = [x, z];
      if (i % 5 === 0) v.box(x - 0.09, 0, z - 0.09, 0.18, y - 0.02, 0.18, WHITE);
    }
  }
  // the hedges: clipped box between two white posts, flowers on top
  for (const s of HEDGES) { yield; const [x, z, a] = at(s, 0), ns = Math.abs(Math.cos(a)) > 0.7, w = ns ? 0.9 : 2 * W - 0.3, d = ns ? 2 * W - 0.3 : 0.9; v.auto = false; natOn("bush");
    for (let i = 0; i < 7; i++) { const t = -W + 0.15 + i * ((2 * W - 0.3) / 7), l = (2 * W - 0.3) / 7, h = 0.8 + h2(i, s) * 0.12; v.box(x + (ns ? -0.4 : t), 0.03, z + (ns ? t : -0.4), ns ? 0.8 : l, h, ns ? l : 0.8, mix(["#2f6b34", "#37763a", "#2a6030"], i, s)); for (let k = 0; k < 3; k++) bloom(L, x + (ns ? -0.3 + h2(k, i) * 0.6 : t + h2(k, i) * l), z + (ns ? t + h2(i, k) * l : -0.3 + h2(i, k) * 0.6), ["white", "gold", "red"][(k + i) % 3], h - 0.2); } // (sunk in the leaves: only their heads come out)
    natOff(); v.auto = true; solid(x - w / 2, 0, z - d / 2, w, 0.86, d);
    for (const o of [-W + 0.02, W - 0.02]) { const [px, pz] = at(s, o); v.box(px - 0.14, 0, pz - 0.14, 0.28, 1.35, 0.28, WHITE).box(px - 0.2, 1.35, pz - 0.2, 0.4, 0.22, 0.4, "#b3202f"); } }
}
function rail(v, x, z, w, d, y, from = null) {
  const a = v.auto; v.auto = false; if (w > 0.7 || !from) v.box(x, y - 0.14, z, w, 0.14, d, WHITE).box(x + (w > 0.7 ? 0 : 0.2), y - 0.56, z + (w > 0.7 ? 0.03 : 0.2), w > 0.7 ? w : 0.2, 0.09, w > 0.7 ? 0.08 : 0.2, "#e2dccb");
  else { // round the turns: a step of a quarter of a metre at a time
    const [fx, fz] = from, cx = x + w / 2, cz = z + d / 2, mx = Math.min(fx, cx) - 0.08, mz = Math.min(fz, cz) - 0.08; const lx = Math.abs(cx - fx), lz = Math.abs(cz - fz);
    if (lx >= lz) { v.box(mx, y - 0.14, fz - 0.08, lx + 0.16, 0.14, 0.16, WHITE).box(mx, y - 0.56, fz - 0.05, lx + 0.12, 0.09, 0.1, "#e2dccb"); if (lz > 0.05) v.box(cx - 0.08, y - 0.137, mz, 0.16, 0.134, lz + 0.16, WHITE); } else { v.box(fx - 0.08, y - 0.14, mz, 0.16, 0.14, lz + 0.16, WHITE).box(fx - 0.05, y - 0.56, mz, 0.1, 0.09, lz + 0.12, "#e2dccb"); if (lx > 0.05) v.box(mx, y - 0.137, cz - 0.08, lx + 0.16, 0.134, 0.16, WHITE); }
  }
  v.auto = a; solid(x, 0, z, w, y, d);
}

/* --- the stands: five tiers under a striped awning, a tower at each end, the straw public --- */
const [SX0, , SX1] = STAND, TIERS = 5, TH = 0.7, TD = 1.3, FRONT = -78.6, REDW = "#b3202f", WOOD = ["#7a5a3a", "#74552f", "#6b4527"];
const crowd = [];
function stands(v, far) {
  const back = FRONT - TIERS * TD;
  for (let i = 0; i < TIERS; i++) { const y = (i + 1) * TH, z = FRONT - (i + 1) * TD;
    v.auto = false; for (let x = SX0 + 4; x < SX1 - 4; x += 2) { v.box(x, y - 0.16, z, 1.98, 0.16, TD, tone(WOOD[(i + x / 2) % 3 | 0], x, i)); v.box(x, y - TH, z + TD - 0.14, 1.98, TH - 0.16, 0.12, tone("#5a3a1e", x, i)); } v.auto = true;
    solid(SX0 + 4, i ? y - 0.3 : 0, z, 32, i ? 0.3 : y, TD);
    // the seats' own planks, but where the two flights go up
    for (const [a, b] of [[164.4, 169], [171.2, 188.8], [191, 195.6]]) if (i) { v.auto = false; v.box(a, y, z + 0.1, b - a, 0.42, 0.5, tone("#8a6a45", a, i)).box(a, y + 0.42, z + 0.06, b - a, 0.1, 0.62, "#9a7a52"); v.auto = true; solid(a, y, z + 0.06, b - a, 0.52, 0.62); seat((a + b) / 2, y + 0.52, z + 0.42, 0, b - a); }
    for (const x of [169.1, 188.9]) { v.auto = false; v.box(x, y - 0.35, z + TD - 0.62, 2, 0.35, 0.6, "#8a6a45"); v.auto = true; solid(x, y - TH, z + TD - 0.02, 2, 0.35, 0.6); v.auto = false; v.box(x, y - TH, z + TD, 2, 0.34, 0.58, "#7d5e3b"); v.auto = true; } }
  // the back wall: boards, and one missing at the east end
  v.auto = false; for (let x = SX0 + 4; x < SX1 - 4; x++) if (x < 193 || x > 194) v.box(x + 0.02, 0, back - 0.3, 0.96, 7.4 + (x % 2 ? 0.12 : 0), 0.26, tone(WOOD[x % 3], x, 7, 0.08)); for (const y of [1.2, 4.6]) v.box(SX0 + 4, y, back - 0.42, 29, 0.24, 0.14, "#4a2f18"); v.auto = true;
  solid(SX0 + 4, 0, back - 0.3, 29, 7.4, 0.3); solid(194, 0, back - 0.3, 2, 7.4, 0.3);
  // banners of the kingdom's colours on the back wall, seen over the last tier
  surfAs(v, "cloth", () => { for (let i = 0; i < 7; i++) { const x = 166 + i * 4.4, c = [REDW, "#1d4f7a", "#d9b84a", "#1f6a45"][i % 4]; v.box(x, 4.9, back - 0.02, 1.7, 2.3, 0.07, c).box(x + 0.25, 4.55, back - 0.02, 1.2, 0.36, 0.07, c).box(x + 0.6, 4.2, back - 0.02, 0.5, 0.36, 0.07, c).box(x + 0.45, 5.6, back + 0.05, 0.8, 0.8, 0.04, WHITE); } });
  // the awning: stripes that climb backwards in steps, a scalloped edge
  const posts = [164.2, 172, 179.85, 187.8, 195.4];
  for (const x of posts) { v.box(x, 0, FRONT + 0.1, 0.4, 7.2, 0.4, WHITE).box(x - 0.1, 0, FRONT, 0.6, 0.5, 0.6, "#8d8d98").box(x - 0.12, 6.9, FRONT - 0.02, 0.64, 0.3, 0.64, "#d9b84a"); v.box(x + 0.08, 7.2, back - 0.2, 0.24, 0.24, FRONT - back + 0.5, "#6b4527"); }
  surfAs(far, "cloth", () => { for (let x = SX0 + 3; x < SX1 - 3; x += 1.5) { const c = Math.round((x - SX0) / 1.5) % 2 ? REDW : WHITE; for (let k = 0; k < 7; k++) far.box(x, 7.43 + k * 0.26, FRONT + 1 - k * 1.28, 1.5, 0.28, 1.34, c); far.box(x, 6.75, FRONT + 2.2, 1.5, 0.72, 0.1, c).box(x + 0.25, 6.45, FRONT + 2.2, 1, 0.32, 0.1, c); } });
  solid(SX0 + 3, 7.7, back - 0.6, 34, 3, FRONT - back + 3); // the camera stays out of the cloth
  // a tower at each end: a drum of stone, a room of timber, a striped tent for a roof, a pennant
  for (const x of [SX0 - 0.4, SX1 - 4.6]) { const z = -84.4, m = x + 2.5, n = z + 2.5;
    wall(v, x, 0, z, 5, 5, 5, "#7d7d8c"); v.auto = false; v.box(x - 0.25, 0, z - 0.25, 5.5, 0.7, 5.5, "#6b6b75").box(x - 0.3, 5, z - 0.3, 5.6, 0.4, 5.6, "#9a9aa6");
    v.box(x + 0.1, 5.4, z + 0.1, 4.8, 3.4, 4.8, "#e9e4d6"); for (const a of [0, 2.2, 4.4]) for (const b of [0, 4.4]) v.box(x + a, 5.4, z + b, 0.6, 3.4, 0.6, "#5a3a1e").box(x + b, 5.4, z + a, 0.6, 3.4, 0.6, "#5a3a1e"); v.box(x - 0.02, 7, z - 0.02, 5.04, 0.35, 5.04, "#5a3a1e");
    for (const [a, b, w, d] of [[1, 4.85, 1.1, 0.12], [2.9, 4.85, 1.1, 0.12], [1, 0.03, 1.1, 0.12], [2.9, 0.03, 1.1, 0.12]]) v.box(x + a, 5.95, z + b, w, 0.95, d, "#ffcf7a", "lit");
    surfAs(v, "cloth", () => { for (let k = 0; k < 8; k++) { const w = 6.2 - k * 0.78, y = 8.8 + k * 0.62; for (let i = 0; i < 6; i++) { const q = w / 6, c = i % 2 ? WHITE : REDW; v.box(m - w / 2 + i * q, y, n - w / 2, q, 0.63, w, c); } } });
    v.box(m - 0.09, 13.7, n - 0.09, 0.18, 2.5, 0.18, "#d9b84a").box(m - 0.2, 16.2, n - 0.2, 0.4, 0.4, 0.4, "#f5d76e"); v.auto = true; flags.push(pennant(m, 15.9, n, REDW)); }
  for (const x of [172.25, 188.05]) light(L, x, 6.4, FRONT - 0.75, 22, 16); for (const x of [172.2, 188]) far.box(x - 0.2, 6.1, FRONT - 1, 0.5, 0.6, 0.5, "#ffc46b", "lamp").box(x, 6.7, FRONT - 0.8, 0.08, 0.7, 0.08, "#2b2b35");
  // under the tiers: their beams. Behind them, what someone lost there
  v.auto = false; for (let x = SX0 + 6; x < SX1 - 4; x += 4) for (let i = 1; i < TIERS; i++) v.box(x, 0, FRONT - (i + 1) * TD + 0.3, 0.24, (i + 1) * TH - 0.16, 0.24, "#4a2f18"); v.auto = true;
  horseshoe(far, LUCKY.at.x, 0.62, LUCKY.at.z); v.box(LUCKY.at.x - 0.5, 0, LUCKY.at.z - 0.5, 1, 0.6, 1, "#b8862e"); light(L, LUCKY.at.x, 1.6, LUCKY.at.z, 7, 5, "#ffd76e", "always");
  // the public: straw folk in hats and scarves; they jump when you come in
  const A = new Vox(), B = new Vox(), hats = ["#b3202f", "#1d4f7a", "#1f6a45", "#5a3a1e", "#d9b84a", "#6a4a8a"];
  [[165.6, 1], [167.4, 2], [172.4, 1], [174.2, 3], [175.4, 3], [177.9, 2], [181.6, 1], [182.9, 1], [184.7, 3], [187.2, 2], [192.4, 1], [194.2, 3], [173.3, 4], [186, 4], [179.6, 4]].forEach(([x, i], k) => straw(k % 2 ? A : B, x, (i + 1) * TH + 0.52, FRONT - (i + 1) * TD + 0.36, hats[k % 6], hats[(k * 5 + 2) % 6], k));
  for (const q of [A, B]) { const g = q.build(); crowd.push(g); L.root.add(g); }
}
function straw(v, x, y, z, hat, scarf, k) {
  solid(x - 0.38, y - 0.02, z - 0.22, 0.76, 1.66, 0.48);
  const s = "#d9b45a", d = "#c49c44"; v.box(x - 0.3, y, z - 0.18, 0.6, 0.75, 0.38, k % 3 ? "#8a6a45" : "#6b5a6a").box(x - 0.25, y - 0.05, z + 0.18, 0.2, 0.16, 0.4, d).box(x + 0.06, y - 0.05, z + 0.18, 0.2, 0.16, 0.4, d).box(x - 0.24, y - 0.5, z + 0.44, 0.17, 0.5, 0.17, d).box(x + 0.07, y - 0.5, z + 0.44, 0.17, 0.5, 0.17, d);
  v.box(x - 0.34, y + 0.7, z - 0.22, 0.68, 0.16, 0.46, scarf).box(x + 0.12, y + 0.3, z + 0.2, 0.16, 0.44, 0.07, scarf).box(x - 0.24, y + 0.86, z - 0.22, 0.48, 0.46, 0.46, s).box(x - 0.15, y + 1.06, z + 0.24, 0.09, 0.1, 0.03, "#26221d").box(x + 0.07, y + 1.06, z + 0.24, 0.09, 0.1, 0.03, "#26221d");
  v.box(x - 0.42, y + 1.3, z - 0.4, 0.84, 0.08, 0.82, hat).box(x - 0.24, y + 1.38, z - 0.22, 0.48, 0.28, 0.46, hat); const up = k % 3 === 0; for (const q of [-1, 1]) v.box(x + q * 0.38 - 0.09, up ? y + 0.6 : y + 0.1, z - 0.06, 0.18, up ? 0.7 : 0.56, 0.18, s).box(x + q * 0.38 - 0.12, up ? y + 1.28 : y, z - 0.09, 0.24, 0.12, 0.24, d);
}
function horseshoe(v, x, y, z) { for (const [a, b] of [[-3, 0], [-3, 1], [-3, 2], [-2, 3], [-1, 4], [0, 4], [1, 4], [2, 3], [3, 2], [3, 1], [3, 0]]) v.box(x + a * 0.11 - 0.07, y + b * 0.12, z - 0.05, 0.15, 0.15, 0.1, "#f5d76e", true); }

/* --- the finish: two posts over the track, the bell between them, the row of small flags --- */
const flags = []; let bell = null, board = null, cups = [];
function pennant(x, y, z, c) { const g = new T.Group(), v = new Vox(); surfAs(v, "cloth", () => { for (let i = 0; i < 5; i++) v.box(0.1 + i * 0.42, -0.45 + i * 0.09, -0.03, 0.43, 0.9 - i * 0.18, 0.06, i % 2 ? c : sh(c, 1.1)); }); g.add(v.build()); g.position.set(x, y, z); L.root.add(g); g.userData.k = x * 0.7; return g; }
function finish(v, far) {
  const z0 = N_Z - W - 0.75, z1 = N_Z + W + 0.35;
  for (const z of [z0, z1]) { v.box(CX - 0.3, 0, z - 0.1, 0.6, 7.6, 0.6, WHITE).box(CX - 0.55, 0, z - 0.35, 1.1, 0.8, 1.1, "#7d7d8c"); v.auto = false; for (let y = 1.3; y < 7; y += 1.6) v.box(CX - 0.32, y, z - 0.12, 0.64, 0.7, 0.64, REDW); v.box(CX - 0.42, 7.6, z - 0.22, 0.84, 0.3, 0.84, "#d9b84a"); v.auto = true; flags.push(pennant(CX, 8.9, z + 0.2, z === z0 ? "#1d4f7a" : "#d9b84a")); far.box(CX - 0.05, 7.9, z + 0.15, 0.1, 1.5, 0.1, "#d9b84a"); }
  v.auto = false; v.box(CX - 0.2, 6.3, z0 + 0.4, 0.4, 0.5, z1 - z0 - 0.4, "#5a3a1e").box(CX - 0.15, 5.1, z0 + 0.5, 0.3, 1.2, z1 - z0 - 0.6, WHITE); v.auto = true;
  for (const f of [-1, 1]) { const m = painted("Arrivée", 6.6, 1, { ink: "#b3202f", bg: "#f3f0e7" }); m.position.set(CX + f * 0.17, 5.7, (z0 + z1) / 2 + 0.2); m.rotation.y = (f * Math.PI) / 2; L.root.add(m); }
  // the starter's bell, on the infield side, where you stand to start
  const b = new Vox(), bx = CX - 2.6, bz = N_Z + W + 1.2; v.box(bx - 0.9, 0, bz, 0.24, 3.1, 0.24, "#5a3a1e").box(bx + 0.7, 0, bz, 0.24, 3.1, 0.24, "#5a3a1e"); v.auto = false; v.box(bx - 1.1, 3, bz - 0.05, 2.3, 0.26, 0.34, "#6b4527").box(bx - 1.25, 3.26, bz - 0.4, 2.6, 0.14, 1.04, REDW).box(bx - 0.9, 3.4, bz - 0.2, 1.9, 0.14, 0.64, REDW); v.auto = true;
  for (const [y, w] of [[-0.35, 0.34], [-0.62, 0.52], [-0.9, 0.64], [-1.08, 0.86]]) b.box(-w / 2, y, -w / 2, w, 0.29, w, y < -1 ? "#c79a2e" : "#e0b83a"); b.box(-0.07, -1.32, -0.07, 0.14, 0.26, 0.14, "#2b2b35"); bell = b.build(); bell.position.set(bx + 0.02, 2.98, bz + 0.12); L.root.add(bell); solid(bx - 0.41, 1.66, bz - 0.31, 0.86, 1.3, 0.86);
  tipBox(bx - 1, 0, bz - 0.3, 2, 3.4, 0.9, () => fiche("La cloche du départ", ["tours", LAPS], ["haies", HEDGES.length], best() ? ["ton record", seconds(best())] : "Personne n'a encore couru ici. Va sur la ligne."));
}

/* --- inside the oval: the clipped horse on its plinth, flower beds, hay, the winners' steps with their three cups --- */
const HORSE = ["............#.#.", "............###.", "...........#####", "..........######", "..........###.##", "..........###...", ".#.......####...", "##.#########....", "#############...", "#.###########...", "#.###########...", "#.#####.#####...", "..##.......##...", "..##.......##...", "..#........#....", "..#........#....", "..##.......##..."];
function infield(v, far, near) {
  const hx = 184.5, hz = -57.6, u = 0.45; wall(v, hx - 2.4, 0, hz - 1.5, 8.2, 1.1, 3, "#7d7d8c"); v.auto = false; v.box(hx - 2.6, 1.1, hz - 1.7, 8.6, 0.25, 3.4, "#9a9aa6").box(hx - 2.6, 0, hz - 1.7, 8.6, 0.3, 3.4, "#6b6b75");
  natOn("bush"); HORSE.forEach((row, j) => [...row].forEach((c, i) => { if (c !== "#") return; const y = 1.35 + (HORSE.length - 1 - j) * u, legs = j > 11, head = i > 9 && j < 6, x = hx - 1.6 + i * u, g = tone("#3a7a3c", i, j, 0.13); if (legs) for (const s of [-0.75, 0.3]) v.box(x, y, hz + s, u, u, 0.45, g); else v.box(x, y, hz - (head ? 0.45 : 0.8), u, u, head ? 0.9 : 1.6, g); if (!legs && h2(i, j) > 0.55) near.box(x + 0.1, y + 0.1, hz + (head ? 0.45 : 0.8), 0.22, 0.22, 0.1, sh(g, 1.2)); })); natOff();
  for (const s of [-0.47, 0.4]) v.box(hx - 1.6 + 13 * u, 1.35 + 14 * u + 0.12, hz + s, 0.16, 0.16, 0.08, "#f5d76e"); v.auto = true; // its eye
  solid(hx - 1.6, 1.35, hz - 0.8, 16 * u, 7.2, 1.6);
  // beds of flowers in rings of white stones
  for (const [bx, bz, r] of [[172, -55, 2.4], [196.5, -58, 2.2], [178.5, -52.6, 1.6]]) { v.auto = false; for (let x = -3; x < 3; x += 0.5) for (let z = -3; z < 3; z += 0.5) { const d = Math.hypot(x + 0.25, z + 0.25); if (d < r) { v.top(bx + x, 0.05, bz + z, 0.5, 0.5, "#5a4632"); } else if (d < r + 0.45) v.box(bx + x, 0, bz + z, 0.46, 0.2, 0.46, tone("#dcd8cc", x, z)); } v.auto = true;
    bed(L, [bx - r, bz - r, bx + r, bz + r], (x, z) => { const d = Math.hypot(x - bx, z - bz); return d > r - 0.15 ? null : d > r - 0.5 ? "" : ["violet", "gold", "red", "white", "blue"][Math.floor(d * 1.6 + bx) % 5]; }, { y: 0.05 }); }
  natOn("straw"); for (const [x, z, y] of [[163.4, -51, 0], [165, -50.6, 0], [164.2, -50.8, 0.95], [198.4, -52, 0], [199.6, -53.4, 0]]) { v.box(x, y, z, 1.5, 0.95, 1, tone("#d9b45a", x, z)).box(x + 0.3, y - 0.01, z - 0.02, 0.1, 0.97, 1.04, "#8a5a2a").box(x + 1.1, y - 0.01, z - 0.02, 0.1, 0.97, 1.04, "#8a5a2a"); } natOff();
  // the winners' steps, the board of times behind them
  const px = 171.4, pz = -64.4; for (const [x, h, c] of [[0, 0.7, "#c8ccd6"], [1.5, 1.05, "#f5d76e"], [3, 0.4, "#c98a4a"]]) v.box(px + x, 0, pz, 1.48, h, 1.3, WHITE).box(px + x + 0.1, h - 0.24, pz + 1.3, 1.28, 0.16, 0.04, c);
  v.box(px - 0.2, 0, pz - 1.6, 0.26, 4.4, 0.26, "#5a3a1e").box(px + 4.5, 0, pz - 1.6, 0.26, 4.4, 0.26, "#5a3a1e"); v.auto = false; v.box(px - 0.1, 1.9, pz - 1.56, 4.7, 2.3, 0.18, "#3a2a18").box(px - 0.4, 4.3, pz - 1.8, 5.3, 0.2, 0.7, REDW).box(px - 0.2, 1.75, pz - 1.6, 4.96, 0.18, 0.28, "#8a6a3a"); v.auto = true;
  board = painted(["Record", "à prendre"], 4.4, 1.9); board.position.set(px + 2.26, 3.12, pz - 1.36); L.root.add(board); solid(px - 0.1, 1.9, pz - 1.56, 4.7, 2.5, 0.2);
}

/* --- the way in from the trail: an arch of timber with the name, lamps, the rail's gap --- */
function approach(v, far, near) {
  way(v, WAY, 1.6); way(v, [[138, -58], [145, -58]], 1.8);
  for (const z of [-61.6, -55]) { v.box(GATE - 0.35, 0, z, 0.7, 5.4, 0.7, "#5a3a1e").box(GATE - 0.6, 0, z - 0.25, 1.2, 0.7, 1.2, "#7d7d8c"); v.auto = false; v.box(GATE - 0.45, 5.4, z - 0.1, 0.9, 0.3, 0.9, "#d9b84a"); v.auto = true; flags.push(pennant(GATE, 7.2, z + 0.35, z < -58 ? REDW : "#1d4f7a")); far.box(GATE - 0.06, 5.7, z + 0.29, 0.12, 2.1, 0.12, "#d9b84a"); }
  v.auto = false; v.box(GATE - 0.2, 4, -61, 0.4, 1.3, 6.1, "#3a2a18").box(GATE - 0.28, 5.2, -61, 0.56, 0.18, 6.1, "#8a6a3a").box(GATE - 0.28, 3.9, -61, 0.56, 0.18, 6.1, "#8a6a3a"); v.auto = true;
  for (const f of [-1, 1]) { const m = painted("L'hippodrome", 5.8, 0.9); m.position.set(GATE + f * 0.21, 4.65, -57.95); m.rotation.y = (f * Math.PI) / 2; L.root.add(m); }
  horseshoe(far, GATE, 5.4, -57.95);
  for (const [x, z] of [[108, -49.2], [122, -53.6], [141.5, -53.4], [141.5, -62.4], [163.5, -36.6], [180, -36.4], [196.5, -36.6], [214.6, -45], [214.8, -71], [146, -74], [177.5, -61.8], [190, -53.5], [168, -58]]) lamp(L, v, x, z);
  // small flags on strings over the finishing straight, from the stands' posts to the inner rail
  for (const x of [164.4, 172.2, 188, 195.6]) { far.box(x - 0.08, 0, N_Z + W + 0.6, 0.16, 6.2, 0.16, WHITE); solid(x - 0.08, 0, N_Z + W + 0.6, 0.16, 6.2, 0.16); const on = cord(L, [x, 7, FRONT + 0.3], [x, 6.1, N_Z + W + 0.68], { w: 0.05, sag: 1.1, col: "#3a3a44" }); soft(() => { for (let i = 1; i < 14; i++) { const [, y, z] = on(i / 14), c = [REDW, "#f5d76e", "#1d4f7a", WHITE][i % 4]; near.box(x - 0.03, y - 0.42, z - 0.18, 0.05, 0.44, 0.36, c).box(x - 0.03, y - 0.6, z - 0.08, 0.05, 0.2, 0.16, c); } }); }
}

/* --- beside the track: a paddock with its three boxes and two horses, and something to drink on the other side of the way in --- */
const COATS = [["#8a5230", "#3a2418"], ["#c9c2b4", "#8d8678"]], PARK = [132.8, -72, 140.4, -63.2]; const nods = [];
// a horse 1.6 m at the withers, facing +x, in cubes of 8 cm; its neck and head apart: they nod
function* horse(near, x, z, [coat, mane], k) {
  const body = egg(0, 1.22, 0, 0.82, 0.34, 0.3), rump = egg(-0.56, 1.28, 0, 0.36, 0.36, 0.31), chest = egg(0.56, 1.2, 0, 0.34, 0.36, 0.28), tail = limb([-0.88, 1.42, 0], [-1.04, 0.66, 0], 0.09, 0.07), legs = [[-0.62, 1], [-0.62, -1], [0.6, 1], [0.6, -1]].map(([a, b], i) => [limb([a, 1.1, b * 0.17], [a + (i % 2 ? 0.05 : -0.03), 0.56, b * 0.17], 0.13, 0.08), limb([a + (i % 2 ? 0.05 : -0.03), 0.56, b * 0.17], [a + (i % 2 ? 0 : 0.02), 0, b * 0.17], 0.07, 0.09)]).flat(), all = [body, rump, chest, tail, ...legs], g = (n) => Math.round(n * 12.5) + 60;
  yield* sculpt(near, [x, 0.03, z], 0.08, [1.2, 1.7, 0.45], (a, b, c) => all.some((f) => f(a, b, c)), (a, b, c) => (tail(a, b, c) || b < 0.1 ? mane : b < 0.34 && k ? "#efe9dc" : tone(coat, g(a), g(b) + g(c), 0.06))); solid(x - 0.9, 0, z - 0.35, 1.9, 1.7, 0.7);
  const neck = limb([0, 0, 0], [0.42, 0.56, 0], 0.22, 0.14), head = limb([0.4, 0.6, 0], [0.86, 0.3, 0], 0.15, 0.1), ears = [-1, 1].map((q) => limb([0.38, 0.72, q * 0.08], [0.36, 0.9, q * 0.09], 0.05, 0.03)), crest = limb([-0.1, 0.16, 0], [0.34, 0.76, 0], 0.11, 0.08), v = new Vox(), h = new T.Group();
  yield* sculpt(v, [0, -0.3, 0], 0.08, [1.05, 1.3, 0.3], (a, b, c) => [neck, head, crest, ...ears].some((f) => f(a, b - 0.3, c)), (a, b, c) => { const y = b - 0.3; if (Math.abs(y - 0.52) < 0.05 && Math.abs(a - 0.52) < 0.05 && Math.abs(c) > 0.07) return "#16161c"; if (head(a, y, c) && a > 0.8) return mane; if (crest(a, y, c) && !head(a, y, c) && Math.abs(c) < 0.07 && a < y * 0.75 - 0.02) return mane; return tone(coat, g(a), g(y) + g(c), 0.06); });
  h.add(v.build()); h.position.set(x + 0.66, 1.42, z); h.userData.k = k * 2.3; nods.push(h);
}
function* paddock(v, far, near) {
  const [x0, z0, x1, z1] = PARK, WOODS = ["#8a6a45", "#7d5e3b", "#94734c"];
  const bar = (x, z, w, d) => { const l = Math.max(w, d), n = Math.round(l / 1.9); v.auto = false; for (let i = 0; i <= n; i++) v.box(x + (w ? (i * w) / n : 0) - 0.09, 0, z + (d ? (i * d) / n : 0) - 0.09, 0.18, 1.3, 0.18, "#5a3a1e"); for (const y of [0.5, 1]) v.box(x - (w ? 0 : 0.05), y, z - (d ? 0 : 0.05), w || 0.1, 0.14, d || 0.1, tone("#a8875a", x, y)); v.auto = true; solid(x - 0.08, 0, z - 0.08, (w || 0) + 0.16, 1.3, (d || 0) + 0.16); };
  bar(x0, z1, 5.1, 0); bar(x1, z0 + 2.6, 0, z1 - z0 - 2.6); bar(x0, z0 + 2.6, 0, z1 - z0 - 2.6); // (open at its south-east corner)
  // the boxes: three stalls under a roof of slates, their half doors, hay in the racks
  const B = z0 + 2.6; v.auto = false; planks(v, [x0, 0, z0, x1 - x0, 3, 0.16], 0, 0.5, WOODS, 2); for (let i = 0; i <= 3; i++) { const x = x0 + (i * (x1 - x0 - 0.16)) / 3; planks(v, [x, 0, z0, 0.16, 2.9, B - z0], 2, 0.5, WOODS, i); v.box(x - 0.06, 0, B - 0.16, 0.28, 3, 0.28, "#5a3a1e"); solid(x, 0, z0, 0.16, 2.9, B - z0 + 0.12); } solid(x0, 0, z0, x1 - x0, 3, 0.16);
  for (let i = 0; i < 3; i++) { const w = (x1 - x0 - 0.16) / 3, x = x0 + 0.16 + i * w; if (i !== 1) { planks(v, [x + 0.14, 0.12, B - 0.08, w - 0.36, 1.05, 0.1], 0, 0.3, ["#1f6a45", "#22724b"], i); v.box(x + 0.14, 1.17, B - 0.1, w - 0.36, 0.09, 0.14, WHITE); solid(x + 0.1, 0, B - 0.1, w - 0.28, 1.25, 0.14); } natOn("straw"); near.box(x + 0.2, 0.02, z0 + 0.3, w - 0.5, 0.16, 1.9, "#d9b45a").box(x + 0.5, 1.1, z0 + 0.2, w - 1.1, 0.5, 0.34, "#cfa84e"); natOff(); v.box(x + 0.44, 1, z0 + 0.16, w - 0.98, 0.1, 0.42, "#5a3a1e"); }
  surfAs(v, "slate", () => { for (let k = 0; k < 7; k++) v.box(x0 - 0.35, 3 + k * 0.17, z0 - 0.25 + (6 - k) * 0.5, x1 - x0 + 0.7, 0.2, 0.56, k % 2 ? "#4a5a72" : "#53647e"); }); v.box(x0 - 0.3, 2.86, B + 0.3, x1 - x0 + 0.6, 0.18, 0.18, "#5a3a1e"); solid(x0 - 0.35, 2.86, z0 - 0.25, x1 - x0 + 0.7, 1.34, 3.6);
  for (const x of [x0 + 2.5, x1 - 2.5]) v.box(x - 0.1, 2.9, B + 0.02, 0.2, 0.16, 0.4, "#5a3a1e"); v.auto = true; horseshoe(far, (x0 + x1) / 2, 2.4, B + 0.54); lantern(L, far, near, x0 + 5.1, 2.1, B + 0.38, { top: 2.88, i: 18, d: 10, on: "lamp" });
  // a trough, a bale, a bucket, and the two of them: one out, one looking over the rail
  v.box(x0 + 0.5, 0, z1 - 1.5, 1.9, 0.62, 0.8, "#8d8d98"); v.auto = false; v.box(x0 + 0.62, 0.62, z1 - 1.38, 1.66, 0.02, 0.56, "#4a90c2"); v.auto = true; natOn("straw"); v.box(x1 - 1.9, 0, B + 0.5, 1.4, 0.9, 0.95, "#d9b45a"); natOff();
  yield* horse(near, x0 + 2.6, B + 1.8, COATS[0], 0); yield* horse(near, x1 - 1.55, z1 - 2.7, COATS[1], 1); tipBox(x0 + 1.4, 0, B + 1.1, 2.6, 2.2, 1.4, () => fiche("Le bai", "Il a gagné le jour de l'ouverture. Depuis, il regarde les autres courir.")); tipBox(x1 - 2.6, 0, z1 - 3.4, 2.6, 2.2, 1.4, () => fiche("La grise", "Elle compte tes haies. Elle ne dit jamais combien."));
}
function heads() { for (const h of nods) L.root.add(h); }
function drinks(v, far, near) { // a counter under an awning, two barrels to stand at
  const x = 133.4, z = -49.4, WOODS = ["#9c7448", "#8f6a40"]; v.auto = false; planks(v, [x, 0, z, 4.4, 1.05, 0.8], 0, 0.44, WOODS, 1); v.box(x - 0.1, 1.05, z - 0.1, 4.6, 0.12, 1, "#c09a6a"); solid(x - 0.1, 0, z - 0.1, 4.6, 1.17, 1); planks(v, [x, 0, z + 3, 4.4, 2.6, 0.14], 0, 0.5, WOODS, 4); solid(x, 0, z + 3, 4.4, 2.6, 0.14);
  for (const [a, b, h] of [[0, 0, 2.9], [4.2, 0, 2.9], [0, 2.9, 3.5], [4.2, 2.9, 3.5]]) { v.box(x + a, 0, z + b, 0.2, h, 0.2, WHITE); solid(x + a, 0, z + b, 0.2, h, 0.2); } for (const y of [1.3, 1.9]) v.box(x + 0.3, y, z + 2.66, 3.8, 0.08, 0.36, "#6b4527");
  for (let i = 0; i < 13; i++) { const y = i % 2 ? 1.38 : 1.98, a = x + 0.45 + i * 0.28, c = ["#3f8a5a", "#b3502f", "#d9b84a", "#5a7fb0"][i % 4]; near.box(a, y, z + 2.74, 0.16, 0.3, 0.16, c).box(a + 0.05, y + 0.3, z + 2.79, 0.06, 0.12, 0.06, c); } for (let i = 0; i < 4; i++) near.box(x + 0.7 + i * 0.5, 1.17, z + 0.3, 0.18, 0.22, 0.18, "#c9ccd6").box(x + 0.72 + i * 0.5, 1.39, z + 0.32, 0.14, 0.05, 0.14, "#fff6e0");
  soft(() => surfAs(far, "cloth", () => { for (let i = 0; i < 6; i++) { const c = i % 2 ? "#1d4f7a" : WHITE; for (let k = 0; k < 6; k++) far.box(x - 0.5 + i * 0.9, 2.9 + k * 0.13, z - 0.7 + k * 0.68, 0.9, 0.12, 0.72, c); far.box(x - 0.5 + i * 0.9, 2.52, z - 0.72, 0.9, 0.42, 0.08, c); } })); solid(x - 0.5, 2.95, z - 0.7, 5.4, 0.8, 4.2); // (held by the four posts)
  const m = painted("La buvette", 2.8, 0.5, { bg: "#1d4f7a" }); m.position.set(x + 2.2, 0.62, z - 0.115); m.rotation.y = Math.PI; L.root.add(m); v.auto = true;
  for (const [a, b] of [[x + 0.6, z - 2.4], [x + 4, z - 2.7]]) { v.auto = false; surfAs(v, "wood", () => v.box(a - 0.36, 0, b - 0.36, 0.72, 1, 0.72, "#8a5f38").box(a - 0.42, 0.25, b - 0.3, 0.84, 0.5, 0.6, "#8a5f38").box(a - 0.3, 0.25, b - 0.42, 0.6, 0.5, 0.84, "#8a5f38").box(a - 0.5, 1, b - 0.5, 1, 0.08, 1, "#b8925e")); for (const y of [0.2, 0.72]) v.box(a - 0.44, y, b - 0.32, 0.88, 0.07, 0.64, "#3a3a44").box(a - 0.32, y, b - 0.44, 0.64, 0.07, 0.88, "#3a3a44"); v.auto = true; solid(a - 0.44, 0, b - 0.44, 0.88, 1.08, 0.88); near.box(a - 0.1, 1.08, b + 0.1, 0.18, 0.22, 0.18, "#c9ccd6"); }
  lantern(L, far, near, x + 2.2, 2.15, z + 1.1, { top: 3.2, i: 20, d: 11, on: "lamp" });
}

/* --- the race. Two laps; sixteen marks a lap have to be passed in order, on the sand: the infield is no short cut --- */
const MARKS = 16, STEP = 0.1, CUPS = [45, 34, 27], best = () => kept("race").best;
const G = { on: null, t: 0, next: 1, off: 0, log: [], ring: 0, say: 0, cheer: 0, figure: null, swing: 9, clean: 0, done: [], splits: [], ref: null, gap: null, side: 0, show: null, up: 1 };
const line = () => { const p = player.position; return Math.abs(p.x - CX + 1.2) < 3 && Math.abs(p.z - N_Z) < W + 2.2; };
const offer = () => ((!G.on || G.on === "done") && line() ? { text: best() ? "prendre le départ contre ton fantôme" : "prendre le départ", run: start } : G.on === "run" && !playing() ? { text: "arrêter la course", run: () => stop() } : nearLucky() ? { text: "ramasser le fer du champion", run: lucky, secret: true } : null);
const nearLucky = () => !kept("race").shoe && Math.hypot(player.position.x - LUCKY.at.x, player.position.z - LUCKY.at.z) < LUCKY.r && player.position.y < 1;
let shoe = 0;
function lucky() { kept("race").shoe = true; keep(); shoe = 8; play("harp-4", null, 0.5); burst(V(LUCKY.at.x, 1.2, LUCKY.at.z), "#f5d76e", 22, 3); }
L.note = () => (shoe > 0 ? LUCKY.text() : null);
function start() {
  const [x, z] = [CX - 1.4, Math.max(N_Z - 2.6, Math.min(N_Z + 2.6, player.position.z))]; Object.assign(G, { on: "count", t: 3, next: 1, off: 0, log: [], ring: 4, from: [x, z], clean: 0, done: [], splits: [0], ref: splitsOf(kept("race").log), gap: null, side: 0, up: 0 });
  player.position.set(x, 0.04, z); PH.vy = 0; player.rotation.y = Math.PI / 2; S.yaw = -Math.PI / 2; S.pitch = Math.min(S.pitch, 0.5);
}
function stop(done = false) { if (!done) hud(null); G.on = null; if (G.figure) G.figure.visible = false; }
function strike(v, r) { G.swing = 0; play("bell", bell.position, v, r); }
// when each mark was passed, read again from a run that was kept: what the gap is counted from
function splitsOf(log) { if (!log?.length) return null; const out = [0]; let next = 1; log.forEach(([x, , z], i) => { if (Math.floor((onTrack(x, z)[0] / LAP) * MARKS) === next % MARKS) { out[next++] = i * STEP; } }); return out; }
const FALL = [REDW, "#f5d76e", "#1d4f7a", "#f3f0e7", "#1f6a45"], STEPS = [173.64, 1.05, -63.75]; let lamps = null, slips = null, gate = null, party = 9; const signed = (d) => `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(1)} s`;
function finishLine() {
  const t = G.t, was = best(), k = kept("race"), record = !was || t < was, all = HEDGES.length * LAPS, clean = G.clean === all; if (record) { k.best = +t.toFixed(2); k.log = G.log; } if (clean) k.clean = true; keep(); if (record) boards(); if (G.figure) G.figure.visible = false;
  G.on = "done"; G.say = 7; G.cheer = 6; party = 0; strike(1, 1.05); snd("zn_cheer", null, 0.6);
  const rows = [[record ? "Nouveau record" : "Arrivée", seconds(t)], ...(was ? [[record ? "Avant" : "Record", seconds(was)]] : []), ["Haies", `${G.clean}/${all}`]]; if (!record || REDUCED) return hud(rows);
  // a record: up the winner's step, the stands on their feet behind, slips of paper in the air
  hud(null); player.position.set(...STEPS); PH.vy = 0; player.rotation.y = 0; const cup = CUPS.filter((lim) => t <= lim).length, [x, , z] = STEPS;
  G.show = ceremony({ len: 6.8, night: 0.25, keys: [[0.9, x - 4, 2.6, z + 7, x, 2.3, z], [2.6, x - 0.6, 2.5, z + 6, x, 2.4, z], [6.8, x + 7.5, 4.6, z + 11, x + 3.4, 4.6, z]], draw: () => { /* the papers fall by themselves (confetti) */ }, done: () => { G.show = null; G.on = null; S.yaw = S.cy = 0; },
    cues: [[0.15, () => play("crown", null, 0.55)], ...[0, 1, 2, 3].map((i) => [0.9 + i * 0.16, () => play("harp-" + (3 + i), null, 0.4)]), [2.7, () => snd("zn_cheer", null, 0.4)]],
    sign: { at: 2.2, title: was ? "Record battu" : "Premier record", counts: [[seconds(t), "ton temps"], ...(was ? [[signed(t - was), "sur ton record"]] : []), [`${G.clean} / ${all}`, "haies franchies net"]], date: "", say: clean ? "Pas une feuille par terre." : cup === 3 ? "La coupe d'or est à toi." : cup ? "Une coupe de plus s'allume sur le podium." : "Ton fantôme t'attend sur la ligne." } });
}
// paper thrown from both ends of the winners' steps and over the line: it goes up, then flutters down
function confetti() {
  if (party > 7 || REDUCED) return; for (let i = 0; i < 150; i++) { const q = i % 3, [x, z] = q === 2 ? [CX, N_Z + (h2(i, 5) - 0.5) * 7] : [q ? 168.6 : 178.8, -64.2], t = party - h2(i, 6) * 1.1, a = h2(i, 7) * 6.283, v = 1 + h2(i, 8) * 3.4, up = 7 + h2(i, 9) * 5; if (t < 0) continue; const peak = up / 9, y = t < peak ? up * t - 4.5 * t * t : up * peak - 4.5 * peak * peak - (t - peak) * (1.3 + h2(i, 10) * 0.9); if (1 + y < 0.06) continue;
    const d = v * (1 - Math.exp(-t * 1.3)), w = Math.sin(t * 5 + i) * 0.2, f = Math.abs(Math.sin(t * 7 + i * 2)); slips.put(x + Math.cos(a) * d + w, 1 + y, z + Math.sin(a) * d, 0.17, 0.03 + 0.13 * f, 0.13, FALL[i % 5], a + t * 3); }
}
// the hedges speak: red, gold for the next one, green once jumped clear; leaves fly
function hedgeTick(s, p) {
  HEDGES.forEach((h, i) => { const d = ((s - h + LAP * 1.5) % LAP) - LAP / 2, lap = Math.floor((G.next - 1) / MARKS), id = i + lap * HEDGES.length; G.was ??= {}; const before = G.was[i]; G.was[i] = d; if (before === undefined || before >= 0 || d < 0 || d > 4 || G.done.includes(id)) return;
    G.done.push(id); const clear = !PH.ground && p.y > 0.9, [x, z] = at(h, onTrack(p.x, p.z)[1]); if (clear) G.clean++; play("leaves", null, clear ? 0.22 : 0.5, clear ? 1.15 : 0.85); for (const c of ["#4f8a45", "#2f6b34"]) burst(V(x, 1, z), c, clear ? 5 : 12, clear ? 2.4 : 3.6); });
}
function lampsTick() {
  lamps.begin(); const run = G.on === "run", lap = HEDGES.length * Math.floor((G.next - 1) / MARKS), s = run ? onTrack(player.position.x, player.position.z)[0] : 0, ahead = run ? HEDGES.map((h, i) => [(h - s + LAP) % LAP, i]).sort((a, b) => a[0] - b[0])[0][1] : -1;
  HEDGES.forEach((h, i) => { const won = run && G.done.includes(i + lap) && i !== ahead, c = won ? "#5ee08a" : i === ahead ? "#ffd76a" : "#ff6a55", k = i === ahead && !REDUCED ? 0.24 + 0.1 * Math.abs(Math.sin(simT * 6)) : 0.2; for (const o of [-W + 0.02, W - 0.02]) { const [x, z] = at(h, o); lamps.put(x, 1.6 + k * 0.8, z, k * 1.1, k * 1.6, k * 1.1, c, simT, 0.1); } });
  lamps.end(); slips.begin(); confetti(); slips.end();
}
// the barrier at the line: down while the bell counts, up with the last stroke. Its post stands on the infield side
function barrier() {
  const b = new Vox(); surfAs(b, "wood", () => { for (let i = 0; i < 9; i++) b.box(-0.07, -0.09, -0.3 - (i + 1) * 0.8, 0.14, 0.18, 0.8, i % 2 ? WHITE : REDW); }); b.box(-0.16, -0.2, -0.1, 0.32, 0.4, 0.8, "#4a4a55"); gate = new T.Group(); gate.add(b.build()); gate.position.set(CX + 0.9, 1.25, N_Z + W + 0.95); gate.rotation.x = -1.35; L.root.add(gate);
  const q = new Vox(); q.box(CX + 0.72, 0, N_Z + W + 0.77, 0.36, 1.4, 0.36, WHITE).box(CX + 0.66, 0, N_Z + W + 0.71, 0.48, 0.3, 0.48, "#7d7d8c"); L.root.add(q.build()); solid(CX + 0.72, 0, N_Z + W + 0.77, 0.36, 1.4, 0.36);
}
// the stands: on their feet at the finish, in a wave when you come down the straight before them
function cheer(dt) { if (G.cheer <= 0) return; G.cheer -= dt; crowd.forEach((g, i) => { g.position.y = REDUCED ? 0 : Math.max(0, Math.sin(simT * 11 + i * 2)) * 0.28 * Math.min(1, Math.max(0, G.cheer)); }); }
function step(dt, near) {
  if (near) flags.forEach((f) => { f.rotation.y = REDUCED ? 0.3 : Math.sin(simT * 1.7 + f.userData.k) * 0.35 + 0.3; });
  if (near) { lampsTick(); nods.forEach((h) => { h.rotation.z = REDUCED ? 0 : Math.sin(simT * 0.7 + h.userData.k) * 0.09 + Math.max(0, Math.sin(simT * 0.23 + h.userData.k)) ** 8 * -0.5; h.rotation.y = REDUCED ? 0 : Math.sin(simT * 0.31 + h.userData.k) * 0.14; }); } else if (lamps.mesh.visible) for (const g of [lamps, slips]) { g.begin(); g.end(); }
  if (party < 9) party += dt; gate.rotation.x += ((G.on === "count" ? 0 : -1.35) - gate.rotation.x) * (1 - Math.exp(-dt * 9)); if (G.show) { G.show.step(); const l = player.userData.limbs; if (l) l[2].rotation.x = l[3].rotation.x = -2.8 * smooth(party / 0.8); return cheer(dt); }
  if (shoe > 0) shoe -= dt; if (G.swing < 3) { G.swing += dt; bell.rotation.x = Math.sin(G.swing * 9) * 0.5 * Math.exp(-G.swing * 1.6); }
  cheer(dt);
  if (!G.on) return; const p = player.position;
  if (S.tp || S.st || S.intro || L.d > 75) return stop();
  if (G.on === "count") { // three strokes, then the long one
    G.t -= dt; p.x = G.from[0]; p.z = G.from[1]; const n = Math.ceil(G.t); if (n !== G.ring) { G.ring = n; if (n > 0) strike(0.7, 0.9); }
    hud([["Départ", n > 0 ? String(n) : "Partez"]]); if (G.t > 0) return; G.on = "run"; G.t = 0; strike(1, 1.05); burst(V(CX, 3, N_Z), "#f3f0e7", 14, 4);
  }
  if (G.on === "done") { if ((G.say -= dt) <= 0) stop(); return; }

  G.t += dt; const [s, o] = onTrack(p.x, p.z), here = Math.floor((s / LAP) * MARKS), sand = Math.abs(o) < W + 0.6;
  if (sand && here === G.next % MARKS) { G.splits[G.next] = G.t; if (G.ref?.[G.next] !== undefined) G.gap = G.t - G.ref[G.next]; if (here >= MARKS - 2 && G.cheer < 1) G.cheer = 2.5; G.next++; G.off = 0; if (G.next > MARKS * LAPS) return finishLine(); if (here === 0) strike(0.8, 1.1); } else if (!sand || (here !== (G.next - 1) % MARKS && here !== (G.next + MARKS - 2) % MARKS)) G.off += dt; else G.off = 0;
  hedgeTick(s, p); if (G.log.length <= G.t / STEP) G.log.push([+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]);
  if (G.t > 180) return stop(); const lap = Math.min(LAPS, Math.floor((G.next - 1) / MARKS) + 1);
  hud([["Tour", `${lap}/${LAPS}`], ["Temps", seconds(G.t)], ...(G.gap !== null ? [[G.gap <= 0 ? "En avance" : "En retard", signed(G.gap)]] : []), ["Haies", String(G.clean)], ...(G.off > 1 ? [["Hors piste", "Reviens sur le sable"]] : [])]); ghostRun(dt);
}
/* your best run, played again beside you, all of one pale blue. It is never where you are: closer than a stride and a half, it steps aside */
const ASIDE = 1.5;
function ghostUp() { const g = person("", "#8fd4ff"); g.visible = false; add(g); G.figure = g; }
// (its clothes are put on again while it runs: each piece is painted as it comes)
let chalk = null;
function pale(g) { chalk ??= new T.MeshLambertMaterial({ color: "#a9def7", emissive: "#3f7fa8", emissiveIntensity: 0.55 }); g.traverse((m) => { if (m.isMesh && m.material !== chalk) { m.raycast = () => { /* the pointer goes through */ }; m.material = chalk; } }); }
function ghostRun(dt) {
  const log = kept("race").log, g = G.figure; if (!log?.length) return; pale(g); const i = Math.min(log.length - 1, G.t / STEP), a = log[Math.floor(i)], b = log[Math.min(log.length - 1, Math.floor(i) + 1)], u = i % 1, p = player.position; g.visible = i < log.length - 1;
  const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u, [s, o] = onTrack(x, z), [s2, o2] = onTrack(p.x, p.z), ds = Math.abs(((s - s2 + LAP * 1.5) % LAP) - LAP / 2), room = Math.sqrt(Math.max(0, ASIDE ** 2 - ds * ds)), way2 = o >= o2 ? (o2 + room > W ? -1 : 1) : o2 - room < -W ? 1 : -1, want = room && Math.abs(o - o2) < room ? o2 + way2 * room - o : 0;
  G.side += (want - G.side) * (1 - Math.exp(-dt * 14)); const [gx, gz] = at(s, o + G.side); g.position.set(gx, y, gz); if (a[0] !== b[0] || a[2] !== b[2]) g.rotation.y = Math.atan2(b[0] - a[0], b[2] - a[2]); stride(g, G.t * 14, 1);
}
/* the board and the three cups: bronze, silver, gold, each lit once its time is beaten */
function boards() {
  const t = best(); board.userData.say(t ? ["Ton record", seconds(t)] : ["Record", "à prendre"]);
  // on the board's own roof, over the winner: seen from the whole track
  for (const c of cups) c.removeFromParent(); cups = CUPS.map((lim, i) => { const got = t && t <= lim, c = got ? ["#d08a48", "#dfe3ec", "#f5d76e"][i] : "#55555f", v = new Vox(), x = [175.1, 172.2, 173.66][i], y = 4.5, z = -65.85, k = i === 2 ? 1.5 : 1.2; for (const [b, w, h] of [[0, 0.5, 0.12], [0.12, 0.16, 0.24], [0.36, 0.44, 0.14], [0.5, 0.62, 0.34]]) v.box(x - (w * k) / 2, y + b * k, z - (w * k) / 2, w * k, h * k, w * k, c, !!got); for (const q of [-1, 1]) v.box(x + q * 0.38 * k - 0.05 * k, y + 0.5 * k, z - 0.05 * k, 0.1 * k, 0.28 * k, 0.1 * k, c).box(x + q * 0.33 * k - 0.06 * k, y + 0.52 * k, z - 0.05 * k, 0.12 * k, 0.08 * k, 0.1 * k, c); const g = v.build(); L.root.add(g); return g; });
}
