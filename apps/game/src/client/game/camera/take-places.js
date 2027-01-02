import { GC, S, nearSolids } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { inBox } from "../actors/physics.js";
import { CAM_VOLS, OCC, camRoom } from "./camera.js";
import { roomOf } from "./camera-rooms.js";
import { VIEWS } from "./take-views.js";

/* ---------- the camera being tried, in tight places: doorways, rooms, and the views set by hand ----------
   A DOORWAY is every gate of a room (a hall's door, the gates of camRoom). The camera lines up behind you on its axis before you are in it, follows you
   through the hole at BACK, and lets go once it is through itself: it never crosses the wall, and never cuts.
   A ROOM needs nothing: the camera stays on the side you came in by, looks in, and slides along the walls instead of turning.
   A VIEW (take-views.js) says more, where a room's own is not good enough. */
// BACK: how far behind you in a doorway: you fill half the picture's height. LEAD: from there it lines up (0.9 s of walk before the hole)
// WALL: what it keeps from a wall, just over the near plane (0.5) · HEAD: its height over your chest in a doorway: under a lintel of 2.6, over your head
// NEAR: closer than this it goes up, then aside: you would fill the picture
const NEAR = 3.4;
export const BACK = 4.5, LEAD = 7.5, WALL = 0.6, HEAD = 0.65;
const clamp = (v, a, b) => (a > b ? (a + b) / 2 : Math.min(b, Math.max(a, v))), ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const U = (g, p) => ((g.ax ? p.z : p.x) - g.in) * g.sg, VV = (g, p) => (g.ax ? p.x : p.z);
const outYaw = (g) => (g.ax ? (g.sg > 0 ? 0 : Math.PI) : (g.sg * Math.PI) / 2);

export const hallAt = (p) => buildings.find((b) => !b.closed && p.x > b.x0 && p.x < b.x0 + b.w && p.z > b.z0 && p.z < b.z0 + b.d) ?? null;
/** The room those feet are in, or null: what is under the ground or set by a place first, then a hall. */
export function roomAt(p) {
  for (const b of camRoom.under ?? []) { const r = roomOf(b), q = r.box; if (r.holds ? r.holds(p) : p.x >= q[0] && p.x <= q[3] && p.z >= q[2] && p.z <= q[5] && p.y < q[4] && p.y > q[1] - 1.5) return r; } // (1.5: a channel or a basin sunk in its floor)
  const h = hallAt(p); return h && !h.cam?.under ? roomOf(h) : null;
}
const gates = []; let gatesN = -1;
function allGates() {
  if (gatesN === buildings.length + (camRoom.under?.length ?? 0)) return gates; gatesN = buildings.length + (camRoom.under?.length ?? 0); gates.length = 0;
  for (const b of [...(camRoom.under ?? []), ...buildings]) { const r = roomOf(b); if (r) for (const g of r.gates) if (!gates.includes(g)) gates.push(g); } return gates;
}

