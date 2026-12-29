import { T } from "../engine/boot.js";
import { HASH, MAT, S, UNIT, add, scene, simT } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { player } from "../actors/people.js";
import { AUDIO, gainFor } from "../sound/audio.js";

/* ---------- foliage answers when you walk through it (Léo, 26/12: « une animation quand on touche les feuilles de l'arbre ») ----------
   Every kind of tree and the bushes: firs, larches, oaks, maples, blossom, apple trees, willows, birches. Nothing changes in what blocks you: the
   trunk and the tree's body, as before (13-zz-trees.js); you still walk through the ends of the boughs and the lobes, and now they answer:
   - the leaves within FOLIAGE.reach of where you touch shake for FOLIAGE.fade seconds (two points of the grain at most, the grid's own step);
   - a few leaves (or needles) of the bough's own colour fall from there: three as you enter it, one more every third of a second you keep moving in it;
   - a soft rustle, one of four real takes (sons/README.md), as near as your own steps.
   WHAT IT COSTS, WHATEVER THE NUMBER OF TREES. The trees stay the merged squares they are: nothing is added to them. Their foliage boxes are noted
   once, as they are built (foliageBox, called by treeClose), in a grid of 4 m; each frame only the boxes of the square you stand in are read (a few
   tens). The shake is done by the card: the world's material learns two places and a strength (uFoliage), and moves the vertices that carry a
   foliage tile (nsFam, 13-nature-surfaces.js) near them; with nothing touched it is two compares per vertex. The falling leaves are one mesh of
   24 instances for the whole land. Standing still in a tree does nothing. #foliagecheck: numbers in body[data-foliage]. */
let FOLIAGE;
// a foliage box of a tree, as it is built: [x0, y0, z0, x1, y1, z1, colour, needles], in every square of the grid it reaches (your own half-width added)
export function foliageBox(x, y, z, w, h, d, hex, needle) {
   const b = [x, y, z, x + w, y + h, z + d, hex, needle], C = FOLIAGE.cell; FOLIAGE.n++;
  for (let i = Math.floor((x - 0.3) / C); i <= Math.floor((x + w + 0.3) / C); i++) for (let j = Math.floor((z - 0.3) / C); j <= Math.floor((z + d + 0.3) / C); j++) { const k = i * 4096 + j, a = FOLIAGE.grid.get(k); if (a) a.push(b); else FOLIAGE.grid.set(k, [b]); }
}
// the takes' mean levels (tools/loud.sh)
const FOLIAGE_MEAN = { leaf_1: -28, leaf_2: -30.4, leaf_3: -28.3, leaf_4: -33 };

