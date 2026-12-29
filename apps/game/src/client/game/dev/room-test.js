import { onceIn } from "../ui/loading-screen.js";
import { $, T } from "../engine/boot.js";
import { HASH, HIT, S, UNIT, cam, hv, nearSolids, scene, simT } from "../engine/three-setup.js";
import { feed } from "../engine/labels.js";
import { CRYPT, groundAt } from "../world/land.js";
import { buildings, stations } from "../world/buildings.js";
import { tri } from "../world/castle.js";
import { bodies, movers, player } from "../actors/people.js";
import { FOLLOW, enterRoom, enterSt, follow, leaveSt, partsOf, stBox, unfollow, wholeOf } from "../camera/views.js";
import { aidList, hitKey, hk } from "../ui/pointing.js";
import { KU, KUP } from "../world/keep-rooms.js";
import { pickSettle } from "./pick-check.js";
import { PH, blocked, floorAt, inBox, moveP } from "../actors/physics.js";
import { CAM, CAM_GAP, GHOSTS, camBlockers, camDir, spanT, still } from "../camera/camera.js";
import { camStation } from "../camera/camera-rooms.js";
import { SEE } from "../camera/see-player-base.js";
import { arrivalEnd } from "../camera/arrival.js";
import { GLIDE, RF, camGliding } from "../camera/glide.js";
import { DGL } from "../camera/glide-sweep.js";
import { camTarget, clk, frame } from "../engine/loop.js";

/* ---------- room test: every room you can enter, walked through its door, the camera measured frame by frame ----------
   #roomtest            every room          #roomtest=Le Tri,donjon   only the rooms whose name starts with one of these
   #roomtest&proprio    the crypt too (its gate only lifts for an admin)        #roomtest=follow   only the follow
   #roomtest=Le Tri&roomtrace=100,160   also body[data-roomtrace]: frames 100 to 160 (frame, phase, in what, player, camera, pass, room, doorway, cap, lift, wish)
   Read body[data-roomtest] (tools/roomtest.sh). The walk: from 8 m before the door straight to the middle of the room, a full turn of
   the camera, the four corners (each time the nearest free place to stand), the middle again with the camera low then high, back out by the door.
     in: frames with you in the room (past its doorway) · out: of those, frames with the camera outside the room's inner box
     outPass: of those, in the half second after you came through the doorway · passOut: frames with the camera still in the room or its
     doorway in the half second after you left it · solid: frames with the camera in a wall, a floor, a building
     you are not in, or the ground · hidden: frames in the room with you hidden (2 of 3 rays to head, chest and feet stopped by something drawn)
     bare: hidden with no silhouette · dFlip, hFlip: how often per second the camera's distance / height changes direction (more than 5 cm)
     jit: how many of those changes came less than 0.25 s after the one before (a camera that slides along four walls changes direction; one that shakes does it fast)
     shake: jit without the cuts (a frame where the camera moved more than 3 m is a cut, counted in cuts: the count starts again after it)
     step: the furthest the camera moved in one frame beyond what you moved · cuts: frames where it moved more than 3 m
     thumps: frames of the Tri's stamp thump (the camera is shaken 5 cm on purpose, 90-loop.js: not counted as a reversal)
     forced: frames where a piece of furniture stood in the walk's way and you were pushed through it (hidden there is the walk's doing)
   The last case follows whoever walks and whatever flies near a door for 90 s: entries = times the followed thing went into a room,
   in / out / hidden counted on it. It only uses what both this build and an older one have, so the same file measures a before and an after. */
