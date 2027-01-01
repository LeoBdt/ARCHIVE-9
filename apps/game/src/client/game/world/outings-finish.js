import * as T from "three";
import { REDUCED } from "../engine/boot.js";
import { S, cam, h2 } from "../engine/three-setup.js";
import { base } from "../engine/loop.js";
import { musicDuck } from "../sound/audio.js";
import { cineEnd, cineStart, trackAt } from "../ui/announce-queue.js";
import { u2Sign } from "../ui/banners-big-moments.js";
import { FXSKY } from "./finale-secrets.js";

/* ---------- a place won: what the places made to explore show when one reaches their end ----------
   Glow: small lit blocks, as many as one likes in a single drawing. beacon: a light that climbs, made of them. ceremony: the picture is taken for a few
   seconds, as the finales do (ui/announce-queue.js): its bars, its night, its key to pass it. */
export const clamp = (u) => Math.min(1, Math.max(0, u)), smooth = (u) => { u = clamp(u); return u * u * (3 - 2 * u); }, out = (u) => 1 - (1 - clamp(u)) ** 3;
const M = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), P = new T.Vector3(), K = new T.Vector3(), C = new T.Color(), known = new Map();
const ink = (c) => { let k = known.get(c); if (!k) known.set(c, (k = new T.Color(c))); return k; };
/** Blocks of light, written anew each frame: begin, put as many as needed, end. Opaque: they are seen in full day too. */
export class Glow {
  constructor(max, root) { this.max = max; this.n = 0; const m = (this.mesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ toneMapped: false, fog: false }), max)); m.frustumCulled = false; m.castShadow = false; m.raycast = () => { /* the pointer goes through */ }; m.setColorAt(0, C.set("#fff")); root.add(m); }
  begin() { this.n = 0; }
  put(x, y, z, w, h, d, col, turn = 0, white = 0) { if (this.n >= this.max || w < 0.01 || h < 0.01) return; this.mesh.setMatrixAt(this.n, M.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, turn), K.set(w, h, d))); C.copy(ink(col)); if (white) C.lerp(ink("#ffffff"), white); this.mesh.setColorAt(this.n++, C); }
  end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
}

// the haze of the beam: streaks that climb, each at its own pace, cut in squares a third of a metre high like all that is drawn here
function haze(h, col) {
  const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, k: { value: 0 }, top: { value: h }, col: { value: new T.Color(col) } },
    vertexShader: "varying vec3 q; void main() { q = vec3(uv.x, position.y, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform float t, k, top; uniform vec3 col; varying vec3 q; float h(float n) { return fract(sin(n * 91.7) * 4375.5); } void main() { float c = floor(q.x * 40.0), y = floor(q.y * 3.0) / 3.0, r = h(c), s = pow(0.5 + 0.5 * sin(y * (0.35 + r * 0.5) - t * (5.0 + 5.0 * r) + r * 40.0), 5.0); float a = (0.08 + 0.62 * s * step(0.35, h(c + 7.0))) * k * pow(1.0 - clamp(y / top, 0.0, 1.0), 1.3); gl_FragColor = vec4(col * a, a); }" });
  const m = new T.Mesh(new T.CylinderGeometry(2.3, 1.25, h, 10, 1, true).translate(0, h / 2, 0), mat); m.raycast = () => { /* the pointer goes through */ }; m.castShadow = false; m.frustumCulled = false; m.renderOrder = 20; return m;
}
/** A light that climbs from (x, y, z): a core with pulses running up it, two threads wound around it, sparks carried away, and a crown `ring` metres up. */
export function beacon(root, x, y, z, { high = 70, ring = 12, wide = 5, col = "#7ff5e0", gold = "#ffcf6a" } = {}) {
  const g = new Glow(190, root), fog = haze(high, col); fog.position.set(x, y, z); root.add(fog);
  // k: how strong (0 to 1) · h: how much of its height is up · crown: 0 to 1
  return (t, k, h, crown) => {
    g.begin(); fog.visible = k > 0.02; fog.material.uniforms.t.value = t % 1000; fog.material.uniforms.k.value = k; fog.scale.y = Math.max(0.01, h); const top = high * h;
    for (let a = 0; a < top; a += 2.4) { const s = Math.max(0, Math.sin(a * 0.2 - t * 5)) ** 6, w = k * (0.2 + 0.5 * (1 - a / high)) * (1 + 0.9 * s); g.put(x, y + a + 1.2, z, w, 2.41, w, col, 0, 0.25 + 0.75 * s); }
    for (let i = 0; i < 88; i++) { const a = ((i >> 1) * 1.1 + t * 2.4) % 48.4; if (a > top) continue; const n = a * 0.36 + (i & 1) * Math.PI + t * 0.5, r = 1.2 + a * 0.04, s = 0.36 * k * Math.min(1, a / 2, (48.4 - a) / 8); g.put(x + Math.cos(n) * r, y + a, z + Math.sin(n) * r, s, s * 1.5, s, i & 1 ? gold : col, -n, 0.15); }
    for (let i = 0; i < 40; i++) { const u = (h2(i, 1) + t * (0.05 + h2(i, 4) * 0.07)) % 1, n = h2(i, 3) * 6.283 + t * (0.4 + h2(i, 5)), r = 1.6 + h2(i, 2) * 2.6, s = 0.2 * k * Math.sin(u * Math.PI); if (u * 40 < top) g.put(x + Math.cos(n) * r, y + u * 40, z + Math.sin(n) * r, s, s, s, i % 3 ? col : gold, n, 0.3); }
    if (crown > 0) for (let i = 0; i < 16; i++) { const n = (i / 16) * Math.PI * 2 + t * 0.22, u = out(crown * 2 - i / 16), big = i % 4 === 0, tall = (big ? 3.4 : i % 2 ? 1 : 2) * u; g.put(x + Math.cos(n) * wide, y + ring + tall / 2 + (1 - u) * 6, z + Math.sin(n) * wide, 0.7 * u, tall, 1.5 * u, big ? col : gold, -n, big ? 0.5 : 0.12); }
    g.end();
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
