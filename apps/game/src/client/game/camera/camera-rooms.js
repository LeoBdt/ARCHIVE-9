import { T } from "../engine/boot.js";
import { GC, HASH, S, nearSolids, simT } from "../engine/three-setup.js";
import { tmp } from "../engine/labels.js";
import { buildings } from "../world/buildings.js";
import { inBox } from "../actors/physics.js";
import { SEW } from "../world/sewers-hook.js";
import { CAM, CAM_GAP, CAM_MIN, CAM_SLACK, CAM_TIGHT, CAM_TOP, OCC, boxLimit, camCap, camDir, camRoom, camTurn, spanT } from "./camera.js";
import { TIGHT, beside, overFloor } from "./tight.js";
import { camGliding } from "./glide.js";
import { seeAng } from "./see-player.js";
import { SW_OUTOLD } from "./glide-sweep.js";

/* ---------- rooms: the camera inside a closed place (rules 3 and 4 of 86-camera.js) ----------
   A room is a box of air (the inside of the walls, under the ceiling), slabs in it (the floors of its storeys) and doorways (gates):
   a gate is a hole in one face of the box, `depth` long (the wall's thickness), giving on the open or on a yard.
   The camera stands in that air, CAM_GAP from every face. The door of a hall is never part of that air: its threshold is a cut (camIn).
   The doorway of a room under the ground, and what lies beyond, counts while the subject stands in it, or for CAM_PASS seconds after he
   left it with the camera still on the other side (a pass).
   A room that is no box says so: air(x, y, z, m), may a camera stand there, m from the stone; holds(p), is he in it, when its box does not tell;
   top, the highest it looks (one who leaves by the ceiling is watched from the floor); cut, when nothing but rock lies between it and the open (the well's room). */
