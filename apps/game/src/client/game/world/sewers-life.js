import * as T from "three";
import { REDUCED } from "../engine/boot.js";
import { Vox, h2, simT } from "../engine/three-setup.js";
import { player } from "../actors/people.js";
import { snd } from "../sound/sound.js";
import { caller } from "../sound/animals.js";
import { FXG, fxPut } from "../emotes/particles.js";
import { DEC } from "../data/server-data.js";
import { CEIL, FL, HOLE, WL, wet } from "./sewers-plan.js";
import { DRAIN, current, floats } from "./sewers-current.js";

/* ---------- the small lives of the sewers. They only move while someone is down there ---------- */
const THINGS = []; let foam, dust, drop;
const alive = (root, v, tick) => { const g = v.build(); root.add(g); THINGS.push((dt) => tick(g, dt)); return g; };
// what floats: it goes where the water goes, under the causeways too, gathers at the drain, sinks there and comes in again
const DRIFT = [], at = [0, 0], ENTRY = [[90, -44], [90, -44], [64.6, 22], [64.6, 22], [64.6, 22], [64.5, -1]], under = (b) => !wet(b.x, b.z) && b.z > -38;
const afloat = (i, x, z) => ({ i, x, z, a: h2(i, 1) * 6.28, spin: (h2(i, 2) - 0.5) * 0.7, held: 0.35 + h2(i, 3) * 1.9, wait: 6 + h2(i, 4) * 22, sink: 0 });
function drift(b, dt) {
  const far = Math.hypot(Math.max(DRAIN[0] - b.x, 0, b.x - DRAIN[2]), DRAIN[1] - b.z); if (far < b.held) { if ((b.wait -= dt) < 0 && (b.sink += dt * 0.12) > 0.5) { const e = ENTRY[b.i % ENTRY.length]; b.x = e[0] + (Math.random() - 0.5) * 1.2; b.z = e[1] + (Math.random() - 0.5); b.sink = 0; b.wait = 6 + Math.random() * 22; } return; }
  current(b.x, b.z, at); const w = Math.sin(simT * 0.21 + b.i * 2.4) * 0.07, x = b.x + (at[0] - at[1] * w) * dt, z = b.z + (at[1] + at[0] * w) * dt; if (floats(x, b.z)) b.x = x; if (floats(b.x, z)) b.z = z; b.a += b.spin * dt * (0.15 + Math.hypot(at[0], at[1]));
}
// the papers of the day (more of them when he ignored more), and what any water carries: leaves, twigs, a cork
let raft = null; const M = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), P_ = new T.Vector3(), S_ = new T.Vector3(), INK = "#5b5a6b";
const KIND = [["#e4dac0", 0.46, 0.035, 0.34], ["#d3c8a8", 0.40, 0.03, 0.30], ["#c4b893", 0.5, 0.03, 0.36], ["#6f6a2c", 0.16, 0.03, 0.12], ["#8a5a2c", 0.15, 0.03, 0.15], ["#4a3520", 0.62, 0.06, 0.07], ["#b08a58", 0.12, 0.12, 0.12]];
function startDrift(root) {
  const papers = Math.min(60, 14 + Math.round(DEC.ignored / 8)), n = papers + 44; raft = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial(), n + papers * 3); raft.frustumCulled = false; raft.receiveShadow = true; raft.raycast = () => { /* the pointer goes through */ };
  for (let i = 0, t = 0; i < n; t++) { const g = h2(t, 91) < 0.3, x = g ? 85 + h2(t, 92) * 5 : 62 + h2(t, 92) * 36, z = g ? 23.6 + h2(92, t) * 2.3 : -44 + h2(92, t) * 70; if (!floats(x, z)) continue; const b = afloat(i, x, z), k = i < papers ? i % 3 : 3 + (i % 4); b.k = KIND[k]; b.lines = i < papers; DRIFT.push(b); raft.setColorAt(i, new T.Color(b.k[0])); i++; }
  for (let i = n; i < n + papers * 3; i++) raft.setColorAt(i, new T.Color(INK)); root.add(raft); layRaft();
}
function layRaft() {
  let line = DRIFT.length; DRIFT.forEach((b, i) => { const [, w, h, d] = b.k, off = under(b) ? 0 : 1, y = WL + 0.012 + Math.sin(simT * 1.4 + i) * 0.008 - b.sink * 0.3; Q.setFromAxisAngle(UP, b.a); raft.setMatrixAt(i, M.compose(P_.set(b.x, y, b.z), Q, S_.set(w * off, h, d * off)));
    if (b.lines) for (const [s, l] of [[-0.28, 0.7], [-0.04, 0.55 + (i % 3) * 0.08], [0.2, 0.3 + (i % 4) * 0.1]]) raft.setMatrixAt(line++, M.compose(P_.set(b.x + Math.sin(b.a) * s * d, y + h * 0.5, b.z + Math.cos(b.a) * s * d), Q, S_.set(w * l * off, 0.008, 0.028 * off))); });
  raft.instanceMatrix.needsUpdate = true;
}
export function startLife(root) {
  DRIPS = Array.from({ length: 26 }, (_, i) => [66 + h2(i, 81) * 31, -4 + h2(81, i) * 29]).filter(([x, z]) => wet(x, z));
  foam = [new T.Color("#e6dcb8"), new T.Color("#8f8252")]; dust = [new T.Color("#d8c690"), new T.Color("#5a4e2c")]; drop = [new T.Color("#cfc49a"), new T.Color("#7a6c40")];
  // paper boats: folded from what comes down the pipe, they follow the current from the sluice to the drain and begin again
  for (let k = 0; k < 6; k++) { const v = new Vox(); v.box(-0.32, 0, -0.14, 0.64, 0.14, 0.28, "#efe9d8").box(-0.46, 0.08, -0.1, 0.14, 0.14, 0.2, "#e2dac4").box(0.32, 0.08, -0.1, 0.14, 0.14, 0.2, "#e2dac4").box(-0.16, 0.14, -0.05, 0.32, 0.26, 0.1, "#fbf7ea").box(-0.07, 0.4, -0.05, 0.14, 0.12, 0.1, "#fbf7ea");
    const b = afloat(k * 5 + 3, 90, -44 + k * 7); alive(root, v, (g, dt) => { drift(b, dt); g.visible = !under(b); g.position.set(b.x, WL - 0.03 + Math.sin(simT * 1.7 + k * 2) * 0.03 - b.sink, b.z); g.rotation.set(Math.sin(simT * 1.3 + k) * 0.08, b.a, Math.sin(simT + k) * 0.06); }); }
  startDrift(root);
  // frogs: they sit, they turn, they jump in when you come too close
  const frog = (c, d) => new Vox().box(-0.2, 0.06, -0.22, 0.4, 0.2, 0.44, c).box(-0.17, 0.22, 0.02, 0.34, 0.12, 0.2, c).box(-0.19, 0.3, 0.06, 0.12, 0.12, 0.12, d).box(0.07, 0.3, 0.06, 0.12, 0.12, 0.12, d).box(-0.16, 0.34, 0.17, 0.06, 0.05, 0.02, "#0a0a0d").box(0.1, 0.34, 0.17, 0.06, 0.05, 0.02, "#0a0a0d").box(-0.3, 0, -0.2, 0.12, 0.12, 0.3, d).box(0.18, 0, -0.2, 0.12, 0.12, 0.3, d);
  for (const [k, [x, z, a]] of [[80.2, 20.2, 2], [65.4, 12.9, 1.2], [92, 13, -1], [76.6, 8.9, 3], [65.5, -4.6, 1], [91.7, -14.6, -1.5]].entries()) { let t = 0, turn = a; alive(root, frog(k % 2 ? "#4c5c38" : "#3f5a48", k % 2 ? "#6b7a4c" : "#587560"), (g, dt) => {
    const near = Math.hypot(player.position.x - x, player.position.z - z) < 2.2 && Math.abs(player.position.y - FL) < 2; if (t === 0 && near) { t = 0.001; snd("acc_frog", g.position, 0.3); /* SOUND: a frog jumps in the water */ } if (t > 0) t += dt; if (t > 9 && !near) t = 0;
    if (t > 0 && t < 0.6) { g.position.set(x + Math.sin(turn) * t * 3, FL + Math.sin((t / 0.6) * Math.PI) * 0.7 - t * 0.6, z + Math.cos(turn) * t * 3); g.visible = true; } else if (t >= 0.6) { if (g.visible) for (let i = 0; i < 12; i++) fxPut(g.position.x, WL + 0.05, g.position.z, (Math.random() - 0.5) * 2, 1.5 + Math.random() * 1.6, (Math.random() - 0.5) * 2, foam[0], foam[1], 1 / 24, 0.5, 9, 0, FXG.dot, 0); g.visible = false; } else { g.visible = true; g.position.set(x, FL + 0.02 + Math.max(0, Math.sin(simT * 0.7 + k * 3) - 0.97) * 4, z); }
    if (t === 0 && Math.random() < dt * 0.15) turn = a + (Math.random() - 0.5) * 1.6; g.rotation.y += (turn - g.rotation.y) * Math.min(1, dt * 4); }); }
  // three rats keep to the walls, and run faster when you are near
  for (const [k, [x0, z0, x1, z1]] of [[64, -8.4, 87, -8.4], [101.4, 16, 101.4, 27], [87.4, -31, 87.4, -13]].entries()) { const v = new Vox().box(-0.12, 0.04, -0.28, 0.24, 0.2, 0.5, "#5a4f48").box(-0.09, 0.06, 0.2, 0.18, 0.15, 0.18, "#6b5f56").box(-0.12, 0.19, 0.2, 0.08, 0.08, 0.04, "#a87f78").box(0.04, 0.19, 0.2, 0.08, 0.08, 0.04, "#a87f78").box(-0.025, 0.08, -0.66, 0.05, 0.05, 0.4, "#a87f78").box(-0.03, 0.09, 0.37, 0.06, 0.05, 0.03, "#2b1d14"); let s = h2(k, 4), way = 1, stop = 1; const len = Math.hypot(x1 - x0, z1 - z0);
    const at = new T.Vector3(x0, FL, z0); caller("rat", at); alive(root, v, (g, dt) => { const near = g.position.distanceTo(player.position) < 5; at.copy(g.position); if ((stop -= dt) > 0 && !near) return; if (stop < -3 - k && !near) { stop = 1 + Math.random() * 3; return; } s += (way * dt * (near ? 5 : 2.4)) / len; if (s > 1 || s < 0) { s = Math.max(0, Math.min(1, s)); way *= -1; stop = 1 + Math.random() * 2; } g.position.set(x0 + (x1 - x0) * s, FL + Math.abs(Math.sin(simT * 16)) * 0.03, z0 + (z1 - z0) * s); g.rotation.y = Math.atan2((x1 - x0) * way, (z1 - z0) * way); }); }
  // the two wheels of the sluice, that turn a quarter now and then
  for (const x of [87, 93]) { const v = new Vox(); for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; v.box(Math.cos(a) * 0.74 - 0.09, Math.sin(a) * 0.74 - 0.09, -0.06, 0.18, 0.18, 0.12, i % 7 ? "#7d2a30" : "#5e2228"); } v.box(-0.7, -0.05, -0.04, 1.4, 0.1, 0.08, "#6a252b").box(-0.05, -0.7, -0.04, 0.1, 1.4, 0.08, "#6a252b").box(-0.14, -0.14, -0.08, 0.28, 0.28, 0.2, "#d9b84a"); alive(root, v, (g) => { g.position.set(x, FL + 1.7, -44.1); g.rotation.z = (x > 90 ? 1 : -1) * (Math.floor(simT / 6) + Math.min(1, ((simT % 6) / 6) * 5)) * (Math.PI / 4); }); }
}
// drips, the foot of the falls, the lights that drift over the water, leaves that come down the shaft
let DRIPS, due = 0;
export function lifeTick(dt) {
  if (REDUCED) return; for (const f of THINGS) f(dt); for (const b of DRIFT) drift(b, dt); layRaft(); const r = Math.random, here = player.position.z > -10;
  if (here) for (due = Math.min(8, due + dt * 70); due >= 1; due--) { const g = r() < 0.86, z = g ? -3.7 + r() * 5.4 : 21.4 + r(); fxPut((g ? 63 : 63.3) + r() * 0.4, WL + 0.05, z, 0.3 + r() * (g ? 1.8 : 0.6), (g ? 1.6 : 0.8) + r() * (g ? 2.2 : 0.8), (r() - 0.5) * 1.2, foam[0], foam[1], 1 / 24, 0.55, 9, 0, FXG.dot, 0); }
  if (r() < dt * 3 && here) { const [x, z] = DRIPS[Math.floor(r() * DRIPS.length)], h = CEIL - WL, t = Math.sqrt((2 * h) / 14); fxPut(x, CEIL - 0.1, z, 0, 0, 0, drop[0], drop[1], 1 / 16, t, 14, 0, FXG.dot, 0); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; fxPut(x, WL + 0.04, z, Math.cos(a) * 0.9, 0.9, Math.sin(a) * 0.9, drop[0], drop[1], 1 / 28, 0.3, 7, 0, FXG.dot, 0, 0, t); } /* SOUND: a drop falls in the basin, far off under the vaults (for now the bed amb_drip says it) */ }
  if (r() < dt * 14) { const p = player.position, x = p.x + (r() - 0.5) * 26, z = p.z + (r() - 0.5) * 26; if (wet(x, z)) fxPut(x, WL + 0.2 + r() * 1.5, z, (r() - 0.5) * 0.3, 0.15 + r() * 0.3, (r() - 0.5) * 0.3, dust[0], dust[1], 1 / 26, 3 + r() * 3, 0, 0, FXG.dot, 0); }
  if (r() < dt * 5 && here) fxPut(HOLE[0] + r() * 5, -1 - r() * 6, HOLE[1] + r() * 5, (r() - 0.5) * 0.2, -0.25 - r() * 0.3, (r() - 0.5) * 0.2, foam[0], dust[0], 1 / 32, 6, 0, 0, FXG.dot, 0);
}
