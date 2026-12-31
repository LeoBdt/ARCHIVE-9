import { S, nearSolids, simT } from "../engine/three-setup.js";
import { player } from "../actors/people.js";
import { groundAt } from "../world/land.js";
import { SEW } from "../world/sewers-hook.js";
import { blocked, floorAt, inBox } from "../actors/physics.js";
import { ZCAM } from "../emotes/zone-camera.js";
import { camTarget } from "../engine/loop.js";
import { CAM, CAM_FLOOR, CAM_GAP, CAM_HOP, CAM_MIN, CAM_TOP, camDir, camWish, spanT } from "./camera.js";
import { CAM_JAMB, CAM_ROOMY, ROOM_STEP, ROOM_TURN, SWING_TURN, THIN_GAP, gateU, gateV, roomAnchor, roomLim, roomPitch } from "./camera-rooms.js";
import { RF, camGliding } from "./glide.js";
import { SEE, SEE_EASE, SEE_EVERY, SEE_RAMP } from "./see-player-base.js";
import { SEEP, seeSeen } from "./see-player.js";
import { TIGHT } from "./tight-hook.js";

/* ---------- the camera in tight places (a trial) ----------
   The usual one runs behind your back at every bend (rule 10), then the walls push it aside (camFix): two hands on one camera, each with its own way round.
   Here one search weighs every view round you, a few times a second, and the camera goes to the best by the shortest way, only when it is worth the turn.
   A view is worth: the room it leaves the camera (where you are and where you will be), being seen, how far it is to turn, how far it is from your back.
   With a low ceiling or a wall close by it takes some height rather than come closer. Your hand wins, until you have walked on. */
// what a view costs, in radians of turn:
//   back: each radian off your back past `free` · room: no room at all (nothing lost from CAM_ROOMY on) · far: the same up to the whole distance · hid: you are hidden
//   rise: each radian of height · keep: what a view must gain before the camera leaves the one it has
//   arm: how far you walk before that is the way you go (calme: CAM_ROOMY, so that pacing about a small room turns nothing) · sides: only that many views, square to the room
// The weights were set on eight walks (the sewers, the spells tower, the cellar), each walked again a little aside: how much the camera turned against how long it was
// nearer than CAM_MIN. room outweighs the longest turn (0.35 * π = 1.1) and being hidden: a camera on your shoulder shows nothing at all.
// keep, calme: what a turn of 80 degrees costs; fixe: a quarter of the room, less than that never moves it
const LOOKS = {
  calme: { back: 1.5, free: Math.PI / 2, keep: 0.5, arm: CAM_ROOMY },
  fixe: { back: 0, free: 0, keep: 1, arm: 1, sides: 4 },
};
const COST = { turn: 0.35, room: 4, far: 1, hid: 2, rise: 0.8 };
// RISES: up to 0.6 over the pitch you start with (0.4): 57 degrees, you are still more than half your height on the screen
const VIEWS = Math.round((2 * Math.PI) / ROOM_TURN / 2), RISES = [0, 0.2, 0.4, 0.6, -0.15, -0.3], AHEAD = 0.35;
// VIEWS: every other step of the walls' own turn (17 degrees) · AHEAD: seconds of walk; from 0.35 to 0.7 the walks give the same
const ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const K = { look: LOOKS.calme, to: null, dir: 0, v: 0, up: 0, next: 0, at: -9, px: 0, pz: 0, tx: 0, tz: 0, vx: 0, vz: 0, h: null, yaw: null, hand: null, short: false, rail: false, out: false };
const soon = { x: 0, y: 0, z: 0 };

