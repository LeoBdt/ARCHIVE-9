import { T } from "../engine/boot.js";
import { S, cam, hv, nearSolids } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { SHOPW } from "../shop/shop-building.js";
import { player } from "../actors/people.js";
import { leaveSt, unfollow } from "../camera/views.js";
import { hk } from "../ui/pointing.js";
import { PH, floorAt, moveP } from "../actors/physics.js";
import { CAM, GHOSTS } from "../camera/camera.js";
import { SEE } from "../camera/see-player-base.js";
import { arrivalEnd } from "../camera/arrival.js";
import { RF } from "../camera/glide.js";
import { SHOP_B } from "../shop/shop.js";
import { camTarget, clk, frame } from "../engine/loop.js";

/* ---------- how much the camera moves in the shop, next to two rooms of its size (the measure behind « very sensitive ») ----------
   #shopcam             the shop and the two rooms nearest to it in floor area      #shopcam=Le Tri,Boutique   only the rooms whose name starts so
   Read body[data-shopcam] (tools/now.mjs or tools/attr.sh "jour&dbg&shopcam" shopcam 200000). Per room and zoom (27, 12, 6):
     walk: door, middle, the four corners, round the two biggest pieces of furniture (in the shop: each section, round the show stands and
           every pillar), out. The way between two points goes round what stands there (a grid search), at a walk (8 m/s).
       m: metres walked · camM: metres the camera moved for one metre walked · yaw: degrees it turned round you for one metre walked
       dist: metres its distance changed for one metre walked · cuts: frames where it moved more than 3 m · flips: times its distance changed
       direction (more than 5 cm) per second · see: turns of rule 8 · follow: degrees rule 10 turned · fix: degrees the walls turned it (CAM.turn)
       hidden: frames with your silhouette showing
     spin: standing in the middle, one full turn of the hand in 4 s. camM: metres the camera moved · dist: metres its distance changed ·
           extra: degrees it turned beyond the hand's 360 · flips, cuts
     drag: twelve small drags (40 px: 0.24 rad, each way) from three places. gain: degrees the camera turned for one degree of the hand ·
           dist: cm its distance changed for one drag · cuts */
