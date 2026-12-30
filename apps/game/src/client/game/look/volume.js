import * as T from "three";
import { MAT, scene } from "../engine/three-setup.js";
import { CRYPT, groundAt, underCrypt } from "../world/land.js";
import { CELLAR, PLAN, inCellar } from "../world/archive-plan.js";
import { SEW } from "../world/sewers-hook.js";
import { units } from "../actors/units.js";
import { bodies, movers, player, visitors } from "../actors/people.js";
import { SRC } from "../world/lights.js";
import { FALL_U } from "../world/weather-fall.js";
import { U, on } from "./state.js";

/* ---------- the kingdom in cells of one metre: how open each place is, and what the lamps give it ----------
   Baked once, at load, from the boxes the world remembers. One picture in 3D (RGBA, a byte each), read once per pixel:
   a: how much of the sky and of the room around reaches the cell: the corners, the foot of the walls, the underside of the eaves, a street between houses.
   rgb: the light of EVERY lamp (the game has twelve real ones and gives them to the nearest), walked from cell to cell until something stands in its way:
   it turns round a corner, comes out by a window, stops at a wall. Kept as a square root, over 0..4. */
export const BOX = { x: -200, y: -6, z: -130, w: 400, h: 36, d: 344 }, LAND = { ...BOX };
// (what follows works on BOX: the kingdom's, or for a moment the new sewers', which lie under it and have a picture of their own, made when one first goes down: bakeDeep)
const at = (x, y, z) => x + BOX.w * (y + BOX.h * z); // the texture's own order: x, then y, then z
let tex = null; const stat = {};
function solidCells(root = scene) {
  const { w, h, d } = BOX, A = new Float32Array(w * h * d), moving = new Set([player, ...visitors, ...units, ...[...movers].map((m) => m.o), ...[...bodies].map(([o]) => o)]), M = new T.Vector3(), N = new T.Vector3(); let n = 0;
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { // the ground: full up to where you stand
    const X = BOX.x + x + 0.5, Z = BOX.z + z + 0.5, under = underCrypt(X, Z); if (root !== scene) { for (let y = 0; y < h; y++) A[at(x, y, z)] = SEW.solid(X, BOX.y + y + 0.5, Z) ? 1 : 0; continue; } const g = Math.max(BOX.y, Math.min(BOX.y + h, (under ? CRYPT.y : groundAt(X, Z)))) - BOX.y;
    for (let y = 0; y < h && y < g; y++) A[at(x, y, z)] = Math.min(1, g - y);
    if (under && X < CRYPT.x1) A[at(x, Math.floor(CRYPT.top - BOX.y), z)] = 1; // the crypt's ceiling
  }
  // the archives' cellar: air between its floor and its ceiling, the castle's foundation over it
  if (root === scene && PLAN.cellar) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) if (inCellar(BOX.x + x + 0.5, BOX.z + z + 0.5)) for (let y = 0; y < CELLAR.TOP - BOX.y; y++) { const Y = BOX.y + y; A[at(x, y, z)] = Math.max(0, Math.min(1, 1 - Math.min(Y + 1, CELLAR.TOP) + Math.max(Y, CELLAR.FLOOR))); }
  const visit = (o) => {
    if (moving.has(o) || o.userData.name) return; const bx = o.userData.bx, mesh = bx && o.children.find((m) => m.userData.key === "a" && m.material === MAT);
    if (mesh) { const p = mesh.geometry.attributes.position; o.updateWorldMatrix(true, false); mesh.updateWorldMatrix(false, false);
      for (const b of bx) { if (b[6] !== "a" || b[8] / 3 > p.count) continue; // where the box stands now (the relief may have lifted it): the span of its own corners
        const from = b[7] / 3, to = b[8] / 3; M.set(1e9, 1e9, 1e9); N.set(-1e9, -1e9, -1e9); for (let i = from; i < to; i++) { P.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld); M.min(P); N.max(P); }
        const x0 = M.x - BOX.x, y0 = M.y - BOX.y, z0 = M.z - BOX.z, x1 = N.x - BOX.x, y1 = Math.max(N.y - BOX.y, y0 + (b[4] - b[1]) * (b[9] & 3 ? 0 : 1)), z1 = N.z - BOX.z; n++;
        for (let k = Math.max(0, Math.floor(z0)); k < Math.min(d, Math.ceil(z1)); k++) { const c = Math.min(k + 1, z1) - Math.max(k, z0); for (let j = Math.max(0, Math.floor(y0)); j < Math.min(h, Math.ceil(y1)); j++) { const e = c * (Math.min(j + 1, y1) - Math.max(j, y0)); if (e <= 0) continue; for (let i = Math.max(0, Math.floor(x0)); i < Math.min(w, Math.ceil(x1)); i++) { const q = at(i, j, k); A[q] = Math.min(1, A[q] + e * (Math.min(i + 1, x1) - Math.max(i, x0))); } } }
      } }
    for (const c of o.children) visit(c);
  };
  visit(root); stat.boxes = n; return A;
}
const P = new T.Vector3();
// the mean over a cube of 2r + 1 cells, one axis after the other
function blur(A, r) {
  const { w, h, d } = BOX, N = 2 * r + 1; let S0 = A, B = new Float32Array(A.length);
  for (const [n, step, m, sm, l, sl] of [[w, 1, h, w, d, w * h], [h, w, w, 1, d, w * h], [d, w * h, w, 1, h, w]]) {
    for (let a = 0; a < m; a++) for (let b = 0; b < l; b++) { const o = a * sm + b * sl; let s = 0; for (let i = -r; i <= r; i++) s += S0[o + Math.min(n - 1, Math.max(0, i)) * step]; for (let i = 0; i < n; i++) { B[o + i * step] = s / N; s += S0[o + Math.min(n - 1, i + r + 1) * step] - S0[o + Math.max(0, i - r) * step]; } }
    S0 = B; B = new Float32Array(A.length);
  }
  return S0;
}
// the torches of the crypt are only flames for the game, its light down there is one cold colour: here they light the wall that holds them
function deepTorches() {
  const out = [], col = new T.Color("#ff8a3a");
  scene.traverse((o) => { if (!o.userData.flame) return; const p = o.getWorldPosition(new T.Vector3()); if (p.y < CRYPT.top && underCrypt(p.x, p.z) && !out.some((q) => q.p.distanceTo(p) < 1)) { p.x -= Math.sign(p.x) * 1.2; out.push({ p, col, i: 60, d: 7.5, place: "crypt" }); } }); // (out of the pillar it hangs on)
  stat.torches = out.length; return out;
}
function lampLight(A) {
  const { w, h, d } = BOX, L = new Float32Array(w * h * d * 3), R0 = 13, dist = new Float32Array(w * h * d), seen = new Uint32Array(w * h * d), steps = []; let mark = 0;
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const k = Math.abs(x) + Math.abs(y) + Math.abs(z); if (k === 1 || k === 2) steps.push([x, y, z, k === 1 ? 1 : 1.414]); }
  for (const s of BOX.w === LAND.w ? [...SRC, ...deepTorches()] : SRC.filter((q) => q.place === "sewers")) {
    if ((SEW.live && s.place === "sewers" && BOX.w === LAND.w) || s.place === "cave" || (typeof s.on === "function" && s.place !== "crypt") || (s.room && s.b?.kind === "salon" && !(s.b.litN > 0))) continue;
    const x = Math.floor(s.p.x - BOX.x), y = Math.floor(s.p.y - BOX.y), z = Math.floor(s.p.z - BOX.z); if (x < 1 || y < 1 || z < 1 || x >= w - 1 || y >= h - 1 || z >= d - 1) continue;
    mark++; const reach = Math.min(R0, s.d * 0.95), Bk = Array.from({ length: Math.ceil(reach * 4) + 8 }, () => []), k0 = (s.i / 24) * (s.room ? 0.55 : 1), c = s.col; dist[at(x, y, z)] = 0; seen[at(x, y, z)] = mark; Bk[0].push([x, y, z]);
    for (const row of Bk) for (const [a, b, e] of row) { const i = at(a, b, e), D = dist[i]; if (seen[i] !== mark || D < 0) continue;
      const f = (1 - D / reach) ** 1.5 * (k0 * 1.5) / (1 + D * D * 0.11); L[i * 3] += c.r * f; L[i * 3 + 1] += c.g * f; L[i * 3 + 2] += c.b * f; dist[i] = -D - 1e-3;
      for (const [u, v, t, len] of steps) { const X = a + u, Y = b + v, Z = e + t; if (X < 0 || Y < 0 || Z < 0 || X >= w || Y >= h || Z >= d) continue; const n = at(X, Y, Z), E = D + len; if (E >= reach || A[n] > 0.62) continue; if (seen[n] === mark && (dist[n] < 0 || dist[n] <= E)) continue; seen[n] = mark; dist[n] = E; Bk[Math.floor(E * 4)].push([X, Y, Z]); } }
    stat.lamps = (stat.lamps ?? 0) + 1;
  }
  return L;
}
export function bakeVolume(root = scene) {
  // only a server with that many dossiers has a cellar: the picture then goes down to it
  if (root === scene && PLAN.cellar) { BOX.h += BOX.y + 8; BOX.y = -8; Object.assign(LAND, BOX); }
  const t0 = performance.now(), { w, h, d } = BOX, A = solidCells(root), t1 = performance.now(), near = blur(A, 1), wide = blur(A, 3), t2 = performance.now(), L = lampLight(A), t3 = performance.now(), D = new Uint8Array(w * h * d * 4);
  // a full cell has no light of its own: it takes the mean of the open ones around, so that a wall read from close by is not dark at its skin
  const sum = [0, 1, 2].map((c) => { const q = new Float32Array(w * h * d); for (let i = 0; i < q.length; i++) q[i] = L[i * 3 + c]; return blur(q, 1); }), air = blur(A.map((v) => (v > 0.62 ? 0 : 1)), 1);
  for (let i = 0; i < w * h * d; i++) {
    const o = Math.max(0, near[i] - 0.4) * 0.85 + Math.max(0, wide[i] - 0.45) * 0.9; D[i * 4 + 3] = Math.round(255 * Math.max(0.16, 1 - 1.5 * o));
    for (let c = 0; c < 3; c++) D[i * 4 + c] = Math.min(255, Math.round(Math.sqrt(sum[c][i] / Math.max(0.15, air[i]) / 4) * 255));
  }
  const was = tex; tex = new T.Data3DTexture(D, w, h, d); tex.format = T.RGBAFormat; tex.type = T.UnsignedByteType; tex.minFilter = tex.magFilter = T.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
  if (root !== scene) { const t = tex; tex = was; return t; } was?.dispose(); U.lkVol.value = tex; U.lkVolO.value.set(BOX.x, BOX.y, BOX.z); U.lkVolS.value.set(w, h, d); stat.ms = [t1 - t0, t2 - t1, t3 - t2, performance.now() - t3].map(Math.round); stat.mb = +((w * h * d * 4) / 1048576).toFixed(1); return stat;
}
export const volumeStat = stat;
// the new sewers' own picture: the shaders read it while you are down there, and the kingdom's again as you come up
let deep = null;
export function deepVolume(below) {
  if (below && !deep && SEW.root) { const t = performance.now(), kept = { ...stat }; Object.assign(BOX, SEW.box); deep = bakeVolume(SEW.root); Object.assign(BOX, LAND); Object.assign(stat, kept, { deep: Math.round(performance.now() - t) }); }
  const t = below && deep ? deep : tex, b = t === tex ? LAND : SEW.box; if (U.lkVol.value === t) return;
  U.lkVol.value = t; U.lkVolO.value.set(b.x, b.y, b.z); U.lkVolS.value.set(b.w, b.h, b.d);
}

