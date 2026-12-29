import { T } from "../engine/boot.js";
import { GC, HASH, S, cam, hv, nearSolids, scene } from "../engine/three-setup.js";
import { MH, groundAt, mIdx } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { keep } from "../world/castle.js";
import { player } from "../actors/people.js";
import { enterRoom, enterSt, leaveSt, unfollow } from "../camera/views.js";
import { KU } from "../world/keep-rooms.js";
import { PH, floorAt, inBox, moveP } from "../actors/physics.js";
import { CAM, CAM_TALL, CAM_THICK, OCC, spanT, still } from "../camera/camera.js";
import { CAM_LINGER, ROOM_TALL, ROOM_THICK, camStation, roomOf } from "../camera/camera-rooms.js";
import { arrivalEnd } from "../camera/arrival.js";
import { GLIDE, camGliding } from "../camera/glide.js";
import { DGL } from "../camera/glide-sweep.js";
import { camTarget, clk, frame } from "../engine/loop.js";

/* ---------- door test: thresholds, walls and stairs, the camera measured frame by frame (tools/doortest.sh) ----------
   #doortest            every case         #doortest=door Le Tri,wall,stair   only the cases whose name starts with one of these
   #doortest=...&doortrace=CASE NAME   also body[data-doortrace]: every frame of the cases whose name starts with that
   Read body[data-doortest]. Per case: fails (the sum of the frames below; 0 is the aim) and
     close: frames with the camera nearer than DT_NEAR to what it looks at · steep: frames with it higher than DT_STEEP above the pitch asked
     solid: frames with the camera in the ground, a wall, a floor, a building you are not in · wrong: in a room you are not in
     askew: after an entry, the angle between where the camera looks and the door's inward axis is over DT_ASKEW (measured DT_IN past the
     wall; the angle at the end of the walk is told too, not judged: a shelf may stand behind you there), or a « poste » opened then is not framed as designed · clip: frames with the camera inside something drawn (a step, a rail, a shelf), in a room or within 6 m of you on a stair
     (thin, not counted: the same in the open elsewhere, where the camera passes through what is thinner than CAM_THICK: a branch, a lantern, an eave)
   and, not counted: dMin (nearest, to what it looks at), pMin (nearest, to your chest), elMax (highest pitch, rad), ang (the two angles, °),
   cuts (frames where the camera moved more than 3 m beyond what you moved), hStep, tStep (most the camera / what it looks at rose in a frame).
   « door »: 9 m before a door to 6 m in, the camera 0, ±45, ±90, 180° off the door's axis; then askew (the walk itself 35° off the axis,
   the camera behind you); then standing before, in and past the doorway while the camera turns all the way round, far and zoomed in; each time out again.
   « wall »: standing 0.9 m from a wall (rooms, ramparts, the keep, a house), the camera turned all the way round at three zooms.
   « floor »: the keep, which has an upper floor over half of its hall: along the hall, and standing in five places while the camera turns. slab (not
   counted in fails): frames where a floor of the room stands between the camera and you.
   tight (not counted in fails): frames in the open with the camera nearer than DT_TIGHT while the zoom asks for more.
   « stair »: every stair up and down, the camera behind, beside (both sides) and ahead, with a stop halfway on the flight each way (the camera lowered to 0.15, then back).
   DT_NEAR: you are 1.9 m tall: the 60° of a room hold you from 1.65 m, the 50° of the open from 2.04. DT_STEEP: the one small rise the camera
   may take (CAM_OVERLIFT 0.35, ROOM_RISE 0.28) and what the easing adds. DT_ASKEW: 15°, a sixth of a quarter turn: seen as « behind me ».
   DT_ZONE: the camera of the side you left may stay there this far past the wall (CAM_MIN + CAM_GAP: the first place the other side has room for it, and a frame of run). */