// CAM_CEIL: the joists under a hall's roof (hall(), 35-buildings.js). ROOM_STEP: the march along a ray; the thinnest thing in a room's shell
// is a slab (0.3) grown by CAM_GAP on both sides (1.5). ROOM_HOLD, ROOM_BACK: as outdoors (CAM_HOLD) and hardly faster: a camera that
// came back 0.15 s after each shelf was the up-and-down (a reversal within 0.25 s is felt as a shake). CAM_PASS: the time the camera takes to come through a doorway behind you (at a walk you are 4 m further).
export const CAM_CEIL = 0.5, ROOM_STEP = 0.3, ROOM_HOLD = 0.5, ROOM_BACK = 3, CAM_PASS = 0.5;
// CAM_ROOMY: under a low ceiling the pitch is kept low enough for the camera to stand this far (twice CAM_MIN: you and 2 m of room around you).
// FOV_IN: at CAM_MIN the 50° of the open show 2.3 m of height, 60° show 2.9: you (1.9) and half a metre above and below.
// ROOM_TALL, ROOM_THICK: a table (0.8 high) or a stool is looked over; a counter, a press, a shelf (0.5 deep), a step of a stair (0.43) is not stood in.
// ROOM_SLAB, ROOM_OVER: a slab step of the keep's stair is 0.35 thick, the first one is at 2.07 (you are 1.9 tall); a tray on a table is neither
export const CAM_ROOMY = 5;
export const FOV_IN = 60;
export const ROOM_TALL = 1;
export const ROOM_THICK = 0.4;
export const ROOM_SLAB = 0.3;
export const ROOM_OVER = 1.9;
let ROOM_A;
const clampN = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
// the room of a building (null: it has none, the camera treats it as the open)
export function roomOf(b) {
  if (!b) return null;
  let r = b.cam;
  if (r === undefined) {
    if (b.airy || !b.group) return (b.cam = null);
    const L = b.leaf, c = b.side === "n" || b.side === "s" ? b.mid.x : b.mid.z;
    r = b.cam = { box: [b.x0 + 1, 0, b.z0 + 1, b.x0 + b.w - 1, b.h - CAM_CEIL, b.z0 + b.d - 1], gates: L ? [{ s: b.side, a0: c - L.DW / 2, a1: c + L.DW / 2, y1: L.DH, depth: 1 }] : [] };
  }
  if (r && !r.reach) {
    const q = r.box; r.b = b; r.slabs = b.slabs ?? []; r.gates ??= [];
    // its reach: from the middle of the room the camera stands at the wall, along its length
    r.reach = r.far ?? Math.max(CAM_MIN, Math.max(q[3] - q[0], q[5] - q[2]) / 2);
    r.pitch = [0.1, Math.max(0.3, Math.asin(Math.min(1, (q[4] - CAM_GAP - q[1] - 1.5) / CAM_ROOMY)))];
    for (const g of r.gates) { g.r = r; g.ax = g.s === "e" || g.s === "w" ? 0 : 2; g.sg = g.s === "s" || g.s === "e" ? 1 : -1; g.in = g.sg > 0 ? q[g.ax + 3] : q[g.ax]; }
  }
  return r;
}
// is this point (your feet) in that doorway: between its two ends, and CAM_GAP into the room (so near the door wall the doorway still counts)
function inGate(g, p) { const u = ((g.ax ? p.z : p.x) - g.in) * g.sg, v = g.ax ? p.x : p.z; return u > -CAM_GAP && u <= g.depth && v >= g.a0 && v <= g.a1 && p.y < g.y1; }
// which room the camera is in (CAM.b) and, for a room under the ground, which doorway its subject stands in (CAM.g). A room under the ground
// is found by its box, a hall by S.room. A doorway between two rooms belongs to the first one declared: the other is its yard.
// THE THRESHOLD of a hall (a building with a door): the camera never looks along a doorway from the side, and never squeezes into it.
// - walking in, the street's camera stays in the street (CAM.door: it turns around the place just before the door) until its subject is
//   CAM_THRESH past the wall; then one cut to the room's camera, behind him on the door's axis (camCut);
// - walking out, the room's camera stays in the room (it looks at him from the place just inside the door) until the street has room for
//   its camera: at once if it looks at the door from outside, else when he is CAM_THRESH out; then one cut.
// CAM_THRESH: CAM_MIN + CAM_GAP, the first place where the camera of the other side has CAM_MIN behind him, CAM_GAP off the wall.
// CAM_JAMB: how far aside of the doorway still counts as coming through it (your own width, 0.7, and a step)
// CAM_LINGER: walking CAM_THRESH takes 0.39 s (8 a second); still there after this, you have stopped
export let CAM_THRESH;
export const CAM_JAMB = 1;
export const CAM_LINGER = 0.6;
export const gateU = (g, p) => ((g.ax ? p.z : p.x) - g.in) * g.sg, gateV = (g, p) => Math.abs((g.ax ? p.x : p.z) - (g.a0 + g.a1) / 2) - (g.a1 - g.a0) / 2;
// the place just before a door, outside: what the street's camera turns around while its subject is in the doorway or just past it
export function doorAnchor(g, t, A) { A.copy(t); const lim = g.in + (g.depth + CAM_GAP) * g.sg; if (g.ax) { if ((A.z - lim) * g.sg < 0) A.z = lim; } else if ((A.x - lim) * g.sg < 0) A.x = lim; return A; }
// has the street room for its camera, turned as you ask, before that door (CAM_MIN, with the building itself in the way)
export function doorAir(g, p, yaw = S.yaw) {
  const A = doorAnchor(g, tmp.set(p.x, p.y + 1.5, p.z), tmp), was = CAM.door; CAM.door = g;
  const ok = boxLimit(A, camDir(yaw, CAM.pitch0 ?? S.pitch), 0, CAM_MIN + 0.01) >= CAM_MIN; CAM.door = was; return ok;
}
// (walked out, the street's camera is asked for behind you, whatever the room's looked at: camOutStart, 86-camera.js)
const camOutYaw = (b) => (SW_OUTOLD ? S.yaw : b.yaw + Math.PI);
export function camIn(p) {
  const was = CAM.b, cut = CAM.cutAt === simT, since = CAM.doorT; CAM.g = null; CAM.b = null; CAM.door = null; CAM.doorT = null; if (S.tp) return null;
  for (const x of camRoom.under ?? []) {
    if (x.closed) continue;
    const r = roomOf(x), q = r.box, g = r.gates.find((g) => inGate(g, p));
    if (g || (r.holds ? r.holds(p) : p.x >= q[0] && p.x <= q[3] && p.z >= q[2] && p.z <= q[5] && p.y < q[4])) { CAM.b = x; CAM.g = g ?? null; return x; }
  }
  const b = S.room && !S.room.cam?.under && roomOf(S.room) ? S.room : null, g = b?.leaf ? b.cam.gates[0] : null;
  // someone who stops past the wall is not walking through: the camera joins him after CAM_LINGER
  const wait = (past) => { if (!past) return true; CAM.doorT = since ?? simT; return simT - CAM.doorT < CAM_LINGER; };
  // out of the building by its door, the street not yet free: the room's camera stays
  if (!b && !cut && was?.leaf && !was.cam.under) { const wg = was.cam.gates[0]; if (wg && gateU(wg, p) < wg.depth + CAM_THRESH && gateV(wg, p) < CAM_JAMB && !doorAir(wg, p, camOutYaw(was)) && ((!SW_OUTOLD && seeAng(S.yaw, camOutYaw(was)) < 1.05) /* (behind you already, someone stands in your way: it waits there) */ || wait(true))) return (CAM.b = was); CAM.doorT = null; }
  if (!b) return null;
  // (g.jamb: a narrower doorway asks for more aside, so that the same walks count as coming through it: the shop's is 1.8 m, 46-zz-shop.js)
  if (g && !cut && gateV(g, p) < (g.jamb ?? CAM_JAMB)) { const u = gateU(g, p); if (was === b ? u > 0 && doorAir(g, p, camOutYaw(b)) : u > -CAM_THRESH && wait(u < 0)) { CAM.door = g; return null; } CAM.doorT = null; }
  return (CAM.b = b);
}
// THE EDGE OF A FLOOR (the keep's upper floor over half of its hall, its landing over the stair). Coming down the stair with the camera behind
// you, over the upper floor, its ray met the edge of that floor and the camera jumped from 12 m to 3.4 m. As outdoors over a house (CAM_OVERLIFT),
// a small rise that still passes over the edge is taken instead (the two of ROOM_RISE), begun a little before the ray meets it; with none, it comes closer as before.
// ROOM_EDGE: how far above a floor's own CAM_GAP the ray is watched. Down a flight at a walk the ray sinks 3 m a second at the edge (you go down
// 6.4, 8 away from it, at the pitch you start with); the rise is eased in 0.15 s: 0.45 m
export const SLAB = { ahead: 0, nosteps: false }, ROOM_EDGE = 0.45;
export function edgeRise(r, a, yaw, pitch, dist, g) {
  const lim = (p, ahead) => { SLAB.ahead = ahead; const d = roomLim(r, a, camDir(yaw, roomPitch(p)), dist, g); SLAB.ahead = 0; return d; };
  // (-9: the floors left out: what the walls alone give. Less than a metre lost to a floor: nothing to do)
  const got = lim(pitch, ROOM_EDGE); if (got >= dist - 0.01 || lim(pitch, -9) < got + 1) return 0;
  for (const up of ROOM_RISE) if (up > 0 && pitch + up <= CAM_TOP) { const d = lim(pitch + up, ROOM_EDGE); if (d >= got + 1 && d >= lim(pitch + up, -9) - 0.01) return up; }
  // no rise passes over it any more (a low camera, further down the flight): the same small step the other way, where that passes under the floor
  // and leaves more room (the smallest that leaves all of it, else the one that leaves the most). Not below the lowest pitch a room has (0.03)
  let best = 0, room = got + 1;
  for (const up of ROOM_RISE) { const u = Math.max(up, 0.03 - pitch); if (up >= 0 || u > -0.01) continue; const d = lim(pitch + u, 0); if (d >= room) { best = u; room = d + 0.01; if (d >= dist - 0.01) break; } }
  return best;
}
// THE FLIGHT YOU COME DOWN (the keep's stair, 39° steep). With the camera behind you and lower than the flight (a pitch under 0.59), its ray runs into
// the steps you just left: the small rise is enough from a pitch of 0.31 (ROOM_RISE), under it the camera fell from 12 m to 3.3 m. It takes the
// smallest step aside too (off the flight, over the hall; with the rise if needed) that leaves it its distance. Looked for from ROOM_EDGE lower
// than you stand (where you will be when the eased turn is there), and only where the steps over your head are what stops it: a shelf, a wall never ask for it.
// STAIR_TURNS: steps of ROOM_TURN up to 0.6: the flight is 1.6 wide, the steps are met 4 m behind you at the highest rise: 0.36 rad clears them
const STAIR_TURNS = 4;
let STAIR_A;
const STAIR_FIX = [0, 0];
export function stairTurn(r, a, yaw, pitch, dist, g) {
  const b = STAIR_A.copy(a); b.y -= ROOM_EDGE;
  const lim = (y, p, nosteps) => { SLAB.nosteps = nosteps; const d = roomLim(r, b, camDir(y, roomPitch(p)), dist, g); SLAB.nosteps = false; return d; };
  const got = lim(yaw, pitch, false); if (got >= dist - 0.01 || lim(yaw, pitch, true) < got + 1) return null;
  // (the cheapest that leaves the whole distance; with none, the one that leaves the most)
  let cost = 1e9, most = got + 1;
  for (let k = 0; k <= STAIR_TURNS; k++) for (const sgn of k ? [1, -1] : [1]) for (const up of ROOM_RISE) {
    const tu = sgn * k * ROOM_TURN, c = Math.abs(tu) + Math.abs(up) * 2.5 + (tu * CAM.turn < 0 ? ROOM_SIDE : 0); if (up < 0 || c >= cost || (!k && !up) || pitch + up > CAM_TOP) continue;
    const d = lim(yaw + tu, pitch + up, false);
    if (d >= dist - 0.01) { cost = c; STAIR_FIX[0] = tu; STAIR_FIX[1] = up; } else if (cost > 1e8 && d >= most) { most = d + 0.05; cost = 1e8 + 1; STAIR_FIX[0] = tu; STAIR_FIX[1] = up; }
  }
  return cost < 1e9 ? STAIR_FIX : null;
}
// may a camera stand there: in the room's air; with a doorway open (g), in that doorway and beyond it too
export function roomFree(r, x, y, z, g) {
  if (r.swing) return swingFree(r, x, y, z);
  const q = r.box, m = CAM_GAP, e = m + SLAB.ahead;
  for (const s of r.slabs) if (x > s[0] - e && x < s[3] + e && y > s[1] - e && y < s[4] + e && z > s[2] - e && z < s[5] + e) return false;
  if (x >= q[0] + m && x <= q[3] - m && z >= q[2] + m && z <= q[5] - m && y <= q[4] - m && (!r.air || r.air(x, y, z, m))) return true;
  if (!g) return false;
  const u = ((g.ax ? z : x) - g.in) * g.sg, v = g.ax ? x : z;
  if (u < -m - 0.001) return false;
  if (u <= g.depth + m) return v >= g.a0 + m && v <= g.a1 - m && y <= g.y1 - m;
  const Y = g.yard; return !Y || (x >= Y[0] + m && x <= Y[3] - m && z >= Y[2] + m && z <= Y[5] - m && y <= Y[4]);
}
// what the camera turns around: the point it looks at, moved into the room's air (against a wall you stand closer to it than CAM_GAP)
export function roomAnchor(r, t, g) {
  const q = r.box, m = CAM_GAP, A = ROOM_A;
  A.set(clampN(t.x, q[0] + m, q[3] - m), Math.min(t.y, r.top ?? q[4] - m), clampN(t.z, q[2] + m, q[5] - m));
  if (r.air && !r.air(A.x, A.y, A.z, m)) { const x = (q[0] + q[3]) / 2, z = (q[2] + q[5]) / 2, dx = A.x - x, dz = A.z - z; let lo = 0, hi = 1; for (let i = 0; i < 7; i++) { const k = (lo + hi) / 2; if (r.air(x + dx * k, A.y, z + dz * k, m)) lo = k; else hi = k; } A.x = x + dx * lo; A.z = z + dz * lo; }
  if (!g) return A;
  const ax = g.ax, u = ((ax ? t.z : t.x) - g.in) * g.sg, Y = g.yard;
  if (u <= -m) return A;
  A.copy(t);
  if (u <= g.depth + m) { const v = clampN(ax ? t.x : t.z, g.a0 + m, g.a1 - m); if (ax) A.x = v; else A.z = v; A.y = Math.min(t.y, g.y1 - m); }
  else if (Y) { A.x = clampN(t.x, Y[0] + m, Y[3] - m); A.z = clampN(t.z, Y[2] + m, Y[5] - m); }
  return A;
}
// from a (in the room's air) along a ray: how far the camera may go
export function roomRay(r, a, ray, want, g) {
  SW.eye = a.y;
  const free = (s) => roomFree(r, a.x + ray[0] * s, a.y + ray[1] * s, a.z + ray[2] * s, g);
  // on a stair beside a slab the start itself may be within CAM_GAP of it: the air begins a little further
  let s0 = 0; while (!free(s0)) { if ((s0 += 0.15) > 1.2) return 0; }
  for (let ok = s0, s = s0 + ROOM_STEP; ; s += ROOM_STEP) {
    const e = Math.min(s, want); if (e <= ok) return ok;
    if (!free(e)) { let hi = e; for (let i = 0; i < 6; i++) { const mid = (ok + hi) / 2; if (free(mid)) ok = mid; else hi = mid; } return ok; }
    ok = e; if (s >= want) return want;
  }
}
export const roomPitch = (p) => Math.min(CAM_TOP, Math.max(0.03, p));
// how far the camera may go in the room: its walls, then the things that stand in it (a press, a shelf, a stair: never inside them; one that
// stands wholly between you and the camera does not count, your silhouette shows). Through an open doorway the buildings across the street count too
export function roomLim(r, a, ray, want, g) { if (r.swing) want = overFloor(a, ray, want); return fallLim(a, ray, thinLim(a, ray, boxLimit(a, ray, r.close ? 0 : CAM.was, roomRay(r, a, ray, want, g), beside(a, ray), !g), r.swing && !SW.hard ? SWING_THIN : THIN_GAP)); }
// the great fall of the sewers is no solid, you walk through its spray, but nothing sees through it: for the camera it is a wall
const fallLim = (a, ray, lim) => { const q = SEW.veil, sp = q && !inBox(q, a, CAM_GAP) && spanT(a, ray[0], ray[1], ray[2], q, CAM_GAP, lim); return sp ? sp[0] : lim; };
// and never inside a thing drawn that is too thin to stop it (a bar hung under the ceiling, 0.24 thick: the camera passes it, under or over): where it
// would end in one, it stops before it. THIN_GAP: twice what the tests call inside (0.05). Under 8 m, as there: longer is a wall's course, the room's own
export const THIN_GAP = 0.1, THIN_P = { x: 0, y: 0, z: 0 };
export function thinLim(a, ray, lim, gap = THIN_GAP) {
  for (let i = 0; i < 3; i++) {
    const c = THIN_P; c.x = a.x + ray[0] * lim; c.y = a.y + ray[1] * lim; c.z = a.z + ray[2] * lim; let to = lim;
    const k = (Math.floor(c.x / GC) + 512) * 1024 + Math.floor(c.z / GC) + 512;
    for (const L of [OCC.grid.get(k), OCC.live.grid.get(k)]) if (L) for (const e of L) { const q = e.q; if (inBox(q, c, gap) && Math.max(q[3] - q[0], q[5] - q[2]) < 8 && !inBox(q, a, gap)) { const sp = spanT(a, ray[0], ray[1], ray[2], q, gap, lim); if (sp) to = Math.min(to, sp[0] - 0.01); } }
    if (to >= lim) break; lim = Math.max(0, to);
  }
  return lim;
}
// what gives the camera room when a wall, a shelf or a cliff is right behind you, in a room and in the open alike: it slides round you along
// the wall (the smallest turn that leaves `need`, found to a hundredth of a radian so that it glides; a little higher or lower at most: `rises`,
// lower being what passes under a lintel).
// It never climbs over your head. The side it is on is kept (ROOM_SIDE). Where no turn leaves `need` (a nook), the one that leaves the most.
// free(yaw, pitch): how far the camera may go that way, up to `need`. Returns FIX = [what to add to your yaw, to your pitch, the room that leaves].
// ROOM_TURNS steps of ROOM_TURN: up to 3π/4 and a step, the turn that frees a camera backed into a corner
export const ROOM_TURN = 0.15, ROOM_TURNS = 17, ROOM_RISE = [0, 0.14, -0.14, 0.28, -0.28], ROOM_SIDE = 0.6, ROOM_SWING = 6, FIX = [0, 0, 0];
const NOFIX = [0, 0, 0]; // (tight.js looks for room itself, but under your hand)
export function camFix(free, yaw, pitch, need, rises = ROOM_RISE) {
  FIX[0] = FIX[1] = 0; FIX[2] = free(yaw, pitch); if (FIX[2] >= need) return FIX;
  // the rise it holds is kept, like the side: where a turn and a rise were worth the same, it took one then the other from a frame to the next (the camera hopped 0.3 m up and back)
  let cost = 1e9, bk = 0, bs = 1, held = 0; if (rises.length > 1) for (const up of rises) if (Math.abs(up - CAM.lift) < Math.abs(held - CAM.lift)) held = up;
  for (let k = 0; k <= ROOM_TURNS && k * ROOM_TURN < cost; k++) for (const sgn of k ? [1, -1] : [1]) for (const up of rises) {
    const tu = sgn * k * ROOM_TURN, c = Math.abs(tu) + Math.abs(up) * 2.5 + (tu * CAM.turn < 0 ? ROOM_SIDE : 0) + (up !== held ? ROOM_SIDE : 0); if (c >= cost || (!k && !up) || pitch + up > CAM_TOP || pitch + up < 0.03) continue;
    const d = free(yaw + tu, pitch + up);
    if (d >= need) { cost = c; FIX[0] = tu; FIX[1] = up; FIX[2] = d; bk = k; bs = sgn; } else if (cost === 1e9 && d > FIX[2] + 0.05) { FIX[0] = tu; FIX[1] = up; FIX[2] = d; }
  }
  if (cost < 1e9 && bk) { let lo = (bk - 1) * ROOM_TURN, hi = bk * ROOM_TURN; for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (free(yaw + bs * m, pitch + FIX[1]) >= need) hi = m; else lo = m; } FIX[0] = bs * hi; }
  return FIX;
}
// under the lintel: the highest pitch at which the line from the subject to the camera passes through the doorway, as far as its far end
// (or as far as the camera is, `reach` along the ground). null: the camera stands before the doorway, or beside it
function gatePitch(g, a, yaw, reach) {
  const m = CAM_GAP, u = ((g.ax ? a.z : a.x) - g.in) * g.sg, hd = (g.ax ? Math.cos(yaw) : Math.sin(yaw)) * g.sg; if (Math.abs(hd) < 0.05) return null;
  const sN = ((hd > 0 ? -m : g.depth + m) - u) / hd, sF = ((hd > 0 ? g.depth + m : -m) - u) / hd; if (sF <= 0.05 || reach < sN - 0.1) return null;
  return Math.atan2(Math.max(0.01, g.y1 - m - a.y - 0.02), Math.min(sF, reach + m));
}
// the camera in a room, or coming through its doorway. null: the subject is in the open and no pass is on (camSolve goes on)
export function roomSolve(t, yaw, pitch, dist, dt) {
  const r = CAM.b?.cam, sol = roomPlace(t, yaw, pitch + TIGHT.rise, r?.swing && !TIGHT.rail ? nearGate(r, t, dist) : dist, dt);
  if (r && (r.swing || !camGliding())) SW.at = simT;
  return sol && r && simT - SW.at < SWING_AFTER && CAM.cutAt !== simT && !S.tp ? swing(r, sol, dt) : sol;
}
// TIGHT PLACES UNDER THE GROUND (a room that says `swing`: the archives' cellar and its stair, the sewers). Stairs 3 m wide and rooms of 5 m open on halls of
// 40: solved frame by frame, the camera changed ends of a stair in one picture (120 degrees) and fell from 20 m to 2.5 at a doorway. What roomPlace finds is where it goes;
// it gets there round you, SWING_TURN and SWING_RUN at most, in the free air of each ray: nearer at once when a wall asks for it, never through it.
// far: the longest distance, when half the room's length is too much · close: never beyond what stands in it (the shelves: an aisle is seen from the aisle)
// SWING_THIN: what hangs in the picture's way (a rib, an arch) is kept off by as much as the near plane shows, where it goes; THIN_GAP on its way
// SWING_AFTER: the room above a stair takes the camera over: it finishes its way there. SWING_GATE: the distance asked at a doorway, and what each metre from it adds
export const SWING_TURN = 5;
const SW = { at: -9, hard: false, eye: 0, x: 0, y: 0, z: 0, was: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 } }, SWING_RUN = 30, SWING_THIN = 0.6, SWING_AFTER = 1.2, SWING_SOON = [0.08, 0.16, 0.24, 0.32], SWING_GATE = [4, 1.5];
// swing is the place's name: its rooms are one air, doorways included, whichever you stand in (so that no picture is the one where the camera changes rooms).
// open: the air over a stair's mouth, and how low what the camera looks at may be for it to stay up there (the parapet hides you further down)
function swingFree(own, x, y, z) {
  const m = CAM_GAP; let free = false;
  for (const b of camRoom.under) {
    const r = roomOf(b), q = r.box; if (r.swing !== own.swing) continue;
    for (const s of r.slabs) if (x > s[0] - m && x < s[3] + m && y > s[1] - m && y < s[4] + m && z > s[2] - m && z < s[5] + m) return false;
    if (free) continue;
    if (x >= q[0] + m && x <= q[3] - m && z >= q[2] + m && z <= q[5] - m && y >= q[1] && y <= q[4] - m) free = true;
    for (const o of r.open ?? []) if (x >= o[0] && x <= o[3] && y >= o[1] && y <= o[4] && z >= o[2] && z <= o[5] && SW.eye > (o[6] ?? -99)) free = true;
    for (const g of r.gates) { const u = ((g.ax ? z : x) - g.in) * g.sg, v = g.ax ? x : z; if (u >= -m - 0.001 && u <= g.depth + m && v >= g.a0 + m && v <= g.a1 - m && y >= q[1] && y <= g.y1 - m) free = true; }
  }
  return free;
}
// where the camera is from what it looks at, told before that moves (camSolve)
export const swingFrom = (c, at) => { SW.x = c.x - at.x; SW.y = c.y - at.y; SW.z = c.z - at.z; };
function nearGate(r, t, dist) {
  for (const g of r.gates) if (g.yard) { const u = Math.max(0, -gateU(g, t)), v = Math.max(0, gateV(g, t)); dist = Math.min(dist, SWING_GATE[0] + SWING_GATE[1] * Math.hypot(u, v)); }
  return dist;
}
function swing(r, [ray, dist], dt) {
  const d0 = Math.hypot(SW.x, SW.y, SW.z); if (d0 < 0.05) return [ray, dist];
  const y0 = Math.atan2(SW.x, SW.z), p0 = Math.asin(SW.y / d0), y1 = Math.atan2(ray[0], ray[2]), p1 = Math.asin(ray[1]), dy = Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)), dp = p1 - p0;
  const most = SWING_TURN * dt, run = SWING_RUN * dt, k = Math.min(1, most / Math.max(1e-6, Math.hypot(dy * Math.cos(p0), dp))), to = camDir(y0 + dy * k, p0 + dp * k);
  // (what comes in the way within SWING_SOON, as you walk and as it turns: nearer a little at a time before, not all at once on it)
  let ask = dist; const now = CAM.at, { v, was } = SW, e = Math.hypot(now.x - was.x, now.z - was.z) > 1 ? 0 : 1 - Math.exp(-dt * 20);
  for (const c of ["x", "y", "z"]) { v[c] = e ? v[c] + ((now[c] - was[c]) / dt - v[c]) * e : 0; was[c] = now[c]; }
  for (const T of SWING_SOON) {
    const p = { x: now.x + v.x * T, y: now.y + v.y * T, z: now.z + v.z * T }, h = Math.min(1, k + (k < 1 ? (T / dt) * k : 0)), to = camDir(y0 + dy * h, p0 + dp * h);
    // (down a stair the vault comes down on you: from a little lower, if it is already there)
    const l = roomLim(r, p, to, dist, null) || ((p.y -= 0.8), roomLim(r, p, to, dist, null));
    if (l > 0) ask = Math.min(ask, Math.max(CAM_MIN / 3, l) + SWING_RUN * T * 0.8);
  }
  let d = d0 + Math.max(-run, Math.min(run, ask - d0));
  if (k < 1 || d > dist + 0.01) { SW.hard = true; d = Math.min(d, Math.max(CAM_TIGHT, roomLim(r, CAM.at, to, d, null))); SW.hard = false; }
  CAM.cap = CAM.was = d; if (d < dist - 0.01) CAM.free = false;
  return [to, d];
}
function roomPlace(t, yaw, pitch, dist, dt) {
  const b = CAM.b, was = CAM.lastG ?? null; CAM.lastG = CAM.g;
  // he just left a doorway: if the camera is still on the other side, it follows him through
  if (was && !b?.cam.swing && !CAM.g && !CAM.pass && CAM.cutAt !== simT && !S.tp) CAM.pass = { g: was, b: was.r.b, side: b === was.r.b ? "in" : "out", t0: simT, over: null };
  if (CAM.pass) { const out = passSolve(CAM.pass, t, yaw + CAM.turn, pitch, dist); if (out) return out; CAM.pass = null; }
  if (!b) return null;
  const r = b.cam, a = roomAnchor(r, t, CAM.g), g = r.swing ? null : CAM.g; CAM.at.copy(a);
  // in a doorway (of a room under the ground) the camera looks along it, under the lintel; else it keeps your pitch, and slides round you where a wall is too near
  // (what the street had added to your pitch to look over a house counts: it is that ray that must pass under the lintel)
  const yw = yaw + CAM.turn, low = g ? gatePitch(g, a, yw, CAM.was * Math.cos(Math.min(pitch, 0.5))) : null, dip = low !== null && low < pitch + Math.max(0, CAM.lift) && roomLim(r, a, camDir(yw, roomPitch(low)), CAM_MIN, g) >= Math.min(dist, CAM_MIN) - 0.02;
  const need = Math.min(dist, CAM_MIN) - 0.01, fx = dip ? null : !TIGHT.hand ? NOFIX : camFix((y, p) => roomLim(r, a, camDir(y, roomPitch(p)), need + 0.01, g), yaw, pitch, need);
  let fix = dip ? low - pitch : fx[1], turn = dip ? 0 : fx[0]; const room = dip ? 0 : fx[2];
  // nothing asked by the walls: over the edge of a floor, a small rise rather than coming closer
  const edge = !dip && !fix && !turn && r.slabs.length ? edgeRise(r, a, yaw + CAM.turn, pitch, dist, g) : 0; if (edge) fix = edge;
  const flight = !dip && !edge && r.slabs.length ? stairTurn(r, a, yaw, pitch, dist, g) : null; if (flight) { turn = flight[0]; fix = flight[1]; }
  camTurn(turn, dt);
  if (dip) { CAM.lift = fix; CAM.liftAt = simT; }
  else if (Math.abs(fix) > Math.abs(CAM.lift) + 1e-3 || fix * CAM.lift < 0) { CAM.liftAt = simT; CAM.lift += (fix - CAM.lift) * (1 - Math.exp(-dt * 14)); }
  else if (simT - CAM.liftAt > ROOM_HOLD) CAM.lift += (fix - CAM.lift) * (1 - Math.exp(-dt * ROOM_BACK));
  let ray = camDir(yaw + CAM.turn, roomPitch(pitch + CAM.lift)), lim = roomLim(r, a, ray, dist, g);
  // whatever the easing says, never squeezed while there is room
  if (!dip && lim < need - CAM_SLACK && room > lim + 0.05) { CAM.turn = turn; CAM.lift = fix; ray = camDir(yaw + turn, roomPitch(pitch + fix)); lim = roomLim(r, a, ray, dist, g); }
  // and never stopped by the edge it rises over: if the eased rise is not there yet, it is taken whole
  if (edge && (edge > 0 ? CAM.lift < edge - 0.005 : CAM.lift > edge + 0.005) && lim < CAM.was - 0.5) { const whole = camDir(yaw + CAM.turn, roomPitch(pitch + edge)), d = roomLim(r, a, whole, dist, g); if (d > lim + 0.5) { CAM.lift = edge; ray = whole; lim = d; } }
  // nor by the steps it steps aside of
  if (flight && lim < CAM.was - 0.5) { const whole = camDir(yaw + turn, roomPitch(pitch + fix)), d = roomLim(r, a, whole, dist, g); if (d > lim + 0.5) { CAM.turn = turn; CAM.lift = fix; ray = whole; lim = d; } }
  return [ray, camCap(Math.max(CAM_TIGHT, lim), dist, dt, ROOM_HOLD, ROOM_BACK, need)];
}
// a pass: the subject left the doorway on one side, the camera is still on the other. It comes along its own ray, lowered to go under
// the lintel, and is on his side CAM_PASS later. null: it is there, or it cannot (the solver of his side takes over: a cut if a wall is in between)
function passSolve(P, t, yaw, pitch, dist) {
  const g = P.g, r = g.r, m = CAM_GAP, ax = g.ax, sg = g.sg, u = (simT - P.t0) / CAM_PASS, inw = P.side === "in"; if (u >= 1) return null;
  const hd = (ax ? Math.cos(yaw) : Math.sin(yaw)) * sg * (inw ? 1 : -1); if (hd < 0.05) return null;
  const a = roomAnchor(r, t, g), o = (ax ? a.z : a.x) - g.in;
  // along the ground: how far the end of the doorway on his side is
  const sN = Math.max(0, ((inw ? -m : g.depth + m) * sg - o) / (hd * sg * (inw ? 1 : -1)));
  const low = gatePitch(g, a, yaw, CAM.was * Math.cos(Math.min(pitch, 0.5))), p = roomPitch(low === null ? pitch : Math.min(pitch, low)), ray = camDir(yaw, p), near = sN / Math.cos(p);
  if (P.over === null) P.over = CAM.was - near; if (P.over < 0.3) return null;
  // never through a building across the street on the way
  const want = Math.min(dist, near + P.over * (1 - u) * (1 - u)), lim = boxLimit(a, ray, 0, roomRay(r, a, ray, want, g));
  // (it never comes nearer than CAM_MIN on its way: from there the solver of his side takes it, in one cut)
  if (want < Math.min(dist, CAM_MIN) - 0.01) return null;
  // stopped before the doorway: a jamb is in the way, the camera is not in line with it
  if (lim < Math.min(want, near) - 0.05) return null;
  CAM.at.copy(a); CAM.lift = p - pitch; CAM.liftAt = simT; CAM.cap = CAM.was = lim; CAM.free = false; CAM.pullAt = simT;
  return [ray, lim];
}
// the camera of a « poste » stays in its room too: along its own line of sight, closer if the room ends before
// the room a « poste » is in: a building of several rooms (the sewers) keeps its postes in one list, what each looks at says where it stands
export function stRoom(b, look) {
  const r = roomOf(b); if (!r?.swing) return r;
  const part = inBox(r.box, look) ? b : camRoom.under.find((p) => p.cam.swing === r.swing && inBox(roomOf(p).box, look)), own = part ? roomOf(part) : r;
  return (own.alone ??= { ...own, swing: null }); // it looks from that room, not from the next one through the door
}
export function camStation(b, look, pos) {
  const r = stRoom(b, look); if (!r) return 1;
  const a = roomAnchor(r, look, null), d = pos.distanceTo(look); if (d < 0.01) return 1;
  const ray = [(pos.x - look.x) / d, (pos.y - look.y) / d, (pos.z - look.z) / d], lim = roomRay(r, a, ray, d, null);
  pos.set(a.x + ray[0] * lim, a.y + ray[1] * lim, a.z + ray[2] * lim);
  return lim / d;
}
// a glide (to a « poste », to what you follow, back to you) never goes through a wall or a roof: is the straight way from a to b free of them.
// The same building at both ends: yes (a room is one box). Else no building may be crossed, and the ground is not crossed either (the crypt)
export function camGlideFree(a, b) {
  if (a.y < -0.5 !== b.y < -0.5) return false;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz); if (len < 0.5) return true;
  for (const h of buildings) {
    if (!h.group || h.airy || h.cam?.under) continue; const q = (h.camBox ??= [h.x0, 0, h.z0, h.x0 + h.w, h.h + (h.roofH ?? 2), h.z0 + h.d]), ia = inBox(q, a), ib = inBox(q, b);
    if (ia && ib) continue; if (ia || ib || spanT(a, dx / len, dy / len, dz / len, q, 0, len)) return false;
  }
  return true;
}

