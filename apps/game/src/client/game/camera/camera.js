import { SEW } from "../world/sewers-hook.js";
import { T } from "../engine/boot.js";
import { GC, GHOST, S, cam, ghost, nearSolids, scene, simT } from "../engine/three-setup.js";
import { tmp, tmp2 } from "../engine/labels.js";
import { reliefAt } from "../world/relief.js";
import { CAVE, MH, groundAt, inCave, inSewer, mIdx } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { FOLLOW, FOV, HALO } from "./views.js";
import { inBox } from "../actors/physics.js";
import { CAM_JAMB, CAM_THRESH, FOV_IN, ROOM_BACK, ROOM_HOLD, ROOM_OVER, ROOM_SLAB, ROOM_SWING, ROOM_TALL, ROOM_THICK, SLAB, camFix, camIn, doorAir, doorAnchor, gateU, gateV, roomSolve, swingFrom } from "./camera-rooms.js";
import { TIGHT } from "./tight-hook.js";
import { SEE } from "./see-player-base.js";
import { camSee, seeOrbit } from "./see-player.js";
import { RF, camGlideStart, camGliding } from "./glide.js";
import { SW_OUTOLD } from "./glide-sweep.js";
import { camTarget, curLook } from "../engine/loop.js";

/* ---------- the camera: one place decides where it stands (camSolve), and when your silhouette shows (ghostTick) ----------
   THE RULES
   1. Nothing opens, nothing fades, ever: no roof, no wall, no floor, no tree, no rock.
   2. Outdoors the camera turns around you at the distance and pitch you chose. It only gives way to:
      - the rock of the mountains: a small lift (CAM_OVERLIFT) if that looks over it, else it comes closer;
      - a building you are not in, a rampart, a tower (any collision box at least CAM_THICK thick and CAM_TALL tall): it never stands inside.
        If a small lift (CAM_OVERLIFT) is enough to look over it, it lifts; else it stops in front of the wall it would cross (one cut, then it stays
        on that side). The lift is taken only where the camera would stand in the thing, now or within CAM_SOON as you walk and turn (a house it
        only passes beside asks for nothing), and it is kept along a row of houses (CAM_ROW): never up and down house by house. If the thing stands wholly between you and the camera, the camera does not move at first: rule 8;
      - a place with its own regime (camVolume: the sewers, the cave, a market stall): a shorter distance, a pitch range.
      It never climbs over your head: with a wall or a cliff nearer than CAM_EASY behind you, it slides round you along it (camFix: the smallest
      turn that leaves CAM_EASY; in a nook with no such room, CAM_MIN), and gives the turn back slowly once there is room.
   3. A building is a closed place. While the camera's subject (you; what you follow; the « poste » you look at) is in a room, the camera is in
      that room (87-rooms.js): held by its walls, its ceiling and the floors between its storeys, CAM_GAP from each. Against a wall it comes
      closer; closer than CAM_MIN it slides round you along the wall as outdoors (a little higher or lower at most: ROOM_RISE), never over your head.
      Over the edge of a floor of the room (the keep's upper floor, seen from its stair) it takes that small rise rather than come closer, when the
      rise is enough to keep its distance (edgeRise, 87-rooms.js).
   4. A threshold is crossed in one move, never by squeezing through it (camIn, 87-rooms.js): a glide where its way
      is free air, straight through the doorway (camGlide, 88-follow-glide.js) or round and over what is in the way (88-glide-sweep.js), both ways;
      else one cut, which keeps the heading. Walking into a building, the street's camera stays
      in the street until you are CAM_THRESH past the wall (or have stopped there for CAM_LINGER); then it is in the room, behind you, looking
      in along the door's axis whatever it looked at outside (the keys you hold keep their heading until you let go: rule 9). Walking out, the room's camera stays in the
      room until the street has CAM_MIN for its own. E and Échap at a door glide too; the map, a follow that starts or ends in a room: a cut.
      Only the doorways of the rooms under the ground (the crypt's passage) are glided through, under their lintel, within CAM_PASS seconds.
   5. It comes closer at once and goes back slowly, CAM_HOLD seconds after the last time it had to come closer: never both ways in that time.
   6. It looks at the floor you stand on, not at your jump: in the air, its target stays at the height you left.
   7. Behind something, your shape shows through, dithered, only while most of you is hidden (GHOST_ON of the 5 points
      of your body, for GHOST_WAIT seconds): a post, a trunk's edge or a table's corner in front of you never brings it up.
   8. Most of you hidden (the same count) for a moment (SEEP.wait: 0.25 s since 25/12, a setting), the camera goes round you to the nearest view that
      sees you (camSee, seeRoom, seeOrbit, 87-see2.js): a turn, eased in and out, never a cut. In the open only a big thing that stands wholly
      between you and the camera asks for it (a building, a rampart, a wall: what rule 2 never enters; not a post, a trunk, a tree, an awning);
      in a room anything does (a press, a pillar, a storey), and the turn stays in the room. On its way it stays in the free air it is in
      (never in a big thing, never through one; where the air narrows it comes closer and goes back out after) and moves SEE_LIN × dt in a
      frame at most. The view is one rule 2 (rule 3) keeps without a turn of its own, at the distance you chose first, nearer only with none
      such; with no view it can reach, it stays and your silhouette shows. A small lift at most (CAM_OVERLIFT), never over your head, nothing
      opens (rule 1). The turn becomes the yaw you asked: nothing is given back. Your hand wins: a drag stops it where it is, and it waits
      2 × SEEP.wait after the last. No loop: nothing begins while you are seen, a view it left is not gone back to while you stand there.
   9. The keys go where the screen shows (camWalk): a direction key pressed takes you away from the camera (« forward »), as it stands at
      that frame, whatever moved it (a cut, a slide along a wall, rule 8, a glide). While the same direction keys stay down, a cut and a
      glide keep the way you were going in the world (no U-turn on a threshold), until you let go or change keys; a slow turn (your hand,
      rule 8, the slide along a wall up to a hand's speed) is followed, so forward stays forward on the screen.

  10. In a room the camera comes behind the way you walk, so that what you walk to is in the picture (roomFollow, 88-follow-glide.js): a turn
      of the yaw at rule 8's speed, begun once you have walked a step and a width one way; the keys you hold keep their way in the world.
      With a wall at your back it takes the nearest side that has room (the top of the keep's stair: it looks at the floor you walk onto).

   THE CONTRACT, for whoever adds a room, a place or an object
   - A building made with hall() and finish() needs nothing: its room is the inside of its walls under its ceiling, its doorway is its door.
   - A floor inside it (a storey, a gallery): one line per slab, storey(b, [x0, y0, z0, x1, y1, z1]). Below it the slab is a ceiling for the
     camera, above it a floor. The stair needs nothing.
   - A room that is not a hall (a crypt, a cellar): camRoom(b, { box: [x0, floor, z0, x1, ceiling, z1], gates: [{ s: "n" | "s" | "e" | "w",
     a0, a1 (along that wall), y1 (the lintel), depth (the wall's thickness, or the passage's length), yard: the box of free air beyond
     (omit it when the doorway gives on the open) }], under: true if it lies below the ground }). Real walls and a real ceiling, as always.
     `b` is the building, or any object with a name for a place that is none (a stair well: its box goes up to the sky).
   - A place open to the sky with walls around (a pit, a well) or a low cover (an awning) declares a regime:
     camVolume({ name, in: (p) => …, dist, pitch: [lo, hi], closed: true if it has a rock ceiling }). `in` gets your feet.
   - A building with no walls (a stall): b.airy = true. The camera treats it as the open.
   - A big thing the camera must not enter needs nothing if it has a collision box (solid()) 1.5 thick and 3 tall or more.
   - Something that hides you and is not made of Vox boxes (a sheet of water): hides([x0, y0, z0, x1, y1, z1]).
   - The door of a hall swings away from whoever comes (90-loop.js); its collision box and what it hides follow the leaf. It stays open
     while the room's camera stands in its swing.
   - Tests: tools/camtest.sh (walks in the open; hidLong and turns measure rule 8), tools/roomtest.sh (every room), tools/doortest.sh (thresholds,
     walls, stairs: fails must be 0), tools/keytest.sh (rule 9: where the keys take you on the screen after every kind of camera move: fails must be 0).
     tools/lifttest.sh (straight walks in the streets and the yard: short and idle lifts must be 0), tools/stwalk.sh (door to every « poste »), tools/glide.sh
     (the door test with the glides counted), #stairtop (97-cam7test.js).
     tools/seetest.sh (rule 8 standing still, 24 places: re, jumps must be 0), #seerooms (the same in every room), #seetrace=x,z,yaw (a trace).
     To try by hand: #seewait=s #seeturn=rad/s (its two settings, also in Options).
     The three replay the same kingdom every run (Math.random seeded, 00-boot.js; #seed=N for another one). A « poste » is looked at from where
     nothing stands before its parts (stView, 65-views.js): tools/attr.sh "jour&dbg&proprio&stpick" stpick 120000 1280,720 counts the parts reached. */
