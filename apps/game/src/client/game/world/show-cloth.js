import { REDUCED, T } from "../engine/boot.js";
import { UNIT, add, simT } from "../engine/three-setup.js";
import { showMat, through } from "./show-light.js";

/* ---------- the great banners (the arrival's gate, the last secret's finale): drawn at 16 points a metre like the rest, hung from a gilded rod ----------
   The cloth is woven, hemmed in gold, and carries the crown and my face; its foot is cut in a swallow's tail. It unrolls from the rod, its roll at the
   bottom, then hangs in folds that move. Not lit: it shows by night as by day. */
const CREST = ["....y..y..y....", "....yy.y.yy....", "....yyyyyyy....", "....YYYYYYY....", "...............", "..wwwwwwwwwww..", ".wWWWWWWWWWWWs.", ".wWkkkkkkkkkWs.", ".wWkkkkkkkkkWs.", ".wWkrrrrrrrkWs.", ".wWkrRRRRRrkWs.", ".wWkkkkkkkkkWs.", ".wWkkkkkkkkkWs.", ".wWWWWWWWWWWWs.", "..sssssssssss..", ".....wwwww.....", "....sssssss...."];
const INK = { y: "#ffe08a", Y: "#c8912a", w: "#fffdf2", W: "#d8d4c6", s: "#8d8a80", k: "#14141b", r: "#ff4757", R: "#ff9aa2" };
function picture(w, len) {
  const W = Math.round(w * 16), H = Math.round(len * 16), c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"), px = (x, y, col, a = 1, b = 1) => { g.fillStyle = col; g.fillRect(x, y, a, b); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // the weave, then a lozenge every sixteen points, a tone darker
    const k = Math.abs(((x + 8) % 16) - 8) + Math.abs(((y + 8) % 16) - 8), damask = k === 7 || k < 2; px(x, y, damask ? "#8f1624" : (x + y) % 2 ? "#b01d2c" : "#a81a29");
  }
  const edge = (i, col) => { px(i, 0, col, 1, H); px(W - 1 - i, 0, col, 1, H); }; edge(0, "#5e0f19"); edge(1, "#f5d76e"); edge(2, "#c8912a"); edge(4, "#7a1320");
  for (let y = 3; y < H; y += 6) { px(1, y, "#fff3c0", 1, 2); px(W - 2, y, "#fff3c0", 1, 2); }
  // the crest, twice its size when the cloth is wide enough
  const s = W >= 44 ? 2 : 1, cw = CREST[0].length * s, x0 = Math.round((W - cw) / 2), y0 = Math.round(Math.min(H * 0.16, 44)); CREST.forEach((row, j) => [...row].forEach((ch, i) => { if (INK[ch]) { px(x0 + i * s, y0 + j * s + 1, "#4a0c14", s, s); } })); CREST.forEach((row, j) => [...row].forEach((ch, i) => { if (INK[ch]) px(x0 + i * s, y0 + j * s, INK[ch], s, s); }));
  // three bars of gold under it, then the tail
  for (const [i, y] of [0.5, 0.56, 0.62].entries()) { const bw = Math.round(W * (0.56 - i * 0.14)); px(Math.round((W - bw) / 2), Math.round(H * y), i ? "#c8912a" : "#f5d76e", bw, 2); }
  const tail = Math.round(W * 0.42); for (let x = 0; x < W; x++) { const cut = Math.round(tail * (1 - Math.abs(x + 0.5 - W / 2) / (W / 2))), y = H - cut; g.clearRect(x, y, 1, cut); px(x, y - 4, "#c8912a"); px(x, y - 3, "#f5d76e", 1, 2); px(x, y - 1, x % 3 ? "#c8912a" : "#fff3c0"); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4; return t;
}
const kept = new Map(), SEGS = 20;
// [x, its top, z, width, length, the wall's side: "z" or "x"], face: which way it looks along that side (1 or -1)
export function banner([x, top, z, w, len, side], face) {
  const key = `${w}x${len.toFixed(2)}`, map = kept.get(key) ?? picture(w, len); kept.set(key, map);
  const g = new T.Group(), geo = new T.PlaneGeometry(w, 1, 6, SEGS), U = { map: { value: map }, k: { value: 0 }, t: { value: 0 }, len: { value: len } }; geo.translate(0, -0.5, 0);
  const cloth = through(new T.Mesh(geo, showMat({ uniforms: U, side: T.DoubleSide,
    vertexShader: `uniform float k, t, len; varying vec2 q; varying float vD, f; void main() { float v = -position.y, d = min(v, k) * len, past = max(0.0, v - k) * len, sway = smoothstep(0.0, 0.5, v) * k; q = vec2(uv.x, 1.0 - v); f = sin(position.x * 3.4 + 0.7 + d * 0.22 - t * 1.3) * 0.5 + sin(position.x * 1.3 - d * 0.5 + t * 1.9) * 0.5;
  float a = min(past * 5.0, 9.0); vec3 p = vec3(position.x, -d - (past > 0.0 ? sin(a) * 0.16 : 0.0), 0.16 + f * 0.13 * sway + (past > 0.0 ? 0.16 * (1.0 - cos(a)) : 0.0)); p.y = max(p.y, -len * 1.07); vec4 m = modelViewMatrix * vec4(p, 1.0); vD = length(m.xyz); gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform sampler2D map; varying vec2 q; varying float vD, f; void main() { vec4 c = texture2D(map, q); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * (0.86 + 0.26 * f), min(250000.0 / (vD * vD), 60000.0)); }` })));
  cloth.onBeforeRender = () => { U.t.value = REDUCED ? 0 : simT; };
  const rod = (a, b, h, col, y = 0.04) => { const m = new T.Mesh(UNIT, new T.MeshLambertMaterial({ color: col })); m.scale.set(a, h, h); m.position.set(b, y, 0.16); return through(m); };
  g.add(cloth, rod(w + 0.3, 0, 0.2, "#8a5f1c"), rod(0.3, w / 2 + 0.26, 0.34, "#f0c84a"), rod(0.3, -w / 2 - 0.26, 0.34, "#f0c84a"), rod(0.16, w * 0.3, 0.3, "#f0c84a"), rod(0.16, -w * 0.3, 0.3, "#f0c84a"));
  g.position.set(x, top, z); g.rotation.y = side === "z" ? (face > 0 ? 0 : Math.PI) : face > 0 ? Math.PI / 2 : -Math.PI / 2; g.userData = { len, u: U }; g.visible = false; return add(g);
}
// k: how far it is unrolled (0 hides it, a little over 1 as it drops)
export function bannerSet(g, k) { g.visible = k > 0.01; g.userData.u.k.value = k; }
