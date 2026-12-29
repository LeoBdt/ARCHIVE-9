import { T } from "../engine/boot.js";
import { HASH, S, cam, hv } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { enterRoom, exitRoom } from "../camera/views.js";
import { PH, floorAt, moveP } from "../actors/physics.js";
import { CAM } from "../camera/camera.js";
import { gateU, gateV, roomOf } from "../camera/camera-rooms.js";
import { arrivalEnd } from "../camera/arrival.js";
import { GLIDE } from "../camera/glide.js";
import { DGL } from "../camera/glide-sweep.js";
import { camTarget, clk, frame } from "../engine/loop.js";



export function init() {
/* ---------- thresholds test: every door of the kingdom, in from eight sides, out, by the feet and by the keys (tools/seuils.sh) ----------
   #seuils            every building with a door        #seuils=Le Tri,La tour   only those whose name starts with one of these
   Read body[data-seuils] = { door: { case: [cuts, biggest step of the camera in a frame less yours (m), ° off « behind you » when it is over, frames
   in something solid or in a room you are not in] } }. Cases: in N (the camera N° off the door's axis), run N, out (rule 10 has put it behind you), E, Échap.
   A cut: a frame that moves the camera more than 3 m beyond what you moved (the door test's own measure). off: measured 1 s after the threshold
   (the keys: 1.5 s). #seuiltrace=CASE: body[data-seuiltrace], its frames: you u, v; camera u, v, y, distance; yaw, in, cap, turn, out, glide. It uses only what the build before 28/12 has too. */
if (hv("seuils") !== null || /[#&]seuils/.test(HASH)) setTimeout(() => {
  const only = hv("seuils")?.split(","), DT = 1 / 60, P = player.position, out = {}, fw = new T.Vector3(), last = new T.Vector3(), lp = new T.Vector3(), real = clk.getDelta, TR = hv("seuiltrace"), TL = [];
  if (S.intro) arrivalEnd(); frame.noDraw = true; clk.getDelta = () => DT;
  const settle = (n) => { for (let i = 0; i < n; i++) frame(); };
  for (const b of buildings) {
    if (b.closed || b.airy || !b.leaf || b.cam?.under || (only && !only.some((o) => b.name.startsWith(o)))) continue; const r = roomOf(b), g = r?.gates[0]; if (!g) continue;
    const o = b.out, mid = (g.a0 + g.a1) / 2, at = (u) => { const n = g.in + u * g.sg; return g.ax ? [mid, n] : [n, mid]; }, res = (out[b.name] = {}), deep = Math.min(6, (o.x ? b.w : b.d) - 5); let M;
    const bad = () => { const c = cam.position; if (c.y < groundAt(c.x, c.z)) return true; for (const x of buildings) { if (!x.group || x.airy || x.cam?.under || c.x < x.x0 || c.x > x.x0 + x.w || c.z < x.z0 || c.z > x.z0 + x.d || c.y > x.h + (x.roofH ?? 0)) continue; if (x !== b) return true; const u = gateU(g, c); if (c.x > x.x0 + 1 && c.x < x.x0 + x.w - 1 && c.z > x.z0 + 1 && c.z < x.z0 + x.d - 1 && c.y < x.h) return false; return !(u >= 0 && u <= g.depth + 0.01 && gateV(g, c) < 0 && c.y < g.y1); } return false; };
    const tick = () => { frame(); const m = cam.position.distanceTo(last) - P.distanceTo(lp); if (m > 3) { M[0]++; (M.cu ??= []).push(`${gateU(g, P).toFixed(1)}`); } M[1] = Math.max(M[1], m); if (bad()) M[3]++; if (TR) TL.push([gateU(g, P), gateV(g, P), gateU(g, cam.position), gateV(g, cam.position) + (g.a1 - g.a0) / 2, cam.position.y, cam.position.distanceTo(camTarget), S.yaw - b.yaw, CAM.b ? 1 : 0, CAM.cap, CAM.turn, CAM.out ? 1 : 0, typeof DGL === "undefined" ? 0 : DGL.on ? 2 : GLIDE.on ? 1 : 0].map((x) => +(+x).toFixed(2)).join(" ")); last.copy(cam.position); lp.copy(P); };
    const start = () => { M = [0, 0, 0, 0]; last.copy(cam.position); lp.copy(P); };
    const go = (u1, v) => { for (let i = 0; i < 400; i++) { const [x, z] = at(u1), dx = x - P.x, dz = z - P.z, l = Math.hypot(dx, dz); if (l < 0.15) break; const s = Math.min(l, v * DT); moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); tick(); } };
    const off = (inw) => { cam.getWorldDirection(fw); const k = inw ? -1 : 1, l = Math.hypot(fw.x, fw.z) || 1; return Math.round((Math.acos(Math.max(-1, Math.min(1, (k * (o.x * fw.x + o.z * fw.z)) / l))) * 180) / Math.PI); };
    const end = (n, inw) => { M[1] = +M[1].toFixed(2); M[2] = off(inw); if (M.cu) M.push(M.cu.join("/")); res[n] = M; if (TR && n === TR) document.body.dataset.seuiltrace = TL.join("|"); TL.length = 0; };
    const put = (u, yaw) => { S.keys.clear(); const [x, z] = at(u); P.set(x, 0, z); P.y = floorAt(x, z, groundAt(x, z) + 0.4); PH.vy = 0; PH.ground = true; Object.assign(S, { yaw, cy: yaw, pitch: 0.4, cp: 0.4, dist: 27, cd: 27 }); settle(70); };
    for (const [kind, v, list] of [["in", 8, [0, 45, 90, 135, 180, -135, -90, -45]], ["run", 15, [0, 90, 180, -90]]]) for (const a of list) {
      put(9, b.yaw + (a * Math.PI) / 180); start(); go(-deep, v); for (let i = 0; i < 40; i++) tick(); end(`${kind} ${a}`, true);
      if (kind === "in" && !(a % 90)) { S.yaw = S.cy = b.yaw + Math.PI + (a ? 0.6 * Math.sign(a) : 0); settle(40); start(); go(9, 8); tick(); end(`out ${a}`, false); }
      if (kind === "run" && a === 90) { start(); go(9, 15); tick(); end("out run", false); }
    }
    for (const a of [0, 90, 180]) { put(3, b.yaw + (a * Math.PI) / 180); start(); enterRoom(b); for (let i = 0; i < 90; i++) tick(); end(`E ${a}`, true); start(); exitRoom(); for (let i = 0; i < 90; i++) tick(); end(`Échap ${a}`, false); }
    document.body.dataset.seuils = JSON.stringify(out);
  }
  clk.getDelta = real; document.body.dataset.seuils = JSON.stringify(out) ; document.body.dataset.seuilsok = 1;
}, 300);
}