export function init() {
/* ---------- foliage answers when you walk through it (Léo, 26/12: « une animation quand on touche les feuilles de l'arbre ») ----------
   Every kind of tree and the bushes: firs, larches, oaks, maples, blossom, apple trees, willows, birches. Nothing changes in what blocks you: the
   trunk and the tree's body, as before (13-zz-trees.js); you still walk through the ends of the boughs and the lobes, and now they answer:
   - the leaves within FOLIAGE.reach of where you touch shake for FOLIAGE.fade seconds (two points of the grain at most, the grid's own step);
   - a few leaves (or needles) of the bough's own colour fall from there: three as you enter it, one more every third of a second you keep moving in it;
   - a soft rustle, one of four real takes (sons/README.md), as near as your own steps.
   WHAT IT COSTS, WHATEVER THE NUMBER OF TREES. The trees stay the merged squares they are: nothing is added to them. Their foliage boxes are noted
   once, as they are built (foliageBox, called by treeClose), in a grid of 4 m; each frame only the boxes of the square you stand in are read (a few
   tens). The shake is done by the card: the world's material learns two places and a strength (uFoliage), and moves the vertices that carry a
   foliage tile (nsFam, 13-nature-surfaces.js) near them; with nothing touched it is two compares per vertex. The falling leaves are one mesh of
   24 instances for the whole land. Standing still in a tree does nothing. #foliagecheck: numbers in body[data-foliage]. */
FOLIAGE = { cell: 4, reach: 1.2, fade: 0.7, amp: 0.0625, grid: new Map(), n: 0, slot: 0, in: new Set(), now: new Set(), at: -1, next: 0, sndAt: -1, last: new T.Vector3(), ready: false, mesh: null, live: [], stat: { touch: 0, snd: 0, leaf: 0 },
  u: { uFoliage: { value: [new T.Vector4(0, -999, 0, 0), new T.Vector4(0, -999, 0, 0)] }, uFoliageT: { value: 0 } } };
{
  const R = FOLIAGE, U = R.u.uFoliage.value, tmp = new T.Vector3(), dummy = new T.Object3D(), col = new T.Color(), ZERO = new T.Matrix4().makeScale(0, 0, 0);
  // the card's part: the world's material is the nature's own (natPatch): its hook runs first, ours adds the shake to what it wrote
  const acc = Object.getOwnPropertyDescriptor(MAT, "onBeforeCompile");
  if (acc?.get) {
    const hook = (s, r) => {
      acc.get()(s, r); if (!s.vertexShader.includes("vNsF = nsFam;") || s.vertexShader.includes("uFoliage")) return; Object.assign(s.uniforms, R.u);
      // (each half-metre of foliage moves as one: the boxes keep their shape)
      s.vertexShader = "uniform vec4 uFoliage[2]; uniform float uFoliageT;\n" + s.vertexShader.replace("vNsF = nsFam;", `vNsF = nsFam;
      if (nsFam > 10.5 && nsFam < 12.5 && uFoliage[0].w + uFoliage[1].w > 0.0) { vec3 rw = (modelMatrix * vec4(transformed, 1.0)).xyz, rc = floor(rw * 2.0);
        for (int i = 0; i < 2; i++) { vec3 rd = rw - uFoliage[i].xyz; float rk = uFoliage[i].w * max(0.0, 1.0 - dot(rd, rd) / ${(R.reach * R.reach).toFixed(4)});
          transformed += rk * ${R.amp.toFixed(4)} * vec3(sin(uFoliageT * 34.0 + rc.y * 1.7 + rc.z), 0.4 * sin(uFoliageT * 29.0 + rc.x * 2.3), sin(uFoliageT * 31.0 + rc.x * 1.3 + rc.y)); } }`);
    };
    Object.defineProperty(MAT, "onBeforeCompile", { configurable: true, get: () => hook, set: acc.set });
    const key0 = MAT.customProgramCacheKey; MAT.customProgramCacheKey = () => key0.call(MAT) + "foliage"; MAT.needsUpdate = true;
  }
  // a leaf let go from p: it flutters down for 1.6 s
  function leaf(p, hex, needle, k) {
    if (!R.mesh) { R.mesh = new T.InstancedMesh(UNIT, new T.MeshLambertMaterial(), 24); R.mesh.frustumCulled = false; R.mesh.raycast = () => { /* the pointer goes through */ }; for (let i = 0; i < 24; i++) { R.mesh.setMatrixAt(i, ZERO); R.mesh.setColorAt(i, col.set("#ffffff")); } add(R.mesh); }
    const i = R.stat.leaf++ % 24, a = k * 2.4 + simT * 7; R.live[i] = { t0: simT, x: p.x + Math.cos(a) * 0.3, y: p.y + 0.2 * Math.sin(a * 1.7), z: p.z + Math.sin(a) * 0.3, a, needle };
    R.mesh.setColorAt(i, col.set(hex).multiplyScalar(0.9 + 0.2 * ((k * 7) % 3) / 2)); R.mesh.instanceColor.needsUpdate = true;
  }
  function tick() {
    if (!R.ready) { try { void player.position; void simT; void S.tp; R.ready = true; } catch { return; } }
    if (simT === R.at) return; const dt = Math.min(0.1, Math.max(0, simT - R.at)); R.at = simT; R.u.uFoliageT.value = simT;
    for (const v of U) v.w = Math.max(0, v.w - dt / R.fade);
    if (R.mesh) { let any = false; for (let i = 0; i < 24; i++) { const L = R.live[i]; if (!L) continue; const age = simT - L.t0; if (age > 1.6) { R.live[i] = null; R.mesh.setMatrixAt(i, ZERO); any = true; continue; }
      const s = Math.min(1, (1.6 - age) / 0.3); dummy.position.set(L.x + Math.sin(age * 5 + L.a) * 0.22, L.y - 0.85 * age - 0.2 * age * age, L.z + Math.cos(age * 4.3 + L.a) * 0.22); dummy.rotation.set(age * 6 + L.a, age * 3, L.a);
      dummy.scale.set((L.needle ? 0.125 : 0.09375) * s, 0.03125, (L.needle ? 0.03125 : 0.0625) * s); dummy.updateMatrix(); R.mesh.setMatrixAt(i, dummy.matrix); any = true; } if (any) R.mesh.instanceMatrix.needsUpdate = true; }
    const p = player.position, sp = p.distanceTo(R.last) / Math.max(dt, 1e-3); R.last.copy(p); R.now.clear();
    if (S.tp || S.room || S.intro || dt === 0) { R.in.clear(); return; }
    const a = R.grid.get(Math.floor(p.x / R.cell) * 4096 + Math.floor(p.z / R.cell));
    if (a) for (const b of a) {
      if (p.x < b[0] - 0.3 || p.x > b[3] + 0.3 || p.z < b[2] - 0.3 || p.z > b[5] + 0.3 || p.y + 1.8 < b[1] || p.y + 0.2 > b[4]) continue;
      R.now.add(b); const fresh = !R.in.has(b); if (!fresh && sp < 0.5) continue;
      // where you touch it; a place more than a reach from the one that still shakes takes the other of the two
      tmp.set(Math.max(b[0], Math.min(b[3], p.x)), Math.max(b[1], Math.min(b[4], p.y + 1.2)), Math.max(b[2], Math.min(b[5], p.z)));
      if (U[R.slot].w > 0.05 && Math.hypot(U[R.slot].x - tmp.x, U[R.slot].y - tmp.y, U[R.slot].z - tmp.z) > R.reach) R.slot ^= 1;
      U[R.slot].set(tmp.x, tmp.y, tmp.z, 1); R.stat.touch++;
      if (fresh || simT >= R.next) {
        R.next = simT + 0.33; for (let k = 0; k < (fresh ? 3 : 1); k++) leaf(tmp, b[6], b[7], k);
        // -36 dB at the ear, the level of a footstep on grass (72-audio.js): it is heard under the steps, never over a cue; 0.18 s at least between two
        if (simT - R.sndAt > 0.18) { R.sndAt = simT; R.stat.snd++; const name = "leaf_" + (1 + (R.stat.snd % 4)); Object.assign(AUDIO.mean, FOLIAGE_MEAN); snd(name, null, gainFor(name, fresh ? -36 : -40), b[7] ? 1.15 : 1, "fx"); }
      }
    }
    const was = R.in; R.in = R.now; R.now = was;
    if (HASH.includes("foliagecheck")) document.body.dataset.foliage = JSON.stringify({ boxes: R.n, cells: R.grid.size, here: a?.length ?? 0, in: R.in.size, w: [+U[0].w.toFixed(2), +U[1].w.toFixed(2)], ...R.stat, shader: !!acc?.get });
  }
  const before = scene.onBeforeRender; scene.onBeforeRender = function (...a) { before.apply(this, a); tick(); };
}
}
