import * as T from "three";
import { rng } from "../engine/boot.js";

// what is put on at the very end, once every part of the look has read the world as the game built it (index.js)
const last = [];
export const later = (f) => last.push(f);
export function* settle() { for (const f of last.splice(0)) { const work = f(); if (typeof work?.next === "function") yield* work; yield; } }

/* ---------- what every shader of the look shares: one object, the same everywhere, written once a frame (index.js) ---------- */
export const U = {}, FOG_FROM = 24; // metres before the air starts to take anything: you and what you touch stay clear
// the slow noise every shader reads: 64 × 64 random numbers joined smoothly, four texels from one to the next; it closes on itself
function noise() {
  const N = 256, C = 64, r = rng(77031), v = Array.from({ length: C * C }, r), d = new Uint8Array(N * N), ease = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = x >> 2, j = y >> 2, fx = ease((x & 3) / 4), fy = ease((y & 3) / 4), g = (a, b) => v[(b % C) * C + (a % C)]; d[y * N + x] = 255 * (g(i, j) * (1 - fx) * (1 - fy) + g(i + 1, j) * fx * (1 - fy) + g(i, j + 1) * (1 - fx) * fy + g(i + 1, j + 1) * fx * fy); }
  const t = new T.DataTexture(d, N, N, T.RedFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
export function initUniforms() {
  const c = (h) => ({ value: new T.Color(h) }), n = (v) => ({ value: v }), v3 = () => ({ value: new T.Vector3() });
  Object.assign(U, {
    lkT: n(0), lkRes: { value: new T.Vector2(1, 1) }, lkO: v3(), lkX: v3(), lkY: v3(), lkZ: v3(), // the camera: where it is, and what a pixel looks at
    lkSkyZ: c("#2f7fe0"), lkSkyM: c("#6fb8f7"), lkSkyH: c("#cfeaff"), lkSunDir: v3(), lkSunGlow: c("#ffffff"), lkDisc: v3(), lkNight: n(0), lkStars: n(0),
    lkFogC: c("#a9d0f0"), lkFogL: n(420), lkFogMax: n(0.9), lkFogN: n(FOG_FROM), lkMir: n(null), lkMirM: { value: new T.Matrix4() }, lkMirOn: n(0), lkMirR: { value: new T.Vector4(0, 0, 1, 1) }, lkMist: n(0), lkMistY: n(3),
    lkExp: n(1), lkSat: n(1), lkCon: n(0), lkLift: c("#ffffff"), lkGain: c("#ffffff"), lkWhite: n(1),
    lkBounce: c("#000000"), lkGlow: n(1), lkWet: n(0), lkWind: n(1), lkRim: c("#000000"),
    lkNz: n(noise()), lkTl: n(null), lkTlId: n(null), lkTA: n(null), lkTB: n(null), lkLit: n(1), lkVol: n(null), lkVolO: v3(), lkVolS: v3(), lkLampK: n(0), lkAo: n(1), lkShore: n(null), lkRich: n(null), lkVign: n(0.25), lkOut: n(1), lkAbove: n(null), lkTop: n(null), lkMe: v3(), lkMow: n(0),
    lkRm: { value: new T.Vector4() }, lkRmA: c("#000000"), lkRmB: c("#000000"), lkRmK: n(0), // the channel's room you are in: its walls, its two colours, its pattern
  });
}
