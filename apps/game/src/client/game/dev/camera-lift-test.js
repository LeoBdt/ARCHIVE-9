import { onceIn } from "../ui/loading-screen.js";
import { T, V } from "../engine/boot.js";
import { S, cam, hv, scene } from "../engine/three-setup.js";
import { tmp, tmp2 } from "../engine/labels.js";
import { STREETS, STREET_ENDS } from "../world/town.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { keep } from "../world/castle.js";
import { player } from "../actors/people.js";
import { enterRoom, leaveSt, shown, unfollow } from "../camera/views.js";
import { OLX, aidList, hitKey, hk } from "../ui/pointing.js";
import { KUP } from "../world/keep-rooms.js";
import { PLACES } from "../ui/map.js";
import { drawnBefore } from "./pick-check.js";
import { PH, floorAt, moveP } from "../actors/physics.js";
import { CAM, GHOSTS, GHOST_ON, boxLimit, camDir } from "../camera/camera.js";
import { roomOf } from "../camera/camera-rooms.js";
import { SEE } from "../camera/see-player-base.js";
import { seeAng } from "../camera/see-player.js";
import { arrivalEnd } from "../camera/arrival.js";
import { RF } from "../camera/glide.js";
import { camTarget, clk, frame } from "../engine/loop.js";

/* ---------- cam7 tests (25/12): the lifts of the camera in the streets, the walk from a door to each « poste » ----------
   #lifttest[=name,…]   straight walks with no hand on the camera (the town's roads both ways, the castle's yard), the camera behind you and
     0.3 rad off on each side, at the zoom you start with; the two off again lower and nearer (pitch 0.3, 20 m: Léo's three pictures). Read body[data-lifttest] (tools/lifttest.sh). Per walk:
     lifts: how often the camera rose more than LT_UP above the pitch asked · short: those that were back down within LT_SHORT seconds (the
     up-and-down of Léo's three pictures) · idle: those begun while you were seen and the camera, without the lift, would have stood in nothing
     elMax: the highest it went above the pitch asked (rad) · where: the place and second of the first ones
   #lifttest=…&lifttrace=name   also body[data-lifttrace]: every 6th frame of that walk (s, x, z, pitch of the camera, its height, lift, rule 8's lift, hidden points)
   #stwalk[=room,…]     every « poste » of every room: in by the door, a straight walk to the place before it, a second standing there.
     Read body[data-stwalk] (tools/stwalk.sh): on = its parts on the screen, seen = of those, not hidden by something drawn; door: metres from
     the doorway to the « poste »; turn: what the camera turned by itself on the way (rad). */
