import * as T from "three";
import { REDUCED } from "../engine/boot.js";
import { Vox, h2, sh, simT, solid, stone } from "../engine/three-setup.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { surfAs } from "../engine/surfaces.js";
import { potFlower, waterLily } from "./flowers.js";

/* ---------- what fills the room under the well (well-room.js) ----------
   Someone keeps this place: a mosaic round the pool, gilded pillars with a lantern each, a painted sky under the vault, shelves of wishes in jars, the
   picture of the star that fell in the well, a spring that runs from under the head to the pool. */
const GOLD = "#d9b04a", GOLD2 = "#b88a34", TEAL = "#2f8088", DEEP = "#1d4f66", WOOD = "#6b4527", WOOD2 = "#543519", WARM = "#ffc565";
const JARS = ["#ffd98a", "#8ff0e0", "#ffb0d4", "#b9c8ff", "#c8f08a"];
/** What stands along the walls comes this far into the room: the camera keeps clear of it. */
export const DEPTH = 0.55;

/** g: { FL, WL, BED, LOW, CZ, R, POOL, oct, roof, lamp(x, y, z, colour, strength, reach) }. Fixed things go in v (lit) and far (small, no shadow). */
export function treasures(v, far, g) {
  const { FL, WL, CZ, POOL, oct } = g, plain = (fn) => surfAs(v, false, fn);
  // the mosaic: two rings of small stones round the pool, a star's eight points between them
  plain(() => {
    for (let i = -26; i < 26; i++) for (let j = -26; j < 26; j++) {
      const x = i / 4 + 0.125, z = CZ + j / 4 + 0.125, o = oct(x, z), a = Math.abs((((Math.atan2(z - CZ, x) / Math.PI) * 4 + 8.5) % 1) - 0.5) * 2; // a: 1 towards a pillar, 0 between two
      const ring = (o > 4.5 && o < 4.76) || (o > 6.05 && o < 6.3), point = o >= 4.76 && o <= 6.05 && a > 0.35 + (o - 4.76) * 0.5; if (!ring && !point) continue; if (Math.abs(x) < 0.9 && z < CZ) continue;
      v.top(i / 4, FL + 0.012, CZ + j / 4, 0.235, 0.235, sh(ring ? (i + j) % 2 ? GOLD : GOLD2 : a > 0.62 + (o - 4.76) * 0.3 ? GOLD : h2(i, j) < 0.5 ? TEAL : DEEP, 0.9 + h2(j, i) * 0.2));
    }
  });
  // a thread of gold on the bank
  plain(() => { for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) { const x = i / 2 + 0.25, z = CZ + j / 2 + 0.25, o = oct(x, z); if (o >= POOL + 0.4 && o < POOL + 0.75 && !(Math.abs(x) < 0.5 && z < CZ)) v.top(x - 0.25, FL + 0.014, z - 0.25, 0.5, 0.5, sh(GOLD, 0.85 + h2(i, j) * 0.2)); } });
  // the pillars: two gilded rings, and a lantern on an arm, over the walk
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) * Math.PI) / 4, x = Math.cos(a) * 7, z = CZ + Math.sin(a) * 7, side = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)), d = side ? -Math.sign(Math.cos(a)) : -Math.sign(Math.sin(a)), lx = x + (side ? d * 0.95 : 0), lz = z + (side ? 0 : d * 0.95), y = FL + 2.75;
    plain(() => {
      for (const h of [0.95, 3.9]) v.box(x - 0.45, FL + h, z - 0.45, 0.9, 0.14, 0.9, GOLD).box(x - 0.43, FL + h + 0.14, z - 0.43, 0.86, 0.05, 0.86, GOLD2);
      v.box(Math.min(x, lx) - 0.04, y + 0.75, Math.min(z, lz) - 0.04, side ? 0.99 : 0.08, 0.08, side ? 0.08 : 0.99, "#2b2b35").box(lx - 0.02, y + 0.5, lz - 0.02, 0.04, 0.27, 0.04, "#2b2b35");
      v.box(lx - 0.2, y + 0.42, lz - 0.2, 0.4, 0.07, 0.4, GOLD2).box(lx - 0.12, y + 0.49, lz - 0.12, 0.24, 0.06, 0.24, GOLD).box(lx - 0.2, y - 0.06, lz - 0.2, 0.4, 0.06, 0.4, GOLD2); for (const [p, q] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) v.box(lx + p * 0.17 - 0.025, y, lz + q * 0.17 - 0.025, 0.05, 0.42, 0.05, GOLD2);
    });
    far.box(lx - 0.13, y + 0.02, lz - 0.13, 0.26, 0.36, 0.26, WARM, true); if (k % 2) g.lamp(lx, y + 0.1, lz, "#ffb45a", 12, 7.5);
  }
  vault(v, far, g); shelves(v, far, g, 1); shelves(v, far, g, -1); picture(v, far, g); green(v, far, g); spring(v, far, g);
  // lilies, at the pool's edge: the coins stay in sight
  for (const [a, d, c] of [[0.5, 2.9, "#f2a7c3"], [0.85, 3.15, "#ffffff"], [2.5, 3, "#ffffff"], [2.9, 2.75, "#f2a7c3"], [3.9, 3.1, "#f2a7c3"], [5.6, 2.95, "#ffe1ec"]]) {
    const x = Math.cos(a) * d, z = CZ + Math.sin(a) * d; plain(() => v.box(x - 0.36, WL + 0.005, z - 0.3, 0.72, 0.03, 0.6, "#3f8a4a").box(x - 0.3, WL + 0.006, z - 0.36, 0.6, 0.031, 0.72, "#367d42")); waterLily(v, x, WL + 0.03, z, c);
  }
}

