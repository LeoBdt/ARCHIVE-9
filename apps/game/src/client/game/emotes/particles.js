import { REDUCED, T } from "../engine/boot.js";
import { R, S, add, cam } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { buildings } from "../world/buildings.js";
import { mapOpen } from "../camera/views.js";

/* ---------- emote particles: Léo's pick of 25/12 (« Étoiles et crépitement »), drawn points on the grid of 16 a metre ---------- */
// ONE draw call for every emote of the game: a cloud of points, each a small drawn shape (FX_ROWS) made of square texels, in flat colours that go
// down a ramp in steps (white-hot, its colour, half-way, its second colour, dark): never a fade, never a cube. A texel is 1/16 m for what happens
// around a figure; a show in the sky keeps the same drawing with bigger texels (it is watched from 100 m and more). The page moves nothing: where a
// point is at any time is worked out by the graphics card from where and when it was let go (place, speed, fall, drag). So thousands of them cost
// one upload when they are born, and what a spark leaves behind (a trail, a crackle when it dies) is let go with it, to appear later (`delay`).
export const FX_N = 32768; // points kept: the heaviest show (the Grand feu's last volley and its giant, emotetest « bits ») is under a third of it
const FX_ROWS = { // the shapes, each on its own square of texels
  dot: ["#"], star: [".#.", "###", ".#."], cross: ["..#..", "..#..", "#####", "..#..", "..#.."], gem: ["..#..", ".###.", "#####", ".###.", "..#.."],
  note: ["...##..", "...#.#.", "...#..#", "...#...", ".###...", "####...", ".##...."], heart: [".#.#.", "#####", "#####", ".###.", "..#.."],
  bird: ["#.....#", ".#...#.", "..###..", "...#...", ".......", ".......", "......."], bird2: [".......", ".......", "...#...", "..###..", ".#...#.", "#.....#", "......."],
  leaf: ["..##", ".###", "###.", "#..."], ring: [".###.", "#...#", "#...#", "#...#", ".###."], bar: ["#", "#", "#", "#"], flame: [".#.", "###", "###"],
  block: ["####", "#..#", "#..#", "####"], zero: [".##.", "#..#", "#..#", "#..#", ".##."], one: [".#.", "##.", ".#.", ".#.", "###"], glint: ["#.#", ".#.", "#.#"],
};
export const FXG = {}, FX_CELLS = [];
// what a point does: blinks; shrinks a texel at a time; starts white-hot; beats its wings (the next shape, in turn); sits on the grid of 16 a metre;
// belongs to a show in the sky (not seen from under a roof); keeps its first colour; ends as a single texel
export const FXF = { twinkle: 1, steps: 2, hot: 4, flap: 8, snap: 16, sky: 32, hold: 64, dot: 128 };
export const FX_TX = 1 / 16;
export let FXP;
let FX_SZ;
// one point. c, c2: T.Color (c2 null: a darker c). tx: a texel's side in metres. gl: FXG, fl: FXF. addv 1: light added to the picture, 0: paint.
// delay: born later. minPx: a texel is never smaller on the screen. own: whose it is (fxCut). Returns its number
export function fxPut(x, y, z, vx, vy, vz, c, c2, tx, life, fall = 0, drag = 0, gl = 0, fl = 0, addv = 0, delay = 0, minPx = 1, own = null) {
  if (REDUCED) return -1; const i = FXP.head, A = FXP.A, i3 = i * 3, i4 = i * 4; FXP.head = (i + 1) % FX_N; if (FXP.head === 0) FXP.all = true; if (i < FXP.lo) FXP.lo = i; if (i > FXP.hi) FXP.hi = i;
  const P = A.p.array, V_ = A.v.array, C = A.c.array, D = A.d.array, K = A.k.array, G = A.g.array, born = FXP.t + delay;
  P[i3] = x; P[i3 + 1] = y; P[i3 + 2] = z; V_[i4] = vx; V_[i4 + 1] = vy; V_[i4 + 2] = vz; V_[i4 + 3] = life;
  C[i4] = c.r; C[i4 + 1] = c.g; C[i4 + 2] = c.b; C[i4 + 3] = addv; if (c2) { D[i4] = c2.r; D[i4 + 1] = c2.g; D[i4 + 2] = c2.b; } else { D[i4] = c.r * 0.6; D[i4 + 1] = c.g * 0.6; D[i4 + 2] = c.b * 0.6; } D[i4 + 3] = born;
  K[i4] = fall; K[i4 + 1] = drag; K[i4 + 2] = tx; K[i4 + 3] = fl; G[i4] = gl; G[i4 + 1] = FX_CELLS[gl]; G[i4 + 2] = Math.random(); G[i4 + 3] = minPx;
  FXP.die[i] = born + life; FXP.own[i] = own; if (born + life > FXP.until) FXP.until = born + life; return i;
}
// where a point let go like that is after t seconds (the card's own sum, done here): for what is born where another one dies, or along its way
export function fxWhere(x, y, z, vx, vy, vz, fall, drag, t, out = FXP.out) {
  if (drag > 0.001) { const e = (1 - Math.exp(-drag * t)) / drag, gy = -fall / drag; out[0] = x + vx * e; out[1] = y + (vy - gy) * e + gy * t; out[2] = z + vz * e; }
  else { out[0] = x + vx * t; out[1] = y + vy * t - 0.5 * fall * t * t; out[2] = z + vz * t; }
  return out;
}
export function fxAt(i, out = FXP.out) { const A = FXP.A, P = A.p.array, V_ = A.v.array, K = A.k.array; return fxWhere(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], V_[i * 4], V_[i * 4 + 1], V_[i * 4 + 2], K[i * 4], K[i * 4 + 1], Math.max(0, FXP.t - A.d.array[i * 4 + 3]), out); }
export const fxAlive = (i) => i >= 0 && FXP.die[i] > FXP.t;
function fxTouch(i) { if (i < FXP.lo) FXP.lo = i; if (i > FXP.hi) FXP.hi = i; }
// a point's life cut to `left` seconds from now; all those of one owner
export function fxCut(i, left = 0.3) { if (!fxAlive(i) || FXP.die[i] - FXP.t <= left) return; const D = FXP.A.d.array, born = D[i * 4 + 3]; if (born > FXP.t) { FXP.A.v.array[i * 4 + 3] = 1e-3; FXP.die[i] = 0; } else { FXP.A.v.array[i * 4 + 3] = FXP.t - born + left; FXP.die[i] = FXP.t + left; } fxTouch(i); }
export function fxCutOwn(own, left = 0.3) { let u = 0; for (let i = 0; i < FX_N; i++) { if (FXP.own[i] === own) { fxCut(i, left); FXP.own[i] = null; } if (FXP.die[i] > u) u = FXP.die[i]; } FXP.until = u; }
// it stops where it is and hangs there (the stopped time's leaves); fxGo lets it go again
export function fxHold(i, life) { if (!fxAlive(i)) return; const A = FXP.A, q = fxAt(i); A.p.array.set(q, i * 3); for (let k = 0; k < 3; k++) A.v.array[i * 4 + k] = 0; A.k.array[i * 4] = 0; A.k.array[i * 4 + 1] = 0; A.d.array[i * 4 + 3] = FXP.t; A.v.array[i * 4 + 3] = life; FXP.die[i] = FXP.t + life; fxTouch(i); }
export function fxGo(i, vx, vy, vz, fall, life) { if (!fxAlive(i)) return; const A = FXP.A, q = fxAt(i); A.p.array.set(q, i * 3); A.v.array[i * 4] = vx; A.v.array[i * 4 + 1] = vy; A.v.array[i * 4 + 2] = vz; A.k.array[i * 4] = fall; A.d.array[i * 4 + 3] = FXP.t; A.v.array[i * 4 + 3] = life; FXP.die[i] = FXP.t + life; fxTouch(i); }
// how many are alive (a count for the tests and the debug line, not for the game); `own`: of that show only
export function fxCount(own = undefined) { let n = 0; const D = FXP.A.d.array; for (let i = 0; i < FX_N; i++) if (FXP.die[i] > FXP.t && D[i * 4 + 3] <= FXP.t && (own === undefined || FXP.own[i] === own)) n++; return n; }
export function fxTick(dt) {
  FXP.t += dt; const P = FXP.pts, on = FXP.until > FXP.t; P.visible = on && !mapOpen(); if (!on) { FXP.lo = FX_N; FXP.hi = -1; FXP.all = false; return; }
  const U = P.material.uniforms; U.uT.value = FXP.t; R.getDrawingBufferSize(FX_SZ); U.uScale.value = FX_SZ.y / (2 * Math.tan((cam.fov * Math.PI) / 360)); U.uRoof.value = S.room || cam.position.y < -1 ? 1 : 0;
  if (FXP.hi >= FXP.lo || FXP.all) { for (const a of Object.values(FXP.A)) { a.clearUpdateRanges(); if (!FXP.all) a.addUpdateRange(FXP.lo * a.itemSize, (FXP.hi - FXP.lo + 1) * a.itemSize); a.needsUpdate = true; } FXP.lo = FX_N; FXP.hi = -1; FXP.all = false; }
}
export const fxRnd = (n) => (Math.random() - 0.5) * 2 * n;

