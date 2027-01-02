import { S, solids } from "../engine/three-setup.js";
import { reliefAt } from "../world/relief.js";
import { CAVE, MC, MH, MO, mIdx } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { CAM_TALL, CAM_THICK } from "./camera.js";

/* ---------- the camera being tried, in the open: it goes over what is in the way, and keeps its distance ----------
   Seen from you, everything in the way asks for an angle from which the camera is either above its top or still on your side of it, whichever is the
   lower of the two. Both are reached by rising, and at the very moment the camera touches a wall the second one is the angle it already has:
   backing into a house or turning against a cliff lifts it along the face, it never comes closer at once.
   PMAX: almost straight above you (79°). Only what still stands in the way there makes it come closer.
   SEE: what merely hides you (the camera well beyond it) lifts it up to here, no more: your silhouette does the rest.
   K_UP: how early it rises, in radians of height for each radian of turn. At 0.8 a hand going round in 5 s lifts it by 57° a second at most.
   K_D: the same for the distance, in metres for each radian. K_T: the same as he walks, in radians for each second (30 m/s at the zoom you start with). */
export const PMAX = 1.38, SEE = 1.2;
const K_UP = 0.8, K_D = 14, K_T = 1.1, SOON = [0.3, 0.6, 0.9, 1.2], H = { x: 0, y: 0, z: 0 }, GAP = 0.8, OVER = 1, BIN = (2 * Math.PI) / 72, SIDE = 19;
/** What no building and no thick wall says, and one must go over all the same: roofs, a row of pines. Filled by take-set.js, boxes from the ground up. */
export const ROOFS = [];
const B = { list: [], x: 1e9, z: 1e9, r: 0, n: -1, big: [] };
// what it never stands in: the buildings, and what is thick and tall enough to hold it (the same as today: CAM_THICK, CAM_TALL)
function around(x, z, r) {
  if (B.n !== solids.length) { B.n = solids.length; B.big = solids.filter((q) => q[4] - q[1] >= CAM_TALL && Math.min(q[3] - q[0], q[5] - q[2]) >= CAM_THICK); B.x = 1e9; }
  if (Math.hypot(x - B.x, z - B.z) < 4 && r <= B.r) return B.list;
  B.x = x; B.z = z; B.r = r + 4; const near = (q) => q[0] < x + B.r && q[3] > x - B.r && q[2] < z + B.r && q[5] > z - B.r;
  B.list = B.big.filter(near); for (const q of ROOFS) if (near(q)) B.list.push(q);
  for (const b of buildings) if (b.group && !b.airy && !b.cam?.under) { const q = (b.camBox ??= [b.x0, 0, b.z0, b.x0 + b.w, b.h + (b.roofH ?? 2), b.z0 + b.d]); if (near(q)) B.list.push(q); }
  return B.list;
}
const topAt = (x, z) => { const k = mIdx(x, z); if (k < 0) return 60; return Math.max(MH[k], CAVE.get(k)?.[1] ?? 0, reliefAt(x, z)); };
const out = { p: 0, d: 0, in: false };
// one heading: the lowest angle from `pitch` up that suits everything there, and the distance left at it
function ask(F, yaw, pitch, dist, list) {
  const sx = Math.sin(yaw), sz = Math.cos(yaw); let p = pitch, d = dist;
  const clear = (h0, top) => Math.min(Math.atan2(top - F.y, h0), Math.acos(Math.min(1, Math.max(0, h0 - GAP) / dist)));
  // the land: what is right against you asks for no more air over it than the slope itself
  const land = (h, H) => { if (H <= F.y - 1.5) return; const q = clear(h, H + Math.min(OVER, h * 0.12)); if (q <= p) return; if (q > PMAX) { p = PMAX; if (F.y + Math.sin(PMAX) * dist < H + OVER) d = Math.min(d, Math.max(0, h - GAP) / Math.cos(PMAX)); } else p = q; }; // (from above a low edge it keeps its distance: the edge hides you for a step at most)
  // (the rock cell by cell, from the edge you see: a step missed by 2 m hides you. The meadow's banks, 3 m at most, by samples)
  const far = dist + GAP, cx = (F.x - MO) / MC, cz = (F.z - MO) / MC, step = (v, c) => (Math.abs(v) < 1e-6 ? [1e9, 1e9] : [((v > 0 ? Math.floor(c) + 1 - c : c - Math.floor(c)) * MC) / Math.abs(v), MC / Math.abs(v)]);
  let [hx, ex] = step(sx, cx), [hz, ez] = step(sz, cz);
  for (let h = 0.01; h < far; ) { h = Math.min(hx, hz); if (h >= far) break; if (hx <= hz) hx += ex; else hz += ez; const k = mIdx(F.x + sx * (h + 0.01), F.z + sz * (h + 0.01)); land(Math.max(0.3, h), k < 0 ? 60 : Math.max(MH[k], CAVE.get(k)?.[1] ?? 0)); }
  for (let h = 1.5; h < far; h += h < 15 ? 1.5 : 3) land(h, reliefAt(F.x + sx * h, F.z + sz * h));
  let hung = null;
  for (const q of list) {
    if (q[4] + OVER <= F.y) continue;
    // (a wall you stand against keeps what is left between it and you)
    const g = Math.min(GAP, Math.max(0.05, Math.hypot(Math.max(q[0] - F.x, 0, F.x - q[3]), Math.max(q[2] - F.z, 0, F.z - q[5])) - 0.05));
    let a = 0, b = dist; const cut = (o, v, lo, hi) => { if (Math.abs(v) < 1e-6) { if (o < lo || o > hi) b = -1; return; } const s = (lo - o) / v, e = (hi - o) / v; a = Math.max(a, Math.min(s, e)); b = Math.min(b, Math.max(s, e)); };
    cut(F.x, sx, q[0] - g, q[3] + g); cut(F.z, sz, q[2] - g, q[5] + g); if (a >= b || (a === 0 && F.x > q[0] && F.x < q[3] && F.z > q[2] && F.z < q[5] && F.y < q[4])) continue;
    if (q[1] > F.y) { (hung ??= []).push([q, a, b]); continue; }
    const need = Math.min(Math.atan2(q[4] + OVER - F.y, a), Math.acos(Math.min(1, a / dist))); if (need > p) { if (need > SEE && beyond(F, q, b, Math.max(p, Math.min(need, SEE)), dist)) p = Math.max(p, SEE); else if (need > PMAX) { p = PMAX; if (F.y + Math.sin(PMAX) * dist < q[4] + OVER) d = Math.min(d, a / Math.cos(PMAX)); } else p = need; }
  }
  // what hangs over you (an arch, a bridge): under it if that is where the view goes, else as the rest
  if (hung) for (const [q, a, b] of hung) { const c = Math.min(b, Math.cos(p) * dist); if (c <= a || F.y + Math.tan(p) * c < q[1] - GAP) continue; const need = Math.min(Math.atan2(q[4] + OVER - F.y, a), Math.acos(Math.min(1, a / dist))); if (need > PMAX) { p = PMAX; if (F.y + Math.sin(PMAX) * dist < q[4] + OVER) d = Math.min(d, a / Math.cos(PMAX)); } else p = Math.max(p, need); }
  out.p = p; out.d = d; return out;
}
// is the camera on the far side of it, or above it, at that angle (b: where the ray leaves it)
const beyond = (F, q, b, p, dist) => Math.cos(p) * dist > b + 0.1 || F.y + Math.sin(p) * dist > q[4] + OVER;
const P = new Float32Array(72), D = new Float32Array(72), seen = new Int32Array(72); let tick = 0;
/** Where it may stand on that heading: [the angle, the distance], and it begins to rise before the heading that asks for it. */
export function open(F, yaw, pitch, dist, res, wide = true, vx = 0, vz = 0) {
  const list = around(F.x, F.z, dist), at = ask(F, yaw, pitch, dist, list); let p = at.p, d = at.d; tick++;
  if (wide) { const i0 = Math.round(yaw / BIN); for (let i = -SIDE; i <= SIDE; i++) { const k = (((i0 + i) % 72) + 72) % 72, off = Math.max(0, Math.abs((i0 + i) * BIN - yaw) - BIN / 2); if (seen[k] !== tick) { seen[k] = tick; const q = ask(F, k * BIN, pitch, dist, list); P[k] = q.p; D[k] = q.d; } p = Math.max(p, P[k] - K_UP * off); d = Math.min(d, D[k] + K_D * off); } }
  // (and before he is there: a tower he walks past is seen 1.2 s ahead, it lifts the camera at K_T at most)
  if (Math.hypot(vx, vz) > 1) for (const t of SOON) { H.x = F.x + vx * t; H.y = F.y; H.z = F.z + vz * t; const q = ask(H, yaw, pitch, dist, list); p = Math.max(p, q.p - K_T * t); }
  res.p = p; res.d = d; return res;
}
/** Is that point in something it never stands in: rock, the ground, a building, a thick wall. */
export function inOpen(x, y, z, m = 0.3) {
  if (y < topAt(x, z) + m) return true;
  for (const q of around(x, z, Math.max(B.r - 4, S.dist))) if (x > q[0] - m && x < q[3] + m && y > q[1] - m && y < q[4] + m && z > q[2] - m && z < q[5] + m) return true;
  return false;
}
