import { h2, solid } from "../engine/three-setup.js";
import { MC, MH, MN, MO, WORLD, mIdx, mountAt } from "./land.js";

/* ---------- the south pass's rock, carved as a valley: see 45-zz-pass.js (this part must exist before 25-land.js calls it) ---------- */
// a ledge's height by how many cells (4 m) it stands from the floor: about 65° on average, what the ring's own inner flank does (30 m in 12 m);
// beyond the list the mountain keeps its own height
const PASS_LEDGE = [10, 18, 28, 38, 50, 62, 74], RIM_STEP = 8, PASS_BAYS = [[0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0], [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 0]];
const PASS_Z = [220, 320], passN = (x, z) => h2(Math.floor(x / 4) * 0.37 + 5.1, Math.floor(z / 4) * 0.61 + 9.3);
export function passCarve() {
  const set = (x, z, h) => { const k = mIdx(x, z); if (k >= 0) MH[k] = typeof h === "function" ? h(MH[k]) : h; };
  // the way goes out to the plain, the floor opens into a bay on one side or the other, and on both at the mouth
  for (let z = 304; z < 320; z += 4) for (let x = -8; x < 8; x += 4) set(x + 2, z + 2, 0);
  for (let z = 248; z < 320; z += 4) for (const s of [-1, 1]) { const k = (z - 248) / 4, wide = z >= 312 ? 2 : z >= 304 ? 1 : PASS_BAYS[s > 0 ? 0 : 1][k % 14]; for (let w = 0; w < wide; w++) set(s * (10 + 4 * w), z + 2, 0); }
  // the forecourt's two outer corners are rock again: a court between cliffs, not a box
  for (const s of [-1, 1]) { set(s * 18, 242, 6); set(s * 18, 238, 2 * Math.round(1 + passN(s * 18, 238))); set(s * 14, 242, 2); }
  // ledges: every cell of rock by its distance to the nearest floor cell of the court or the gorge
  const floor = []; for (let z = 212; z < 320; z += 4) for (let x = -28; x < 28; x += 4) if (!mountAt(x + 2, z + 2)) floor.push([x + 2, z + 2]);
  for (let z = PASS_Z[0]; z < PASS_Z[1]; z += 4) for (let x = -76; x < 76; x += 4) {
    const k = mIdx(x + 2, z + 2); if (k < 0 || !MH[k]) continue;
    let d = 1e9; for (const [fx, fz] of floor) d = Math.min(d, Math.hypot(fx - x - 2, fz - z - 2)); d = Math.round(d / 4);
    if (d < 1 || d > PASS_LEDGE.length) continue;
    const cap = PASS_LEDGE[d - 1] + 2 * Math.round(passN(x, z) * 3 - 1.5);
    // near the gate's wall (17 m, faced with stone: 45-around.js) the cliffs keep their height: the wall never stands alone
    MH[k] = z < 228 ? Math.max(MH[k], cap) : Math.min(Math.max(MH[k], cap - 4), cap);
  }
  // the kingdom's side: the two walls of the cut step down to the meadow (they were 14 m all along their 20 m)
  for (const s of [-1, 1]) for (let r = 0; r < 5; r++) { const z = 202 - 4 * r; set(s * 10, z, (h) => Math.max(h > 14 ? h : 0, [16, 12, 8, 6, 4][r])); set(s * 14, z, (h) => Math.max(h > 14 ? h : 0, [20, 16, 12, 8, 6][r])); }
  // the range's outer side: it falls to the plain, RIM_STEP m a cell (63°), instead of ending on a wall
  const out = (i, j) => { if (i < 0 || j < 0 || i >= MN || j >= MN) return true; const x = MO + i * MC + 2, z = MO + j * MC + 2; return Math.hypot(x, z) > 300 && (Math.abs(x) > WORLD || Math.abs(z) > WORLD); };
  const D = new Int16Array(MN * MN).fill(-1); let Q = [];
  for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) if (out(i, j)) { D[i + j * MN] = 0; Q.push(i + j * MN); }
  for (let d = 1; d <= 84 / RIM_STEP && Q.length; d++) {
    const next = [];
    for (const q of Q) { const i = q % MN, j = (q - i) / MN; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= MN || v >= MN || D[u + v * MN] >= 0) continue; D[u + v * MN] = d; next.push(u + v * MN); } }
    for (const q of next) if (MH[q]) { const i = q % MN, j = (q - i) / MN; MH[q] = Math.min(MH[q], 4 + RIM_STEP * (d - 1) + 2 * Math.round(h2(i * 0.37, j * 0.61) * 2)); }
    Q = next;
  }
  // the outside is not a place of the game: nobody walks out by the mouth (the arrival starts inside it)
  solid(-24, 0, 317.6, 48, 8, 0.4);
}
