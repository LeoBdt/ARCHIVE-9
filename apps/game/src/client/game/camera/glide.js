import { T } from "../engine/boot.js";
import { GC, S, cam, nearSolids, simT } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { hk } from "../ui/pointing.js";
import { ZCAM } from "../emotes/zone-camera.js";
import { inBox } from "../actors/physics.js";
import { CAM, CAM_GAP, CAM_HOP, CAM_MIN, CAM_TALL, CAM_THICK, GHOSTS, OCC, camDir, camWish } from "./camera.js";
import { CAM_JAMB, CAM_PASS, CAM_ROOMY, CAM_THRESH, ROOM_TURN, SWING_FOLLOW, THIN_GAP, gateU, roomAnchor, roomFree, roomLim, roomOf, roomPitch } from "./camera-rooms.js";
import { TIGHT } from "./tight-hook.js";
import { SEE, SEE_EASE, SEE_RAMP } from "./see-player-base.js";
import { SEEP, seeAng } from "./see-player.js";
import { camTarget, curLook } from "../engine/loop.js";

/* ---------- rule 10: in a room the camera comes behind the way you walk (roomFollow) · rule 4 made soft: a door's cut is a short glide (camGlide) ----------
   RULE 10. In a room the camera was only behind you on the way in: turned towards a « poste » beside the door or behind you, you walked out of
   the picture's depth and the camera stayed. Now, once you have walked RF_ARM in one way, it turns round you until it is behind that way
   (what you walk to is ahead, in the picture), at the speed of rule 8's turn (SEEP.rate, eased in and out), and finishes the turn if you stop.
   - It is a turn of the yaw you asked (S.yaw), like a hand's: the room's own rules (87-rooms.js) keep the camera in the room's air on the way
     (it slides along a wall, comes closer) exactly as they do under your hand.
   - The keys you hold keep the way you were going in the world (camWalk leaves this turn out, as it does a cut): you walk straight to what you
     aimed at while the camera swings behind you; you do not walk in a circle.
   - Not under RF_MIN off your back (15°: « behind me », DT_ASKEW). Your hand wins: a drag stops it, and it waits as rule 8 does (2 × SEEP.wait).
   - Rule 8 wins: while it turns, and after it has turned, this rule waits for you to walk another way (no ping-pong between the two).
   #camnofollow: without it, to compare.
   THE GLIDE. Walked through a hall's door, the camera of the other side was taken in one frame (camCut). It now goes there in CAM_GLIDE seconds,
   begun on the very frame of the old cut (nothing is delayed): down and in line with the doorway first, then through it, under the lintel.
   Only where that way is free air (glideFree, every point of it: the doorway's hole, no wall, no floor, no other building); else round the building or over it (88-glide-sweep.js); no way at all: the cut.
   #camcutin: the cut everywhere, to compare. #glidestat: body[data-glide] = how many thresholds glided / cut, the largest step of the camera in a frame. */
