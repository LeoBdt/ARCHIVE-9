import { T } from "../engine/boot.js";
import { S, add, scene } from "../engine/three-setup.js";
import { player } from "../actors/people.js";
import { EMW } from "../emotes/emotes.js";
import { ABOVE } from "./above.js";
import { U, on } from "./state.js";
import { wearAs } from "./wear.js";

/* ---------- tall grass: tufts of five blades standing round you, one draw ----------
   A square of 118 × 118 tufts that follows you like a carpet that never moves: each tuft belongs to a cell of the world, so none slides. The card
   puts it on the ground (heights and greens come from the picture from above), leaves out what is not grass, bends it under the wind and away from
   your legs, and lets it sink into the ground towards the edge. The light on it is the ground's own (its normal looks up), so it melts into it. */
const N = 118, STEP = 0.46, R0 = (N * STEP) / 2; let mesh = null, mown = 0;
export const grassStat = { tufts: N * N, tris: 0 };
export function initGrass() {
  const pos = [], tip = [], idx = [], blades = [[0, 0, 0.0, 1], [0.13, 0.06, 1.2, 0.78], [-0.12, 0.08, 2.3, 0.86], [0.05, -0.13, 0.6, 0.66], [-0.08, -0.1, 1.8, 0.56]];
  for (const [x, z, a, h] of blades) { const c = Math.cos(a), s = Math.sin(a), n = pos.length / 3; // two quads, the upper one half as wide: a blade cut in steps
    for (const [u, v] of [[-0.05, 0], [0.05, 0], [0.05, 0.55], [-0.05, 0.55], [-0.026, 0.55], [0.026, 0.55], [0.026, 1], [-0.026, 1]]) { pos.push(x + u * c, v * h, z + u * s); tip.push(v); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3, n + 4, n + 5, n + 6, n + 4, n + 6, n + 7); }
  const g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute("tip", new T.Float32BufferAttribute(tip, 1)); g.setIndex(idx);
  const at = new Float32Array(N * N * 2); for (let i = 0; i < N * N; i++) { at[i * 2] = i % N; at[i * 2 + 1] = Math.floor(i / N); } g.setAttribute("cell", new T.InstancedBufferAttribute(at, 2)); g.instanceCount = N * N; grassStat.tris = (N * N * idx.length) / 3;
  const m = new T.MeshLambertMaterial({ side: T.DoubleSide });
  wearAs(m, (s, o) => { Object.assign(s.uniforms, U); o.vq = false;
    s.vertexShader = `attribute float tip; attribute vec2 cell; uniform vec3 lkMe; uniform float lkT, lkWind, lkMow; varying vec3 vGr; ${ABOVE}
      float gh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + 1.0), f.x), f.y); }\n` + s.vertexShader.replace("#include <begin_vertex>", `
      vec2 lkC = cell + ${N}.0 * floor((lkMe.xz / ${STEP} - cell) / ${N}.0 + 0.5), lkJ = vec2(gh(lkC + 0.31), gh(lkC.yx + 7.7)), lkB = (lkC + lkJ) * ${STEP}; vec4 lkA = lkAboveAt(lkB); vec2 lkH2 = lkTopAt(lkB); float lkD = distance(lkB, lkMe.xz);
      // meadows are uneven: bald here, knee-high there; nothing on the very edge of a path
      float lkG = step(0.9, lkA.a) * step(0.9, lkAboveAt(lkB + vec2(0.4, 0.0)).a) * step(0.9, lkAboveAt(lkB - vec2(0.4, 0.0)).a) * step(0.9, lkAboveAt(lkB + vec2(0.0, 0.4)).a) * step(0.9, lkAboveAt(lkB - vec2(0.0, 0.4)).a), lkF = gn(lkB * 0.16 + 5.0) * 0.65 + gn(lkB * 0.5) * 0.35;
      lkG *= smoothstep(0.34, 0.6, lkF + lkJ.x * 0.12) * (1.0 - smoothstep(${(R0 * 0.62).toFixed(1)}, ${(R0 - 0.6).toFixed(1)}, lkD)); float lkS = lkG * (0.22 + 0.34 * lkF) * (0.7 + 0.6 * lkJ.y) * smoothstep(lkMow - 1.5, lkMow, lkD), an = lkJ.x * 6.283; vec3 transformed = position; transformed.xz = mat2(cos(an), sin(an), -sin(an), cos(an)) * transformed.xz * (0.75 + 0.5 * lkF); transformed.y *= lkS;
      // the wind goes by in waves; your legs push the blades aside
      float lkW = sin(lkT * 1.7 - dot(lkB, vec2(0.52, 0.19)) + lkJ.x * 1.3) * 0.5 + 0.5; lkW = (0.05 + 0.2 * lkW * lkW + 0.03 * sin(lkT * 7.0 + lkJ.y * 40.0)) * lkWind; vec2 lkL = vec2(0.94, 0.34) * lkW + normalize(lkB - lkMe.xz + 1e-3) * 0.75 * (1.0 - smoothstep(0.25, 0.95, lkD)); transformed.xz += lkL * tip * tip * lkS * 1.5; transformed.y *= 1.0 - 0.45 * min(1.0, dot(lkL, lkL)) * tip;
      transformed += vec3(lkB.x, lkH2.x - 0.02, lkB.y); if (lkS < 0.03) transformed = vec3(0.0, -99.0, 0.0);
      float a0 = gn(lkB * 0.055 + 3.0), b0 = gn(lkB * 0.21 + 9.0); vGr = lkA.rgb * mix(vec3(0.76, 0.98, 1.12), vec3(1.30, 1.06, 0.74), smoothstep(0.22, 0.78, a0 * 0.62 + b0 * 0.38)) * mix(0.74, 1.4, tip) * (0.88 + 0.24 * lkJ.y); vGr.r += 0.05 * tip * lkJ.x;`);
    s.fragmentShader = "varying vec3 vGr;\n" + s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb = vGr;").replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal), nonPerturbedNormal = normal; float faceDirection = 1.0;"); });
  mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.raycast = () => { /* the pointer goes through */ }; mesh.userData.look = true; add(mesh); mesh.visible = false;
}
export const grassMesh = () => mesh;
export function grassFrame() { mesh.visible = on("herbe") && !S.room && !!U.lkAbove.value && !scene.overrideMaterial; U.lkMe.value.copy(player.position); const mow = EMW.on.get(player)?.d.prem ? 5.5 : 0; mown += (mow - mown) * 0.12; U.lkMow.value = mown; } // (a dance floor or an organ's pipes stand on short grass)