// LT_UP: a third of the small lift (CAM_OVERLIFT): 3 m of height at the zoom you start with. LT_SHORT: the time to walk past a house and its gap (21 m at 8 a second)
const LT_UP = 0.12, LT_SHORT = 2.6;
function c7run(fn) { const real = clk.getDelta; if (typeof arrivalEnd === "function" && S.intro) arrivalEnd(); frame.noDraw = true; clk.getDelta = () => 1 / 60; try { fn(); } finally { clk.getDelta = real; frame.noDraw = false; clk.getDelta(); } }
function c7place(x, z, yaw, pitch = 0.4, dist = 27) {
  if (S.st) leaveSt(false); unfollow(); S.keys.clear(); S.tp = null; player.position.set(x, floorAt(x, z, groundAt(x, z) + 0.4), z); PH.vy = 0; PH.ground = true;
  Object.assign(S, { yaw, pitch, dist, cy: yaw, cp: pitch, cd: dist }); for (let i = 0; i < 240; i++) frame();
}
// one step of a straight walk towards [x, z]: false once there (or stuck)
function c7step(to, v = 8) { const p = player.position, dx = to[0] - p.x, dz = to[1] - p.z, l = Math.hypot(dx, dz); if (l < 0.25) return false; const s = Math.min(l, v / 60), bx = p.x, bz = p.z; moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); return Math.hypot(p.x - bx, p.z - bz) > s * 0.2 || (c7step.idle = (c7step.idle ?? 0) + 1) < 60; }
function liftWalks() {
  const W = {}, add = (name, a, b) => { for (const [off, lab, pitch, dist] of [[0, "behind"], [0.3, "+0.3"], [-0.3, "-0.3"], [0.3, "+0.3 low near", 0.3, 20], [-0.3, "-0.3 low near", 0.3, 20]]) W[`${name}, camera ${lab}`] = { a, b, yaw: Math.atan2(a[0] - b[0], a[1] - b[1]) + off, pitch, dist }; };
  for (const x of [-2.5, 0, 2.5]) { add(`main road north x ${x}`, [x, 172], [x, 66]); add(`main road south x ${x}`, [x, 66], [x, 172]); }
  for (const z of STREETS) for (const o of [-2, 2]) { add(`street z ${z + o} east`, [STREET_ENDS[0], z + o], [STREET_ENDS[1], z + o]); add(`street z ${z + o} west`, [STREET_ENDS[1], z + o], [STREET_ENDS[0], z + o]); }
  // the yard: in by the gate, along the south rampart both ways, up both sides, past the keep
  for (const [n, a, b] of [["yard gate in", [0, 58], [0, 14]], ["yard gate out", [0, 14], [0, 58]], ["yard south west", [0, 40], [-47, 42]], ["yard south east", [0, 40], [47, 42]], ["yard west up", [-47, 42], [-47, -40]], ["yard west down", [-47, -40], [-47, 42]], ["yard east up", [47, 42], [47, -40]], ["yard east down", [47, -40], [47, 42]], ["yard keep west", [-14, 10], [-14, -44]], ["yard keep east", [14, 10], [14, -44]], ["yard north", [-40, -46], [40, -46]], ["yard across", [-40, 20], [40, 20]]]) add(n, a, b);
  return W;
}
function liftTest(only) {
  const out = {}, trn = hv("lifttrace") ? decodeURIComponent(hv("lifttrace")) : null, trace = [];
  c7run(() => {
    for (const [name, w] of Object.entries(liftWalks())) {
      if (only && !only.some((o) => name.startsWith(o))) continue;
      c7place(w.a[0], w.a[1], w.yaw, w.pitch, w.dist); c7step.idle = 0;
      let n = 0, lifts = 0, short = 0, idle = 0, elMax = 0, up = CAM.lift + SEE.lift > LT_UP / 2 ? { t: -99 } : null, hidAt = -9, stoodIn = -9; /* (a lift it starts with is no event) */ const where = [];
      for (let rest = 60; rest > 0; ) {
        if (!c7step(w.b)) rest--; frame(); n++;
        const c = cam.position, d = c.distanceTo(CAM.at), el = Math.asin(Math.max(-1, Math.min(1, (c.y - CAM.at.y) / Math.max(0.01, d)))) - S.cp, t = n / 60;
        if (GHOSTS.n >= GHOST_ON) hidAt = t;
        // would the camera stand in a big thing on the ray asked, with no lift
        if (boxLimit(CAM.at, camDir(S.cy + CAM.turn, S.cp), 0, S.cd) < S.cd - 0.01) stoodIn = t;
        elMax = Math.max(elMax, el);
        if (!up && el > LT_UP) { up = { t, idle: t - hidAt > 0.5 && t - stoodIn > 0.1 }; lifts++; if (up.idle) idle++; if (where.length < 3) where.push(`${t.toFixed(1)} s at ${player.position.x.toFixed(0)},${player.position.z.toFixed(0)}${SEE.lift > 0.05 ? " rule 8" : ""}${up.idle ? " idle" : ""}`); }
        else if (up && el < LT_UP / 2) { if (t - up.t < LT_SHORT) short++; up = null; }
        if (trn && name.startsWith(trn) && n % 6 === 0) trace.push([t, player.position.x, player.position.z, el + S.cp, c.y, CAM.lift, SEE.lift, GHOSTS.n, CAM.row?.ask ?? 0, CAM.was, SEE.own ? 1 : 0, S.yaw].map((v) => +v.toFixed(2)).join(" "));
      }
      out[name] = { s: +(n / 60).toFixed(1), lifts, short, idle, elMax: +elMax.toFixed(2), where: where.join(" | ") };
    }
  });
  document.body.dataset.lifttest = JSON.stringify(out); if (trn) document.body.dataset.lifttrace = trace.join(" ;; ");
}