// the vault, painted: night blue between the ribs, and its stars
function vault(v, far, { oct, roof, CZ, LOW }) {
  surfAs(v, false, () => { for (let x = -6; x < 6; x++) for (let z = CZ - 6; z < CZ + 6; z++) { const o = oct(x + 0.5, z + 0.5); if (o > 6 || Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5 - CZ)) < 1.6) continue; v.box(x + 0.03, roof(o) - 0.02, z + 0.03, 0.94, 0.03, 0.94, sh(["#22376b", "#273f78", "#1d3060"][Math.floor(h2(x, z) * 3)], 1)); } });
  for (let i = 0; i < 90; i++) { const x = (h2(i, 71) - 0.5) * 11.6, z = CZ + (h2(i, 73) - 0.5) * 11.6, o = oct(Math.floor(x) + 0.5, Math.floor(z) + 0.5); if (o > 6 || Math.max(Math.abs(x), Math.abs(z - CZ)) < 1.8) continue; const s = 0.05 + h2(i, 77) * 0.08, y = roof(o) - 0.05; far.box(x - s / 2, y, z - s / 2, s, 0.03, s, i % 5 ? "#ffe9a8" : "#bfe6ff", true); if (i % 6 === 0) far.box(x - s * 1.3, y, z - s / 5, s * 2.6, 0.03, s / 2.5, "#ffe9a8", true).box(x - s / 5, y, z - s * 1.3, s / 2.5, 0.03, s * 2.6, "#ffe9a8", true); }
  // the collar of the shaft
  surfAs(v, false, () => { for (const [x, z, w, d] of [[-1.56, CZ - 1.56, 3.12, 0.1], [-1.56, CZ + 1.46, 3.12, 0.1], [-1.56, CZ - 1.46, 0.1, 2.92], [1.46, CZ - 1.46, 0.1, 2.92]]) v.box(x, LOW - 0.62, z, w, 0.16, d, GOLD); });
}

