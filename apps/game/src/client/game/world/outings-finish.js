import * as T from "three";
import { REDUCED } from "../engine/boot.js";
import { S, Vox, cam, h2, pixTex, sh } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { base } from "../engine/loop.js";
import { glowOf } from "../look/wear.js";
import { musicDuck } from "../sound/audio.js";
import { cineEnd, cineStart, trackAt } from "../ui/announce-queue.js";
import { u2Sign } from "../ui/banners-big-moments.js";
import { FXSKY } from "./finale-secrets.js";
import { haloTex } from "./lights.js";

/* ---------- a place won: what the places made to explore show when one reaches their end ----------
   Glow: small sparks, as many as one likes in a single drawing. Rays: columns of light. beacon: a light that climbs, its crown. ceremony: the picture is taken for a few
   seconds, as the finales do (ui/announce-queue.js): its bars, its night, its key to pass it. */
export const clamp = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); }, out = (u) => 1 - (1 - clamp(u)) ** 3;
const M = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), P = new T.Vector3(), K = new T.Vector3(), C = new T.Color(), known = new Map();
const ink = (c) => { let k = known.get(c); if (!k) known.set(c, (k = new T.Color(c))); return k; };
// a spark: eight facets, each its own shade of the colour, lit from above; paper: a flat slip, one shade
const facets = () => { const g = new T.OctahedronGeometry(0.66), n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i += 3) { const y = (g.attributes.position.getY(i) + g.attributes.position.getY(i + 1) + g.attributes.position.getY(i + 2)) / 3, k = (y > 0 ? 1.15 : 0.62) + ((i / 3) % 4) * 0.09; c.fill(k, i * 3, i * 3 + 9); } return g.setAttribute("color", new T.BufferAttribute(c, 3)); };
/** Small things that shine, written anew each frame: begin, put as many as needed, end. Opaque: they are seen in full day too. paper: slips of it, which don't shine. */
export class Glow {
  constructor(max, root, paper = false) { this.max = max; this.n = 0; const mat = new T.MeshBasicMaterial({ toneMapped: false, fog: false, vertexColors: !paper }); if (!paper) glowOf(mat, 1.2); const m = (this.mesh = new T.InstancedMesh(paper ? new T.BoxGeometry(1, 1, 1) : facets(), mat, max)); m.frustumCulled = false; m.castShadow = false; m.raycast = () => { /* the pointer goes through */ }; m.setColorAt(0, C.set("#fff")); m.count = 0; m.visible = false; root.add(m); } // (nothing to show before the first end: its instances all lie at the world's origin)
  begin() { this.n = 0; }
  put(x, y, z, w, h, d, col, turn = 0, white = 0) { if (this.n >= this.max || w < 0.01 || h < 0.01) return; this.mesh.setMatrixAt(this.n, M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, turn), K.set(w, h, d))); C.copy(ink(col)); if (white) C.lerp(ink("#ffffff"), white); this.mesh.setColorAt(this.n++, C); }
  end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
}

/** Columns of light with a body: white at the heart, its colour around, nothing at the edge, whatever side one looks from; streaks climb in it, cut in
    squares of an eighth of a metre like the rest of the picture. begin, put(x, y, z, radius, height, colour, strength), end. */
