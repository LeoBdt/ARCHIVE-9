import { $, T, DEVTOOLS, rng } from "./boot.js";
import { FLEUR_LOW, FLEUR_TALL, fleurTile } from "../world/flower-ground.js";
import { SURF, surfOf } from "./surfaces.js";

/* ---------- three ---------- */
export let HASH;
// a hook's value: whole keys only (dist= is not st=, hoverat= is not at=)
export const hv = (k) => { const m = new RegExp("(?:^#|&)" + k + "=([^&]+)").exec(HASH); return m ? m[1] : null; };
export let VIGNETTE;
// px: Pixels ×1 is the setting a new player starts with (decided 25/12; the button of 65-views.js still goes to ×1.5 and ×2)
export let S;
export let simT = 0;
export let cv;
// smooth edges (4 samples a pixel where the card has them): on unless the Options say no (70-options.js, « Lissage »). A canvas takes it when it
// is created and never after, so the choice is read here from the save and changing it loads the page again. #aa=0 / #aa=1: for a capture
export let SMOOTH;
export let R;
export let scene;
export let cam;
export function resize() { R.setSize(Math.ceil(innerWidth / S.px), Math.ceil(innerHeight / S.px), false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
export let hemi;
export let sun;
// where the light comes from (60-sky.js moves it with the hour), and where the sun or moon disc hangs
export const SUN_LEN = 147;
export let SUN_DIR;
export let SKY_DISC;
export let MAT;
export let GLOW;
export let HIT;
export let UNIT;

// Voxel builder: boxes merged into one geometry, faces shaded like pixel art.
export const FACES = [
  [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], 0.8],
  [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 0.7],
  [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], 1],
  [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.5],
  [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 0.9],
  [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], 0.62],
];
export let col;
const shadeCache = new Map();
// a colour a bit darker or lighter (k = 0.9, 1.1…)
export const sh = (hex, k) => { const key = hex + k; let v = shadeCache.get(key); if (!v) { v = "#" + new T.Color(hex).multiplyScalar(k).getHexString(); shadeCache.set(key, v); } return v; };
// windows are real holes with a pane of glass you see through (see sky(): clear by day, a warm glow added over the lit room by night); spill = their light on the ground
export let WIN_LIT;
export let WIN_DARK;
// light on the ground multiplies what is under it (up to twice, on screen values), like a real lamp: the ground keeps its colour and its texture
export const gel = () => new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, blending: T.CustomBlending, blendSrc: T.DstColorFactor, blendDst: T.OneFactor });
export let SPILL;
export const SPILLS = []; // SPILLS: every lit window, for its patch of light (62-lights.js lays them once the world stands)
// what burns at night only: the glass of the lamp posts, and of the lantern a player holds
export let LAMPS;
export let HANDS;
let VMAT;
export class Vox {
  // auto: every box thick enough to stand in your way gets its collision box by itself (nothing to remember by hand)
  constructor(auto = false) { this.q = {}; this.auto = auto; }
  // glow: false = lit by the sun, true = glows, or the name of a material of VMAT
  box(x, y, z, w, h, d, hex, glow = false, faces = 63) {
    const key = glow === true ? "g" : glow || "a", [p, n, c, u] = (this.q[key] ??= [[], [], [], []]), from = p.length;
    col.set(hex);
    if ((h <= FLEUR_LOW || (y + h <= FLEUR_TALL && y + h >= -0.02)) && key === "a" && faces & 4) fleurTile(this, x, y, z, w, h, d); // a low flat thing: no flower on it if it is hard (10-zz-fleurs.js)
    const sf = key === "a" ? surfOf(this, hex, w, h, d, x, y, z) : 0; if (sf && SURF.tint) col.set(SURF.tint); // its surface, one number or one per face: 12-surfaces.js
    for (let f = 0; f < 6; f++) {
      if (!(faces & (1 << f))) continue;
      const [nn, q, s0] = FACES[f], s = key === "a" ? s0 : 1;
      for (const i of [0, 1, 2, 0, 2, 3]) { const [a, b, e] = q[i]; p.push(x + a * w, y + b * h, z + e * d); n.push(...nn); c.push(col.r * s, col.g * s, col.b * s); u.push(sf.length ? sf[f] : sf); }
    }
    // every box is remembered (but the flat tiles of the ground): what hides you is worked out from them (86-camera.js)
    if (h > 0 || y > 0.5) (this.bx ??= []).push([x, y, z, x + w, y + h, z + d, key, from, p.length, faces]);
    if (this.auto && key === "a" && y < 2.6 && Math.min(w, d) >= 0.1 && (h >= 0.3 ? Math.max(w, d) >= 0.2 : h >= 0.1 && Math.min(w, d) >= 0.6)) solid(x, y, z, w, h, d);
    return this;
  }
  // a flat tile: only its top face
  top(x, y, z, w, d, hex) { return this.box(x, y, z, w, 0, d, hex, false, 4); }
  build(shadow = true) {
    const grp = new T.Group(); grp.userData.bx = this.bx; grp.userData.vox = true;
    for (const key in this.q) {
      const [p, n, c] = this.q[key], geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
      geo.setAttribute("normal", new T.Float32BufferAttribute(n, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(c, 3));
      if (key === "a") geo.setAttribute("surf", new T.Float32BufferAttribute(this.q[key][3], 1));
      const m = new T.Mesh(geo, VMAT[key]); if (key === "a") { m.castShadow = shadow; m.receiveShadow = true; } if (key === "spill") m.renderOrder = 2; if (key === "lit" || key === "dark") m.renderOrder = 1;
      m.userData.key = key; grp.add(m);
    }
    return grp;
  }
}
export const add = (o) => { scene.add(o); return o; };
/* Nothing ever opens or fades (86-camera.js). Behind a tree, a rock or a house, you show through instead: your shape, dithered.
   It is drawn after the world and before you, only where something stands nearer than you; what is drawn after you (grass, flowers) never shows it. */
export let GHOST;
export function ghost(who, mat = GHOST) {
  const list = []; who.traverse((m) => m.isMesh && list.push(m));
  for (const m of list) { const g = new T.Mesh(m.geometry, mat); g.renderOrder = 10; g.userData.ghost = true; m.renderOrder = 11; m.add(g); }
}
export const afterYou = (o) => { o.traverse((m) => (m.renderOrder = 12)); return o; };
// more of a building's top, added once it stands (a sign, a chimney, a wing's roof)
export function onTop(b, v) { const g = v.build(); g.traverse((m) => (m.userData.b = b)); b.top.add(g); return b.top; }
// collisions: axis-aligned boxes [x0, y0, z0, x1, y1, z1], kept in a grid of 8 × 8 cells so a lookup only meets its neighbours.
// dyn: the few boxes that move (door leaves, the units and visitors who walk)
export const solids = [], GRID = new Map(), GC = 8, NONE = [], dyn = [];
export function solid(x, y, z, w, h, d) {
  const q = [x, y, z, x + w, y + h, z + d]; solids.push(q);
  for (let i = Math.floor((q[0] - 0.5) / GC); i <= Math.floor((q[3] + 0.5) / GC); i++) for (let j = Math.floor((q[2] - 0.5) / GC); j <= Math.floor((q[5] + 0.5) / GC); j++) { const k = (i + 512) * 1024 + j + 512, a = GRID.get(k); a ? a.push(q) : GRID.set(k, [q]); }
  return q;
}
export const nearSolids = (x, z) => GRID.get((Math.floor(x / GC) + 512) * 1024 + Math.floor(z / GC) + 512) ?? NONE;
export const dispose = (o) => { if (!o) return; o.traverse((m) => m.geometry !== UNIT && m.geometry?.dispose()); o.removeFromParent(); };
export const mesh = (w, h, d, color, glow) => { const m = new T.Mesh(UNIT, glow ? new T.MeshBasicMaterial({ color }) : new T.MeshLambertMaterial({ color })); m.scale.set(w, h, d); if (!glow) m.castShadow = true; return m; };
// stone: courses of two shades and a few stones standing proud of the wall
export function stone(v, x, y, z, w, h, d, hex, seed = 1) {
  for (let k = 0; k < h; k++) v.box(x, y + k, z, w, Math.min(1, h - k), d, k % 2 ? sh(hex, 0.93) : hex);
  const r = rng(seed * 7919 + Math.round(x * 31 + z * 17) + 99991), n = Math.floor(((w + d) * h) / 9);
  for (let i = 0; i < n; i++) {
    const s = Math.floor(r() * 4), yy = y + Math.floor(r() * Math.max(1, h - 1)) + 0.2, c = sh(hex, r() < 0.5 ? 1.08 : 0.84), L = s < 2 ? w : d; if (L < 2.4) continue;
    const a = r() * (L - 1.6) + 0.2;
    if (s === 0) v.box(x + a, yy, z - 0.07, 1.2, 0.6, 0.07, c); else if (s === 1) v.box(x + a, yy, z + d, 1.2, 0.6, 0.07, c);
    else if (s === 2) v.box(x - 0.07, yy, z + a, 0.07, 0.6, 1.2, c); else v.box(x + w, yy, z + a, 0.07, 0.6, 1.2, c);
  }
}
// small value noise, for grass patches
export const h2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
export const vnoise = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, a = h2(ix, iz), b = h2(ix + 1, iz), c = h2(ix, iz + 1), d = h2(ix + 1, iz + 1); return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz; };
// a pixel texture drawn in code (water, sky)
export function pixTex(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new T.CanvasTexture(c); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace; return t; }