// against the east and the west walls: three bays of shelves, where each wish that was kept has its place
function shelves(v, far, { FL, CZ, R, lamp }, s) {
  const D = 0.46, x0 = s > 0 ? R - D : -R, face = s > 0 ? R - D : -R + D, z0 = CZ - 2.7, L = 5.1, BAY = L / 3, put = (d, z, w, h, t, y, c, glow) => { const x = s > 0 ? R - d - w : -R + d; return (glow ? far : v).box(x, y, z, w, h, t, c, glow ?? false); };
  surfAs(v, "wood", () => {
    for (let k = 0; k <= 3; k++) v.box(x0, FL, z0 + k * BAY - 0.07, D, 2.95, 0.14, k % 3 ? WOOD : WOOD2);
    for (const y of [0.16, 1.02, 1.88]) v.box(x0 + 0.02, FL + y, z0, D - 0.04, 0.09, L, WOOD); v.box(x0 - (s > 0 ? 0.08 : 0), FL + 2.95, z0 - 0.18, D + 0.08, 0.16, L + 0.36, WOOD2);
  });
  solid(x0, FL, z0 - 0.1, D, 3, L + 0.2);
  surfAs(v, false, () => {
    for (let k = 0; k <= 3; k++) v.box(face - (s > 0 ? 0.02 : 0), FL + 2.7, z0 + k * BAY - 0.09, 0.02, 0.18, 0.18, GOLD);
    for (let r = 0; r < 3; r++) for (let b = 0; b < 3; b++) {
      const y = FL + [0.25, 1.11, 1.97][r], n = 4, w = (BAY - 0.24) / n;
      for (let i = 0; i < n; i++) {
        const z = z0 + b * BAY + 0.12 + i * w, k = h2(r * 7 + i, b * 5 + s * 3 + 40), m = z + w / 2, c = JARS[Math.floor(h2(i + b, r + s * 9) * JARS.length)];
        if (k < 0.42) { const h = 0.22 + h2(i, r + b) * 0.12; put(0.1, m - 0.12, 0.24, 0.04, 0.24, y, "#8a93a0"); put(0.115, m - 0.105, 0.21, h, 0.21, y + 0.04, c, true); put(0.1, m - 0.12, 0.24, 0.04, 0.24, y + 0.04 + h, "#8a93a0"); put(0.15, m - 0.07, 0.14, 0.07, 0.14, y + 0.08 + h, "#a9743a"); } // a wish, in its jar
        else if (k < 0.62) for (let q = 0; q < 5; q++) put(0.06, m - 0.17 + (q % 3) * 0.12 + (q > 2 ? 0.06 : 0), 0.34, 0.1, 0.1, y + (q > 2 ? 0.1 : 0), q % 2 ? "#efe3c0" : "#e2d2a4").box(s > 0 ? R - 0.26 : -R + 0.2, y + (q > 2 ? 0.1 : 0) - 0.002, m - 0.172 + (q % 3) * 0.12 + (q > 2 ? 0.06 : 0), 0.06, 0.106, 0.104, "#b3202f"); // those written on paper, rolled
        else if (k < 0.8) for (let q = 0; q < 4; q++) { const t = 0.055 + h2(q, i + r) * 0.04; put(0.1, m - 0.16 + q * 0.085, 0.26, 0.3 + h2(i, q + b) * 0.12, t, y, ["#8a2a33", "#2f5f8a", "#3f6e4a", "#7a5aa0", "#a9743a"][Math.floor(h2(q + i, b + r) * 5)]); } // books
        else if (k < 0.9) { put(0.1, m - 0.15, 0.28, 0.16, 0.3, y, "#7a4a22"); put(0.1, m - 0.15, 0.28, 0.09, 0.3, y + 0.17, "#8f5a2b"); put(0.09, m - 0.155, 0.3, 0.03, 0.31, y + 0.15, GOLD); put(0.37, m - 0.035, 0.03, 0.09, 0.07, y + 0.11, GOLD); } // a small chest
        else { put(0.14, m - 0.1, 0.2, 0.14, 0.2, y, "#a9603a"); potFlower((dx, yy, dz, ww, hh, dd, hex) => v.box((s > 0 ? R - 0.24 : -R + 0.24) + dx - ww / 2, y + 0.14 + yy, m + dz - dd / 2, ww, hh, dd, hex, false, 63 & ~8), "pink", 0.22, h2(i, b), 0.6); }
      }
    }
  });
  lamp(face - s * 0.5, FL + 1.7, CZ - 0.2, "#ffd9a0", 7, 5);
}