// DT_TIGHT: at 4 m the 50° of the open show 3.7 m of height: you fill half of it
const DT_NEAR = 2, DT_STEEP = 0.4, DT_ASKEW = 15, DT_IN = 3.6, DT_ZONE = 3.35, DT_TIGHT = 4;
function doorTest(only) {
  const DT = 1 / 60, out = {}, real = clk.getDelta, fw = new T.Vector3(), last = new T.Vector3(), lastP = new T.Vector3(), TRN = hv("doortrace"), trace = [];
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  frame.noDraw = true; clk.getDelta = () => DT;
  const want = (n) => !only || only.some((o) => n.startsWith(o));
  const P = player.position;
  // a door seen from its wall: u = metres out of the inner face (the wall is 0 to 1), lat = along the wall from the door's middle
  const gateOf = (b) => roomOf(b)?.gates[0], at = (g, u, lat) => { const n = g.in + u * g.sg, c = (g.a0 + g.a1) / 2 + lat; return g.ax ? [c, n] : [n, c]; };
  const uOf = (g, p) => ((g.ax ? p.z : p.x) - g.in) * g.sg, latOf = (g, p) => (g.ax ? p.x : p.z) - (g.a0 + g.a1) / 2;
  const inFoot = (b, p, m = 0) => p.x > b.x0 + m && p.x < b.x0 + b.w - m && p.z > b.z0 + m && p.z < b.z0 + b.d - m;
  // is the camera somewhere it must not be: "solid" (ground, wall, floor, a big thing, a building you are not near), "wrong" (a room you are not in)
  const bad = () => {
    const c = cam.position; if (c.y < groundAt(c.x, c.z) + 0.05) return "solid ground";
    for (const x of buildings) {
      if (x.kind === "crypt" || x.airy || !x.group || !inFoot(x, c) || c.y <= 0 || c.y >= x.h + (x.roofH ?? 0)) continue;
      const g = gateOf(x), u = g ? uOf(g, P) : 9, near = inFoot(x, P) || (camGliding() && (GLIDE.on ? GLIDE.b : DGL.h) === x) /* (28/12: on its way out behind you) */ || (g && u < 1 + DT_ZONE && Math.abs(latOf(g, P)) < (g.a1 - g.a0) / 2 + 1);
      if (!inFoot(x, c, 1) || c.y > x.h) { if (g && uOf(g, c) > 0 && Math.abs(latOf(g, c)) < (g.a1 - g.a0) / 2 && c.y < g.y1 && near) continue; return `solid wall of ${x.name}`; }
      if (!near) return `wrong ${x.name}`;
      for (const s of x.slabs ?? []) if (c.x > s[0] && c.x < s[3] && c.y > s[1] && c.y < s[4] && c.z > s[2] && c.z < s[5]) return "solid floor";
    }
    // (the things the camera promises never to stand in: CAM_THICK by CAM_TALL in the open, ROOM_THICK by ROOM_TALL in a room)
    for (const q of nearSolids(c.x, c.z)) if (inBox(q, c, 0.05) && (CAM.b ? q[4] - q[1] >= ROOM_TALL && Math.min(q[3] - q[0], q[5] - q[2]) >= ROOM_THICK && Math.max(q[3] - q[0], q[5] - q[2]) >= ROOM_TALL : q[4] - q[1] >= CAM_TALL && Math.min(q[3] - q[0], q[5] - q[2]) >= CAM_THICK)) return "solid big thing";
    return null;
  };
  // inside something drawn that stands still (the boxes the silhouette test keeps): a step, a rail, a shelf, a rock. Not the shells drawn with
  // some faces only (a wall's course, a roof's plate: 8 m or more), which the walls' own tests cover
  const clip = () => { const c = cam.position, k = (Math.floor(c.x / GC) + 512) * 1024 + Math.floor(c.z / GC) + 512; for (const L of [OCC.grid.get(k), OCC.live.grid.get(k)]) if (L) for (const e of L) if (inBox(e.q, c, 0.05) && Math.max(e.q[3] - e.q[0], e.q[5] - e.q[2]) < 8) return e.q; return null; };
  let M = null, name = "";
  const begin = (n, pitch) => { name = n; heldN = 0; M = { n: 0, fails: 0, close: 0, steep: 0, solid: 0, wrong: 0, askew: 0, clip: 0, thin: 0, dMin: 99, pMin: 99, elMax: -9, ang: [], cuts: 0, hStep: 0, tStep: 0, stuck: 0, slab: 0, tight: 0, where: {} }; M.pitch = pitch; last.copy(cam.position); lastP.copy(P); M.ty = camTarget.y; M.cy = cam.position.y; };
  const note = (k, n = 1) => { M.where[k] = (M.where[k] ?? 0) + n; };
  // one frame, measured. tag: what the walk is doing (kept in `where`); free: a « poste » or a teleport (nothing to measure)
  const tick = (tag) => {
    frame(); const c = cam.position, d = c.distanceTo(camTarget), el = Math.asin(Math.max(-1, Math.min(1, (c.y - camTarget.y) / Math.max(0.01, d)))), pd = Math.hypot(c.x - P.x, c.y - P.y - 1.5, c.z - P.z);
    M.n++; M.dMin = Math.min(M.dMin, d); M.pMin = Math.min(M.pMin, pd); M.elMax = Math.max(M.elMax, el);
    if (d < DT_NEAR - 0.01) { M.close++; note(`close, ${tag}`); } if (el > S.pitch + DT_STEEP) { M.steep++; note(`steep, ${tag}`); }
    const w = bad(); if (w) { w.startsWith("wrong") ? M.wrong++ : M.solid++; note(`${w}, ${tag}`); }
    const q = clip(); if (q && !CAM.b && !(name.startsWith("stair") && P.x > q[0] - 6 && P.x < q[3] + 6 && P.z > q[2] - 6 && P.z < q[5] + 6)) M.thin++; else if (q) { M.clip++; note(`clip, ${tag}`); if (TRN) note(`clip ${q.slice(0, 6).map((n) => +n.toFixed(1))}`); }
    const mv = c.distanceTo(last) - P.distanceTo(lastP); if (mv > 3) { M.cuts++; note(`cut, ${tag}`); }
    // in the open, nearer than DT_TIGHT with a zoom that asks for more: your back to a wall, the camera on your head
    if (!CAM.b && !CAM.vol && S.dist >= DT_TIGHT + 1 && d < DT_TIGHT) M.tight++;
    // a floor of the room between the camera and you (your feet, chest or head): the slab cuts you in two on screen
    if (CAM.b?.slabs) { let cutBy = 0; for (const h of [0.25, 1, 1.75]) { const dx = P.x - c.x, dy = P.y + h - c.y, dz = P.z - c.z, l = Math.hypot(dx, dy, dz); if (CAM.b.slabs.some((q) => spanT(c, dx / l, dy / l, dz / l, q, 0, l))) cutBy++; } if (cutBy) { M.slab++; note(`slab, ${tag}`); } }
    M.hStep = Math.max(M.hStep, Math.abs(c.y - M.cy)); M.tStep = Math.max(M.tStep, Math.abs(camTarget.y - M.ty)); M.cy = c.y; M.ty = camTarget.y; last.copy(c); lastP.copy(P);
    if (TRN && name.startsWith(TRN)) trace.push([M.n, tag, ...P.toArray(), ...c.toArray(), d, el, S.yaw, CAM.b ? "in" : "out", CAM.cap, CAM.lift, CAM.turn, w ?? "-"].map((n) => (typeof n === "number" ? +n.toFixed(2) : n)).join(" "));
  };
  const angle = (b) => { cam.getWorldDirection(fw); const l = Math.hypot(fw.x, fw.z) || 1; return Math.round((Math.acos(Math.max(-1, Math.min(1, (-b.out.x * fw.x - b.out.z * fw.z) / l))) * 180) / Math.PI); };
  // walk to a point (world directions, as with the keys held); each(u) after every frame
  const walk = (to, tag, v = 8, each = null, wait = true) => { let idle = 0; for (let i = 0; i < 3000; i++) { const dx = to[0] - P.x, dz = to[1] - P.z, l = Math.hypot(dx, dz); if (l < 0.2) return true; const bx = P.x, bz = P.z, s = Math.min(l, v * DT); moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); if (Math.hypot(P.x - bx, P.z - bz) < s * 0.2) { heldN++; if (++idle > (wait ? 240 : 40)) { M.stuck++; return false; } } else idle = 0; tick(tag); each?.(); } return false; };
  const hold = (s, tag, each = null) => { for (let i = 0; i < s * 60; i++) { each?.(i / (s * 60)); tick(tag); } };
  const put = (x, z, y = null) => { if (S.st) leaveSt(false); unfollow(); S.keys.clear(); S.tp = null; P.set(x, 0, z); P.y = y ?? floorAt(x, z, groundAt(x, z) + 0.4); PH.vy = 0; PH.ground = true; };
  const view = (yaw, pitch = 0.4, dist = 27) => Object.assign(S, { yaw, pitch, dist, cy: yaw, cp: pitch, cd: dist });
  const settle = (n = 90) => { for (let i = 0; i < n; i++) frame(); };
  const done = () => { M.fails = M.close + M.steep + M.solid + M.wrong + M.askew + M.clip; for (const k of ["dMin", "pMin", "elMax", "hStep", "tStep"]) M[k] = +M[k].toFixed(2); M.ang = M.ang.join("/"); delete M.pitch; delete M.ty; delete M.cy; out[name] = M; };
  // the camera turned by hand before leaving: a second, the short way round
  const turnTo = (yaw) => { const y0 = S.yaw, d = yaw - y0, dy = Math.atan2(Math.sin(d), Math.cos(d)); hold(1, "turning to leave", (k) => { S.yaw = y0 + dy * (k + 1 / 60); }); };
  // heldN: frames of the case's walks spent stopped (someone stood in the way). Stopped past the wall for CAM_LINGER, the room's camera joins you there,
  // your back to the wall: it has slid along it (rule 3) and gives the turn back as you go on. That is not a straight entry: told, not judged
  let heldN = 0; const straight = (tag) => { if (heldN <= CAM_LINGER * 60) return true; note(`held ${heldN} frames by someone in the way, ${tag}: not judged`); return false; };
  const askew = (b, tag, judged = true) => { const a = angle(b); M.ang.push(a); if (judged && a > DT_ASKEW) { M.askew++; note(`askew ${a}°, ${tag}`); } };

  // --- doors
  const DOORS = ["Le Tri", "Le donjon", "Les archives", "La maison des chroniques", "🧠 agent-1", "🧑‍💻 tech", "Boutique du bourg"];
  for (const b of buildings) {
    if (!DOORS.includes(b.name) || !b.leaf) continue; const g = gateOf(b), deep = Math.min(6, (b.out.x ? b.w : b.d) - 2 - 3);
    // straight through, the camera `rel` off the axis; out again with the camera `rel` off the axis on the other side
    for (const rel of [0, 45, -45, 90, -90, 180]) {
      const nm = `door ${b.name}, camera ${rel}°`; if (!want(nm)) continue;
      put(...at(g, 10, 0)); view(b.yaw + (rel * Math.PI) / 180); settle(); begin(nm);
      let seen = false; walk(at(g, -deep, 0), "in", 8, () => { if (!seen && uOf(g, P) < -DT_IN && !camGliding() /* (25/12: once the camera has arrived, the threshold is a short glide) */) { seen = true; askew(b, "just in", straight("just in")); } });
      hold(1, "in, standing"); askew(b, "in, standing", false);
      turnTo(b.yaw + Math.PI + (rel * Math.PI) / 180);
      walk(at(g, 10, 0), "out"); hold(1, "out, standing"); done();
    }
    // askew: the walk itself 35° off the axis, through the middle of the doorway, the camera behind you
    for (const sg of [1, -1]) {
      const nm = `door ${b.name}, askew ${sg > 0 ? "+" : "-"}35°`; if (!want(nm)) continue;
      const t = Math.tan((35 * Math.PI) / 180) * sg, p0 = at(g, 7.5, 7 * t), p1 = at(g, -deep + 0.5, (-deep) * t);
      put(...p0); view(Math.atan2(p0[0] - p1[0], p0[1] - p1[1])); settle(); begin(nm);
      let seen = false; const each = () => { if (!seen && uOf(g, P) < -DT_IN && !camGliding() /* (25/12: once the camera has arrived, the threshold is a short glide) */) { seen = true; askew(b, "just in", straight("just in")); } };
      // (the leaf that swung in may stand in the way: then straight in from there)
      if (!walk(p1, "in", 8, each, false)) { M.stuck--; walk(at(g, -deep + 0.5, latOf(g, P)), "in", 8, each); }
      hold(1, "in, standing"); askew(b, "in, standing", false);
      // a « poste » opened after that: framed as it is after a straight entry (the camera ends where stView says)
      // (the view it took when it was opened: asked again later, stView answers for a panel that letters have filled since)
      const st = b.stations.find((s) => s.view !== "scope"); if (st) { enterSt(st); settle(150); const v = { c: S.sc, sd: S.sd, sy: S.sy, sp: S.sp }, ex = new T.Vector3(v.c.x + Math.sin(v.sy) * Math.cos(v.sp) * v.sd, v.c.y + Math.sin(v.sp) * v.sd, v.c.z + Math.cos(v.sy) * Math.cos(v.sp) * v.sd); camStation(b, v.c.clone(), ex); const off = cam.position.distanceTo(ex); M.stOff = +off.toFixed(2); if (off > 0.3) { M.askew++; note(`poste ${st.name} ${off.toFixed(1)} m off its view: cam ${cam.position.toArray().map((n) => n.toFixed(1))} for ${ex.toArray().map((n) => n.toFixed(1))} tr ${S.tr} sd ${S.sd.toFixed(1)}/${v.sd.toFixed(1)} sy ${S.sy.toFixed(2)}/${v.sy.toFixed(2)}`); } leaveSt(false); settle(90); last.copy(cam.position); M.cy = cam.position.y; M.ty = camTarget.y; }
      turnTo(Math.atan2(p1[0] - p0[0], p1[1] - p0[1]));
      walk(p0, "out"); hold(1, "out, standing"); done();
    }
    // standing before, in and past the doorway, the camera turned all the way round (far, then zoomed in)
    for (const [u, lab] of [[2, "1 m before the door"], [0.5, "in the doorway"], [-1, "1 m past it"], [-2.5, "2.5 m past it"]]) {
      const nm = `door ${b.name}, standing ${lab}`; if (!want(nm)) continue;
      put(...at(g, 8, 0)); view(b.yaw); settle(); begin(nm);
      walk(at(g, u, 0), "to the spot"); hold(0.5, "on the spot");
      for (const z of [27, 8]) { S.dist = z; hold(0.5, `zoom ${z}`); hold(5, `turning, zoom ${z}`, () => { S.yaw += (Math.PI * 2) / 300; }); }
      for (const p of [1.2, 0.12, 0.4]) { const p0 = S.pitch; hold(1, "pitch", (k) => { S.pitch = p0 + (p - p0) * k; }); }
      S.dist = 27; walk(at(g, 8, 0), "back out"); hold(1, "out, standing"); done();
    }
  }
  // --- walls: 0.9 m from one, the camera turned all the way round at three zooms
  const turns = (nm, pitch = 0.4) => { begin(nm); for (const z of [27, 12, 6]) { S.dist = z; hold(0.7, `zoom ${z}`); hold(5, `turning, zoom ${z}`, () => { S.yaw += (Math.PI * 2) / 300; }); } S.dist = 27; done(); };
  // walk from a point towards a wall until it stops you, then a step back
  const toWall = (x, z, dx, dz, y = null) => { put(x, z, y === null ? null : floorAt(x, z, y + 0.4)); settle(5); for (let i = 0; i < 600; i++) { const bx = P.x, bz = P.z; moveP(dx * 0.1, dz * 0.1); if (Math.hypot(P.x - bx, P.z - bz) < 0.02) break; } moveP(-dx * 0.55, -dz * 0.55); };
  for (const b of buildings) {
    if (!["Le Tri", "Le donjon", "La tour des sorts", "🧠 agent-1", "L'imprimerie"].includes(b.name)) continue;
    for (const [s, dx, dz] of [["west", -1, 0], ["east", 1, 0], ["north", 0, -1], ["south", 0, 1]]) {
      const nm = `wall in ${b.name}, ${s}`; if (!want(nm)) continue;
      // from the middle of the room, a little off the door's line
      toWall(b.mid.x + (dz ? 1.7 : 0), b.mid.z + (dx ? 1.7 : 0), dx, dz, 0); view(b.yaw); settle(); turns(nm);
    }
  }
  for (const [nm, x, z, dx, dz] of [["wall outside, west rampart", -40, 20, -1, 0], ["wall outside, south rampart", -25, 36, 0, 1], ["wall outside, the keep's west side", -18, -27, 1, 0], ["wall outside, the keep's back", 0, -47, 0, 1], ["wall outside, a cliff south", 60, 165, 0, 1], ["wall outside, a cliff west", -150, 0, -1, 0],
    ["wall outside, a house's back", null, 0, 0, 0], ["wall outside, a house's side", null, 1, 0, 0], ["wall outside, the Tri's corner", null, 2, 0, 0]]) {
    if (!want(nm)) continue;
    if (x === null) { const h = buildings.find((b) => b.name === (z === 2 ? "Le Tri" : "🧑‍💻 tech")), o = h.out, sx = -o.z, sz = o.x; if (z === 0) toWall(h.mid.x - o.x * (Math.abs(o.x) * h.w / 2 + Math.abs(o.z) * h.d / 2 + 4), h.mid.z - o.z * (Math.abs(o.x) * h.w / 2 + Math.abs(o.z) * h.d / 2 + 4), o.x, o.z); else if (z === 1) toWall(h.mid.x + sx * (Math.abs(sx) * h.w / 2 + Math.abs(sz) * h.d / 2 + 4), h.mid.z + sz * (Math.abs(sx) * h.w / 2 + Math.abs(sz) * h.d / 2 + 4), -sx, -sz); else toWall(h.x0 - 3, h.z0 + 0.2, 1, 0); }
    else toWall(x, z, dx, dz);
    view(0); settle(); turns(nm);
  }
  // --- stairs: up and down, the camera behind you, on either side, ahead of you
  const STAIRS = [
    ["stair keep", () => { enterRoom(keep); }, [[4, -38.2], [9.2, -38.2], [9.2, -27.7], [4, -24]], 2],
    ["stair belvedere", null, [[42, -186.5], [13.5, -186.5], [9, -190], [0, -192.5]], 1],
    ["stair sewers", null, [[88, 34.5], [76, 34.5], [66, 34.5]], 1],
    ["stair crypt", null, [[14, -19.5, 0], [14, -31.5], [5, -31.5]], 1],
  ];
  for (const [sn, pre, pts, FL] of STAIRS) for (const rel of [0, 90, -90, 180]) {
    const nm = `${sn}, camera ${rel}°`; if (!want(nm)) continue;
    pre?.(); settle(2); put(pts[0][0], pts[0][1], pts[0][2] !== undefined || pre ? floorAt(pts[0][0], pts[0][1], 0.4) : null); const dir = (a, b) => Math.atan2(a[0] - b[0], a[1] - b[1]) + (rel * Math.PI) / 180;
    view(dir(pts[0], pts[1])); settle(); begin(nm);
    // the camera turns with the walk at each corner, as a hand on the mouse would (0.4 s)
    const leg = (a, b, tag) => { const y0 = S.yaw, d = dir(a, b) - y0, dy = Math.atan2(Math.sin(d), Math.cos(d)); let k = 0; walk(b, tag, 8, () => { k = Math.min(1, k + DT / 0.4); S.yaw = y0 + dy * k; }); };
    // (a stop halfway up the flight and halfway down it, the camera lowered then put back: standing on a step is where it would sink into the next ones)
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], rest = (tag) => { hold(0.8, tag); hold(0.6, tag, (k) => { S.pitch = 0.4 - 0.25 * k; }); hold(0.6, tag); hold(0.6, tag, (k) => { S.pitch = 0.15 + 0.25 * k; }); };
    for (let i = 1; i < pts.length; i++) { if (i === FL) { leg(pts[i - 1], mid(pts[i - 1], pts[i]), `up ${i}`); rest(`standing on the flight, up`); } leg(i === FL ? mid(pts[i - 1], pts[i]) : pts[i - 1], pts[i], `up ${i}`); }
    hold(1.5, "at the end"); M.farY = +P.y.toFixed(1);
    for (let i = pts.length - 2; i >= 0; i--) { if (i + 1 === FL) { leg(pts[i + 1], mid(pts[i + 1], pts[i]), `down ${i + 1}`); rest(`standing on the flight, down`); } leg(i + 1 === FL ? mid(pts[i + 1], pts[i]) : pts[i + 1], pts[i], `down ${i + 1}`); }
    hold(1, "back"); M.endY = +P.y.toFixed(1); done();
  }
  // --- the keep's stair again, down only, the camera behind you at three pitches: over the upper floor at first, it must end under it.
  // far: frames of the flight with the camera at 6 m or more (half the 12 m the hall leaves it) · fall: the most its distance lost in one frame
  for (const pt of [0.15, 0.4, 0.7]) {
    const nm = `stair keep, down, pitch ${pt}`; if (!want(nm)) continue;
    const pts = STAIRS[0][2], dir = (a, b) => Math.atan2(a[0] - b[0], a[1] - b[1]);
    enterRoom(keep); settle(2); put(pts[3][0], pts[3][1], floorAt(pts[3][0], pts[3][1], KU.y + 0.4)); view(dir(pts[3], pts[2]), pt); settle(); begin(nm, pt);
    let far = 0, fall = 0, dl = null, dmin = 99; const see = () => { const d = cam.position.distanceTo(camTarget); if (d >= 6) far++; if (dl !== null) fall = Math.max(fall, dl - d); dl = d; dmin = Math.min(dmin, d); };
    for (let i = 2; i >= 0; i--) { const y0 = S.yaw, d = dir(pts[i + 1], pts[i]) - y0, dy = Math.atan2(Math.sin(d), Math.cos(d)); let k = 0; dl = i === 1 ? dl : null; walk(pts[i], `down ${i + 1}`, 8, () => { k = Math.min(1, k + DT / 0.4); S.yaw = y0 + dy * k; if (i === 1) see(); }); }
    hold(1, "back"); M.far = far; M.fall = +fall.toFixed(2); M.flightMin = +dmin.toFixed(2); done();
  }
  // --- floors: the keep's hall is open to the roof in its north half, under its upper floor in the south half. Along the hall and back downstairs,
  // then a full turn in the open half, under the floor and upstairs (by the rail, in the middle), far and near, the camera low then high
  for (const rel of [0, 90, 180]) {
    const nm = `floor keep, along the hall, camera ${rel}°`; if (!want(nm)) continue;
    enterRoom(keep); settle(2); put(-3, -17, 0); view((rel * Math.PI) / 180); settle(); begin(nm);
    walk([-3, -43], "north"); hold(1, "at the throne end"); walk([-3, -17], "south"); hold(1, "back"); done();
  }
  for (const [lab, x, z, up] of [["in the open half", -3, -33, 0], ["under the floor", -3, -22, 0], ["under its edge", -3, -27.5, 0], ["upstairs, by the rail", -3, -26, 1], ["upstairs, in the middle", 0, -20, 1]]) {
    const nm = `floor keep, standing ${lab}`; if (!want(nm)) continue;
    enterRoom(keep); settle(2); put(x, z, up ? floorAt(x, z, KU.y + 0.4) : 0); view(0); settle(); begin(nm);
    for (const pt of [0.4, 0.12, 1.2]) { S.pitch = pt; for (const zm of [27, 8]) { S.dist = zm; hold(0.5, `pitch ${pt}, zoom ${zm}`); hold(4, `turning, pitch ${pt}, zoom ${zm}`, () => { S.yaw += (Math.PI * 2) / 240; }); } }
    S.dist = 27; S.pitch = 0.4; done();
  }
  put(0, 60); settle(5);
  clk.getDelta = real; frame.noDraw = false; clk.getDelta();
  document.body.dataset.doortest = JSON.stringify(out); if (TRN) document.body.dataset.doortrace = trace.join(" ;; ");
}