// RF_ARM: your own width and a step (CAM_JAMB): less is a step aside, not a way
export let RF;
let RF_ARM;
const RF_MIN = 0.26;
// where behind you the camera has room. Straight behind if that leaves CAM_MIN (a door's wall at your back as you walk in: it stays behind you).
// With a wall right behind (the top of the keep's stair, where you turn your back to the east wall to walk onto the floor: it stood 2.5 m
// over your head, against that wall), the nearest turn aside that leaves CAM_ROOMY, kept until straight behind leaves as much: there it looks
// at the floor you walk onto, from over the hall. None within a quarter turn: straight behind, the room's rules do what they can.
function rfBehind(back, ref) {
  const R = RF, r = CAM.b.cam, a = roomAnchor(r, camTarget, null), wish = camWish(), p = roomPitch(S.pitch), room = (y, want) => roomLim(r, a, camDir(y, p), want, null);
  const lo = Math.min(wish, CAM_MIN) - 0.01, hi = Math.min(wish, CAM_ROOMY) - 0.01, got = room(back, hi + 0.01);
  if (got >= hi || (got >= lo && !R.side)) { R.side = 0; return back; }
  let best = null;
  for (let k = 1; k * ROOM_TURN <= Math.PI / 2 + 1e-6; k++) { for (const sg of [1, -1]) { const y = back + sg * k * ROOM_TURN; if (room(y, hi + 0.01) >= hi && (best === null || seeAng(y, ref) < seeAng(best, ref))) { best = y; R.side = sg; } } if (best !== null) break; }
  if (best === null) { R.side = 0; return back; }
  return best;
}
export function roomFollow(dt) {
  if (TIGHT.follow?.(dt)) return;
  const R = RF, P = player.position, fresh = simT - R.at > dt + 1e-6, step = Math.hypot(P.x - R.px, P.z - R.pz); R.at = simT; R.px = P.x; R.pz = P.z;
  // your hand: any change of the yaw that is not this turn's own
  if (R.yaw !== null && S.yaw !== R.yaw) { R.hand = simT; R.to = null; R.v = 0; R.room = 0; }
  if (!R.on || fresh || step > CAM_HOP || !CAM.b || (CAM.g && !CAM.b.cam.swing) || CAM.door || CAM.pass || CAM.cutAt === simT || SEE.own || S.follow || S.st || S.tp || S.intro || ZCAM.ph) {
    if (SEE.own && R.h !== null) R.bh = R.h; else if (!CAM.b) R.bh = null;
    R.to = null; R.v = 0; R.tx = P.x; R.tz = P.z; R.h = null; R.side = 0; R.yaw = S.yaw; return;
  }
  // the way you walk: from a point dragged RF_ARM behind you (a step back, a turn on the spot give no way until you are RF_ARM further)
  // (a room may ask for a longer way before the camera turns, b.rfArm: the shop, where you step round a stand every two metres, 46-zz-shop.js)
  const ARM = CAM.b.rfArm ?? (CAM.b.cam.swing ? 1 : RF_ARM), dx = P.x - R.tx, dz = P.z - R.tz, d = Math.hypot(dx, dz); if (d > ARM) { R.tx = P.x - (dx / d) * ARM; R.tz = P.z - (dz / d) * ARM; }
  R.h = d >= ARM - 1e-3 ? Math.atan2(dx, dz) : null;
  if (R.bh !== null && R.h !== null && seeAng(R.h, R.bh) > 0.5) R.bh = null;
  if (R.h !== null && step > 1e-4 && R.bh === null && simT - R.hand >= 2 * SEEP.wait) {
    // (the nearest way round; a turn on its way keeps its side)
    const ref = R.to ?? S.yaw, a = rfBehind(R.h + Math.PI, ref) - ref; let to = ref + Math.atan2(Math.sin(a), Math.cos(a));
    // (counted from where it was going, not from where it is: a bend taken before the last turn is over sent it round by the long way. The 15 degrees: a half turn does not change sides)
    if (TIGHT.short && Math.abs(to - S.yaw) > Math.PI + RF_MIN) to -= Math.sign(to - S.yaw) * 2 * Math.PI;
    if (R.to !== null || Math.abs(to - S.yaw) > RF_MIN) { if (R.to === null) R.turns++; R.to = to; }
  }
  if (R.to !== null) {
    const a = R.to - S.yaw, m = Math.abs(a), rate = CAM.b.cam.swing ? SWING_FOLLOW : SEEP.rate; R.v = Math.min(rate, R.v + (rate * dt) / SEE_RAMP);
    const s = m < 0.005 ? a : Math.sign(a) * Math.min(m, Math.min(R.v, SEE_EASE * m + 0.05) * dt);
    // (the eased yaw turns with it: the camera is not behind this turn; the tests read the camera's own turns in SEE.sum; rule 8 must not take it for a hand)
    S.yaw += s; S.cy += s; R.sum += s; R.room += s; SEE.sum += s; if (SEE.yaw != null) SEE.yaw += s; if (m < 0.005) { R.to = null; R.v = 0; }
  }
  R.yaw = S.yaw;
}

