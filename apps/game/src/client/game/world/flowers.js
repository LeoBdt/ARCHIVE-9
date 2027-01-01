import { pick } from "../engine/boot.js";
import { h2, sh } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { NS_M, set_NS_M } from "../engine/surfaces-nature.js";
import { RL, reliefLift } from "./relief.js";

/* ---------- the flowers of the kingdom ----------
   One set for every flower, from the court's borders to the meadows, the planters, the window boxes and the lamps' baskets: a daisy (two crossed rows of petals
   and a heart), a ball (two tones), a spike (florets that lighten towards the tip). */
// [the shape of its flower, its colours]
export const KINDS = {
  white: ["daisy", ["#f4f1e6", "#fffaf0", "#e8e4f2"]], red: ["ball", ["#c8283a", "#e0453f", "#a81f34"]], gold: ["daisy", ["#f5c93e", "#ffdc6a", "#eab02a"]], orange: ["ball", ["#ee7a2e", "#f79a44", "#d9602a"]],
  blue: ["spike", ["#3f6fd8", "#5f8ff0", "#7fb0ff"]], cream: ["ball", ["#f0dcc0", "#fff0da", "#e6b8a8"]], violet: ["spike", ["#8a5fd8", "#a67ff0", "#6f48c0"]], pink: ["ball", ["#f2a7c3", "#f9c4d8", "#e887ab"]],
};
const GREENS = ["#2f6b34", "#3a7a3a", "#28592e"];
// b: (dx, y, dz, w, h, d, colour), a box centred on (dx, dz) from the stem. leaves: false where a bed of green already hides the stems. s: its size
function shape(b, kind, c, g, h, leaves = true, s = 1) {
  const p = (dx, y, dz, w, hh, d, hex) => b(dx * s, h + y * s, dz * s, w * s, hh * s, d * s, hex);
  if (kind === "spike") { b(0, 0, 0, 0.08 * s, h, 0.08 * s, g); for (let k = 0; k < 4; k++) p((k % 2) * 0.03, k * 0.12 - 0.05, 0, 0.21 - k * 0.04, 0.11, 0.21 - k * 0.04, sh(c, 0.86 + k * 0.1)); if (leaves) b(0.1 * s, 0, 0.05 * s, 0.12 * s, h * 0.6, 0.06 * s, g); return; }
  b(0, 0, 0, 0.07 * s, h, 0.07 * s, g); if (leaves) { b(0.09 * s, h * 0.3, 0.02 * s, 0.14 * s, 0.06 * s, 0.09 * s, g); b(-0.08 * s, h * 0.5, -0.03 * s, 0.12 * s, 0.06 * s, 0.09 * s, g); }
  if (kind === "ball") { p(0, 0, 0, 0.25, 0.17, 0.25, c); p(0, 0.17, 0, 0.15, 0.06, 0.15, sh(c, 1.16)); return; }
  p(0, 0, 0, 0.32, 0.07, 0.13, c); p(0, 0, 0, 0.13, 0.071, 0.32, c); p(0, 0.07, 0, 0.12, 0.05, 0.12, c.startsWith("#f5") || (c.startsWith("#e") && c < "#eb1") ? "#7a4a1e" : "#f0b63a");
}
/** A flower in `v`, foot at (x, 0, z): what the borders of the court are made of. */
export function flower(v, x, z, kind, c, r) { const h = 0.3 + r() * 0.22; shape((dx, y, dz, w, hh, d, hex) => v.box(x + dx - w / 2, y, z + dz - d / 2, w, hh, d, hex, false, 63 & ~8), kind, c, pick(GREENS, r), h); }
/** A flower drawn by `b` (see shape), for what is not laid straight in the world: a house's pot, a window box, a basket. `seed` chooses its tone. */
export function potFlower(b, name, h, seed, s = 1, leaves = true) { const [kind, colours] = KINDS[name]; shape(b, kind, colours[Math.floor(seed * colours.length)], GREENS[Math.floor(seed * 7) % 3], h, leaves, s); }

