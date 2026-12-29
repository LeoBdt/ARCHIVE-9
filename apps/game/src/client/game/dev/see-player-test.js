import { onceIn } from "../ui/loading-screen.js";
import { T } from "../engine/boot.js";
import { HIT, S, UNIT, cam, hv, scene, simT } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { enterRoom, leaveSt, unfollow } from "../camera/views.js";
import { hk } from "../ui/pointing.js";
import { PLACES } from "../ui/map.js";
import { ZCAM } from "../emotes/zone-camera.js";
import { PH, blocked, floorAt } from "../actors/physics.js";
import { CAM, GHOSTS, GHOST_ON, OCC, camDir, camFloor, occluded, spanT } from "../camera/camera.js";
import { ROOM_TURN, roomAnchor, roomOf } from "../camera/camera-rooms.js";
import { SEE, SEE_HAND } from "../camera/see-player-base.js";
import { SEE_STEPS, seeAir, seeSeen } from "../camera/see-player.js";
import { arrivalEnd } from "../camera/arrival.js";
import { camTarget, clk, frame } from "../engine/loop.js";

// standing still at (x, z) with the camera you ask, `secs` seconds at 60 frames a second, nothing drawn. SEE_JUMP: a run is 15 m a second,
// 0.25 m a frame; the fastest rule 8 may carry the camera is SEE_STEP_MAX (below); 1.5 m in a frame is six runs: a jump
const SEE_JUMP = 1.5;
// what truly hides you: rays to head, chest and feet against everything drawn and opaque (as 95-camtest.js)
let SEE_RC;
function seeDrawn() {
  const R = SEE_RC, L = R.list; if (!L.length) { scene.updateMatrixWorld(); scene.traverse((m) => { if (!(m.isMesh && m.visible && m.geometry !== UNIT && !m.userData.ghost && m.renderOrder < 10 && m.material !== HIT && m.material.depthWrite !== false && (!m.material.transparent || m.material.opacity > 0.5))) return; for (let p = m; p; p = p.parent) if (!p.visible || p === player) return; L.push(m); }); }
  let n = 0; for (const dy of [1.75, 1.0, 0.25]) { R.to.copy(player.position).y += dy; R.dir.subVectors(R.to, cam.position); const len = R.dir.length(); R.rc.set(cam.position, R.dir.divideScalar(len)); R.rc.far = len - 0.45; if (R.rc.intersectObjects(L, false).length) n++; } return n;
}
function seeStand(x, z, yaw, pitch, dist, secs, rows = null, b = null) {
  const DT = 1 / 60, p = player.position, last = new T.Vector3(); let jumps = 0, big = 0, bigOwn = 0, hid = 0, moved = 0, end = 0, seen0 = null, drawn0 = 0, drawnEnd = 0; const at = [];
  if (S.st) leaveSt(false); unfollow(); S.keys.clear(); S.tp = null; if (b) { enterRoom(b); frame(); p.set(x, floorAt(x, z, p.y + 0.4), z); } else p.set(x, floorAt(x, z, groundAt(x, z) + 0.4), z); PH.vy = 0; PH.ground = true;
  Object.assign(S, { yaw, pitch, dist, cy: yaw, cp: pitch, cd: dist });
  // (the cut that brings the camera there, then 6 frames: the silhouette's count needs one)
  for (let i = 0; i < 6; i++) frame();
  const n0 = seeCount(), sum0 = SEE.sum ?? 0; let first = -1, lastMove = -1;
  for (let f = 0; f < secs * 60; f++) {
    last.copy(cam.position); const n1 = seeCount(), own0 = SEE.own; frame(); const d = cam.position.distanceTo(last), cut = CAM.cutAt === simT;
    if (seeCount() > n1) { if (first < 0) first = f; at.push(f); }
    if (f === secs * 60 - 1) { cam.updateMatrixWorld(); drawnEnd = seeDrawn(); }
    if (!cut) big = Math.max(big, d); if (own0 || SEE.own) bigOwn = Math.max(bigOwn, d); if (d > SEE_JUMP) jumps++; if (d > 0.002) { moved++; lastMove = f; } if (GHOSTS.n >= GHOST_ON) hid++;
    if (f >= secs * 60 - 60) end += d;
    // (in a room: seen after a second, nothing to wait for)
    if (b && f === 60 && !hid) return null;
    if (rows && (d > SEE_JUMP || f % 6 === 0)) rows.push(`${f}${d > SEE_JUMP ? "!" : ""} cam ${cam.position.toArray().map((n) => n.toFixed(1))} d ${cam.position.distanceTo(camTarget).toFixed(1)} step ${d.toFixed(2)} cap ${CAM.cap?.toFixed(1)} turn ${CAM.turn.toFixed(2)} yaw ${S.yaw.toFixed(2)} hid ${GHOSTS.n} ${seeState()}`);
  }
  // re = re-placings after the first one; still = seconds since the camera last moved; end = what it moved in the last second
  return { jumps, big: +big.toFixed(2), bigOwn: +bigOwn.toFixed(2), n: seeCount() - n0, re: Math.max(0, seeCount() - n0 - 1), first, at: at.join(","), hid, still: +((secs * 60 - 1 - lastMove) / 60).toFixed(1), end: +end.toFixed(2), turned: +((SEE.sum ?? 0) - sum0).toFixed(2), hidEnd: GHOSTS.n, drawn0: seen0, drawnEnd, d: +cam.position.distanceTo(camTarget).toFixed(1) };
}
// (how often rule 8 began something, and what it is doing: the same words for yesterday's rule and today's)
function seeCount() { return SEE.turns + SEE.cuts; }
function seeState() { return `${SEE.own ? "OWN " : ""}see ${SEE.since === null ? "-" : (simT - SEE.since).toFixed(2)} to ${SEE.to === null ? "-" : (SEE.to - S.yaw).toFixed(2)} n ${SEE.turns}/${SEE.cuts}${[CAM.door && "door", CAM.vol && "vol", S.follow && "follow", S.tp && "tp", S.st && "st", S.intro && "intro", ZCAM.ph && "zcam", S.tr > 0 && "tr", simT - SEE.hand < SEE_HAND && "hand"].filter(Boolean).map((w) => " " + w).join("")}`; }
function seeRun(fn) { const real = clk.getDelta; if (typeof arrivalEnd === "function" && S.intro) arrivalEnd(); frame.noDraw = true; clk.getDelta = () => 1 / 60; try { return fn(); } finally { clk.getDelta = real; frame.noDraw = false; clk.getDelta(); } }
/* #seetest[=names]: standing still, 8 s, hidden behind something with the camera on the other side: the house corner of the video of 23/12 and
   20 other places (houses, the castle's buildings, the ramparts, the keep, a tower). body[data-seetest], per place:
     n: how often rule 8 began something · re: how often after the first (must be 0) · jumps: frames where the camera moved more than SEE_JUMP (must be 0)
     big: the most it moved in a frame, cuts of rule 4 left out · bigOwn: the same while rule 8 turns it (the bound is SEE_LIN × dt: 0.63 m at 60 frames a second, « Moyenne ») · still: seconds since
     it last moved · end: what it moved in the last second (must be under 0.05: one view, kept) · hidEnd: points of you hidden at the end, of 5
     (3 or more: it found no view and stayed) · drawnEnd: rays stopped by what is really drawn, of 3 · d: its distance at the end
   A spot: [name, x, z, yaw, pitch, dist] */
