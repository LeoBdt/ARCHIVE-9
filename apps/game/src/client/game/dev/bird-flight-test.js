import { T, V } from "../engine/boot.js";
import { S, cam, dyn, hv, nearSolids } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { player } from "../actors/people.js";
import { enterRoom } from "../camera/views.js";
import { PLACES, teleport } from "../ui/map.js";
import { MAP3 } from "../ui/map-relief.js";
import { VOL } from "../camera/bird-flight.js";
import { clk, frame } from "../engine/loop.js";



export function init() {
/* ---------- test hook: #voltest=FROM,TO[;FROM,TO…] = the bird's journey played without drawing, measured frame by frame (body[data-voltest]) ----------
   FROM, TO: ranks in PLACES (80-map.js); FROM may be rK (from inside the room of place K); FROM and TO may be x:z (a point: the graveyard has no pin). 60 frames a second.
   d: metres · dur: seconds (plan), frames played · camTop: the least height of the camera over whatever stands within 0.5 m of it (the map's height
   shot: roofs, trees, rock) · camGap: its least distance to the ground or to a collision box, inside: frames with it in one · heroTop: your own
   least height over what stands within 0.5 m, but for the last 2.5 m by each end · lift, camLift: what the plan added to clear things (m) ·
   step: the camera's largest move in one frame (m), first frame (the cut from the map) left out · end: at the place (m off), on the ground
   (m off), facing (degrees off the door, or off the way you came where the place has no door), room · skip: the same trip skipped at 1.5 s */
if (hv("voltest")) setTimeout(() => {
  const real = clk.getDelta, was = frame.noDraw, out = {}; clk.getDelta = () => 1 / 60; frame.noDraw = true;
  const topR = (x, z, r) => Math.max(MAP3.topAt(x - r, z - r), MAP3.topAt(x + r, z - r), MAP3.topAt(x - r, z + r), MAP3.topAt(x + r, z + r), MAP3.topAt(x, z));
  const put = (from) => {
    if (from[0] === "r") { enterRoom(PLACES[+from.slice(1)][2]); return `dans ${PLACES[+from.slice(1)][0]}`; }
    if (from.includes(":")) { const [x, z] = from.split(":").map(Number); player.position.set(x, groundAt(x, z), z); return from; }
    player.position.copy(PLACES[+from][1]); return PLACES[+from][0];
  };
  const run = (from, to, skipAt = null) => {
    const name = put(from), pl = to.includes(":") ? ((x, z) => [`point ${to}`, V(x, groundAt(x, z), z)])(...to.split(":").map(Number)) : PLACES[+to]; for (let i = 0; i < 40; i++) frame();
    const room0 = S.room?.name ?? null; teleport(pl[1]); if (!S.tp) return { error: "no trip" };
    const tr = VOL.trip, D = VOL.D, r = { from: name, to: pl[0], fromRoom: room0, d: Math.round(tr.d), dur: +D.total.toFixed(2), frames: 0, camTop: 1e9, camTopAt: 0, camGap: 1e9, inside: 0, where: [], heroTop: 1e9, lift: +tr.liftMax.toFixed(1), liftQ: tr.liftQ, sway: +tr.amp.toFixed(1), camLift: +tr.camLiftMax.toFixed(1), camLiftT: +(tr.lift.indexOf(tr.camLiftMax) / 30).toFixed(2), step: 0, stepAt: 0 }, last = new T.Vector3();
    for (let i = 0; i < 60 * 30 && S.tp; i++) {
      frame(); if (!S.tp) break; r.frames++;
      if (skipAt != null && VOL.t >= skipAt && !r.skipped) { VOL.skip(); r.skipped = +VOL.t.toFixed(2); }
      const p = cam.position, t = VOL.t, h = player.position;
      const ct = p.y - topR(p.x, p.z, 0.5); if (ct < r.camTop) { r.camTop = ct; r.camTopAt = +t.toFixed(2); }
      let gap = p.y - groundAt(p.x, p.z), hit = gap < 0 ? "ground" : null;
      for (const b of [...nearSolids(p.x, p.z), ...dyn]) { const dx = Math.max(b[0] - p.x, 0, p.x - b[3]), dy = Math.max(b[1] - p.y, 0, p.y - b[4]), dz = Math.max(b[2] - p.z, 0, p.z - b[5]), dd = Math.hypot(dx, dy, dz); if (dd === 0) hit = `box ${b.map((v) => +v.toFixed(1))}`; if (dd < gap) gap = dd; }
      if (hit) { r.inside++; if (r.where.length < 3) r.where.push(`${t.toFixed(2)}s ${p.toArray().map((v) => v.toFixed(1))} ${hit}`); }
      r.camGap = Math.min(r.camGap, gap);
      if (Math.min(Math.hypot(h.x - tr.a.x, h.z - tr.a.z), Math.hypot(h.x - tr.b.x, h.z - tr.b.z)) >= 2.5 && t >= D.tg && t < D.tl) r.heroTop = Math.min(r.heroTop, h.y - topR(h.x, h.z, 0.5));
      if (r.frames > 1 && !(r.skipped && r.frames === r.skipFrame)) { const s = p.distanceTo(last); if (s > r.step) { r.step = s; r.stepAt = +t.toFixed(2); } } if (r.skipped && !r.skipFrame) r.skipFrame = r.frames + 1;
      last.copy(p);
    }
    for (let i = 0; i < 30; i++) frame();
    const P = player.position, b = pl[2], want = b ? Math.atan2(b.door.x - P.x, b.door.z - P.z) : tr.yaw, off = Math.atan2(Math.sin(player.rotation.y - want), Math.cos(player.rotation.y - want));
    r.end = { off: +Math.hypot(P.x - pl[1].x, P.z - pl[1].z).toFixed(2), ground: +(P.y - Math.max(pl[1].y, groundAt(P.x, P.z))).toFixed(2), facing: Math.round(Math.abs(off) * 180 / Math.PI), room: S.room?.name ?? null, tp: !!S.tp, intro: !!S.intro };
    for (const k of ["camTop", "camGap", "heroTop", "step"]) r[k] = +r[k].toFixed(2); if (!r.where.length) delete r.where; delete r.skipFrame;
    return r;
  };
  hv("voltest").split(";").forEach((s, i) => { const [f, t] = s.split(","); out[i + 1] = run(f, t); });
  { const [f, t] = hv("voltest").split(";")[0].split(","), r = run(f, t, 1.5); out.skip = { frames: r.frames, skipped: r.skipped, end: r.end }; }
  clk.getDelta = real; frame.noDraw = was; document.body.dataset.voltest = JSON.stringify(out);
}, 600);
// #volshot=FROM,TO,T: that trip held at T seconds (a capture)
if (hv("volshot")) setTimeout(() => { const [f, t, at] = hv("volshot").split(","); player.position.copy(PLACES[+f][1]); VOL.freeze = +at; teleport(PLACES[+t][1]); }, 300);
}
