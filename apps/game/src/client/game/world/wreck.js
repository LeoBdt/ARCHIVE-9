import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, h2, simT, solid, vnoise } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH, moveP } from "../actors/physics.js";
import { camRoom, camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { inWater } from "./land.js";
import { keep, kept, lamp, light, mix, nearWay, outing, raise, sign, tone, way } from "./outings.js";
import { reliefAt } from "./relief.js";
import { tipBox } from "./surroundings.js";

/* ---------- the wreck (a trial: trial/trials/epave.ts) ----------
   The lake's far shore: a boat of 27 × 9 m run aground, its bow in the water, leaning south. Everything on it stands by u (metres from the stern)
   and w (metres from its middle, southwards); deckY says how high the deck is there. The lean is made of planks 16 cm lower one after the other. */
const X0 = -163, Z0 = -21.5, LEN = 27, HOLD = 0.3, HULL = 4.4;
const deckY = (u, w) => 4.8 - 0.065 * u - 0.16 * w;
const half = (u) => (u < 6 ? 3.4 + u * 0.18 : u < 17 ? 4.5 : 4.5 * Math.sqrt(Math.max(0.01, 1 - ((u - 17) / 10.6) ** 2)));
const px = (u) => X0 + u, HOLE = [8, 10.6], HATCH = [12, 16.5], MAST = 9.2, FORE = 19.5, NEST = 14.5, UPPER = 3.3;
const WAY = [[-150.6, -71], [-154, -57], [-158, -42], [-155.5, -31], [-153.7, -27.4]];
const L = outing({
  id: "epave", name: "L'épave du lac", at: [-150, -21.5], r: 17, box: [-172, -76, -124, -6], flat: [[-170, -34, -146, -14]],
  felled: (x, z) => (x > X0 - 4 && x < X0 + LEN && Math.abs(z - Z0) < 7.5) || nearWay(WAY, 3)(x, z),
  under: (p) => (p.x > X0 - 1 && p.x < X0 + LEN + 1 && Math.abs(p.z - Z0) < 5.2 && p.y > 0.2 ? "wood" : null),
});
/** What there is to find here, in the shape of SECRETS (surroundings.js). The server doesn't know it: nothing is won. */
export const LOGBOOK = { name: "Le journal de bord", at: { x: px(1.9), y: deckY(2, 0), z: Z0 - 1.4 }, r: 1.7, hint: "Dans la cabine, là où dormait le capitaine", text: () => "Dernière page du journal : « Le lac est plus petit que prévu. »" };
const PLANK = ["#7a5c42", "#6d5038", "#83654a", "#745640"], OLD = "#4a3626", MOSS = ["#4f7a4a", "#5d8a52", "#43683f"];

export function init() {
  raise(L, (v, far, near) => { hull(v, near); decks(v, near); hold(v, far, near); cabin(v, far, near); rigging(v, far, near); shore(v, far, near); way(v, WAY, 1.3); for (const [x, z] of [[-151.4, -61], [-159.6, -46], [-158.4, -33]]) lamp(L, v, x, z); });
  sign(L, -153.6, -67.6, "L'épave", [-155, -57]); ropeUp();
  low = { name: "la cale", closed: true }; camRoom(low, { box: [px(6.3), HOLD, Z0 - 3, px(19.7), 3.5, Z0 + 3], gates: [{ s: "n", a0: px(HOLE[0]), a1: px(HOLE[1]), y1: 2.7, depth: 1.7 }], under: true, far: 7 });
  den = { name: "la cabine", closed: true }; camRoom(den, { box: [px(0.4), 4, Z0 - 3, px(5.8), 7.45, Z0 + 2.9], gates: [{ s: "e", a0: Z0 - 0.9, a1: Z0 + 0.9, y1: 6.7, depth: 0.6 }], under: true });
  camVolume({ name: "nest", in: (p) => p.y > NEST - 0.6 && Math.abs(p.x - px(MAST)) < 2 && Math.abs(p.z - Z0) < 2, dist: 9, pitch: [0.05, 0.7] });
  camVolume({ name: "hatch", in: (p) => p.y > 0.95 && p.y < 3.6 && p.x > px(10.5) && p.x < px(17) && Math.abs(p.z - Z0) < 1, dist: 9, pitch: [1.2, 1.45] });
  camVolume({ name: "poop", in: (p) => p.y > 6.9 && p.y < NEST - 1 && p.x > X0 - 1 && p.x < px(6.2) && Math.abs(p.z - Z0) < 4.5, dist: 7.5, pitch: [0.1, 0.9] }); // on this side of the sail
  L.offer = offer; L.note = () => (said > 0 ? LOGBOOK.text() : null); L.step = step;
}

/* --- the hull: a strake every half metre, one breach on the shore's side --- */
const wide = (u, k) => half(u) * (0.3 + 0.7 * Math.sqrt(Math.min(1, (k / 9) * 1.3)));
function hull(v, near) {
  v.auto = false;
  for (let u = 0; u < LEN; u += u < 20 ? 1 : 0.5) { const l = u < 20 ? 1 : 0.5; for (const s of [-1, 1]) for (let k = 0; k < 11; k++) {
    const hu = Math.min(k, 9), w1 = wide(u + l / 2, hu + (k > 9 ? 0 : 1)), w0 = k ? wide(u + l / 2, hu) - 0.3 : 0, y = deckY(u, s * w1) - HULL + k * 0.489, top = k > 8; if (y < -1.6) continue;
    if (s < 0 && u >= HOLE[0] - (k % 3 === 1 ? 1 : 0) && u < HOLE[1] - 0.6 + (k % 2) && y < 2.7 && y > -0.4) continue; // the breach
    if (top && ((s < 0 && u > 18 && u < 22) || (s > 0 && u > 12 && u < 14) || h2(u, s) > 0.9)) continue; // rails that went
    const wet = y < 0.7, c = k === 7 ? "#8a2f2a" : k === 10 ? "#8a6a4a" : tone(wet ? mix(["#5a5a44", "#4d543f", "#5f5240"], u, k) : mix(PLANK, Math.floor(u / 3) + k * 3, k), u, k, 0.07), a = Math.max(0, w0), z = s > 0 ? Z0 + a : Z0 - w1; surfAs(v, "wood", () => v.box(px(u), y, z, l, 0.495, w1 - a, c));
    if (k % 4 === 0 && u % 4 === 0 && k) near.box(px(u) + 0.05, y - 0.05, s > 0 ? Z0 + w1 - 0.06 : Z0 - w1 - 0.1, 0.32, 1.2, 0.16, OLD); if (wet && h2(u, k) > 0.4) near.box(px(u) + h2(k, u) * 0.6, y - 0.1, s > 0 ? Z0 + w1 - 0.02 : Z0 - w1 - 0.1, 0.4, 0.3 + h2(u, k + 9) * 0.5, 0.12, mix(MOSS, u, k));
  } }
  // the stem, the keel, the stern's flat face with its carved board
  surfAs(v, "wood", () => { v.box(px(LEN - 0.4), -1.5, Z0 - 0.25, 0.6, 5.6, 0.5, OLD).box(px(LEN + 0.1), 2.4, Z0 - 0.3, 1.2, 1.4, 0.6, "#8a2f2a").box(px(LEN + 1), 3.2, Z0 - 0.3, 0.8, 0.9, 0.6, "#d9b84a"); for (let k = 0; k < 9; k++) { const w = wide(0.5, k + 1), y = deckY(0, 0) - HULL + k * 0.489; v.box(px(-0.35), y, Z0 - w, 0.4, 0.495, 2 * w, tone(mix(PLANK, k, 5), k, 1, 0.07)); } }); v.auto = true;
  // what stops you: the two sides, the breach left open, the bulkheads
  for (let u = 0; u < LEN; u += 1) for (const s of [-1, 1]) { const w = half(u + 0.5), inn = u > 5 && u < 20 ? 3 : Math.max(0, w - 0.5), y1 = deckY(u + 0.5, s * w) - 0.2, y0 = s < 0 && u >= HOLE[0] && u < HOLE[1] - 0.6 ? 2.75 : -1.6, z = s > 0 ? Z0 + inn : Z0 - w; solid(px(u), y0, z, 1, y1 - y0, w - inn);
    const open = (s < 0 && u > 18 && u < 22) || (s > 0 && u > 12 && u < 14); if (!open) solid(px(u), y1, s > 0 ? Z0 + w - 0.35 : Z0 - w, 1, u > 24 ? 0.6 : 1.1, 0.35); }
  for (const u of [5.6, 20]) { v.box(px(u), HOLD, Z0 - 3.2, 0.4, 3.4, 6.4, "#5f4632"); } solid(px(-0.4), -1.6, Z0 - 3.6, 0.5, 9, 7.2);
}
/* --- the deck, the poop over the cabin, their steps, the wheel --- */
function decks(v, near) {
  v.auto = false;
  for (let u = 0; u < LEN - 0.5; u++) for (let w = -5; w < 5; w++) { const c = w + 0.5; if (Math.abs(c) > half(u + 0.5) - 0.1) continue; if (u >= HATCH[0] && u < HATCH[1] && Math.abs(c) < 1) continue; const y = deckY(u + 0.5, c); if (u >= 6 && h2(u * 3, w) > 0.965 && u > 17) continue; surfAs(v, "wood", () => v.box(px(u), y - 0.22, Z0 + w, 1, 0.22, 0.985, tone(mix(PLANK, Math.floor(u / 4), w), w, u, 0.06))); solid(px(u), y - 0.3, Z0 + w, 1, 0.3, 1); }
  // the hatch's coaming, half of its cover thrown aside
  for (const s of [-1, 1]) v.box(px(HATCH[0]), deckY(14, s) - 0.1, Z0 + s * 1.06 - 0.08, HATCH[1] - HATCH[0], 0.3, 0.16, OLD); surfAs(v, "wood", () => { for (let i = 0; i < 4; i++) v.box(px(13) + i * 0.7, deckY(14, -3) + 0.05 + i * 0.02, Z0 - 3.4, 0.62, 0.12, 1.8, tone("#8a6a4a", i, 4)); });
  for (let u = 0; u < 6; u++) for (let w = -4; w < 4; w++) { const c = w + 0.5; if (Math.abs(c) > half(u + 0.5)) continue; const y = deckY(u + 0.5, c) + UPPER; surfAs(v, "wood", () => v.box(px(u), y - 0.22, Z0 + w, 1, 0.22, 0.985, tone(mix(PLANK, u, w), u, w, 0.06))); solid(px(u), y - 0.3, Z0 + w, 1, 0.3, 1); }
  for (let i = 0; i < 10; i++) { const u = 10.7 - i * 0.5, y = deckY(u, 2.8) + (i + 1) * 0.32; surfAs(v, "wood", () => v.box(px(u - 0.5), y - 0.16, Z0 + 2.1, 0.54, 0.16, 1.5, tone("#8a6a4a", i, 6))); solid(px(u - 0.5), y - 0.34, Z0 + 2.1, 0.5, 0.34, 1.5); }
  v.auto = true;
  // the poop's rail, the great lantern astern
  for (const [u0, w0, u1, w1] of [[0, -3.5, 0, 3.5], [0, -3.6, 6, -3.9], [0, 3.6, 5.4, 3.9], [5.9, -3.9, 5.9, 1.9]]) { const n = Math.max(Math.abs(u1 - u0), Math.abs(w1 - w0)), y = (t) => deckY(u0 + (u1 - u0) * t, w0 + (w1 - w0) * t) + UPPER; for (let i = 0; i < n; i++) { const t = i / n, u = u0 + (u1 - u0) * t, w = w0 + (w1 - w0) * t, along = Math.abs(u1 - u0) > 1, yy = y(t); near.box(px(u) + 0.1, yy, Z0 + w - 0.07, 0.14, 1, 0.14, "#8a6a4a"); v.auto = false; v.box(px(u), yy + 0.92, Z0 + w - 0.1, along ? 1.02 : 0.2, 0.14, along ? 0.2 : 1.02, "#8a2f2a"); v.auto = true; solid(px(u), yy - 0.1, Z0 + w - 0.1, along ? 1 : 0.2, 1.15, along ? 0.2 : 1); } }
  const y = deckY(3.6, -0.5) + UPPER; v.box(px(3.7), y, Z0 - 0.35, 0.4, 1, 0.5, OLD); for (let i = 0; i < 8; i++) { const a = i * 0.785; near.box(px(3.55), y + 1.1 + Math.sin(a) * 0.62 - 0.08, Z0 - 0.1 + Math.cos(a) * 0.62 - 0.08, 0.12, 0.17, 0.17, "#a8875a"); for (let k = 1; k < 5; k++) near.box(px(3.57), y + 1.1 + Math.sin(a) * k * 0.2 - 0.04, Z0 - 0.1 + Math.cos(a) * k * 0.2 - 0.04, 0.08, 0.09, 0.09, "#8a6a4a"); }
}
/* --- the hold: a floor of planks, ribs, a flight up to the hatch, the cargo --- */
function hold(v, far, near) {
  v.auto = false; for (let u = 5.8; u < 20; u += 1.42) surfAs(v, "wood", () => { for (let w = -3; w < 3; w += 1) v.box(px(u), HOLD - 0.2, Z0 + w, 1.42, 0.2, 0.98, tone(mix(["#6a4f39", "#5f4632", "#735740"], u, w), w, u, 0.06)); });
  for (let u = 6.6; u < 20; u += 2.2) for (const s of [-1, 1]) if (!(s < 0 && u > HOLE[0] - 0.4 && u < HOLE[1] + 0.2)) v.box(px(u), HOLD, s > 0 ? Z0 + 2.75 : Z0 - 3.05, 0.35, 3.1, 0.3, OLD); for (let u = 6.6; u < 20; u += 2.2) if (u < HATCH[0] || u > HATCH[1]) v.box(px(u), 3.05 - (u - 6) * 0.05, Z0 - 3, 0.3, 0.32, 6, OLD);
  v.auto = true; solid(px(5.6), -1.4, Z0 - 4.4, 14.8, 1.4 + HOLD, 8.6); solid(px(HOLE[0] - 0.2), -0.6, Z0 - 5.1, 2.9, 0.6 + HOLD / 2, 1);
  const n = 11, rise = (deckY(16.5, 0) - HOLD) / (n + 1); for (let i = 0; i < n; i++) { const y = HOLD + (i + 1) * rise; v.auto = false; surfAs(v, "wood", () => v.box(px(11 + i * 0.5), y - 0.14, Z0 - 0.75, 0.56, 0.14, 1.5, tone("#9a7a55", i, 8))); v.auto = true; solid(px(11 + i * 0.5), y - 0.34, Z0 - 0.75, 0.5, 0.34, 1.5); for (const s of [-1, 1]) near.box(px(11 + i * 0.5), y - 0.4, Z0 + s * 0.78 - 0.05, 0.56, 0.42, 0.1, OLD); }
  for (const [u, w, s] of [[17.6, 1.5, 1.1], [18.8, 1.7, 0.9], [18.5, 0.3, 1], [17.9, 1.6, 0.8], [6.4, 1.5, 1.1]]) { const up = u === 17.9 ? HOLD + 1.1 : HOLD; v.box(px(u), up, Z0 + w, s, s, s, tone("#8a6a45", u, w)); v.auto = false; v.box(px(u) - 0.03, up + s * 0.4, Z0 + w - 0.03, s + 0.06, s * 0.2, s + 0.06, OLD); v.auto = true; }
  for (const [u, w] of [[18.6, -2.4], [17.5, -2.5], [6.5, -1.6]]) { v.box(px(u), HOLD, Z0 + w, 0.9, 1.1, 0.9, "#7a5236"); near.box(px(u) - 0.03, HOLD + 0.25, Z0 + w - 0.03, 0.96, 0.1, 0.96, "#3a3a44").box(px(u) - 0.03, HOLD + 0.8, Z0 + w - 0.03, 0.96, 0.1, 0.96, "#3a3a44"); }
  // water that came in glows a little, lanterns still burn
  for (const [u, w] of [[8.4, 1.9], [17, -0.4]]) { far.box(px(u), 2.2, Z0 + w, 0.36, 0.46, 0.36, "#ffc46b", true); near.box(px(u) + 0.15, 2.66, Z0 + w + 0.15, 0.06, 0.5, 0.06, "#2b2b35"); light(L, px(u) + 0.2, 2, Z0 + w, 20, 10, "#ffb45a", "always"); }
}
/* --- the cabin under the poop: the captain's bed, his table, his windows over the shore --- */
function cabin(v, far, near) {
  const y = deckY(3, 0), W = "#7d5e44"; v.auto = false;
  for (const s of [-1, 1]) for (let u = 0; u < 6; u++) { const w = half(u + 0.5) - 0.3, yy = deckY(u, s * w); surfAs(v, "wood", () => v.box(px(u), yy - 0.5, s > 0 ? Z0 + w - 0.2 : Z0 - w, 1, UPPER + 0.5, 0.22, tone(W, u, s))); if (u % 2) far.box(px(u) + 0.15, yy + 1, s > 0 ? Z0 + w : Z0 - w - 0.05, 0.7, 0.8, 0.08, "#ffcf7a", "lit"); }
  surfAs(v, "wood", () => { for (const [a, b] of [[-3.4, -0.9], [0.9, 3.4]]) v.box(px(5.8), deckY(6, b), Z0 + a, 0.22, UPPER + 0.4, b - a, W); v.box(px(5.8), y + 2.3, Z0 - 0.9, 0.22, UPPER - 1.9, 1.8, W); for (let w = -3.3; w < 3.2; w += 1.32) v.box(px(-0.35), deckY(0, w + 0.6), Z0 + w, 0.3, UPPER, 1.3, tone(W, w, 1)); });
  for (const w of [-2.4, -0.55, 1.3]) { far.box(px(-0.46), deckY(0, w) + 1, Z0 + w, 0.1, 1.1, 1.1, "#ffcf7a", "lit"); v.box(px(-0.5), deckY(0, w) + 0.86, Z0 + w - 0.12, 0.2, 0.14, 1.34, "#d9b84a").box(px(-0.5), deckY(0, w) + 2.1, Z0 + w - 0.12, 0.2, 0.14, 1.34, "#d9b84a"); } v.auto = true;
  for (const s of [-1, 1]) solid(px(0), y - 0.6, s > 0 ? Z0 + 2.9 : Z0 - 3.4, 6, UPPER - 0.2, 0.5); solid(px(5.8), y - 0.6, Z0 - 3.4, 0.25, UPPER - 0.2, 2.5); solid(px(5.8), y - 0.6, Z0 + 0.9, 0.25, UPPER - 0.2, 2.5);
  const t = deckY(2, -1.4); v.box(px(1.2), t - 0.1, Z0 - 2.2, 1.3, 0.95, 1.6, "#6b4a30"); near.box(px(1.55), t + 0.85, Z0 - 1.9, 0.44, 0.06, 0.6, "#f3f0e7").box(px(1.55), t + 0.85, Z0 - 1.28, 0.44, 0.06, 0.6, "#e9e4d6"); far.box(px(2.15), t + 0.85, Z0 - 0.95, 0.12, 0.3, 0.12, "#f3f0e7").box(px(2.17), t + 1.15, Z0 - 0.93, 0.08, 0.14, 0.08, "#ffcf7a", true);
  const b = deckY(2, 2); v.box(px(0.4), b - 0.2, Z0 + 1.4, 2.4, 0.6, 1.4, "#5f4632"); surfAs(near, "cloth", () => near.box(px(0.45), b + 0.4, Z0 + 1.45, 1.7, 0.16, 1.3, "#1d4f7a").box(px(2.2), b + 0.4, Z0 + 1.55, 0.5, 0.2, 1.1, "#e9e4d6")); v.box(px(4.6), deckY(5, 2.4) - 0.1, Z0 + 2, 1, 0.8, 0.8, "#8a5a2a");
  far.box(px(3.4), y + 2.5, Z0 - 0.2, 0.36, 0.42, 0.36, "#ffc46b", true); light(L, px(3.5), y + 2.2, Z0, 18, 8, "#ffb45a", "always");
  far.box(px(-0.9), y + UPPER + 1.2, Z0 - 0.35, 0.7, 0.9, 0.7, "#ffc46b", "lamp"); near.box(px(-1), y + UPPER + 2.1, Z0 - 0.45, 0.9, 0.2, 0.9, "#d9b84a").box(px(-1), y + UPPER + 1.05, Z0 - 0.45, 0.9, 0.16, 0.9, "#d9b84a").box(px(-0.7), y + UPPER - 0.6, Z0 - 0.12, 0.2, 1.7, 0.2, "#2b2b35"); light(L, px(-0.6), y + UPPER + 1.6, Z0, 34, 20);
}
/* --- the masts, the torn sail, the crow's nest, the spar that carries the rope --- */
const PIVOT = [px(25.4), 12.2, Z0 + 0.4], ROPE = 6.7, TURN = 0.2;
function rigging(v, far, near) {
  const mx = px(MAST), my = deckY(MAST, 0), fx = px(FORE), wood = "#6b4d34"; const pole = (x, y0, y1, w) => { v.auto = false; for (let y = y0, k = 0; y < y1; y += 2, k++) v.box(x - w / 2, y, Z0 - w / 2 - 0, w - k * 0.02, Math.min(2, y1 - y), w - k * 0.02, tone(wood, k, x, 0.06)); v.auto = true; solid(x - w / 2, y0, Z0 - w / 2, w, y1 - y0, w); };
  pole(mx, my - 0.3, 21, 0.75); pole(fx, deckY(FORE, 0) - 0.3, 13.4, 0.6);
  // rungs up the main mast, the nest
  for (let y = my + 0.4; y < NEST; y += 0.45) near.box(mx + 0.36, y, Z0 - 0.32, 0.12, 0.1, 0.64, "#a8875a"); v.auto = false; surfAs(v, "wood", () => { for (let i = 0; i < 6; i++) v.box(mx - 1.5 + i * 0.5, NEST - 0.2, Z0 - 1.5, 0.48, 0.2, 3, tone("#8a6a4a", i, 9)); }); for (const [a, b, w, d] of [[-1.5, -1.5, 3, 0.14], [-1.5, 1.36, 3, 0.14], [-1.5, -1.5, 0.14, 3], [1.36, -1.5, 0.14, 3]]) { v.box(mx + a, NEST + 0.85, Z0 + b, w, 0.16, d, "#8a2f2a").box(mx + a, NEST + 0.4, Z0 + b, w, 0.12, d, "#8a6a4a"); solid(mx + a, NEST, Z0 + b, w, 1.05, d); } v.auto = true; solid(mx - 1.5, NEST - 0.3, Z0 - 1.5, 3, 0.3, 3);
  for (const [a, b] of [[-1.5, -1.5], [1.32, -1.5], [-1.5, 1.32], [1.32, 1.32]]) near.box(mx + a, NEST, Z0 + b, 0.18, 1, 0.18, OLD);
  // the yards: the great one hangs crooked, its sail in rags; a flag at the top
  v.auto = false; for (let i = 0; i < 13; i++) v.box(mx - 0.75, 12.4 - i * 0.09, Z0 - 6.5 + i, 0.32, 0.32, 1.02, wood); surfAs(far, "cloth", () => { for (let z = -5.5; z < 5.5; z += 0.5) for (let y = 0; y < 13; y++) { const t = y / 13, rag = 0.52 + 0.4 * h2(Math.floor(z * 1.4), 3); if (t > rag || h2(Math.floor(z), Math.floor(y / 2) + 20) > 0.86) continue; const belly = Math.sin(t * Math.PI) * 0.7; far.box(mx - 0.9 - belly, 11.75 - y * 0.5 - (z + 6) * 0.09, Z0 + z, 0.1, 0.51, 0.51, (Math.floor(z + 6) % 4 < 1 ? "#c25a4a" : mix(["#e9e0c8", "#ded3b6", "#f0e8d2"], y, z))); } });
  surfAs(far, "cloth", () => { for (let i = 0; i < 6; i++) far.box(mx + 0.3 + i * 0.5, 19.4 - i * 0.12, Z0 - 0.04, 0.52, 1.3 - i * 0.12, 0.08, i % 2 ? "#8a2f2a" : "#a83a32"); }); v.box(mx - 0.22, 21, Z0 - 0.22, 0.44, 0.3, 0.44, "#d9b84a");
  // the spar forward, held by the fore mast, and the stays
  for (let i = 0; i < 9; i++) v.box(fx - 0.6 + i * 0.75, 11.9 + i * 0.045, Z0 - 0.16 + i * 0.05, 0.78, 0.34, 0.34, wood); v.auto = true;
  const stay = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.35); for (let i = 0; i < n; i++) { const t = i / n; near.box(a[0] + (b[0] - a[0]) * t - 0.04, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 0.04, 0.09, 0.3, 0.09, "#8a7a5a"); } };
  stay([mx, 19, Z0], [fx, 13, Z0]); stay([fx, 13.2, Z0], [px(LEN), 3.8, Z0]); for (const s of [-1, 1]) { stay([mx, 14, Z0 + s * 0.4], [mx - 2, deckY(7, s * 4.3) + 1, Z0 + s * 4.3]); stay([mx, 14, Z0 + s * 0.4], [mx + 2, deckY(11, s * 4.3) + 1, Z0 + s * 4.3]); }
  tipBox(mx - 0.6, my, Z0 - 0.6, 1.2, 9, 1.2, () => fiche("Le grand mât", "Il tient encore. De là-haut on voit les deux rives."));
}
/* --- what it lies on: stones, sand, the planks it lost, an anchor --- */
function shore(v, far, near) {
  natOn("stone"); for (const [x, z, s] of [[-164.8, -24.6, 1.6], [-160, -28, 1.1], [-147.6, -28.2, 1.7], [-148.8, -15.4, 1.5], [-157.4, -15.2, 1.2], [-165.4, -18.4, 1.3], [-150.6, -27.6, 0.8]]) v.box(x - s / 2, -0.2, z - s / 2, s, s * 0.8, s * 0.9, mix(["#6b6b75", "#5d6470", "#7d7d8c"], x, z)); natOff();
  for (let x = -168; x < -142; x++) for (let z = -32; z < -11; z++) { const a = x + 0.5, b = z + 0.5, d = Math.hypot(Math.max(0, Math.abs(a + 154) - 9), Math.max(0, Math.abs(b - Z0) - 3)); if (d > 2.2 + vnoise(x / 3, z / 3) * 3.4 || inWater(a, b) || reliefAt(a, b)) continue; far.top(x, 0.032, z, 1, 1, mix(["#cbb98f", "#c2ae82", "#d6c59c"], x, z)); }
  for (const [x, z, w, d] of [[-156.6, -28.8, 2.2, 0.4], [-151.2, -29.6, 0.4, 1.9], [-159.2, -30, 1.6, 0.36], [-166.2, -21.6, 0.4, 2]]) near.box(x, 0.03, z, w, 0.12, d, tone("#8a6a4a", x, z));
  v.auto = false; v.box(-161.6, 0, -30.6, 0.3, 2.1, 0.3, "#3a3a44").box(-162.3, 1.7, -30.55, 1.7, 0.2, 0.2, "#3a3a44").box(-162.6, 0, -30.6, 1.2, 0.3, 0.3, "#3a3a44").box(-161.6, 0, -30.6, 1.3, 0.3, 0.3, "#3a3a44").box(-162.7, 0.1, -30.6, 0.3, 0.6, 0.3, "#3a3a44").box(-160.5, 0.1, -30.6, 0.3, 0.6, 0.3, "#3a3a44"); v.auto = true; solid(-161.7, 0, -30.7, 0.5, 2.1, 0.5);
}

