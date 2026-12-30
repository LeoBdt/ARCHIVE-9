import { REDUCED, T } from "../engine/boot.js";
import { UNIT, add, simT } from "../engine/three-setup.js";
import { floorAt } from "../actors/physics.js";
import { player } from "../actors/people.js";
import { nearest, pointAt, length, routeTo } from "./route.ts";

/* ---------- the red thread: stitches along the road, from your feet to where you are going. Only you see it ---------- */
const STEP = 1.5, FROM = 2.4, AHEAD = 62, N = Math.ceil(AHEAD / STEP), FLOW = 2.2; // a stitch every 1.5 m, as far as the eye follows a road; they run 2.2 m a second
const TH = { mesh: null, edge: null, mark: null, last: [], on: false, way: [], len: 0, at: -1, k: 0, floors: new Map(), m: null, q: null, s: null, p: null, up: null };
const floor = (x, z) => { const key = `${Math.round(x * 2)},${Math.round(z * 2)}`; let y = TH.floors.get(key); if (y === undefined) { y = floorAt(x, z, Math.max(0, player.position.y) + 0.6); TH.floors.set(key, y); } return y; };
/** `last`: the end of the way, from the main road to a door. None: to the keep. */
export function threadTo(last = []) { Object.assign(TH, { last, on: true, at: -1 }); TH.floors.clear(); }
export function threadOff() { TH.on = false; }
export const threadOn = () => TH.on;
/** What is left to walk, and the way to turn from where the camera looks: metres, radians. */
export function threadLeft(yaw) {
  if (!TH.on || !TH.way.length) return null;
  const p = [player.position.x, player.position.z], near = nearest(TH.way, p), to = pointAt(TH.way, Math.min(TH.len, near.along + 9)).spot;
  return { metres: near.off + TH.len - near.along, turn: Math.PI - (Math.atan2(to[0] - p[0], to[1] - p[1]) - yaw) };
}
export function threadTick(dt) {
  TH.k = Math.min(1, Math.max(0, TH.k + (TH.on ? dt / 0.9 : -dt / 0.35))); const show = TH.k > 0.01; TH.mesh.visible = TH.edge.visible = show; TH.mark.visible = show && TH.on;
  if (!show) return;
  const p = player.position; TH.at -= dt;
  if (TH.on && TH.at <= 0) { TH.at = 0.2; TH.way = routeTo([p.x, p.z], TH.last); TH.len = length(TH.way); }
  if (!TH.way.length) return;
  const near = nearest(TH.way, [p.x, p.z]), start = Math.max(near.along, 0), run = REDUCED ? 0 : (simT * FLOW) % STEP, upto = AHEAD * TH.k; let n = 0;
  for (let i = 0; i < N; i++) {
    const ahead = i * STEP + run, d = start + ahead; if (d > TH.len - 0.6 || ahead > upto) break;
    const { spot, heading } = pointAt(TH.way, d); if (Math.hypot(spot[0] - p.x, spot[1] - p.z) < FROM) continue;
    // it comes out of the ground near you, thins out far ahead; a wave runs along it
    const fade = Math.min(1, (upto - ahead) / 8) * Math.min(1, (TH.len - d) / 1.5), wave = REDUCED ? 0 : Math.max(0, Math.sin(ahead * 0.32 - simT * 5)) ** 6;
    TH.q.setFromAxisAngle(TH.up, heading); const y = floor(spot[0], spot[1]) + 0.05 + wave * 0.12, w = (0.26 + wave * 0.08) * fade, l = 0.86 * fade;
    TH.mesh.setMatrixAt(n, TH.m.compose(TH.p.set(spot[0], y + 0.05, spot[1]), TH.q, TH.s.set(w, 0.08, l)));
    TH.edge.setMatrixAt(n, TH.m.compose(TH.p.set(spot[0], y, spot[1]), TH.q, TH.s.set(w + 0.16, 0.05, l + 0.16))); n++;
  }
  TH.mesh.count = TH.edge.count = n; TH.mesh.instanceMatrix.needsUpdate = TH.edge.instanceMatrix.needsUpdate = true;
  // the end of it: a square of the same red on the ground, an arrow over it
  const end = TH.way.at(-1), y = floor(end[0], end[1]); TH.mark.position.set(end[0], y, end[1]); const u = TH.mark.userData;
  u.arrow.position.y = 3.1 + (REDUCED ? 0 : Math.round(Math.sin(simT * 3) * 3) / 12); u.arrow.rotation.y = REDUCED ? 0 : simT * 1.2;
}
export function init() {
  Object.assign(TH, { m: new T.Matrix4(), q: new T.Quaternion(), s: new T.Vector3(), p: new T.Vector3(), up: new T.Vector3(0, 1, 0) });
  const red = new T.MeshBasicMaterial({ color: "#ff4757" }), dark = new T.MeshBasicMaterial({ color: "#5c1420" });
  const many = (mat) => { const m = new T.InstancedMesh(UNIT, mat, N); m.frustumCulled = false; m.raycast = () => { /* the pointer goes through */ }; m.count = 0; return add(m); };
  TH.mesh = many(red); TH.edge = many(dark);
  const g = new T.Group(), arrow = new T.Group(), bit = (host, mat, x, y0, z, w, h, d) => { const m = new T.Mesh(UNIT, mat); m.position.set(x, y0, z); m.scale.set(w, h, d); m.raycast = () => { /* the same */ }; host.add(m); };
  for (const [x, z, w, d] of [[0, -1.5, 3.2, 0.24], [0, 1.5, 3.2, 0.24], [-1.5, 0, 0.24, 2.8], [1.5, 0, 0.24, 2.8]]) { bit(g, dark, x, 0.06, z, w + 0.16, 0.06, d + 0.16); bit(g, red, x, 0.12, z, w, 0.08, d); }
  for (let i = 0; i < 4; i++) bit(arrow, red, 0, i * 0.25, 0, 0.25 + i * 0.25, 0.25, 0.25); bit(arrow, red, 0, 1.25, 0, 0.5, 0.5, 0.25);
  g.add(arrow); g.userData = { arrow }; g.visible = false; TH.mark = add(g);
}