function roomTest(only) {
  const DT = 1 / 60, out = {}, real = clk.getDelta, rc = new T.Raycaster(), pts = [1.75, 1.0, 0.25], dir = new T.Vector3(), from = new T.Vector3(), to = new T.Vector3(), targets = [];
  const opaque = (m) => m.isMesh && m.visible && m.geometry !== UNIT && !m.userData.ghost && m.renderOrder < 10 && m.material !== HIT && m.material.depthWrite !== false && (!m.material.transparent || m.material.opacity > 0.5);
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible || p === player) return false; return true; };
  const hiddenPts = (who, hs = pts) => { targets.length = 0; scene.updateMatrixWorld(); scene.traverse((m) => { if (opaque(m) && shown(m)) targets.push(m); }); let n = 0; from.copy(cam.position); for (const dy of hs) { to.copy(who).y += dy; dir.subVectors(to, from); const len = dir.length(); rc.set(from, dir.divideScalar(len)); rc.far = len - 0.45; if (rc.intersectObjects(targets, false).length) n++; } return n; };
  // the inner box of a room, its doorway, its floors
  const boxOf = (b) => (b.kind === "crypt" ? [CRYPT.x0, CRYPT.y, CRYPT.z0, CRYPT.x1, CRYPT.top, CRYPT.z1] : [b.x0 + 1, 0, b.z0 + 1, b.x0 + b.w - 1, b.h, b.z0 + b.d - 1]);
  const within = (q, p, m = 0) => p.x > q[0] + m && p.x < q[3] - m && p.z > q[2] + m && p.z < q[5] - m && p.y > q[1] - 0.01 && p.y < q[4];
  const doorway = (b, c) => { if (b.kind === "crypt") return c.x >= 10 && c.x <= 12.5 && c.z > -33 && c.z < -30 && c.y < -2; const L = b.leaf; if (!L) return false; const X = b.side === "n" || b.side === "s", v = X ? c.x - b.mid.x : c.z - b.mid.z; return Math.abs(v) < L.DW / 2 && c.y < (L.DH ?? 2.6) && c.x > b.x0 && c.x < b.x0 + b.w && c.z > b.z0 && c.z < b.z0 + b.d; };
  const solidAt = (b) => {
    const c = cam.position; if (c.y < groundAt(c.x, c.z) + 0.05) return "ground";
    for (const x of buildings) {
      if (x.kind === "crypt" || x.airy || x.h <= 3.5) continue;
      if (!(c.x > x.x0 && c.x < x.x0 + x.w && c.z > x.z0 && c.z < x.z0 + x.d && c.y > 0 && c.y < x.h + (x.roofH ?? 0))) continue;
      if (x !== b && !(camGliding() && (GLIDE.on ? GLIDE.b : DGL.h) === x)) /* (28/12: on its way out behind you) */ return x.name; if (!within(boxOf(x), c) && !doorway(x, c)) return "its wall";
      for (const s of x.slabs ?? []) if (c.x > s[0] && c.x < s[3] && c.y > s[1] && c.y < s[4] && c.z > s[2] && c.z < s[5]) return "a floor";
    }
    for (const q of nearSolids(c.x, c.z)) if (q[4] - q[1] >= 2 && Math.min(q[3] - q[0], q[5] - q[2]) >= 1 && inBox(q, c, 0.05)) return "a big thing";
    return null;
  };
  const flips = (log, i) => { let n = 0, d = 0, ext = log[0][i]; for (const r of log) { const v = r[i]; if (!d) { if (Math.abs(v - ext) > 0.05) (d = Math.sign(v - ext)), (ext = v); } else if ((v - ext) * d > 0) ext = v; else if ((ext - v) * d > 0.05) { n++; d = -d; ext = v; } } return +(n / (log.length * DT)).toFixed(2); };
  const TR = hv("roomtrace")?.split(",").map(Number), trace = [];
  // the nearest place to stand around a point: nothing to walk into within 0.7 m (the middle of a room is often a table)
  const clear = (x, z, y) => { for (const [dx, dz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) if (blocked(x + dx, z + dz, y)) return false; return true; };
  const spot = ([x, z], q) => { const y = q[1]; for (let r = 0; r <= 5; r += 0.5) for (let k = 0; k < (r ? 12 : 1); k++) { const px = x + Math.cos(k * 0.5236) * r, pz = z + Math.sin(k * 0.5236) * r; if (px > q[0] + 1 && px < q[3] - 1 && pz > q[2] + 1 && pz < q[5] - 1 && clear(px, pz, y)) return [px, pz]; } return [x, z]; };
  // jitter: direction changes (of more than 5 cm) that come less than a quarter of a second after the one before
  const jits = (log, i, at = {}, noCut = false) => { let n = 0, d = 0, ext = log[0][i], lastAt = -99; log.forEach((r, f) => { const v = r[i]; if (noCut && r[3]) { d = 0; ext = v; return; } if (!d) { if (Math.abs(v - ext) > 0.05) (d = Math.sign(v - ext)), (ext = v); } else if ((v - ext) * d > 0) ext = v; else if ((ext - v) * d > 0.05) { if (f - lastAt < 15) { n++; if (r[2] && !noCut) at[`jit, ${r[2]}`] = (at[`jit, ${r[2]}`] ?? 0) + 1; } lastAt = f; d = -d; ext = v; } }); return n; };
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  frame.noDraw = true; clk.getDelta = () => DT;
  const reset = () => { if (S.st) leaveSt(false); unfollow(); S.keys.clear(); S.tp = null; PH.vy = 0; PH.ground = true; };
  const want = (n) => !only || only.some((o) => n.startsWith(o));
  for (const b of buildings) {
    const crypt = b.kind === "crypt"; if (b.closed || b.airy || b.h <= 3.5 && !crypt || (!b.leaf && !crypt) || !want(b.name)) continue;
    const q = boxOf(b), mid = spot([(q[0] + q[3]) / 2, (q[2] + q[5]) / 2], q), o = b.out, c = 1.6, yaw = Math.atan2(o.x, o.z);
    // the crypt: from the gate's landing down the stair well, through the passage; the others: straight through their door
    const start = crypt ? [14, -20] : [b.door.x + o.x * 7, b.door.z + o.z * 7], way = crypt ? [[14, -31.5], [5, -31.5]] : [], back = crypt ? [[5, -31.5], [14, -31.5], [14, -20]] : [start];
    const legs = [...way.map((p) => ({ to: p, ph: "enter" })), { to: mid, ph: "enter" }, { hold: 1, ph: "enter" }, { hold: 4, yaw: yaw + Math.PI * 2, ph: "turn" },
      ...[[q[0] + c, q[2] + c], [q[3] - c, q[2] + c], [q[3] - c, q[5] - c], [q[0] + c, q[5] - c]].map((p) => ({ to: spot(p, q), ph: "corners" })), { hold: 1, ph: "corners", yaw: yaw + Math.PI * 3 }, { to: mid, ph: "corners" },
      { hold: 1.5, pitch: 0.12, ph: "pitch" }, { hold: 1.5, pitch: 1.3, ph: "pitch" }, { hold: 1, pitch: 0.4, yaw: yaw + Math.PI * 3, ph: "pitch" }, ...back.map((p) => ({ to: p, ph: "leave" })), { hold: 1.5, ph: "leave" }];
    reset(); player.position.set(start[0], groundAt(start[0], start[1]), start[1]); player.position.y = floorAt(start[0], start[1], (crypt ? 0 : player.position.y) + 0.4);
    Object.assign(S, { yaw: crypt ? 0 : yaw, pitch: 0.4, dist: 27, cy: crypt ? 0 : yaw, cp: 0.4, cd: 27 });
    for (let i = 0; i < 90; i++) frame();
    const log = [], where = {}, last = new T.Vector3().copy(cam.position), lastP = new T.Vector3().copy(player.position); let thumps = 0, inN = 0, outN = 0, outPass = 0, solidN = 0, hidden = 0, bare = 0, cuts = 0, step = 0, forced = 0, sinceIn = 9, wasIn = false, sinceOut = 9, passOut = 0;
    // (a leg's turn of the hand is the angle it was written for: what rule 10 has turned the camera on the walk is left out of it, as rule 8's
    // turn is in the leg itself. An absolute yaw spun the hand up to a turn further in the same second. #roomyawabs: as before 26/12)
    const rf0 = typeof RF !== "undefined" ? RF.sum : 0, rfAbs = hk("roomyawabs");
    const WHO = hk("roomwho");
    for (const leg of legs) {
      if (leg.yaw != null && !rfAbs && typeof RF !== "undefined") leg.yaw += RF.sum - rf0;
      const p = player.position, y0 = S.yaw, p0 = S.pitch, len = leg.to ? Math.hypot(leg.to[0] - p.x, leg.to[1] - p.z) : 0, dur = leg.to ? len / 8 : leg.hold, sum0 = SEE.sum; let lt = 0;
      for (; ; lt += DT) {
        const k = Math.min(1, dur ? lt / dur : 1); { const y = y0 + ((leg.yaw ?? y0) - y0) * k + SEE.sum - sum0; if (!SEE.sum || Math.abs(y - S.yaw) > 1e-9) S.yaw = y; } /* (rule 8's own turn is added to the hand's, not undone: as 95-camtest.js) */ S.pitch = p0 + ((leg.pitch ?? p0) - p0) * k;
        if (leg.to) { const dx = leg.to[0] - p.x, dz = leg.to[1] - p.z, l = Math.hypot(dx, dz); if (l < 0.25) break; const bx = p.x, bz = p.z, s = Math.min(l, 8 * DT); moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); if (Math.hypot(p.x - bx, p.z - bz) < s * 0.2) { p.x = bx + (dx / l) * s; p.z = bz + (dz / l) * s; forced++; } }
        else if (lt >= dur) break;
        frame();
        const cp = cam.position, sIn = within(q, p, 0.7), cIn = within(q, cp), mv = cp.distanceTo(last) - p.distanceTo(lastP); last.copy(cp); lastP.copy(p);
        sinceIn = sIn ? (wasIn ? sinceIn + DT : 0) : 9; wasIn = sIn;
        { const s = typeof tri !== 'undefined' && S.room === tri ? simT - (tri.stampAt ?? -9) - 0.12 : -1, thump = s > -0.02 && s < 0.18 && log.length; log.push(thump ? [log[log.length - 1][0], log[log.length - 1][1], leg.ph] : [cp.distanceTo(camTarget), cp.y, leg.ph, mv > 3]); if (thump) thumps++; } if (mv > step) step = mv; if (mv > 3) { cuts++; where[`cut, ${leg.ph}`] = (where[`cut, ${leg.ph}`] ?? 0) + 1; }
        if (sIn) { inN++; if (!cIn) { outN++; if (sinceIn < 0.5) outPass++; else where[`out, ${leg.ph}`] = (where[`out, ${leg.ph}`] ?? 0) + 1; } }
        if (TR && log.length >= TR[0] && log.length < TR[1]) trace.push([log.length, leg.ph, solidAt(sIn || doorway(b, p) ? b : null) ?? '-', ...p.toArray(), ...cp.toArray(), typeof CAM !== 'undefined' ? `${CAM.pass ? 'pass-' + CAM.pass.side : ''} b:${CAM.b ? 1 : 0} g:${CAM.g ? 1 : 0} cap ${CAM.cap?.toFixed(2)} lift ${CAM.lift.toFixed(2)} turn ${CAM.turn.toFixed(2)} yaw ${S.yaw.toFixed(2)}` : '', S.cd].map((n) => (typeof n === 'number' ? +n.toFixed(2) : n)).join(' '));
        // the half second after you came out: the camera may still be in the room or its doorway, on its way out behind you
        sinceOut = sIn || doorway(b, p) ? 0 : sinceOut + DT;
        const sol = solidAt(sIn || doorway(b, p) ? b : null); if (sol === b.name && sinceOut < 0.55 && (cIn || doorway(b, cp))) passOut++; else if (sol) { solidN++; where[`in ${sol}, ${leg.ph}`] = (where[`in ${sol}, ${leg.ph}`] ?? 0) + 1; }
        if (sIn && log.length % 12 === 0 && hiddenPts(p) >= 2) { hidden += 12; where[`hidden, ${leg.ph}`] = (where[`hidden, ${leg.ph}`] ?? 0) + 12;
          // #roomwho: what hides you, by the first thing each stopped ray meets (its mesh's tags, where it was met to half a metre)
          if (WHO) for (const dy of pts) { to.copy(p).y += dy; dir.subVectors(to, from.copy(cam.position)); const len = dir.length(); rc.set(from, dir.divideScalar(len)); rc.far = len - 0.45; const h = rc.intersectObjects(targets, false)[0]; if (!h) continue; const o = h.object; let tag = ""; for (let x = o; x && x !== scene; x = x.parent) tag += (x.userData.poste ? "poste " : "") + (x.userData.fm ? "formes " : "") + (x.userData.fig ? "fig " : "") + (x.userData.b?.name && !tag.includes("@") ? "@" : "") + (x.name && x.name.length < 30 ? x.name + " " : ""); const kk = `who: ${tag}${o.userData.key ?? ""} ${h.point.toArray().map((n) => (Math.round(n * 2) / 2)).join(",")}`; where[kk] = (where[kk] ?? 0) + 4; } if (!GHOSTS.on) { bare += 12; const o = rc.intersectObjects(targets, false)[0]?.object; let nm = "?"; for (let x = o; x; x = x.parent) if (x.userData.b || x.name) { nm = x.userData.b?.name ?? x.name; break; } const hp = TR ? rc.intersectObjects(targets, false)[0]?.point : null, kk = `bare: ${nm} ${o ? o.type + (o.userData.key ?? "") : ""}${hp ? ` at ${hp.toArray().map((n) => n.toFixed(1))} cam ${cp.toArray().map((n) => n.toFixed(1))} p ${p.toArray().map((n) => n.toFixed(1))} occ:${o?.userData.occ ?? o?.parent?.userData.occ} still:${o ? still(o) : ''}` : ""}`; where[kk] = (where[kk] ?? 0) + 12; } }
      }
    }
    out[b.name] = { n: log.length, in: inN, out: outN, outPass, passOut, solid: solidN, hidden, bare, dFlip: flips(log, 0), hFlip: flips(log, 1), jit: jits(log, 0, where) + jits(log, 1, where), shake: jits(log, 0, {}, true) + jits(log, 1, {}, true), step: +step.toFixed(2), cuts, forced, thumps, where };
  }
  if (want("follow")) {
    reset(); player.position.set(0, 0, 60); for (let i = 0; i < 30; i++) frame();
    const rooms = buildings.filter((b) => !b.closed && !b.airy && b.h > 3.5 && b.leaf), where = {}; let n = 0, inN = 0, outN = 0, hid = 0, entries = 0, was = null, picked = 0, lastPick = -9;
    const roomOfP = (p) => rooms.find((b) => within(boxOf(b), p, 0.7)) ?? null, nearDoor = (p) => Math.min(...rooms.map((b) => Math.hypot(b.door.x - p.x, b.door.z - p.z)));
    for (let f = 0; f < 90 * 60; f++) {
      // whoever is nearest to a door and still outside; again every 8 s, or when the followed thing is gone
      if (!S.follow?.parent || f * DT - lastPick > 8) { let best = null, bd = 30; for (const o of [...[...movers].map((m) => m.o), ...[...bodies].map((x) => x[0])]) { if (!o.parent || o === player || roomOfP(o.position)) continue; const d = nearDoor(o.position); if (d < bd) { bd = d; best = o; } } if (best && best !== S.follow) { follow(best); picked++; was = null; } lastPick = f * DT; }
      frame(); if (!S.follow) continue; n++;
      const p = FOLLOW.pos, b = roomOfP(p); if (b && b !== was) entries++; was = b;
      if (b) { inN++; if (!within(boxOf(b), cam.position)) { outN++; where[`out, ${b.name}`] = (where[`out, ${b.name}`] ?? 0) + 1; } if (f % 12 === 0 && hiddenPts(p, [0.8]) >= 1) { hid += 12; where[`hidden, ${b.name}`] = (where[`hidden, ${b.name}`] ?? 0) + 12; } }
    }
    unfollow(); out["follow: whoever nears a door, 90 s"] = { n, picked, entries, in: inN, out: outN, hidden: hid, where };
  }
  clk.getDelta = real; frame.noDraw = false; clk.getDelta();
  document.body.dataset.roomtest = JSON.stringify(out); if (TR) document.body.dataset.roomtrace = trace.join(" ;; ");
}

