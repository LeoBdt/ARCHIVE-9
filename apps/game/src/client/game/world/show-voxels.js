import { T, rng } from "../engine/boot.js";
import { add } from "../engine/three-setup.js";
import { calm, showMat, through } from "./show-light.js";

/* ---------- cubes for the kingdom's great moments ----------
   flock: cubes thrown, falling, hanging, each told once where it starts and when; the card works out where it is at any time, so a show can be stopped
   at any moment and a whole firework costs one draw and no upload.
   casting: an object of many cubes (the crown, a seal) that gathers cube by cube, and comes apart the same way. Gold, gems, cloth, wax. */
export const FAR = "gl_FragColor.a = min(250000.0 / max(vD * vD, 1e-3), 60000.0);"; // the distance, as the picture keeps it (look/glsl.js)
const cube = () => { const b = new T.BoxGeometry(1, 1, 1), g = new T.InstancedBufferGeometry(); g.index = b.index; for (const k of ["position", "normal", "uv"]) g.setAttribute(k, b.attributes[k]); return g; };
const attrs = (g, cap, sizes) => Object.fromEntries(Object.entries(sizes).map(([k, n]) => { const a = new T.InstancedBufferAttribute(new Float32Array(cap * n), n); g.setAttribute(k, a); return [k, a.array]; }));

/* --- a flock. way: what a cube does --- */
export const WAY = { spark: 0, dust: 1, stay: 2, paper: 3 }; // burns and dies out · a puff that settles · appears, holds, goes · a scrap that turns as it falls
export function flock(cap) {
  const geo = cube(), A = attrs(geo, cap, { iP: 3, iV: 3, iC: 3, iT: 4, iG: 4 }), U = { uT: { value: -1 }, uCalm: { value: 0 } }; let n = 0; geo.instanceCount = 0;
  const m = through(new T.Mesh(geo, showMat({ uniforms: U,
    vertexShader: `attribute vec3 iP, iV, iC; attribute vec4 iT, iG; uniform float uT, uCalm; varying vec3 vC; varying float vD;
void main() { float a = uT - iT.x - iG.y, u = a / iT.y, way = iG.z, s = iT.z; vC = vec3(0.0); vD = 1.0;
  if (a < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float k = max(iT.w, 1e-3), lit = 0.6 + 0.4 * (normal.y * 0.5 + 0.5) + 0.08 * normal.x; vec3 p = iP + iV * (1.0 - exp(-k * a)) / k, sc = vec3(1.0);
  if (way < 0.5) { p.y -= 0.5 * iG.x * a * a; s *= (1.0 - smoothstep(0.45, 1.0, u)) * (iG.y > 0.0 ? 1.0 : 1.0 + 0.5 * exp(-a * 9.0)); float hot = exp(-u * 9.0), end = smoothstep(0.55, 1.0, u); vC = mix(iC * 2.3, vec3(5.0, 4.6, 3.6), hot) * (1.0 - 0.75 * end);
    if (u > 0.6 && uCalm < 0.5 && mod(floor(a * 18.0) + floor(iG.w * 9.0), 3.0) < 1.0) s = 0.0; vC *= 0.85 + 0.15 * lit; }
  else if (way < 1.5) { p.y -= 0.5 * iG.x * a * a; s *= (0.5 + 0.8 * smoothstep(0.0, 0.25, u)) * (1.0 - smoothstep(0.5, 1.0, u)); vC = iC * lit; }
  else if (way < 2.5) { s *= (1.0 + 0.7 * exp(-a * 8.0)) * smoothstep(0.0, 0.05, a) * (1.0 - smoothstep(iT.y - 0.35, iT.y, a)); vC = iC * lit * (1.0 + 2.0 * exp(-a * 5.0)); sc = vec3(1.0, 0.5, 1.0); }
  else { p.y -= iG.x * max(0.0, a - 0.5); p.x += sin(a * 2.1 + iG.w * 40.0) * 0.5 * s * 6.0; p.z += cos(a * 1.7 + iG.w * 23.0) * 0.5 * s * 6.0; float turn = abs(sin(a * (5.0 + 4.0 * iG.w) + iG.w * 20.0)); sc = vec3(1.0, 0.12 + 0.5 * turn, 0.6); s *= 1.0 - smoothstep(0.85, 1.0, u); vC = iC * (0.55 + 0.9 * turn); }
  vec4 v = viewMatrix * vec4(p + position * s * sc, 1.0); vD = length(v.xyz); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 vC; varying float vD; void main() { gl_FragColor = vec4(vC, 1.0); ${FAR} }` })));
  m.visible = false; add(m);
  return { m,
    // at: when it is born, life: how long, drag: what the air takes, fall: m/s² (a scrap: m/s), lag: a cube of its trail, so many seconds behind
    put(x, y, z, vx, vy, vz, col, { at = 0, life = 1, size = 0.2, drag = 0, fall = 0, lag = 0, way = WAY.spark, seed = 0 } = {}) { if (n >= cap) return; A.iP.set([x, y, z], n * 3); A.iV.set([vx, vy, vz], n * 3); A.iC.set([col.r, col.g, col.b], n * 3); A.iT.set([at, life, size, drag], n * 4); A.iG.set([fall, lag, way, seed], n * 4); geo.instanceCount = ++n; },
    // on: between its first cube and its last
    at(t, on = true) { m.visible = on && n > 0; U.uT.value = t; U.uCalm.value = calm() ? 1 : 0; }, count: () => n };
}