export function init() {
// CAM_ROOMY: under a low ceiling the pitch is kept low enough for the camera to stand this far (twice CAM_MIN: you and 2 m of room around you).
// FOV_IN: at CAM_MIN the 50° of the open show 2.3 m of height, 60° show 2.9: you (1.9) and half a metre above and below.
// ROOM_TALL, ROOM_THICK: a table (0.8 high) or a stool is looked over; a counter, a press, a shelf (0.5 deep), a step of a stair (0.43) is not stood in.
// ROOM_SLAB, ROOM_OVER: a slab step of the keep's stair is 0.35 thick, the first one is at 2.07 (you are 1.9 tall); a tray on a table is neither
ROOM_A = new T.Vector3();
// which room the camera is in (CAM.b) and, for a room under the ground, which doorway its subject stands in (CAM.g). A room under the ground
// is found by its box, a hall by S.room. A doorway between two rooms belongs to the first one declared: the other is its yard.
// THE THRESHOLD of a hall (a building with a door): the camera never looks along a doorway from the side, and never squeezes into it.
// - walking in, the street's camera stays in the street (CAM.door: it turns around the place just before the door) until its subject is
//   CAM_THRESH past the wall; then one cut to the room's camera, behind him on the door's axis (camCut);
// - walking out, the room's camera stays in the room (it looks at him from the place just inside the door) until the street has room for
//   its camera: at once if it looks at the door from outside, else when he is CAM_THRESH out; then one cut.
// CAM_THRESH: CAM_MIN + CAM_GAP, the first place where the camera of the other side has CAM_MIN behind him, CAM_GAP off the wall.
// CAM_JAMB: how far aside of the doorway still counts as coming through it (your own width, 0.7, and a step)
// CAM_LINGER: walking CAM_THRESH takes 0.39 s (8 a second); still there after this, you have stopped
CAM_THRESH = CAM_MIN + CAM_GAP;
// THE FLIGHT YOU COME DOWN (the keep's stair, 39° steep). With the camera behind you and lower than the flight (a pitch under 0.59), its ray runs into
// the steps you just left: the small rise is enough from a pitch of 0.31 (ROOM_RISE), under it the camera fell from 12 m to 3.3 m. It takes the
// smallest step aside too (off the flight, over the hall; with the rise if needed) that leaves it its distance. Looked for from ROOM_EDGE lower
// than you stand (where you will be when the eased turn is there), and only where the steps over your head are what stops it: a shelf, a wall never ask for it.
// STAIR_TURNS: steps of ROOM_TURN up to 0.6: the flight is 1.6 wide, the steps are met 4 m behind you at the highest rise: 0.36 rad clears them
STAIR_A = new T.Vector3();
// roomcheck: every building's room as the camera sees it (body[data-roomcheck]: name | inner width × depth × height | reach | highest pitch | doorway)
if (HASH.includes("roomcheck")) document.body.dataset.roomcheck = buildings.map((b) => { const r = roomOf(b); if (!r) return `${b.name}|no walls: the open`; const q = r.box, g = r.gates[0]; return `${b.name}|${(q[3] - q[0]).toFixed(1)} × ${(q[5] - q[2]).toFixed(1)} × ${(q[4] - q[1]).toFixed(1)}|reach ${r.reach.toFixed(1)}|pitch ${r.pitch[1].toFixed(2)}|${g ? `door ${g.s} ${(g.a1 - g.a0).toFixed(1)} × ${(g.y1 - q[1]).toFixed(1)}` : "no door"}${r.slabs.length ? `|${r.slabs.length} slabs` : ""}`; }).join(" ;; ");
// doorcheck: what stands where a door leaf swings inwards, its own frame in the wall aside (body[data-doorcheck])
if (HASH.includes("doorcheck")) document.body.dataset.doorcheck = buildings.filter((b) => b.leaf).map((b) => {
  const L = b.leaf, hit = new Set();
  for (let a = 0.15; a <= 1.46; a += 0.1) for (let r = 0.5; r <= L.DW; r += 0.25) { const an = L.rot - L.sgn * a, x = L.hx + Math.cos(an) * r, z = L.hz - Math.sin(an) * r; for (const q of nearSolids(x, z)) if (x > q[0] && x < q[3] && z > q[2] && z < q[5] && q[1] < L.DH && q[4] > 0.4 && !(q[0] >= b.x0 - 0.2 && q[3] <= b.x0 + b.w + 0.2 && q[2] >= b.z0 - 0.2 && q[5] <= b.z0 + b.d + 0.2 && (q[3] <= b.x0 + 1.2 || q[0] >= b.x0 + b.w - 1.2 || q[5] <= b.z0 + 1.2 || q[2] >= b.z0 + b.d - 1.2))) hit.add(q.map((n) => +n.toFixed(1)).join(",")); for (const s of b.seats ?? []) if (Math.hypot(s.p.x - x, s.p.z - z) < 0.4) hit.add(`seat ${s.p.x.toFixed(1)},${s.p.z.toFixed(1)}`); }
  return hit.size ? `${b.name}: ${[...hit].join(" / ")}` : null;
}).filter(Boolean).join(" ;; ") || "every sweep is free";
}
