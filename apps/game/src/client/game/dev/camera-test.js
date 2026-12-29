import { T } from "../engine/boot.js";
import { HASH, HIT, S, UNIT, cam, hv, nearSolids, scene, simT } from "../engine/three-setup.js";
import { tmp } from "../engine/labels.js";
import { CAVE, groundAt, mIdx } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { keep } from "../world/castle.js";
import { bodies, player } from "../actors/people.js";
import { FOLLOW, enterRoom, exitRoom, follow, leaveSt, unfollow } from "../camera/views.js";
import { PH, floorAt, inBox, moveP } from "../actors/physics.js";
import { CAM, GHOSTS, GHOST_ON, still } from "../camera/camera.js";
import { roomFree } from "../camera/camera-rooms.js";
import { SEE, SEE_WAIT } from "../camera/see-player-base.js";
import { arrivalEnd } from "../camera/arrival.js";
import { camTarget, clk, frame } from "../engine/loop.js";

/* ---------- camera test: scripted walks replayed without drawing, the camera measured frame by frame ----------
   #camtest            every walk         #camtest=cave,jumps   only the walks whose name starts with one of these
   Read body[data-camtest] (tools/attr.sh "jour&camtest" camtest 60000): per walk
   #camtest=cave&camtrace=100,160   also body[data-camtrace]: frames 100 to 160 (frame, player, distance, camera height, lift, cap, wish, target height, on the ground, in what, turn, yaw, camera x z)
     n frames at 60 per second · dFlip, hFlip: how often per second the camera's distance / height changes direction
     dStep, hStep: the largest change in one frame · hidden: frames where you are hidden (2 of 3 rays to head, chest and feet stopped
     by something drawn) · bare: hidden with no silhouette · ghostFree: silhouette on while the 3 rays pass · inSolid: frames with the camera in a wall, a building you are not in, or the ground
     tight: frames in the open with the camera nearer than 4 m while the zoom asks for 5 or more (at 4 m you fill half the screen's height)
     hidLong: frames in the open with most of you hidden (GHOST_ON of the silhouette's 5 points) for longer than SEE_WAIT in a row
     turns: how often the camera re-placed itself to see you again (87-see2.js: a turn or a lift begun); perMin: the same per minute; s is the walk's length
     blocked: turns of rule 8 that ended early (the air closed on the way) · snaps: frames where the air's end moved the camera more than a frame's worth · seeCuts: its cuts
     camStep: the most the camera moved in one frame, less what you moved yourself in it, the cuts of rule 4 left out (CAM.cutAt)
     A leg's yaw is a hand that turns the camera: the camera's own turn is added to it, not undone, and waits for that hand.
   The last case, « target jumps », enters every room, drops you at 5 places, leaves the keep, follows someone indoors and comes back: fails must be 0.
   The rooms have their own test: 96-roomtest.js.
   A leg: { to: [x, z], v (8 walk, 15 run), yaw, pitch, dist (reached at its end), jump: every N seconds, hold: seconds standing still } */