/* --- the drawn effects everything shares --- */
// a spark and its crackle: two white texels that blink where it dies (worked out now, born then)
export function fxSpark(x, y, z, vx, vy, vz, c, c2, tx, life, fall, drag, gl, fl, addv, minPx, own, crackle = true) {
  fxPut(x, y, z, vx, vy, vz, c, c2, tx, life, fall, drag, gl, fl, addv, 0, minPx, own); if (!crackle) return;
  const q = fxWhere(x, y, z, vx, vy, vz, fall, drag, life); for (let j = 0; j < 2; j++) fxPut(q[0], q[1], q[2], fxRnd(8 * tx), fxRnd(8 * tx), fxRnd(8 * tx), FX_WHITE, FX_WHITE, tx, 0.25 + Math.random() * 0.2, 0, 0, FXG.dot, FXF.twinkle | FXF.hold | (fl & (FXF.snap | FXF.sky)), addv, life, minPx, own);
}
export let FX_WHITE;
export let FX_GOLD;
export let FX_GOLD2;
export let FX_EMBER;
export let FX_SMOKE;
// a comet: a head that flies from a to b in `fly` seconds, and behind it squares left one after the other, each smaller and redder; gold flakes fall from it
export function fxComet(ax, ay, az, bx, by, bz, fly, c, tx, o = {}) {
  const fl = o.fl ?? FXF.snap, addv = o.add ?? 0, vx = (bx - ax) / fly, vy = (by - ay) / fly, vz = (bz - az) / fly, n = Math.max(3, Math.round(fly * (o.rate ?? 24))), minPx = o.min ?? 1, own = o.own ?? null, tail = o.tail ?? 0.45;
  fxPut(ax, ay, az, vx, vy, vz, FX_WHITE, c, tx, fly, 0, 0, o.g ?? FXG.star, fl | FXF.hold, addv, o.delay ?? 0, minPx, own);
  for (let j = 0; j < n; j++) { const u = (j + Math.random()) / n, d = (o.delay ?? 0) + u * fly; fxPut(ax + (bx - ax) * u, ay + (by - ay) * u, az + (bz - az) * u, 0, 0, 0, c, o.c2 ?? FX_EMBER, tx * (o.wide ?? 2), tail, 0, 0, FXG.dot, fl | FXF.steps | FXF.hot, addv, d, minPx, own);
    if (j % 3 === 0) fxPut(ax + (bx - ax) * u + fxRnd(2 * tx), ay + (by - ay) * u, az + (bz - az) * u + fxRnd(2 * tx), fxRnd(4 * tx), -5 * tx, fxRnd(4 * tx), FX_GOLD, FX_GOLD2, tx, tail * 2, 24 * tx, 0, FXG.dot, fl | FXF.twinkle, addv, d, minPx, own); }
}
// a round burst, drawn: a white flash, then n stars on a ball, all at the same speed, in two colours; they end as texels and crackle
export function fxBall(x, y, z, n, c, c2, sp, tx, life, o = {}) {
  const fl = o.fl ?? FXF.snap, addv = o.add ?? 0, minPx = o.min ?? 1, own = o.own ?? null, fall = o.fall ?? 3.2, drag = o.drag ?? 1.6, gl = o.g ?? FXG.star;
  fxPut(x, y, z, 0, 0, 0, FX_WHITE, FX_WHITE, tx * 2, 0.14, 0, 0, o.flash ?? FXG.cross, fl | FXF.hold, addv, o.delay ?? 0, minPx, own);
  for (let j = 0; j < n; j++) { const u = 1 - (2 * (j + 0.5)) / n, r = Math.sqrt(1 - u * u), a = j * 2.39996, k = sp * (o.even ? 1 : 0.9 + Math.random() * 0.2), odd = j % 2;
    if (o.delay) fxPut(x, y, z, Math.cos(a) * r * k, u * k, Math.sin(a) * r * k, odd ? c2 : c, odd ? c : c2, tx, life * (0.85 + (j % 3) * 0.1), fall, drag, gl, fl | FXF.hot | FXF.dot | (odd ? FXF.twinkle : 0), addv, o.delay, minPx, own);
    else fxSpark(x, y, z, Math.cos(a) * r * k, u * k, Math.sin(a) * r * k, odd ? c2 : c, odd ? c : c2, tx, life * (0.85 + (j % 3) * 0.1), fall, drag, gl, fl | FXF.hot | FXF.dot | (odd ? FXF.twinkle : 0), addv, minPx, own, j % 3 === 0); }
}
// a ring of n stars that opens flat (on the ground, or around something), at one speed
export function fxRing(x, y, z, n, c, c2, sp, tx, life, o = {}) {
  const fl = o.fl ?? FXF.snap, a0 = Math.random() * 6.28;
  for (let j = 0; j < n; j++) { const a = a0 + (j / n) * 6.2832; fxPut(x, y, z, Math.cos(a) * sp, o.vy ?? 0, Math.sin(a) * sp, j % 2 ? c2 : c, j % 2 ? c : c2, tx, life, o.fall ?? 0, o.drag ?? 2.2, j % 2 ? FXG.dot : o.g ?? FXG.star, fl | FXF.hot | FXF.dot, o.add ?? 0, o.delay ?? 0, o.min ?? 1, o.own ?? null); }
}
// dust kicked up from the ground: low, in two tones, it drags and settles
export function fxDust(x, y, z, n, sp, c, c2, tx = FX_TX, o = {}) {
  for (let j = 0; j < n; j++) { const a = (j / n) * 6.2832 + Math.random() * 0.5, k = sp * (0.5 + Math.random() * 0.7); fxPut(x + Math.cos(a) * 3 * tx, y, z + Math.sin(a) * 3 * tx, Math.cos(a) * k, (0.3 + Math.random() * 0.8) * sp * 0.4, Math.sin(a) * k, j % 2 ? c : c2, c2, tx * (1 + (j % 2)), 0.5 + Math.random() * 0.5, 2.5 * sp * 0.4, 2.5, FXG.dot, (o.fl ?? FXF.snap) | FXF.steps, o.add ?? 0, o.delay ?? 0, o.min ?? 1, o.own ?? null); }
}
// what bursts where something is found or given: a ball of sparks, glowing, in two tones of a colour, with a ring of it if it matters
export function fxPop(at, col, n = 24, sp = 4, ring = false) {
  const c = new T.Color(col).multiplyScalar(1.5), c2 = new T.Color(col).lerp(FX_WHITE, 0.6), o = { add: 1 };
  fxBall(at.x, at.y, at.z, n, c, c2, sp, FX_TX, 0.9, { ...o, fall: 4 }); if (ring) fxRing(at.x, at.y, at.z, Math.round(n * 0.7), c, c2, sp * 1.5, FX_TX, 0.7, o);
}
// birds take off from the roofs and the ground within R of a place, and fly away from it: n of them, their wings beating. Painted, not light
export let FX_BIRD;
export function fxBirds(x, z, R, n, own = null, away = true) {
  if (REDUCED) return 0; let k = 0; const roofs = buildings.filter((b) => b.h && Math.hypot(b.x0 + b.w / 2 - x, b.z0 + b.d / 2 - z) < R);
  for (let j = 0; j < n; j++) {
    const b = roofs.length && j % 3 ? roofs[(j * 7) % roofs.length] : null, a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * R, bx = b ? b.x0 + Math.random() * b.w : x + Math.cos(a) * r, bz = b ? b.z0 + Math.random() * b.d : z + Math.sin(a) * r, by = b ? b.h + 0.4 : Math.max(0, groundAt(bx, bz)) + 0.3;
    const d = Math.hypot(bx - x, bz - z) || 1, ox = away ? (bx - x) / d : Math.cos(a), oz = away ? (bz - z) / d : Math.sin(a), sp = 7 + Math.random() * 6;
    fxPut(bx, by, bz, ox * sp + fxRnd(2), 3.5 + Math.random() * 3, oz * sp + fxRnd(2), FX_BIRD[j % 3], FX_BIRD[j % 3], 0.22, 5 + Math.random() * 2, -0.6, 0.12, FXG.bird, FXF.flap | FXF.hold | FXF.sky, 0, Math.random() * 0.7, 1, own); k++;
  }
  return k;
}