export function init() {
if (HASH.includes("roomtest")) roomTest(hv("roomtest")?.split(",").map(decodeURIComponent));
// stshare: every « poste » entered in turn; how much of the box of its objects is on screen, clear of the panel and of the help line
// (body[data-stshare]: room | name | share % | field of view | distance asked and what the room gives | the line's height). tools/stshare.sh [size]
if (HASH.includes("stshare")) {
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  const real = clk.getDelta, pc = new T.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 900), v = new T.Vector3(), pos = new T.Vector3(), rows = []; frame.noDraw = true; clk.getDelta = () => 1 / 60;
  for (const st of stations) {
    if (st.view === "scope") continue;
    enterSt(st); frame(); frame();
    const P = $("#panel").getBoundingClientRect(), L = $("#line").getBoundingClientRect(), W = innerWidth, H = innerHeight, wide = P.width > W * 0.6, right = P.left + P.right > W, tx = !P.width || wide ? 0 : right ? (W - P.left) / 2 : -P.right / 2, ty = wide ? (H - P.top) / 2 : 0;
    const look = S.sc, sd = S.sd; pos.set(look.x + Math.sin(S.sy) * Math.cos(S.sp) * sd, look.y + Math.sin(S.sp) * sd, look.z + Math.cos(S.sy) * Math.cos(S.sp) * sd); const k = st.b ? camStation(st.b, look, pos) : 1;
    pc.fov = S.fov; pc.aspect = W / H; pc.updateProjectionMatrix(); pc.position.copy(pos); pc.lookAt(look); pc.updateMatrixWorld();
    const B = stBox(st).clone(), x1 = P.width && !wide && right ? P.left - 8 : W, x0 = P.width && !wide && !right ? P.right + 8 : 0, y1 = Math.min(wide ? P.top - 8 : H, L.height ? L.top - 4 : H); let ok = 0, n = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let m = 0; m < 4; m++) { v.set(B.min.x + ((B.max.x - B.min.x) * i) / 3, B.min.y + ((B.max.y - B.min.y) * j) / 3, B.min.z + ((B.max.z - B.min.z) * m) / 3).project(pc); const x = ((v.x + 1) / 2) * W - tx, y = ((1 - v.y) / 2) * H - ty; n++; if (v.z < 1 && x >= x0 && x <= x1 && y >= 0 && y <= y1) ok++; }
    rows.push(`${st.b?.name ?? "dehors"}|${st.name}|${Math.round((100 * ok) / n)}|fov ${S.fov}|d ${sd.toFixed(1)} got ${(k * sd).toFixed(1)}|line ${Math.round(H - L.top)}|box ${B.min.toArray().map((n) => n.toFixed(1))} to ${B.max.toArray().map((n) => n.toFixed(1))} p ${S.sp.toFixed(2)} y ${(S.sy - Math.atan2(st.cam.x - st.look.x, st.cam.z - st.look.z)).toFixed(2)} cam ${pos.toArray().map((n) => n.toFixed(1))} panel ${[P.left, P.top, P.width, P.height].map(Math.round)}`);
    leaveSt(false);
  }
  clk.getDelta = real; frame.noDraw = false; document.body.dataset.stshare = rows.join(" ;; ");
}
// linecheck: the help line and the till roll as they are laid out while walking (body[data-linecheck]: both rectangles, do they overlap). tools/linecheck.sh [size]
if (HASH.includes("linecheck")) {
  feed("Répondu dans 🚀 agent-3, une ligne assez longue pour tenir sur deux rangs du rouleau"); for (let i = 0; i < 30; i++) frame();
  const r = (id) => { const q = $(id).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); }, a = r("#line"), b = r("#roll");
  document.body.dataset.linecheck = `${innerWidth}x${innerHeight}|line ${a}|roll ${b}|${a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3] ? "OVERLAP" : "clear"}|${$("#line").textContent.length} letters`;
}
// rayprobe=x,y,z,yaw,pitch: the big things on a camera ray from that point, 30 long (body[data-rayprobe]: box, name, where the ray is in it)
if (hv("rayprobe")) { const [x, y, z, yw, pt] = hv("rayprobe").split(",").map(Number), t = new T.Vector3(x, y, z), ray = camDir(yw, pt), out = [], seen = new Set();
  camBlockers(t, ray, 0, 30, (q) => { if (seen.has(q)) return; seen.add(q); const sp = spanT(t, ray[0], ray[1], ray[2], q, CAM_GAP, 30); if (sp) out.push(`${q.slice(0, 6).map((n) => +n.toFixed(1))} ${buildings.find((b) => b.camBox === q)?.name ?? ""} ${sp.map((n) => n.toFixed(1))}`); });
  document.body.dataset.rayprobe = out.join(" ;; ") || "nothing"; }
