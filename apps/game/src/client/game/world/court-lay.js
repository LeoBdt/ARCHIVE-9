import { SURF, surfMean } from "../engine/surfaces.js";
import { cutOut } from "./archive-plan.js";
import { COBBLE, CX, CZ, GROUND, cellarCut } from "./land.js";
import { fmPatchTile } from "./shapes.js";

/* ---------- what the castle's square is laid and furnished with ---------- */
// The floors, by name. Stone comes in the road's own tones, so that the square is the end of the road and not another place
const floors = () => ({
  yard: ["flag", "#a69e8b"], pale: ["flag", surfMean(COBBLE.heart)], dark: ["cobble", surfMean(COBBLE.frame)], lawn: ["lawn", GROUND[0][2]], setts: ["cobble", surfMean(COBBLE.street)],
});
let FLOOR;
/** Lays the whole square: `at(x, z)` names the floor of a half-metre cell. Cells alike are laid as one piece (at most 8 m, as the lamps' light is worked out near each). */
export function* lay(v, grass, at, stair) {
  const openings = (r) => cutOut(r, stair).flatMap(cellarCut);
  FLOOR = floors(); // (a mean of colours needs the engine up)
  const S = 0.5, nx = (2 * CX) / S, nz = (2 * CZ) / S, cell = new Array(nx * nz), MAX = 8 / S;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (!(i & 31)) yield; cell[i + j * nx] = at(-CX + (i + 0.5) * S, -CZ + (j + 0.5) * S); }
  const kind = cell.slice();
  for (let j = 0; j < nz; j++, yield) for (let i = 0; i < nx; i++) {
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
  for (let x = -CX; x < CX; x += 4, yield) for (let z = -CZ; z < CZ; z += 4) fmPatchTile(x, z, 4, GROUND[0], 2);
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

export const sack = (v, x, z, s = 1) => v.box(x, 0, z, 0.7 * s, 0.6 * s, 0.7 * s, "#c9a66b").box(x + 0.18 * s, 0.6 * s, z + 0.18 * s, 0.34 * s, 0.2 * s, 0.34 * s, "#b89558");