/* --- how far the bank is, for the water (water.js): four metres in a byte, cells of half a metre, from the picture the weather takes of the world from above --- */
let shore = null;
export function shoreFrame() {
  if (shore || !on("eau") || !FALL_U.uTop.value) return; const { data, width: N } = FALL_U.uTop.value.image, F = new Float32Array(N * N), INF = 99;
  for (let i = 0; i < N * N; i++) F[i] = data[i * 2 + 1] === 1 ? INF : 0;
  const go = (i, j) => { const k = j * N + i; F[k] = Math.min(F[k], F[k - 1] + 1, F[k - N] + 1, F[k - N - 1] + 1.41, F[k - N + 1] + 1.41); }, back = (i, j) => { const k = j * N + i; F[k] = Math.min(F[k], F[k + 1] + 1, F[k + N] + 1, F[k + N + 1] + 1.41, F[k + N - 1] + 1.41); };
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) go(i, j); for (let j = N - 2; j > 0; j--) for (let i = N - 2; i > 0; i--) back(i, j);
  shore = new T.DataTexture(Uint8Array.from(F, (v) => Math.min(255, (v / 8) * 255)), N, N, T.RedFormat, T.UnsignedByteType); shore.minFilter = shore.magFilter = T.LinearFilter; shore.needsUpdate = true; U.lkShore.value = shore;
}