/* Every plant one walks through: [the drawing, its first corner, the one after its last, where it grows x, z]. What pushes it aside moves it whole (look/wind.js). */
export const PLANTED = [];
export function planted(v, x, z, draw) { const n = () => (v.q.a?.[0].length ?? 0) / 3, from = n(); draw(); PLANTED.push([v, from, n(), x, z]); v.planted = true; }
// the boxes of one plant go up by what its foot does (two cells of the land may not have one height), plain colours, no tile of the grass or of the leaves
function rooted(v, x, y, z, draw) {
  const scope = RL.scope, nature = NS_M; if (scope === null && RL.g && !RL.raw) RL.scope = reliefLift(x, y, z); set_NS_M(null);
  try { planted(v, x, z, () => surfAs(v, false, draw)); } finally { RL.scope = scope; set_NS_M(nature); }
}
/** A flower of the world, its foot at (x, y, z): its tone, its height and its turn come from its place, so it takes no number from whoever scatters it. */
export function bloom(v, x, z, name, y = 0, s = 1) {
  const q = h2(x * 3.1, z * 2.3), h = (0.3 + h2(z * 1.7, x * 4.1) * 0.22) * s, turn = h2(x * 5.3, z) < 0.5 ? -1 : 1;
  rooted(v, x, y, z, () => potFlower((dx, yy, dz, w, hh, d, hex) => v.box(x + dx * turn - w / 2, y + yy, z + dz - d / 2, w, hh, d, hex, false, 63 & ~8), name, h, q, s));
}
/** A sunflower: a stalk with three leaves, a ring of petals in two tones, a dark heart with its seeds. All of a patch look south. */
export function sunflower(v, x, z) {
  const h = 1 + h2(x, z * 3) * 0.25, b = (dx, y, dz, w, hh, d, hex) => v.box(x + dx - w / 2, y, z + dz - d / 2, w, hh, d, hex);
  rooted(v, x, 0, z, () => {
    b(0, 0, 0, 0.08, h, 0.08, "#3f6e36"); b(0.13, h * 0.3, 0.02, 0.24, 0.04, 0.16, "#3a7a3a"); b(-0.13, h * 0.5, 0, 0.24, 0.04, 0.16, "#2f6b34"); b(0.1, h * 0.7, 0.03, 0.18, 0.04, 0.12, "#4a8a3e");
    const y = h + 0.2; b(0, h - 0.06, 0, 0.14, 0.24, 0.06, "#3a7a3a");
    b(0, y - 0.25, 0.05, 0.2, 0.5, 0.05, "#f5d76e"); b(0, y - 0.1, 0.05, 0.5, 0.2, 0.051, "#f5d76e"); b(0, y - 0.18, 0.045, 0.37, 0.36, 0.04, "#eab02a");
    b(0, y - 0.12, 0.085, 0.24, 0.24, 0.04, "#6b4420"); b(0, y - 0.07, 0.11, 0.14, 0.14, 0.02, "#3a2616");
  });
}
/** A water lily on its pad: two rows of petals round a gold heart. */
export function waterLily(v, x, y, z, c = "#f2a7c3") {
  const b = (yy, w, h, d, hex) => v.box(x - w / 2, y + yy, z - d / 2, w, h, d, hex, false, 63 & ~8), nature = NS_M; set_NS_M(null);
  try { surfAs(v, false, () => { b(0.01, 0.42, 0.05, 0.16, sh(c, 0.86)); b(0.01, 0.16, 0.051, 0.42, sh(c, 0.86)); b(0.02, 0.28, 0.09, 0.28, c); b(0.1, 0.2, 0.06, 0.1, sh(c, 1.12)); b(0.1, 0.1, 0.061, 0.2, sh(c, 1.12)); b(0.15, 0.08, 0.05, 0.08, "#f5c93e"); }); } finally { set_NS_M(nature); }
}
