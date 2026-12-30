import { S, hv, simT } from "../engine/three-setup.js";
import { player } from "../actors/people.js";
import { hk } from "../ui/pointing.js";
import { CHOICES, OPT } from "../ui/options.js";
import { ZCAM } from "../emotes/zone-camera.js";
import { inBox } from "../actors/physics.js";
import { CAM, CAM_BACK, CAM_EASY, CAM_GAP, CAM_MIN, CAM_OVER, CAM_TIGHT, CAM_TOP, CAM_ZOOM, GHOSTS, GHOST_OFF, GHOST_ON, boxAsk, camBlockers, camDir, camFloor, camOver, camSeen, clearDist, occluded, spanT } from "./camera.js";
import { CAM_JAMB, ROOM_BACK, ROOM_TURN, edgeRise, roomLim, roomPitch, roomRay, stairTurn, thinLim } from "./camera-rooms.js";
import { SEE, SEE_EASE, SEE_EVERY, SEE_LIFTS, SEE_RAMP, SEE_WAIT, seeBetween } from "./see-player-base.js";
import { camGliding } from "./glide.js";

/* ---------- rule 8: most of you hidden for a moment, the camera goes round you to where it sees you (camSee, seeRoom, seeOrbit) ----------
   When: most of you hidden (the silhouette's own count: GHOST_ON of the 5 points of your body, until GHOST_OFF or fewer) for SEEP.wait seconds
   without a break. In the open, by a big thing that stands wholly between you and the camera (seeBetween: a building, a rampart, a wall; a post,
   a trunk, a tree's crown never ask for it). In a room, by anything (a press, a pillar, a storey).
   What: it turns round you, never a cut. The view it goes to is the nearest one (in turn; a small lift, CAM_OVERLIFT at most, costs as in camFix)
     - that it can reach without leaving the air it is in: turn by turn the stretch of free air it stands in must go on (seeAir: never in a
       big thing, never through one; where the air narrows it comes closer while it turns, and goes back out after);
     - where rule 2 (rule 3 in a room) will keep it: the place is worked out with what those rules use (the same boxes, the same gap), and they
       must ask for no turn of their own there (CAM_EASY of room in the open, CAM_MIN in a room);
     - from where GHOST_OFF points of you at most are hidden (the silhouette's own rays).
   At the distance you chose first, all the way round; nearer only if no such view exists. With none: it stays (your silhouette shows).
   While it turns the camera is rule 8's own (seeOrbit): it moves SEE_LIN × dt at most in a frame, turn and distance together.
   The turn is yours afterwards: it is the yaw you asked (S.yaw), nothing is given back, the keys follow it whole (camWalk).
   No loop: nothing begins while you are seen; a view it left is not gone back to while you stand there (SEE_NEAR); a search that found
   nothing is not made again until you move or turn. The hand wins: a drag stops it where it is (a change of the pitch gives its lift back), and it waits 2 × SEEP.wait after the last.
   #seewait=s, #seeturn=rad/s: the two settings below. */