export let CAM;
// JUMP_H: a jump rises 9² / (2 × 26) = 1.56. CAM_HOLD: no going back for this long after coming closer or lifting. CAM_BACK: how fast it goes back (per second, eased).
// CAM_THICK, CAM_TALL: the collision boxes the camera never enters (a rampart is 2 thick, a trunk 0.7, a lantern 0.25). CAM_GAP: just over the near plane (0.5), so a wall is not clipped open.
export const JUMP_H = 1.6, CAM_OVERLIFT = 0.35, CAM_HOLD = 0.5, CAM_BACK = 2.5, CAM_THICK = 1.5, CAM_TALL = 3, CAM_GAP = 0.6, CAM_FLOOR = 0.7;
export const CAM_HILL = 12, CAM_KEEP = 1.5, CAM_OVER = 1.2, CAM_SIDE = 0.8, CAM_MIN = 2.5, CAM_NEAR = 1.2, CAM_STEP = 0.07, CAM_TOP = 1.52, CAM_AHEAD = 3;
// CAM_TIGHT: with no room at all (a nook) the camera is never nearer than this. CAM_SLACK: the turn that keeps CAM_MIN along a wall is taken whole
// as soon as the eased one leaves this much less (2 cm: an eased turn that lagged was a camera coming closer and jumping back, ten times along one wall).
// CAM_FLAT: in the open the turn takes no rise
// CAM_EASY: in the open, the distance kept along a wall or a cliff your back is against (at CAM_MIN you filled 80 % of the screen's height; at 6 m
// the 50° of the open show 5.6 m: you take a third of it)
// CAM_LEAD: what the eased turn lags behind a hand that turns the camera all the way round in 5 s (1.26 rad a second over the 20 a second of the easing: 0.063)
export const CAM_TIGHT = 0.4, CAM_SLACK = 0.02, CAM_FLAT = [0], CAM_EASY = 6, CAM_LEAD = 0.07;
// CAM_ROW: a lift over a house is kept until you have walked this far with no house asking for one: a house and the gap to the next (14 + 7 m,
// 23-town.js). Along a row of houses the camera rises once and stays up; it never goes up and down house by house. A turn of your hand
// gives it back as before; standing still moves nothing
const CAM_ROW = 21;
const CAM_VOLS = [];
// a floor inside a building: the camera stays on your side of it
export function storey(b, q) { (b.slabs ??= []).push(q); return q; }
// a room that is not a hall() (see the contract); what it needs is worked out the first time the camera asks (roomOf, 87-rooms.js)
export function camRoom(b, r) { b.cam = r; if (r.under) (camRoom.under ??= []).push(b); return r; }
// something that hides you and is not made of boxes
export function hides(q) { (hides.list ??= []).push(q); }
export function camVolume(v) { CAM_VOLS.push(v); return v; }
// a market stall: an awning at 3 on four posts, 4 m from its middle to its edge: the camera looks in under it (STALL_PITCH: the valance at 2.6,
// CAM_GAP under it, seen from your chest at 1.5, 4 + CAM_GAP away: atan(0.5 / 4.6) would be 0.11; its long sides, at 3 and 5.6 away, give 0.16)
const STALL_PITCH = 0.16;
// the height the camera looks at: the floor you last stood on. In the air it only follows you below it (a fall) or more than a jump above it
// (or up to the ground you jump over: up a slope the land rises under the jump, and a camera still looking at where you took off looks from inside the hill)
export function camFoot(tgt, free) { camJump(tgt); if (CAM.cutAt === simT) return CAM.foot; CAM.foot = free || CAM.foot === null ? tgt.y : Math.min(tgt.y, Math.max(CAM.foot, tgt.y - JUMP_H, groundAt(tgt.x, tgt.z, tgt.y))); return CAM.foot; }
// in the open that height follows you softly: the further it is behind, the faster it goes (1 a second on a bump, about 1 m behind you on a steep slope),
// so a bump hardly moves it and a hill is one slow movement. A drop of more than 6 m is followed as it is
export function camFootEase(foot, dt) {
  const open = CAM.soft = !CAM.b && !CAM.vol && CAM.cutAt !== simT && CAM.footE != null && Math.abs(CAM.footE - foot) < 6, l = foot - CAM.footE;
  CAM.footE = open ? CAM.footE + l * (1 - Math.exp(-dt * (1 + 2.5 * l * l))) : foot; return CAM.footE;
}
// the target jumped (a room entered by its door key, a hash, the very first frames), or the camera has another subject (a follow begins or
// ends) and a room is on either side: the camera does not travel through walls, it cuts to its solved place.
// CAM_JUMP: between two places in the open, further than this it cuts too. CAM_HOP: a run is 15 a second, a frame 0.1 s at most: 1.5 a frame; 4 is no walk.
export const CAM_JUMP = 40, CAM_START = 0.5, CAM_HOP = 4;
function camJump(tgt) {
  const d = Math.hypot(tgt.x - camTarget.x, tgt.y + 1.5 - camTarget.y, tgt.z - camTarget.z), subj = S.follow ?? player, sw = subj !== CAM.subj; CAM.subj = subj;
  const far = sw ? (S.room || CAM.b ? 0.5 : CAM_JUMP) : S.follow ? CAM_JUMP : CAM_HOP;
  if (d < 0.01 || (d < far && !(simT < CAM_START && d > 1.5))) return;
  camTarget.set(tgt.x, tgt.y + 1.5, tgt.z); curLook.copy(camTarget); CAM.foot = tgt.y; CAM.cap = null; CAM.lift = 0; CAM.turn = 0; CAM.free = true; CAM.pullAt = CAM.liftAt = -9; CAM.pass = null; CAM.lastG = null; CAM.walk = 0;
  CAM.cutAt = simT; camRegime(tgt); S.cy = S.yaw; S.cp = S.pitch; S.cd = camWish(); S.tr = 0;
}
// is the rock in the camera's way there (over = the air kept above it). Under the cave's roof the camera stays under it
// (low: the same air over the hills you walk on, less than over the mountains' rock)
export function rockAt(x, y, z, over, low = over) { const k = mIdx(x, z); if (k < 0) return true; const cv = CAVE.get(k); if (cv) return y > cv[0] - CAM_FLOOR && y < cv[1] + over; const h = MH[k], r = reliefAt(x, z); return (h > 0 && y < h + over) || (r > 0 && y < r + low); }
// (the air asked over the rock grows from nothing at your chest to `over` CAM_MIN away: on the way up a slope your chest is for a moment less than
// `over` above the next step, and the whole view fell on your head for that)
// (over a hill it grows over CAM_HILL: with all of it 2.5 m away, flat ground itself was asked to be looked over, and every step of a slope moved the camera)
// from you towards the camera: how far it can go before the rock, 0 if not even `min`. The cliff's face only counts once the camera has left your own column
export function clearDist(t, dx, dy, dz, want, over = CAM_OVER, min = CAM_MIN) {
  const flat = Math.hypot(dx, dz), hit = (s) => { const x = t.x + dx * s, y = t.y + dy * s, z = t.z + dz * s, m = Math.min(CAM_SIDE, flat * s * 0.5), ov = over * Math.min(1, s / CAM_MIN), lo = over * Math.min(1, s / CAM_HILL); return rockAt(x, y, z, ov, lo) || rockAt(x + m, y, z, ov, lo) || rockAt(x - m, y, z, ov, lo) || rockAt(x, y, z + m, ov, lo) || rockAt(x, y, z - m, ov, lo); };
  let ok = 0;
  for (let s = Math.min(want, min); ; s = Math.min(want, s + 1)) {
    if (hit(s)) { if (!ok) return 0; let a = ok, b = s; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (hit(m)) b = m; else a = m; } return a; }
    ok = s; if (s >= want) return want;
  }
}
// where a ray is inside a box grown by m: [in, out] along it, or null
export function spanT(o, dx, dy, dz, q, m, max) {
  let t0 = 0, t1 = max;
  for (const [oo, dd, lo, hi] of [[o.x, dx, q[0] - m, q[3] + m], [o.y, dy, q[1] - m, q[4] + m], [o.z, dz, q[2] - m, q[5] + m]]) {
    if (Math.abs(dd) < 1e-6) { if (oo < lo || oo > hi) return null; continue; }
    let a = (lo - oo) / dd, b = (hi - oo) / dd; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return null;
  }
  return [t0, t1];
}
// the big things the camera never stands in: how far it may go along this ray. now = where it is, want = where it would like to be.
// A thing wholly between you and the camera (the camera already beyond it) does not count: your silhouette shows instead.
export const camSeen = new Set(), camBeyond = [];
export function boxLimit(t, ray, now, want, over = null, indoors = false) {
  let lim = want; camSeen.clear(); camBeyond.length = 0;
  const test = (q) => {
    if (camSeen.has(q)) return; camSeen.add(q);
    if (inBox(q, t, 0.05) || over?.has(q)) return; const sp = spanT(t, ray[0], ray[1], ray[2], q, CAM_GAP, want); if (!sp) return;
    if (now > sp[1] + 0.01 && want > sp[1]) { camBeyond.push(sp[0], sp[1]); return; }
    lim = Math.min(lim, sp[0]);
  };
  camBlockers(t, ray, Math.min(now, want), want, test, indoors);
  // something else stopped the camera before the far side of a thing it stood beyond: it is in front of that thing too, not in it
  for (let i = 0, again = true; again && i < 4; i++) { again = false; for (let k = 0; k < camBeyond.length; k += 2) if (lim > camBeyond[k] && lim < camBeyond[k + 1] + 0.01) { lim = camBeyond[k]; again = true; } }
  return lim;
}
// every big thing near the far part of a ray (from `from` to `want` along it): the buildings you are not in, the thick and tall collision boxes
export function camBlockers(t, ray, from, want, fn, indoors = false) {
  // in a room only what stands in it counts, and smaller things do: whatever the camera could be inside of (ROOM_THICK by ROOM_TALL or more on the ground, ROOM_TALL high);
  // a room under the ground (b.cam.under) has nothing above the ground to stand in. What hangs over your head counts whatever its height: the upper
  // steps of a stair are slabs set in the wall (ROOM_SLAB thick or more, ROOM_OVER above their floor): the camera up the flight would sink into them
  if (!indoors) for (const b of buildings) if ((b !== S.room || CAM.door) && b !== S.st?.b && b !== CAM.pass?.b && !b.cam?.under) fn((b.camBox ??= [b.x0, 0, b.z0, b.x0 + b.w, b.h + (b.roofH ?? 2), b.z0 + b.d]));
  for (let s = Math.max(0, from - 2); ; s += 2) {
    const e = Math.min(s, want);
    for (const q of nearSolids(t.x + ray[0] * e, t.z + ray[2] * e)) if (indoors ? (q[4] - q[1] >= ROOM_TALL || (q[1] > ROOM_OVER && q[4] - q[1] >= ROOM_SLAB && !SLAB.nosteps)) && Math.min(q[3] - q[0], q[5] - q[2]) >= ROOM_THICK && Math.max(q[3] - q[0], q[5] - q[2]) >= ROOM_TALL : q[4] - q[1] >= CAM_TALL && Math.min(q[3] - q[0], q[5] - q[2]) >= CAM_THICK) fn(q);
    if (s >= want) break;
  }
}
// what the big things ask of the pitch, on the ray you asked for (so the answer does not depend on what the camera did about it):
// one the camera would stand in but can look over with a small lift (CAM_OVERLIFT) is looked over. Against one it cannot, it comes closer, and
// closer than CAM_MIN it slides round you along the wall (camFix, 87-rooms.js): it never climbs over your head
export const camOver = new Set(), camAsked = new Set();
export function boxAsk(t, yaw, pitch, now, want) {
  const ray = camDir(yaw, pitch); let lift = 0; camOver.clear(); camAsked.clear();
  camBlockers(t, ray, Math.min(now, want), want, (q) => {
    if (camAsked.has(q)) return; camAsked.add(q);
    if (inBox(q, t, 0.05)) return;
    // the camera would stand in it, now or where your walk and your hand take it within CAM_SOON (so the lift begins before): looked over if a
    // small lift does it. (Until 25/12 « ahead » was the thing grown by CAM_AHEAD on every side: a camera that only passed within 3.6 m of a
    // house, in a street, rose over it and came back down after it. Rule 8 on its way round you keeps it:
    // its turn slows down where the air closes, so it must know what it will look over before it is there)
    const wide = SEE.own ? spanT(t, ray[0], ray[1], ray[2], q, CAM_GAP + CAM_AHEAD, want + CAM_AHEAD) : camSoon(t, yaw, pitch, q, want), need = Math.asin(Math.min(1, (q[4] + CAM_GAP + 0.3 - t.y) / want)) - pitch;
    // (only a camera that stands where it wishes: one that was pulled closer stays on its side of the thing, it does not travel through it to look over)
    if (now >= want - 0.3 && wide && wide[1] >= want - 0.01 && need <= CAM_OVERLIFT) { lift = Math.max(lift, need); camOver.add(q); return; }
  });
  return lift;
}
// CAM_SOON: the time a walk takes to cover CAM_AHEAD (8 a second). The camera's place then: you moved on as you do, your hand turned on as it does
const CAM_SOON = CAM_AHEAD / 8, SOON = { x: 0, y: 0, z: 0, vx: 0, vz: 0, w: 0, px: 0, pz: 0, py: 0, at: -9 };
function camSoon(t, yaw, pitch, q, want) {
  let out = null;
  for (let k = 0; k <= (SOON.live ? 1 : 0) + 1e-6; k += 1 / 6) {
    const T_ = CAM_SOON * k, r = k ? camDir(yaw + SOON.w * T_, pitch) : camDir(yaw, pitch); SOON.x = t.x + SOON.vx * T_; SOON.y = t.y; SOON.z = t.z + SOON.vz * T_;
    const sp = spanT(SOON, r[0], r[1], r[2], q, CAM_GAP, want); if (sp && sp[1] >= want - 0.01) { out = sp; break; }
  }
  return out;
}
// how you move and how the camera turns (your hand, rule 8), eased over three frames (called once a frame, camSolve). SOON.live: only the
// camera's own question looks ahead; a view that rule 8 weighs is a place where it stands still
function camSpeed(t, yaw, dt) {
  const S_ = SOON, fresh = simT - S_.at > dt + 1e-6 || CAM.cutAt === simT, k = 1 - Math.exp(-dt * 20);
  if (fresh || dt <= 0) S_.vx = S_.vz = S_.w = 0; else { S_.vx += ((t.x - S_.px) / dt - S_.vx) * k; S_.vz += ((t.z - S_.pz) / dt - S_.vz) * k; S_.w += ((yaw - S_.py) / dt - S_.w) * k; }
  S_.px = t.x; S_.pz = t.z; S_.py = yaw; S_.at = simT;
}
export const camDir = (yaw, p) => { const c = Math.cos(p); return [Math.sin(yaw) * c, Math.sin(p), Math.cos(yaw) * c]; };
// the one place: from what you asked (yaw, pitch, distance) to where the camera stands. Returns [direction, distance] from CAM.at
// (what it looks at, kept CAM_GAP off the walls in a room)
export function camSolve(t, yaw, pitch, dist, dt) {
  const vol = CAM.vol; if (CAM.cap === null) { CAM.cap = dist; CAM.was = dist; } camOutTick(t);
  swingFrom(cam.position, CAM.at); CAM.at.copy(t); camSpeed(t, yaw, dt);
  // in a room, or on the way through its doorway (87-rooms.js)
  const sol = roomSolve(t, yaw, pitch, dist, dt); if (sol) return sol;
  // hidden behind a big thing for a while: it turns (S.yaw), lifts a little (SEE.lift) or comes to your side of it (87-see.js)
  camSee(t, pitch, dist, dt);
  // on a threshold the street's camera stays in the street: it turns around the place just before the door (87-rooms.js)
  if (CAM.door) t = doorAnchor(CAM.door, t, CAM.at);
  let lift = 0;
  // the mountains begin 162 away from the keep: nearer than that there is no rock
  const far = Math.hypot(t.x, t.z) + dist > 160, min = vol?.closed ? CAM_NEAR : CAM_MIN;
  if (far && !vol?.closed) {
    // the lowest pitch that leaves the whole distance free (looking a little further and higher, so the eased camera stays ahead of the rock), a small
    // lift at most (CAM_OVERLIFT, as over a house); if none does, the one that leaves the most: before a cliff the camera comes closer, it does not go up it
    let best = 0.01; const reach = (p) => Math.min(dist, clearDist(t, ...camDir(yaw, p), dist + CAM_AHEAD, CAM_OVER + CAM_AHEAD / 2));
    for (let l = 0; l <= CAM_OVERLIFT + 0.001; l += CAM_STEP) { const p = Math.min(CAM_TOP, pitch + l), d = reach(p); if (d > best + 0.01) { best = d; lift = p - pitch; } if (d >= dist || p >= CAM_TOP) break; }
    // (the exact lift, not the next CAM_STEP: a step is 2 m of camera at 27 m)
    if (lift > 0 && best >= dist) { let a = Math.max(0, lift - CAM_STEP), b = lift; for (let i = 0; i < 5; i++) { const m = (a + b) / 2; if (reach(pitch + m) >= dist) b = m; else a = m; } lift = b; }
    // over the hills it is kept for CAM_KEEP seconds, then given back slowly: it does not go down between two bumps
    const H = CAM.hill ??= { l: 0, at: -9 }; if (CAM.cutAt === simT) H.l = 0; if (lift >= H.l) { H.l = lift; if (lift > 0) H.at = simT; } else if (simT - H.at > CAM_KEEP) H.l += (lift - H.l) * (1 - Math.exp(-dt * 0.6)); lift = H.l;
  }
  { SOON.live = true; const ask = boxAsk(t, yaw, pitch, CAM.was, dist), R = CAM.row ??= { ask: 0, x: 0, z: 0, yaw: 0 }; SOON.live = false;
    { const hand = yaw - (SEE.sum ?? 0), gone = Math.hypot(t.x - R.x, t.z - R.z) > CAM_ROW || Math.abs(hand - R.yaw) > 0.05 || CAM.cutAt === simT; if (ask > 0.01) { R.ask = gone ? ask : Math.max(ask, R.ask); R.x = t.x; R.z = t.z; R.yaw = hand; } else if (gone) R.ask = 0; }
    lift = Math.max(lift, R.ask, SEE.lift); }
  // (on a cut it looks over at once)
  if (CAM.cutAt === simT) CAM.lift = lift;
  if (lift > CAM.lift) { if (lift > CAM.lift + 0.02) CAM.liftAt = simT; CAM.lift += (lift - CAM.lift) * (1 - Math.exp(-dt * 14)); }
  else if (simT - CAM.liftAt > CAM_HOLD) CAM.lift += (lift - CAM.lift) * (1 - Math.exp(-dt * CAM_BACK));
  let p = Math.min(CAM_TOP, pitch + CAM.lift); const need = Math.min(dist, min) - 0.01;
  // rule 8 on its way round you: the camera is its own until it has arrived (seeOrbit, 87-see2.js)
  if (SEE.own) { const own = seeOrbit(t, null, pitch, dist, dt, lift); if (own) return own; }
  // how far the camera may go that way: the rock (the mountains only), then the big things
  const free = (y, want) => { const ray = camDir(y, p), d = far ? clearDist(t, ...ray, want, CAM_OVER, CAM_TIGHT) : want; return d ? boxLimit(t, ray, CAM.was, d, camOver) : 0; };
  // a wall or a cliff right behind you: the camera slides round you along it (the same turn as in a room, 87-rooms.js), it does not climb
  // (first the turn that leaves CAM_EASY, so that it slides along the wall at a distance instead of standing on your head; in a nook that has no such
  // room, the one that leaves CAM_MIN, as in a room. Asked at the whole distance: a camera that stands beyond a wall has all its room, it does not turn)
  const easy = vol?.closed || CAM.out ? need : Math.min(dist, CAM_EASY) - 0.01; let fx = easy > need ? camFix((y) => free(y, dist), yaw, p, easy, CAM_FLAT) : null;
  const eased = !!fx && fx[2] >= easy; if (!eased) fx = camFix((y) => free(y, need + 0.01), yaw, p, need, CAM_FLAT);
  let turn = fx[0]; const room = fx[2];
  // (a little more than the smallest: 0.9 m from a wall only the rays within 3° of it are 6 m long, and the eased turn is behind your hand by more than that)
  if (eased && turn && free(yaw + turn + Math.sign(turn) * CAM_LEAD, dist) >= easy) turn += Math.sign(turn) * CAM_LEAD;
  camTurn(turn, dt, eased ? easy + 0.3 : CAM_MIN + 0.3);
  // (the cut that brought it to your side of what hid you, 87-see.js: its slide along that wall and the room that leaves are part of the cut,
  // not half a second on your head: CAM_HOLD is not owed)
  if (SEE.cutAt === simT) CAM.turn = turn;
  let lim = free(yaw + CAM.turn, dist); if (SEE.cutAt === simT) CAM.cap = CAM.was = lim;
  // whatever the easing says, never squeezed while there is room
  if (lim < need - CAM_SLACK && room > lim + 0.05 && CAM.turn !== turn) { CAM.turn = turn; lim = free(yaw + turn, dist); }
  // and never in the thing it is lifting over: if the eased lift is not there yet, it is taken whole
  if (camOver.size && lift > CAM.lift + 0.01 && boxLimit(t, camDir(yaw + CAM.turn, p), CAM.was, dist) < lim - 0.01) { CAM.lift = lift; p = Math.min(CAM_TOP, pitch + lift); lim = free(yaw + CAM.turn, dist); }
  return [camDir(yaw + CAM.turn, p), camCap(Math.max(CAM_TIGHT, lim), dist, dt, CAM_HOLD, CAM_BACK, need)];
}
// the turn a wall asks for (camFix): fast while the camera is squeezed, gently else (ROOM_SWING); held ROOM_HOLD, then back like the rest
export function camTurn(turn, dt, squeezed = CAM_MIN + 0.3) {
  // (from one side to the other it goes the shortest way round, not back through the middle)
  if (TIGHT.short && Math.abs(turn - CAM.turn) > Math.PI) CAM.turn += Math.sign(turn - CAM.turn) * 2 * Math.PI;
  if (Math.abs(turn) > Math.abs(CAM.turn) + 1e-3 || turn * CAM.turn < 0) { CAM.turnAt = simT; CAM.turn += (turn - CAM.turn) * (1 - Math.exp(-dt * (CAM.was < squeezed ? 20 : ROOM_SWING))); }
  else if (simT - CAM.turnAt > ROOM_HOLD) { CAM.turn += (turn - CAM.turn) * (1 - Math.exp(-dt * ROOM_BACK)); if (Math.abs(CAM.turn) < 0.002) CAM.turn = 0; }
}
// closer at once; back slowly, and only `hold` after the last time it came closer. With nothing in the way it is simply the distance you asked.
// Squeezed under `floor` (CAM_MIN, where a wall left less), it is back at `floor` as soon as there is room: that wait is not kept
export function camCap(lim, dist, dt, hold, back, floor = 0) {
  if (lim < CAM.cap) { if (lim < CAM.cap - 0.05 && lim < dist - 0.05) CAM.pullAt = simT; CAM.cap = lim; CAM.free = lim >= dist - 0.01; }
  else if (CAM.free && lim >= dist - 0.01) CAM.cap = dist;
  else if (simT - CAM.pullAt > hold) { CAM.cap += (lim - CAM.cap) * (1 - Math.exp(-dt * back)); if (lim >= dist - 0.01 && dist - CAM.cap < 0.05) { CAM.cap = dist; CAM.free = true; } }
  CAM.cap = Math.min(Math.max(CAM.cap, Math.min(lim, floor)), dist); CAM.was = CAM.cap;
  return CAM.cap;
}
// never under the ground of a pit or of the water (the rock has its own test): the lowest the camera may be there
export function camFloor(x, z) { let g = -9; for (const [a, b] of [[0, 0], [CAM_SIDE, 0], [-CAM_SIDE, 0], [0, CAM_SIDE], [0, -CAM_SIDE]]) g = Math.max(g, Math.min(0, groundAt(x + a, z + b))); return g + CAM_FLOOR; }
// which place you are in (by your feet), and what it asks: called once a frame before camSolve. A room (87-rooms.js) or a volume.
// The pitch a place forced on you is given back when you leave it: outdoors you find the view you had
export function camRegime(p) {
  tmp2.set(p.x, CAM.foot ?? p.y, p.z); const was = CAM.b;
  camIn(tmp2); if (CAM.b !== was) CAM.pullAt = CAM.liftAt = -9;
  // into a building or out of one: the camera does not travel through the wall, it cuts (once the pitch of the new place is known, below)
  // (between a room and the stair that goes down from it there is no wall: it swings, camera-rooms.js)
  const cut = CAM.b !== was && !CAM.b?.cam.swing && !was?.cam.swing && ((was && !was.cam.under) || (CAM.b && !CAM.b.cam.under));
  CAM.vol = CAM.b || S.st || S.tp || S.follow ? null : CAM_VOLS.find((v) => v.in(tmp2)) ?? null;
  const range = CAM.b ? CAM.b.cam.pitch : CAM.vol?.pitch;
  if (range) { CAM.pitch0 ??= S.pitch; S.pitch = Math.min(range[1], Math.max(range[0], S.pitch)); }
  else if (CAM.pitch0 !== null) { S.pitch = CAM.pitch0; CAM.pitch0 = null; }
  if (cut) camCut(p, was);
  return CAM.vol;
}
// the camera changes sides of a building's wall: one cut, to its solved place on the other side.
// Walked in through the door: it stands behind you and looks into the room along the door's axis, whatever it looked at in the street
// (the keys you hold keep the way you were going until you let go: camWalk sees the cut, CAM.cutAt.)
function camCut(p, was) {
  const b = CAM.b; camGlideStart(b, was);
  if (b?.leaf && !was && CAM.cutAt !== simT) { const d = b.yaw - S.yaw, to = S.yaw + Math.atan2(Math.sin(d), Math.cos(d)); CAM.walk = (CAM.walk ?? 0) + S.yaw - to; S.yaw = to; }
  camTarget.set(p.x, (CAM.foot ?? p.y) + 1.5, p.z); curLook.copy(camTarget);
  CAM.cap = null; CAM.lift = 0; CAM.turn = 0; CAM.free = true; CAM.pullAt = CAM.liftAt = CAM.turnAt = -9; CAM.pass = null; CAM.lastG = null;
  camOutStart(p, was);
  S.cy = S.yaw; S.cp = S.pitch; S.cd = camWish(); CAM.cutAt = simT;
  if (!camGliding()) { cam.fov = b ? FOV_IN : FOV; cam.updateProjectionMatrix(); }
}
// OUT OF A BUILDING BY ITS DOOR: the street's camera begins behind you on the door's axis, between the wall and you (CAM_MIN: camIn waited for that room),
// as the room's was: you look where you walk. It backs off as you leave the wall. Until 28/12 it took its whole distance at once, beyond the
// hall you left (hidden), and that was avoided by giving back the turn of rule 10: you came out facing the door. While you are within CAM_EASY of
// the wall it does not slide aside for more room (that is a turn too), and keeps the room's wider view (FOV_IN); your hand, or a walk along the wall, ends that
function camOutStart(p, was) {
  CAM.out = null; const g = was?.leaf && !CAM.b && !SW_OUTOLD && !S.tp && !S.st && !S.follow && !S.intro ? was.cam?.gates[0] : null; if (!g) return;
  const u = gateU(g, p); if (u > g.depth + CAM_THRESH + 2 || gateV(g, p) > CAM_JAMB + 1) return;
  const d = was.yaw + Math.PI - S.yaw, a = Math.atan2(Math.sin(d), Math.cos(d)); S.yaw += a; SEE.sum += a; if (SEE.yaw != null) SEE.yaw += a; /* (the camera's own turn, not your hand's) */ CAM.walk = 0; if (!doorAir(g, p)) return; // (you stopped in the doorway, CAM_LINGER: no room behind you, rule 2 finds it)
  CAM.out = { g, yaw: S.yaw }; CAM.cap = CAM.was = CAM_MIN; CAM.free = false;
}
function camOutTick(t) { const o = CAM.out; if (o && (CAM.b || S.tp || S.st || S.follow || S.yaw !== o.yaw || gateU(o.g, t) > o.g.depth + CAM_GAP + CAM_EASY || gateV(o.g, t) > CAM_EASY)) CAM.out = null; }
// the heading of the keys (rule 9): « forward » is away from the camera as the screen shows it now (the camera's own matrix: its slide along a wall,
// its place before a door and its glides are in it). A key pressed starts from there. While the same direction keys stay down, your heading
// only turns by what the camera's yaw turns (not by the matrix: before a door the camera turns around the doorway, not around you, and a walk
// straight in was bent by 9°):
// - a cut (a threshold, a door's key, a teleport) and a glide (back from a « poste ») keep the way you were going in the world;
// - a turn of the hand, and the turn that brings you back in sight (camSee), are followed whole;
// - the slide along a wall (CAM.turn) is followed as fast as a hand turns the camera at most (KEY_FOLLOW: all the way round in 5 s, the measure of
//   CAM_LEAD), less what the yaw itself turns in that frame; what is faster (the camera squeezed against a wall swings round in 0.15 s) is a cut
//   for the keys held: K.part is what they follow of it.
// sig: which direction keys are down (any change is a new press).
export const KEYS = { sig: 0, at: -9, head: 0, part: 0, turn: 0, cy: 0, cut: null }, KEY_FOLLOW = 1.26;
export function camWalk(held, sig = 1, dt = 0) {

  // (a test that steers you in the world says where)
  if (CAM.steer != null) return CAM.steer;
  const K = KEYS, e = cam.matrixWorld.elements, H = Math.hypot(e[8], e[10]) > 1e-3 ? Math.atan2(e[8], e[10]) : S.cy + CAM.turn, turn = CAM.turn;
  const within = (v) => (turn >= 0 ? Math.min(Math.max(v, 0), turn) : Math.max(Math.min(v, 0), turn));
  if (!held || sig !== K.sig || simT - K.at > dt + 1e-6) { K.head = H; K.part = turn; }
  else if (CAM.cutAt !== K.cut || S.tr > 0) K.part = within(K.part);
  else {
    // (x: what the slide along a wall gives back to the yaw in this frame, rule 8's turn does it: the screen does not turn by it, nor do you)
    const dcy = S.cy - K.cy - (RF.sum - K.rf) /* (rule 10's turn is left out: you keep your way, 88-follow-glide.js) */, dtn = turn - K.turn, x = dcy * dtn < 0 ? Math.sign(dcy) * Math.min(Math.abs(dcy), Math.abs(dtn)) : 0, own = dcy - x;
    const most = Math.max(0, KEY_FOLLOW * dt - Math.abs(own)), slow = (v) => Math.min(most, Math.max(-most, v)), part = within(K.part + slow(dtn + x)); K.head += own + slow(part - K.part); K.part = part; }
  K.sig = sig; K.at = simT; K.turn = turn; K.cy = S.cy; K.cut = CAM.cutAt; K.rf = RF.sum;
  return K.head;
}
// the distance the camera asks for: your zoom in the open, less in a place with a regime; in a room, as far as the room goes (its reach) at
// the zoom you start with (CAM_ZOOM), nearer as you zoom in
export const CAM_ZOOM = 27;
export function camWish() {
  if (CAM.b) { const w = Math.max(CAM_MIN, CAM.b.cam.reach * Math.min(1, S.dist / CAM_ZOOM)); return TIGHT.wish?.(CAM.b.cam, w) ?? w; }
  return Math.min(S.dist, CAM.vol?.dist ?? 1e9);
}

