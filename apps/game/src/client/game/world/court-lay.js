import { pick, rng } from "../engine/boot.js";
import { solid } from "../engine/three-setup.js";
import { SURF, surfAs, surfMean } from "../engine/surfaces.js";
import { cutOut } from "./archive-plan.js";
import { COBBLE, CX, CZ, GROUND, cellarCut } from "./land.js";
import { MORE } from "./more-hook.js";
import { fmPatchTile } from "./shapes.js";

/* ---------- what the castle's square is laid and furnished with ---------- */
// The floors, by name. Stone comes in the road's own tones, so that the square is the end of the road and not another place
const floors = () => ({
  yard: ["flag", "#a69e8b"], pale: ["flag", surfMean(COBBLE.heart)], dark: ["cobble", surfMean(COBBLE.frame)], lawn: ["lawn", GROUND[0][2]], ...MORE.court?.floors(),
});
let FLOOR;
/** Lays the whole square: `at(x, z)` names the floor of a half-metre cell. Cells alike are laid as one piece (at most 8 m, as the lamps' light is worked out near each). */
export function lay(v, grass, at, stair) {
  const openings = (r) => cutOut(r, stair).flatMap(cellarCut);
  FLOOR = floors(); // (a mean of colours needs the engine up)
  const S = 0.5, nx = (2 * CX) / S, nz = (2 * CZ) / S, cell = new Array(nx * nz), MAX = 8 / S;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) cell[i + j * nx] = at(-CX + (i + 0.5) * S, -CZ + (j + 0.5) * S);
  const kind = cell.slice();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = cell[i + j * nx]; if (!k) continue;
    let w = 1, d = 1; while (w < MAX && i + w < nx && cell[i + w + j * nx] === k) w++;
    const row = (jj) => { for (let a = 0; a < w; a++) if (cell[i + a + jj * nx] !== k) return false; return true; };
    while (d < MAX && j + d < nz && row(j + d)) d++;
    for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) cell[i + a + (j + b) * nx] = null;
    piece(v, grass, openings, k, -CX + i * S, -CZ + j * S, w * S, d * S);
  }
  // one sheet of stone just under: no hole shows where a large piece meets small ones
  SURF.auto = "flag"; for (const r of openings([-CX, -CZ, CX, CZ])) v.top(r[0], -0.04, r[1], r[2] - r[0], r[3] - r[1], FLOOR.yard[1]);
  // each metre of lawn its own green, as in the meadows
  for (let x = -CX; x < CX; x += 4) for (let z = -CZ; z < CZ; z += 4) fmPatchTile(x, z, 4, GROUND[0], 2);
  return (x, z) => kind[Math.floor((x + CX) / S) + Math.floor((z + CZ) / S) * nx];
}
function piece(v, grass, openings, k, x, z, w, d) {
  const [kind, hex] = FLOOR[k];
  for (const [a, b, c, e] of openings([x, z, x + w, z + d])) {
    if (kind === "lawn") { grass.top(a, 0, b, c - a, e - b, hex); continue; }
    SURF.auto = kind; v.top(a, 0, b, c - a, e - b, hex);
  }
}
/** How far a place is from the well's middle, in an octagon's rings. */
export const ring = (x, z) => { const a = Math.abs(x), b = Math.abs(z - 12); return Math.max(a, b, (a + b) * 0.7071); };

// flowers in a rectangle, two in five of the squares of half a metre: a bed, not a carpet. The colours are the ones asked for
export function flowers(v, x, z, w, d, colours, y = 0) {
  const r = rng(Math.round(x * 31 + z * 17) + 900), auto = v.auto; v.auto = false;
  for (let a = 0; a < w * 2; a++) for (let b = 0; b < d * 2; b++) { if (r() < 0.4) continue; const fx = x + a / 2 + r() * 0.25, fz = z + b / 2 + r() * 0.25, h = 0.2 + r() * 0.15; surfAs(v, false, () => v.box(fx, y, fz, 0.1, h, 0.1, "#2f6b34").box(fx - 0.07, y + h, fz - 0.07, 0.24, 0.18, 0.24, pick(colours, r))); }
  v.auto = auto;
}
export const sack = (v, x, z, s = 1) => v.box(x, 0, z, 0.7 * s, 0.6 * s, 0.7 * s, "#c9a66b").box(x + 0.18 * s, 0.6 * s, z + 0.18 * s, 0.34 * s, 0.2 * s, 0.34 * s, "#b89558");
// the hay cart that has always been here, wherever it is put
export function cart(v, x, z) {
  const wood = "#5a3a1e";
  v.box(x, 0.7, z + 0.3, 3.4, 0.5, 1.9, wood).box(x, 1.2, z + 0.3, 0.14, 0.6, 1.9, "#6b4527").box(x + 3.26, 1.2, z + 0.3, 0.14, 0.6, 1.9, "#6b4527").box(x + 0.3, 1.2, z + 0.5, 2.8, 0.5, 1.5, "#d9b84a").box(x + 3.4, 0.8, z + 0.7, 1.8, 0.12, 0.12, wood).box(x + 3.4, 0.8, z + 1.7, 1.8, 0.12, 0.12, wood);
  for (const [a, b] of [[0.4, 0], [2.4, 0], [0.4, 2.2], [2.4, 2.2]]) v.box(x + a, 0, z + b, 0.9, 0.9, 0.2, "#2b2b35"); solid(x, 0, z, 3.4, 1.7, 2.4);
}