/* --- what one does: up the mast and down again, the logbook, the rope --- */
let den = null, low = null, // both are rooms only while one is in them: up the flight the camera is already outside
   said = 0, climb = null, swing = null, fly = null, rope = null; const W = { a: 0, w: 0 }, J = new T.Vector3();
const by = (x, z, r) => Math.hypot(player.position.x - x, player.position.z - z) < r;
function offer() {
  const p = player.position, mx = px(MAST); if (climb || fly) return null; if (swing) return { key: "Espace", text: "lâcher la corde", run: letGo };
  if (by(mx, Z0, 1.6) && p.y > NEST - 0.4) return { text: "redescendre du mât", run: () => up(false) }; if (by(mx, Z0, 1.5) && p.y > 3.5 && p.y < 6) return { text: "grimper au mât", run: () => up(true) };
  if (by(PIVOT[0], PIVOT[2], 1.9) && p.y > 2.4 && p.y < 5) return { text: "se balancer à la corde", run: grab }; if (!kept("wreck").log && p.y > 4 && p.y < 6.4 && by(LOGBOOK.at.x, LOGBOOK.at.z, LOGBOOK.r)) return { text: "lire la dernière page", run: read }; return null;
}
function up(way) { climb = { to: way ? NEST : deckY(MAST, 0) + 0.1, way }; player.position.x = px(MAST) + 0.78; player.position.z = Z0; player.rotation.y = -Math.PI / 2; }
function read() { kept("wreck").log = true; keep(); said = 8; snd("bookFlip2", null, 0.6); burst(V(px(1.8), deckY(2, 0) + 1.2, Z0 - 1.4), "#f5d76e", 16, 2.4); }
function grab() { swing = { t: 0 }; W.a = -0.12; W.w = -1.1; snd("cloth2", null, 0.5); }
function letGo() { const v = ROPE * W.w; fly = { x: v * Math.cos(W.a) * Math.cos(TURN), z: v * Math.cos(W.a) * Math.sin(TURN), t: 0 }; PH.vy = v * Math.sin(W.a) + 3; PH.ground = false; swing = null; snd("cloth1", null, 0.5); }
function ropeUp() {
  const g = new T.Group(), r = new T.Mesh(new T.BoxGeometry(0.11, ROPE + 0.4, 0.11), new T.MeshLambertMaterial({ color: "#c9b083" })), k = new T.Mesh(new T.BoxGeometry(0.3, 0.34, 0.3), new T.MeshLambertMaterial({ color: "#a8875a" })); r.position.y = -(ROPE + 0.4) / 2; k.position.y = -ROPE - 0.3; r.castShadow = true; g.add(r, k); const o = new T.Group(); o.add(g); o.position.set(...PIVOT); o.rotation.y = -TURN; L.root.add(o); rope = g;
}
function step(dt, close) {
  const p = player.position; if (said > 0) said -= dt; den.closed = p.y < 3.4 || p.y > 6.9; low.closed = p.y > 0.95; low.cam.pitch = p.y > 0.5 ? [0.03, 0.08] : [0.05, 0.22]; den.cam.pitch = [0.05, 0.2]; if (S.tp || S.intro) climb = swing = fly = null; if (!close) return;
  const limbs = player.userData.limbs, arms = (a) => { if (limbs) limbs[2].rotation.x = limbs[3].rotation.x = a; };
  if (climb) { const d = climb.to - p.y; PH.vy = 0; PH.ground = false; p.x = px(MAST) + 0.78; p.z = Z0; p.y += Math.sign(d) * Math.min(Math.abs(d), (climb.way ? 4.2 : 7) * dt); arms(-2.4 + Math.sin(simT * 9) * 0.4); if (Math.abs(d) < 0.03) { p.x = px(MAST) + 0.85; p.y += 0.02; climb = null; PH.ground = true; } }
  if (swing) { // a pendulum that gains a little by itself, more with your keys; it never goes over 55 degrees
    swing.t += dt; const push = S.keys.has("z") || S.keys.has("w") || S.keys.has("arrowup") ? 1 : S.keys.has("s") || S.keys.has("arrowdown") ? -1 : 0, n = Math.ceil(dt / 0.02); for (let i = 0; i < n; i++) { const h = dt / n, far = Math.abs(W.a) > 0.95; W.w += (-(14 / ROPE) * Math.sin(W.a) + (far ? 0 : Math.sign(W.w) * 0.32 + (push && Math.sign(W.w) === push ? 0.6 : 0))) * h; W.a += W.w * h; if (Math.abs(W.a) > 1) { W.a = Math.sign(W.a); W.w = 0; } }
    const s = ROPE * Math.sin(W.a); J.set(PIVOT[0] + s * Math.cos(TURN), PIVOT[1] - ROPE * Math.cos(W.a) - 1.85, PIVOT[2] + s * Math.sin(TURN)); p.copy(J); player.rotation.y = Math.PI / 2 - TURN; PH.vy = 0; PH.ground = false; arms(-3); if (swing.t > 0.4 && S.keys.has(" ")) letGo();
  } else if (Math.abs(W.a) > 0.01 || Math.abs(W.w) > 0.01) { W.w += (-(14 / ROPE) * Math.sin(W.a) - W.w * 0.5) * dt; W.a += W.w * dt; } else if (!REDUCED) W.a = Math.sin(simT * 0.9) * 0.009;
  rope.rotation.z = W.a;
  if (fly) { fly.t += dt; moveP(fly.x * dt, fly.z * dt); if (PH.ground || fly.t > 3) fly = null; }
}