// CAM_GLIDE: the time the camera already takes through the crypt's doorway (CAM_PASS, 0.5 s): from 27 m out that is 1.3 m a frame at most, against 27 m in one.
// GLIDE_GAP: what the way keeps from the doorway's jambs and lintel (the hole is 3 by 2.6: with CAM_GAP on each side the camera 2.5 m behind you, 2.5 m up, never fits)
// GLIDE_JAMB: an open leaf stands 0.36 m into the doorway (3 m swung 1.45 rad) and is 0.2 thick: the way keeps clear of it, and THIN_GAP
// GLIDE_FAST: an eased move is 1.5 times its even pace at its fastest; twice is allowed. GLIDE_STEP: what a run moves the camera in 0.1 s (15 m a second), allowed whatever the way's length
export let CAM_GLIDE;
export const GLIDE_GAP = 0.3;
const GLIDE_JAMB = 0.75;
export const GLIDE_FAST = 2;
export const GLIDE_STEP = 1.5;
let GLIDE_OUT;
export let GLIDE;
export let camGliding = () => GLIDE.on; const GLIDE_P = { x: 0, y: 0, z: 0 };
// called by camCut before it moves anything: a threshold walked through (not a key, not the map, not a follow)
export function camGlideStart(b, was) {
  // rule 10's turn stays in the room: walked out, the yaw is the one you had (the camera behind you on the way out would stand behind the hall
  // you leave: hidden, then rule 8's turn; measured on the spells tower, camtest « narrow towers »)
  if (!GLIDE_OUT && was && RF.room && S.yaw === RF.yaw && !S.tp && !S.st && !S.follow) { const s = RF.room; S.yaw -= s; RF.sum -= s; SEE.sum -= s; if (SEE.yaw != null) SEE.yaw -= s; RF.yaw = S.yaw; }
  RF.room = 0;
  const G = GLIDE, h = b?.leaf && !was ? b : was?.leaf && !b ? was : null; G.on = false;
  if (!h || CAM.cutAt === simT || S.tp || S.follow || S.st || S.intro || !roomOf(h)?.gates[0]) return;
  // (28/12: the way out glides too, behind you, 88-glide-sweep.js; #camoutold: the cut it was)
  G.mark = simT; G.was = h === b; G.glided = false; if (G.off || (h !== b && !GLIDE_OUT)) return;
  // (someone who stopped in the doorway, CAM_LINGER: the way in would brush past him: the cut)
  if (h === b && gateU(roomOf(h).gates[0], player.position) > -CAM_THRESH + 0.3) { G.cuts++; return; }
  G.on = true; G.fresh = true; G.t0 = simT; G.A.copy(cam.position);
  // (#glidestat: how far off the door's axis the camera stood, seen from the doorway: 0 = behind you, 1 = up to 60° aside, 2 = further)
  if (G.stat) { const g = roomOf(h).gates[0], c = cam.position, u = ((g.ax ? c.z : c.x) - g.in) * g.sg - g.depth, v = Math.abs((g.ax ? c.x : c.z) - (g.a0 + g.a1) / 2), a = Math.atan2(v, u); G.k = a < 0.35 ? 0 : a < 1.05 ? 1 : 2; G.by[G.k][0]++; } G.L.copy(curLook); G.b = h; G.inw = h === b;
}
// may the camera be there on its way through that building's door
export function glideFree(h, g, x, y, z, keep) {
  if (y < Math.max(0, groundAt(x, z)) + GLIDE_GAP) return false;
  const u = ((g.ax ? z : x) - g.in) * g.sg, v = g.ax ? x : z;
  // never nearer to you than its two ends are (it does not brush past you: 2.2 m, a little over where you fill the picture, DT_NEAR)
  if (Math.hypot(x - camTarget.x, y - camTarget.y, z - camTarget.z) < keep) return false;
  // from 2 m before the door on, nothing drawn either (the leaf as it stands, a shelf by the door, a lamp): THIN_GAP from each
  // (outside, before the door itself: along the wall, a roof's edge 14 m aside is the open's affair)
  if (u < g.depth + CAM_GAP + 2 && (u <= g.depth || (v > g.a0 - 2 && v < g.a1 + 2))) {
    GLIDE_P.x = x; GLIDE_P.y = y; GLIDE_P.z = z;
    // (the leaf as it is turned now: a board from its hinge, not the box around it)
    { const L = h.leaf, a = GLIDE.leaf ?? L.g.rotation.y, ex = Math.cos(a), ez = -Math.sin(a), t = Math.min(L.DW, Math.max(0, (x - L.hx) * ex + (z - L.hz) * ez)); if (y < L.DH + GLIDE_GAP && Math.hypot(x - L.hx - ex * t, z - L.hz - ez * t) < GLIDE_GAP) return false; }
    const k = (Math.floor(x / GC) + 512) * 1024 + Math.floor(z / GC) + 512;
    for (const L of [OCC.grid.get(k), OCC.live.grid.get(k)]) if (L) for (const e of L) if (inBox(e.q, GLIDE_P, THIN_GAP)) return false;
  }
  if (x > h.x0 - GLIDE_GAP && x < h.x0 + h.w + GLIDE_GAP && z > h.z0 - GLIDE_GAP && z < h.z0 + h.d + GLIDE_GAP && y < h.h + (h.roofH ?? 2) + GLIDE_GAP) {
    // in the wall, and CAM_GAP on each side of it: the doorway's hole only; further in: the room's air
    if (u > -GLIDE_GAP) return v > g.a0 + GLIDE_GAP && v < g.a1 - GLIDE_GAP && y < g.y1 - GLIDE_GAP;
    // (just inside, before the doorway: the room's camera stands CAM_GAP from the wall, the way reaches it from GLIDE_GAP)
    if (u > -CAM_GAP - 0.01) { const q = g.r.box; return v > q[g.ax ? 0 : 2] + CAM_GAP - 0.01 && v < q[g.ax ? 3 : 5] - CAM_GAP + 0.01 && y < q[4] - CAM_GAP; }
    return roomFree(g.r, x, y, z, null);
  }
  for (const o of buildings) if (o !== h && o.group && !o.airy && !o.cam?.under) { const q = (o.camBox ??= [o.x0, 0, o.z0, o.x0 + o.w, o.h + (o.roofH ?? 2), o.z0 + o.d]); if (x > q[0] - GLIDE_GAP && x < q[3] + GLIDE_GAP && z > q[2] - GLIDE_GAP && z < q[5] + GLIDE_GAP && y < q[4] + GLIDE_GAP) return false; }
  for (const q of nearSolids(x, z)) if (q[4] - q[1] >= CAM_TALL && Math.min(q[3] - q[0], q[5] - q[2]) >= CAM_THICK && x > q[0] - GLIDE_GAP && x < q[3] + GLIDE_GAP && y > q[1] - GLIDE_GAP && y < q[4] + GLIDE_GAP && z > q[2] - GLIDE_GAP && z < q[5] + GLIDE_GAP) return false;
  return true;
}
// the way, from the camera outside (O, w = 0) to the camera inside (I, w = 1): its height and its place across the door are those of the inside
// early (1 - (1 - w)²), its way in comes late (w²); in the doorway it is under the lintel whatever the two ends ask
export function glideAt(g, O, I, w, out) {
  const e1 = 1 - (1 - w) ** 2, e2 = w * w, uO = ((g.ax ? O.z : O.x) - g.in) * g.sg, uI = ((g.ax ? I.z : I.x) - g.in) * g.sg, vO = g.ax ? O.x : O.z, vI = g.ax ? I.x : I.z, mid = (g.a0 + g.a1) / 2, half = Math.max(0, (g.a1 - g.a0) / 2 - GLIDE_JAMB);
  const u = uO + (uI - uO) * e2, lid = g.y1 - GLIDE_GAP - 0.05;
  // how much the doorway holds the camera there: whole in the wall, none 2 m before it and none where the room's camera stands (let go all the
  // way from the wall to there, GLIDE.wide: let go within CAM_GAP of the wall, the camera stepped 1.5 m aside in a frame, roomtest « jit, enter »;
  // where that slant is not free air, a shelf by the door, it lets go within CAM_GAP as before)
  const k = u > g.depth + CAM_GAP ? Math.max(0, 1 - (u - g.depth - CAM_GAP) / 2) : u < -GLIDE_GAP ? Math.max(0, 1 + (u + GLIDE_GAP) / (GLIDE.wide ? Math.max(CAM_GAP - GLIDE_GAP, -uI - GLIDE_GAP) : CAM_GAP - GLIDE_GAP)) : 1, k0 = Math.min(1, w / 0.3), hold = k * k * (3 - 2 * k) * k0 * k0 * (3 - 2 * k0); // (k0: it starts where the camera is, even against the wall)
  let v = vO + (vI - vO) * e1, y = O.y + (I.y - O.y) * e1; v += (Math.min(mid + half, Math.max(mid - half, v)) - v) * hold; y += (Math.min(lid, y) - y) * hold;
  return out.set(g.ax ? v : g.in + u * g.sg, y, g.ax ? g.in + u * g.sg : v);
}
// called by camGlide (glide-sweep.js) once the camera's place is known (pos, look): while a straight glide is on, it is on its way there
export function straightGlide(pos, look, dt) {
  const G = GLIDE;
  if (G.on) {
    const g = roomOf(G.b).gates[0], t = Math.min(1, (simT - G.t0 + dt) / CAM_GLIDE), s = t * t * (3 - 2 * t), O = G.inw ? G.A : pos, I = G.inw ? pos : G.A;
    const keep = Math.min(2.2, O.distanceTo(camTarget), I.distanceTo(camTarget)) - 0.05;
    if (CAM.cutAt !== G.t0 || S.st || S.tp || S.follow || S.intro) { G.on = false; G.glided = false; }
    else {
      if (G.fresh) {
        // every frame of it (at 60 a second) in free air, and none that moves the camera more than GLIDE_FAST of an even pace: a way that swings round a wall's corner is no glide
        G.fresh = false; let ok = true; const N = Math.round(CAM_GLIDE * 60), most = (G.most = Math.max(GLIDE_STEP, (GLIDE_FAST * O.distanceTo(I)) / N)); G.Q.copy(O); G.last.copy(G.A); G.lpl.copy(player.position);
        for (const wide of [true, false]) { G.wide = wide; ok = true; G.Q.copy(O); for (let i = 1; i < N && ok; i++) { const tt = i / N; glideAt(g, O, I, tt * tt * (3 - 2 * tt), G.P); ok = glideFree(G.b, g, G.P.x, G.P.y, G.P.z, keep) && G.P.distanceTo(G.Q) <= most; G.Q.copy(G.P); } if (ok) break; } if (ok) { G.n++; G.glided = true; if (G.stat) G.by[G.k][1]++; } else { G.on = false; G.cuts++; } }
      if (G.on) {
        // (past its time only while the last step to its end is still too long: you turned aside meanwhile; a quarter of a second more at most)
        if (t < 1) { glideAt(g, O, I, G.inw ? s : 1 - s, G.P); if (G.wide && !glideFree(G.b, g, G.P.x, G.P.y, G.P.z, keep)) { G.wide = false; glideAt(g, O, I, G.inw ? s : 1 - s, G.P); } } else G.P.copy(pos);
        // the far end moves with you. No frame moves the camera more than the pace found on the first one (and what you walked): it catches up on the next
        const far = G.P.distanceTo(G.last), most = (G.most * 60) * dt + player.position.distanceTo(G.lpl), late = simT - G.t0 > CAM_GLIDE + 0.25;
        if (far > most && !late) { G.Q.copy(G.last).lerp(G.P, most / far); if (glideFree(G.b, g, G.Q.x, G.Q.y, G.Q.z, keep)) G.P.copy(G.Q); }
        // (if the way closes meanwhile, the rest is the cut)
        if (t < 1 && !glideFree(G.b, g, G.P.x, G.P.y, G.P.z, keep)) { G.on = false; G.broke++; G.glided = false; if (G.stat) G.by[G.k][1]--; }
        else if (t >= 1 && (late || G.P.distanceTo(pos) < 0.01)) G.on = false;
        else { pos.copy(G.P); look.copy(G.L.lerp(look, s)); G.last.copy(G.P); G.lpl.copy(player.position); GHOSTS.since = simT; /* (no silhouette for the half second the wall is in between) */ }
      }
    }
  }
  // #glidestat: the largest step of the camera in a frame, less what you walked, in the CAM_GLIDE after a threshold
  if (G.stat) {
    const m = pos.distanceTo(G.lc) - player.position.distanceTo(G.lp); G.lc.copy(pos); G.lp.copy(player.position);
    const k = !G.was ? "stepOut" : G.glided ? "stepGlide" : "stepCut";
    if (simT - G.mark <= CAM_GLIDE + 0.25 + 1e-6 && m > (G[k] ?? 0)) { G[k] = m; document.body.dataset.glide = `ways in: glided ${G.n}, cut ${G.cuts}, broke ${G.broke} | largest step in a frame: glided ${(G.stepGlide ?? 0).toFixed(2)} m, cut ${(G.stepCut ?? 0).toFixed(2)} m, way out ${(G.stepOut ?? 0).toFixed(2)} m | walked in with the camera behind: ${G.by[0][1]} glided of ${G.by[0][0]}, up to 60° aside: ${G.by[1][1]} of ${G.by[1][0]}, further: ${G.by[2][1]} of ${G.by[2][0]}`; }
  }
}