/* --- fireworks, all told in advance. kind: peony (a ball in two colours), ring (a ball in a belt), willow (gold that hangs and weeps), eye (my face) --- */
const FACE = ["..########..", ".#........#.", "#..........#", "#..........#", "#..oooooo..#", "#..oooooo..#", "#..........#", "#..........#", ".#........#.", "..########.."];
const TRAIL = 5, LAG = 0.055; // cubes behind each spark, seconds between two
export const FW_RISE = 0.55; // seconds a rocket climbs
export function rocket(F, { at, x, z, top, kind, a, b, face = [0, 1] }, r) {
  const foot = 8, big = kind === "eye" ? 1.5 : 1.25, spark = (vx, vy, vz, col, life, drag, fall, size = big) => { const seed = r(); for (let j = 0; j < TRAIL; j++) F.put(x, top, z, vx, vy, vz, col, { at: at + FW_RISE, life: life * (1 - j * 0.03), size: size * (1 - j * 0.17), drag, fall, lag: j * LAG, seed }); };
  // it climbs: a white head, a tail of gold that falls behind
  for (let j = 0; j < 22; j++) { const u = j / 22, y = foot + (top - foot) * (1 - (1 - u) ** 2); F.put(x + (r() - 0.5) * 0.8, y, z + (r() - 0.5) * 0.8, (r() - 0.5) * 2, -3 - r() * 5, (r() - 0.5) * 2, a, { at: at + u * FW_RISE, life: 0.45 + r() * 0.35, size: 0.5 + u * 0.7, drag: 1, fall: 4, seed: r() }); }
  const N = kind === "ring" ? 46 : 64;
  if (kind === "eye") { FACE.forEach((row, j) => [...row].forEach((c, i) => { if (c === ".") return; const h = (i - 5.5) * 9.5, v = (4.5 - j) * 9.5; spark(h * face[1], v, -h * face[0], c === "o" ? b : a, 2.1, 2.5, 1.2, c === "o" ? 2.2 : 1.7); })); return; }
  for (let i = 0; i < N; i++) {
    const u = 1 - (2 * (i + 0.5)) / N, w = Math.sqrt(1 - u * u), g = i * 2.39996, inner = i % 3 === 0, v = (kind === "willow" ? 62 : 84) * (inner ? 0.5 : 1) * (0.94 + r() * 0.12);
    spark(Math.cos(g) * w * v, u * v + (kind === "willow" ? 14 : 0), Math.sin(g) * w * v, inner ? b : a, kind === "willow" ? 2.3 : 1.55, kind === "willow" ? 2.6 : 2.3, kind === "willow" ? 15 : 9);
  }
  if (kind === "ring") for (let i = 0; i < 34; i++) { const g = (i / 34) * 6.2832, v = 128; spark(Math.cos(g) * v, Math.sin(g) * v * 0.32, Math.sin(g) * v * 0.95, b, 1.4, 2.3, 6); }
}
export const rocketCubes = 22 + (64 + 34) * TRAIL; // the most one of them asks for