export class Rays {
  constructor(max, root) {
    this.max = max; this.n = 0; this.at = new Float32Array(max * 4); this.tint = new Float32Array(max * 4);
    const g = new T.InstancedBufferGeometry(), c = new T.CylinderGeometry(1.25, 1, 1, 20, 1, true).translate(0, 0.5, 0); g.index = c.index; g.setAttribute("position", c.attributes.position); g.setAttribute("normal", c.attributes.normal);
    g.setAttribute("at", (this.a = new T.InstancedBufferAttribute(this.at, 4))); g.setAttribute("tint", (this.b = new T.InstancedBufferAttribute(this.tint, 4))); g.setAttribute("tall", (this.c = new T.InstancedBufferAttribute((this.h = new Float32Array(max)), 1)));
    const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: { t: { value: 0 } }, // (the picture's own alpha is how far things are: left as it is)
      vertexShader: "attribute vec4 at, tint; attribute float tall; varying vec3 w, n; varying vec4 c; varying vec3 q; void main() { vec3 p = vec3(position.x * at.w, position.y * tall, position.z * at.w) + at.xyz; w = (modelMatrix * vec4(p, 1.0)).xyz; n = normal; c = tint; q = vec3(position.y, position.y * tall, at.w); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }",
      fragmentShader: `uniform float t; varying vec3 w, n; varying vec4 c; varying vec3 q; float h(float a) { return fract(sin(a * 91.7) * 4375.5); }
        void main() { vec2 v = normalize(cameraPosition.xz - w.xz), m = normalize(n.xz); float s = v.x * m.y - v.y * m.x, px = q.z * 8.0; s = (floor(s * px) + 0.5) / px; float x = min(1.0, abs(s)), y = floor(q.y * 8.0) / 8.0;
          float k = floor(s * max(3.0, q.z * 4.0)), r = h(k + 3.0), run = pow(0.5 + 0.5 * sin(y * (0.5 + r * 0.6) - t * (3.0 + 3.0 * r) + r * 40.0), 3.0);
          float heart = exp(-x * x * 42.0), body = max(0.0, exp(-x * x * 3.4) - 0.034) * (0.3 + 0.5 * run), up = smoothstep(0.0, 0.03, q.x) * pow(max(0.0, 1.0 - q.x), 1.25), a = c.a * up * (body + heart * 0.85);
          gl_FragColor = vec4(mix(c.rgb * 1.5, vec3(1.5), heart * 0.7) * a, min(1.0, a * 0.7)); }` });
    mat.userData.own = true; const m = (this.mesh = new T.Mesh(g, mat)); m.frustumCulled = false; m.castShadow = false; m.renderOrder = 20; m.raycast = () => { /* the pointer goes through */ }; m.visible = false; root.add(m); // (the column's rim: smoothed edges read a little past the top, and a negative power is no number: a black dot in a white glow)
  }
  begin(t) { this.n = 0; this.mesh.material.uniforms.t.value = t % 1000; }
  put(x, y, z, r, h, col, k) { if (this.n >= this.max || k < 0.01 || h < 0.02) return; const i = this.n++, c = ink(col); this.at.set([x, y, z, r], i * 4); this.tint.set([c.r, c.g, c.b, k], i * 4); this.h[i] = h; }
  end() { this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const q of [this.a, this.b, this.c]) q.needsUpdate = true; }
}

