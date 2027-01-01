import { T, rng } from "./boot.js";
import { GLOW, HASH, MAT, R, Vox, add, cam, h2, hv, scene, sh } from "./three-setup.js";
import { MTILE_IDX } from "./tiles.js";
import { tileShade } from "./surfaces.js";
import { EARTH, GROUND, bush, deco, flora } from "../world/land.js";
import { PASS, far } from "../world/surroundings.js";

/* ---------- nature's surfaces: rock, snow, bark, leaves, needles, earth, the far land, crystals ----------
   The same recipe as the grass (grassMat, 25-land.js): small tiles drawn in code that MULTIPLY the box's own colour, so every box keeps its
   colour and its brightness (each tile's mean is 1: see NS_STAT, hash natstat), mipmaps so it fades to the flat tone far away and never shimmers.
   No UVs and no material more: natOn(mode) … natOff() around the code that builds a family tags its boxes (one byte per vertex, `nsFam`);
   the one shared material (MAT, and GLOW for the crystals) reads the tile from the world position, by the face's own axis: strata stay
   horizontal on every cliff, nothing stretches, tiles line up from one box to the next. A box nobody tagged is drawn as before.
   #natstat: the numbers, in body[data-nat].
   TEXEL SIZES, by the grass's criterion (a texel = 0.25 m = 3.6 drawn pixels at the usual 27 m, on a 720 px window drawn at half size):
   0.25 m for what you walk next to; 1 m for the mountains' big shapes and the snow (seen from the town, 100 m and more: 0.25 × 108 / 27);
   2 m for the land beyond the mountains (200 m and more); 0.125 m for trunks and crystals (0.44 to 0.7 m wide: four texels across at least,
   still 1.8 drawn pixels at 27 m).
   CONTRAST: the grass's own range, 0.75 to 1.22 of the box's colour (its texels in linear light, over their mean: measured here on the grass's
   tile); every tile is inside it, and where two multiply on rock their product is too (0.77 to 1.21). Under the steps between things that must read (path / verge / grass, rock strata, the hover outline). */