// ---- #stwalk
function c7walkTo(to, each, v = 8) { c7step.idle = 0; while (c7step(to, v)) { frame(); each?.(); } }
// the share of a room's floor (a 1 m grid) that is in the picture
function c7floorSeen(b) { const q = roomOf(b)?.box; if (!q) return 0; let n = 0, ok = 0; cam.updateMatrixWorld(); for (let x = q[0] + 0.5; x < q[3]; x++) for (let z = q[2] + 0.5; z < q[5]; z++) { n++; tmp.set(x, q[1] + 0.05, z).project(cam); if (tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1) ok++; } return n ? ok / n : 0; }
function stWalk(only) {
  const out = {}, near = [];
  c7run(() => {
    for (const b of buildings) {
      if (b.closed || !b.leaf || !b.stations?.length || (only && !only.some((o) => b.name.includes(o)))) continue;
      const g = roomOf(b).gates[0], inner = V(b.door.x, 0, b.door.z).addScaledVector(b.out, -1), half = (b.out.x ? b.w : b.d) / 2, p1 = b.mid.clone().addScaledVector(b.out, Math.max(0, half - 5.5));
      for (const st of b.stations) {
        if (!(st.on?.() ?? true)) continue;
        const up = typeof KUP !== "undefined" && KUP.list?.includes(st), dir = tmp2.subVectors(st.cam, st.look).setY(0); if (dir.lengthSq() < 0.01) dir.copy(b.out); dir.normalize();
        // where you stand before it: 2 m from what it shows, on its camera's side
        const T_ = [st.look.x + dir.x * 2, st.look.z + dir.z * 2], s0 = V(b.door.x, 0, b.door.z).addScaledVector(b.out, 8), yaw = Math.atan2(b.out.x, b.out.z);
        c7place(s0.x, s0.z, yaw); const sum0 = RF.sum, see0 = SEE.turns;
        c7walkTo([p1.x, p1.z]); const view = c7floorSeen(b);
        if (up) for (const w of [[4, -38.2], [9.2, -38.2], [9.2, -27.7]]) c7walkTo(w);
        c7walkTo(T_); for (let i = 0; i < 90; i++) frame();
        scene.updateMatrixWorld(); cam.updateMatrixWorld(); OLX.at = -1e9;
        const hots = st.hots.filter((m) => shown(m)), c = new T.Vector3(); let on = 0, seen = 0;
        for (const m of hots) { m.getWorldPosition(c); tmp.copy(c).project(cam); if (tmp.z < 1 && Math.abs(tmp.x) < 0.95 && Math.abs(tmp.y) < 0.95) { on++; if (!drawnBefore(c, m)) seen++; } }
        const reach = aidList().some((a) => a.k === hitKey({ st })) ? 1 : 0, dDoor = Math.hypot(T_[0] - inner.x, T_[1] - inner.z), dLook = Math.hypot(st.look.x - inner.x, st.look.z - inner.z), got = Math.hypot(player.position.x - T_[0], player.position.z - T_[1]);
        out[`${b.name} : ${st.name}`] = { parts: hots.length, on, seen, reach, door: +dDoor.toFixed(1), look: +dLook.toFixed(1), short: +got.toFixed(1), turn: +(RF.sum - sum0).toFixed(2), rule8: SEE.turns - see0, hid: GHOSTS.n >= GHOST_ON ? 1 : 0, view: +view.toFixed(2), up: up ? 1 : 0 };
      }
    }
  });
  document.body.dataset.stwalk = JSON.stringify(out);
}