// the picture on the south wall, in small stones: the night a star fell in the well
function picture(v, far, { FL, CZ, R }) {
  const P = 0.2, W = 32, H = 13, x0 = (-W * P) / 2, y0 = FL + 0.85, z = CZ + R - 0.07, star = [9, 10], well = [23, 2];
  const cell = (i, j) => {
    const dx = i - star[0], dy = j - star[1]; if (Math.abs(dx) + Math.abs(dy) < 2 || (dx === 0 && Math.abs(dy) < 3) || (dy === 0 && Math.abs(dx) < 3)) return ["#fff0b0", 1];
    // its way down: an arc of sparks to the well
    const t = (i - star[0]) / (well[0] - star[0]), arc = star[1] + 1.6 * Math.sin(t * Math.PI) - 6.2 * t * t; if (t > 0.1 && t < 1 && Math.abs(j - arc) < 0.75) return [t < 0.55 ? "#ffe08a" : "#ffc24a", (i + j) % 2 ? 1 : 0];
    if (j < 1) return ["#2c5a3c"]; if (Math.abs(i - well[0]) <= 2 && j < 3) return [j === 2 ? "#c2c8d2" : "#8a8f9c"]; if (Math.abs(i - well[0]) === 2 && j < 6) return ["#8a5a34"]; if (Math.abs(i - well[0]) <= 3 - (j - 6) && j >= 6 && j < 8) return ["#b3303c"];
    // the castle, asleep: two towers, a keep, three windows lit
    const keep = [[1, 3, 6], [4, 7, 8], [8, 10, 5], [12, 15, 3], [27, 29, 4]].find(([a, b, h]) => i >= a && i <= b && j <= h && !(j === h && (i - a) % 2)); if (keep) return (i === 2 && j === 4) || (i === 5 && j === 6) || (i === 6 && j === 3) ? ["#ffcf6a", 1] : [(i + j) % 3 ? "#2b3350" : "#323b5c"];
    if (Math.hypot(i - 28, j - 10) < 2.1 && Math.hypot(i - 29.2, j - 10.6) > 1.7) return ["#f3f0dc", 1]; if (h2(i * 3, j * 5) > 0.95) return ["#dfeaff", 1];
    return [["#1f3f7a", "#24488a", "#1a3568", "#2b5596"][Math.floor(h2(i, j) * 2 + j / 7)]];
  };
  surfAs(v, false, () => {
    for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) { const [c, glow] = cell(i, j); (glow ? far : v).box(x0 + i * P, y0 + j * P, z, P - 0.014, P - 0.014, 0.07, glow ? c : sh(c, 0.92 + h2(j, i) * 0.16), !!glow); }
    const w = W * P, h = H * P; for (const y of [y0 - 0.14, y0 + h]) v.box(x0 - 0.14, y, z - 0.05, w + 0.28, 0.14, 0.12, GOLD); for (const x of [x0 - 0.14, x0 + w]) v.box(x, y0, z - 0.05, 0.14, h, 0.12, GOLD2);
  });
  // a stone bench to look at the pool from, a red cushion on each end
  stone(v, -1.5, FL, CZ + R - 1.15, 3, 0.42, 0.6, "#8a8f9c"); solid(-1.5, FL, CZ + R - 1.15, 3, 0.46, 0.6); surfAs(v, "cloth", () => { for (const x of [-1.35, 0.55]) v.box(x, FL + 0.42, CZ + R - 1.08, 0.8, 0.12, 0.46, "#a82a36").box(x + 0.06, FL + 0.54, CZ + R - 1.02, 0.68, 0.04, 0.34, "#c0394a"); });
}

// what grows without a sun: vines in flower under the vault, mushrooms that shine at the foot of the walls
function green(v, far, { FL, CZ, R, oct, roof }) {
  natOn("bush");
  for (let i = 0; i < 46; i++) { const a = h2(i, 4) * 6.28, r = 3.9 + h2(i, 6) * 4.4, x = Math.cos(a) * r, z = CZ + Math.sin(a) * r, o = oct(x, z); if (o > R - 0.5 || (Math.abs(x) > 6.2 && Math.abs(z - CZ) < 3)) continue; const y = roof(oct(Math.floor(x) + 0.5, Math.floor(z) + 0.5)), n = 2 + Math.floor(h2(i, 9) * 5); for (let k = 0; k < n; k++) far.box(x + (h2(i, k) - 0.5) * 0.14 - 0.11, y - (k + 1) * 0.28, z + (h2(k, i) - 0.5) * 0.14 - 0.11, 0.24 - k * 0.02, 0.3, 0.24 - k * 0.02, k % 2 ? "#3f7a4a" : "#4f8f55"); far.box(x - 0.07, y - n * 0.28 - 0.1, z - 0.07, 0.14, 0.1, 0.14, i % 3 ? "#ffc4dc" : "#a8f0e4", true); }
  natOff();
  for (let i = 0; i < 70; i++) { const a = h2(i, 84) * 6.28, d = 7.7 + h2(i, 86) * 0.9, x = Math.cos(a) * d, z = CZ + Math.sin(a) * d, o = oct(Math.floor(x) + 0.5, Math.floor(z) + 0.5); if (o < 7.3 || o >= R || (Math.abs(x) < 3.4 && Math.abs(z - CZ) > 6) || (Math.abs(z - CZ) < 2.9 && Math.abs(x) > 7.9)) continue; const h = 0.1 + h2(i, 88) * 0.26, s = 0.14 + h2(i, 90) * 0.12; far.box(x - 0.035, FL, z - 0.035, 0.07, h, 0.07, "#dfe8e4").box(x - s / 2, FL + h, z - s / 2, s, 0.07, s, i % 4 ? "#5fe8d8" : "#ffa0d4", true).box(x - s / 4, FL + h + 0.07, z - s / 4, s / 2, 0.04, s / 2, i % 4 ? "#b0fff2" : "#ffd0ea", true); }
}