const CAM_WALKS = {
  "sewers: down the steps, round the ledge, through the sludge, back up": { at: [88, 34.5], yaw: -1.57, pitch: 0.4, dist: 27, legs: [
    { to: [76, 34.5] }, { to: [65.6, 34.5], yaw: -0.6 }, { to: [65.6, 21.6], yaw: 0.8 }, { to: [82.4, 21.6], yaw: 2.4 }, { to: [82.4, 31], yaw: 3.6 }, { hold: 1, yaw: 6 },
    { to: [74, 28], jump: 0.9 }, { to: [66, 28], pitch: 0.15 }, { hold: 1.5, yaw: 9, pitch: 1.2 }, { to: [74, 31.4], jump: 0.7, pitch: 0.4 }, { to: [76, 34.5], jump: 0.5 }, { to: [88, 34.5], yaw: 7.85 }] },
  "cave: in by the waterfall, to the casket, a full turn, out": { at: [-162, -74], yaw: 1.57, pitch: 0.4, dist: 27, legs: [
    { to: [-170.5, -77.5] }, { to: [-173.5, -81.5] }, { to: [-185, -84], yaw: 1.2 }, { hold: 3, yaw: 7.5 }, { hold: 1.5, pitch: 1.3 }, { hold: 1.5, pitch: 0.12 },
    { to: [-176, -86.5], jump: 0.8, yaw: 5 }, { to: [-185, -82], v: 15 }, { to: [-173.5, -81.5], pitch: 0.4 }, { to: [-166, -74], yaw: 4.7 }] },
  "jumps on flat ground": { at: [0, 0, 80], yaw: 0, pitch: 0.4, dist: 27, legs: [{ hold: 5, jump: 0.8 }, { to: [0, 140], v: 15, jump: 0.75 }, { to: [20, 150], jump: 0.75, yaw: 2 }] },
  "relief: up the mill hill by the trail, down to the lake, round the mill, over the cherry knoll (24-relief.js)": { at: [-88, 84], yaw: 0, pitch: 0.4, dist: 27, legs: [
    { to: [-90, 70] }, { to: [-102, 60] }, { to: [-105, 34], pitch: 0.15 }, { to: [-101, 4], v: 15 }, { to: [-120, 40], yaw: 3.1, pitch: 0.4 }, { to: [-120, 62], jump: 0.8 }, { to: [-100, 20], v: 15, yaw: 1 }, { to: [-88, -70], v: 15, pitch: 0.2 }, { to: [-88, -96] }, { hold: 1.5, yaw: 6 }] },
  "jumps on stairs: the belvedere's forty steps, up and down": { at: [42, -186.5], yaw: 1.57, pitch: 0.5, dist: 22, legs: [
    { to: [14, -186.5] }, { to: [40, -186.5], jump: 0.8 }, { to: [14, -186.5], jump: 0.7, v: 15, yaw: 0.6 }, { to: [0, -192], yaw: 0 }, { hold: 2, yaw: 3.14, jump: 0.8 }] },
  "around the keep, close to its walls": { at: [-13.5, 0, -12], yaw: 0, pitch: 0.4, dist: 27, legs: [
    { to: [-13.5, -41.5] }, { to: [13.5, -41.5] }, { to: [13.5, -12], yaw: 1.5 }, { to: [-13.5, -12], yaw: 3.1, pitch: 0.2 }, { to: [-13.5, -41.5], v: 15, yaw: 6.28 }, { to: [13.5, -41.5], v: 15, dist: 50 }] },
  "behind the houses of the town, the camera on the other side": { at: [-60, 0, 66], yaw: 3.14, pitch: 0.4, dist: 27, legs: [
    { to: [60, 66] }, { to: [60, 88], yaw: 1.57 }, { to: [-60, 88], v: 15, pitch: 0.2 }, { to: [-60, 106], yaw: 0 }, { to: [60, 106], v: 15, yaw: 3.14, dist: 45 }] },
  // no hand on the camera in these three: what rule 8 does alone
  "seen: behind the houses of the town, the camera across them": { at: [-60, 0, 66], yaw: 3.14, pitch: 0.4, dist: 27, legs: [
    { to: [60, 66] }, { to: [60, 88] }, { hold: 2 }, { to: [-60, 88], v: 15 }, { to: [-60, 106] }, { hold: 2 }, { to: [60, 106] }] },
  "seen: in by the gate, then along the ramparts from inside": { at: [0, 0, 64], yaw: 0, pitch: 0.4, dist: 27, legs: [
    { to: [0, 40] }, { to: [-30, 42] }, { hold: 2 }, { to: [-47, 42] }, { to: [-47, 0] }, { hold: 2 }, { to: [-47, 42], v: 15 }, { to: [0, 40], v: 15 }] },
  "seen: behind the keep, the camera across it": { at: [-22, 0, -50], yaw: 0, pitch: 0.4, dist: 27, legs: [
    { to: [22, -50] }, { hold: 2 }, { to: [22, -20] }, { hold: 2 }, { to: [22, -50] }, { to: [-22, -50], v: 15 }, { to: [-22, -20] }, { hold: 2 }] },
  "through doors: the Tri, the keep, a salon, in and out": { at: [20, 0, 28], yaw: 1.57, pitch: 0.4, dist: 27, legs: [
    { to: [34, 28] }, { to: [20, 28] }, { to: [34, 28], v: 15 }, { hold: 1, yaw: 4.7 }, { to: [20, 28] }, { to: [0, 28] }, { to: [0, -9] }, { to: [0, -24] }, { hold: 1.5, yaw: 3 }, { to: [0, -9] },
    { to: [0, 60], v: 15 }, { to: [-10, 62.5], v: 15 }, { to: [-12, 66] }, { to: [-12, 74] }, { hold: 1, yaw: 6 }, { to: [-12, 66] }] },
  "narrow towers: the spells tower and an agent's tower": { at: [-30, 0, 28], yaw: -1.57, pitch: 0.4, dist: 27, legs: [
    { to: [-40, 28] }, { hold: 2, yaw: 3 }, { to: [-41, 30], jump: 0.8 }, { hold: 1.5, pitch: 0.15 }, { to: [-30, 28], pitch: 0.4 },
    { to: [-12, 46], v: 15 }, { to: [0, 60], v: 15 }, { to: [12, 66] }, { to: [12, 75] }, { hold: 2, yaw: 9 }, { to: [12, 66] }] },
  "foot of the mountains: the south pass, then along the cliff": { at: [0, 0, 160], yaw: 0, pitch: 0.4, dist: 27, legs: [
    { to: [0, 204] }, { hold: 2, yaw: 3.14 }, { to: [0, 170], yaw: 4.7 }, { to: [60, 162], v: 15, yaw: 3.5 }, { to: [-60, -170], hold: 0 }, { hold: 1, pitch: 0.2 }] },
  "the gate and the ramparts from inside": { at: [0, 0, 64], yaw: 0, pitch: 0.4, dist: 27, legs: [
    { to: [0, 40] }, { to: [-30, 43.5], yaw: 0.4 }, { to: [-48.5, 43.5], pitch: 0.2 }, { to: [-48.5, 0], yaw: -1.57 }, { hold: 2, yaw: 1.57 }, { to: [0, 40], v: 15 }, { to: [0, 64], yaw: 3.14 }] },
};
function camTest(only) {
  const DT = 1 / 60, out = {}, tr = hv("camtrace")?.split(",").map(Number), trace = [], real = clk.getDelta, rc = new T.Raycaster(), pts = [1.75, 1.0, 0.25], dir = new T.Vector3(), from = new T.Vector3(), to = new T.Vector3(), targets = [];
  // what truly hides you: everything drawn and opaque, except you, the people (unit boxes), and what is drawn after you (flowers)
  const opaque = (m) => m.isMesh && m.visible && m.geometry !== UNIT && !m.userData.ghost && m.renderOrder < 10 && m.material !== HIT && m.material.depthWrite !== false && (!m.material.transparent || m.material.opacity > 0.5);
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible || p === player) return false; return true; };
  const hiddenPts = (who = player.position) => { targets.length = 0; /* nothing is drawn here: the doors that swung must be where they are */ scene.updateMatrixWorld(); scene.traverse((m) => { if (opaque(m) && shown(m)) targets.push(m); }); let n = 0; from.copy(cam.position); for (const dy of pts) { to.copy(who).y += dy; dir.subVectors(to, from); const len = dir.length(); rc.set(from, dir.divideScalar(len)); rc.far = len - 0.45; if (rc.intersectObjects(targets, false).length) n++; } return n; };
  const inSolid = () => { const c = cam.position, m = 0.05; if (c.y < groundAt(c.x, c.z) + m) return "ground"; const cv = CAVE.get(mIdx(c.x, c.z)); if (cv && c.y > cv[0] - m && c.y < cv[1]) return "cave rock"; for (const b of buildings) if (b !== S.room && c.x > b.x0 - m && c.x < b.x0 + b.w + m && c.z > b.z0 - m && c.z < b.z0 + b.d + m && c.y < b.h) return b.name; for (const q of nearSolids(c.x, c.z)) if (q[4] - q[1] >= 2 && Math.min(q[3] - q[0], q[5] - q[2]) >= 1 && inBox(q, c, m)) return "wall"; return null; };
  const ghostOn = () => (typeof GHOSTS === "undefined" ? true : GHOSTS.on);
  // the arrival by the south gate would hold you there
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  frame.noDraw = true; clk.getDelta = () => DT;
  for (const [name, w] of Object.entries(CAM_WALKS)) {
    if (only && !only.some((o) => name.startsWith(o))) continue;
    if (S.st) leaveSt(false); unfollow(); S.keys.clear(); S.tp = null;
    const [x, a, b] = w.at, z = b ?? a, y = b === undefined ? groundAt(x, z) : a; player.position.set(x, floorAt(x, z, y + 0.4), z); PH.vy = 0; PH.ground = true;
    Object.assign(S, { yaw: w.yaw, pitch: w.pitch, dist: w.dist, cy: w.yaw, cp: w.pitch, cd: w.dist });
    for (let i = 0; i < 90; i++) frame();
    const log = [], where = {}, big = {}, bares = {}; let cuts = 0, hidRun = 0, hidLong = 0; const see0 = SEE.turns + SEE.cuts, see1 = [SEE.blocked, SEE.snaps, SEE.cuts], lastC = cam.position.clone(), lastP = player.position.clone(); let camStep = 0, hidden = 0, bare = 0, ghostFree = 0, solidN = 0, tight = 0, samples = 0, stuck = 0, t = 0, jumpAt = 0;
    for (const leg of w.legs) {
      const p = player.position, y0 = S.yaw, p0 = S.pitch, d0 = S.dist, v = leg.v ?? 8, len = leg.to ? Math.hypot(leg.to[0] - p.x, leg.to[1] - p.z) : 0, dur = leg.to ? len / v : leg.hold; let lt = 0, idle = 0; const sum0 = SEE.sum;
      for (; ; lt += DT, t += DT) {
        const k = Math.min(1, dur ? lt / dur : 1); { const y = y0 + ((leg.yaw ?? y0) - y0) * k + SEE.sum - sum0; if (!SEE.sum || Math.abs(y - S.yaw) > 1e-9) S.yaw = y; } S.pitch = p0 + ((leg.pitch ?? p0) - p0) * k; S.dist = d0 + ((leg.dist ?? d0) - d0) * k;
        if (leg.to) { const dx = leg.to[0] - p.x, dz = leg.to[1] - p.z, l = Math.hypot(dx, dz); if (l < 0.25) break; const bx = p.x, bz = p.z, s = Math.min(l, v * DT); moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); if (Math.hypot(p.x - bx, p.z - bz) < s * 0.2) { if (++idle > 90) { stuck++; break; } } else idle = 0; }
        else if (lt >= dur) break;
        if (leg.jump && t - jumpAt >= leg.jump && PH.ground) { S.keys.add(" "); jumpAt = t; }
        frame(); S.keys.delete(" ");
        const c = cam.position, d = c.distanceTo(camTarget); log.push([d, c.y, Math.asin(Math.max(-1, Math.min(1, (c.y - camTarget.y) / Math.max(0.01, d))))]); { const m = c.distanceTo(lastC) - p.distanceTo(lastP); if (CAM.cutAt !== simT && m > camStep) camStep = m; lastC.copy(c); lastP.copy(p); }
        if (log.length > 1 && Math.abs(log.at(-1)[0] - log.at(-2)[0]) > (big.d ?? 0.5)) Object.assign(big, { d: +Math.abs(log.at(-1)[0] - log.at(-2)[0]).toFixed(2), f: log.length, p: p.toArray().map((n) => +n.toFixed(1)), room: S.room?.name ?? null, c: c.toArray().map((n) => +n.toFixed(1)) });
        if (tr && log.length >= tr[0] && log.length < tr[1]) trace.push([log.length, ...p.toArray(), d, c.y, CAM.lift, CAM.cap, S.cd, camTarget.y, PH.ground ? 1 : 0, inSolid() ?? "", CAM.turn, S.yaw, c.x, c.z].map((n) => (typeof n === "number" ? +n.toFixed(2) : n)).join(" "));
        if (!CAM.b && !CAM.vol && GHOSTS.n >= GHOST_ON) { if (++hidRun > SEE_WAIT * 60) hidLong++; } else hidRun = 0;
        const sol = inSolid(); if (sol) { solidN++; where[sol] = (where[sol] ?? 0) + 1; }
        if (!CAM.b && !CAM.vol && S.dist >= 5 && d < 4) tight++;
        if (log.length % 6 === 0) { const h = hiddenPts(); samples++; if (h >= 2) { hidden++; if (!ghostOn()) { bare++; const o = rc.intersectObjects(targets, false)[0]?.object; let nm = "?"; for (let q = o; q; q = q.parent) if (q.userData.b || q.name) { nm = q.userData.b?.name ?? q.name; break; } const kk = `${nm} ${o ? o.type + (o.userData.key ?? "") + (still(o) ? "" : " moved") : ""}`; bares[kk] = (bares[kk] ?? 0) + 1; } } else if (h === 0 && ghostOn()) ghostFree++; }
      }
    }
    // direction changes: a turn only counts once the value has come back by more than 0.05 (5 cm, or 0.05 rad)
    const flips = (i) => { let n = 0, dir = 0, ext = log[0][i]; for (const r of log) { const v = r[i]; if (!dir) { if (Math.abs(v - ext) > 0.05) dir = Math.sign(v - ext), ext = v; } else if ((v - ext) * dir > 0) ext = v; else if ((ext - v) * dir > 0.05) { n++; dir = -dir; ext = v; } } return +(n / (log.length * DT)).toFixed(2); };
    const step = (i) => +Math.max(0, ...log.slice(1).map((r, f) => Math.abs(r[i] - log[f][i]))).toFixed(2);
    out[name] = { n: log.length, s: +(log.length * DT).toFixed(1), dFlip: flips(0), hFlip: flips(1), pFlip: flips(2), dStep: step(0), hStep: step(1), hidden: hidden * 6, bare: bare * 6, ghostFree: ghostFree * 6, inSolid: solidN, tight, hidLong, turns: SEE.turns + SEE.cuts - see0, perMin: +(((SEE.turns + SEE.cuts - see0) / (log.length * DT)) * 60).toFixed(1), camStep: +camStep.toFixed(2), blocked: SEE.blocked - see1[0], snaps: SEE.snaps - see1[1], seeCuts: SEE.cuts - see1[2], cuts: log.slice(1).filter((r, f) => Math.abs(r[0] - log[f][0]) > 3).length, where: { ...where, ...bares }, stuck, big };
  }
  // the target jumps (a room entered, a place reached at once, a follow that starts far away): after 1 frame and after 2 s you must be on the screen,
  // not hidden (fewer than 2 of the 3 rays stopped), and the camera in the room you are in
  if (!only || only.some((o) => "target jumps".startsWith(o))) {
    const fails = {}, seenOk = (who) => { tmp.copy(who).y += 1; tmp.project(cam); return tmp.z < 1 && Math.abs(tmp.x) < 0.9 && Math.abs(tmp.y) < 0.9; };
    // a jump is a cut (CAM.cutAt): it must be right on its very frame, and after 2 s. Hidden (2 of the 3 rays stopped) is a failure, silhouette or not;
    // `covered` = how many of them
    let covered = 0, outdoors = 0; // outdoors: a followed thing behind something that does not open (its halo shows through, dithered)
    const check = (name) => { for (const [n, lab] of [[1, "1 frame"], [120, "2 s"]]) { for (let i = 0; i < (n === 1 ? 1 : 119); i++) frame(); if (n === 1 && CAM.cutAt !== simT) continue; const bad = [], who = S.follow ? FOLLOW.pos : player.position;
      if (!seenOk(who)) bad.push("off screen"); if (n > 1 && hiddenPts(who) >= 2 && S.follow && !S.room) outdoors++; else if (n > 1 && hiddenPts(who) >= 2) { covered++; const o = rc.intersectObjects(targets, false)[0]; bad.push(`hidden (by ${o?.object.userData.b?.name ?? o?.object.type} at ${o?.point.toArray().map((x) => x.toFixed(1))})`); }
      // in a room the camera is in the room's air
      if (CAM.b && !roomFree(CAM.b.cam, cam.position.x, cam.position.y, cam.position.z, CAM.g)) bad.push("camera outside the room");
      if (bad.length) fails[`${name}, after ${lab}: ${bad.join(" + ")}`] = 1; } };
    const jumps = [...buildings.filter((b) => !b.closed && !b.airy).map((b) => [`room ${b.name}`, () => enterRoom(b)]), ...[[74, 34.5, -2, "sewers"], [-183, 0, -84, "cave"], [0, 12, -195, "belvedere"], [0, 0, 196, "south pass"], [0, 0, 63, "gate"]].map(([x, y, z, nm]) => [`place ${nm}`, () => player.position.set(x, y, z)]), ["out of the keep", () => { enterRoom(keep); frame(); exitRoom(); }],
      ...buildings.filter((b) => b.slabs && !b.closed).map((b) => [`upstairs in ${b.name}`, () => { const f = b.slabs[0]; player.position.set((f[0] + f[3]) / 2, f[4] + 0.05, (f[2] + f[5]) / 2); }]),
      ["follow a letter on its way", () => { let o = null; scene.traverse((x) => { if (x.userData.tr?.flow === "message" && x.parent) o = x; }); if (o) follow(o); }]];
    { const v = [...bodies].map((x) => x[0]).find((o) => o !== player && buildings.some((b) => !b.airy && !b.closed && o.position.x > b.x0 && o.position.x < b.x0 + b.w && o.position.z > b.z0 && o.position.z < b.z0 + b.d)); if (v) jumps.push(["follow someone inside a building", () => follow(v)], ["back to you", () => unfollow()]); }
    let n = 0; for (const [name, go] of jumps) { if (S.st) leaveSt(false); if (!name.startsWith("back")) unfollow(); S.tp = null; S.keys.clear(); PH.vy = 0; PH.ground = true; go(); check(name); n++; }
    unfollow(); out["target jumps: rooms, places, follow"] = { n, fails: Object.keys(fails).length, covered, followedBehindOutdoors: outdoors, where: fails, big: {} };
  }
  clk.getDelta = real; frame.noDraw = false; clk.getDelta();
  document.body.dataset.camtest = JSON.stringify(out); if (tr) document.body.dataset.camtrace = trace.join(" ;; ");
}

export function init() {
if (HASH.includes("camtest")) camTest(hv("camtest")?.split(","));
if (HASH.includes("fcount")) { let n = 0; const tick = () => { n++; document.body.dataset.fcount = `${n} frames, simT ${simT.toFixed(2)}, cam ${cam.position.toArray().map((x) => x.toFixed(1))}, tgt ${camTarget.toArray().map((x) => x.toFixed(1))}, tr ${S.tr}, cap ${CAM.cap}, was ${CAM.was}, lift ${CAM.lift.toFixed(2)}, cd ${S.cd}, room ${CAM.b?.name}`; requestAnimationFrame(tick); }; tick(); }
}