// ---- #stairtop: up the keep's stair with no hand on the camera, from four views; where the camera is once you stand on the upper floor (body[data-stairtop])
//   d: its distance · up: how high over your chest · wall: how far from the nearest wall of the hall · floor: the share of the upper floor in the picture · face: the angle
//   between where it looks and the way to the floor's middle (°)
function stairTop() {
  const out = {};
  c7run(() => {
    for (const rel of [0, 90, -90, 180]) {
      enterRoom(keep); for (let i = 0; i < 30; i++) frame(); player.position.set(4, floorAt(4, -34, 0.4), -34); S.yaw = S.cy = Math.PI + (rel * Math.PI) / 180; S.pitch = 0.4; S.dist = 27; for (let i = 0; i < 60; i++) frame();
      for (const w of [[4, -38.2], [9.2, -38.2], [9.2, -27.7], [4, -24]]) c7walkTo(w); for (let i = 0; i < 120; i++) frame();
      const c = cam.position, P = player.position, f = keep.slabs[0], q = roomOf(keep).box, mid = [(f[0] + f[3]) / 2, (f[2] + f[5]) / 2]; let n = 0, ok = 0; cam.updateMatrixWorld();
      for (let x = f[0] + 0.5; x < f[3]; x++) for (let z = f[2] + 0.5; z < f[5]; z++) { n++; tmp.set(x, f[4] + 0.05, z).project(cam); if (tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1) ok++; }
      const look = Math.atan2(P.x - c.x, P.z - c.z), want = Math.atan2(mid[0] - P.x, mid[1] - P.z);
      out[`camera ${rel}° at the foot`] = { d: +c.distanceTo(camTarget).toFixed(1), up: +(c.y - camTarget.y).toFixed(1), wall: +Math.min(c.x - q[0], q[3] - c.x, c.z - q[2], q[5] - c.z).toFixed(1), floor: +(ok / n).toFixed(2), face: Math.round((seeAng(look, want) * 180) / Math.PI), y: +P.y.toFixed(1), turned: +RF.sum.toFixed(2), rule8: SEE.turns };
    }
  });
  document.body.dataset.stairtop = JSON.stringify(out);
}

export function init() {
if (hk("lifttest")) liftTest(hv("lifttest")?.split(",").map(decodeURIComponent));
// #c7dump: the buildings (name, footprint, height, door side) for whoever writes a walk
if (hk("c7dump")) document.body.dataset.c7dump = buildings.map((b) => `${b.name}|${b.x0},${b.z0} ${b.w}×${b.d}×${b.h}|${b.side ?? "-"}|${b.kind ?? ""}${b.closed ? " closed" : ""}${b.slabs ? " slabs" : ""}`).join(" ;; ");
if (hk("stwalk")) onceIn(() => stWalk(hv("stwalk")?.split(",").map(decodeURIComponent)));
if (hk("stairtop")) stairTop();

// ---- two stills for a screenshot (the page then runs on from there): #stairview = up the keep's stair with no hand, standing on the upper floor;
// #walkview=K,J = in by the door of place K and a straight walk to its « poste » J
if (hk("stairview")) c7run(() => { enterRoom(keep); for (let i = 0; i < 30; i++) frame(); player.position.set(4, floorAt(4, -34, 0.4), -34); Object.assign(S, { yaw: Math.PI, cy: Math.PI, pitch: 0.4, dist: 27 }); for (let i = 0; i < 60; i++) frame(); for (const w of [[4, -38.2], [9.2, -38.2], [9.2, -27.7], [6, -25]]) c7walkTo(w); for (let i = 0; i < 90; i++) frame(); });
if (hv("walkview")) c7run(() => {
  const [K, J] = hv("walkview").split(",").map(Number), b = PLACES[K][2], st = b.stations[J], half = (b.out.x ? b.w : b.d) / 2, p1 = b.mid.clone().addScaledVector(b.out, Math.max(0, half - 5.5)), s0 = V(b.door.x, 0, b.door.z).addScaledVector(b.out, 8);
  const dir = tmp2.subVectors(st.cam, st.look).setY(0).normalize(), T_ = [st.look.x + dir.x * 2, st.look.z + dir.z * 2];
  c7place(s0.x, s0.z, Math.atan2(b.out.x, b.out.z)); player.rotation.y = Math.atan2(-b.out.x, -b.out.z);
  { c7walkTo([p1.x, p1.z]); c7walkTo(T_); }
  S.keys.clear(); for (let i = 0; i < 90; i++) frame();
});
}