export function init() {
if (HASH.includes("doortest")) doorTest(hv("doortest")?.split(","));
// rockprobe=x,z: the mountain there (body[data-rockprobe]: the height the camera knows, the ground, the boxes drawn over that point)
if (hv("rockprobe")) { const [x, z] = hv("rockprobe").split(",").map(Number), k = mIdx(x, z), out = [`MH ${k < 0 ? "out" : MH[k]}`, `ground ${groundAt(x, z)}`];
  scene.traverse((o) => { if (o.userData.bx && still(o)) for (const q of o.userData.bx) if (x > q[0] && x < q[3] && z > q[2] && z < q[5] && q[4] - q[1] > 0.5) out.push(q.slice(0, 6).map((n) => +n.toFixed(1)).join(",")); });
  document.body.dataset.rockprobe = out.join(" ;; "); }
// doorshot=building;rel;u[;lat] : the door walk replayed (from 10 m before the door, the camera `rel` degrees off its axis) up to u metres from the
// inner face of the wall (negative: past it), then time stops there: a screenshot shows that very frame. stairshot=keep|belvedere|crypt;rel;n :
// the same on a stair, up to its n-th point (2.5: halfway to the third). &zoom= the distance asked (27), &wait= seconds standing there first
if (hv("doorshot") || hv("stairshot") || hv("wallshot")) {
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  const P = player.position, DT = 1 / 60, rad = Math.PI / 180; frame.noDraw = true; clk.getDelta = () => DT;
  const place = (x, z, y, yaw) => { P.set(x, y ?? floorAt(x, z, groundAt(x, z) + 0.4), z); PH.vy = 0; PH.ground = true; Object.assign(S, { yaw, cy: yaw, pitch: 0.4, cp: 0.4, dist: +(hv("zoom") ?? 27) }); S.cd = S.dist; for (let i = 0; i < 60; i++) frame(); };
  const go = (to, each = null) => { for (let i = 0; i < 3000; i++) { const dx = to[0] - P.x, dz = to[1] - P.z, l = Math.hypot(dx, dz); if (l < 0.15) return; const s = Math.min(l, 8 * DT); moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); each?.(); frame(); } };
  if (hv("doorshot")) {
    const [nm, rel, u, lat] = hv("doorshot").split(";"), b = buildings.find((x) => x.name.includes(nm)), g = roomOf(b).gates[0], at = (u, l = 0) => { const n = g.in + u * g.sg, c = (g.a0 + g.a1) / 2 + l; return g.ax ? [c, n] : [n, c]; };
    const p0 = at(10, 0); place(p0[0], p0[1], null, b.yaw + rel * rad); go(at(+u, +(lat ?? 0)));
  } else if (hv("wallshot")) {
    // wallshot=x;z;dx;dz;yaw[;room] : walk from there that way until a wall stops you, a step back, the camera at that yaw
    const [x, z, dx, dz, yaw, nm] = hv("wallshot").split(";"), b = nm && buildings.find((q) => q.name.includes(nm)); if (b) { enterRoom(b); frame(); }
    const x0 = b ? b.mid.x + +x : +x, z0 = b ? b.mid.z + +z : +z; place(x0, z0, b ? floorAt(x0, z0, 0.4) : null, +yaw);
    for (let i = 0; i < 600; i++) { const bx = P.x, bz = P.z; moveP(dx * 0.1, dz * 0.1); if (Math.hypot(P.x - bx, P.z - bz) < 0.02) break; } moveP(-dx * 0.55, -dz * 0.55); for (let i = 0; i < 120; i++) frame();
    document.body.dataset.wallshot = [...P.toArray(), ...cam.position.toArray(), cam.position.distanceTo(camTarget), CAM.turn, CAM.lift].map((n) => +n.toFixed(2)).join(" ");
  } else {
    const [nm, rel, n] = hv("stairshot").split(";"), pts = { keep: [[4, -38.2], [9.2, -38.2], [9.2, -27.7], [4, -24]], belvedere: [[42, -186.5], [13.5, -186.5], [9, -190], [0, -192.5]], crypt: [[14, -19.5], [14, -31.5], [5, -31.5]] }[nm];
    const dir = (a, b) => Math.atan2(a[0] - b[0], a[1] - b[1]) + rel * rad;
    if (nm === "keep") { enterRoom(keep); frame(); } place(pts[0][0], pts[0][1], nm === "belvedere" ? null : floorAt(pts[0][0], pts[0][1], 0.4), dir(pts[0], pts[1]));
    for (let i = 1; i <= Math.ceil(+n); i++) { const a = pts[i - 1], e = pts[i], f = Math.min(1, +n - (i - 1)), y0 = S.yaw, d = dir(a, e) - y0, dy = Math.atan2(Math.sin(d), Math.cos(d)); let k = 0; go([a[0] + (e[0] - a[0]) * f, a[1] + (e[1] - a[1]) * f], () => { k = Math.min(1, k + DT / 0.4); S.yaw = y0 + dy * k; }); }
  }
  for (let i = 0; i < +(hv("wait") ?? 0) * 60; i++) frame();
  // (the loop that is already running draws it; time all but stopped)
  frame.noDraw = false; clk.getDelta = () => 1e-6;
}
}
