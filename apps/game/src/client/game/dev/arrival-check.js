import { T } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { HASH, S, cam, scene } from "../engine/three-setup.js";
import { mountAt } from "../world/land.js";
import { GATE, PASS } from "../world/surroundings.js";
import { player } from "../actors/people.js";
import { enterRoom } from "../camera/views.js";
import { PLACES } from "../ui/map.js";
import { ARRIVE, GATE_LEAVES, PASS_FX, arrivalEnd, arrivalReplay, arrivalSkip } from "../camera/arrival.js";
import { clk, frame } from "../engine/loop.js";



export function init() {
/* ---------- test hook: #arrcheck = the arrival's camera, measured frame by frame (body[data-arrcheck]) ----------
   Both plans are played at 60 frames a second without drawing. Each frame the camera's place is tested against everything built: the rock
   (mountAt), every box of every voxel mesh in the scene (their `bx` lists: walls, towers, lintel, props, the pass's own detail), the gate's
   leaves and the portcullis where they stand at that moment. inside: frames with the camera in a solid (0 wanted) · near: the smallest
   clearance met (m, to a box's face or the rock) · step: the largest move in one frame (m) and its speed · turn: the largest turn in one
   frame (degrees) · end: where you and the gate are left · the same after a skip at 3 s, and after a replay from inside a room. */
if (HASH.includes("arrcheck")) setTimeout(() => {
  const boxes = []; scene.updateMatrixWorld(true);
  scene.traverse((g) => { if (!g.userData?.bx || g === PASS_FX.port || GATE_LEAVES.includes(g) || PASS_FX.wheels.includes(g) || PASS_FX.weights.includes(g)) return; const p = g.getWorldPosition(new T.Vector3()); if (g.rotation.y || g.parent !== scene) return; for (const b of g.userData.bx) if (b[4] - b[1] > 0.05 && b[3] > -40 + p.x && b[0] < 40 + p.x && b[5] > 150 && b[2] < 330) boxes.push([b[0] + p.x, b[1] + p.y, b[2] + p.z, b[3] + p.x, b[4] + p.y, b[5] + p.z]); });
  const real = clk.getDelta, out = {}, wasNoDraw = frame.noDraw;
  const run = (back, skipAt = null) => {
    if (S.intro) arrivalEnd(); arrivalReplay(back);
    const A = ARRIVE, r = { frames: 0, inside: 0, where: [], near: 1e9, step: 0, stepAt: 0, turn: 0, turnAt: 0, len: 0 }, last = new T.Vector3(), dir = new T.Vector3(), ld = new T.Vector3(); let first = true;
    clk.getDelta = () => 1 / 60; frame.noDraw = true;
    for (let i = 0; i < 60 * 40 && S.intro; i++) {
      frame(); if (skipAt != null && A.t >= skipAt && A.phase === "play") { arrivalSkip(); break; }
      const p = cam.position; r.frames++;
      // clearance: to the rock under or beside it, to the nearest box
      let gap = p.y - Math.max(0, mountAt(p.x, p.z)); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const h = mountAt(p.x + a * 0.5, p.z + b * 0.5); if (h > p.y) gap = Math.min(gap, 0.5 - 1e-3); }
      let hit = mountAt(p.x, p.z) > p.y ? "rock" : null;
      const port = PASS_FX.port.position.y, dynb = [[GATE.x, port, PASS.port - 0.11, GATE.x + GATE.w, port + GATE.h + 0.3, PASS.port + 0.11]]; if (A.gate < 0.5) dynb.push([GATE.x, 0, GATE.z, GATE.x + GATE.w, GATE.h, GATE.z + GATE.d]);
      for (const b of [...boxes, ...dynb]) { const dx = Math.max(b[0] - p.x, 0, p.x - b[3]), dy = Math.max(b[1] - p.y, 0, p.y - b[4]), dz = Math.max(b[2] - p.z, 0, p.z - b[5]), d = Math.hypot(dx, dy, dz); if (d === 0) hit = `box ${b.map((v) => v.toFixed(1))}`; if (d < gap) gap = d; }
      if (hit) { r.inside++; if (r.where.length < 4) r.where.push(`${A.t.toFixed(2)}s ${p.toArray().map((v) => v.toFixed(1))} ${hit}`); }
      r.near = Math.min(r.near, gap);
      cam.getWorldDirection(dir);
      if (!first) { const d = p.distanceTo(last), a = (Math.acos(Math.min(1, dir.dot(ld))) * 180) / Math.PI; if (d > r.step) { r.step = d; r.stepAt = A.t; } if (a > r.turn) { r.turn = a; r.turnAt = A.t; } }
      first = false; last.copy(p); ld.copy(dir); r.len = A.t;
    }
    for (let i = 0; i < 90; i++) frame(); // the gate shuts, the camera settles
    Object.assign(r, { near: +r.near.toFixed(2), step: +r.step.toFixed(3), speed: +(r.step * 60).toFixed(1), stepAt: +r.stepAt.toFixed(2), turn: +r.turn.toFixed(2), turnAt: +r.turnAt.toFixed(2), len: +r.len.toFixed(2), down: +A.down.toFixed(2), planEnd: +A.end.toFixed(2),
      end: { you: player.position.toArray().map((v) => +v.toFixed(1)), want: A.to.toArray().map((v) => +v.toFixed(1)), gate: A.gate, port: A.port, lit: PASS_FX.braz.every((b) => b.lit), intro: !!S.intro, room: S.room?.name ?? null, banner: A.banner, bodyIntro: document.body.classList.contains("intro"), gatekeep: GATEKEEP.on } });
    return r;
  };
  try {
    out.first = run(false); out.back = run(true); out.skip = run(false, 3);
    // from inside a room (the Tri), as Options > Découvertes does
    if (S.intro) arrivalEnd(); enterRoom(PLACES[1][2]); for (let i = 0; i < 30; i++) frame(); out.fromRoom = { was: S.room?.name ?? null, ...run(true).end };
  } catch (e) { out.err = e.message + " " + (e.stack ?? "").split("\n")[1]; }
  clk.getDelta = real; frame.noDraw = wasNoDraw; if (!wasNoDraw) requestAnimationFrame(frame);
  document.body.dataset.arrcheck = JSON.stringify(out);
}, 2500);
}