// Assigned from other files.
export const set_camGliding = (v) => (camGliding = v);


export function init() {
/* ---------- rule 10: in a room the camera comes behind the way you walk (roomFollow) · rule 4 made soft: a door's cut is a short glide (camGlide) ----------
   RULE 10. In a room the camera was only behind you on the way in: turned towards a « poste » beside the door or behind you, you walked out of
   the picture's depth and the camera stayed. Now, once you have walked RF_ARM in one way, it turns round you until it is behind that way
   (what you walk to is ahead, in the picture), at the speed of rule 8's turn (SEEP.rate, eased in and out), and finishes the turn if you stop.
   - It is a turn of the yaw you asked (S.yaw), like a hand's: the room's own rules (87-rooms.js) keep the camera in the room's air on the way
     (it slides along a wall, comes closer) exactly as they do under your hand.
   - The keys you hold keep the way you were going in the world (camWalk leaves this turn out, as it does a cut): you walk straight to what you
     aimed at while the camera swings behind you; you do not walk in a circle.
   - Not under RF_MIN off your back (15°: « behind me », DT_ASKEW). Your hand wins: a drag stops it, and it waits as rule 8 does (2 × SEEP.wait).
   - Rule 8 wins: while it turns, and after it has turned, this rule waits for you to walk another way (no ping-pong between the two).
   #camnofollow: without it, to compare.
   THE GLIDE. Walked through a hall's door, the camera of the other side was taken in one frame (camCut). It now goes there in CAM_GLIDE seconds,
   begun on the very frame of the old cut (nothing is delayed): down and in line with the doorway first, then through it, under the lintel.
   Only where that way is free air (glideFree, every point of it: the doorway's hole, no wall, no floor, no other building); else round the building or over it (88-glide-sweep.js); no way at all: the cut.
   #camcutin: the cut everywhere, to compare. #glidestat: body[data-glide] = how many thresholds glided / cut, the largest step of the camera in a frame. */
// RF_ARM: your own width and a step (CAM_JAMB): less is a step aside, not a way
RF = { on: !hk("camnofollow"), tx: 0, tz: 0, px: 0, pz: 0, at: -9, h: null, bh: null, side: 0, to: null, v: 0, sum: 0, yaw: null, hand: -9, turns: 0, room: 0 };
RF_ARM = CAM_JAMB;

// CAM_GLIDE: the time the camera already takes through the crypt's doorway (CAM_PASS, 0.5 s): from 27 m out that is 1.3 m a frame at most, against 27 m in one.
// GLIDE_GAP: what the way keeps from the doorway's jambs and lintel (the hole is 3 by 2.6: with CAM_GAP on each side the camera 2.5 m behind you, 2.5 m up, never fits)
// GLIDE_JAMB: an open leaf stands 0.36 m into the doorway (3 m swung 1.45 rad) and is 0.2 thick: the way keeps clear of it, and THIN_GAP
// GLIDE_FAST: an eased move is 1.5 times its even pace at its fastest; twice is allowed. GLIDE_STEP: what a run moves the camera in 0.1 s (15 m a second), allowed whatever the way's length
CAM_GLIDE = CAM_PASS;
GLIDE_OUT = !hk("camoutold");
GLIDE = { on: false, off: hk("camcutin"), stat: hk("glidestat"), t0: 0, A: new T.Vector3(), L: new T.Vector3(), P: new T.Vector3(), Q: new T.Vector3(), last: new T.Vector3(), lpl: new T.Vector3(), most: 1.5, b: null, inw: true, n: 0, cuts: 0, broke: 0, stepIn: 0, stepOut: 0, lc: new T.Vector3(), lp: new T.Vector3(), mark: -9, was: true, k: 0, by: [[0, 0], [0, 0], [0, 0]] };
}