/* --- a casting: cells = [x, y, z, colour, what it is made of], on a grid of `cell` metres around its own middle --- */
export const STUFF = { gold: 0, gem: 1, cloth: 2, wax: 3 };
export function casting(cells, cell, { far = 30, order = null, seed = 7 } = {}) {
  const geo = cube(), n = cells.length, A = attrs(geo, n, { iP: 3, iC: 3, iS: 4, iF: 3 }), r = rng(seed), c = new T.Color(); geo.instanceCount = n;
  cells.forEach(([x, y, z, col, stuff], i) => {
    c.set(col); A.iP.set([x * cell, y * cell, z * cell], i * 3); A.iC.set([c.r, c.g, c.b], i * 3); A.iS.set([stuff, r(), order ? order(x, y, z) : r(), r()], i * 4);
    const g = r() * 6.2832, d = far * (0.4 + r() * 0.6); A.iF.set([Math.cos(g) * d, (r() - 0.65) * far * 1.2, Math.sin(g) * d], i * 3);
  });
  const U = { uK: { value: 1 }, uOut: { value: 0 }, uTo: { value: new T.Vector3() }, uT: { value: 0 }, uLit: { value: 1 }, uCell: { value: cell }, uSweep: { value: 1 } };
  const m = through(new T.Mesh(geo, showMat({ uniforms: U,
    vertexShader: `attribute vec3 iP, iC, iF; attribute vec4 iS; uniform float uK, uOut, uT, uCell; uniform vec3 uTo; varying vec3 vC, vN, vW; varying vec2 vU; varying float vD, vS, vR, vA;
void main() { float k = clamp((uK * 1.5 - iS.z * 0.5), 0.0, 1.0), o = clamp(uOut * 1.6 - iS.y * 0.6, 0.0, 1.0), e = 1.0 - (1.0 - k) * (1.0 - k) * (1.0 - k); vec3 p = iP; float a = (1.0 - e) * 3.0, s = uCell * smoothstep(0.0, 0.12, k);
  p = mix(iF, p, e); p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz; p = mix(p, uTo, o * o); s *= 1.0 - 0.75 * o; if (o >= 1.0) s = 0.0;
  vec4 w = modelMatrix * vec4(p + position * s, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vC = iC; vU = uv; vS = iS.x; vR = iS.y; vA = max(1.0 - e, o); vec4 v = viewMatrix * w; vD = length(v.xyz); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float uT, uLit, uSweep; varying vec3 vC, vN, vW; varying vec2 vU; varying float vD, vS, vR, vA;
void main() { vec3 n = normalize(vN), v = normalize(cameraPosition - vW), h = reflect(-v, n), c; float top = n.y * 0.5 + 0.5, rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  // each cube has its edge, light above and dark below: it shows from near, and melts away with the distance
  vec2 e2 = min(vU, 1.0 - vU); float fw = fwidth(vU.x) + fwidth(vU.y), edge = (1.0 - smoothstep(0.1, 0.16, min(e2.x, e2.y))) * (1.0 - smoothstep(0.12, 0.35, fw)), bevel = 1.0 + edge * (vU.y > 0.5 ? 0.28 : -0.3);
  if (vS < 0.5) { // gold: what it is turned to shows in it, in steps. The night below, the fire of the beams on its side, and a gleam that goes round
    float g = floor((h.y * 0.5 + 0.5 + (vR - 0.5) * 0.14) * 6.0) / 6.0, side = pow(max(dot(h, normalize(vec3(0.5, 0.35, 0.8))), 0.0), 10.0) + pow(max(dot(h, normalize(vec3(-0.8, 0.5, -0.1))), 0.0), 18.0), turn = pow(max(0.0, cos(atan(n.z, n.x) - uT * 1.3)), 24.0) * uSweep;
    c = vC * (0.30 + 0.95 * g + 0.35 * top) + vec3(2.6, 1.9, 0.9) * side * (0.6 + 0.5 * vR) + vec3(1.5, 1.05, 0.45) * turn * (0.5 + vR) + vC * vec3(1.2, 0.8, 0.3) * max(0.0, -n.y) * 0.9;
  } else if (vS < 1.5) { float tw = 0.5 + 0.5 * sin(uT * 3.0 + vR * 20.0); c = vC * (1.3 + 1.1 * top + 2.2 * rim) + vec3(1.6) * pow(max(dot(h, normalize(vec3(0.3, 0.8, 0.5))), 0.0), 12.0) + vC * tw * 0.7; }
  else if (vS < 2.5) c = vC * (0.34 + 0.55 * top + 0.9 * rim) * (0.86 + 0.28 * vR);
  else { float g = pow(max(dot(h, normalize(vec3(-0.35, 0.85, -0.4))), 0.0), 14.0); c = vC * (0.5 + 0.62 * top) * (0.93 + 0.14 * vR) + vec3(1.0, 0.72, 0.62) * g * 0.45; }
  c = mix(c * bevel * uLit, vec3(4.2, 3.0, 1.2), vA * 0.85); gl_FragColor = vec4(c, 1.0); ${FAR} }` })));
  return { m, u: U, n };
}