export function init() {
 Object.keys(FX_ROWS).forEach((k, i) => { FXG[k] = i; FX_CELLS.push(FX_ROWS[k].length); });
FXP = { t: 0, head: 0, lo: FX_N, hi: -1, all: false, die: new Float32Array(FX_N), own: new Array(FX_N).fill(null), pts: null, A: null, out: [0, 0, 0], n: 0 };
{
  const W = 8 * FX_CELLS.length, px = new Uint8Array(W * 8 * 4); Object.values(FX_ROWS).forEach((rows, g) => rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "#") px.fill(255, (y * W + g * 8 + x) * 4, (y * W + g * 8 + x) * 4 + 4); })));
  const atlas = new T.DataTexture(px, W, 8); atlas.magFilter = atlas.minFilter = T.NearestFilter; atlas.needsUpdate = true;
  const geo = new T.BufferGeometry(), mk = (n) => new T.BufferAttribute(new Float32Array(FX_N * n), n);
  const A = (FXP.A = { p: mk(3), v: mk(4), c: mk(4), d: mk(4), k: mk(4), g: mk(4) }); A.d.array.fill(-1e6); // born long ago: nothing shows
  geo.setAttribute("position", A.p); geo.setAttribute("aV", A.v); geo.setAttribute("aC", A.c); geo.setAttribute("aD", A.d); geo.setAttribute("aK", A.k); geo.setAttribute("aG", A.g);
  const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { uT: { value: 0 }, uScale: { value: 800 }, uRoof: { value: 0 }, uA: { value: atlas }, uW: { value: W } },
    vertexShader: `attribute vec4 aV, aC, aD, aK, aG; uniform float uT, uScale, uRoof; varying vec3 vC; varying float vAdd, vN; varying vec2 vG;
bool bit(float f, float b) { return mod(floor(f / b), 2.) >= 1.; }
void main() {
  float age = uT - aD.w, u = age / aV.w, f = aK.w; gl_PointSize = 0.; gl_Position = vec4(2., 2., 2., 1.); vC = vec3(0.); vAdd = 0.; vN = 1.; vG = vec2(0.);
  if (age < 0. || u >= 1. || (uRoof > .5 && bit(f, 32.))) return;
  if (bit(f, 1.) && mod(floor(age * 14. + aG.z * 7.), 3.) < 1.) return;
  float k = aK.y; vec3 g = vec3(0., -aK.x, 0.), p = position;
  if (k > .001) p += (aV.xyz - g / k) * (1. - exp(-k * age)) / k + g * age / k; else p += aV.xyz * age + .5 * g * age * age;
  if (bit(f, 16.)) p = floor(p * 16. + .5) / 16.;
  vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
  float s = floor(u * 5.), px = max(aG.w, floor(aK.z * uScale / max(.5, -mv.z) + .5)), n = aG.y, gl = aG.x;
  if (bit(f, 2.)) px = max(1., floor(px * (1. - u) + .999));
  if (bit(f, 128.) && u > .7) { gl = 0.; n = 1.; }
  if (bit(f, 8.) && mod(floor(age * 7. + aG.z * 5.), 2.) < 1.) gl += 1.;
  gl_PointSize = min(160., px * n);
  vec3 c = s < 2. ? aC.rgb : s < 3. ? mix(aC.rgb, aD.rgb, .5) : aD.rgb;
  if (bit(f, 64.)) c = aC.rgb; else { if (s < 1. && bit(f, 4.)) c = mix(c, vec3(1.), .8); if (s > 3.) c *= .55; }
  vC = c; vAdd = aC.w; vG = vec2(gl * 8., 0.); vN = n;
}`,
    fragmentShader: `uniform sampler2D uA; uniform float uW; varying vec3 vC; varying float vAdd, vN; varying vec2 vG;
void main() {
  vec2 cell = min(floor(gl_PointCoord * vN), vN - 1.);
  if (texture2D(uA, (vG + cell + .5) / vec2(uW, 8.)).r < .5) discard;
  gl_FragColor = vec4(vC, 1. - vAdd);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const pts = (FXP.pts = new T.Points(geo, mat)); pts.frustumCulled = false; pts.raycast = () => { /* the pointer goes through */ }; pts.renderOrder = 9; pts.visible = false; add(pts);
}
FX_SZ = new T.Vector2();
FXP.until = 0;
FX_WHITE = new T.Color("#ffffff");
FX_GOLD = new T.Color("#f5d76e");
FX_GOLD2 = new T.Color("#7a5400");
FX_EMBER = new T.Color("#e8622a");
FX_SMOKE = new T.Color("#3a3a44");
// birds take off from the roofs and the ground within R of a place, and fly away from it: n of them, their wings beating. Painted, not light
FX_BIRD = [new T.Color("#f3f0e7"), new T.Color("#2b2b35"), new T.Color("#8d8d98")];
}