// the spring: out of the plinth of the head, down its step and along the floor to the pool. Its bed; its water: springWater()
const RUN = 0.36;
function spring(v, far, { FL, CZ, R, POOL }) {
  const back = CZ - R - 1, step = CZ - R + 0.4, bank = CZ - POOL;
  surfAs(v, false, () => {
    v.box(-RUN - 0.14, FL + 0.44, back - 0.02, 2 * RUN + 0.28, 0.12, 0.16, GOLD).box(-RUN - 0.14, FL + 0.3, back - 0.02, 0.14, 0.14, 0.12, GOLD2).box(RUN, FL + 0.3, back - 0.02, 0.14, 0.14, 0.12, GOLD2);
    v.top(-RUN, FL + 0.306, back, 2 * RUN, step - back, DEEP).top(-RUN, FL + 0.012, step, 2 * RUN, bank - step, DEEP);
    for (const s of [-1, 1]) for (let z = step, k = 0; z < bank - 0.01; z += 0.25, k++) v.box(s > 0 ? RUN : -RUN - 0.14, FL, z, 0.14, 0.05, 0.24, k % 2 ? GOLD : TEAL);
  });
}
/** The cells of its water, to be drawn with the pool's: [x, y, z, w, d], and the two small falls [x, y0, y1, z, w]. */
export const springWater = ({ FL, WL, CZ, R, POOL }) => ({ flat: [[-RUN, FL + 0.33, CZ - R - 1, 2 * RUN, 1.44], [-RUN, FL + 0.03, CZ - R + 0.44, 2 * RUN, R - POOL - 0.4]], fall: [[-RUN, FL + 0.33, FL + 0.46, CZ - R - 0.9, 2 * RUN], [-RUN, FL + 0.03, FL + 0.33, CZ - R + 0.44, 2 * RUN], [-RUN, WL, FL + 0.03, CZ - POOL + 0.04, 2 * RUN]] });

/* --- what moves: five small lanterns that float on the pool, gold dust that goes up the shaft --- */
const BOATS = 5, DUST = 46, M4 = new T.Matrix4(), P = new T.Vector3(), Q = new T.Quaternion(), E = new T.Euler(), S1 = new T.Vector3();
export function floats(root) {
  const boats = Array.from({ length: BOATS }, () => { const v = new Vox(), far = new Vox(); surfAs(v, false, () => v.box(-0.17, 0, -0.17, 0.34, 0.05, 0.34, "#8a5a34").box(-0.13, 0.33, -0.13, 0.26, 0.03, 0.26, "#b3202f").box(-0.12, 0.05, -0.12, 0.03, 0.28, 0.03, "#5a3a1e").box(0.09, 0.05, 0.09, 0.03, 0.28, 0.03, "#5a3a1e").box(0.09, 0.05, -0.12, 0.03, 0.28, 0.03, "#5a3a1e").box(-0.12, 0.05, 0.09, 0.03, 0.28, 0.03, "#5a3a1e")); far.box(-0.09, 0.05, -0.09, 0.18, 0.26, 0.18, "#ffd58a", true); const o = new T.Group(); o.add(v.build(false), far.build(false)); root.add(o); return o; });
  const dust = new T.InstancedMesh(new T.BoxGeometry(0.035, 0.035, 0.035), new T.MeshBasicMaterial({ color: "#ffe2a0", fog: false }), DUST); dust.frustumCulled = false; dust.raycast = () => { /* the pointer goes through */ }; root.add(dust);
  return ({ WL, CZ }) => {
    const t = REDUCED ? 0 : simT;
    // (on a ring between the plinth and the lilies; one behind the other, they never meet)
    boats.forEach((b, i) => { const a = (i / BOATS) * 6.283 + t * 0.035, d = 2.15 + Math.sin(i * 2.4 + t * 0.11) * 0.16; b.position.set(Math.cos(a) * d, WL - 0.015 + Math.sin(t * 1.3 + i * 1.9) * 0.012, CZ + Math.sin(a) * d); b.rotation.set(Math.sin(t * 1.1 + i) * 0.03, -a + Math.sin(t * 0.3 + i) * 0.4, Math.cos(t * 0.9 + i) * 0.03); });
    for (let i = 0; i < DUST; i++) { const q = (t * (0.025 + h2(i, 2) * 0.03) + h2(i, 1)) % 1, a = h2(i, 4) * 6.28 + q * 3, r = (0.5 + h2(i, 6) * 3) * (1 - q * 0.72), k = Math.sin(Math.PI * q) * (0.6 + 0.4 * Math.sin(t * 3 + i * 1.7)); dust.setMatrixAt(i, M4.compose(P.set(Math.cos(a) * r, WL + 0.2 + q * 7, CZ + Math.sin(a) * r), Q.setFromEuler(E.set(t + i, i, 0)), S1.setScalar(Math.max(0.01, k)))); } dust.instanceMatrix.needsUpdate = true;
  };
}
