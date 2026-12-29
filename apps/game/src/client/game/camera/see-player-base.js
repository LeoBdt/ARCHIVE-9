import { T } from "../engine/boot.js";
import { cam } from "../engine/three-setup.js";
import { buildings } from "../world/buildings.js";
import { inBox } from "../actors/physics.js";
import { CAM_EASY, CAM_OVERLIFT, camBlockers, camSeen, spanT } from "./camera.js";
import { ROOM_BACK } from "./camera-rooms.js";

/* ---------- rule 8 as it was on 22/12 (gone; today's rule is 87-see2.js, which keeps this file's constants, seeBetween and SEE) ----------
   hidden behind a building, a rampart, a wall, the camera re-places itself to see you again (camSee, called by camSolve) ----------
   When: in the open, most of you hidden (the silhouette's own count: GHOST_ON of the 5 points of your body, until GHOST_OFF or fewer) by a big
   thing that stands wholly between you and the camera (what the camera never enters: a building you are not in, a collision box CAM_THICK thick
   and CAM_TALL tall; not a stall's awning), for SEE_WAIT seconds without a break. A post, a trunk, a lantern, a tree's crown never ask for it.
   What: the cheapest of (the costs of camFix: a radian of turn = 0.4 rad of lift)
     - a turn around you, up to a quarter turn each way (SEE_MAX), by steps of ROOM_TURN, and one step more when that is clear too (so that
       your next step does not hide you again);
     - a small lift, CAM_OVERLIFT at most, alone or with a turn;
   that leaves the whole distance free of big things and of rock, and from where GHOST_OFF points of you at most are hidden.
   With none: it comes to your side of the thing, in one cut (as rule 2 does when it would stand in it), and from there rule 2 goes on: it
   slides round you along the wall at CAM_EASY (CAM_MIN in a nook). Never over your head.
   The turn is yours afterwards: it is added to the yaw you asked (S.yaw), nothing is given back (you steer from what you see, the keys follow
   it: camWalk). The lift is given back once the view without it has been clear for SEE_WAIT.
   The hand wins: any change of S.yaw that is not this turn's own stops it, and nothing is tried for SEE_HAND seconds after.
   No swinging: a new turn the other way costs ROOM_SIDE more (for SEE_HAND after the last), a turn only begins after a full SEE_WAIT hidden, and what it aims at is
   looked at again every SEE_EVERY while you are still hidden (you walk on behind the wall). */
// SEE_WAIT: at a walk (8 a second) you pass CAM_EASY (6 m, the stretch of wall the camera already slides along) in 0.75 s: what is narrower in your
//   way (a tower, a gate's pier, a gable) is walked past before the camera moves.
// SEE_HAND: after the hand, two waits: a drag comes in strokes (the mouse is lifted and put back), and one full wait is owed after the last.
// SEE_RATE: as fast as a hand turns the camera (KEY_FOLLOW: all the way round in 5 s), so the keys follow it whole; SEE_RAMP, SEE_EASE: it starts
//   and ends eased (0.25 s to full speed: under that a reversal is felt as a shake, 87-rooms.js; the end like the camera's way back, ROOM_BACK).
// SEE_MAX: beyond a quarter turn what went up on the screen goes down: the turn itself would be the confusion. SEE_EVERY: 0.25 s, as SEE_RAMP.
export let SEE_WAIT;
export let SEE_HAND;
export const SEE_RAMP = 0.25;
export let SEE_EASE;
export const SEE_EVERY = 0.25;
export let SEE_LIFTS;
export let SEE;
const seeAiry = (q) => buildings.some((b) => b.airy && b.camBox === q);
// does a big thing stand wholly between your chest (the silhouette's middle point, 1.05) and where the camera is
export function seeBetween(t) {
  const o = SEE.o.set(t.x, t.y - 0.45, t.z), c = cam.position, len = o.distanceTo(c); if (len < 1) return false;
  const ray = [(c.x - o.x) / len, (c.y - o.y) / len, (c.z - o.z) / len]; let found = false; camSeen.clear();
  camBlockers(o, ray, 0, len, (q) => { if (found || camSeen.has(q)) return; camSeen.add(q); if (inBox(q, o, 0.05) || seeAiry(q)) return; const sp = spanT(o, ray[0], ray[1], ray[2], q, 0, len); if (sp && sp[0] > 0 && sp[1] < len - 0.01) found = true; });
  return found;
}