/* ---------- what hides you: every Vox box that stands still, read once at start, kept in the cells of the collision grid ---------- */
export const OCC = { grid: new Map(), big: [], n: 0, tick: 0, live: { grid: new Map(), big: [] }, at: 0 };
// two sides of at least OCC_MIN: a trunk, a book on a shelf, a door; not a lantern's post (0.25) or a fence (0.24)
const OCC_MIN = 0.3, OCC_BIG = 6;
function occAdd(q, G = OCC) {
  const s = [q[3] - q[0], q[4] - q[1], q[5] - q[2]].sort((a, b) => b - a); if (s[1] < OCC_MIN || (q[6] !== "a" && q[6] !== "g")) return;
  const e = { q, seen: 0 }, i0 = Math.floor(q[0] / GC), i1 = Math.floor(q[3] / GC), j0 = Math.floor(q[2] / GC), j1 = Math.floor(q[5] / GC); OCC.n++;
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > OCC_BIG * OCC_BIG) return G.big.push(e);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = (i + 512) * 1024 + j + 512, a = G.grid.get(k); if (a) a.push(e); else G.grid.set(k, [e]); }
}
export const still = (o) => { for (let p = o; p && p !== scene; p = p.parent) if (p.position.lengthSq() > 1e-9 || p.rotation.x || p.rotation.y || p.rotation.z || p.scale.x !== 1) return false; return true; };
export function occInit() {
  // (the timber band round a house is one box as wide as the house, drawn without its top and bottom, 35-buildings.js: the walls behind it hide you,
  // the band itself hides nothing. Kept, it was a ceiling at 3.1 m for the silhouette's rays: in a house you counted as hidden from any camera above it)
  const band = (q) => q[4] - q[1] < 0.31 && buildings.some((b) => Math.abs(q[0] - b.x0 + 0.1) < 0.01 && Math.abs(q[2] - b.z0 + 0.1) < 0.01 && Math.abs(q[3] - b.x0 - b.w - 0.1) < 0.01 && Math.abs(q[5] - b.z0 - b.d - 0.1) < 0.01);
  scene.traverse((o) => { if (o.userData.bx && still(o)) { o.userData.occ = true; for (const q of o.userData.bx) if (!band(q)) occAdd(q); } });
  // what is not made of boxes (the waterfall's sheet) hides you by the box it declared
  for (const q of hides.list ?? []) occAdd([...q, "a"]);
}
// what was built since (a pile redrawn as letters come, a shelf refilled): read again twice a second, kept apart so that what is gone is forgotten
const OCC_EVERY = 0.5;
function occLive() {
  if (simT - OCC.at < OCC_EVERY) return; OCC.at = simT; const L = OCC.live; L.grid.clear(); L.big.length = 0;
  for (const c of scene.children) { if (c.userData.occ || c.isMesh || c.isLight) continue; c.traverse((o) => { if (o.userData.bx && !o.userData.occ && still(o)) for (const q of o.userData.bx) occAdd(q, L); }); }
}
// is the way from a to b closed by a box that stands or by the ground
export function occluded(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz), ux = dx / len, uy = dy / len, uz = dz / len, max = len - 0.45, tick = ++OCC.tick; if (max <= 0) return false;
  const hit = (e) => { if (e.seen === tick) return false; e.seen = tick; const q = e.q; let t0 = 0, t1 = max;
    if (Math.abs(ux) < 1e-6) { if (a.x < q[0] || a.x > q[3]) return false; } else { let p = (q[0] - a.x) / ux, r = (q[3] - a.x) / ux; if (p > r) [p, r] = [r, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, r); if (t0 > t1) return false; }
    if (Math.abs(uy) < 1e-6) { if (a.y < q[1] || a.y > q[4]) return false; } else { let p = (q[1] - a.y) / uy, r = (q[4] - a.y) / uy; if (p > r) [p, r] = [r, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, r); if (t0 > t1) return false; }
    if (Math.abs(uz) < 1e-6) { if (a.z < q[2] || a.z > q[5]) return false; } else { let p = (q[2] - a.z) / uz, r = (q[5] - a.z) / uz; if (p > r) [p, r] = [r, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, r); if (t0 > t1) return false; }
    return true; };
  for (const e of OCC.big) if (hit(e)) return true; for (const e of OCC.live.big) if (hit(e)) return true;
  // the door leaves swing: their own collision boxes, as they are now
  for (const b of buildings) if (b.leaf && hit((b.leaf.occ ??= { q: b.leaf.q, seen: 0 }))) return true;
  // the cells the ray crosses, half a cell at a time, and the ground under it, a unit at a time
  let last = -1;
  for (let s = 0; ; s += GC / 2) { const e = Math.min(s, max), k = (Math.floor((a.x + ux * e) / GC) + 512) * 1024 + Math.floor((a.z + uz * e) / GC) + 512; if (k !== last) { last = k; const c = OCC.grid.get(k), l = OCC.live.grid.get(k); if (c) for (const o of c) if (hit(o)) return true; if (l) for (const o of l) if (hit(o)) return true; } if (s >= max) break; }
  for (let s = 1; s < max; s++) { const x = a.x + ux * s, y = a.y + uy * s, z = a.z + uz * s; if (y < 0 ? y < groundAt(x, z, y) : rockAt(x, y, z, 0)) return true; }
  return false;
}
// GHOST_ON of the 5 points hidden for GHOST_WAIT: the silhouette comes; GHOST_OFF or fewer for as long: it goes
export const GHOSTS = { on: false, n: 0, since: 0, pts: [[1.7, 0], [1.05, 0], [0.3, 0], [1.05, 0.32], [1.05, -0.32]] }, GHOST_ON = 3, GHOST_OFF = 1, GHOST_WAIT = 0.12;
export function ghostTick() {
  occLive(); let n = 0; const p = player.position, c = cam.position; tmp2.setFromMatrixColumn(cam.matrixWorld, 0); const rx = tmp2.x, rz = tmp2.z;
  if (player.visible) for (const [h, s] of GHOSTS.pts) { tmp.set(p.x + rx * s, p.y + h, p.z + rz * s); if (occluded(c, tmp)) n++; }
  GHOSTS.n = n; const want = n >= GHOST_ON ? true : n <= GHOST_OFF ? false : GHOSTS.on;
  if (want === GHOSTS.on) GHOSTS.since = simT; else if (simT - GHOSTS.since >= GHOST_WAIT) { GHOSTS.on = want; GHOSTS.since = simT; }
  GHOST.visible = GHOSTS.on;
  // the halo of what you follow shows through only while that thing itself is hidden (one ray to its middle)
  GHOST_F.visible = !!S.follow && occluded(c, tmp.copy(FOLLOW.pos).setY(FOLLOW.pos.y + 0.8));
}
// what you follow has no silhouette of its own: its halo (the ring and the diamond over it) shows through what stands in front, dithered like yours
let GHOST_F;