const NS_N = 64, NS_Q = 200; // NS_Q: a byte of 200 is × 1 (up to × 1.275)
export const NS_FAM = { rock: 1, snow: 2, bark: 3, leaf: 4, needle: 5, grass: 6, earth: 7, farland: 8, crystal: 9, bark2: 10, leaf3: 11, needle3: 12, bark2h: 13 };
const NS_LAYERS = ["rockSide", "rockTop", "rockBands", "blotch", "snow", "bark", "leaves", "needles", "grass", "earth", "farland", "crystal"];
export const NS_STAT = { layers: {}, verts: {}, tufts: 0, tuftTris: 0, trees: 0 };
let NS_U;
// the tile of a family: [side layer, its texel in metres, top layer, its texel, then the big-shape layer on the side, on top, its texel]
let NS_GLSL_PARS;
let NS_GLSL_FRAG;
// a material learns the tiles. MAT's hook is set by plain assignment later in the page (the weather, 62-wx-fall.js), which would drop ours: so the
// property itself is ours. Whatever anyone assigns to it, before or after, is kept and runs first; the tiles are added after it
function natPatch(mat) {
  let inner = mat.onBeforeCompile;
  const hook = (s, r) => {
    inner?.call(mat, s, r); Object.assign(s.uniforms, NS_U); tileShade(s);
    s.vertexShader = "attribute float nsFam; varying float vNsF; varying float vNsTop; varying vec2 vNsUV;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vNsF = nsFam; { vec3 nsW = (modelMatrix * vec4(transformed, 1.0)).xyz, nsA = abs(normal); vNsTop = step(0.5, nsA.y); vNsUV = nsA.y > 0.5 ? nsW.xz : nsA.x > 0.5 ? nsW.zy : nsW.xy; }`);
    s.fragmentShader = NS_GLSL_PARS + "\n" + s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + NS_GLSL_FRAG);
  };
  Object.defineProperty(mat, "onBeforeCompile", { configurable: true, get: () => hook, set: (f) => { inner = f; } });
  mat.customProgramCacheKey = () => "nat" + String(inner);
  mat.needsUpdate = true;
}
// a crop's tuft (cropMat, 25-land.js): fibres up a stalk, leaves on a cabbage, laid in the tuft's own space so they bend with it; each tuft starts elsewhere in the tile
export function natCrop(s, c, depth) {
  if (depth) return;
  Object.assign(s.uniforms, NS_U);
  s.vertexShader = "varying float vNsF; varying float vNsTop; varying vec2 vNsUV;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vNsF = 1.0; { vec3 nsA = abs(normal); vec2 nsO = floor(fract(instanceMatrix[3].xz * 0.37) * 64.0) * 0.125; vNsTop = step(0.5, nsA.y); vNsUV = (nsA.y > 0.5 ? position.xz : nsA.x > 0.5 ? position.zy : position.xy) + nsO; }`);
  s.fragmentShader = NS_GLSL_PARS + "\n" + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>\n{ vec2 nsX = dFdx(vNsUV), nsY = dFdy(vNsUV); diffuseColor.rgb *= nsT(${c.kind === "cereal" ? 5 : 6}, 0.125, nsX, nsY); }`);
}

/* --- which box is what. natOn(mode) before the code that builds a family, natOff() after: `def` is the family of a box, `hex` the colours that
   are something else (a trunk under leaves, snow on rock), `pick` a rule on the box itself. Nothing to change in the box calls. --- */
export let NS_M = null, NS_HEX = null; const NS_STACK = [];
export function natModes() {
  const F = NS_FAM, set = (list, f, o = {}) => { for (const h of list) o[h] = f; return o; };
  const trunks = ["#5a3a1e", "#4a2f2a", "#5a4a2e", "#4a2f18", "#e9e4d6", "#33333b", "#4a3a2e"], greens = [...GROUND.flat(), "#4a6a3e", "#4a7f3e"];
  return {
    // the mountains: rock, with snow up high, grass on the foothills, pines on the slopes
    rock: { def: F.rock, hex: { ...set(["#e9e9ee", "#d8dce6", "#cfd4de"], F.snow), ...set(greens, F.grass), ...set(["#1f6a45", "#1a5a3a"], F.needle), "#4a2f18": F.bark } },
    stone: { def: F.rock }, crystal: { def: F.crystal },
    tree: { def: F.leaf, hex: set(trunks, F.bark), tuft: "crown" },
    pine: { def: F.needle, hex: set(trunks, F.bark), tuft: "pine" },
    bush: { def: F.leaf, tuft: "bush" },
    dead: { def: F.bark2h, pick: (hex, x, y, z, w, h, d) => (h >= Math.max(w, d) ? F.bark2 : 0) }, straw: { def: F.bark },
    earth: { def: F.earth }, far: { def: F.farland },
    cave: { def: 0, hex: set(["#3f444e", "#454a55", "#4a4f5a", "#50555f"], F.rock) },
    // banks and beds, the islet, the rocks and the crystals of the waterfall
    wild: { def: 0, hex: { ...set(["#5a4a32", "#16324a"], F.earth), ...set(["#4d545f", "#5d6470", "#454a55"], F.rock), ...set(["#7fe0ff", "#c4a0ff"], F.crystal), "#4a7f3e": F.grass } },
    // scatter(): the dark patches under the trees are grass, the boulders rock and their moss grass, the lily pads leaves
    scatter: { def: 0, hex: { ...set(["#7d7d8c", "#6b6b75"], F.rock), "#4a7f3e": F.grass, "#3f8a4a": F.leaf }, pick: (hex, x, y, z, w, h, d) => (h === 0 && w >= 2 && d >= 2 ? F.grass : 0) },
  };
}
export function natOn(mode) {  NS_HEX ??= natModes(); NS_STACK.push(NS_M); NS_M = NS_HEX[mode]; NS_M.n = 0; if (NS_M.tuft && NS_M.tuft !== "bush") NS_STAT.trees++; }
export function natOff() { NS_M = NS_STACK.pop() ?? null; }
/* --- leaf tufts: the only geometry added. Small boxes on the faces of a crown (0.5 to 0.75 m, two or three texels), a skirt under each tier
   of a pine, two sprigs on a bush: the outline of a tree is no longer the outline of its boxes. One merged mesh, no collision, no camera box.
   Budget: see NS_TUFT (measured: tools/natperf.mjs) --- */
const NS_TUFT = { crown: 6, bush: 2, pine: 2 };
let NS_tufts;
let NS_tr;
function natTuft(kind, x, y, z, w, h, d, hex, n) {
  const r = NS_tr, v = NS_tufts, add_ = (...a) => { v.box(...a); NS_STAT.tufts++; };
  if (kind === "pine") { // tier n: a skirt on two facing sides, the other two on the next tier
    const t = Math.min(0.5, w * 0.16), hh = h * 0.45;
    if (n % 2) { add_(x - t, y, z + w * 0.2, t, hh, w * 0.6, hex, false, 62); add_(x + w, y, z + w * 0.2, t, hh, w * 0.6, hex, false, 61); }
    else { add_(x + w * 0.2, y, z - t, w * 0.6, hh, t, hex, false, 47); add_(x + w * 0.2, y, z + d, w * 0.6, hh, t, hex, false, 31); }
    return;
  }
  const big = kind === "crown", k = !big ? NS_TUFT.bush : Math.min(NS_TUFT.crown, Math.max(2, Math.round((w + d) / 1.3)));
  for (let i = 0; i < k; i++) {
    const t = big ? 0.5 + Math.floor(r() * 2) * 0.25 : 0.25 + Math.floor(r() * 2) * 0.125, p = big ? 0.25 + Math.floor(r() * 2) * 0.25 : 0.2, side = Math.floor(r() * 5);
    if (Math.min(w, d) < t * 1.5 || (side < 4 && h < t)) continue;
    const a = r() * ((side < 2 ? d : w) - t), b = side === 4 ? r() * (d - t) : r() * (h - t), c = side === 4 || r() < 0.5 ? hex : sh(hex, 1.07);
    if (side === 0) add_(x + w, y + b, z + a, p, t, t, c, false, 61); else if (side === 1) add_(x - p, y + b, z + a, p, t, t, c, false, 62);
    else if (side === 2) add_(x + a, y + b, z + d, t, t, p, c, false, 31); else if (side === 3) add_(x + a, y + b, z - p, t, t, p, c, false, 47);
    else add_(x + a, y + h, z + b, t, p, t, sh(hex, 1.07), false, 55);
  }
}
/* --- the arrival (88-arrival.js): what grows and lies outside the gate, between the cliffs. An earth verge either side of the way, scree at the
   foot of the walls of the gorge (16 m wide: nothing nearer the way than 4.4 m, nothing taller than 1.1 m: the arrival's camera and the walk stay clear),
   bushes and dry tufts along the forecourt's cliffs. Called once from the south pass's block (45-around.js) --- */
export function natArrival() {

  const r = rng(808), near = (z) => PASS.braz.some((b) => Math.abs(z - b) < 2.2);
  natOn("earth"); for (let z = 208; z < 304; z++) for (const x of [-4, 3]) far.top(x, 0.02, z, 1, 1, EARTH.verge[Math.floor(h2(x, z) * 2)]); natOff();
  natOn("stone");
  // the gorge: one heap every 2.5 m or so on each side, against the wall (x = ±8)
  for (let z = 246; z < 303; z += 1.6 + r() * 1.8) for (const s of [-1, 1]) {
    if (r() < 0.3 || near(z)) continue; const w = 0.7 + r() * 1.1, d = 0.7 + r() * 1.1, h = 0.4 + r() * 0.7, x = s * (8 - r() * 1.6) - (s > 0 ? w : 0), c = ["#5d6470", "#535a66", "#666d78", "#6b5d52"][Math.floor(r() * 4)];
    if (Math.abs(x) < 4.4 || Math.abs(x + w) < 4.4) continue;
    deco.box(x, 0, z, w, h, d, c); if (r() < 0.5) deco.box(x + w * 0.2, h, z + d * 0.2, w * 0.5, h * 0.45, d * 0.5, sh(c, 1.08)); if (r() < 0.6) far.box(x + (s > 0 ? -0.5 : w + 0.1), 0, z + r() * d, 0.4, 0.25, 0.4, sh(c, 0.92));
  }
  // the forecourt's corners, away from the stone heads
  for (const [x, z, w, h] of [[-19.6, 240.6, 2.2, 1.1], [-17.6, 241.8, 1.3, 0.6], [17.4, 240.4, 2.2, 1], [16.4, 242, 1.2, 0.5], [-19.5, 228.5, 1.4, 0.8], [18.2, 226.2, 1.3, 0.7], [-11.5, 242.4, 1.5, 0.7], [10.2, 242.2, 1.6, 0.8]]) deco.box(x, 0, z, w, h, w * 0.8, h2(x, z) < 0.5 ? "#5d6470" : "#666d78");
  natOff();
  for (const [x, z, s] of [[-19.2, 222.4, 1], [-19, 233.6, 1.2], [-18.6, 236.4, 0.8], [17.8, 221.6, 1.1], [17.6, 231.4, 0.9], [17.9, 236.8, 1.2], [-14.2, 242.2, 0.9], [13, 242.3, 1]]) bush(x, z, s, deco, h2(x, z) < 0.6 ? "#2f6b34" : "#3a7a3a");
  for (let i = 0; i < 90; i++) { const z = 214 + r() * 88, far_ = z > 244, x = (r() < 0.5 ? -1 : 1) * (far_ ? 4.4 + r() * 3.2 : 8 + r() * 11.6); if (near(z) || (!far_ && z < 220)) continue; flora.box(x, 0, z, 0.12, 0.2 + r() * 0.3, 0.12, r() < 0.5 ? "#6b9a42" : "#93883a", false, 55); }
}

// Assigned from other files.
export const set_NS_M = (v) => (NS_M = v);
export const set_NS_HEX = (v) => (NS_HEX = v);


export function init() {
NS_U = { uNsTex: { value: null }, uNsK: { value: new Float32Array(NS_LAYERS.length).fill(1) } };
{
  const N = NS_N, W = (n) => ((n % N) + N) % N;
  const draw = {
    grain: (g, r, lv) => { for (let i = 0; i < N * N; i++) g[i] = lv[Math.floor(r() * lv.length)]; },
    // blobs of three tones that tile: two octaves of value noise on a lattice that wraps
    blotch: (g, r, cell, lv) => {
      const lat = (c) => { const n = N / c, a = Array.from({ length: n * n }, r); return (x, y) => { const X = x / c, Y = y / c, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, at = (p, q) => a[(q % n) * n + (p % n)]; return at(i, j) * (1 - fx) * (1 - fy) + at(i + 1, j) * fx * (1 - fy) + at(i, j + 1) * (1 - fx) * fy + at(i + 1, j + 1) * fx * fy; }; };
      const A = lat(cell), B = lat(cell / 2);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = A(x, y) * 0.7 + B(x, y) * 0.3; g[y * N + x] = n < 0.42 ? lv[0] : n < 0.58 ? lv[1] : lv[2]; }
    },
  };
  const P = (g) => (x, y, v) => { g[W(y) * N + W(x)] = v; };
  // every tile: rows go up (y) on a wall, so strata are drawn along x
  const TILES = {
    // strata in broken lines with a lit edge under some, short cracks, chips
    rockSide: (g, r, R, p) => {
      draw.grain(g, r, [0.94, 1, 1.06]);
      for (let y = 1; y < N - 2; y += 3 + R(3)) for (let x = R(8); x < N;) { const len = 4 + R(12), lit = r() < 0.5; for (let k = 0; k < len; k++) { p(x + k, y, 0.83); if (lit) p(x + k, y - 1, 1.09); } x += len + 2 + R(6); }
      for (let i = 0; i < 9; i++) { let x = R(N); const y = R(N), len = 4 + R(7); for (let k = 0; k < len; k++) { p(x, y - k, 0.83); if (r() < 0.35) x += r() < 0.5 ? -1 : 1; } }
      for (let i = 0; i < 46; i++) { const x = R(N), y = R(N); p(x, y, 1.09); if (r() < 0.4) p(x + 1, y, 1.09); }
    },
    // scree: pebbles with their shadow, dark specks
    rockTop: (g, r, R, p) => {
      draw.grain(g, r, [0.94, 1, 1.06]);
      for (let i = 0; i < 70; i++) { const x = R(N), y = R(N), w = 2 + R(2); for (let k = 0; k < w; k++) { p(x + k, y, 1.14); p(x + k, y + 1, 1.14); p(x + k, y - 1, 0.84); } }
      for (let i = 0; i < 40; i++) p(R(N), R(N), 0.86);
    },
    // the big shapes of a cliff, a texel a metre: beds of 2 to 5 m, shifted by a metre along a few faults, long cracks
    rockBands: (g, r, R, p) => {
      const band = [], off = []; let last = -1;
      while (band.length < N) { let v; do v = R(5); while (v === last); last = v; for (let k = 2 + R(4); k > 0 && band.length < N; k--) band.push([0.91, 0.955, 1, 1.045, 1.09][v]); }
      while (off.length < N) { const o = R(2); for (let k = 6 + R(9); k > 0 && off.length < N; k--) off.push(o); }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y * N + x] = band[W(y - off[x])];
      for (let i = 0; i < 7; i++) { let x = R(N); const y = R(N), len = 6 + R(11); for (let k = 0; k < len; k++) { p(x, y - k, 0.9); if (r() < 0.3) x += r() < 0.5 ? -1 : 1; } }
    },
    blotch: (g, r, R, p) => { draw.blotch(g, r, 8, [0.95, 1, 1.05]); for (let i = 0; i < 30; i++) p(R(N), R(N), r() < 0.5 ? 0.93 : 1.06); },
    // drifts and their shadow, a few sparkles
    snow: (g, r, R, p) => {
      draw.blotch(g, r, 8, [0.96, 1, 1.03]);
      for (let i = 0; i < 40; i++) { const x = R(N), y = R(N), len = 2 + R(4); for (let k = 0; k < len; k++) p(x + k, y, 0.88); }
      for (let i = 0; i < 30; i++) p(R(N), R(N), 1.07);
    },
    // ridges that run up the trunk, cut by short gaps, a few knots
    bark: (g, r, R, p) => {
      for (let x = 0; x < N; x++) for (let y = -R(6); y < N;) { const len = 5 + R(9), v = [0.88, 0.97, 1.03, 1.12][R(4)]; for (let k = 0; k < len - 1; k++) if (y + k >= 0 && y + k < N) p(x, y + k, v); if (y + len - 1 >= 0 && y + len - 1 < N) p(x, y + len - 1, 0.8); y += len; }
      for (let i = 0; i < 5; i++) { const x = R(N), y = R(N); p(x, y, 0.84); p(x + 1, y, 0.84); p(x, y - 1, 0.84); p(x + 1, y - 1, 0.84); p(x, y + 1, 1.1); p(x + 1, y + 1, 1.1); }
    },
    // clumps of leaves, one per metre: a lit top, a body, the dark under it; a clump in seven is missing (a hole in the crown)
    leaves: (g, r, R, p) => {
      draw.grain(g, r, [0.84, 0.88, 0.92]);
      for (let gy = 0; gy < 16; gy++) for (let gx = 0; gx < 16; gx++) {
        // no two clumps alike (width, lean, height), or a crown reads as a brick wall
        const x = gx * 4 + R(4), y = gy * 4 + R(3), w = 3 + R(2), o = R(2); if (r() < 0.14) { p(x + 1, y + 1, 0.79); p(x + 2, y + 1, 0.79); continue; }
        p(x + 1 + o, y + 2, 1.15); if (w > 3 || r() < 0.5) p(x + 2 + o, y + 2, 1.15); for (let k = 0; k < w; k++) p(x + k, y + 1, 1.08); p(x + 1, y, 0.98); p(x + 2, y, 0.98); if (w > 3) p(x + 3, y, 0.98); p(x + 1, y - 1, 0.79); p(x + 2, y - 1, 0.79);
      }
    },
    // tiers of needles, one per metre: lit on top, a fringe of tips with dark gaps at the bottom
    needles: (g, r, R, p) => {
      for (let t = 0; t < 16; t++) { const ph = R(3); for (let x = 0; x < N; x++) { p(x, t * 4, (x + ph) % 3 === 0 ? 0.77 : r() < 0.25 ? 0.86 : 0.95); p(x, t * 4 + 1, r() < 0.2 ? 0.98 : 0.9); p(x, t * 4 + 2, 1.05); p(x, t * 4 + 3, (x + ph + 1) % 3 === 0 ? 1.2 : 1.12); } }
    },
    // the grass's own tile (grassMat, same seed, same order: it carries on without a seam where the foothills meet the meadow)
    grass: (g) => {
      const r3 = rng(77), lin = (n) => ((n / 255 + 0.055) / 1.055) ** 2.4;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) g[(N - 1 - j) * N + i] = lin(228 + Math.floor(r3() * 3) * 7);
      for (let k = 0; k < 330; k++) { const v = lin(r3() < 0.55 ? 206 : 255), x = Math.floor(r3() * 64), y = Math.floor(r3() * 63); g[(N - 1 - y) * N + x] = v; g[(N - 2 - y) * N + x] = v; }
    },
    // packed earth: grain, pebbles with their shadow, dark specks
    earth: (g, r, R, p) => {
      draw.grain(g, r, [0.94, 1, 1.06]);
      for (let i = 0; i < 46; i++) { const x = R(N), y = R(N), w = 1 + R(2); for (let k = 0; k < w; k++) { p(x + k, y, 1.18); p(x + k, y - 1, 0.8); } }
      for (let i = 0; i < 50; i++) p(R(N), R(N), 0.84);
    },
    // meadows seen from very far: blobs of 16 m, darker dots. It multiplies the grass's tile (you also walk on this land, outside the gate), so it is kept faint
    farland: (g, r, R, p) => { draw.blotch(g, r, 8, [0.95, 1, 1.05]); for (let i = 0; i < 60; i++) { const x = R(N), y = R(N); p(x, y, 0.9); p(x + 1, y, 0.9); p(x, y + 1, 0.93); p(x + 1, y + 1, 0.93); } },
    // facets: bands across the diagonal, a bright edge every 2 m
    crystal: (g) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y * N + x] = W(x - y) % 16 === 0 ? 1.22 : [1.2, 1.2, 1.05, 1, 0.92, 0.84, 0.92, 1][(x + y) % 8]; },
  };
  const data = new Uint8Array(N * N * 4 * NS_LAYERS.length);
  NS_LAYERS.forEach((name, l) => {
    const g = new Float32Array(N * N).fill(1), r = rng(4100 + l * 37), R = (n) => Math.floor(r() * n);
    TILES[name](g, r, R, P(g));
    let m = 0, lo = 9, hi = 0, qm = 0; for (const v of g) m += v / g.length;
    for (let i = 0; i < g.length; i++) { const b = Math.min(255, Math.round((g[i] / m) * NS_Q)); data[(l * N * N + i) * 4] = data[(l * N * N + i) * 4 + 1] = data[(l * N * N + i) * 4 + 2] = b; data[(l * N * N + i) * 4 + 3] = 255; qm += b / NS_Q / g.length; lo = Math.min(lo, b / NS_Q); hi = Math.max(hi, b / NS_Q); }
    // what is left of the mean after rounding to bytes is given back in the shader: the tile's mean is 1
    NS_U.uNsK.value[l] = 255 / NS_Q / qm; NS_STAT.layers[name] = { min: +(lo / qm).toFixed(3), max: +(hi / qm).toFixed(3), mean: +qm.toFixed(4), comp: +(1 / qm).toFixed(4) };
  });
  const t = new T.DataArrayTexture(data, N, N, NS_LAYERS.length); t.format = T.RGBAFormat; t.type = T.UnsignedByteType; t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; NS_U.uNsTex.value = t;
}
// the tile of a family: [side layer, its texel in metres, top layer, its texel, then the big-shape layer on the side, on top, its texel]
NS_GLSL_PARS = `uniform mediump sampler2DArray uNsTex; uniform float uNsK[${NS_LAYERS.length}]; varying float vNsF; varying float vNsTop; varying vec2 vNsUV;
// seen from far (the chart's view from 520 m, Pixels ×1: a 0.25 m texel is 0.6 pixel) the mipmaps still let half the grain through, as lines
// of noise that crawl: a layer whose texel is under 1.5 screen pixels fades to its mean (1), gone under 0.75. Above 1.5 nothing changes
// (the smallest texel of the usual view, bark at 27 m with Pixels ×2, is 1.8)
vec3 nsT(int l, float texel, vec2 gx, vec2 gy) { float s = 1.0 / (${NS_N}.0 * texel), px = texel / max(max(length(gx), length(gy)), 1e-6); return mix(vec3(1.0), textureGrad(uNsTex, vec3(vNsUV * s, float(l)), gx * s, gy * s).rgb * uNsK[l], smoothstep(0.75, 1.5, px)); }`;
NS_GLSL_FRAG = `{ vec2 nsX = dFdx(vNsUV), nsY = dFdy(vNsUV);
  if (vNsF > 0.5) { int f = int(vNsF + 0.5); bool top = vNsTop > 0.5; vec3 k = vec3(1.0);
    // rock, grass and earth: the tiles chosen on the choice page (11-tiles.js), 16 points a metre, each bed and slab its own tone. The rock keeps its
    // big beds of a metre under them: from the town the mountains are 100 m away and more, where the fine tile has faded
    if (f == 1) k = top ? tile(${MTILE_IDX.rtop3}, vNsUV, nsX, nsY) * nsT(3, 1.0, nsX, nsY) : tile(${MTILE_IDX.rock3}, vNsUV, nsX, nsY) * nsT(2, 1.0, nsX, nsY);
    else if (f == 2) k = nsT(4, 1.0, nsX, nsY);
    else if (f == 3) k = nsT(5, 0.125, nsX, nsY);
    else if (f == 4) k = nsT(6, 0.25, nsX, nsY);
    else if (f == 5) k = top ? nsT(6, 0.25, nsX, nsY) : nsT(7, 0.25, nsX, nsY);
    else if (f == 6) k = vec3(tile(${MTILE_IDX.grass3}, vNsUV, nsX, nsY));
    else if (f == 7) k = vec3(tile(${MTILE_IDX.earth3}, vNsUV, nsX, nsY));
    else if (f == 8) k = tile(${MTILE_IDX.grass3}, vNsUV, nsX, nsY) * nsT(10, 2.0, nsX, nsY);
    else if (f == 9) k = nsT(11, 0.125, nsX, nsY);
    // the trees chosen on the choice page (13-zz-trees.js): bark with its grain up the trunk (10) or along a branch (13), leaves, needles
    else if (f == 10) k = vec3(top ? tile(${MTILE_IDX.bark2}, vNsUV, nsX, nsY) : tile(${MTILE_IDX.bark2}, vNsUV.yx, nsX.yx, nsY.yx));
    else if (f == 11) k = vec3(tile(${MTILE_IDX.leaf3}, vNsUV, nsX, nsY));
    else if (f == 12) k = vec3(tile(${MTILE_IDX.needle3}, vNsUV, nsX, nsY));
    else if (f == 13) k = vec3(tile(${MTILE_IDX.bark2}, vNsUV, nsX, nsY));
    diffuseColor.rgb *= k; } }`;
natPatch(MAT); natPatch(GLOW);
/* --- leaf tufts: the only geometry added. Small boxes on the faces of a crown (0.5 to 0.75 m, two or three texels), a skirt under each tier
   of a pine, two sprigs on a bush: the outline of a tree is no longer the outline of its boxes. One merged mesh, no collision, no camera box.
   Budget: see NS_TUFT (measured: tools/natperf.mjs) --- */
NS_tufts = new Vox();
NS_tr = rng(4242);
{
  const box0 = Vox.prototype.box, build0 = Vox.prototype.build;
  Vox.prototype.box = function (x, y, z, w, h, d, hex, glow, faces) {
    const M = NS_M; if (!M) return box0.call(this, x, y, z, w, h, d, hex, glow, faces);
    const key = glow === true ? "g" : glow || "a", from = (this.q[key]?.[0].length ?? 0) / 3;
    box0.call(this, x, y, z, w, h, d, hex, glow, faces);
    const f = M.hex?.[hex] ?? (M.pick?.(hex, x, y, z, w, h, d) || M.def);
    if (f && (key === "a" || key === "g")) {
      (this.ns ??= []).push(key, from, this.q[key][0].length / 3, f);
      if (M.tuft && this !== NS_tufts && (f === NS_FAM.leaf || f === NS_FAM.needle)) { const m = M; NS_M = { def: f }; natTuft(m.tuft, x, y, z, w, h, d, hex, m.n++); NS_M = m; }
    }
    return this;
  };
  Vox.prototype.build = function (shadow) {
    const g = build0.call(this, shadow);
    if (this.ns) for (const m of g.children) {
      const key = m.userData.key, a = new Uint8Array(m.geometry.attributes.position.count); let any = false;
      for (let i = 0; i < this.ns.length; i += 4) if (this.ns[i] === key) { a.fill(this.ns[i + 3], this.ns[i + 1], this.ns[i + 2]); any = true; const n = Object.keys(NS_FAM)[this.ns[i + 3] - 1]; NS_STAT.verts[n] = (NS_STAT.verts[n] ?? 0) + this.ns[i + 2] - this.ns[i + 1]; }
      if (any) m.geometry.setAttribute("nsFam", new T.BufferAttribute(a, 1));
    }
    // the tufts go up with the trees (deco is the last big build: 47-chronicles-admin.js)
    let last = false; try { last = this === deco; } catch { /* deco isn't made yet */ }
    if (last && NS_tufts.q.a) { NS_STAT.tuftTris = NS_tufts.q.a[0].length / 9; NS_tufts.bx = null; add(NS_tufts.build()); }
    return g;
  };
}
// #natstat: the tiles' numbers, what was tagged, and what one frame costs to draw after 120 frames (draw calls, triangles); natstat=N: after N frames (headless Chrome draws few)
if (HASH.includes("natstat")) { let n = 0; const N = +hv("natstat") || 120, tick = () => { if (++n < N) return requestAnimationFrame(tick); R.info.autoReset = false; R.info.reset(); R.render(scene, cam); const calls = R.info.render.calls, tris = R.info.render.triangles; R.info.autoReset = true; document.body.dataset.nat = JSON.stringify({ calls, tris, ...NS_STAT }); }; requestAnimationFrame(tick); }
}