function shopCamTest(only) {
  const DT = 1 / 60, real = clk.getDelta, out = {}, G = 0.25, R = 0.42;
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  frame.noDraw = true; clk.getDelta = () => DT;
  const boxOf = (b) => (b.cam?.box ? [b.cam.box[0] + 0.4, b.cam.box[1], b.cam.box[2] + 0.4, b.cam.box[3] - 0.4, b.cam.box[4], b.cam.box[5] - 0.4] : [b.x0 + 1, 0, b.z0 + 1, b.x0 + b.w - 1, b.h, b.z0 + b.d - 1]);
  const things = (q) => { const L = new Set(); for (let x = q[0]; x <= q[3]; x += 2) for (let z = q[2]; z <= q[5]; z += 2) for (const s of nearSolids(x, z)) if (s[3] > q[0] + 0.3 && s[0] < q[3] - 0.3 && s[5] > q[2] + 0.3 && s[2] < q[5] - 0.3 && s[4] > q[1] + 0.45 && s[1] < q[1] + 1.8) L.add(s); return [...L]; };
  const reset = () => { if (S.st) leaveSt(false); unfollow(); S.keys.clear(); S.tp = null; PH.vy = 0; PH.ground = true; };
  const rooms = buildings.filter((b) => !b.closed && !b.airy && b.h > 3.5 && b.leaf && b.kind !== "crypt" && !b.slabs?.length), area = (b) => { const q = boxOf(b); return (q[3] - q[0]) * (q[5] - q[2]); };
  const A0 = area(SHOP_B), refs = rooms.filter((b) => b !== SHOP_B).sort((a, b) => Math.abs(area(a) - A0) - Math.abs(area(b) - A0)).slice(0, 2);
  const list = only ? rooms.filter((b) => only.some((o) => b.name.startsWith(o))) : [SHOP_B, ...refs];
  for (const b of list) {
    const q = boxOf(b), T_ = things(q), y = q[1], o = b.out, door = [b.door.x - o.x * 2.6, b.door.z - o.z * 2.6], start = [b.door.x + o.x * 7, b.door.z + o.z * 7];
    const free = (x, z) => x > q[0] && x < q[3] && z > q[2] && z < q[5] && !T_.some((s) => x > s[0] - R && x < s[3] + R && z > s[2] - R && z < s[5] + R);
    const nx = Math.ceil((q[3] - q[0]) / G), nz = Math.ceil((q[5] - q[2]) / G), cell = (x, z) => [Math.round((x - q[0]) / G), Math.round((z - q[2]) / G)], at = (i, j) => [q[0] + i * G, q[2] + j * G];
    const near = ([x, z]) => { for (let r = 0; r < 6; r += G) for (let k = 0; k < (r ? 16 : 1); k++) { const px = x + Math.cos(k * 0.3927) * r, pz = z + Math.sin(k * 0.3927) * r; if (free(...at(...cell(px, pz)))) return at(...cell(px, pz)); } return [x, z]; };
    const sight = (a, c) => { const n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.1); for (let i = 0; i <= n; i++) if (!free(a[0] + ((c[0] - a[0]) * i) / n, a[1] + ((c[1] - a[1]) * i) / n)) return false; return true; };
    // the way from a to c round the furniture: breadth first on the grid, then the corners that can be cut are cut
    const way = (a, c) => {
      if (sight(a, c)) return [c]; const [i0, j0] = cell(...a), [i1, j1] = cell(...c), prev = new Map([[i0 * 1000 + j0, -1]]), Q = [[i0, j0]];
      for (let h = 0; h < Q.length; h++) { const [i, j] = Q[h]; if (i === i1 && j === j1) break; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + di, v = j + dj, k = u * 1000 + v; if (u < 0 || v < 0 || u > nx || v > nz || prev.has(k) || !free(...at(u, v))) continue; prev.set(k, i * 1000 + j); Q.push([u, v]); } }
      if (!prev.has(i1 * 1000 + j1)) return [c]; const pts = []; for (let k = i1 * 1000 + j1; k !== -1; k = prev.get(k)) pts.push(at(Math.floor(k / 1000), k % 1000)); pts.reverse();
      const cut = [a]; for (let i = 1; i < pts.length; ) { let j = pts.length - 1; while (j > i && !sight(cut[cut.length - 1], pts[j])) j--; cut.push(pts[j]); i = j + 1; } return cut.slice(1);
    };
    const round = (s, m = 1) => [[s[0] - m, s[2] - m], [s[3] + m, s[2] - m], [s[3] + m, s[5] + m], [s[0] - m, s[5] + m], [s[0] - m, s[2] - m]].map(near);
    const mid = near([(q[0] + q[3]) / 2, (q[2] + q[5]) / 2]), c = 1.6, corners = [[q[0] + c, q[2] + c], [q[3] - c, q[2] + c], [q[3] - c, q[5] - c], [q[0] + c, q[5] - c]].map(near);
    const big = [...T_].sort((a, c2) => (c2[3] - c2[0]) * (c2[5] - c2[2]) - (a[3] - a[0]) * (a[5] - a[2]));
    let stops;
    if (b === SHOP_B) {
      const pillars = T_.filter((s) => s[4] - s[1] > 3 && Math.max(s[3] - s[0], s[5] - s[2]) < 1 && s[0] > q[0] + 0.5 && s[3] < q[3] - 0.5 && s[2] > q[2] + 0.5 && s[5] < q[5] - 0.5);
      const stands = SHOPW.sec.map((s) => s.show).filter(Boolean).concat(SHOPW.show ? [SHOPW.show] : []).map((s) => [s.p[0] - (s.r ?? 0.8), 0, s.p[2] - (s.r ?? 0.8), s.p[0] + (s.r ?? 0.8), 1, s.p[2] + (s.r ?? 0.8)]);
      stops = [near(door), ...SHOPW.sec.map((s) => near(s.at)), ...stands.flatMap((s) => round(s)), ...pillars.flatMap((s) => round(s, 0.9)), mid, near(door)];
      out.layout = { box: q.map((n) => +n.toFixed(1)), things: T_.length, pillars: pillars.length, stands: stands.length, tops: SHOPW.furn.map((f) => f[4]).join(" "), ridge: +SHOPW.ridge.toFixed(1) };
    } else stops = [near(door), mid, ...corners, ...big.slice(0, 2).flatMap((s) => round(s)), mid, near(door)];
    const row = (out[b.name] = { size: [+(q[3] - q[0]).toFixed(1), +(q[5] - q[2]).toFixed(1), +(q[4] - q[1]).toFixed(1)], things: T_.length });
    for (const zoom of [27, 12, 6]) {
      const yaw = Math.atan2(o.x, o.z);
      reset(); player.position.set(start[0], groundAt(start[0], start[1]), start[1]); Object.assign(S, { yaw, pitch: 0.4, dist: zoom, cy: yaw, cp: 0.4, cd: zoom });
      for (let i = 0; i < 90; i++) frame();
      const last = new T.Vector3(), lastP = new T.Vector3(); var cutsAt = [], inF = 0; let m, camM, yawD, distM, cuts, flips, d0, dir, ext, n, hid, lastA, lastD;
      const head = () => Math.atan2(cam.position.x - camTarget.x, cam.position.z - camTarget.z), zero = () => { m = camM = yawD = distM = cuts = flips = n = hid = inF = 0; dir = 0; last.copy(cam.position); lastP.copy(player.position); lastA = head(); lastD = ext = cam.position.distanceTo(camTarget); };
      const tick = () => {
        frame(); n++; const cp = cam.position, mv = cp.distanceTo(last), d = cp.distanceTo(camTarget), a = head(); let da = a - lastA; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
        m += Math.hypot(player.position.x - lastP.x, player.position.z - lastP.z);
        if (mv - player.position.distanceTo(lastP) > 3) { cuts++; cutsAt.push(player.position.x.toFixed(1) + "," + player.position.z.toFixed(1)); } else { camM += mv; yawD += (da * 180) / Math.PI; distM += Math.abs(d - lastD); }
        if (!dir) { if (Math.abs(d - ext) > 0.05) { dir = Math.sign(d - ext); ext = d; } } else if ((d - ext) * dir > 0) ext = d; else if ((ext - d) * dir > 0.05) { flips++; dir = -dir; ext = d; }
        if (GHOSTS.on) hid++; if (b === SHOP_B && SHOPW.furn.some((f) => cp.x > f[0] && cp.x < f[2] && cp.z > f[1] && cp.z < f[3] && cp.y < SHOPW.F + f[4])) inF++; last.copy(cp); lastP.copy(player.position); lastA = a; lastD = d;
      };
      const walk = (to) => { const p = player.position; for (let f = 0; f < 1200; f++) { const dx = to[0] - p.x, dz = to[1] - p.z, l = Math.hypot(dx, dz); if (l < 0.2) return; const bx = p.x, bz = p.z, s = Math.min(l, 8 * DT); moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); if (Math.hypot(p.x - bx, p.z - bz) < s * 0.2) { p.x = bx + (dx / l) * s; p.z = bz + (dz / l) * s; forced++; } tick(); } };
      let forced = 0; zero(); cutsAt.length = 0; const see0 = SEE.turns ?? 0, rf0 = RF.sum; let fix = 0, lastT = CAM.turn, rfD = 0, lastRf = RF.sum;
      const tick0 = tick, tickW = () => { tick0(); fix += Math.abs(CAM.turn - lastT); lastT = CAM.turn; rfD += Math.abs(RF.sum - lastRf); lastRf = RF.sum; };
      { const p = player.position; let from = [p.x, p.z]; const legs = [near(door), ...stops.slice(1)]; walkAll: for (const s of [door, ...legs, start]) { const inRoom = free(...from) && free(...s); for (const w of inRoom ? way(from, s) : [s]) { const p0 = n; walk2(w); if (n - p0 >= 1200) break walkAll; } from = s; } function walk2(to) { const pp = player.position; for (let f = 0; f < 1200; f++) { const dx = to[0] - pp.x, dz = to[1] - pp.z, l = Math.hypot(dx, dz); if (l < 0.2) return; const bx = pp.x, bz = pp.z, s = Math.min(l, 8 * DT); moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); if (Math.hypot(pp.x - bx, pp.z - bz) < s * 0.2) { pp.x = bx + (dx / l) * s; pp.z = bz + (dz / l) * s; forced++; } tickW(); } } }
      const f2 = (v) => +v.toFixed(2);
      row["walk " + zoom] = { m: Math.round(m), camM: f2(camM / m), yaw: f2(yawD / m), dist: f2(distM / m), cuts, flips: f2(flips / (n * DT)), see: (SEE.turns ?? 0) - see0, follow: Math.round((rfD * 180) / Math.PI), fix: Math.round((fix * 180) / Math.PI), hidden: hid, forced, inFurn: inF, at: cutsAt.join(" ") };
      // a full turn of the hand, standing in the middle
      reset(); player.position.set(mid[0], floorAt(mid[0], mid[1], y + 0.5), mid[1]); Object.assign(S, { yaw, cy: yaw, dist: zoom, cd: zoom }); for (let i = 0; i < 120; i++) frame();
      zero(); for (let i = 0; i < 240; i++) { S.yaw += (Math.PI * 2) / 240; tick(); } for (let i = 0; i < 60; i++) tick();
      row["spin " + zoom] = { camM: f2(camM), dist: f2(distM), extra: Math.round(Math.abs(yawD - 360)), flips, cuts };
      // small drags, each way, from three places
      let gain = 0, dd = 0, dc = 0, k = 0;
      for (const at_ of [mid, corners[0], stops[Math.min(2, stops.length - 1)]]) {
        reset(); player.position.set(at_[0], floorAt(at_[0], at_[1], y + 0.5), at_[1]); for (let i = 0; i < 120; i++) frame();
        for (let j = 0; j < 4; j++) { zero(); const sg = j % 2 ? 1 : -1; for (let i = 0; i < 8; i++) { S.yaw += sg * 5 * 0.006; tick(); } for (let i = 0; i < 40; i++) tick(); gain += yawD / ((40 * 0.006 * 180) / Math.PI); dd += distM; dc += cuts; k++; }
      }
      row["drag " + zoom] = { gain: f2(gain / k), dist: Math.round((dd / k) * 100), cuts: dc };
    }
  }
  clk.getDelta = real; frame.noDraw = false; reset(); document.body.dataset.shopcam = JSON.stringify(out);
}

export function init() {
if (hk("shopcam")) shopCamTest(hv("shopcam")?.split(","));
}