const SEE_SPOTS = [
  ["video: sport's corner, camera across the house", 5.5, 136.5, 1.57], ["sport's north-west corner", 5.5, 125.5, 1.57], ["against sport's south wall", 7.5, 137.4, 2.75], ["against sport's west wall", 5.6, 131, 1.57],
  ["north of tech", -55, 66, 0], ["south of blabla", 55, 106, 3.14], ["west of media", -42, 105, 1.57], ["north of finance, near its door", 30, 124, 0], ["between finance and game", 44.5, 131, -1.57],
  ["north of the chronicles", -18, 139, 0], ["west of the chronicles", -28, 147, 1.57], ["east of a private salon", 106, 75.5, -1.57],
  ["west of the Tri", 25, 28, 1.57], ["north of the Tri", 36, 19, 0], ["east of the atelier", -25, 0, -1.57], ["north of the archives", -33, -43, 0], ["east of the spells tower", -35, 28, -1.57],
  ["west of the keep", -12.5, -27, 1.57], ["north of the keep", 0, -41.5, 0], ["the keep's corner", -12, -41, 0.79],
  ["inside the south rampart", -30, 42, 0], ["inside the west rampart", -48.5, 30, -1.57], ["inside the east rampart", 48.5, 30, 1.57], ["outside the south rampart, zoomed in", 20, 52, 3.14, 0.3, 12],
];