// followcheck: 6 minutes of the kingdom; three things of every flow followed as they come, 15 s each at most; the frames where the camera
// stands in a building that is not the room it is in (body[data-followcheck]: flow | frames | in a building | of which above its walls, in the roof | which). tools/followcheck.sh
if (HASH.includes("followcheck")) {
  frame.noDraw = true; clk.getDelta = () => 1 / 60; for (let i = 0; i < 120; i++) frame();
  const got = new Map(), done = new Set(); let cur = null, left = 0;
  for (let i = 0; i < 21600; i++) {
    if (cur && (!S.follow || !left-- || !cur.o.parent)) { unfollow(); cur = null; }
    if (!cur && i % 30 === 0) scene.traverse((x) => { const f = x.userData.tr?.flow; if (!f || cur || done.has(x) || (got.get(f)?.k ?? 0) >= 3) return; done.add(x); const r = got.get(f) ?? { k: 0, n: 0, inB: 0, roof: 0, at: {} }; got.set(f, r); r.k++; cur = { o: x, r }; left = 900; follow(x); });
    frame(); if (!cur || !S.follow) continue; const c = cam.position, r = cur.r; r.n++;
    for (const b of buildings) if (b !== CAM.b && b.group && !b.airy && !b.cam?.under && c.x > b.x0 && c.x < b.x0 + b.w && c.z > b.z0 && c.z < b.z0 + b.d && c.y > 0 && c.y < b.h + (b.roofH ?? 2)) { r.inB++; if (c.y > b.h) r.roof++; r.at[b.name] = (r.at[b.name] ?? 0) + 1; }
  }
  document.body.dataset.followcheck = [...got].map(([f, r]) => `${f} × ${r.k}|${r.n}|${r.inB}|${r.roof}|${Object.entries(r.at).map(([k, v]) => `${k} ${v}`).join(", ")}`).join(" ;; ");
}
// stglide: every « poste » entered from the one before, then left; the frames of those glides where the camera stands in a building that is
// neither the poste's nor the one you are in, or above a building's walls: in its roof (body[data-stglide]: frames | in another building | in a roof | where)
if (HASH.includes("stglide")) {
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  frame.noDraw = true; clk.getDelta = () => 1 / 60; let n = 0, other = 0, roof = 0; const at = {};
  const look = (st, tag) => { for (let i = 0; i < 70; i++) { frame(); n++; const c = cam.position;
    for (const b of buildings) { if (!b.group || b.airy || b.kind === "crypt" || !(c.x > b.x0 && c.x < b.x0 + b.w && c.z > b.z0 && c.z < b.z0 + b.d && c.y > 0 && c.y < b.h + (b.roofH ?? 2))) continue;
      const up = c.y > b.h - 0.2, wrong = b !== st?.b && b !== S.room; if (up) roof++; else if (wrong) other++; if (up || wrong) { const k = `${tag} ${st?.name ?? ""}: ${b.name}`; at[k] = (at[k] ?? 0) + 1; } } } };
  for (const st of stations) { if (st.view === "scope") continue; enterSt(st); look(st, "to"); }
  leaveSt(false); look(null, "back");
  for (const st of stations.filter((s, i) => s.view !== "scope" && i % 9 === 0)) { enterSt(st); look(st, "to"); leaveSt(false); look(null, "back from"); }
  document.body.dataset.stglide = `${n}|${other}|${roof}|${Object.entries(at).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(", ")}`;
}
// stprobe=Name: one « poste » seen from other sides, heights and fields; how many of its parts the mouse reaches from each
// (body[data-stprobe]: turn | pitch | field | distance asked and given | camera | parts reached of all). The first line is the view it takes.
if (hv("stprobe")) onceIn(() => {
  const st = stations.find((s) => s.name.startsWith(decodeURIComponent(hv("stprobe")))), rows = []; if (!st) return (document.body.dataset.stprobe = "no such poste");
  if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
  if (typeof KUP !== "undefined" && KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
  pickSettle(3); enterSt(st); pickSettle(40);
  const pulled = []; st.extra?.traverse((m) => m.userData.hot?.item && pulled.push(m.userData.hot.item));
  const want = new Set([...st.hots.map((m) => m.userData.hot.item), ...pulled].filter((it) => it && !wholeOf(st, it)).flatMap((it) => (partsOf(it).length ? partsOf(it).map((part) => hitKey({ st, item: it, part })) : [hitKey({ st, item: it })])));
  const count = () => { pickSettle(40); const got = new Set(aidList().map((a) => a.k).filter((k) => k[0] === "i")); return `${[...want].filter((k) => got.has(k)).length}/${want.size}`; };
  const v0 = { sy: S.sy, sp: S.sp, sd: S.sd, fov: S.fov }, row = (tag) => rows.push(`${tag}|y ${(S.sy - v0.sy).toFixed(2)}|p ${S.sp.toFixed(2)}|fov ${S.fov}|d ${S.sd.toFixed(1)}|cam ${cam.position.toArray().map((n) => n.toFixed(1))}|${count()}`);
  row("taken");
  for (const [dy, sp, fov, k] of (hv("stviews") ?? "0,0.1,50,1;0,0.1,80,0.6;0,0.4,50,1;0,0.7,50,1;0,1,50,1;0.5,0.25,60,1;-0.5,0.25,60,1").split(";").map((s) => s.split(",").map(Number))) { Object.assign(S, { sy: v0.sy + dy, sp, fov, sd: v0.sd * k }); row("tried"); }
  document.body.dataset.stprobe = rows.join(" ;; ");
});
}
