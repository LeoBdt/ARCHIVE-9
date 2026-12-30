import { V } from "../engine/boot.js";
import { HASH, S, cam, hv, simT } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { tri } from "../world/castle.js";
import { bodies, player } from "../actors/people.js";
import { enterRoom, enterSt, exitRoom, follow, leaveSt, unfollow } from "../camera/views.js";
import { teleport } from "../ui/map.js";
import { PH, floorAt, moveP } from "../actors/physics.js";
import { seatPlaces, sitDown } from "../actors/seats.js";
import { CAM, KEYS } from "../camera/camera.js";
import { roomOf } from "../camera/camera-rooms.js";
import { arrivalEnd } from "../camera/arrival.js";
import { clk, frame } from "../engine/loop.js";

/* ---------- key test: where the direction keys take you on the screen after the camera moved by itself (tools/keytest.sh) ----------
   #keytest            every case         #keytest=door,wall   only the cases whose name starts with one of these
   #keytest=...&keytrace=CASE NAME   also body[data-keytrace]: every frame of the held walk of the cases whose name starts with that (frame, your
     heading, the screen's, CAM.turn, the part of it the keys follow, cut, in / door / out, glide, where you are)
   Read body[data-keytest]. The keys are really pressed (S.keys) and the loop walks you. Angles in degrees, on the ground, between the way you
   go and the way the key points on the screen at that frame (« forward » = away from the camera, into the picture; 0 is right, 180 is inverted).
   Per case:
     re: the forward key let go, then pressed again right after the camera's change · re2: the same a second later · re0: pressed before the walk
     swap: the key held through the change, traded for the forward key in the same frame (no frame with no key down; not when it was the forward key)
     jump: the most your heading in the world turned in one frame while the key stayed down (a held key never swerves: a cut keeps its heading)
     held: where the held key takes you on the screen at the end of the walk (told; judged only where the camera turned slowly: « follow »)
     turn: the camera's own turn (CAM.turn) when re was measured
   fails: re0, re, re2, swap over KT_OFF; jump over KT_JUMP; held over KT_OFF in a « follow » case. Fails must be 0.
   KT_OFF: 5°, a third of what the door test calls « behind me » (DT_ASKEW 15°). KT_JUMP: the keys follow a turn of the camera no faster than a hand
   turns it (KEY_FOLLOW, 86-camera.js: 1.26 rad a second, 1.2° a frame), and the frame's rounding. */
