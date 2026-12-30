import { T } from "../engine/boot.js";
import { sh } from "../engine/three-setup.js";
import { figVox } from "../actors/figures.js";
import { GARDE_VUES } from "../ui/wardrobe-views.js";
import { rng } from "../engine/boot.js";
import { REDUCED } from "../engine/boot.js";
import { html } from "../../ui/html.ts";

/* ---------- where the character stands: a corner of the Royaume in daylight, in three dimensions, and the whole kingdom as a toy ----------
   Both are drawn by the entry's own renderer (ui/wardrobe-views.js), over the painted sky of art.js. The character faces you, its light comes from the
   front, a second one from behind draws its edges: dark or fair, it stands out. */
const FOV = 28;
// how the character is framed: camera height, distance, height looked at. A piece worn on the head is looked at from nearer
const FRAMES = { body: [1.22, 6.5, 0.99], bust: [1.62, 3.7, 1.47], torso: [1.42, 4.7, 1.24], legs: [0.72, 4.3, 0.56] };
let meadow, toy;
function lights(sc) {
  sc.add(new T.HemisphereLight("#ffffff", "#6b7a44", 1.25)); const key = new T.DirectionalLight("#fff3dc", 2); key.position.set(-2.2, 4.2, 6); const rim = new T.DirectionalLight("#cfe6ff", 1.3); rim.position.set(3, 4, -5); sc.add(key, rim);
}
function tree(b, x, z, k, leaf) { b.box(x - 0.09 * k, 0, z - 0.09 * k, 0.18 * k, 0.8 * k, 0.18 * k, "#6b4a2c"); for (const [w, y, h, t] of [[1.1, 0.7, 0.4, 0.86], [1.3, 1.05, 0.45, 1], [0.8, 1.45, 0.4, 1.1]]) b.box(x - (w * k) / 2, y * k, z - (w * k) / 2, w * k, h * k, w * k, sh(leaf, t)); }
function buildMeadow() {
  const sc = new T.Scene(), b = figVox(), g = figVox(), r = rng(31); lights(sc);
  // the grass in large squares of two greens, as in the game; the road comes from the horizon to the feet
  for (let x = -9; x < 9; x += 1.5) for (let z = -15; z < 6; z += 1.5) b.box(x, -0.1, z, 1.5, 0.1, 1.5, r() < 0.5 ? "#7db45c" : "#76ac55");
  for (let z = -15, i = 0; z < 4.6; z += 0.4, i++) for (let x = -0.9, w; x < 0.89; x += w) { w = Math.min(0.9 - x, 0.4 + Math.floor(r() * 3) * 0.1); b.box(x + 0.015, -0.06, z + 0.015, w - 0.03, 0.075, 0.37, ["#b9ae98", "#c4baa4", "#aea48e", "#bdb39d"][Math.floor(r() * 4)]); }
  b.box(-1, -0.06, -15, 0.1, 0.1, 19.6, "#8d846f").box(0.9, -0.06, -15, 0.1, 0.1, 19.6, "#8d846f").box(-0.9, -0.07, -15, 1.8, 0.07, 19.6, "#8d846f");
  b.box(-0.46, 0.017, -0.24, 0.92, 0.004, 0.5, "#7d745f"); // its shadow
  // on the left a lamp of the kingdom, on the right an apple tree, a fence behind
  b.box(-1.62, 0, -1.72, 0.34, 0.16, 0.34, "#33333b").box(-1.52, 0.16, -1.62, 0.14, 1.7, 0.14, "#26262c").box(-1.66, 1.86, -1.76, 0.42, 0.06, 0.42, "#26262c").box(-1.66, 2.3, -1.76, 0.42, 0.08, 0.42, "#26262c").box(-1.56, 2.38, -1.66, 0.22, 0.08, 0.22, "#26262c"); for (const [x, z] of [[-1.64, -1.74], [-1.3, -1.74], [-1.64, -1.4], [-1.3, -1.4]]) b.box(x, 1.92, z, 0.05, 0.38, 0.05, "#26262c"); g.box(-1.59, 1.92, -1.69, 0.28, 0.38, 0.28, "#ffd27a", true);
  tree(b, 2, -2.6, 1.15, "#4f8f45"); for (const [x, y, z] of [[1.6, 1.5, -1.9], [2.2, 1.3, -1.92], [1.9, 1.85, -1.95]]) b.box(x, y, z, 0.11, 0.11, 0.1, "#c8232f");
  tree(b, -3.6, -6, 1.3, "#5f9d4e"); tree(b, 4.4, -8, 1.5, "#558f4a"); tree(b, -5.4, -10, 1.7, "#6aa658");
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = s * (1.35 + i * 0.62); b.box(x - 0.05, 0, -3.4, 0.1, 0.62, 0.1, "#8a6238"); if (i < 5) for (const y of [0.22, 0.46]) b.box(Math.min(x, x + s * 0.62), y, -3.38, 0.62, 0.08, 0.05, "#a3773f"); }
  // two houses of the town at the end of the road
  for (const [x, z, roof] of [[-3.4, -12, "#a83a36"], [2.6, -13, "#3f6a8f"], [5.2, -11.5, "#c08a3a"]]) { b.box(x - 1, 0, z - 0.8, 2, 1.2, 1.6, "#ece2ca").box(x - 1.02, 1.12, z - 0.82, 2.04, 0.1, 1.64, "#6b4a2c").box(x - 0.2, 0, z + 0.8, 0.4, 0.7, 0.04, "#6b4a2c").box(x - 0.8, 0.5, z + 0.8, 0.3, 0.34, 0.03, "#4a5a66").box(x + 0.5, 0.5, z + 0.8, 0.3, 0.34, 0.03, "#4a5a66"); for (let i = 0; i < 4; i++) b.box(x - 1.15 + i * 0.28, 1.2 + i * 0.24, z - 0.95 + i * 0.2, 2.3 - i * 0.56, 0.24, 1.9 - i * 0.4, sh(roof, 1 - (i % 2) * 0.08)); }
  for (let i = 0; i < 46; i++) { const x = (r() < 0.5 ? -1 : 1) * (1.15 + r() * 3.4), z = 1.6 - r() * 6.5, t = r(); if (t < 0.45) b.box(x, 0, z, 0.03, 0.14, 0.03, "#5c9143").box(x - 0.03, 0.14, z - 0.03, 0.09, 0.07, 0.09, ["#ffffff", "#f3c545", "#e06a7a", "#8f7ad0"][Math.floor(r() * 4)]); else b.box(x, 0, z, 0.04, 0.1 + r() * 0.1, 0.04, "#649c49"); }
  sc.add(b.build(false), g.build(false)); return sc;
}
/* the kingdom you can hold: what is said beside it, in three pieces. Each stands up when its line is read */
function buildToy() {
  const sc = new T.Scene(), all = new T.Group(), r = rng(58), part = () => { const g = new T.Group(); all.add(g); return g; }; lights(sc); sc.add(all);
  const base = figVox(), R = 2.75;
  for (let z = -R; z < R - 0.01; z += 0.25) { const w = Math.round(Math.sqrt(Math.max(0.2, R * R - (z + 0.125) ** 2)) * 4) / 4; base.box(-w, -0.12, z, 2 * w, 0.12, 0.25, Math.round(z * 4) % 2 ? "#7db45c" : "#79b058").box(-w, -0.42, z, 2 * w, 0.3, 0.25, "#7a5636"); const q = Math.max(0.25, w - 0.25); base.box(-q, -0.62, z, 2 * q, 0.2, 0.25, "#6a6a74"); }
  // the river and its bridge, the road
  base.box(-2.45, -0.02, -0.42, 4.9, 0.03, 0.34, "#4f9fd6").box(-2.45, 0.005, -0.32, 4.9, 0.01, 0.05, "#9ad0ef").box(-0.26, 0, -0.52, 0.52, 0.05, 0.54, "#7a5230").box(-0.2, -0.01, -0.1, 0.4, 0.02, 2.8, "#c4baa4").box(-2.2, -0.01, 0.95, 4.4, 0.02, 0.26, "#c4baa4");
  for (const [x, z] of [[-2.2, 0.35], [2.3, 0.3], [-2.05, -1.2], [2.15, -1.1], [1.4, 2.05], [-1.3, 2.1], [-2.45, 0.02], [2.5, 0.75]]) { base.box(x - 0.04, 0, z - 0.04, 0.08, 0.16, 0.08, "#6b4a2c").box(x - 0.17, 0.14, z - 0.17, 0.34, 0.2, 0.34, "#4f8f45").box(x - 0.11, 0.34, z - 0.11, 0.22, 0.14, 0.22, "#5da052"); }
  all.add(base.build(false));
  // the castle: its wall, four towers, the keep and its eye
  const castle = part(), c = figVox(), e = figVox(), S = "#8b8b96", tower = (x, z, h, w) => { c.box(x - w / 2, 0, z - w / 2, w, h, w, S).box(x - w / 2 - 0.04, h, z - w / 2 - 0.04, w + 0.08, 0.08, w + 0.08, sh(S, 1.12)); for (let i = 0; i < 3; i++) c.box(x - w / 2 - 0.05 + i * 0.09, h + 0.08 + i * 0.13, z - w / 2 - 0.05 + i * 0.09, w + 0.1 - i * 0.18, 0.13, w + 0.1 - i * 0.18, sh("#b3202f", 1 - (i % 2) * 0.12)); };
  c.box(-1.35, 0, -0.72, 1.05, 0.5, 0.14, S).box(0.3, 0, -0.72, 1.05, 0.5, 0.14, S).box(-0.3, 0.34, -0.72, 0.6, 0.24, 0.14, sh(S, 0.9)).box(-1.35, 0, -2.2, 0.14, 0.5, 1.5, S).box(1.21, 0, -2.2, 0.14, 0.5, 1.5, S); for (let i = 0; i < 12; i++) c.box(-1.35 + i * 0.236, i === 5 || i === 6 ? 0.58 : 0.5, -0.72, 0.13, 0.08, 0.14, sh(S, 1.08));
  tower(-1.3, -0.68, 0.78, 0.36); tower(1.3, -0.68, 0.78, 0.36);
  c.box(-0.55, 0, -1.95, 1.1, 1.55, 0.9, sh(S, 0.94)); for (let i = 0; i < 5; i++) c.box(-0.55 + i * 0.24, 1.55, -1.17, 0.14, 0.1, 0.12, sh(S, 1.1)); tower(-0.62, -1.1, 1.62, 0.26); tower(0.62, -1.1, 1.62, 0.26);
  c.box(-0.4, 0.92, -1.06, 0.8, 0.36, 0.03, "#c9c9d2").box(-0.36, 0.95, -1.04, 0.72, 0.3, 0.03, "#0d0d12").box(-0.14, 0, -1.06, 0.28, 0.36, 0.04, "#5a3a1e").box(-0.02, 1.55, -1.5, 0.04, 0.6, 0.04, "#33333b"); e.box(-0.26, 1.06, -1.01, 0.52, 0.09, 0.015, "#ff4757", true).box(0.02, 1.95, -1.49, 0.3, 0.18, 0.02, "#ff4757", true); castle.add(c.build(false), e.build(false));
  // the town: a house a channel
  const town = [], roofs = ["#a83a36", "#3f6a8f", "#c08a3a", "#6b4a80", "#a83a36", "#3f7f6a"]; [[-1.75, 0.45], [-0.85, 0.42], [0.85, 0.42], [1.75, 0.45], [-1.1, 1.5], [1.1, 1.5]].forEach(([x, z], i) => {
    const g = part(), h = figVox(), w = 0.56 + (i % 3) * 0.05, t = 0.34 + (i % 2) * 0.1; h.box(-w / 2, 0, -0.2, w, t, 0.4, "#efe6cf").box(-w / 2 - 0.01, t - 0.05, -0.21, w + 0.02, 0.05, 0.42, "#6b4a2c").box(-w / 2 - 0.01, 0, 0.19, 0.05, t, 0.03, "#6b4a2c").box(w / 2 - 0.04, 0, 0.19, 0.05, t, 0.03, "#6b4a2c").box(-0.06, 0, 0.2, 0.12, 0.2, 0.02, "#6b4a2c"); for (let k = 0; k < 4; k++) h.box(-w / 2 - 0.06 + k * 0.08, t + k * 0.09, -0.27 + k * 0.065, w + 0.12 - k * 0.16, 0.09, 0.54 - k * 0.13, sh(roofs[i], 1 - (k % 2) * 0.1));
    const l = figVox(); l.box(-w / 2 + 0.09, 0.14, 0.2, 0.09, 0.1, 0.012, "#ffd27a", true).box(w / 2 - 0.18, 0.14, 0.2, 0.09, 0.1, 0.012, "#ffd27a", true); g.add(h.build(false), l.build(false)); g.position.set(x, 0, z); g.userData = { x, z }; town.push(g);
  });
  // you, on the road, under an arrow; a few of the others
  const you = part(), y = figVox(), a = figVox(), man = (b, x, z, top, k = 1) => b.box(x - 0.05 * k, 0, z - 0.03 * k, 0.1 * k, 0.12 * k, 0.06 * k, "#2b3350").box(x - 0.07 * k, 0.12 * k, z - 0.04 * k, 0.14 * k, 0.14 * k, 0.08 * k, top).box(x - 0.05 * k, 0.26 * k, z - 0.05 * k, 0.1 * k, 0.1 * k, 0.1 * k, "#e0ac85").box(x - 0.055 * k, 0.34 * k, z - 0.055 * k, 0.11 * k, 0.04 * k, 0.11 * k, "#2b1d14");
  man(y, 0, 0, "#c8232f", 1.5); for (let i = 0; i < 4; i++) a.box(-0.03 - i * 0.03, i * 0.06, -0.03, 0.06 + i * 0.06, 0.06, 0.06, "#ff4757", true); const arrow = a.build(false); you.add(y.build(false), arrow); you.position.set(0, 0, 1.95);
  const folk = figVox(); man(folk, -0.55, 1.08, "#3f7f6a"); man(folk, 0.62, 1.1, "#7a5ab8"); man(folk, -1.5, 1.05, "#e0b040"); all.add(folk.build(false));
  const letters = Array.from({ length: 6 }, (_, i) => { const l = figVox(), g = new T.Group(); l.box(-0.07, 0, -0.045, 0.14, 0.03, 0.09, "#fffdf4").box(-0.02, 0.03, -0.02, 0.04, 0.012, 0.04, "#c8232f"); g.add(l.build(false)); all.add(g); return { g, from: town[i], t: r() }; });
  return { sc, all, castle, town, you, arrow, letters };
}
const px = (n) => Math.max(1, Math.round(n));
/** The canvas a view draws in: w × h on the sheet, as many pixels as the screen shows of it. */
export const canvas = (name, w, h, k) => html`<canvas class="v3" data-v="${name}" width="${px(w * k * GARDE_VUES.DPR)}" height="${px(h * k * GARDE_VUES.DPR)}" data-css="width:${w}px;height:${h}px"></canvas>`;
/** The character, alive. o: frame ("body", "bust", "legs"), back (seen from behind), wave, hop, spin. The view's `look(frame, back)` moves the camera. */
export function figure(host, name, skin, o = {}) {
  meadow ??= buildMeadow(); const cv = host.querySelector(`canvas[data-v="${name}"]`); if (!cv) return null;
  const camera = new T.PerspectiveCamera(FOV, cv.width / cv.height, 0.5, 60), at = [...FRAMES[o.frame ?? "body"]]; let want = at.slice(), last = null, side = o.back ? Math.PI : 0, turn = side;
  // a narrow window onto the character: the camera steps back until the shoulders and what is held at the side fit
  const wide = Math.max(1, 0.46 / (cv.width / cv.height));
  const place = () => { camera.position.set(0, at[0], at[1] * wide); camera.lookAt(0, at[2], 0); };
  place();
  const v = GARDE_VUES.v3(host, name, [{ s: skin }], { scene: meadow, camera, drag: true, wave: o.wave, hop: o.hop, spin: o.spin && !REDUCED, walk: 0.12, turn: (t) => turn + (REDUCED ? 0 : 0.14 * Math.sin(t * 0.55)),
    frame: (view, t) => { const dt = last === null ? 0 : Math.min(0.1, t - last), k = REDUCED ? 1 : 1 - Math.exp(-dt * 9); last = t; for (let i = 0; i < 3; i++) at[i] += (want[i] - at[i]) * k; turn += (side - turn) * k; place();
      // the arm that waves comes in to the shoulder as it goes up: seen from this near, it would leave it
      const arm = view.figs[0]?.fig.userData.limbs?.[3]; if (arm) { arm.userData.x0 ??= arm.position.x; arm.userData.y0 ??= arm.position.y; const up = Math.min(1, Math.abs(arm.rotation.z) / 1.6); arm.position.x = arm.userData.x0 - Math.sign(arm.userData.x0) * 0.17 * up; arm.position.y = arm.userData.y0 - 0.05 * up; } } });
  if (v) { v.look = (frame, back) => { want = [...FRAMES[frame]]; side = back ? Math.PI : 0; v.yaw = null; }; v.turnBy = (a) => { v.yaw = null; side += a; }; }
  return v;
}
/** The kingdom as a toy. spots: what is called at each picture with where its three parts are on the canvas (0 to 1). The view's `hot`: the part being read. */
export function kingdom(host, name, spots) {
  toy ??= buildToy(); const cv = host.querySelector(`canvas[data-v="${name}"]`); if (!cv) return null; const Y = toy, camera = new T.PerspectiveCamera(FOV, cv.width / cv.height, 0.5, 60), p = new T.Vector3(); let last = null; const up = { castle: 0, town: 0, you: 0 };
  camera.position.set(0, 5.6, 11.2); camera.lookAt(0, 0.42, -0.05);
  return GARDE_VUES.v3(host, name, [], { scene: Y.sc, camera, drag: true, frame: (v, t) => {
    const dt = last === null ? 0 : Math.min(0.1, t - last); last = t; Y.all.rotation.y = v.yaw ?? (REDUCED ? -0.3 : -0.3 + 0.22 * Math.sin(t * 0.3));
    for (const k in up) up[k] += ((v.hot === k ? 1 : 0) - up[k]) * (1 - Math.exp(-dt * 10));
    const hop = (k, i = 0) => (REDUCED ? 0.16 : 0.1 + 0.1 * Math.abs(Math.sin(t * 4 + i * 0.7))) * up[k];
    Y.castle.position.y = hop("castle"); Y.town.forEach((g, i) => (g.position.y = hop("town", i))); Y.you.position.y = hop("you"); Y.arrow.position.y = 0.72 + (REDUCED ? 0 : Math.round(Math.sin(t * 3) * 3) * 0.02); Y.arrow.rotation.y = -Y.all.rotation.y;
    for (const l of Y.letters) { if (!REDUCED) l.t += dt * 0.16; const u = l.t % 1, { x, z } = l.from.userData, q = u < 0.35 ? [x * (1 - u / 0.35), z + 0.35 + (1.08 - z - 0.35) * Math.min(1, u / 0.12)] : [0, 1.08 - ((u - 0.35) / 0.65) * 2.1]; l.g.position.set(q[0], 0.1 + Math.abs(Math.sin(u * 40)) * 0.05 + (u > 0.75 ? ((u - 0.75) / 0.25) * 0.95 : 0), q[1]); l.g.visible = u < 0.985; l.g.rotation.y = u < 0.35 ? Math.PI / 2 : 0; }
    Y.all.updateMatrixWorld(true); const see = (g, x, y, z) => { p.set(x, y, z).applyMatrix4(g.matrixWorld).project(camera); return [(p.x + 1) / 2, (1 - p.y) / 2]; };
    camera.updateMatrixWorld(true); spots?.({ castle: see(Y.castle, 0, 2.2, -1.5), town: see(Y.town[5], 0.1, 0.8, 0), you: see(Y.you, 0, 1.05, 0) });
  } });
}
