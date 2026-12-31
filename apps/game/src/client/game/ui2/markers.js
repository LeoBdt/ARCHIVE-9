import { REDUCED, T } from "../engine/boot.js";
import { HIT, R, S, cam, scene, simT } from "../engine/three-setup.js";
import { labels } from "../engine/labels.js";
import { player } from "../actors/people.js";
import { stations } from "../world/buildings.js";
import { HALO, reachOf } from "../camera/views.js";
import { GEM_FRAMES, GEM_H, GEM_OLD, GEM_RED, GEM_W, gem, markGem } from "./gem.js";
import { INK } from "./art.js";
import { UI2 } from "./state.js";
import { full } from "../look/state.js";

/* The diamond over each « poste », drawn as a cut stone: one picture a state in one texture, one draw call for all of them. A stone faces you and its art
   pixels fall on the screen's own, 1 to 3 of them for one of the picture, by distance. The old cube stays where it was, unseen: it is what the mouse meets.
   States: bright with a tail of drops (never opened), hollow (opened once), edged in cyan (under the mouse), a stone of its own in its flow's colour (what you follow). */
const CW = 17, CH = 38, OX = 2, OY = 2; // a cell: the stone, room for the hover edge, the tail under it
const NEAR = 20, FAR = 52, FADE = [58, 70]; // metres: bigger closer than NEAR, smaller past FAR; it fades out before the 70 m where it goes
const DROPS = [[1, 2], [7, 2], [13, 1]]; // under the stone, in art pixels: where each drop starts, its half height
const LAYER = 11; // seen by the game's camera only: the map's picture and the cards never show it
const ROWS = { fresh: 0, seen: 1, hover: 2, white: 3 };

function atlas() {
  const cols = GEM_FRAMES * 2, rows = 4, c = document.createElement("canvas"); c.width = CW * cols; c.height = CH * rows; const g = c.getContext("2d");
  for (let row = 0; row < rows; row++) for (let i = 0; i < cols; i++) {
    const x0 = i * CW, y0 = row * CH, frame = i % GEM_FRAMES, set = row === ROWS.seen ? GEM_OLD : GEM_RED, dots = new Set();
    const dot = (x, y, color) => { g.fillStyle = INK[color] ?? color; g.fillRect(x0 + OX + x, y0 + OY + y, 1, 1); dots.add((x + OX) * 100 + y + OY); };
    if (row === ROWS.white) { markGem(dot, { frame, glint: i >= GEM_FRAMES ? 2 + (i - GEM_FRAMES) * 4 : -1 }); continue; }
    gem(dot, { frame, tones: set.tones, hollow: row === ROWS.seen, glint: i >= GEM_FRAMES && row !== ROWS.seen ? 2 + (i - GEM_FRAMES) * 4 : -1 });
    if (row === ROWS.hover) for (let y = 0; y < GEM_H + 4; y++) for (let x = 0; x < CW; x++) if (!dots.has(x * 100 + y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => dots.has((x + a) * 100 + y + b))) { g.fillStyle = INK.y; g.fillRect(x0 + x, y0 + y, 1, 1); }
    // the tail: three drops, each its own small stone, one lit after the other, down towards the thing
    if (row === ROWS.fresh || row === ROWS.hover) DROPS.forEach(([y, r], d) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const m = Math.abs(a) + Math.abs(b); if (m <= r) dot(6 + a, GEM_H + y + r + b, m === r ? "k" : frame % 3 === d ? "P" : "R"); } });
  }
  const t = new T.CanvasTexture(c); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace; t.flipY = false; return t;
}
const VERT = `attribute vec3 at; attribute vec4 look; attribute vec3 tint; uniform vec2 buf; uniform vec2 cell; uniform vec2 mid; varying vec2 vPx; varying vec4 vLook; varying vec3 vTint;
void main() {
  vec4 p = projectionMatrix * viewMatrix * vec4(at, 1.0); vLook = look; vTint = tint;
  vec2 q = floor((p.xy / p.w * 0.5 + 0.5) * buf + 0.5); // the stone's middle, on a whole pixel
  vec2 c = vec2(position.x + 0.5, 0.5 - position.y) * cell; vPx = c;
  vec2 m = floor(mid * look.z); q += vec2(c.x * look.z - m.x, m.y - c.y * look.z); // (its corner too, or a column goes missing at 1 and 3)
  p.z -= 0.0006 * p.w; gl_Position = vec4((q / buf * 2.0 - 1.0) * p.w, p.z, p.w);
}`;
// (keep: the full picture has its distances in a. A stone says it is close, or the far ground's blur and the mist go over it)
const FRAG = `uniform float keep; uniform sampler2D map; uniform vec2 cell; uniform vec2 sheet; varying vec2 vPx; varying vec4 vLook; varying vec3 vTint;
float b2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer(vec2 a) { return b2(a * 0.5) * 0.25 + b2(a); }
void main() {
  vec2 a = floor(vPx); vec4 t = texture2D(map, (vLook.xy * cell + a + 0.5) / sheet);
  if (t.a < 0.5 || bayer(a) >= vLook.w) discard;
  gl_FragColor = vec4(t.rgb * vTint * (keep > 1.0 ? 1.25 : 1.0), keep);
  #include <colorspace_fragment>
}`;