// a stair is no box to the camera's room: how far it goes that way before the steps, CAM_FLOOR over them (a step of ROOM_STEP, as the room's own ray)
// (a view is looked for with all that air; the camera itself is only stopped by the stone, or it would come and go with every step you climb)
// The great fall of the sewers is no solid, and nothing sees through it: from its other side it was the whole picture (no view is taken through it; one on its way
// may cross it, rather than come nearer than CAM_MIN)
function overFloor(a, ray, lim, air = THIN_GAP) {
  const veil = SEW.veil && !inBox(SEW.veil, a, CAM_GAP) ? spanT(a, ray[0], ray[1], ray[2], SEW.veil, CAM_GAP, lim) : null; if (veil && (air > THIN_GAP || veil[0] > CAM_MIN)) lim = veil[0];
  const under = (s) => { const y = a.y + ray[1] * s; return y < 0 && y < groundAt(a.x + ray[0] * s, a.z + ray[2] * s, y) + air; };
  for (let s = CAM_MIN / 2; s < lim; s += ROOM_STEP) if (under(s)) { let lo = Math.max(0, s - ROOM_STEP), hi = s; for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (under(m)) hi = m; else lo = m; } return lo; }
  return lim;
}
// what you stand right against (a shelf at your elbow) only stops a camera that goes into it: grown by CAM_GAP it held you, and closed every view
const BESIDE = new Set();
function beside(a, ray) {
  BESIDE.clear(); for (const q of nearSolids(a.x, a.z)) if (inBox(q, a, CAM_GAP) && !spanT(a, ray[0], ray[1], ray[2], q, 0.05, CAM_ROOMY)) BESIDE.add(q);
  return BESIDE;
}
// what the camera has there: how far it may stand, from you now and from where you will be
function roomAt(r, a, b, yaw, rise, wish) {
  const ray = camDir(yaw, roomPitch(S.pitch + rise)), was = CAM.was; CAM.was = 0; // (nothing between you and it: a view beyond a pillar is no view)
  const far = (o) => roomLim(r, o, ray, r.swing ? overFloor(o, ray, wish, CAM_FLOOR) : wish, null), d = far(a), e = b ? far(b) : d; CAM.was = was; return [(d + e) / 2, Math.min(d, e)];
}
function price(r, a, b, yaw, rise, wish, now) {
  const L = K.look, [d, least] = roomAt(r, a, b, yaw, rise, wish), roomy = Math.min(wish, CAM_ROOMY);
  let c = COST.turn * Math.abs(ang(yaw - now)) + COST.rise * Math.abs(rise) + COST.room * Math.max(0, 1 - d / roomy) + COST.far * Math.max(0, 1 - d / wish);
  if (K.h !== null) c += L.back * Math.max(0, Math.abs(ang(yaw - K.h - Math.PI)) - L.free);
  return [c, d, least];
}
function search(r, now) {
  const L = K.look, wish = Math.max(CAM_MIN, camWish()), a = roomAnchor(r, camTarget, null).clone(), P = player.position;
  // where you will be: as you walk, over the steps, until something stops you
  soon.x = P.x; soon.y = P.y; soon.z = P.z; for (let k = 1; k <= 6; k++) { const x = soon.x + (K.vx * AHEAD) / 6, z = soon.z + (K.vz * AHEAD) / 6; if (blocked(x, z, soon.y)) break; soon.x = x; soon.z = z; soon.y = floorAt(x, z, soon.y); }
  soon.y += 1.5; const b = Math.hypot(K.vx, K.vz) > 1 ? roomAnchor(r, soon, null).clone() : null;
  const seen = (y, up, d) => seeSeen(a, r, y, S.pitch + up, d), held = K.to ?? S.yaw, mine = price(r, a, b, held, K.up, wish, now), all = [];
  if (!seen(held, K.up, mine[1])) mine[0] += COST.hid;
  // (a fixed view looks along the walls of its room, the way of the longest first)
  // (in a passage narrower than CAM_ROOMY there are two views, its two ends: any other looks at a wall)
  const q = r.box, w = q[3] - q[0], l = q[5] - q[2], rail = K.rail = Math.min(w, l) < CAM_ROOMY && Math.max(w, l) > CAM_ROOMY;
  // (and it keeps the end it has while there is room: turning round in there is a view of the stone)
  const keep = rail && mine[2] > CAM_MIN ? COST.room : L.keep;
  const n = rail ? 0 : L.sides ?? VIEWS, y0 = L.sides ? 0 : held, axes = rail ? 2 : L.sides ? 0 : 4, a0 = rail && w > l ? Math.PI / 2 : 0;
  // (and always along the walls: every room is square to the world, and in a stair 3 wide no slanted view goes further than 3)
  for (let k = 0; k < n + axes; k++) for (const up of RISES) { if (S.pitch + up > CAM_TOP || (up && S.pitch + up < 0.03)) continue; const yaw = k < n ? y0 + (k * 2 * Math.PI) / n : a0 + ((k - n) * 2 * Math.PI) / axes, [c, d] = price(r, a, b, yaw, up, wish, now); if (c < mine[0] - keep) all.push([c, yaw, up, d]); }
  all.sort((p, q) => p[0] - q[0]);
  // (the rays that tell whether you are seen are the dear part: only the best few are asked)
  let best = null; for (const v of all.slice(0, 6)) { if (best && best[0] <= v[0]) break; if (!seen(v[1], v[2], v[3])) v[0] += COST.hid; if (v[0] < mine[0] - keep && (!best || v[0] < best[0])) best = v; }
  K.short = mine[2] < CAM_MIN; if (!best) return;
  K.up = best[2]; if (Math.abs(ang(best[1] - held)) < 0.01) return;
  K.to = now + ang(best[1] - now);
}

