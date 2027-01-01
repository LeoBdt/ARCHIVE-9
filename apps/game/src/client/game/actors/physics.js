import { SEW } from "../world/sewers-hook.js";
import { NONE, dyn, nearSolids } from "../engine/three-setup.js";
import { roomAt, snd } from "../sound/sound.js";
import { onStreet } from "../world/town.js";
import { RL_CLIMB } from "../world/relief-slopes.js";
import { CAVE, CZ, MZ, groundAt, inCastle, mIdx, mountAt, paved, underCrypt } from "../world/land.js";
import { underCellar } from "../world/archive-plan.js";
import { onLawn } from "../world/court.js";
import { PAVED } from "../world/square-paving.js";
import { rugs } from "../world/buildings.js";
import { wellUnder } from "../world/well-room.js";
import { landUnder } from "../world/more-hook.js";
import { player } from "./people.js";

/* ---------- player physics ---------- */
export const PH = { vy: 0, ground: true, step: 0 }, PR = 0.35;
export const over = (q, x, z) => x + PR > q[0] && x - PR < q[3] && z + PR > q[2] && z - PR < q[5];
// a step of 0.36 or less is climbed without jumping; the moat bank needs a jump
export const hitsBody = (q, x, z, y) => over(q, x, z) && y + 0.36 < q[4] && y + 1.9 > q[1];
// what you already stand in (a door leaf that swung onto you, someone who walked into you) never holds you: you can always walk out
export let inNow;
export let inRock = false;
// (out of the sewers' water one climbs on any bank without a jump)
const climb = (y) => (SEW.live && y < -14.2 ? 1.05 : RL_CLIMB);
// rock and banks stop you at arm's length, not at your middle (unless you already stand against them: then only your middle counts, so you are never stuck)
export const high = (x, z, y) => Math.max(groundAt(x + PR, z, y), groundAt(x - PR, z, y), groundAt(x, z + PR, y), groundAt(x, z - PR, y)) > y + climb(y);
export function blocked(x, z, y) {
  if (groundAt(x, z, y) > y + climb(y) || (!inRock && high(x, z, y))) return true;
  for (const q of nearSolids(x, z)) if (hitsBody(q, x, z, y) && !inNow.includes(q)) return true;
  for (const q of dyn) if (hitsBody(q, x, z, y) && !inNow.includes(q)) return true;
  return false;
}
export function floorAt(x, z, y) { let f = groundAt(x, z, y); for (const q of nearSolids(x, z)) if (over(q, x, z) && q[4] <= y + 0.36 && q[4] > f) f = q[4]; return f; }
// where a frame's fall ends, on the paving where there is some (floorAt is the bare ground: what is laid by it, the finales' rose for one, counts its own lift). Judged from where the feet were: on a slow frame you were already past a thin floor before it was looked at (through the
// keep's into the crypt, through the meadow into what is dug under it)
export const landAt = (x, z, was, y, ground) => paved(x, z, floorAt(x, z, ground ? was : Math.max(was, y)));
// what is under someone's feet: grass, stone, wood, carpet or water (one set of footsteps each)
export function surfaceAt(p) {
  const { x, z } = p, g = groundAt(x, z, p.y);
  if (SEW.live && SEW.has(p)) return SEW.wet(x, z) && p.y < -14.2 ? "water" : "stone";
  const under = wellUnder(p); if (under) return under;
  { const land = landUnder(p); if (land) return land; }
  if (g < -0.5 && p.y < g + 0.6) return underCrypt(x, z) || underCellar(x, z, p.y) ? "stone" : "water";
  const b = roomAt(p);
  if (b) return rugs.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]) ? "carpet" : b.floorKind;
  if ((Math.abs(x) < 4.2 && z >= CZ && z < MZ) || (x > -108 && x < -98 && z > -19.2 && z < -16.4) || (x > -147.2 && x < -141.2 && z > -72.3 && z < -69.5 && p.y > -0.2)) return "wood";
  if (onLawn(x, z) && p.y < g + 0.2) return "grass";
  if (inCastle(x, z) || (Math.abs(x) < 3.4 && z >= MZ && z < 208) || onStreet(x, z) || (x > 90 && x < 97 && z > 83 && z < 89) || PAVED.some(([a, b, c, d]) => x > a && x < c && z > b && z < d)) return "stone";
  // rock underfoot: the mountains, the cave, and whatever you climbed on
  if (mountAt(x, z) > 0.5 || p.y > g + 0.2 || CAVE.has(mIdx(x, z))) return "stone";
  return "grass";
}
const STEP = { grass: "footstep_grass_00", stone: "footstep_concrete_00", wood: "footstep_wood_00", carpet: "footstep_carpet_00", water: "footstep_grass_00" };
// the wood, carpet and stone samples are as loud as a door (mean -20 dB), the grass ones 10 dB under: evened out here
export function stepSnd(p, at, vol = 1, rate = 1) { const s = surfaceAt(p); snd(STEP[s] + Math.floor(Math.random() * 5), at, vol * { grass: 1.5, stone: 1, wood: 0.8, carpet: 0.8, water: 1.3 }[s], rate * (s === "water" ? 0.6 : 1)); }
// moves in steps of 0.2 at most: nothing thin is jumped over when a frame is long
export function moveP(dx, dz) {
  const q = player.position, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
  for (let i = 0; i < n; i++) {
    inNow = [...nearSolids(q.x, q.z), ...dyn].filter((s) => hitsBody(s, q.x, q.z, q.y)); inRock = high(q.x, q.z, q.y);
    if (!blocked(q.x + dx / n, q.z, q.y)) q.x += dx / n; if (!blocked(q.x, q.z + dz / n, q.y)) q.z += dz / n;
  }
}
// up and down for one frame. Returns how fast you were falling when you landed, else 0
export function upDown(dt, jump) {
  const q = player.position; if (jump && PH.ground) { PH.vy = 9; PH.ground = false; } const stood = PH.ground;
  // a step is judged from where your feet were before gravity pulled this frame: slow frames climb the same steps as fast ones
  const y0 = q.y; PH.vy -= 26 * dt; q.y += PH.vy * dt;
  // your head stops under what hangs over it: a ceiling, a slab
  if (q.y > y0) for (const s of nearSolids(q.x, q.z)) if (over(s, q.x, q.z) && s[1] >= y0 + 1.9 - 1e-6 && s[1] < q.y + 1.9) { q.y = s[1] - 1.9; PH.vy = 0; }
  const f = landAt(q.x, q.z, y0, q.y, PH.ground), v = PH.vy;
  // off the edge of the paving (8 cm) the feet stay on the ground: no fall
  if (q.y <= f || (stood && q.y < f + 0.1)) { q.y = f; PH.vy = 0; PH.ground = true; return v; }
  if (q.y > f + 0.05) PH.ground = false;
  return 0;
}
export const inBox = (q, p, m = 0) => p.x > q[0] - m && p.x < q[3] + m && p.y > q[1] - m && p.y < q[4] + m && p.z > q[2] - m && p.z < q[5] + m;
// does a ray cross a box, and how far
export function hitT(o, dx, dy, dz, q, max) {
  let t0 = 0, t1 = max;
  for (const [oo, dd, lo, hi] of [[o.x, dx, q[0], q[3]], [o.y, dy, q[1], q[4]], [o.z, dz, q[2], q[5]]]) {
    if (Math.abs(dd) < 1e-6) { if (oo < lo || oo > hi) return Infinity; continue; }
    let a = (lo - oo) / dd, b = (hi - oo) / dd; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity;
  }
  return t0;
}

// Assigned from other files.
export const set_inNow = (v) => (inNow = v);
export const set_inRock = (v) => (inRock = v);


export function init() {
// what you already stand in (a door leaf that swung onto you, someone who walked into you) never holds you: you can always walk out
inNow = NONE;
}