export function init() {
/* ---------- rule 8's own tests (87-see.js) ---------- */
// #seeinfo: every building's box on the ground (body[data-seeinfo]: name x0 z0 w d h)
if (hk("seeinfo")) document.body.dataset.seeinfo = buildings.map((b) => `${b.name} ${b.x0} ${b.z0} ${b.w} ${b.d} ${b.h}${b.airy ? " airy" : ""}`).join(" ;; ");
// what truly hides you: rays to head, chest and feet against everything drawn and opaque (as 95-camtest.js)
SEE_RC = { rc: new T.Raycaster(), list: [], dir: new T.Vector3(), to: new T.Vector3() };
// #seetrace=x,z,yaw[,pitch,dist,secs,K]: (K: in the room of place K, the yaw counted from its door's axis) the camera frame by frame while you stand there (body[data-seetrace]: the counts, then one row every 6 frames and every jump)
if (hv("seetrace")) onceIn(() => seeRun(() => { const [x, z, yaw, pitch = 0.4, dist = 27, secs = 6, room = -1] = hv("seetrace").split(",").map(Number), rows = [], b = room >= 0 ? PLACES[room][2] : null, r = seeStand(x, z, (b ? b.yaw : 0) + yaw, pitch, dist, secs, rows, b) ?? { seen: 1 }; document.body.dataset.seetrace = JSON.stringify(r) + " ;; " + rows.join(" ;; "); }));
// #seescan=x0,z0,x1,z1,step[,pitch,dist]: the same at every place of that rectangle, ny yaws each (8) (body[data-seescan]: only where it jumped or re-placed itself twice)
if (hv("seescan")) onceIn(() => seeRun(() => { const [x0, z0, x1, z1, st, pitch = 0.4, dist = 27, ny = 8] = hv("seescan").split(",").map(Number), out = []; let n = 0;
  for (let x = x0; x <= x1 + 1e-6; x += st) for (let z = z0; z <= z1 + 1e-6; z += st) for (let k = 0; k < ny; k++) { const yaw = (k * 2 * Math.PI) / ny, r = seeStand(x, z, yaw, pitch, dist, 6); n++; if (r.jumps || r.re) out.push(`${x.toFixed(1)},${z.toFixed(1)} yaw ${yaw.toFixed(2)}: jumps ${r.jumps} n ${r.n} big ${r.big} at ${r.at} drawn ${r.drawn0}>${r.drawnEnd} d ${r.d}`); }
  document.body.dataset.seescan = `${n} stands, ${out.length} bad ;; ` + out.join(" ;; "); }));
if (hk("seetest")) onceIn(() => seeRun(() => { const only = hv("seetest")?.split(","), out = {};
  for (const [nm, x, z, yaw, pitch = 0.4, dist = 27] of SEE_SPOTS) { if (only && !only.some((o) => nm.startsWith(decodeURIComponent(o)))) continue; const r = seeStand(x, z, yaw, pitch, dist, 8); delete r.first; delete r.hid; delete r.drawn0; out[nm] = r; }
  document.body.dataset.seetest = JSON.stringify(out); }));
// #seeair=x,z,yaw[,pitch,dist]: the free air round you there, a row per step of turn (body[data-seeair]: turn | stretches | seen from the end of each)
if (hv("seeair")) onceIn(() => seeRun(() => { const [x, z, yaw, pitch = 0.4, dist = 27] = hv("seeair").split(",").map(Number), rows = []; seeStand(x, z, yaw, pitch, dist, 0.2);
  const r = CAM.b ? CAM.b.cam : null, o = r ? roomAnchor(r, camTarget, null).clone() : camTarget;
  for (let k = -SEE_STEPS; k <= SEE_STEPS; k++) { const a = k * ROOM_TURN, A = seeAir(o, r, yaw + a, pitch, dist, null), s = []; for (let i = 0; i < A.length; i += 2) s.push(`${A[i].toFixed(1)}-${A[i + 1].toFixed(1)}${seeSeen(o, r, yaw + a, pitch, Math.min(A[i + 1], dist)) ? "*" : ""}`); rows.push(`${a.toFixed(2)} | ${s.join(" ")}`); }
  { const P = player.position, c = new T.Vector3(), q = new T.Vector3(), ray = camDir(yaw + Math.PI, pitch); c.set(o.x + ray[0] * dist, o.y + ray[1] * dist, o.z + ray[2] * dist); rows.push(`you ${P.toArray().map((n) => n.toFixed(1))} room ${S.room?.name} tgt ${o.toArray().map((n) => n.toFixed(1))} from behind ${c.toArray().map((n) => n.toFixed(1))} floor ${camFloor(c.x, c.z).toFixed(1)}: ${GHOSTS.pts.map(([h, sd]) => (occluded(c, q.set(P.x, P.y + h, P.z)) ? 1 : 0)).join("")}`); }
  document.body.dataset.seeair = rows.join(" ;; "); }));
/* #seerooms[=names]: the same in the rooms: every 3 m of a room, 4 ways to look, standing still 8 s where most of you is hidden after the first
   second (a press, a pillar, a storey between you and the camera). body[data-seerooms], per room: stands · hidden: of them · moved: where rule 8
   turned · seenEnd: seen at the end · re, jumps, big, moving: as #seetest (re, jumps, moving must be 0) · out: frames of the camera out of the room's air */
if (hk("seerooms")) onceIn(() => seeRun(() => { const only = hv("seerooms")?.split(",").map(decodeURIComponent), out = {};
  for (const b of buildings) { if (b.closed || b.airy || !b.leaf || !roomOf(b) || b.cam.under || (only ? !only.some((o) => b.name.includes(o)) : b.h <= 5)) continue;
    const q = b.cam.box, R = { stands: 0, hidden: 0, moved: 0, seenEnd: 0, re: 0, jumps: 0, big: 0, bigOwn: 0, moving: 0, where: "" };
    for (let x = q[0] + 1.5; x <= q[3] - 1.5; x += 3) for (let z = q[2] + 1.5; z <= q[5] - 1.5; z += 3) { if (blocked(x, z, b.mid.y)) continue;
      for (let k = 0; k < 4; k++) { const r = seeStand(x, z, b.yaw + (k * Math.PI) / 2, 0.4, 27, 8, null, b); R.stands++; if (!r) continue; R.hidden++; if (r.n) R.moved++; if (r.hidEnd < GHOST_ON) R.seenEnd++; if (!S.room) R.where += ` not in: ${x.toFixed(1)},${z.toFixed(1)}`; R.re += r.re; R.jumps += r.jumps; R.big = Math.max(R.big, r.big); R.bigOwn = Math.max(R.bigOwn, r.bigOwn); if (r.end >= 0.05) R.moving++; if (r.re || r.jumps || r.end >= 0.05) R.where += ` ${x.toFixed(1)},${z.toFixed(1)},${k}`; } }
    out[b.name] = R; }
  document.body.dataset.seerooms = JSON.stringify(out); }));
if (SEE.log) onceIn(() => setTimeout(() => (document.body.dataset.seelog = SEE.log.join(" ;; ")), 0));
// #seewho=x,z,yaw,pitch,dist,K: which boxes of the index stand between the camera and your chest there (body[data-seewho])
if (hv("seewho")) onceIn(() => seeRun(() => { const [x, z, yaw, pitch = 0.4, dist = 27, room = -1] = hv("seewho").split(",").map(Number), b = room >= 0 ? PLACES[room][2] : null; seeStand(x, z, (b ? b.yaw : 0) + yaw, pitch, dist, 0.5, null, b);
  const c = cam.position, P = player.position, to = new T.Vector3(P.x, P.y + 1.05, P.z), len = c.distanceTo(to), u = to.clone().sub(c).divideScalar(len), all = new Set([...OCC.big, ...OCC.live.big]); for (const L of [...OCC.grid.values(), ...OCC.live.grid.values()]) for (const e of L) all.add(e);
  const hits = []; for (const e of all) { const sp = spanT(c, u.x, u.y, u.z, e.q, 0, len - 0.45); if (sp) hits.push(`${e.q.slice(0, 6).map((n) => +n.toFixed(2))} ${e.q[6]} at ${sp[0].toFixed(1)}`); }
  document.body.dataset.seewho = `cam ${c.toArray().map((n) => n.toFixed(1))} you ${P.toArray().map((n) => n.toFixed(1))} n ${GHOSTS.n} room ${S.room?.name} camroom ${CAM.b?.name} ;; ` + hits.join(" ;; "); }));
}
