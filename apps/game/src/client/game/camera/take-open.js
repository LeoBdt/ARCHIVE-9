import { S, solids } from "../engine/three-setup.js";
import { reliefAt } from "../world/relief.js";
import { CAVE, MC, MH, MO, mIdx } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { CAM_TALL, CAM_THICK } from "./camera.js";

/* ---------- the camera being tried, in the open: your angle first ----------
   Only what stands on the line between you and the camera counts, and what will in a moment, the way you really walk or turn. It answers in this order:
   it rises a little (RISE over your angle, never past CEIL by itself), it lets a thing hide you for a moment, it comes closer, and with your back to a wall
   it looks over your head. Never from above.
   RISE: 9 degrees: more is seen as the camera climbing by itself. CEIL: 45 degrees, where a view begins to be one from above. */
export const CEIL = 0.785, RISE = 0.16;
const GAP = 0.8, OVER = 1; // m: what it keeps from a wall, and over a roof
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
// what the line meets: each thing of the land then each box, as [where it begins, where it ends, its top, its foot], in metres on the ground
const HIT = []; let hits = 0;
const put = (a, b, top, foot) => { const h = (HIT[hits++] ??= [0, 0, 0, 0]); h[0] = a; h[1] = b; h[2] = top; h[3] = foot; };
function line(F, yaw, dist) {
  hits = 0; const sx = Math.sin(yaw), sz = Math.cos(yaw), far = dist + GAP, cx = (F.x - MO) / MC, cz = (F.z - MO) / MC, step = (v, c) => (Math.abs(v) < 1e-6 ? [1e9, 1e9] : [((v > 0 ? Math.floor(c) + 1 - c : c - Math.floor(c)) * MC) / Math.abs(v), MC / Math.abs(v)]);
  let [hx, ex] = step(sx, cx), [hz, ez] = step(sz, cz);
  for (let h = 0; h < far; ) { h = Math.min(hx, hz); if (h >= far) break; if (hx <= hz) hx += ex; else hz += ez; const k = mIdx(F.x + sx * (h + 0.01), F.z + sz * (h + 0.01)), top = k < 0 ? 60 : Math.max(MH[k], CAVE.get(k)?.[1] ?? 0); if (top > F.y) put(Math.max(0.05, h - Math.min(GAP, h / 2)), Math.min(hx, hz), top, -99); }
  for (let h = 1.5; h < far; h += h < 15 ? 1.5 : 3) { const top = reliefAt(F.x + sx * h, F.z + sz * h); if (top > F.y) put(h - 0.5, h + 1.5, top, -99); }
  for (const q of around(F.x, F.z, dist)) {
    if (q[4] <= F.y) continue; const g = Math.min(GAP, Math.max(0.05, Math.hypot(Math.max(q[0] - F.x, 0, F.x - q[3]), Math.max(q[2] - F.z, 0, F.z - q[5])) - 0.05));
    let a = 0, b = dist; const cut = (o, v, lo, hi) => { if (Math.abs(v) < 1e-6) { if (o < lo || o > hi) b = -1; return; } const s = (lo - o) / v, e = (hi - o) / v; a = Math.max(a, Math.min(s, e)); b = Math.min(b, Math.max(s, e)); };
    cut(F.x, sx, q[0] - g, q[3] + g); cut(F.z, sz, q[2] - g, q[5] + g); if (a >= b || (F.x > q[0] && F.x < q[3] && F.z > q[2] && F.z < q[5])) continue; put(Math.max(0.05, a), b, q[4], q[1] > F.y ? q[1] - GAP : -99);
  }
}
/** The angle that heading asks for, from yours up to `cap`: over what is in the way, or still on your side of it. What asks for more is left to the distance.
    res.p: the angle · res.d: how far the line is free at angle `at` · res.stone: the camera would stand in something there, at full distance */
export function seek(F, yaw, pitch, cap, dist, res, at = null) {
  line(F, yaw, dist); let p = pitch, tall = false;
  // (lowest first would need a sort: three turns settle it, a rise only ever adds)
  for (let n = 0; n < 3; n++) { const was = p; for (let i = 0; i < hits; i++) { const [a, , top, foot] = HIT[i]; if (!meets(F, HIT[i], p, dist)) continue; if (foot > -99 && F.y + Math.tan(p) * a < foot) continue; const need = Math.min(Math.atan2(top + OVER - F.y, a), Math.acos(Math.min(1, a / dist))); if (need > cap) tall = true; else if (need > p) p = need; } if (p === was) break; }
  if (tall && stoneAt(F, p, dist)) p = cap;
  res.p = p; reach(F, at ?? p, dist, res); return res;
}
const meets = (F, h, p, dist) => { const c = Math.cos(p), t = Math.tan(p); return h[0] < c * dist - 0.05 && F.y + t * h[0] < h[2] + 0.4 && F.y + t * Math.min(h[1], c * dist) > h[3]; };
const stoneAt = (F, p, dist) => { const c = Math.cos(p) * dist, y = F.y + Math.sin(p) * dist; for (let i = 0; i < hits; i++) { const h = HIT[i]; if (c > h[0] + 0.05 && c < h[1] + GAP && y < h[2] + 0.4 && y > h[3]) return true; } return false; };
function reach(F, p, dist, res) { let d = dist; const c = Math.cos(p), t = Math.tan(p); for (let i = 0; i < hits; i++) { const h = HIT[i]; if (meets(F, h, p, dist)) { let a = h[0]; if (h[3] > -99 && F.y + t * a < h[3]) a = (h[3] - F.y) / t; d = Math.min(d, a / c); } } res.d = d; res.stone = d < dist && stoneAt(F, p, dist); }
/** How far the line is free on that heading, at that angle. */
export function free(F, yaw, p, dist, res) { line(F, yaw, dist); reach(F, p, dist, res); return res.d; }
/** Is that point in something it never stands in: rock, the ground, a building, a thick wall. */
export function inOpen(x, y, z, m = 0.3) {
  if (y < topAt(x, z) + m) return true;
  for (const q of around(x, z, Math.max(B.r - 4, S.dist))) if (x > q[0] - m && x < q[3] + m && y > q[1] - m && y < q[4] + m && z > q[2] - m && z < q[5] + m) return true;
  return false;
}