/* --- doorways --- */
// stay: out of a house it keeps its side, and never goes round you (a variant of the trial)
export const PASS = { stay: false, g: null, dir: 1, u: 0, hurry: 0, slow: 0, first: false, beyond: false, been: false, n: 0 };
// which doorway he is going to, or in: his feet, his speed
export function passNew(p, vx, vz) {
  for (const g of allGates()) {
    if (g.plain || g.shut?.()) continue;
    const u = U(g, p); if (u < -LEAD || u > g.depth + LEAD) continue; const v = VV(g, p); if (v < g.a0 - LEAD || v > g.a1 + LEAD) continue;
    const y = g.y1 - p.y; if (y < 1.5 || y > 7) continue;
    const su = (g.ax ? vz : vx) * g.sg, sv = g.ax ? vx : vz, inside = u > -0.1 && u < g.depth + 0.1 && v > g.a0 - 0.2 && v < g.a1 + 0.2;
    if (Math.abs(su) < 2) { if (!inside) continue; } else if (!inside) { const d = su > 0 ? -u : g.depth - u; if (d * su <= 0 || Math.abs(sv) > Math.abs(su)) continue; const at = v + (sv * d) / su; if (at < g.a0 - 0.3 || at > g.a1 + 0.3) continue; }
    return [g, Math.abs(su) < 0.5 ? 0 : Math.sign(su)];
  }
  return null;
}
// There is no room to turn round you in there: if it is between the doorway and you, it goes through first, backwards
export function passStart(g, dir, cam, p) {
  const P = PASS, c = U(g, cam), u = U(g, p); P.g = g; P.dir = dir || (c > g.depth / 2 ? -1 : 1); 
  // (a fixed camera beside the hole, g.beside: it lets him out, and follows)
  const aside = g.beside && Math.abs(VV(g, cam) - (g.a0 + g.a1) / 2) > (g.a1 - g.a0) / 2 + 0.3 && (dir > 0 ? c < 0 && c > -1.5 : c > g.depth && c < g.depth + 1.5); P.first = !!dir && !aside && (c - u) * dir > 0.5; P.beyond = P.first && (dir > 0 ? c > g.depth : c < 0); if (P.first) P.dir = -dir; P.n++; P.been = false; P.hurry = 0; P.slow = 0; P.u = null;
}
// is it over: the camera through (1), or he went back the way he came (-1), or he turned round inside (2)
export function passOver(p, cam, vx, vz, dt) {
  const P = PASS, g = P.g, u = U(g, p), v = VV(g, p), c = U(g, cam), su = (g.ax ? vz : vx) * g.sg * P.dir, mid = (g.a0 + g.a1) / 2, half = (g.a1 - g.a0) / 2;
  const before = P.dir > 0 ? -u : u - g.depth, past = P.dir > 0 ? u - g.depth : -u, camPast = P.dir > 0 ? c - g.depth : -c;
  if (u < g.depth) P.been = true;
  // (it went through before him: over once he is out too, or if he walks back in)
  if (P.first && before > 0.3 && Math.abs(v - mid) > half + 0.3) return -1;
  // (or if he goes along the wall, and it has not gone through)
  if (P.first && past > WALL && camPast > -g.depth - WALL) { P.slow = su > -1 ? P.slow + dt : 0; if (P.slow > 0.35) return -1; }
  if (P.first) return before > 1.5 ? -1 : past > 3 && su > 2 ? 1 : 0;
  if (camPast > WALL && past > 0) return 1;
  if (before > 0) { P.slow = su < 1 ? P.slow + dt : 0; if (before > LEAD + 1 || (su < -2 && before > 1.5) || P.slow > 0.35 || Math.abs(v - mid) > half + before * 1.2 + 1.2) return -1; } else P.slow = 0;
  // (back to the door while it was coming in: it goes out again, before him)
  if (past > WALL && su < -2 && P.hurry > 0) return 2;
  // (gone far with the camera still behind: it joins him)
  if (past > LEAD + 4) return 1;
  // through, and standing there or gone aside: it comes in without waiting for him to walk on
  if (past > WALL) P.hurry += past > 2 || Math.hypot(vx, vz) < 2 ? dt : Math.abs(v - mid) > half + 0.4 ? dt * 4 : 0;
  return 0;
}
const E = { x: 0, y: 0, z: 0 };
/** Where the camera stands in that doorway for someone there. */
export function passEye(F, feet, dt) {
  const P = PASS, g = P.g, u = U(g, feet), mid = (g.a0 + g.a1) / 2, half = (g.a1 - g.a0) / 2 - WALL, q = g.r.box;
  // (it was already on the other side, over a dam: it comes down there and waits for him)
  let c = u - P.dir * BACK; if (P.beyond) c = P.dir < 0 ? Math.max(c, g.depth + 1.6) : Math.min(c, -1.6);
  if (P.hurry > 0.25) { const end = P.dir > 0 ? clamp(u - NEAR, g.depth + WALL + 0.15, g.depth + WALL + 1.2) : clamp(u + NEAR, -WALL - 1.2, -WALL - 0.15), was = P.u ?? c; c = P.dir > 0 ? Math.max(c, Math.min(end, was + 9 * dt)) : Math.min(c, Math.max(end, was - 9 * dt)); }
  c = Math.max(c, WALL - (g.ax ? q[5] - q[2] : q[3] - q[0])); if (g.yard) { const Y = g.yard, far = g.sg > 0 ? Y[g.ax + 3] - g.in : g.in - Y[g.ax]; c = Math.min(c, far - WALL); } P.u = c;
  const v = clamp(VV(g, feet), mid - Math.max(0, half), mid + Math.max(0, half)), w = g.in + c * g.sg; E.x = g.ax ? v : w; E.z = g.ax ? w : v;
  E.y = Math.min(g.y1 - 0.42, F.y + HEAD); g.fit?.(E); return E;
}
/** How long before the camera is in that hole, at his pace. */
export function passTime(p, vx, vz) { const P = PASS, u = U(P.g, p), d = (P.dir > 0 ? -u : u - P.g.depth) + BACK; return d < 2 ? 1.27 : Math.max(0.3, d / Math.max(4, Math.hypot(vx, vz))); }
/** Is that point still outdoors, before that doorway. */
export const passOut = (c) => U(PASS.g, c) > PASS.g.depth + WALL;
const LOW = { y: 0 }; // on his side of the floors, as the doorway is: not as he is, up a stair beyond it
/** The needle's eye: on its way, the camera waits at the wall until it is in front of the hole. Moves c, says if it had to. */
export function passHold(c, F) {
  // D: the way the camera goes, not his (it may go first, backwards)
  const P = PASS, g = P.g, D = P.first ? -P.dir : P.dir, m = 0.35, a = g.a0 + m, b = g.a1 - m, top = g.y1 - 0.35, before = (v) => v > a - 0.3 && v < b + 0.3;
  if (U(g, c) < -WALL) { LOW.y = Math.min(F.y, g.y1 - 0.42); const y = c.y; inAir(g.r, LOW, c); if (before(VV(g, c)) && c.y > top) c.y = Math.min(y, Math.max(top, c.y - 0.3)); }
  const u = U(g, c), near = D > 0 ? u > -WALL : u < g.depth + WALL, far = D > 0 ? u > g.depth + WALL : u < -WALL; if (!near || far) return false;
  const wall = () => { const w = g.in + (D > 0 ? -WALL : g.depth + WALL) * g.sg; if (g.ax) c.z = w; else c.x = w; return true; };
  // (he goes first: while he has still to pass it, it waits inside)
  if ((U(g, F) - u) * D < 1.5 && Math.abs(VV(g, F) - VV(g, c)) < 1.5 && !P.first) return wall();
  const v = VV(g, c); if (v > a && v < b && c.y < top) return false;
  if ((u > 0 && u < g.depth) || (before(v) && c.y < top + 0.3)) { const w = clamp(v, a, b); if (g.ax) c.x = w; else c.z = w; c.y = Math.min(c.y, top); return true; }
  return wall();
}
export const passYaw = () => outYaw(PASS.g) + (PASS.dir > 0 ? Math.PI : 0);

