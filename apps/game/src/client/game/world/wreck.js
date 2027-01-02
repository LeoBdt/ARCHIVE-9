import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, Vox, h2, simT, solid, vnoise } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { PH, moveP } from "../actors/physics.js";
import { camRoom, camVolume } from "../camera/camera.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { inWater } from "./land.js";
import { L_ } from "./lights.js";
import { boards, keep, kept, lamp, lantern, light, limb, mix, nearWay, outing, raise, rope as cord, sculpt, sign, soft, tone, way } from "./outings.js";
import { play } from "./outings-sounds.js";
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

export function* init() {
  yield* raise(L, function* (v, far, near) { hull(v, near); yield; decks(v, near); yield; hold(v, far, near); yield; cabin(v, far, near); yield; rigging(v, far, near); yield; shrouds(); yield; shore(v, far, near); yield; way(v, WAY, 1.3); yield; for (const [x, z] of [[-151.4, -61], [-159.6, -46], [-158.4, -33]]) lamp(L, v, x, z); yield; });
  yield; sign(L, -153.6, -67.6, "L'épave", [-155, -57]); yield; ropeUp(); yield; yield* wheelUp(); yield; lidUp(); yield;
  low = { name: "la cale", closed: true }; camRoom(low, { box: [px(6.3), HOLD, Z0 - 3, px(19.7), 3.5, Z0 + 3], gates: [{ s: "n", a0: px(HOLE[0]), a1: px(HOLE[1]), y1: 2.7, depth: 1.7 }], under: true, far: 7 });
  den = { name: "la cabine", closed: true }; camRoom(den, { box: [px(0.4), 4, Z0 - 3, px(5.8), 7.45, Z0 + 2.9], gates: [{ s: "e", a0: Z0 - 0.9, a1: Z0 + 0.9, y1: 6.7, depth: 0.6 }], under: true });
  camVolume({ name: "nest", in: (p) => p.y > NEST - 0.6 && Math.abs(p.x - px(MAST)) < 2.3 && Math.abs(p.z - Z0) < 2.3, dist: 9, pitch: [0.05, 0.7] });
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
    if (k % 4 === 0 && u % 4 === 0 && k) near.box(px(u) + 0.05, y - 0.05, s > 0 ? Z0 + w1 - 0.06 : Z0 - w1 - 0.1, 0.32, 1.2, 0.16, OLD); if (wet && u < 24 && h2(u, k) > 0.4) near.box(px(u) + h2(k, u) * 0.6, y - 0.1, s > 0 ? Z0 + w1 - 0.02 : Z0 - w1 - 0.1, 0.4, 0.3 + h2(u, k + 9) * 0.5, 0.12, mix(MOSS, u, k));
  } }
  // the stem, the keel, the stern's flat face with its carved board
  surfAs(v, "wood", () => { v.box(px(LEN - 0.4), -1.5, Z0 - 0.25, 0.6, 5.6, 0.5, OLD).box(px(LEN + 0.1), 2.4, Z0 - 0.3, 1.2, 1.4, 0.6, "#8a2f2a").box(px(LEN + 1), 3.2, Z0 - 0.3, 0.8, 0.9, 0.6, "#d9b84a"); for (let k = 0; k < 9; k++) { const w = wide(0.5, k + 1), y = deckY(0, 0) - HULL + k * 0.489; v.box(px(-0.35), y, Z0 - w, 0.4, 0.495, 2 * w, tone(mix(PLANK, k, 5), k, 1, 0.07)); } }); v.auto = true;
  // what stops you: the two sides, the breach left open, the bulkheads
  for (let u = 0; u < LEN; u += 1) for (const s of [-1, 1]) { const w = half(u + 0.5), inn = u > 5 && u < 20 ? 3 : Math.max(0, w - 0.5), y1 = deckY(u + 0.5, s * w) - 0.2, y0 = s < 0 && u >= HOLE[0] && u < HOLE[1] - 0.6 ? 2.75 : -1.6, z = s > 0 ? Z0 + inn : Z0 - w; solid(px(u), y0, z, 1, y1 - y0, w - inn);
    const open = (s < 0 && u > 18 && u < 22) || (s > 0 && u > 12 && u < 14); if (!open) solid(px(u), y1, s > 0 ? Z0 + w - 0.35 : Z0 - w, 1, u > 24 ? 0.6 : 1.1, 0.35); }
  for (let u = 20; u < LEN - 0.5; u++) { const w = half(u + 0.5); solid(px(u), -1.6, Z0 - w, 1, Math.min(deckY(u + 0.5, w), deckY(u + 0.5, -w)) + 1.3, 2 * w); } // the bow beyond its bulkhead is closed: full, or one slips in by the planks' edge and stays
  for (const u of [5.6, 20]) { v.box(px(u), HOLD, Z0 - 3.2, 0.4, 3.4, 6.4, "#5f4632"); } solid(px(-0.4), -1.6, Z0 - 3.6, 0.5, 9, 7.2);
}
/* --- the deck, the poop over the cabin, their steps, the wheel --- */
function decks(v, near) {
  v.auto = false;
  for (let u = 0; u < LEN - 0.5; u++) for (let w = -5; w < 5; w++) { const c = w + 0.5; if (Math.abs(c) > half(u + 0.5) - 0.1) continue; if (u >= HATCH[0] && u < HATCH[1] && Math.abs(c) < 1) continue; const y = deckY(u + 0.5, c); if (u > 17 && u < 19 && Math.abs(c) < 2 && h2(u * 3, w) > 0.8) continue; /* over the hold only: the bow beyond its bulkhead has no way out */ surfAs(v, "wood", () => v.box(px(u), y - 0.22, Z0 + w, 1, 0.22, 0.985, tone(mix(PLANK, Math.floor(u / 4), w), w, u, 0.06))); solid(px(u), y - 0.3, Z0 + w, 1, 0.3, 1); }
  // the hatch's coaming, half of its cover thrown aside
  for (const s of [-1, 1]) v.box(px(HATCH[0]), deckY(14, s) - 0.1, Z0 + s * 1.06 - 0.08, HATCH[1] - HATCH[0], 0.3, 0.16, OLD); surfAs(v, "wood", () => { for (let i = 0; i < 4; i++) v.box(px(13) + i * 0.7, deckY(14, -3.4) - 0.42 + i * 0.02, Z0 - 3.4, 0.62, 0.52, 1.8, tone("#8a6a4a", i, 4)); });
  for (let u = 0; u < 6; u++) for (let w = -4; w < 4; w++) { const c = w + 0.5; if (Math.abs(c) > half(u + 0.5)) continue; const y = deckY(u + 0.5, c) + UPPER; surfAs(v, "wood", () => v.box(px(u), y - 0.22, Z0 + w, 1, 0.22, 0.985, tone(mix(PLANK, u, w), u, w, 0.06))); solid(px(u), y - 0.3, Z0 + w, 1, 0.3, 1); }
  for (let i = 0; i < 10; i++) { const u = 10.7 - i * 0.5, y = deckY(u, 2.8) + (i + 1) * 0.32; surfAs(v, "wood", () => v.box(px(u - 0.5), y - 0.12, Z0 + 2.1, 0.56, 0.12, 1.5, tone("#a5835a", i, 6)).box(px(u - 0.5) + 0.06, y - 0.45, Z0 + 2.16, 0.44, 0.34, 1.38, tone("#6d5038", i, 2))); solid(px(u - 0.5), y - 0.34, Z0 + 2.1, 0.5, 0.34, 1.5); }
  v.auto = true;
  // the poop's rail, the great lantern astern
  for (const [u0, w0, u1, w1] of [[0, -3.5, 0, 3.5], [0, -3.6, 6, -3.9], [0, 3.6, 5.4, 3.9], [5.9, -3.9, 5.9, 1.9]]) { const n = Math.max(Math.abs(u1 - u0), Math.abs(w1 - w0)), y = (t) => deckY(u0 + (u1 - u0) * t, w0 + (w1 - w0) * t) + UPPER; for (let i = 0; i < n; i++) { const t = i / n, u = u0 + (u1 - u0) * t, w = w0 + (w1 - w0) * t, along = Math.abs(u1 - u0) > 1, yy = y(t); near.box(px(u) + 0.1, yy - 0.14, Z0 + w - 0.07, 0.14, 1.14, 0.14, "#8a6a4a"); v.auto = false; v.box(px(u), yy + 0.92, Z0 + w - 0.1, along ? 1.02 : 0.2, 0.14, along ? 0.2 : 1.02, "#8a2f2a"); v.auto = true; solid(px(u), yy - 0.1, Z0 + w - 0.1, along ? 1 : 0.2, 1.15, along ? 0.2 : 1); } }
  binnacle(v, near);
}
/* --- the helm: a wheel of eight spokes that turns, its post, and the compass in its case before it --- */
const HELM = [3.3, -0.1], helmY = () => deckY(HELM[0], HELM[1]) + UPPER; let wheel = null, turn = { a: 0, v: 0 };
function binnacle(v, near) {
  const [u, w] = HELM, x = px(u), z = Z0 + w, y = helmY(), BR = "#d9b84a", W1 = "#7d5a3c", W2 = "#5a3d28";
  // the post: two cheeks that hold the axle, a shelf between them
  for (const s of [-1, 1]) { v.box(x + 0.16, y - 0.1, z + s * 0.24 - 0.09, 0.34, 1.62, 0.18, W1); near.box(x + 0.12, y + 1.5, z + s * 0.24 - 0.12, 0.42, 0.1, 0.24, BR).box(x + 0.11, y, z + s * 0.24 - 0.13, 0.44, 0.16, 0.26, W2); } v.box(x + 0.2, y + 0.3, z - 0.2, 0.26, 0.5, 0.4, W2); near.box(x + 0.02, y + 1.2, z - 0.05, 0.5, 0.1, 0.1, BR);
  // what the helmsman stands on: a grating, on its two battens
  v.auto = false; for (let i = 0; i < 7; i++) v.box(x - 1.35 + i * 0.17, y + 0.02, z - 0.75, 0.09, 0.09, 1.5, tone("#9a7a55", i, 3)); for (const s of [-0.7, -0.05, 0.6]) v.box(x - 1.38, y - 0.12, z + s, 1.2, 0.18, 0.1, W2); v.auto = true;
  // the compass: a turned case, a brass lid pushed back, the rose lit from under, two iron spheres
  const cx = x + 1.15; v.box(cx - 0.3, y - 0.1, z - 0.3, 0.6, 0.95, 0.6, W1); near.box(cx - 0.34, y, z - 0.34, 0.68, 0.12, 0.68, W2).box(cx - 0.34, y + 0.78, z - 0.34, 0.68, 0.1, 0.68, W2).box(cx - 0.27, y + 0.88, z - 0.27, 0.54, 0.12, 0.54, BR).box(cx - 0.21, y + 1, z - 0.21, 0.42, 0.025, 0.42, "#f3ead0", true).box(cx - 0.02, y + 1.025, z - 0.17, 0.04, 0.012, 0.17, "#b3202f", true).box(cx - 0.02, y + 1.025, z, 0.04, 0.012, 0.17, "#26304a", true).box(cx + 0.21, y + 0.98, z - 0.24, 0.06, 0.34, 0.48, BR);
  for (const s of [-1, 1]) near.box(cx - 0.05, y + 0.66, z + s * 0.36 - 0.06, 0.1, 0.08, 0.12, BR).box(cx - 0.11, y + 0.62, z + s * 0.5 - 0.11, 0.22, 0.22, 0.22, "#3a3a44"); for (const s of [-0.18, 0.06]) near.box(cx - 0.31, y + 0.3, z + s, 0.02, 0.34, 0.12, BR);
  light(L, cx - 0.2, y + 1.4, z, 7, 4, "#ffdf9a", "always");
}
function* wheelUp() {
  const v = new Vox(), U = 0.05, r = (y, z) => Math.hypot(y, z), spokes = Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4 + 0.39, c = Math.cos(a), d = Math.sin(a); return [limb([0, 1.1 + c * 0.1, d * 0.1], [0, 1.1 + c * 0.78, d * 0.78], 0.04), limb([0, 1.1 + c * 0.78, d * 0.78], [0, 1.1 + c * 0.98, d * 0.98], 0.05, 0.062)]; });
  yield* sculpt(v, [0, -1.1, 0], U, [0.15, 2.2, 1.1], (x, y, z) => { const q = r(y - 1.1, z); return (Math.abs(x) < 0.075 && q > 0.6 && q < 0.74) || (Math.abs(x) < 0.13 && q < 0.14) || (Math.abs(x) < 0.06 && spokes.some((p) => p[0](x, y, z) || p[1](x, y, z))); },
    (x, y, z) => { const q = r(y - 1.1, z); return q < 0.14 ? "#d9b84a" : q > 0.64 && q < 0.7 && Math.abs(x) > 0.05 ? "#d9b84a" : q > 0.76 ? "#c08a50" : q > 0.58 ? tone("#8a5a34", Math.round(y * 9), Math.round(z * 9), 0.05) : "#9a6a3e"; });
  wheel = new T.Group(); wheel.add(v.build()); wheel.position.set(px(HELM[0]), helmY() + 1.25, Z0 + HELM[1]); L.root.add(wheel); solid(px(HELM[0]) - 0.1, helmY(), Z0 + HELM[1] - 0.8, 0.22, 2.1, 1.6);
}