function follow(dt) {
  const P = player.position, step = Math.hypot(P.x - K.px, P.z - K.pz), fresh = simT - K.at > dt + 1e-6 || step > CAM_HOP;
  const e = fresh || dt <= 0 ? 0 : 1 - Math.exp(-dt * 12), sp = (k, now, was) => { K[k] = e ? K[k] + ((now - was) / dt - K[k]) * e : 0; };
  sp("vx", P.x, K.px); sp("vz", P.z, K.pz); K.at = simT; K.px = P.x; K.pz = P.z;
  const r = CAM.b?.cam;
  if (!r || r.gates.some((g) => g === CAM.g && !r.swing) || S.follow || S.st || S.tp || S.intro || ZCAM.ph || CAM.door || CAM.pass) {
    TIGHT.rise *= Math.exp(-dt * SEE_EASE); K.up = 0; K.to = null; K.v = 0; K.h = null; K.tx = P.x; K.tz = P.z; K.yaw = S.yaw; K.hand = null; return false;
  }
  if (CAM.cutAt === simT || fresh) { K.to = null; K.v = 0; K.h = null; K.tx = P.x; K.tz = P.z; K.yaw = S.yaw; K.next = 0; K.short = K.rail = K.out = false; }
  // your hand: it keeps the view until you have walked CAM_ROOMY on
  if (K.yaw !== null && S.yaw !== K.yaw) { K.hand = [P.x, P.z]; K.to = null; K.v = 0; }
  if (K.hand && Math.hypot(P.x - K.hand[0], P.z - K.hand[1]) > CAM_ROOMY) K.hand = null;
  // the way you walk, from a point dragged behind you: a step aside is no way, nor for the calm one a turn in a small room
  const dx = P.x - K.tx, dz = P.z - K.tz, d = Math.hypot(dx, dz); if (d > K.look.arm) { K.tx = P.x - (dx / d) * K.look.arm; K.tz = P.z - (dz / d) * K.look.arm; K.h = Math.atan2(dx, dz); }
  // on your way out by a door, straight behind you, as the street's camera will be: from CAM_ROOMY before it (0.6 s of walk, a half turn at SWING_TURN)
  const g = CAM.b.leaf ? r.gates[0] : null, u = g ? gateU(g, P) : -99, out = g && u > -CAM_ROOMY && gateV(g, P) < CAM_JAMB && (g.ax ? K.vz : K.vx) * g.sg > 1; K.out = out || (u > -CAM_GAP && K.out);
  if (K.out && !K.hand) { K.to = S.yaw + ang(CAM.b.yaw + Math.PI - S.yaw); K.up = 0; }
  else if (!K.hand && simT >= K.next) { K.next = simT + (K.short ? SEE_EVERY / 4 : SEE_EVERY); search(r, S.yaw); }
  TIGHT.rise += (K.up - TIGHT.rise) * (1 - Math.exp(-dt * SEE_EASE));
  if (K.to !== null) {
    // always the shortest way from where it is; one that is on its way keeps its side unless the other is shorter by more than a step
    let a = ang(K.to - S.yaw); if (K.v > 0 && a * K.dir < 0 && Math.abs(a) > Math.PI - ROOM_TURN) a += K.dir * 2 * Math.PI; K.dir = Math.sign(a);
    // (a turn chosen at ease goes at one and a half times rule 8's pace: it is made once, not at each bend; short of room, as fast as the picture may swing)
    const m = Math.abs(a), rate = K.short || K.rail || K.out ? SWING_TURN : SEEP.rate * 1.5; K.v = Math.min(rate, K.v + (rate * dt) / SEE_RAMP);
    const s = m < 0.005 ? a : Math.sign(a) * Math.min(m, Math.min(K.v, (rate > SWING_TURN - 1 ? 3 : 1) * SEE_EASE * m + 0.05) * dt);
    S.yaw += s; S.cy += s; RF.sum += s; RF.room += s; SEE.sum += s; if (SEE.yaw != null) SEE.yaw += s; if (m < 0.005) { K.to = null; K.v = 0; }
  }
  RF.yaw = K.yaw = S.yaw; RF.to = null; return true;
}

export function install(variant) {
  TIGHT.short = true; if (variant === "courte") return; // (the usual camera, less its long way round)
  K.look = LOOKS[variant] ?? LOOKS.calme;
  Object.assign(TIGHT, { on: true, follow, busy: camGliding, hand: () => K.hand !== null, rail: () => K.rail, floor: overFloor, beside,
    // the reach of a room is measured on its floor: seen from higher the same place is further away
    wish: (r, wish) => wish / Math.cos(Math.min(1.2, roomPitch(S.pitch + TIGHT.rise))) });
}