// Assigned from other files.
export const set_simT = (v) => (simT = v);
export const set_solid = (v) => (solid = v);
export const set_stone = (v) => (stone = v);


export function init() {
/* ---------- three ---------- */
HASH = decodeURIComponent(DEVTOOLS.address);
VIGNETTE = HASH.includes("vignette");
if (VIGNETTE) document.head.insertAdjacentHTML("beforeend", "<style>.hud,#labels,#shade{display:none!important}</style>");
// px: Pixels ×1 is the setting a new player starts with (decided 25/12; the button of 65-views.js still goes to ×1.5 and ×2)
S = { px: 1, bots: false, night: HASH.includes("nuit") ? true : HASH.includes("jour") ? false : null, follow: null, keys: new Set(), yaw: 0, pitch: 0.4, dist: 27, cy: 0, cp: 0.4, cd: 27, ray: [0, 1, 0], room: null, st: null, mood: 0, status: 0, mute: false, moved: false };
cv = $("#c");
// smooth edges (4 samples a pixel where the card has them): on unless the Options say no (70-options.js, « Lissage »). A canvas takes it when it
// is created and never after, so the choice is read here from the save and changing it loads the page again. #aa=0 / #aa=1: for a capture
SMOOTH = hv("aa") ? hv("aa") !== "0" : (() => { try { return JSON.parse(localStorage.getItem("a9-opts") ?? "{}").smooth !== false; } catch { return true; } })();
R = new T.WebGLRenderer({ canvas: cv, antialias: SMOOTH, powerPreference: "low-power" });
R.setPixelRatio(1); R.shadowMap.enabled = true; R.shadowMap.type = T.BasicShadowMap;
scene = new T.Scene();
cam = new T.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 900);
resize(); addEventListener("resize", resize);
hemi = new T.HemisphereLight(0xffffff, 0x445533, 1.1); scene.add(hemi);
sun = new T.DirectionalLight(0xffffff, 1.6); scene.add(sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.002; sun.shadow.intensity = 0.6; sun.shadow.normalBias = 0.06;
Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 420 }); sun.shadow.camera.updateProjectionMatrix();
// where the light comes from (60-sky.js moves it with the hour), and where the sun or moon disc hangs
SUN_DIR = new T.Vector3(70, 120, 50);
SKY_DISC = new T.Vector3(70, 120, 50).normalize();
MAT = new T.MeshLambertMaterial({ vertexColors: true });
GLOW = new T.MeshBasicMaterial({ vertexColors: true });
HIT = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
UNIT = new T.BoxGeometry(1, 1, 1);
col = new T.Color();
// windows are real holes with a pane of glass you see through (see sky(): clear by day, a warm glow added over the lit room by night); spill = their light on the ground
WIN_LIT = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
WIN_DARK = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
SPILL = gel(); // SPILLS: every lit window, for its patch of light (62-lights.js lays them once the world stands)
// what burns at night only: the glass of the lamp posts, and of the lantern a player holds
LAMPS = new T.MeshBasicMaterial({ vertexColors: true });
HANDS = new T.MeshBasicMaterial({ vertexColors: true });
VMAT = { a: MAT, g: GLOW, lit: WIN_LIT, dark: WIN_DARK, spill: SPILL, lamp: LAMPS, hand: HANDS };
/* Nothing ever opens or fades (86-camera.js). Behind a tree, a rock or a house, you show through instead: your shape, dithered.
   It is drawn after the world and before you, only where something stands nearer than you; what is drawn after you (grass, flowers) never shows it. */
GHOST = new T.MeshBasicMaterial({ color: "#f3f0e7", depthFunc: T.GreaterDepth, depthWrite: false, fog: false });
// one pixel in two, light on one row and dark on the next: it reads on a pale wall as well as on dark rock
GHOST.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("void main() {", "void main() {\n  if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0) discard;").replace("#include <color_fragment>", "#include <color_fragment>\n  if (mod(floor(gl_FragCoord.y), 2.0) < 1.0) diffuseColor.rgb = vec3(0.09, 0.09, 0.12);"); };
}