const KEY = "a9-ui2-seen";
let mesh = null, at, look, tint, seen, last = null;
const col = { c: null, white: null }, v = { p: null, up: null, at: null };
const idOf = (st) => `${st.b?.name ?? "dehors"}/${(st.b?.stations ?? stations).indexOf(st)}`;
// three draws from Math.random for the id of all it makes: the game's own draws must not move because of the stones
function apart(f) { const kept = Math.random; Math.random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32; try { f(); } finally { Math.random = kept; } }
function make() {
  const N = stations.length + 8, map = atlas(), geo = new T.InstancedBufferGeometry(), quad = new T.PlaneGeometry(1, 1);
  geo.index = quad.index; geo.setAttribute("position", quad.getAttribute("position"));
  at = new T.InstancedBufferAttribute(new Float32Array(N * 3), 3); look = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4); tint = new T.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  for (const [k, a] of [["at", at], ["look", look], ["tint", tint]]) { a.setUsage(T.DynamicDrawUsage); geo.setAttribute(k, a); }
  const mat = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, blending: T.NoBlending, depthWrite: false, toneMapped: false, uniforms: { keep: { value: 1 }, map: { value: map }, buf: { value: new T.Vector2() }, cell: { value: new T.Vector2(CW, CH) }, sheet: { value: new T.Vector2(map.image.width, map.image.height) }, mid: { value: new T.Vector2(OX + 6.5, OY + 9) } } });
  mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 50; mesh.raycast = () => { /* the cube answers for it */ }; mesh.name = "gems"; mesh.layers.set(LAYER); cam.layers.enable(LAYER); scene.add(mesh);
  for (const st of stations) { st.gem = st.marker.scale.x > 0; st.marker.material = HIT; st.marker.rotation.set(0, 0, 0); }
  HALO.userData.tip.visible = false; // the followed thing's own small cube: a white stone takes its place
  try { seen = new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { seen = new Set(); }
  col.c = new T.Color(); col.white = new T.Color("#ffffff"); v.p = new T.Vector3(); v.up = new T.Vector3(); v.at = new T.Vector3();
}
// how many of the screen's pixels for one of the stone's: 1 far, 2 in a room, 3 close; it only changes once well past the mark, and grows with the window
function sizeOf(o, d) {
  const tall = Math.max(1, Math.round(innerHeight / 900)); let k = o.gemK ?? (d < NEAR ? 3 : d > FAR ? 1 : 2);
  if (k > 2 && d > NEAR * 1.08) k = 2; if (k < 3 && d < NEAR * 0.92) k = 3; if (k > 1 && d > FAR * 1.05) k = 1; if (k < 2 && d < FAR * 0.95) k = 2;
  o.gemK = k; return Math.max(1, Math.round((k * tall) / S.px));
}
// the followed one is never under 2, and one of its pixels is always a whole number of the screen's: at × 1.5 it takes them two by two
function markSize(o, d) {
  const r = S.px * devicePixelRatio, whole = (n) => Math.abs(n * r - Math.round(n * r)) < 0.02; let k = Math.max(1, Math.round((Math.max(2, sizeOf(o, d) * S.px)) / S.px));
  for (let i = 0; i < 4 && !whole(k); i++) k++; return k;
}
// a player's name stands over the head too: how far its top goes above the point the stone starts from
function nameTop(up, d) {
  for (const l of labels) if (l.obj === S.follow && l.el.style.display !== "none") return v.at.copy(l.obj.position).setY(l.obj.position.y + l.dy).sub(v.p).dot(up) + (l.el.offsetHeight * 2 * Math.tan((cam.fov * Math.PI) / 360) * d) / innerHeight;
  return 0;
}
const stoneAt = (t) => { if (REDUCED) return 2; const f = Math.floor(t * 6); return f % 30 < GEM_FRAMES ? GEM_FRAMES + (f % 30) : f % GEM_FRAMES; };
let n = 0, rise = 0, held = null;
function put(p, row, frame, k, a, c = col.white) { at.setXYZ(n, p.x, p.y, p.z); look.setXYZW(n, frame, row, k, a); tint.setXYZ(n, c.r, c.g, c.b); n++; }
UI2.markers = () => {
  if (!mesh) apart(make);
  if (S.st && S.st !== last && S.st.gem && !seen.has(idOf(S.st))) { seen.add(idOf(S.st)); try { localStorage.setItem(KEY, JSON.stringify([...seen])); } catch { /* kept for this visit */ } }
  last = S.st; n = 0; mesh.material.uniforms.keep.value = full() ? 60000 : 1; const buf = R.getDrawingBufferSize(mesh.material.uniforms.buf.value); // the game's own picture: the canvas can be finer (look/post.js, dense)
  const unit = (2 * Math.tan((cam.fov * Math.PI) / 360)) / buf.y, h = UI2.hover, pointed = h?.st && !(S.st === h.st) && !h.item ? h.st : h?.st && !S.st ? h.st : null;
  for (const st of stations) {
    const m = st.marker; if (!m.visible || !st.gem) continue;
    const d = m.position.distanceTo(cam.position), k = sizeOf(st, d), on = st === pointed, away = st.b ? 0 : m.position.distanceTo(player.position);
    if (REDUCED) m.position.y = st.my; m.rotation.y = 0;
    m.scale.set(GEM_W * k * unit * d, GEM_H * k * unit * d, 0.05).max(v.p.set(0.4, 0.4, 0.05)); // what the mouse meets is as big as what it sees
    m.quaternion.copy(cam.quaternion);
    // each turns at its own moment, eight pictures a second; a glint crosses it every four seconds
    const t = REDUCED ? 0 : simT + st.my * 3.7 + m.position.x * 0.31, f = Math.floor(t * 8), glint = f % 32 < GEM_FRAMES && !REDUCED;
    put(m.position, on ? ROWS.hover : seen.has(idOf(st)) ? ROWS.seen : ROWS.fresh, glint ? GEM_FRAMES + (f % 32) : f % GEM_FRAMES, k, away > FADE[0] ? 1 - (away - FADE[0]) / (FADE[1] - FADE[0]) : 1);
  }
  if (HALO.visible) {
    // the stone keeps its size on the screen: its foot goes over the highest point you see of the thing, a hat's brim from above as well as its top from the side
    const tip = HALO.userData.tip, up = v.up.set(0, 1, 0).applyQuaternion(cam.quaternion), bob = tip.position.y - HALO.userData.rest;
    v.p.copy(HALO.position).y += HALO.userData.rest - 0.42; const d = v.p.distanceTo(cam.position), k = markSize(tip, d * 1.3);
    // (eased: seen from above, a step's swinging arms must not shake it)
    const want = Math.max(0, reachOf(S.follow, up) - v.p.dot(up), nameTop(up, d)); rise = held === S.follow ? rise + (want - rise) * 0.15 : want; held = S.follow;
    v.p.addScaledVector(up, rise + (GEM_H - 9 + 4 + (bob / 0.12) * 2) * k * unit * d);
    put(v.p, ROWS.white, stoneAt(simT), k, 1, col.c.copy(HALO.userData.mat.color));
  }
  mesh.geometry.instanceCount = n; mesh.visible = n > 0;
  at.needsUpdate = look.needsUpdate = tint.needsUpdate = true;
};