const KT_OFF = 5, KT_JUMP = 2;
function keyTest(only) {
  const DT = 1 / 60, TRN = hv("keytrace") && decodeURIComponent(hv("keytrace")), trace = [], out = {}, real = clk.getDelta, P = player.position, KA = { z: 0, s: Math.PI, q: Math.PI / 2, d: -Math.PI / 2 };
  const wrap = (r) => Math.atan2(Math.sin(r), Math.cos(r)), deg = (r) => +((wrap(r) * 180) / Math.PI).toFixed(1);
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  frame.noDraw = true; clk.getDelta = () => DT;
  const want = (n) => !only || only.some((o) => n.startsWith(o));
  // the yaw of the camera as the screen shows it (from what it looks at towards it, on the ground)
  const scr = () => { cam.updateMatrixWorld(); const e = cam.matrixWorld.elements; return Math.atan2(e[8], e[10]); };
  // one frame with the keys as they are: [the way you went (as a camera yaw), the screen's yaw before it], null if you did not walk
  const step = () => { const ys = scr(), r0 = player.rotation.y, fly = !!S.tp; player.rotation.y = 99; frame(); if (fly || S.tp) { if (player.rotation.y === 99) player.rotation.y = r0; return null; } /* (carried by the bird: the way you face is its own, not the keys') */ if (player.rotation.y === 99) { player.rotation.y = r0; return null; } return [player.rotation.y + Math.PI, ys]; };
  const put = (x, z, y = null) => { if (S.st) leaveSt(false); unfollow(); S.keys.clear(); S.tp = null; P.set(x, 0, z); P.y = y ?? floorAt(x, z, groundAt(x, z) + 0.4); PH.vy = 0; PH.ground = true; };
  const view = (yaw, pitch = 0.4, dist = 27) => Object.assign(S, { yaw, pitch, dist, cy: yaw, cp: pitch, cd: dist });
  const settle = (n = 90) => { for (let i = 0; i < n; i++) frame(); };
  // the key that walks you nearest to a way in the world, as the screen is now
  const keyFor = (m) => { const ys = scr(); return Object.keys(KA).sort((a, b) => Math.abs(wrap(ys + KA[a] - m)) - Math.abs(wrap(ys + KA[b] - m)))[0]; };
  let M = null, name = "";
  const begin = (n, follow = false) => { name = n; M = { fails: 0, follow: follow ? 1 : 0, where: [] }; };
  const judge = (k, v, lim) => { M[k] = v; if (v !== null && Math.abs(v) > lim) { M.fails++; M.where.push(`${k} ${v}°`); } };
  // hold a key for n frames (or until stop()): the most your heading turned in a frame, and where the key takes you on the screen at the end
  const hold = (key, n, stop = null, each = null) => {
    S.keys.clear(); S.keys.add(key); let last = null, jump = 0, held = null, first = null, at = "";
    for (let i = 0; i < n; i++) { each?.(i); const r = step(); if (!r) { last = null; continue; } if (last !== null) { const j = Math.abs(deg(r[0] - last)); if (j > jump) { jump = j; at = `frame ${i} ${CAM.cutAt === simT ? "cut" : ""}`; } } if (TRN && name.startsWith(TRN)) trace.push([i, deg(r[0]), deg(r[1]), deg(CAM.turn), deg(KEYS.part), CAM.cutAt === simT ? "cut" : "-", CAM.b ? "in" : CAM.door ? "door" : "out", S.tr > 0 ? "glide" : "-", ...P.toArray().map((n) => +n.toFixed(1))].join(" ")); last = r[0]; first ??= deg(r[0] - r[1] - KA[key]); held = deg(r[0] - r[1] - KA[key]); if (stop?.()) break; }
    if (jump > KT_JUMP) M.where.push(`swerve ${jump}° at ${at}`);
    M.first = first; judge("jump", +jump.toFixed(1), KT_JUMP); judge("held", held, M.follow ? KT_OFF : 1e9);
  };
  // the held key traded for the forward key with no frame in between; then let go and pressed again; then again a second later
  const press = () => { S.keys.clear(); S.keys.add("z"); const r = step(); return r ? deg(r[0] - r[1]) : null; };
  const after = () => {
    if (!S.keys.has("z")) judge("swap", press(), KT_OFF);
    S.keys.clear(); frame(); M.turn = deg(CAM.turn); judge("re", press(), KT_OFF);
    S.keys.clear(); settle(60); M.turn2 = deg(CAM.turn); judge("re2", press(), KT_OFF); S.keys.clear(); frame();
  };
  const done = () => { M.where = M.where.join(", "); out[name] = M; };
  const gateOf = (b) => roomOf(b)?.gates[0], at = (g, u, lat) => { const n = g.in + u * g.sg, c = (g.a0 + g.a1) / 2 + lat; return g.ax ? [c, n] : [n, c]; }, uOf = (g, p) => ((g.ax ? p.z : p.x) - g.in) * g.sg;
  const toWall = (x, z, dx, dz, y = null) => { put(x, z, y === null ? null : floorAt(x, z, y + 0.4)); settle(5); for (let i = 0; i < 600; i++) { const bx = P.x, bz = P.z; moveP(dx * 0.1, dz * 0.1); if (Math.hypot(P.x - bx, P.z - bz) < 0.02) break; } moveP(-dx * 0.55, -dz * 0.55); };

  // --- through a door on foot, the camera `rel` off the door's axis: in (the cut of camIn), then out (the cut back to the street)
  for (const b of buildings) {
    if (!["Le Tri", "Le donjon", "🧑‍💻 tech"].includes(b.name) || !b.leaf) continue; const g = gateOf(b), deep = Math.min(6, (b.out.x ? b.w : b.d) - 2 - 3);
    for (const rel of [0, 90, 180]) {
      if (!want(`door ${b.name}`)) continue;
      put(...at(g, 10, 0)); view(b.yaw + (rel * Math.PI) / 180); settle(); begin(`door ${b.name}, in, camera ${rel}°`);
      hold(keyFor(b.yaw), 400, () => uOf(g, P) < -deep); after(); done();
      view(b.yaw + Math.PI + (rel * Math.PI) / 180, 0.4, 27); settle(60); begin(`door ${b.name}, out, camera ${rel}°`);
      hold(keyFor(b.yaw + Math.PI), 400, () => uOf(g, P) > 10); after(); done();
    }
    // by the door's key (E) and out by Escape, a key held all along
    if (want(`key ${b.name}`)) {
      put(...at(g, 4, 0)); view(b.yaw + 2); settle(); begin(`key ${b.name}, in by E`);
      hold("z", 40, null, (i) => { if (i === 10) enterRoom(b); }); after(); done();
      view(b.yaw + 2); settle(30); begin(`key ${b.name}, out by Escape`);
      hold("z", 40, null, (i) => { if (i === 10) exitRoom(); }); after(); done();
    }
  }
  // --- a wall behind you, the camera asked for inside it: it has slid round you (CAM.turn). Then a walk along the wall, the key held
  const slide = (nm, dx, dz, dist) => {
    view(Math.atan2(dx, dz) + 0.5, 0.4, dist); settle(150); begin(nm);
    S.keys.clear(); M.turn0 = deg(CAM.turn); judge("re0", press(), KT_OFF); S.keys.clear(); settle(30);
    hold(keyFor(Math.atan2(dx, dz) + Math.PI / 2 + Math.PI), 120); after(); done();
  };
  for (const [nm, x, z, dx, dz] of [["wall outside, west rampart", -40, 20, -1, 0], ["wall outside, the keep's back", 0, -47, 0, 1], ["wall outside, the keep's west side", -18, -27, 1, 0]]) {
    if (!want(nm)) continue; toWall(x, z, dx, dz); slide(nm, dx, dz, 12);
  }
  for (const b of buildings) {
    if (!["Le Tri", "Le donjon"].includes(b.name)) continue;
    for (const [s, dx, dz] of [["west", -1, 0], ["north", 0, -1]]) { const nm = `wall in ${b.name}, ${s}`; if (!want(nm)) continue; enterRoom(b); settle(2); toWall(b.mid.x + (dz ? 1.7 : 0), b.mid.z + (dx ? 1.7 : 0), dx, dz, 0); slide(nm, dx, dz, 27); }
  }
  // --- hidden behind a house, a rampart, the keep, the camera on the other side: it turns to see you again (camSee). The forward key held all along
  // must stay forward on the screen (follow); pressed again while it turns, too
  { const h = buildings.find((b) => b.name === "🧑‍💻 tech"), o = h.out, back = Math.abs(o.x) * h.w / 2 + Math.abs(o.z) * h.d / 2 + 4;
    for (const [nm, x, z, yaw] of [["hidden behind a house", h.mid.x - o.x * back, h.mid.z - o.z * back, Math.atan2(o.x, o.z)], ["hidden behind the south rampart", -20, 41.5, 0], ["hidden behind the keep", 0, -50, 0.3]]) {
      if (!want(nm)) continue;
      put(x, z); view(yaw); settle(30); begin(nm, true); const y0 = S.yaw;
      // (standing: pressed again a second and a half later, while the camera turns if it does; then a walk of 3 s)
      settle(90); M.turned = deg(S.yaw - y0); judge("re0", press(), KT_OFF); S.keys.clear(); frame();
      hold("z", 180); M.turned2 = deg(S.yaw - y0); after(); done();
    } }
  // --- a teleport (the map), the forward key held all along
  if (want("teleport")) { put(0, 60); view(1); settle(); begin("teleport, key held"); hold("z", 400, null, (i) => { if (i === 10) teleport(V(-30, 0, 62)); }); after(); done(); }
  // --- a « poste » left: the key pressed as the camera glides back, held; and a key held since before it was left
  if (want("poste")) {
    const st = tri.stations.find((s) => s.view !== "scope");
    enterRoom(tri); settle(30); enterSt(st); settle(150); leaveSt(false); begin("poste left, key pressed in the glide"); judge("re0", press(), KT_OFF); hold("z", 90); after(); done();
    enterRoom(tri); settle(30); enterSt(st); settle(150); S.keys.add("z"); settle(20); begin("poste left, key held since"); hold("z", 90, null, (i) => { if (i === 0) leaveSt(false); }); after(); done();
  }
  // --- a bench: seated, the camera turned by hand, then up by the forward key
  if (want("bench")) {
    const q = seatPlaces().find((s) => !s.who && Math.abs(groundAt(s.out.x, s.out.z)) < 0.3); if (q) {
      put(q.out.x, q.out.z); view(q.yaw + 2.2); settle(30); sitDown(q); settle(60); begin("bench, standing up"); judge("re0", press(), KT_OFF); hold("z", 60); after(); done(); }
  }
  // --- what you follow left by the forward key
  if (want("follow")) {
    const v = [...bodies].map((x) => x[0]).find((o) => o !== player && !buildings.some((b) => o.position.x > b.x0 && o.position.x < b.x0 + b.w && o.position.z > b.z0 && o.position.z < b.z0 + b.d));
    if (v) { put(0, 60); view(2); settle(30); follow(v); settle(90); begin("follow left by a key"); judge("re0", press(), KT_OFF); hold("z", 90); after(); done(); }
  }
  put(0, 60); settle(5);
  clk.getDelta = real; frame.noDraw = false; clk.getDelta();
  document.body.dataset.keytest = JSON.stringify(out); if (TRN) document.body.dataset.keytrace = trace.join(" ;; ");
}

export function init() {
if (HASH.includes("keytest")) keyTest(hv("keytest")?.split(",").map(decodeURIComponent));
}