/* --- rooms --- */
// its zoom there: yours, softened (at 7 m in the open a room is seen from a little nearer, at 110 from a little further)
export const zoom = () => clamp(Math.sqrt(S.dist / 27), 0.6, 1.35);
const ceilAt = (r, x, z, y) => { let c = r.box[4]; for (const s of r.slabs) if (s[1] > y && x > s[0] - WALL && x < s[3] + WALL && z > s[2] - WALL && z < s[5] + WALL) c = Math.min(c, s[1]); return c; };
const floorAtR = (r, x, z, y) => { let c = r.box[1]; for (const s of r.slabs) if (s[4] <= y && x > s[0] - WALL && x < s[3] + WALL && z > s[2] - WALL && z < s[5] + WALL) c = Math.max(c, s[4]); return c; };
// keeps a point in a box of air, on his side of the floors in it
export function inAir(r, F, c) {
  const q = r.box; c.x = clamp(c.x, q[0] + WALL, q[3] - WALL); c.z = clamp(c.z, q[2] + WALL, q[5] - WALL);
  c.y = clamp(c.y, floorAtR(r, c.x, c.z, F.y) + 0.7, ceilAt(r, c.x, c.z, F.y) - WALL);
  if (r.air && !r.air(c.x, c.y, c.z, WALL)) { const x = clamp(0, q[0], q[3]), z = (q[2] + q[5]) / 2; let lo = 0, hi = 1; for (let i = 0; i < 7; i++) { const k = (lo + hi) / 2; if (r.air(x + (c.x - x) * k, c.y, z + (c.z - z) * k, WALL)) lo = k; else hi = k; } c.x = x + (c.x - x) * lo; c.z = z + (c.z - z) * lo; }
  return c;
}
/** The camera of a room: yaw is the side it stays on, pitch and dist what it would like. `side`: kept by the caller, which way it steps aside. */
export function roomEye(r, F, yaw, pitch, dist, side, out) {
  const sx = Math.sin(yaw), sz = Math.cos(yaw), h = Math.cos(pitch) * dist; out.x = F.x + sx * h; out.z = F.z + sz * h; out.y = F.y + Math.sin(pitch) * dist; inAir(r, F, out);
  // the wall takes its distance: nearer, at the same angle. It never climbs for it
  const flat = Math.hypot(out.x - F.x, out.z - F.z); if (flat < h - 0.05) { out.y = F.y + Math.tan(pitch) * Math.max(flat, NEAR * 0.7); inAir(r, F, out); }
  const d = Math.hypot(out.x - F.x, out.y - F.y, out.z - F.z);
  if (d < NEAR) { const q = r.box, t = Math.sqrt(NEAR * NEAR - d * d), tx = sz, tz = -sx, k = ((q[0] + q[3]) / 2 - F.x) * tx + ((q[2] + q[5]) / 2 - F.z) * tz; if (!side.s || (Math.abs(k) > 2 && Math.sign(k) !== side.s)) { side.s = Math.sign(k) || 1; side.v ||= side.s; }
    side.v += (side.s - side.v) * (1 - Math.exp(-(side.dt ?? 0) * 5)); out.x += tx * t * side.v; out.z += tz * t * side.v; inAir(r, F, out); }
  return out;
}
/** How far back the walls let it go on that side. */
export function roomFlat(r, F, yaw) { const q = r.box, x = Math.sin(yaw), z = Math.cos(yaw), t = (o, v, lo, hi) => (Math.abs(v) < 1e-3 ? 1e9 : ((v > 0 ? hi - WALL : lo + WALL) - o) / v); return Math.max(0, Math.min(t(F.x, x, q[0], q[3]), t(F.z, z, q[2], q[5]))); }
/** What it may go through: a curtain of water (filled by take-set.js). */
export const WATER = new Set();
/** Is that point in something drawn, by less than m. */
export function inThing(x, y, z, m = 0.12) {
  E.x = x; E.y = y; E.z = z; const k = (Math.floor(x / GC) + 512) * 1024 + Math.floor(z / GC) + 512;
  for (const l of [OCC.grid.get(k), OCC.live.grid.get(k), OCC.big]) if (l) for (const e of l) if (!e.q.soft && !WATER.has(e.q) && inBox(e.q, E, m)) { inThing.what = e.q; return true; }
  for (const q of nearSolids(x, z)) if (q[3] - q[0] > 0.8 && q[5] - q[2] > 0.8 && inBox(q, E, m)) { inThing.what = q; return true; }
  if (y > 0.3 || y > groundAt(x, z, y) + m) return false; inThing.what = "ground"; return true;
}

/* --- views set by hand --- */
export const viewAt = (p, now) => { for (const v of VIEWS) if (v.in(p, v === now)) return v; return null; };
// a place that only gave a distance and angles (camVolume): your own side, within them
export function volumeAt(p) { const v = CAM_VOLS.find((q) => q.in(p)); return v ? (v.view ??= { id: v.name, yaw: "free", range: v.pitch, pitch: 0, dist: v.dist, fixed: true }) : null; }
export { ang, clamp };