/* --- glass with a light in it: one shape and one picture for n of them, each asleep or awake, its halo with it --- */
export class Lit {
  constructor(root, n, geo, map, { glow = 1.8, asleep = "#30363a", halo = 0 } = {}) {
    const mat = new T.MeshBasicMaterial({ map, toneMapped: false }), m = (this.mesh = new T.InstancedMesh(geo, mat, n)); glowOf(mat, glow); this.asleep = ink(asleep); m.frustumCulled = m.castShadow = false; m.raycast = () => { /* the pointer goes through */ }; for (let i = 0; i < n; i++) { m.setMatrixAt(i, M.makeTranslation(0, -99, 0)); m.setColorAt(i, this.asleep); } root.add(m);
    if (!halo) return; const g = new T.BufferGeometry(); this.at = new T.Float32BufferAttribute(new Float32Array(n * 3).fill(-99), 3); this.tint = new T.Float32BufferAttribute(new Float32Array(n * 3), 3); g.setAttribute("position", this.at); g.setAttribute("color", this.tint);
    const h = (this.halo = new T.Points(g, new T.PointsMaterial({ map: haloTex, size: halo, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }))); h.raycast = m.raycast; h.frustumCulled = false; root.add(h);
  }
  put(i, x, y, z, turn = 0, w = 1, h = w, d = w) { this.mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, turn), K.set(w, h, d))); this.at?.setXYZ(i, x, y, z); this.moved = true; return this; }
  // k: 0 asleep, 1 awake, more when it flares
  shine(i, k, col = "#ffffff", soft = 0.6) { C.copy(this.asleep).lerp(ink(col), Math.min(1, k)); if (k > 1) C.multiplyScalar(k); this.mesh.setColorAt(i, C); if (this.tint) { const c = ink(col); this.tint.setXYZ(i, c.r * k * soft, c.g * k * soft, c.b * k * soft); } return this; }
  end() { const m = this.mesh; m.instanceColor.needsUpdate = true; if (this.moved) { m.instanceMatrix.needsUpdate = true; if (this.at) this.at.needsUpdate = true; } this.moved = false; if (this.tint) this.tint.needsUpdate = true; }
}
const lathe = (pts) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), 8);
/** The shapes, a metre high: a bulb that hangs, an egg, a lamp-house's eight panes. */
export const SHAPES = { bulb: () => lathe([[0, -0.5], [0.24, -0.44], [0.4, -0.2], [0.4, 0.02], [0.22, 0.3], [0.17, 0.5]]), egg: () => lathe([[0, -0.5], [0.3, -0.38], [0.44, -0.1], [0.36, 0.22], [0.17, 0.43], [0, 0.5]]), house: () => lathe([[0.5, -0.5], [0.5, 0.5]]) };
const rgb = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`, drawn = (w, h, at) => pixTex(w, h, (g) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = at(x, y); g.fillRect(x, y, 1, 1); } });
/** Their pictures. bulb: eight facets of amber glass, the wire that burns in it. egg: a skin with veins, the heart through it. house: rings of a great lens between iron bars. pane: a lit window, its bars, a bench behind. lens: a round one, in its rim. flame: leaded glass. */
export const PICTURES = {
  bulb: () => drawn(16, 12, (x, y) => { const f = [1, 0.84, 0.94, 0.76][x >> 1 & 3], wire = y > 3 && y < 9 && (x % 8 === 3 || (x % 8 === 4 && y % 2)), far = Math.hypot((x % 8) - 3.5, y - 6) / 7; return wire ? "#ffffff" : x % 8 === 1 && y > 3 && y < 7 ? "#fff6dc" : y < 2 ? "#8a5a24" : rgb(255 * f, (222 - far * 96) * f, (128 - far * 92) * f); }),
  egg: () => drawn(16, 16, (x, y) => { const far = Math.hypot((x % 8) - 3.5, (y - 9) * 0.8) / 7, vein = h2(x * 1.3, Math.floor(y / 2)) > 0.72 || (x + (y >> 2)) % 5 === 0, k = 1.02 - far * 0.66; return vein ? rgb(255 * Math.min(1, k + 0.24), 255 * Math.min(1, k + 0.24), 255 * Math.min(1, k + 0.24)) : rgb(210 * k, 224 * k, 236 * k); }),
  house: () => drawn(32, 20, (x, y) => { const d = Math.abs(y - 9.5), ring = Math.floor(d) % 3 === 0; return x % 4 === 0 || y === 0 || y === 19 ? "#4a3422" : d < 2.2 ? "#ffffff" : ring ? rgb(255, 226 - d * 6, 150 - d * 8) : rgb(246 - d * 9, 176 - d * 9, 78 - d * 5); }),
  pane: () => drawn(18, 10, (x, y) => (x % 6 === 0 || x === 17 || y === 0 || y === 9 ? "#7a2f22" : y > 6 ? (x % 6 === 3 ? "#9a5a2c" : "#b8733a") : y === 6 ? "#6b3a20" : rgb(255, 224 - y * 11 - ((x % 6) === 1 ? 14 : 0), 142 - y * 13))),
  lens: () => drawn(12, 12, (x, y) => { const d = Math.hypot(x - 5.5, y - 5.5); return d > 5.6 ? "#16161c" : d > 4.7 ? "#6a6a74" : Math.hypot(x - 4, y - 4) < 1.3 ? "#ffffff" : rgb(235 - d * 22, 235 - d * 22, 235 - d * 22); }),
  flame: () => drawn(12, 12, (x, y) => { const w = (y - 1) * (y < 8 ? 0.36 : 1.1 - (y - 8) * 0.3), d = Math.abs(x - 5.5); return x % 11 === 0 || y % 11 === 0 ? "#6a4a20" : d < w * 0.45 && y > 3 ? "#ffffff" : d < w && y > 1 ? "#fff0b0" : rgb(244 - d * 16, 190 - d * 15, 100 - d * 9); }),
};

// a cut stone: six sides, a point at each end. Its picture: darker at its foot, a light edge to each side, a flaw here and there
const cuts = new Map();
function cut(col) {
  if (cuts.has(col)) return cuts.get(col); const c = new T.Color(col), px = (k, w = 0) => "#" + c.clone().multiplyScalar(k).lerp(ink("#ffffff"), w).getHexString();
  const map = pixTex(24, 24, (g) => { for (let x = 0; x < 24; x++) for (let y = 0; y < 24; y++) { const edge = x % 4 === 0, up = 1 - y / 23, n = h2(x * 1.7, y * 2.3), face = [0.9, 0.62, 1.05, 0.72, 0.98, 0.55][x >> 2]; g.fillStyle = edge ? px(1, 0.42 + 0.3 * up) : n > 0.93 ? px(1, 0.75) : n < 0.1 ? px(0.34 * face) : px(face * (0.42 + 0.62 * up), 0.16 * up * up); g.fillRect(x, y, 1, 1); } });
  const mat = new T.MeshLambertMaterial({ map, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0.85 }); cuts.set(col, mat); return mat;
}
/** A crystal r wide and h high, standing on the middle of its foot. */
export function crystal(col, r, h) {
  const p = [], uv = [], rings = [[0, 0], [0.16, 0.8], [0.7, 1], [1, 0]], at = (k, i) => { const a = (i / 6) * Math.PI * 2; return [Math.cos(a) * r * rings[k][1], rings[k][0] * h, Math.sin(a) * r * rings[k][1]]; };
  for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) { const q = [at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i)], u = (i + 0.02) / 6, w = (i + 0.98) / 6, t = [[u, rings[k][0]], [w, rings[k][0]], [w, rings[k + 1][0]], [u, rings[k + 1][0]]]; for (const j of [0, 2, 1, 0, 3, 2]) { p.push(...q[j]); uv.push(...t[j]); } }
  const g = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(p, 3)).setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); const m = new T.Mesh(g, cut(col)); m.castShadow = false; m.raycast = () => { /* the pointer goes through */ }; return m;
}

// the crown: carved stones with a gold lip and lit letters, and between them crystals held in claws of gold. Each comes down to its place in turn
function crown(root, n, wide, col, gold) {
  const DARK = sh(gold, 0.66), block = () => { const v = new Vox(); surfAs(v, "stone", () => v.box(-1.15, -0.34, -0.42, 2.3, 0.5, 0.84, "#cfc8b6").box(-1, 0.16, -0.34, 2, 0.34, 0.68, "#dcd6c6").box(-0.86, -0.62, -0.28, 1.72, 0.28, 0.56, "#b3ab98").box(-0.5, -0.84, -0.18, 1, 0.22, 0.36, "#9c9482"));
    v.box(-1.19, 0.1, -0.46, 2.38, 0.09, 0.92, gold).box(-1.19, -0.38, -0.46, 2.38, 0.07, 0.92, DARK).box(-0.34, 0.5, -0.2, 0.68, 0.12, 0.4, gold).box(-0.14, 0.62, -0.1, 0.28, 0.2, 0.2, gold); for (const s of [-1, 1]) v.box(s * 1.08 - 0.13, 0.19, -0.13, 0.26, 0.3, 0.26, gold).box(s * 1.08 - 0.07, 0.49, -0.07, 0.14, 0.12, 0.14, "#fff0c0");
    for (const z of [-0.44, 0.415]) [[-0.8, 0.2], [-0.5, 0.1], [-0.26, 0.24], [0.06, 0.24], [0.4, 0.1], [0.62, 0.2]].forEach(([x, h], i) => { v.box(x, -0.1 - h / 2, z, 0.07, h, 0.025, col, true); if (i % 2) v.box(x - 0.06, -0.12, z, 0.2, 0.05, 0.025, col, true); }); return v.build(false); };
  const claw = () => { const v = new Vox(); v.box(-0.3, -0.5, -0.3, 0.6, 0.14, 0.6, gold).box(-0.2, -0.7, -0.2, 0.4, 0.2, 0.4, DARK).box(-0.1, -0.94, -0.1, 0.2, 0.24, 0.2, gold); for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) v.box(a * 0.36 - 0.06, -0.46, b * 0.36 - 0.06, 0.12, 0.5, 0.12, gold).box(a * 0.3 - 0.05, 0.02, b * 0.3 - 0.05, 0.1, 0.16, 0.1, "#fff0c0"); const g = new T.Group(), c = crystal(col, 0.44, 1.9); c.position.y = -0.4; g.add(v.build(false), c); return g; };
  const a = block(), b = claw(), all = []; for (let i = 0; i < n; i++) { const g = (i % 2 ? b : a).clone(), h = new T.Group(); h.add(g); root.add(h); all.push(h); }
  return (x, y, z, t, k) => all.forEach((h, i) => { const u = out(k * 2 - i / n); h.visible = k > 0 && u > 0.01; if (!h.visible) return; const q = (i / n) * Math.PI * 2 + t * 0.16; h.position.set(x + Math.cos(q) * wide, y + (1 - u) * 7 + Math.sin(t * 0.9 + i * 1.3) * 0.14, z + Math.sin(q) * wide); h.rotation.set(0, Math.PI / 2 - q + (1 - u) * 3, 0); h.scale.setScalar(0.4 + 0.6 * u); });
}
/** A light that climbs from (x, y, z): a column with a body, two strings of sparks wound around it, others carried away, and a crown `ring` metres up. */
export function beacon(root, x, y, z, { high = 70, ring = 12, wide = 5, col = "#7ff5e0", gold = "#ffcf6a" } = {}) {
  const g = new Glow(140, root), rays = new Rays(2, root), top = crown(root, 12, wide, col, gold);
  // k: how strong (0 to 1) · h: how much of its height is up · crown: 0 to 1
  return (t, k, h, c) => {
    const up = high * h; rays.begin(t); rays.put(x, y, z, 1.5, up, col, Math.min(1.4, k)); rays.put(x, y, z, 3.6, up * 0.72, col, k * 0.34); rays.end(); g.begin();
    for (let i = 0; i < 76; i++) { const a = ((i >> 1) * 1.27 + t * 2.4) % 48.3; if (a > up) continue; const n = a * 0.36 + (i & 1) * Math.PI + t * 0.5, r = 1.3 + a * 0.035, s = (0.16 + 0.16 * h2(i, 8)) * k * Math.min(1, a / 2, (48.3 - a) / 8); g.put(x + Math.cos(n) * r, y + a, z + Math.sin(n) * r, s, s * 1.5, s, i & 1 ? gold : col, t * 2 + i, 0.1); }
    for (let i = 0; i < 40; i++) { const u = (h2(i, 1) + t * (0.05 + h2(i, 4) * 0.07)) % 1, n = h2(i, 3) * 6.283 + t * (0.4 + h2(i, 5)), r = 1.6 + h2(i, 2) * 2.6, s = 0.17 * k * Math.sin(u * Math.PI); if (u * 40 < up) g.put(x + Math.cos(n) * r, y + u * 40, z + Math.sin(n) * r, s, s * 1.4, s, i % 3 ? col : gold, n * 3, 0.2); }
    top(x, y + ring, z, t, c); g.end();
  };
}

/** What is thrown up and falls back: n sparks from (x, y, z) at `from` seconds, `up` and `side` m/s. */
export function spray(g, t, from, x, y, z, n, up, side, cols, seed = 0) {
  const u = t - from; if (u < 0 || u > 2.6) return; for (let i = 0; i < n; i++) { const a = h2(i, seed) * 6.283, v = side * (0.25 + 0.75 * h2(seed, i)), w = up * (0.35 + 0.65 * h2(i + 9, seed + 3)), life = 1.1 + h2(i, seed + 7) * 1.5, s = 0.26 * (1 - u / life); if (s > 0) g.put(x + Math.cos(a) * v * u, y + w * u - 6.5 * u * u, z + Math.sin(a) * v * u, s, s, s, cols[i % cols.length], a + u * 4, 0.2); }
}

let live = null; const at = [], look0 = new T.Vector3();
export const playing = () => live;
/** keys: [t, x, y, z, and where it looks]; the first one is where the picture is now. draw(t) each frame, cues: [[t, play]], sign: { at, ...the banner's } (banners-big-moments.js). */
export function ceremony({ len, keys, draw, cues, sign, done, night = 0.8 }) {
  const c = { t: 0, t0: performance.now(), word: "passer", left: cues.slice().sort((a, b) => a[0] - b[0]), el: null,
    cam(pos, look) { trackAt(c.keys, c.t, at); pos.set(at[0], at[1], at[2]); look.set(at[3], at[4], at[5]); base.copy(look); },
    skip() { if (c.t > 0.4) c.end(); },
    end() { if (live !== c) return; live = null; c.el?.remove(); FXSKY.k = 0; cineEnd(c); S.tr = 0.8; done(); } };
  live = c; cam.getWorldDirection(look0).multiplyScalar(12).add(cam.position); c.keys = [[0, ...cam.position.toArray(), ...look0.toArray()], ...keys];
  c.step = () => {
    const t = (c.t = (performance.now() - c.t0) / 1000); if (t >= len) return c.end();
    Object.assign(FXSKY, { k: night * smooth(t / 1.1) * (1 - smooth((t - len + 0.9) / 0.9)), phase: "night", haze: [180, 620], stars: 1 });
    while (c.left.length && c.left[0][0] <= t) c.left.shift()[1]();
    if (!c.el && t >= sign.at) { c.el = u2Sign({ remove() { /* nothing was there */ } }, { ...sign, cine: true }, (len - sign.at) * 1000); c.el.style.display = ""; }
    draw(t);
  };
  cineStart(c); musicDuck(len); return c;
}
export const still = () => REDUCED;
