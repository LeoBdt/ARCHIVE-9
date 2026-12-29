import { V } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { HASH, NONE, S, cam, dyn, hv, nearSolids, solids } from "../engine/three-setup.js";
import { RIM } from "../world/land.js";
import { stations } from "../world/buildings.js";
import { A9 } from "../world/castle.js";
import { player } from "../actors/people.js";
import { enterSt, leaveSt } from "../camera/views.js";
import { hk } from "../ui/pointing.js";
import { PROGRESS } from "../world/places.js";
import { ARCH_HOME, archWhere } from "../world/finale-archives.js";
import { keeperOf } from "../ui/portraits.js";
import { PH, blocked, floorAt, hitsBody, inBox, inNow, inRock, set_inNow, set_inRock } from "../actors/physics.js";
import { CAM, CAM_TALL, CAM_THICK } from "../camera/camera.js";
import { clk, frame } from "../engine/loop.js";

/* ---------- access test: can each of the nine ARCHIVE be met on foot? ----------
   #access (or #access=5,7): from the gate, the shortest way on a 30 cm grid with the player's own physics, then really walked, frame by frame, with
   the Z key held (doors open, people are in the way), to 2.2 m of the unit. Then its « poste » is opened and the meeting must be counted.
   body[data-access]: per unit, its place, its « poste », m = metres walked, s = seconds, dist = metres from the unit at the end, y = height of your
   feet, met, solid = frames with the camera inside a big wall. body[data-accessfall] (#access&edges): from the two high places, 16 directions walked for 3 s, then jumped: how many left the stairs, the landing or the floor in mid-air (0 wanted) */
function accessWay(from, to, near = 2.2) {
  const G = 0.3, key = (i, j, y) => `${i},${j},${Math.round(y * 2)}`, held = dyn.splice(0), seen = new Map(), Q = [[0, 0, from.y, null]]; let end = null; seen.set(key(0, 0, from.y), 1);
  for (let h = 0; h < Q.length && h < 900000; h++) {
    const [i, j, y] = Q[h], x = from.x + i * G, z = from.z + j * G; if (Math.hypot(x - to.x, z - to.z) < near && Math.abs(y - to.y) < 1.2) { end = Q[h]; break; }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      let cx = x, cz = z, cy = y, ok = true; for (let k = 1; k <= 2 && ok; k++) { cx = x + (a * G * k) / 2; cz = z + (b * G * k) / 2; set_inNow(NONE); set_inRock(false); if (blocked(cx, cz, cy) || (a && blocked(cx, cz + 0.08, cy)) || (a && blocked(cx, cz - 0.08, cy)) || (b && blocked(cx + 0.08, cz, cy)) || (b && blocked(cx - 0.08, cz, cy))) ok = false; else { const f = floorAt(cx, cz, cy); if (f < cy - 0.6) ok = false; cy = f; } }
      if (!ok || Math.hypot(cx, cz) > RIM) continue; const k = key(i + a, j + b, cy); if (seen.has(k)) continue; seen.set(k, 1); Q.push([i + a, j + b, cy, Q[h]]);
    }
  }
  dyn.push(...held); const out = []; for (let q = end; q; q = q[3]) out.unshift(V(from.x + q[0] * G, q[2], from.z + q[1] * G)); return out;
}
function accessRun(only) {
  const real = clk.getDelta, res = {}; clk.getDelta = () => 1 / 60; frame.noDraw = true;
  const walls = solids.filter((q) => Math.min(q[3] - q[0], q[5] - q[2]) >= CAM_THICK && q[4] - q[1] >= CAM_TALL);
  for (let k = 1; k <= 9; k++) {
    if (only.length && !only.includes(k)) continue;
    const at = A9[k].position.clone(), home = ARCH_HOME[k], st = stations.find((s) => s.name === home) ?? stations.find((s) => s.b?.kind === home && keeperOf(s) === k && (s.on?.() ?? true));
    leaveSt(false); player.position.set(0, 0, 63); PH.vy = 0; for (let i = 0; i < 5; i++) frame();
    const way = accessWay(player.position, at); if (!way.length) { res[k] = { place: archWhere(k), poste: st?.name, way: "none" }; continue; }
    let i = 0, n = 0, m = 0, solidN = 0, stuck = 0; S.keys.clear(); S.keys.add("z");
    while (i < way.length && n < 60 * 240) {
      const p = player.position, a = way[Math.min(way.length - 1, i)], dx = a.x - p.x, dz = a.z - p.z; if (Math.hypot(dx, dz) < 0.25) { i++; continue; }
      S.yaw = S.cy = CAM.steer = Math.atan2(-dx, -dz); const bx = p.x, bz = p.z; frame(); n++; const d = Math.hypot(p.x - bx, p.z - bz); m += d;
      if (d < 0.01) { if (++stuck > 600) break; } else stuck = 0; if (walls.some((q) => inBox(q, cam.position))) solidN++;
    }
    S.keys.clear(); frame(); enterSt(st); frame();
    res[k] = { place: archWhere(k), poste: st.name, m: +m.toFixed(0), s: +(n / 60).toFixed(0), dist: +Math.hypot(at.x - player.position.x, at.z - player.position.z).toFixed(1), y: +player.position.y.toFixed(2), met: !!PROGRESS.archives[k], solid: solidN, ...(i < way.length ? { stuckAt: player.position.toArray().map((v) => +v.toFixed(2)), next: way[i].toArray().map((v) => +v.toFixed(2)), hits: [...nearSolids(player.position.x, player.position.z), ...dyn].filter((q) => hitsBody(q, player.position.x + Math.sign(way[i].x - player.position.x) * 0.1, player.position.z + Math.sign(way[i].z - player.position.z) * 0.1, player.position.y)).map((q) => q.map((v) => +v.toFixed(2))) } : {}) }; leaveSt(false);
  }
  if (HASH.includes("edges")) {
    const low = {}, on = (p) => [[47.5, 43.5, 56.5, 52.5], [48.3, 29.6, 50.1, 44], [-4.1, 44.8, 4.1, 52], [2.1, 41.3, 10.8, 45]].some(([a, b, c, d]) => p.x > a && p.x < c && p.z > b && p.z < d);
    for (const [name, x, y, z] of [["mirador", 50, 12.6, 50.5], ["balcon", 2.6, 5.5, 50.9], ["palier", 3, 5.5, 43], ["escalier du mirador", 49.2, 10.6, 41.5], ["escalier du balcon", 5.4, 4.6, 42.2]]) for (const jump of [false, true]) low[name + (jump ? " en sautant" : "")] = Array.from({ length: 16 }, (_, d) => {
      player.position.set(x, y, z); PH.vy = 0; PH.ground = true; let off = 0; S.keys.clear(); S.keys.add("z"); if (jump) S.keys.add(" ");
      for (let f = 0; f < 180; f++) { S.yaw = S.cy = CAM.steer = (d * Math.PI) / 8; frame(); if (player.position.y > 2 && !on(player.position)) { if (!off) (accessRun.off ??= []).push([name, d, f, ...player.position.toArray().map((v) => +v.toFixed(1))].join(" ")); off = 1; } } S.keys.clear(); return off; }).reduce((a, b) => a + b, 0);
    document.body.dataset.accessfall = JSON.stringify(low);
  }
  CAM.steer = null; clk.getDelta = real; frame.noDraw = false; document.body.dataset.access = JSON.stringify(res);
}

export function init() {
if (hk("access")) { const go = setInterval(() => { if (GATEKEEP.on) return; clearInterval(go); accessRun((hv("access") ?? "").split(",").filter(Boolean).map(Number)); }, 200); }
}