export function init() {
/* ---------- rule 8 as it was on 22/12 (gone; today's rule is 87-see2.js, which keeps this file's constants, seeBetween and SEE) ----------
   hidden behind a building, a rampart, a wall, the camera re-places itself to see you again (camSee, called by camSolve) ----------
   When: in the open, most of you hidden (the silhouette's own count: GHOST_ON of the 5 points of your body, until GHOST_OFF or fewer) by a big
   thing that stands wholly between you and the camera (what the camera never enters: a building you are not in, a collision box CAM_THICK thick
   and CAM_TALL tall; not a stall's awning), for SEE_WAIT seconds without a break. A post, a trunk, a lantern, a tree's crown never ask for it.
   What: the cheapest of (the costs of camFix: a radian of turn = 0.4 rad of lift)
     - a turn around you, up to a quarter turn each way (SEE_MAX), by steps of ROOM_TURN, and one step more when that is clear too (so that
       your next step does not hide you again);
     - a small lift, CAM_OVERLIFT at most, alone or with a turn;
   that leaves the whole distance free of big things and of rock, and from where GHOST_OFF points of you at most are hidden.
   With none: it comes to your side of the thing, in one cut (as rule 2 does when it would stand in it), and from there rule 2 goes on: it
   slides round you along the wall at CAM_EASY (CAM_MIN in a nook). Never over your head.
   The turn is yours afterwards: it is added to the yaw you asked (S.yaw), nothing is given back (you steer from what you see, the keys follow
   it: camWalk). The lift is given back once the view without it has been clear for SEE_WAIT.
   The hand wins: any change of S.yaw that is not this turn's own stops it, and nothing is tried for SEE_HAND seconds after.
   No swinging: a new turn the other way costs ROOM_SIDE more (for SEE_HAND after the last), a turn only begins after a full SEE_WAIT hidden, and what it aims at is
   looked at again every SEE_EVERY while you are still hidden (you walk on behind the wall). */
// SEE_WAIT: at a walk (8 a second) you pass CAM_EASY (6 m, the stretch of wall the camera already slides along) in 0.75 s: what is narrower in your
//   way (a tower, a gate's pier, a gable) is walked past before the camera moves.
// SEE_HAND: after the hand, two waits: a drag comes in strokes (the mouse is lifted and put back), and one full wait is owed after the last.
// SEE_RATE: as fast as a hand turns the camera (KEY_FOLLOW: all the way round in 5 s), so the keys follow it whole; SEE_RAMP, SEE_EASE: it starts
//   and ends eased (0.25 s to full speed: under that a reversal is felt as a shake, 87-rooms.js; the end like the camera's way back, ROOM_BACK).
// SEE_MAX: beyond a quarter turn what went up on the screen goes down: the turn itself would be the confusion. SEE_EVERY: 0.25 s, as SEE_RAMP.
SEE_WAIT = CAM_EASY / 8;
SEE_HAND = 2 * SEE_WAIT;
SEE_EASE = ROOM_BACK;
SEE_LIFTS = [0, CAM_OVERLIFT / 2, CAM_OVERLIFT];
SEE = { since: null, to: null, v: 0, dir: 0, dirAt: -9, lift: 0, liftTo: 0, clear: null, hand: -9, yaw: null, next: 0, turns: 0, cuts: 0, sum: 0, cutAt: -9, o: new T.Vector3(), c: new T.Vector3(), p: new T.Vector3() };
}