/* --- the hold: lined with boards, lit from four sides by four different lights: the breach, the hatch, its lanterns, and the lake that came in --- */
const IN = 3, LINING = ["#8d6c4e", "#7f6046", "#987656"], FLOOR = ["#a5835c", "#977550", "#b08d64"], under = (u, w) => deckY(u, w) - 0.22;
function hold(v, far, near) {
  boards(v, [px(5.8), HOLD - 0.2, Z0 - IN, 14.4, 0.2, 2 * IN], 2, 0.5, FLOOR, 3); v.auto = true; solid(px(5.6), -1.4, Z0 - 4.4, 14.8, 1.4 + HOLD, 8.6); solid(px(HOLE[0] - 0.2), -0.6, Z0 - 5.1, 2.9, 0.6 + HOLD / 2, 1);
  // the lining: the lower boards stayed under water, green and dark; over them, dry wood. Its breach is cut clean, with the frames showing
  const gap = [HOLE[0] - 0.1, HOLE[1] + 0.1], side = (s, u0, u1, y0, y1, cols, seed) => boards(v, [px(u0), y0, s > 0 ? Z0 + IN : Z0 - IN - 0.16, u1 - u0, y1 - y0, 0.16], 1, 0.42, cols, seed);
  for (const s of [-1, 1]) for (const [a, b] of s > 0 ? [[6, 13], [13, 20]] : [[6, gap[0]], [gap[1], 15], [15, 20]]) { side(s, a, b, HOLD, 1.4, ["#4f5a44", "#465240", "#5a6048"], a); side(s, a, b, 1.4, under((a + b) / 2, s * IN) + 0.12, LINING, a + s); near.box(px(a), 1.36, s > 0 ? Z0 + IN - 0.07 : Z0 - IN, b - a, 0.12, 0.07, "#3f4a38"); }
  side(-1, gap[0], gap[1], 2.75, under(9.3, -IN) + 0.12, LINING, 4);
  for (const u of [gap[0] - 0.3, gap[1]]) v.box(px(u), HOLD - 0.1, Z0 - IN - 0.9, 0.3, 3, 1.05, OLD); v.box(px(gap[0] - 0.3), 2.62, Z0 - IN - 0.5, gap[1] - gap[0] + 0.6, 0.28, 0.62, OLD);
  // frames up the sides, a knee at the top of each, the deck's beams over your head
  for (let u = 6.6; u < 20; u += 2.2) { const t = under(u, 0), over = u > HATCH[0] - 0.4 && u < HATCH[1] + 0.1; for (const s of [-1, 1]) { const y = under(u, s * IN); if (s > 0 || u < gap[0] - 0.4 || u > gap[1] + 0.3) v.box(px(u), HOLD, s > 0 ? Z0 + IN - 0.24 : Z0 - IN, 0.34, y - HOLD, 0.24, "#5c412c"); near.box(px(u) + 0.04, y - 0.62, s > 0 ? Z0 + IN - 0.52 : Z0 - IN + 0.24, 0.26, 0.62, 0.28, "#6b4c33").box(px(u) + 0.04, y - 0.34, s > 0 ? Z0 + IN - 0.8 : Z0 - IN + 0.5, 0.26, 0.34, 0.3, "#6b4c33"); }
    v.auto = false; for (const [a, b] of over ? [[-IN, -1.1], [1.1, IN]] : [[-IN, -1], [-1, 1], [1, IN]]) v.box(px(u), t - Math.max(a * 0.16, b * 0.16) - 0.14, Z0 + a, 0.3, 0.3, b - a, "#5c412c"); v.auto = true; }
  // two bulkheads of upright boards, a round-topped door painted on the forward one
  for (const u of [5.6, 20]) { boards(v, [px(u), HOLD, Z0 - IN - 0.2, 0.3, under(u, IN) - HOLD + 0.05, 2 * IN + 0.4], 2, 0.5, ["#7a5b41", "#6c4f38", "#866548"], u); boards(v, [px(u), under(u, IN) - 0.1, Z0 - IN - 0.2, 0.3, 1.02, IN + 1.5], 2, 0.5, ["#7a5b41", "#6c4f38"], u + 1); near.box(px(u) + (u < 9 ? 0.3 : -0.08), 1.9, Z0 - IN, 0.08, 0.2, 2 * IN, OLD); }
  // the flight to the hatch: treads on two strings, a handrail each side
  const n = 11, rise = (deckY(16.5, 0) - HOLD) / (n + 1), at = (i) => [px(11 + i * 0.5), HOLD + (i + 1) * rise]; v.auto = false;
  for (let i = 0; i < n; i++) { const [x, y] = at(i); surfAs(v, "wood", () => v.box(x, y - 0.1, Z0 - 0.75, 0.58, 0.1, 1.5, tone("#c09a6a", i, 8)).box(x + 0.06, y - 0.38, Z0 - 0.68, 0.46, 0.3, 1.36, tone("#7a5a3e", i, 2))); solid(x, y - 0.38, Z0 - 0.75, 0.5, 0.38, 1.5); for (const s of [-1, 1]) v.box(x, y - 0.46, Z0 + s * 0.79 - 0.05, 0.54, 0.5, 0.1, OLD); }
  for (const s of [-1, 1]) { for (const i of [0, 3, 6]) { const [x, y] = at(i); near.box(x + 0.2, y - 0.1, Z0 + s * 0.79 - 0.05, 0.1, 1.05, 0.1, "#8a6a4a"); } cord(L, [at(0)[0] + 0.25, at(0)[1] + 0.95, Z0 + s * 0.79], [at(6)[0] + 0.25, at(6)[1] + 0.95, Z0 + s * 0.79], { w: 0.1, col: "#a8875a" }); } v.auto = true;
  // the cargo: crates of pale pine, one open on its straw; barrels hooped with iron; sacks; a chest that still shines
  const crate = (u, w, s, y = HOLD, open = false) => { const x = px(u), z = Z0 + w, c = tone("#b8925e", u, w, 0.07); v.box(x, y, z, s, s, s, c); for (const t of [0, s - 0.1]) near.box(x - 0.03, y + t, z - 0.03, s + 0.06, 0.1, s + 0.06, "#8a683e"); for (const [a, b] of [[0, 0], [s - 0.1, 0], [0, s - 0.1], [s - 0.1, s - 0.1]]) near.box(x + a - 0.03 + (a ? 0.06 : 0), y, z + b - 0.03 + (b ? 0.06 : 0), 0.1, s, 0.1, "#8a683e"); if (open) { near.box(x + 0.1, y + s, z + 0.1, s - 0.2, 0.07, s - 0.2, "#e0c36a"); for (let i = 0; i < 4; i++) near.box(x + 0.18 + (i % 2) * 0.36, y + s + 0.05, z + 0.18 + (i >> 1) * 0.36, 0.24, 0.2, 0.24, ["#d9772b", "#c8622a", "#e0913a", "#b3402a"][i]); } };
  crate(17.6, 1.5, 1.1); crate(18.8, 1.75, 0.95); crate(18.75, 0.35, 1, HOLD, true); crate(17.75, 1.65, 0.8, HOLD + 1.1); crate(6.5, 1.6, 1.1);
  const barrel = (u, w, c = "#8a5a36", y = HOLD) => { const x = px(u), z = Z0 + w; v.box(x - 0.36, y, z - 0.44, 0.72, 1.12, 0.88, c).box(x - 0.44, y, z - 0.36, 0.88, 1.12, 0.72, c); near.box(x - 0.47, y + 0.3, z - 0.47, 0.94, 0.5, 0.94, tone(c, u, w, 0.1)); for (const t of [0.14, 0.86]) near.box(x - 0.48, y + t, z - 0.48, 0.96, 0.1, 0.96, "#4a4a55"); near.box(x - 0.34, y + 1.12, z - 0.34, 0.68, 0.03, 0.68, "#c09a6a"); };
  barrel(19.3, -2.3); barrel(18.3, -2.35, "#7a4a2e"); barrel(19.3, -1.3, "#94643c"); barrel(7.2, -1.9, "#7a4a2e"); barrel(18.8, -2, "#8a5a36", HOLD + 1.15);
  natOn("straw"); for (const [u, w, y, s] of [[16.7, -2.45, 0, 0.9], [15.8, -2.5, 0, 0.85], [16.3, -2.5, 0.5, 0.8], [14.9, -2.5, 0, 0.8]]) v.box(px(u) - s / 2, HOLD + y, Z0 + w - 0.35, s, 0.52, 0.7, tone("#cdb88c", u, w)).box(px(u) - 0.12, HOLD + y + 0.5, Z0 + w - 0.12, 0.24, 0.16, 0.24, "#b39a68"); natOff();
  { const x = px(7.4), z = Z0 + 1.7; v.box(x, HOLD, z, 1.3, 0.55, 0.85, "#6b3a26"); near.box(x - 0.03, HOLD + 0.55, z + 0.72, 1.36, 0.62, 0.14, "#7a4630").box(x + 0.08, HOLD + 0.5, z + 0.08, 1.14, 0.12, 0.62, "#e8c34e", true); for (const a of [0.08, 1.1]) near.box(x + a, HOLD, z - 0.03, 0.12, 0.57, 0.91, "#d9b84a"); near.box(x + 0.56, HOLD + 0.3, z - 0.05, 0.18, 0.2, 0.06, "#d9b84a"); light(L, x + 0.6, HOLD + 1, z + 0.2, 6, 3.5, "#ffd76e", "always"); }
  // two hammocks, a net full of floats, a coil of rope, bottles on a shelf
  surfAs(near, "cloth", () => { for (const [u, c] of [[11.7, "#4a6a8a"], [14.1, "#a84a3a"]]) for (let i = 0; i < 9; i++) near.box(px(u) + i * 0.22, 2.05 - Math.sin(((i + 0.5) / 9) * Math.PI) * 0.4, Z0 + 1.95, 0.23, 0.14, 0.8, i % 2 ? c : "#e2d8c0"); });
  for (const u of [11.7, 14.1]) for (const w of [2, 2.7]) { cord(L, [px(u - 0.55), 2.75, Z0 + 2.6], [px(u) + 0.03, 2.1, Z0 + w]); cord(L, [px(u + 1.96), 2.1, Z0 + w], [px(u + 2.55), 2.75, Z0 + 2.6]); }
  for (let i = 0; i < 6; i++) { cord(L, [px(11 + i * 0.5), 3, Z0 - 2.72], [px(11.3 + i * 0.44), 1.5, Z0 - 2.72], { w: 0.035, col: "#8f9a78" }); cord(L, [px(11.3 + i * 0.44), 3, Z0 - 2.71], [px(11 + i * 0.5), 1.5, Z0 - 2.71], { w: 0.035, col: "#8f9a78" }); } for (let i = 0; i < 5; i++) near.box(px(11.15 + i * 0.52), 1.42 + h2(i, 4) * 0.9, Z0 - 2.84, 0.22, 0.22, 0.2, i % 2 ? "#d9772b" : "#e9e4d6"); near.box(px(10.9), 2.96, Z0 - IN, 2.8, 0.09, 0.32, OLD);
  for (let k = 0; k < 3; k++) for (const [a, b, w, d] of [[0, 0, 0.9, 0.16], [0, 0.74, 0.9, 0.16], [0, 0.16, 0.16, 0.58], [0.74, 0.16, 0.16, 0.58]]) near.box(px(13.5) + a + k * 0.03, HOLD + k * 0.13, Z0 - 2.7 + b, w, 0.13, d, k % 2 ? "#c9b083" : "#b59a68");
  near.box(px(20) - 0.34, 2.15, Z0 - 0.6, 0.34, 0.08, 2, "#8a6a4a"); for (let i = 0; i < 6; i++) { const c = ["#5fae7a", "#d99a3a", "#6fb0d0", "#5fae7a", "#b05a6a", "#d99a3a"][i], z = Z0 - 0.45 + i * 0.3; near.box(px(20) - 0.27, 2.23, z, 0.18, 0.3, 0.18, c, i % 3 === 0).box(px(20) - 0.21, 2.53, z + 0.06, 0.06, 0.13, 0.06, c); }
  // the lake in the low corner: shallow, lit from inside by what grows in it
  soft(() => { for (const [u, w, a, d] of [[12.6, 1.1, 4.4, 1.6], [13.2, 0.9, 2.6, 0.3], [12.2, 1.6, 0.5, 0.9]]) far.box(px(u), HOLD + 0.005, Z0 + w, a, 0.03, d, "#1f6f86", true); for (let i = 0; i < 18; i++) near.box(px(12.6) + h2(i, 61) * 4.2, HOLD + 0.03, Z0 + 1.15 + h2(i, 62) * 1.4, 0.12 + h2(i, 63) * 0.16, 0.02, 0.12, i % 3 ? "#5fe0e8" : "#a8fff0", true); });
  for (let i = 0; i < 14; i++) { const x = px(12.5) + h2(i, 64) * 4.6, hh = 0.14 + h2(i, 65) * 0.3, z = Z0 + 2.55 + h2(i, 66) * 0.15; near.box(x, HOLD, z, 0.07, hh, 0.07, "#d8efe6").box(x - 0.09, HOLD + hh, z - 0.09, 0.25, 0.09, 0.25, i % 2 ? "#48d8d0" : "#7ff0c8", true); }
  light(L, px(14.6), 1.1, Z0 + 1.9, 22, 7.5, "#49d3e6", "always");
  // sand the lake pushed through the breach, ferns where the day falls
  for (let i = 0; i < 34; i++) { const d = h2(i, 41), x = px(8 + h2(i, 42) * 2.5), z = Z0 - IN - 0.8 + d * 2.3, s = 0.5 + h2(i, 43) * 0.5; near.box(x - s / 2, HOLD, z - s / 2, s, 0.05 + (1 - d) * 0.12, s, mix(["#cbb98f", "#c2ae82", "#d6c59c"], i)); } natOn("bush"); for (const [u, w] of [[8.3, -2.6], [10.2, -2.5], [10.3, -1.9]]) for (let i = 0; i < 9; i++) { const a = i * 0.7; for (let k = 0; k < 4; k++) near.box(px(u) + Math.cos(a) * k * 0.13 - 0.05, HOLD - 0.02 + Math.sin(Math.max(0, k - 1) * 0.62) * 0.42, Z0 + w + Math.sin(a) * k * 0.13 - 0.05, 0.16, 0.05 + (Math.sin(k * 0.62) - Math.sin(Math.max(0, k - 1) * 0.62)) * 0.42, 0.16, mix(["#4f8a42", "#5f9a4c", "#437a3a"], i, k)); } natOff();
  // the day, through the two openings: it goes when the lamps light up
  const day = () => 1 - 0.75 * L_.lamp; light(L, px(9.3), 1.7, Z0 - 2.4, 26, 9, "#dcecff", day); light(L, px(14.6), 3.3, Z0, 20, 8, "#fff0d0", day);
  for (const [u, w, i] of [[7.3, 0.6, 26], [17.2, -0.9, 30], [10.9, 2, 20]]) lantern(L, far, near, px(u), 2.35, Z0 + w, { top: under(u, w) + 0.05, i, d: 10, s: 1.15 });
}
/* --- the cabin under the poop: painted panels, the captain's box bed, his desk, his charts, the stern windows over a bench --- */
function cabin(v, far, near) {
  const y = deckY(3, 0), TEAL = ["#3d6a68", "#35605f", "#457472"], CREAM = ["#d9c9a0", "#cfbe94", "#e2d3ac"], GOLD = "#d9b84a", W = "#7d5e44"; v.auto = false;
  for (const s of [-1, 1]) for (let u = 0; u < 6; u++) { const w = half(u + 0.5) - 0.3, yy = deckY(u, s * w), z = s > 0 ? Z0 + w - 0.2 : Z0 - w; surfAs(v, "wood", () => v.box(px(u), yy - 0.5, z, 1, UPPER + 0.5, 0.22, tone(W, u, s))); if (u % 2) far.box(px(u) + 0.15, yy + 1, s > 0 ? Z0 + w : Z0 - w - 0.05, 0.7, 0.8, 0.08, "#ffcf7a", "lit"); }
  // inside: the panels stand a foot in from the hull, a gilt moulding between teal and cream; one porthole window a side
  for (const s of [-1, 1]) { const z = s > 0 ? Z0 + 2.86 : Z0 - 3.02, f = deckY(3, s * 2.9), face = s > 0 ? z - 0.05 : z + 0.16; boards(v, [px(0), f - 0.2, z, 5.8, 1.25, 0.16], 0, 0.58, TEAL, s); for (const [a, b, l] of [[0, 2.5, 1.1], [3.7, 5.8, 1.4]]) boards(v, [px(a), f + 1.05, z, b - a, UPPER - l, 0.16], 0, 0.58, CREAM, s + a); boards(v, [px(2.5), f + 2.15, z, 1.2, UPPER - 2.4, 0.16], 0, 0.6, CREAM, 3); near.box(px(0), f + 1.01, face, 5.8, 0.09, 0.05, GOLD); far.box(px(2.5), f + 1.05, z + 0.05, 1.2, 1.1, 0.06, s < 0 ? "#bfe0ff" : "#ffcf7a", "lit"); near.box(px(3.07), f + 1.05, z + 0.01, 0.07, 1.1, 0.12, W).box(px(2.5), f + 1.57, z + 0.01, 1.2, 0.07, 0.12, W); }
  surfAs(v, "wood", () => { for (const a of [-3.4, -2.56, -1.73, 0.9, 1.73, 2.56]) v.box(px(5.8), deckY(6, a + 0.84) - 0.1, Z0 + a, 0.22, UPPER - 0.1, 0.84, W); /* (in three, each stopping under the poop's planks: they lean) */ v.box(px(5.8), y + 2.3, Z0 - 0.9, 0.22, UPPER - 1.9, 1.8, W); for (let w = -3.3; w < 3.2; w += 1.32) v.box(px(-0.35), deckY(0, w + 0.6) - 0.1, Z0 + w, 0.3, UPPER + 0.1, 1.3, tone(W, w, 1)); });
  for (const s of [-1, 1]) v.box(px(5.74), y - 0.2, s > 0 ? Z0 + 0.9 : Z0 - 1.02, 0.34, 2.55, 0.12, "#5a3d28"); v.box(px(5.74), y + 2.26, Z0 - 1.02, 0.34, 0.14, 2.04, "#5a3d28"); near.box(px(6.03), y + 2.5, Z0 - 0.5, 0.03, 0.34, 1, "#3a2a18").box(px(6.05), y + 2.6, Z0 - 0.36, 0.02, 0.12, 0.72, GOLD);
  for (const w of [-2.4, -0.55, 1.3]) { far.box(px(-0.46), deckY(0, w) + 1, Z0 + w, 0.1, 1.1, 1.1, "#ffcf7a", "lit"); v.box(px(-0.5), deckY(0, w) + 0.86, Z0 + w - 0.12, 0.2, 0.14, 1.34, GOLD).box(px(-0.5), deckY(0, w) + 2.1, Z0 + w - 0.12, 0.2, 0.14, 1.34, GOLD); }
  v.auto = true; for (const s of [-1, 1]) solid(px(0), y - 0.6, s > 0 ? Z0 + 2.9 : Z0 - 3.4, 6, UPPER - 0.2, 0.5); solid(px(5.8), y - 0.6, Z0 - 3.4, 0.25, UPPER - 0.2, 2.5); solid(px(5.8), y - 0.6, Z0 + 0.9, 0.25, UPPER - 0.2, 2.5);
  // the desk: a chart under a candle, a compass, an open logbook, his stool
  const t = deckY(2, -1.6); v.auto = false; v.box(px(1.1), t + 0.68, Z0 - 2.5, 1.5, 0.12, 1.5, "#8a5a36"); v.auto = true; for (const a of [0, 1.02]) v.box(px(1.16) + a, t - 0.2, Z0 - 2.42, 0.36, 0.9, 1.34, "#6b4230"); for (const a of [0.15, 0.42]) near.box(px(2.55), t + a, Z0 - 2.3, 0.03, 0.2, 1.1, "#8a5a36").box(px(2.57), t + a + 0.07, Z0 - 1.85, 0.04, 0.06, 0.2, GOLD);
  near.box(px(1.25), t + 0.8, Z0 - 2.35, 1.15, 0.02, 0.85, "#e9dcb4").box(px(1.5), t + 0.82, Z0 - 2.1, 0.5, 0.01, 0.3, "#8fb8c0").box(px(1.9), t + 0.83, Z0 - 1.95, 0.05, 0.01, 0.05, "#b3202f").box(px(1.4), t + 0.8, Z0 - 1.42, 0.3, 0.06, 0.34, "#f3f0e7").box(px(1.71), t + 0.8, Z0 - 1.42, 0.3, 0.06, 0.34, "#e9e4d6").box(px(2.15), t + 0.8, Z0 - 1.4, 0.22, 0.08, 0.22, GOLD); far.box(px(1.2), t + 0.8, Z0 - 1.25, 0.1, 0.26, 0.1, "#f3f0e7").box(px(1.22), t + 1.06, Z0 - 1.23, 0.06, 0.13, 0.06, "#ffcf7a", true); light(L, px(1.3), t + 1.6, Z0 - 1.3, 12, 5, "#ffc873", "always");
  v.box(px(1.6), deckY(2, -0.5) - 0.1, Z0 - 0.75, 0.55, 0.58, 0.55, "#7a4a2e"); near.box(px(1.55), deckY(2, -0.5) + 0.48, Z0 - 0.8, 0.65, 0.1, 0.65, "#a83a3a");
  // the box bed, its curtain drawn back; a sea chest at its foot
  const b = deckY(2, 2); v.box(px(0.05), b - 0.25, Z0 + 1.5, 2.9, 0.7, 1.36, "#6b4230"); surfAs(near, "cloth", () => near.box(px(0.1), b + 0.45, Z0 + 1.55, 2.8, 0.14, 1.28, "#e9e4d6").box(px(0.1), b + 0.56, Z0 + 1.52, 1.95, 0.1, 1.32, "#1d4f7a").box(px(0.1), b + 0.6, Z0 + 1.5, 0.3, 0.08, 1.35, GOLD).box(px(2.3), b + 0.58, Z0 + 1.7, 0.5, 0.16, 1, "#f6f2e6")); for (const a of [0.02, 2.82]) v.box(px(a), b + 0.4, Z0 + 1.48, 0.14, UPPER - 0.75, 0.14, "#5a3d28"); near.box(px(0.02), b + 2.5, Z0 + 1.46, 2.94, 0.14, 0.18, GOLD); surfAs(near, "cloth", () => { for (let i = 0; i < 4; i++) near.box(px(2.2) + i * 0.16, b + 0.6, Z0 + 1.46 + (i % 2) * 0.05, 0.16, 1.95, 0.1, i % 2 ? "#8a2f3a" : "#a03a44"); });
  const c = deckY(4.6, 2.2); v.box(px(4.3), c - 0.2, Z0 + 1.9, 1.2, 0.75, 0.9, "#8a5a2a"); for (const a of [0.1, 0.95]) near.box(px(4.3) + a, c - 0.1, Z0 + 1.86, 0.14, 0.68, 0.98, "#3a3a44"); near.box(px(4.78), c + 0.2, Z0 + 1.84, 0.22, 0.2, 0.06, GOLD);
  // shelves of books and a model of the boat as it was, a rug, charts on the cream
  const q = deckY(4.7, -2.6); for (const h of [0.95, 1.75]) near.box(px(4), q + h, Z0 - 2.9, 1.7, 0.08, 0.42, "#6b4230"); for (let i = 0; i < 9; i++) near.box(px(4.08) + i * 0.17, q + 1.03, Z0 - 2.84, 0.14, 0.38 + h2(i, 5) * 0.2, 0.3, mix(["#8a2f2a", "#2b4a7a", "#4a6a3a", "#b8903a", "#5a3a6a"], i, 2));
  near.box(px(4.3), q + 1.87, Z0 - 2.78, 1.05, 0.14, 0.2, "#7a4a2e").box(px(4.2), q + 1.95, Z0 - 2.76, 0.2, 0.16, 0.16, "#7a4a2e").box(px(4.8), q + 1.99, Z0 - 2.7, 0.05, 0.6, 0.05, "#5a3d28").box(px(4.62), q + 2.16, Z0 - 2.69, 0.4, 0.34, 0.03, "#f3f0e7").box(px(4.3), q + 1.83, Z0 - 2.78, 1, 0.05, 0.2, GOLD);
  for (let w = -1; w < 1.2; w += 1) surfAs(near, "cloth", () => near.box(px(2.9), deckY(3.5, w + 0.5) + 0.035, Z0 + w, 2.3, 0.05, 1, "#8a2f3a").box(px(3.05), deckY(3.5, w + 0.5) + 0.086, Z0 + w, 2, 0.01, 1, w ? "#b8503f" : "#d9b070"));
  const m = deckY(4.7, 2.9); near.box(px(4.1), m + 1.25, Z0 + 2.8, 1.3, 0.95, 0.05, "#e9dcb4").box(px(4.35), m + 1.45, Z0 + 2.79, 0.5, 0.4, 0.02, "#8fb8c0").box(px(4.95), m + 1.75, Z0 + 2.79, 0.25, 0.25, 0.02, "#a5b87a").box(px(4.05), m + 2.18, Z0 + 2.78, 1.4, 0.07, 0.09, "#6b4230").box(px(4.05), m + 1.2, Z0 + 2.78, 1.4, 0.07, 0.09, "#6b4230");
  lantern(L, far, near, px(3.6), y + 2.25, Z0 + 0.1, { top: y + UPPER - 0.15, i: 24, d: 8 });
  // the great lantern astern
  far.box(px(-0.9), y + UPPER + 1.2, Z0 - 0.35, 0.7, 0.9, 0.7, "#ffc46b", "lamp"); near.box(px(-1), y + UPPER + 2.1, Z0 - 0.45, 0.9, 0.12, 0.9, GOLD).box(px(-0.85), y + UPPER + 2.22, Z0 - 0.3, 0.6, 0.14, 0.6, GOLD).box(px(-0.62), y + UPPER + 2.36, Z0 - 0.07, 0.14, 0.26, 0.14, GOLD).box(px(-1), y + UPPER + 1.05, Z0 - 0.45, 0.9, 0.16, 0.9, GOLD); for (const [a, d] of [[-0.98, -0.43], [-0.2, -0.43], [-0.98, 0.35], [-0.2, 0.35]]) near.box(px(a), y + UPPER + 1.2, Z0 + d, 0.08, 0.9, 0.08, GOLD); near.box(px(-0.65), y + UPPER - 0.9, Z0 - 0.1, 0.2, 2, 0.2, "#2b2b35").box(px(-0.65), y + UPPER - 0.9, Z0 - 0.1, 0.5, 0.2, 0.2, "#2b2b35"); light(L, px(-0.6), y + UPPER + 1.6, Z0, 34, 20);
}
/* --- the masts, the torn sail, the crow's nest, the spar that carries the rope --- */
const PIVOT = [px(25.4), 12.2, Z0 + 0.4], ROPE = 6.7, TURN = 0.2;
function rigging(v, far, near) {
  const mx = px(MAST), my = deckY(MAST, 0), fx = px(FORE), wood = "#6b4d34"; const pole = (x, y0, y1, w) => { v.auto = false; for (let y = y0, k = 0; y < y1; y += 2, k++) v.box(x - w / 2, y, Z0 - w / 2 - 0, w - k * 0.02, Math.min(2, y1 - y), w - k * 0.02, tone(wood, k, x, 0.06)); v.auto = true; solid(x - w / 2, y0, Z0 - w / 2, w, y1 - y0, w); };
  pole(mx, my - 0.3, 21, 0.75); pole(fx, deckY(FORE, 0) - 0.3, 13.4, 0.6);
  // a ladder up the main mast, held to it every two metres; the nest round its top, with the hole one comes up by
  for (const s of [-1, 1]) near.box(mx + 0.5, my - 0.1, Z0 + s * 0.36 - 0.05, 0.1, NEST + 1.05 - my, 0.1, "#8a6a4a"); for (let y = my + RUNG; y < NEST + 0.95; y += RUNG) near.box(mx + 0.51, y - 0.04, Z0 - 0.36, 0.08, 0.08, 0.72, "#c09a6a"); for (let y = my + 1; y < NEST; y += 2) near.box(mx + 0.3, y, Z0 - 0.42, 0.24, 0.1, 0.84, "#3a3a44");
  const N = 2, [h0, h1, hz] = LID; v.auto = false; surfAs(v, "wood", () => { for (let i = 0; i < 8; i++) { const x = mx - N + i * 0.5, cut = x + 0.5 > mx + h0 && x < mx + h1; for (const [a, b] of cut ? [[-N, -hz], [hz, N]] : [[-N, N]]) v.box(x, NEST - 0.2, Z0 + a, 0.485, 0.2, b - a, tone("#a5835a", i, 9)); } });
  for (const s of [-1, 1]) v.box(mx - N, NEST - 0.42, Z0 + s * 1.1 - 0.12, 2 * N, 0.24, 0.24, OLD).box(mx + s * 1.5 - 0.12, NEST - 0.4, Z0 - N, 0.24, 0.2, 2 * N, OLD).box(mx - 0.3, NEST - 1.5, Z0 + s * 0.42 - 0.1, 0.24, 1.2, 0.2, OLD).box(mx - 0.3, NEST - 0.9, Z0 + s * 0.75 - 0.25, 0.24, 0.6, 0.5, OLD);
  for (const [a, b, w, d] of [[-N, -N, 2 * N, 0.14], [-N, N - 0.14, 2 * N, 0.14], [-N, -N, 0.14, 2 * N], [N - 0.14, -N, 0.14, 2 * N]]) { v.box(mx + a, NEST + 0.9, Z0 + b, w, 0.16, d, "#8a2f2a").box(mx + a, NEST + 0.45, Z0 + b, w, 0.12, d, "#8a6a4a"); solid(mx + a, NEST, Z0 + b, w, 1.1, d); } v.auto = true;
  for (const a of [-N, -0.09, N - 0.18]) for (const b of [-N, -0.09, N - 0.18]) if (a !== -0.09 || b !== -0.09) near.box(mx + a, NEST - 0.1, Z0 + b, 0.18, 1.02, 0.18, OLD);
  near.box(mx - 1.7, NEST, Z0 + 1.1, 0.7, 0.42, 0.5, "#7a4a2e").box(mx - 1.72, NEST + 0.42, Z0 + 1.08, 0.74, 0.07, 0.54, "#a5835a"); lantern(L, far, near, mx - 1.35, NEST + 0.49, Z0 + 1.35, { on: "lamp", i: 18, d: 9 });
  // the yards: the great one hangs crooked, its sail in rags; a flag at the top
  v.auto = false; for (let i = 0; i < 13; i++) v.box(mx - 0.72, 12.4 - i * 0.09, Z0 - 6.5 + i, 0.36, 0.36, 1.02, wood); near.box(mx - 0.78, 11.7, Z0 - 0.45, 0.48, 0.24, 0.9, "#c9b083"); surfAs(far, "cloth", () => { for (let z = -5.5; z < 5.5; z += 0.5) for (let y = 0; y < 13; y++) { const t = y / 13, rag = 0.52 + 0.4 * h2(Math.floor(z * 1.4), 3); if (t > rag || (z > 1.4 && y > 5)) continue; /* (torn short over the steps to the helm: 2.4 m of air there) */ const belly = Math.sin(t * Math.PI) * 0.7, deep = 0.1 + Math.abs(Math.cos(t * Math.PI)) * 0.19; far.box(mx - 0.74 - belly, 12 - y * 0.5 - (z + 6) * 0.09, Z0 + z, deep, 0.56, 0.51, (Math.floor(z + 6) % 4 < 1 ? "#c25a4a" : mix(["#e9e0c8", "#ded3b6", "#f0e8d2"], y, z))); } });
  surfAs(far, "cloth", () => { for (let i = 0; i < 6; i++) far.box(mx + 0.2 + i * 0.5, 19.4 - i * 0.12, Z0 - 0.04, 0.52, 1.3 - i * 0.12, 0.08, i % 2 ? "#8a2f2a" : "#a83a32"); }); v.box(mx - 0.22, 21, Z0 - 0.22, 0.44, 0.3, 0.44, "#d9b84a");
  // the spar forward, held by the fore mast, and the stays
  for (let i = 0; i < 9; i++) v.box(fx - 0.6 + i * 0.75, 11.9 + i * 0.045, Z0 - 0.16 + i * 0.05, 0.78, 0.34, 0.34, wood); v.auto = true;
  tipBox(mx - 0.42, my, Z0 - 0.42, 0.84, 9, 0.84, () => fiche("Le grand mât", "Il tient encore. De là-haut on voit les deux rives."));
}
/* --- the ropes: two stays along the boat, and on each side three shrouds with their rungs, from under the nest to the rail --- */
function shrouds() {
  const mx = px(MAST), fx = px(FORE), T1 = { w: 0.08, col: "#8a7a5a" }, T2 = { w: 0.05, col: "#a89468" }; cord(L, [mx, 19, Z0], [fx, 13, Z0], T1); cord(L, [fx, 13.2, Z0], [px(LEN + 0.6), 3.7, Z0], T1); cord(L, [mx, 19.5, Z0], [px(0.1), 9.2, Z0], T1);
  for (const s of [-1, 1]) { const foot = (k) => [mx + k * 1.3 - 0.4, deckY(MAST + k * 1.3 - 0.4, s * 4.3) + 0.75, Z0 + s * 4.3], top = (k) => [mx + k * 0.25, NEST - 1.1, Z0 + s * 0.36], at = (k, t) => [0, 1, 2].map((i) => foot(k)[i] + (top(k)[i] - foot(k)[i]) * t); for (const k of [-1, 0, 1]) { cord(L, foot(k), top(k), T1); for (let t = 0.06; t < 0.9 && k < 1; t += 0.085) cord(L, at(k, t), at(k + 1, t), T2); } }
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
  if (by(px(HELM[0]) - 0.6, Z0 + HELM[1], 1.5) && p.y > 7 && p.y < 9.5) return { text: "tourner la barre", run: steer };
  if (by(mx + 0.3, Z0, 2.1) && p.y > NEST - 0.4) return { text: "redescendre du mât", run: () => up(false) }; if (by(mx, Z0, 1.5) && p.y > 3.5 && p.y < 6) return { text: "grimper au mât", run: () => up(true) };
  if (by(PIVOT[0], PIVOT[2], 1.9) && p.y > 2.4 && p.y < 5) return { text: "se balancer à la corde", run: grab }; if (!kept("wreck").log && p.y > 4 && p.y < 6.4 && by(LOGBOOK.at.x, LOGBOOK.at.z, LOGBOOK.r)) return { text: "lire la dernière page", run: read, secret: true }; return null;
}
// Up the mast rung by rung, a hand and the other foot at a time; at the top one climbs out through the hole, and its lid falls shut. Down: hands and
// feet outside the ladder, one slides
const RUNG = 0.5, LID = [0.42, 1.5, 0.62], REACH = 0.95, OUT = [REACH, 1.2]; let lid = null, hatch = null; const open = { a: 0, to: 0 };
function lidUp() {
  const v = new Vox(), [a, b, z] = LID; surfAs(v, "wood", () => { for (let i = 0; i < 4; i++) v.box(0.01, -0.1, -z + 0.02 + (i * (2 * z)) / 4, b - a - 0.03, 0.1, (2 * z) / 4 - 0.02, tone("#b8925e", i, 12)); }); for (const x of [0.15, 0.75]) v.box(x, 0, -z + 0.05, 0.1, 0.04, 2 * z - 0.1, "#3a3a44");
  lid = new T.Group(); lid.add(v.build()); lid.scale.x = -1; lid.position.set(px(MAST) + b, NEST, Z0); L.root.add(lid); hatch = solid(px(MAST) + a, NEST - 0.15, Z0 - z, b - a, 0.15, 2 * z); hatch.top = [hatch[1], hatch[4]];
}
function up(way) { const p = player.position; climb = { way, y: p.y, from: [p.x, p.z], t: 0, step: "in", v: 0, rung: 0 }; player.rotation.y = -Math.PI / 2; open.to = way ? 0 : 1; play("rung", null, 0.3); }
function climbing(dt) {
  const p = player.position, x = px(MAST) + REACH, l = player.userData.limbs, c = climb, foot = deckY(MAST, 0) + 0.05, ease = (t) => t * t * (3 - 2 * t); PH.vy = 0; PH.ground = false; c.t += dt; player.rotation.y = -Math.PI / 2;
  const pose = (a, b, d, e) => { if (l) [a, b, d, e].forEach((r, i) => (l[i].rotation.x = r)); };
  if (c.step === "in") { const k = ease(Math.min(1, c.t / 0.3)); p.x = c.from[0] + (x - c.from[0]) * k; p.z = c.from[1] + (Z0 - c.from[1]) * k; p.y = c.y + (c.way ? 0 : Math.sin(k * Math.PI) * 0.25); pose(-0.3 * k, 0.2 * k, -2.4 * k, -2 * k); if (k >= 1) { c.step = "on"; c.y = p.y; } return; }
  if (c.step === "on") {
    p.x = x; if (c.way) { // each rung: a pull, then a rest; 2.2 m a second in all
      const ph = ((p.y - foot) / RUNG) * Math.PI, s = Math.sin(ph); p.y = Math.min(NEST, p.y + 2.2 * (1 + 0.55 * Math.cos(ph * 2)) * dt); p.z = Z0 + s * 0.06; player.rotation.z = s * 0.05;
      pose(-0.75 + 0.6 * s, -0.75 - 0.6 * s, -2.35 - 0.55 * s, -2.35 + 0.55 * s); const r = Math.floor((p.y - foot) / RUNG); if (r !== c.rung) { c.rung = r; play("rung", null, 0.22, r % 2 ? 1 : 0.92); } if (p.y > NEST - 2.6) open.to = 1;
      if (p.y >= NEST) { c.step = "out"; c.t = 0; }
    } else { c.v = Math.min(6.5, c.v + 14 * dt); if (p.y < foot + 1.6) c.v = Math.max(2, c.v - 30 * dt); p.y = Math.max(foot, p.y - c.v * dt); p.z = Z0; if (p.y < NEST - 2.6) open.to = 0; pose(-0.5, -0.35, -2.5, -2.3); if (p.y <= foot) { climb = null; PH.ground = true; play("landing", null, 0.35); } }
    return;
  }
  const k = ease(Math.min(1, c.t / 0.55)); p.y = NEST + Math.sin(k * Math.PI) * 0.35; p.z = Z0 + OUT[1] * k; p.x = x + (px(MAST) + OUT[0] - x) * k; player.rotation.z = 0; pose(-1.3 * (1 - k), 0.3 * (1 - k), -1.6 * (1 - k), -1.2 * (1 - k));
  if (k >= 1) { climb = null; open.to = 0; p.y = NEST; PH.ground = true; play("landing", null, 0.25); }
}
function steer() { turn.v += (player.position.z > Z0 + HELM[1] ? 1 : -1) * 5; play("helm", null, 0.5); }
function read() { kept("wreck").log = true; keep(); said = 8; snd("bookFlip2", null, 0.6); burst(V(px(1.8), deckY(2, 0) + 1.2, Z0 - 1.4), "#f5d76e", 16, 2.4); }
function grab() { swing = { t: 0 }; W.a = -0.12; W.w = -1.1; play("rung", null, 0.35); }
function letGo() { const v = ROPE * W.w; fly = { x: v * Math.cos(W.a) * Math.cos(TURN), z: v * Math.cos(W.a) * Math.sin(TURN), t: 0 }; PH.vy = v * Math.sin(W.a) + 3; PH.ground = false; swing = null; play("leaves", null, 0.25); }
function ropeUp() {
  const g = new T.Group(), r = new T.Mesh(new T.BoxGeometry(0.11, ROPE + 0.4, 0.11), new T.MeshLambertMaterial({ color: "#c9b083" })), k = new T.Mesh(new T.BoxGeometry(0.3, 0.34, 0.3), new T.MeshLambertMaterial({ color: "#a8875a" })); r.position.y = -(ROPE + 0.4) / 2; k.position.y = -ROPE - 0.3; r.castShadow = true; g.add(r, k); const o = new T.Group(); o.add(g); o.position.set(...PIVOT); o.rotation.y = -TURN; L.root.add(o); rope = g;
}
function step(dt, close) {
  const p = player.position; if (said > 0) said -= dt; den.closed = p.y < 3.4 || p.y > 6.9; low.closed = p.y > 0.95; low.cam.pitch = p.y > 0.5 ? [0.03, 0.08] : [0.05, 0.22]; den.cam.pitch = [0.05, 0.2]; if (S.tp || S.intro) { climb = swing = fly = null; player.rotation.z = 0; } if (!close) return;
  const limbs = player.userData.limbs, arms = (a) => { if (limbs) limbs[2].rotation.x = limbs[3].rotation.x = a; };
  if (climb) climbing(dt); else if (player.rotation.z) player.rotation.z = 0;
  if (open.to !== open.was) { if (open.was !== undefined) play("hatch", V(px(MAST), NEST, Z0), open.to ? 0.5 : 0.35, open.to ? 1 : 0.88); open.was = open.to; }
  open.a += (open.to - open.a) * (1 - Math.exp(-dt * 9)); lid.rotation.z = open.a * -1.9; const shut = open.a < 0.3 && !open.to; hatch[1] = shut ? hatch.top[0] : -60; hatch[4] = shut ? hatch.top[1] : -60; // (open, it is nowhere)
  if (Math.abs(turn.v) > 0.01) { turn.v *= Math.exp(-dt * 1.3); turn.a += turn.v * dt; } wheel.rotation.x = turn.a + (REDUCED ? 0 : Math.sin(simT * 0.5) * 0.05);
  if (swing) { // a pendulum that gains a little by itself, more with your keys; it never goes over 55 degrees
    swing.t += dt; const push = S.keys.has("z") || S.keys.has("w") || S.keys.has("arrowup") ? 1 : S.keys.has("s") || S.keys.has("arrowdown") ? -1 : 0, n = Math.ceil(dt / 0.02); for (let i = 0; i < n; i++) { const h = dt / n, far = Math.abs(W.a) > 0.95; W.w += (-(14 / ROPE) * Math.sin(W.a) + (far ? 0 : Math.sign(W.w) * 0.32 + (push && Math.sign(W.w) === push ? 0.6 : 0))) * h; W.a += W.w * h; if (Math.abs(W.a) > 1) { W.a = Math.sign(W.a); W.w = 0; } }
    const s = ROPE * Math.sin(W.a); J.set(PIVOT[0] + s * Math.cos(TURN), PIVOT[1] - ROPE * Math.cos(W.a) - 1.85, PIVOT[2] + s * Math.sin(TURN)); p.copy(J); player.rotation.y = Math.PI / 2 - TURN; PH.vy = 0; PH.ground = false; arms(-3); if (swing.t > 0.4 && S.keys.has(" ")) letGo();
  } else if (Math.abs(W.a) > 0.01 || Math.abs(W.w) > 0.01) { W.w += (-(14 / ROPE) * Math.sin(W.a) - W.w * 0.5) * dt; W.a += W.w * dt; } else if (!REDUCED) W.a = Math.sin(simT * 0.9) * 0.009;
  rope.rotation.z = W.a;
  if (fly) { fly.t += dt; moveP(fly.x * dt, fly.z * dt); if (PH.ground || fly.t > 3) fly = null; }
}