export function init() {
/* ---------- the camera: one place decides where it stands (camSolve), and when your silhouette shows (ghostTick) ----------
   THE RULES
   1. Nothing opens, nothing fades, ever: no roof, no wall, no floor, no tree, no rock.
   2. Outdoors the camera turns around you at the distance and pitch you chose. It only gives way to:
      - the rock of the mountains: a small lift (CAM_OVERLIFT) if that looks over it, else it comes closer;
      - a building you are not in, a rampart, a tower (any collision box at least CAM_THICK thick and CAM_TALL tall): it never stands inside.
        If a small lift (CAM_OVERLIFT) is enough to look over it, it lifts; else it stops in front of the wall it would cross (one cut, then it stays
        on that side). The lift is taken only where the camera would stand in the thing, now or within CAM_SOON as you walk and turn (a house it
        only passes beside asks for nothing), and it is kept along a row of houses (CAM_ROW): never up and down house by house. If the thing stands wholly between you and the camera, the camera does not move at first: rule 8;
      - a place with its own regime (camVolume: the sewers, the cave, a market stall): a shorter distance, a pitch range.
      It never climbs over your head: with a wall or a cliff nearer than CAM_EASY behind you, it slides round you along it (camFix: the smallest
      turn that leaves CAM_EASY; in a nook with no such room, CAM_MIN), and gives the turn back slowly once there is room.
   3. A building is a closed place. While the camera's subject (you; what you follow; the « poste » you look at) is in a room, the camera is in
      that room (87-rooms.js): held by its walls, its ceiling and the floors between its storeys, CAM_GAP from each. Against a wall it comes
      closer; closer than CAM_MIN it slides round you along the wall as outdoors (a little higher or lower at most: ROOM_RISE), never over your head.
      Over the edge of a floor of the room (the keep's upper floor, seen from its stair) it takes that small rise rather than come closer, when the
      rise is enough to keep its distance (edgeRise, 87-rooms.js).
   4. A threshold is crossed in one move, never by squeezing through it (camIn, 87-rooms.js): a glide where its way
      is free air, straight through the doorway (camGlide, 88-follow-glide.js) or round and over what is in the way (88-glide-sweep.js), both ways;
      else one cut, which keeps the heading. Walking into a building, the street's camera stays
      in the street until you are CAM_THRESH past the wall (or have stopped there for CAM_LINGER); then it is in the room, behind you, looking
      in along the door's axis whatever it looked at outside (the keys you hold keep their heading until you let go: rule 9). Walking out, the room's camera stays in the
      room until the street has CAM_MIN for its own. E and Échap at a door glide too; the map, a follow that starts or ends in a room: a cut.
      Only the doorways of the rooms under the ground (the crypt's passage) are glided through, under their lintel, within CAM_PASS seconds.
   5. It comes closer at once and goes back slowly, CAM_HOLD seconds after the last time it had to come closer: never both ways in that time.
   6. It looks at the floor you stand on, not at your jump: in the air, its target stays at the height you left.
   7. Behind something, your shape shows through, dithered, only while most of you is hidden (GHOST_ON of the 5 points
      of your body, for GHOST_WAIT seconds): a post, a trunk's edge or a table's corner in front of you never brings it up.
   8. Most of you hidden (the same count) for a moment (SEEP.wait: 0.25 s since 25/12, a setting), the camera goes round you to the nearest view that
      sees you (camSee, seeRoom, seeOrbit, 87-see2.js): a turn, eased in and out, never a cut. In the open only a big thing that stands wholly
      between you and the camera asks for it (a building, a rampart, a wall: what rule 2 never enters; not a post, a trunk, a tree, an awning);
      in a room anything does (a press, a pillar, a storey), and the turn stays in the room. On its way it stays in the free air it is in
      (never in a big thing, never through one; where the air narrows it comes closer and goes back out after) and moves SEE_LIN × dt in a
      frame at most. The view is one rule 2 (rule 3) keeps without a turn of its own, at the distance you chose first, nearer only with none
      such; with no view it can reach, it stays and your silhouette shows. A small lift at most (CAM_OVERLIFT), never over your head, nothing
      opens (rule 1). The turn becomes the yaw you asked: nothing is given back. Your hand wins: a drag stops it where it is, and it waits
      2 × SEEP.wait after the last. No loop: nothing begins while you are seen, a view it left is not gone back to while you stand there.
   9. The keys go where the screen shows (camWalk): a direction key pressed takes you away from the camera (« forward »), as it stands at
      that frame, whatever moved it (a cut, a slide along a wall, rule 8, a glide). While the same direction keys stay down, a cut and a
      glide keep the way you were going in the world (no U-turn on a threshold), until you let go or change keys; a slow turn (your hand,
      rule 8, the slide along a wall up to a hand's speed) is followed, so forward stays forward on the screen.

  10. In a room the camera comes behind the way you walk, so that what you walk to is in the picture (roomFollow, 88-follow-glide.js): a turn
      of the yaw at rule 8's speed, begun once you have walked a step and a width one way; the keys you hold keep their way in the world.
      With a wall at your back it takes the nearest side that has room (the top of the keep's stair: it looks at the floor you walk onto).

   THE CONTRACT, for whoever adds a room, a place or an object
   - A building made with hall() and finish() needs nothing: its room is the inside of its walls under its ceiling, its doorway is its door.
   - A floor inside it (a storey, a gallery): one line per slab, storey(b, [x0, y0, z0, x1, y1, z1]). Below it the slab is a ceiling for the
     camera, above it a floor. The stair needs nothing.
   - A room that is not a hall (a crypt, a cellar): camRoom(b, { box: [x0, floor, z0, x1, ceiling, z1], gates: [{ s: "n" | "s" | "e" | "w",
     a0, a1 (along that wall), y1 (the lintel), depth (the wall's thickness, or the passage's length), yard: the box of free air beyond
     (omit it when the doorway gives on the open) }], under: true if it lies below the ground }). Real walls and a real ceiling, as always.
     `b` is the building, or any object with a name for a place that is none (a stair well: its box goes up to the sky).
   - A place open to the sky with walls around (a pit, a well) or a low cover (an awning) declares a regime:
     camVolume({ name, in: (p) => …, dist, pitch: [lo, hi], closed: true if it has a rock ceiling }). `in` gets your feet.
   - A building with no walls (a stall): b.airy = true. The camera treats it as the open.
   - A big thing the camera must not enter needs nothing if it has a collision box (solid()) 1.5 thick and 3 tall or more.
   - Something that hides you and is not made of Vox boxes (a sheet of water): hides([x0, y0, z0, x1, y1, z1]).
   - The door of a hall swings away from whoever comes (90-loop.js); its collision box and what it hides follow the leaf. It stays open
     while the room's camera stands in its swing.
   - Tests: tools/camtest.sh (walks in the open; hidLong and turns measure rule 8), tools/roomtest.sh (every room), tools/doortest.sh (thresholds,
     walls, stairs: fails must be 0), tools/keytest.sh (rule 9: where the keys take you on the screen after every kind of camera move: fails must be 0).
     tools/lifttest.sh (straight walks in the streets and the yard: short and idle lifts must be 0), tools/stwalk.sh (door to every « poste »), tools/glide.sh
     (the door test with the glides counted), #stairtop (97-cam7test.js).
     tools/seetest.sh (rule 8 standing still, 24 places: re, jumps must be 0), #seerooms (the same in every room), #seetrace=x,z,yaw (a trace).
     To try by hand: #seewait=s #seeturn=rad/s (its two settings, also in Options).
     The three replay the same kingdom every run (Math.random seeded, 00-boot.js; #seed=N for another one). A « poste » is looked at from where
     nothing stands before its parts (stView, 65-views.js): tools/attr.sh "jour&dbg&proprio&stpick" stpick 120000 1280,720 counts the parts reached. */
CAM = { door: null, walk: 0, foot: null, cap: null, lift: 0, turn: 0, turnAt: -9, pullAt: -9, liftAt: -9, vol: null, free: true, was: 27, at: new T.Vector3(), b: null, g: null, pass: null, subj: null, pitch0: null };
// the sewers: an open pit, seen from above like a room (lower, its own rim would hide you). The cave: a low room under the rock, the camera stays in it
camVolume({ name: "sewers", in: (p) => !SEW.live && inSewer(p.x, p.z) && p.y < -0.5, dist: 20, pitch: [0.7, 1.45] });
camVolume({ name: "cave", in: (p) => inCave(p) && p.y < 5, dist: 9, pitch: [0.1, 1.2], closed: true });
camVolume({ name: "stall", in: () => !!S.room?.airy, dist: 9, pitch: [0.1, STALL_PITCH] });
// what you follow has no silhouette of its own: its halo (the ring and the diamond over it) shows through what stands in front, dithered like yours
GHOST_F = GHOST.clone(); GHOST_F.onBeforeCompile = GHOST.onBeforeCompile; ghost(HALO, GHOST_F);
}