// SEE_SCREEN: the turn's speed. What is on the screen must stay readable while it turns: one screen's width a second (50° high at 16:9 is 79° wide,
//   1.4 rad); a quarter turn takes 1.4 s with its eases. « Lente » half of it, « Vive » one and a half.
// SEEP.wait: SEE_QUICK, below. « Moyenne » half of SEE_WAIT (3 m of walk: a gate's pier), « Longue » SEE_WAIT (the time to walk past CAM_EASY of wall, 87-see.js: what it was until 25/12).
// SEE_LIN = the turn's speed × CAM_ZOOM: at the zoom you start with (CAM_ZOOM) the turn alone moves the camera that fast; zoomed out further it turns slower, so the bound holds.
// SEE_NEAR: you « stand there » within your own width and a step (CAM_JAMB). SEE_SLIT: free air narrower than this is no place for a camera (a near plane and CAM_GAP on both sides).
const SEE_SCREEN = 1.4;
let SEE_NEAR;
const SEE_SLIT = 0.5;
export let SEE_STEPS;
const SEE_FLAT = [0];
// SEE_QUICK (25/12, « trop long à s'enclencher »): a third of SEE_WAIT, 0.25 s: the search's own cadence (SEE_EVERY) and twice the silhouette's wait (GHOST_WAIT).
// Measured on the build of 25/12 at 0.75 / 0.5 / 0.375 / 0.25 / 0.15 s: standing still (seetest, 24 places) 0 turn after the first and 0 jump at every value;
// walking (camtest « seen », « behind », « the gate », « around ») 11 / 9 / 10 / 8 / 12 turns: no more turns down to 0.25, at 0.15 the gate's piers begin to ask for some (3 → 5 on that walk).
// (a new key: the old one, seeWait, is saved at 0.75 in the browsers that opened Options)
let SEE_QUICK;
export const SEEP = { get wait() { return +(hv("seewait") ?? OPT.seeDelay) || SEE_QUICK; }, get rate() { return +(hv("seeturn") ?? OPT.seeTurn) || SEE_SCREEN; } };
// #seelog: what it decided, when and where (body[data-seelog], written by 97-seetest.js)
const seeLog = (w) => SEE.log?.push(`${simT.toFixed(2)} ${player.position.x.toFixed(1)},${player.position.z.toFixed(1)} yaw ${(S.cy + CAM.turn).toFixed(2)} d ${CAM.was.toFixed(1)} ${w}`);
export const seeAng = (a, b) => { const d = a - b; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
// the free air along a ray from o (you; in a room, the room's anchor): [from, to, from, to, …] out to the distance asked. What ends a stretch:
// the room's walls and floors, the rock, and every big thing (camBlockers) grown by CAM_GAP
export function seeAir(o, r, yaw, p, dist, over) {
  const ray = camDir(yaw, r ? roomPitch(p) : p), cuts = [], out = []; let max = dist, s = 0;
  if (r) max = roomRay(r, o, ray, dist, null); else if (Math.hypot(o.x, o.z) + dist > 160) max = clearDist(o, ...ray, dist, CAM_OVER, CAM_TIGHT);
  camSeen.clear();
  camBlockers(o, ray, 0, max, (q) => { if (camSeen.has(q)) return; camSeen.add(q); if (inBox(q, o, 0.05) || over?.has(q)) return; const sp = spanT(o, ray[0], ray[1], ray[2], q, CAM_GAP, max); if (sp) cuts.push(sp); }, !!r);
  cuts.sort((a, b) => a[0] - b[0]);
  // (a stretch beyond a thing begins 2 cm after it: rule 2 calls « beyond » what is more than 1 cm past, boxLimit)
  for (const [a, b] of cuts) { const from = s ? s + 0.02 : 0; if (a - from >= SEE_SLIT) out.push(from, a); s = Math.max(s, b); }
  { const from = s ? s + 0.02 : 0; if (max - from >= SEE_SLIT || (!s && max > 0)) out.push(from, max); }
  return out;
}
// the stretch that holds d, or the nearest one within tol (its index, -1 with none); SEE.gap: how far from d it is
function seePick(A, d, tol) {
  let best = -1, gap = 1e9;
  for (let i = 0; i < A.length; i += 2) { const m = d < A[i] ? A[i] - d : d > A[i + 1] ? d - A[i + 1] : 0; if (m < gap) { gap = m; best = i; } }
  SEE.gap = gap; return gap <= tol ? best : -1;
}
// would you be seen from there (the silhouette's own five rays)
export function seeSeen(o, r, yaw, p, d) {
  const ray = camDir(yaw, r ? roomPitch(p) : p), c = SEE.c.set(o.x + ray[0] * d, o.y + ray[1] * d, o.z + ray[2] * d), P = player.position, rx = Math.cos(yaw), rz = -Math.sin(yaw); let n = 0;
  if (!r && c.y < camFloor(c.x, c.z)) return false;
  for (const [h, s] of GHOSTS.pts) if (occluded(c, SEE.p.set(P.x + rx * s, P.y + h, P.z + rz * s)) && ++n > GHOST_OFF) return false;
  return true;
}
// where the room's own rules would keep a camera that arrives at d on that ray (-1: they would turn or rise it themselves: no place to go to)
function seeRest(o, r, yaw, pitch, dist, d) {
  if (!r) return d;
  const was = CAM.was, need = Math.min(dist, CAM_MIN) - 0.01, ray = camDir(yaw, roomPitch(pitch)); let out = -1; CAM.was = d;
  if (roomLim(r, o, ray, need + 0.01, null) >= need && (!r.slabs.length || (edgeRise(r, o, yaw, pitch, dist, null) === 0 && stairTurn(r, o, yaw, pitch, dist, null) === null))) out = roomLim(r, o, ray, dist, null);
  CAM.was = was; return out;
}
// the nearest view that sees you and can be reached: [1 at the whole distance / 2 nearer, cost, turn, lift, distance], or null.
// side: only that way round (a turn already on its way), and no nearer than minA (what it needs to stop).
// free: the way there is not asked for, only the place: the air on your side of everything
function seePlan(o, r, pitch, dist, side, minA, free = false) {
  const E = SEE, y0 = S.cy + CAM.turn, easy = Math.min(dist, r ? CAM_MIN : CAM_EASY) - 0.01, hop = ROOM_TURN * CAM_ZOOM, clampD = (d, lo, hi) => Math.min(hi, Math.max(lo, d));
  let best = null;
  for (const l of r ? SEE_FLAT : SEE_LIFTS) {
    const p = pitch + l; if (l && p > CAM_TOP) continue;
    const A0 = seeAir(o, r, y0, p, dist, null), i0 = free ? 0 : seePick(A0, E.dNow, 1); if (i0 < 0) continue;
    for (const sg of side ? [side] : [1, -1]) {
      let lo = A0[i0], hi = A0[i0 + 1], d = clampD(E.dNow, lo, hi), more = false;
      for (let k = sg > 0 || side ? 0 : 1; k <= SEE_STEPS; k++) {
        const a = sg * k * ROOM_TURN, cost = Math.abs(a) + l * 2.5;
        if (best && !more && best[0] === 1 && cost >= best[1]) break;
        if (free) { const A = seeAir(o, r, y0 + a, p, dist, null); if (!A.length || A[0] > 0) { more = false; continue; } lo = 0; hi = A[1]; d = Math.min(hi, dist); }
        else if (k) {
          // the air it is in must go on: the stretch that holds it, else the one that overlaps most what it had
          const A = seeAir(o, r, y0 + a, p, dist, null); let i = seePick(A, d, 0);
          if (i < 0) { let ov = 0; for (let j = 0; j < A.length; j += 2) { const w = Math.min(hi, A[j + 1]) - Math.max(lo, A[j]); if (w > ov) { ov = w; i = j; } } }
          if (i < 0) break; lo = A[i]; hi = A[i + 1]; d = clampD(d, lo, hi);
        }
        // (on its way it goes back out as it does in seeOrbit: `hop` a step at most)
        d += Math.min(hop, Math.min(hi, dist) - d);
        const tier = hi >= dist - 0.01 ? 1 : hi >= easy ? 2 : 0, was = more; more = false;
        if (!tier || (best && !was && (tier > best[0] || (tier === best[0] && cost >= best[1])))) continue;
        if (was && tier > best[0]) continue;
        if (Math.abs(a) < minA || E.bans.some((b) => seeAng(b[0], y0 + a) < ROOM_TURN * 0.75)) continue;
        const rest = seeRest(o, r, y0 + a, p, dist, Math.min(hi, dist)); if (rest < 0) continue;
        // (at the whole distance rule 2 looks over what stands under the camera: seen from that height)
        const up = !r && tier === 1 ? boxAsk(o, y0 + a, pitch, dist, dist) : 0;
        if (!seeSeen(o, r, y0 + a, Math.min(CAM_TOP, pitch + Math.max(l, up)), rest)) continue;
        // one step more when that is as good: so that your next step does not hide you again
        if (was) { best[2] = a; best[4] = rest; } else { best = [tier, cost, a, l, rest]; more = k > 0; }
      }
    }
  }
  return best;
}
function seeStop() { const E = SEE; E.own = false; E.to = null; E.v = 0; }
// once a frame, before the camera is placed: your hand, the wait, the search
function seeTick(o, r, pitch, dist, dt) {
  const E = SEE, cut = CAM.cutAt === simT, P = player.position;
  // the hand: any change of the yaw that is not this turn's own
  if (E.yaw !== null && S.yaw !== E.yaw) { if (E.own) seeLog("hand"); E.hand = simT; seeStop(); E.bans.length = 0; E.fail = null; }
  // (your hand on the pitch: the lift it had taken is given back, the pitch is yours)
  if (E.pit !== null && S.pitch !== E.pit && !cut) { E.hand = simT; E.liftTo = 0; } E.pit = S.pitch;
  // (not under a show's own camera, 85-emotes5-zonecam.js; not in a doorway)
  if (E.off || cut || CAM.door || camGliding() /* (on its way through a door you are behind its wall) */ || CAM.vol || CAM.g || S.follow || S.tp || S.st || S.intro || ZCAM.ph || (E.own && E.room !== r)) { E.since = null; seeStop(); E.liftTo = 0; if (cut || E.off) E.lift = 0; E.yaw = S.yaw; return; }
  const n = GHOSTS.n, hid = n >= GHOST_ON && (!!r || seeBetween(o)), yc = S.cy + CAM.turn, wait = SEEP.wait;
  if (hid) E.since ??= simT; else if (n <= GHOST_OFF || n >= GHOST_ON) E.since = null;
  const due = simT >= E.next && S.tr <= 0 && simT - E.hand >= 2 * wait;
  if (due && !E.own && E.since !== null && simT - E.since >= wait) {
    E.next = simT + SEE_EVERY; const F = E.fail;
    E.bans = E.bans.filter((b) => Math.hypot(b[1] - P.x, b[2] - P.z) < SEE_NEAR);
    if (!F || Math.hypot(F[1] - P.x, F[2] - P.z) > SEE_NEAR / 2 || Math.abs(F[0] - yc) > 0.01 || Math.abs(F[3] - dist) > 0.5 || Math.abs(F[4] - pitch) > 0.02) {
      E.dNow = CAM.was; const b = seePlan(o, r, pitch, dist, 0, 0); seeLog(b ? `plan tier ${b[0]} turn ${b[2].toFixed(2)} lift ${b[3]} to ${b[4].toFixed(1)}` : "plan: none");
      const c = null;
      if (c && (c[2] || c[3] > E.liftTo)) { const y0 = S.yaw; E.cuts++; E.bans.push([yc, P.x, P.z]); E.liftTo = c[3]; S.yaw = S.cy = yc + c[2]; E.sum += S.yaw - y0; CAM.turn = 0; CAM.cap = CAM.was = c[4]; CAM.free = c[4] >= dist - 0.01; CAM.cutAt = simT; E.since = null; }
      else if (!b) E.fail = [yc, P.x, P.z, dist, pitch];
      // (the place it is on its way back to already sees you: nothing to do, and nothing to look for again from here)
      else if (!b[2] && b[3] <= E.liftTo) E.fail = [yc, P.x, P.z, dist, pitch];
      else {
        E.turns++; E.bans.push([yc, P.x, P.z]); E.liftTo = b[3]; E.fail = null;
        if (b[2]) { E.own = true; E.room = r; E.to = yc + b[2]; E.dir = Math.sign(b[2]); E.d = CAM.was; E.cl = CAM.lift; E.v = 0; E.at[0] = P.x; E.at[1] = P.z; } else E.since = null;
      }
    }
  } else if (E.own && E.to !== null && simT >= E.next && Math.hypot(P.x - E.at[0], P.z - E.at[1]) > SEE_NEAR / 2) {
    // you walk on while it turns. Seen by now: it eases out where it is (what it needs to stop, no further: it does not chase a view it has).
    // Else where it goes is looked at again, the same way round, no nearer than that
    E.next = simT + SEE_EVERY; E.dNow = E.d; E.at[0] = P.x; E.at[1] = P.z; const stop = E.v / SEE_EASE;
    if (n <= GHOST_OFF) { if (Math.abs(E.to - yc) > stop) E.to = yc + E.dir * stop; seeLog("seen on the way: eases out"); }
    else { const b = seePlan(o, r, pitch, dist, E.dir, stop); if (b && b[2]) { E.to = yc + b[2]; E.liftTo = b[3]; } seeLog(b ? `again: turn ${b[2].toFixed(2)}` : "again: none, kept"); }
  } else if (due && !E.own && E.liftTo && E.since === null) {
    // the lift is given back once the view without it has been clear for as long as it took to ask for it
    E.next = simT + SEE_EVERY; if (!seeSeen(o, r, yc, pitch, CAM.was)) E.clear = null; else if (simT - (E.clear ??= simT) >= wait) { E.liftTo = 0; E.clear = null; }
  }
  E.lift += (E.liftTo - E.lift) * (1 - Math.exp(-dt * SEE_EASE)); if (!E.liftTo && E.lift < 0.002) E.lift = 0;
  E.yaw = S.yaw;
}
// in the open (camSolve)
export function camSee(t, pitch, dist, dt) {  seeTick(t, null, pitch, dist, dt); }
// in a room (roomSolve): the same, inside the room's air; what the room had added to your pitch goes back to nothing on the way
export function seeRoom(r, a, pitch, dist, dt) {

  seeTick(a, r, pitch, dist, dt); if (!SEE.own) return null;
  CAM.lift *= Math.exp(-dt * ROOM_BACK); if (Math.abs(CAM.lift) < 0.002) CAM.lift = 0; CAM.liftAt = simT;
  return seeOrbit(a, r, pitch, dist, dt, null);
}
// the camera on its way round you: one frame of it. Returns what camSolve returns, or null when it has nowhere to stand (the usual rules take it back).
// The turn eases in (SEE_RAMP) and out (SEE_EASE); the distance stays in the stretch of free air it was in (seeAir), as far out as that goes.
// What the frame moves the camera (turn × distance + what the air's end pushes it + its way back out) is SEE_LIN × dt at most: where the air
// closes faster than that, the turn slows down; where it closes altogether, the turn ends there
export function seeOrbit(o, r, pitch, dist, dt, lift) {
  const E = SEE, rate = SEEP.rate, all = rate * CAM_ZOOM * dt, yc0 = S.cy + CAM.turn, P = player.position; let s = 0;
  // (the lift rule 2 takes over a house is eased in a fifth of a second: 9 m of camera at 27 m. Here it has half of the frame's worth at most; until it is
  // there, what it would look over is not stood in: the camera comes closer instead)
  const lp = all / 2 / Math.max(E.d, 1), cl = E.cl + Math.max(-lp, Math.min(lp, CAM.lift - E.cl)), lin = all - Math.abs(cl - E.cl) * E.d, over = lift !== null && cl >= lift - 0.01 ? camOver : null;
  CAM.lift = E.cl = cl; const p = Math.min(CAM_TOP, pitch + cl);
  if (E.to !== null) {
    const a = E.to - yc0, m = Math.abs(a); E.v = Math.min(rate, E.v + (rate * dt) / SEE_RAMP); E.dirAt = simT;
    if (m < 0.005) { s = a; E.to = null; E.v = 0; } else s = Math.sign(a) * Math.min(m, Math.min(E.v, SEE_EASE * m + 0.05) * dt, lin / Math.max(E.d, 1));
  }
  // (the lift over what it will pass above is not there yet: the turn waits for it. Until 25/12 that lift was always there before the turn began,
  // rule 2 took it 3.6 m around every house; it now takes it only where the camera goes, 86-camera.js)
  if (s && lift !== null && camOver.size && cl < lift - 0.01) { s = 0; E.v = 0; }
  let A, i;
  for (let n = 0; ; n++) { A = seeAir(o, r, yc0 + s, p, dist, over); i = seePick(A, E.d, 1e9); if (!s || (i >= 0 && E.gap + Math.abs(s) * E.d <= lin + 1e-6)) break; if (n >= 4) { s = 0; E.blocked++; seeLog("blocked"); if (E.to !== null) E.bans.push([E.to, P.x, P.z]); E.to = null; E.v = 0; } else s /= 2; }
  // (while that lift rises the stretch beyond the thing may close before the one over it opens: the camera is on its way over, it is not lost)
  if (i < 0 && !s && lift !== null && camOver.size && cl < lift - 0.01) { A = seeAir(o, r, yc0, p, dist, camOver); i = seePick(A, E.d, 1e9); }
  if (i < 0) { seeStop(); E.since = null; return null; }
  // (the world moved the air's end further than a frame's worth, with no turn of ours: the camera is never left in a wall. Counted: the tests read it)
  if (E.gap > lin + 1e-6) E.snaps++;
  let d = Math.min(A[i + 1], Math.max(A[i], E.d)); const wish = Math.min(A[i + 1], dist), room = Math.max(0, lin - Math.abs(s) * d - E.gap);
  d += Math.min(room, (wish - d) * (1 - Math.exp(-dt * CAM_BACK)));
  const tn = Math.abs(CAM.turn) < 0.002 ? 0 : CAM.turn * Math.exp(-dt * ROOM_BACK), y0 = S.yaw;
  // (what rule 2 had turned along a wall becomes the yaw too, as fast as it gives it back)
  S.cy = yc0 + s - tn; S.yaw = S.cy; E.sum += S.yaw - y0; CAM.turn = tn; CAM.turnAt = simT;
  const ray = camDir(yc0 + s, r ? roomPitch(p) : p); if (r) d = Math.max(Math.min(d, CAM_TIGHT), thinLim(o, ray, d));
  // arrived: the usual rules find the camera where they would keep it
  if (E.to === null && !tn && wish - d < 0.05 && (!r || !CAM.lift)) { E.own = false; E.since = null; seeLog("arrived"); }
  CAM.cap = CAM.was = E.d = d; CAM.free = d >= dist - 0.01; CAM.pullAt = simT; E.yaw = S.yaw;
  return [ray, d];
}

export function init() {
/* ---------- rule 8: most of you hidden for a moment, the camera goes round you to where it sees you (camSee, seeRoom, seeOrbit) ----------
   When: most of you hidden (the silhouette's own count: GHOST_ON of the 5 points of your body, until GHOST_OFF or fewer) for SEEP.wait seconds
   without a break. In the open, by a big thing that stands wholly between you and the camera (seeBetween: a building, a rampart, a wall; a post,
   a trunk, a tree's crown never ask for it). In a room, by anything (a press, a pillar, a storey).
   What: it turns round you, never a cut. The view it goes to is the nearest one (in turn; a small lift, CAM_OVERLIFT at most, costs as in camFix)
     - that it can reach without leaving the air it is in: turn by turn the stretch of free air it stands in must go on (seeAir: never in a
       big thing, never through one; where the air narrows it comes closer while it turns, and goes back out after);
     - where rule 2 (rule 3 in a room) will keep it: the place is worked out with what those rules use (the same boxes, the same gap), and they
       must ask for no turn of their own there (CAM_EASY of room in the open, CAM_MIN in a room);
     - from where GHOST_OFF points of you at most are hidden (the silhouette's own rays).
   At the distance you chose first, all the way round; nearer only if no such view exists. With none: it stays (your silhouette shows).
   While it turns the camera is rule 8's own (seeOrbit): it moves SEE_LIN × dt at most in a frame, turn and distance together.
   The turn is yours afterwards: it is the yaw you asked (S.yaw), nothing is given back, the keys follow it whole (camWalk).
   No loop: nothing begins while you are seen; a view it left is not gone back to while you stand there (SEE_NEAR); a search that found
   nothing is not made again until you move or turn. The hand wins: a drag stops it where it is (a change of the pitch gives its lift back), and it waits 2 × SEEP.wait after the last.
   #seewait=s, #seeturn=rad/s: the two settings below. */
// SEE_SCREEN: the turn's speed. What is on the screen must stay readable while it turns: one screen's width a second (50° high at 16:9 is 79° wide,
//   1.4 rad); a quarter turn takes 1.4 s with its eases. « Lente » half of it, « Vive » one and a half.
// SEEP.wait: SEE_QUICK, below. « Moyenne » half of SEE_WAIT (3 m of walk: a gate's pier), « Longue » SEE_WAIT (the time to walk past CAM_EASY of wall, 87-see.js: what it was until 25/12).
// SEE_LIN = the turn's speed × CAM_ZOOM: at the zoom you start with (CAM_ZOOM) the turn alone moves the camera that fast; zoomed out further it turns slower, so the bound holds.
// SEE_NEAR: you « stand there » within your own width and a step (CAM_JAMB). SEE_SLIT: free air narrower than this is no place for a camera (a near plane and CAM_GAP on both sides).
SEE_NEAR = CAM_JAMB;
SEE_STEPS = Math.ceil(Math.PI / ROOM_TURN);
// SEE_QUICK (25/12, « trop long à s'enclencher »): a third of SEE_WAIT, 0.25 s: the search's own cadence (SEE_EVERY) and twice the silhouette's wait (GHOST_WAIT).
// Measured on the build of 25/12 at 0.75 / 0.5 / 0.375 / 0.25 / 0.15 s: standing still (seetest, 24 places) 0 turn after the first and 0 jump at every value;
// walking (camtest « seen », « behind », « the gate », « around ») 11 / 9 / 10 / 8 / 12 turns: no more turns down to 0.25, at 0.15 the gate's piers begin to ask for some (3 → 5 on that walk).
// (a new key: the old one, seeWait, is saved at 0.75 in the browsers that opened Options)
SEE_QUICK = SEE_WAIT / 3;
OPT.seeDelay ??= SEE_QUICK; OPT.seeTurn ??= SEE_SCREEN;
CHOICES.push(["Caméra : attente avant de tourner", "seeDelay", [[SEE_QUICK, "Courte"], [SEE_WAIT / 2, "Moyenne"], [SEE_WAIT, "Longue"]]], ["Caméra : vitesse du tour", "seeTurn", [[SEE_SCREEN / 2, "Lente"], [SEE_SCREEN, "Moyenne"], [SEE_SCREEN * 1.5, "Vive"]]]);
Object.assign(SEE, { own: false, room: null, d: 0, dNow: 0, at: [0, 0], bans: [], fail: null, snaps: 0, blocked: 0, pit: null, log: hk("seelog") ? [] : null });
}
