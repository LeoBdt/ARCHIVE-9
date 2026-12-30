import { SEW } from "./sewers-hook.js";
import { HEALTH, TASKS, VERSIONS } from "../data/server-data.js";
import { add, sh } from "../engine/three-setup.js";
import { fmQuiet } from "./shapes.js";
import { CRYPT } from "./land.js";
import { POSTE, P_BRASS, P_IRON, P_IRON2, P_NAIL, P_NOFOOT, P_RIVET, P_SIDES, P_UP, posteVox } from "./stations.js";
import { F, buildings } from "./buildings.js";
import { GY, gyY } from "./graveyard.js";
import { GATE_BOARD } from "./square.js";
import { CELLAR, LEDGERS, LEVERS, TECH, fillVault, vault, set_fillVault } from "./chronicles-crypt.js";
import { KY } from "./keep-rooms.js";
import { RD, rdZ } from "./waiting-room-spell-tower.js";

/* ---------- « postes », third pass (Léo, 28/12): the 7 of stone or painted panel that had nothing of their own, the 15 that had very little ----------
   The well, the graveyard (the yard, the caveau, the gravedigger's corner), the kingdom's panel and its back (the guest book), the crypt's
   levers; the boards of the day, the Crieur's balcony, the Tri's piles, the engine room (the gold, the Mécano's console, who costs most), the
   boiler, the sewers, the register of removals, the chronicles (the frieze, the registers), the crypt's model and cellar, the tapestry, the
   Greffier's desk. Not the Portraitiste's gallery.
   Drawn by hand at 32 points a metre, each in the material of the thing (dressed stone, planks, iron and brass left flat), on what stands
   there: not one box of the game is moved, resized or removed. As for the rest of the « postes » (32-zz-poste.js): a mesh of its own, no
   collision, no userData.bx (the camera and the mouse do not know it), no shadow of its own; what is laid on a face stands 4 mm or more
   off it. What answers the mouse, where it is, the camera's framing and the data are untouched.
   No dice: every tone and every length that varies comes from p3r (a number from a place). The meshes are built inside fmQuiet (three.js
   names what it makes with Math.random, and the tests replay a kingdom drawn from it).
   What a « poste » draws from its data (a barrel per table, a column per hour) is read where the game keeps it, never guessed: 0, few, many.
   #postestat counts it (one mark a box). */
const P3 = { vox: [], boxes: 0, tris: 0 };
const p3r = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + 7.31) * 43758.5453; return s - Math.floor(s); };
const P3_U = 0.03125, P3_ROPE = "#c9a66b", P3_MOSS = ["#3f6e36", "#4a7f3e", "#35603a"], P3_INK = "#16161c";
// a Vox of this lot (never dressed again by the families), and a stretch of boxes in one material ("stone", "wood", "roof"; false: flat)
const p3Vox = (name) => { const v = posteVox(); v.c3 = name; return v; };
const p3m = (v, surf, fn) => { const was = v.surf; v.surf = surf; try { fn(); } finally { v.surf = was; } return v; };
// built and hung: in the world, or on the group it belongs to (a room's furniture that is built again takes it away with it)
function p3Hang(v, parent = null) {
  if (!v.bx) return null;
  return fmQuiet(() => {
    const g = v.build(false); g.userData.poste = v.c3; g.userData.p3 = true;
    P3.boxes += v.bx.length; g.traverse((m) => { if (m.isMesh) P3.tris += m.geometry.attributes.position.count / 3; });
    if (POSTE.keep) for (const q of v.bx) POSTE.marks.push([q[0], q[1], q[2], q[3], q[4], q[5], "p3"]); else { delete g.userData.bx; delete g.userData.vox; }
    if (POSTE.keep) POSTE.hand.set("p3 " + v.c3 + " " + P3.boxes, v); // (#postecheck looks for faces that fight in it)
    if (parent) parent.add(g); else add(g); return g;
  });
}
// a row of stones along x or z: lengths of 0.4 to 0.6 m, a joint of one texel between two, one in three a texel higher, tones around `hex`
function p3Stones(v, X, x, y, z, len, h, dep, hex, seed, faces = 63) {
  for (let a = 0, i = 0; a < len - 0.01; i++) {
    const l = Math.min(len - a, 0.40625 + Math.round(p3r(seed, i) * 6) * P3_U), up = p3r(seed + 3, i) < 0.33 ? P3_U : 0, c = sh(hex, 0.92 + p3r(seed + 5, i) * 0.2), w = Math.max(P3_U, l - P3_U);
    if (X) v.box(x + a, y, z, w, h + up, dep, c, false, faces); else v.box(x, y, z + a, dep, h + up, w, c, false, faces); a += l;
  }
}
// tufts of moss on a standing face (f: 0 +x, 1 -x, 2 +z, 3 -z), n of them between a0 and a1 along it, up to `top`
function p3Moss(v, f, p, a0, a1, y0, top, n, seed) {
  for (let i = 0; i < n; i++) {
    const a = a0 + p3r(seed, i) * (a1 - a0 - 0.3), w = 0.125 + Math.round(p3r(seed + 1, i) * 4) * P3_U, h = 0.0625 + Math.round(p3r(seed + 2, i) * 3) * P3_U, y = y0 + p3r(seed + 4, i) * (top - y0 - h), c = P3_MOSS[i % 3], e = 0.02 + (i % 3) * 0.006;
    if (f === 0) v.box(p, y, a, e, h, w, c, false, 63 & ~2); else if (f === 1) v.box(p - e, y, a, e, h, w, c, false, 63 & ~1); else if (f === 2) v.box(a, y, p, w, h, e, c, false, 63 & ~32); else v.box(a, y, p - e, w, h, e, c, false, 63 & ~16);
  }
}
// a rivet or a nail's head on a standing face
const p3Dot = (v, f, p, a, y, hex = P_RIVET, s = 0.0625, e = 0.012) => (f === 0 ? v.box(p, y, a, e, s, s, hex, false, 63 & ~2) : f === 1 ? v.box(p - e, y, a, e, s, s, hex, false, 63 & ~1) : f === 2 ? v.box(a, y, p, s, s, e, hex, false, 63 & ~32) : v.box(a, y, p - e, s, s, e, hex, false, 63 & ~16));

/* --- 1. the well (40-castle.js): the kerb's coping and foot, the windlass and its crank, the bucket's hoops and bail, the roof's tiles --- */
function p3Well() {
  const v = p3Vox("Le puits"), S = "#7d7d8c", W = "#5a3a1e", R = "#8a2a33";
  p3m(v, "stone", () => {
    // the coping: stones proud of the kerb by two texels, their joints left open
    p3Stones(v, true, -1.8625, 1.1, 10.1375, 3.725, 0.125, 0.825, sh(S, 1.12), 11); p3Stones(v, true, -1.8625, 1.1, 13.0375, 3.725, 0.125, 0.825, sh(S, 1.12), 12);
    p3Stones(v, false, -1.8625, 1.1, 10.9935, 2.013, 0.125, 0.825, sh(S, 1.12), 13); p3Stones(v, false, 1.0375, 1.1, 10.9935, 2.013, 0.125, 0.825, sh(S, 1.12), 14);
    // the foot: a darker course a quarter of a metre high
    for (const [x, z, w, d, f] of [[-1.8625, 10.1375, 3.725, 0.0625, 63 & ~16], [-1.8625, 13.8, 3.725, 0.0625, 63 & ~32], [-1.8625, 10.2, 0.0625, 3.6, 63 & ~1], [1.8, 10.2, 0.0625, 3.6, 63 & ~2]]) v.box(x, 0, z, w, 0.25, d, sh(S, 0.8), false, f & ~8);
  });
  p3m(v, false, () => {
    p3Moss(v, 3, 10.1375, -1.7, 1.7, 0.02, 0.6, 5, 21); p3Moss(v, 2, 13.8625, -1.7, 1.7, 0.02, 0.6, 5, 22); p3Moss(v, 0, 1.8625, 10.3, 13.7, 0.02, 0.5, 4, 23); p3Moss(v, 1, -1.8625, 10.3, 13.7, 0.02, 0.5, 4, 24);
    // inside the shaft: a wet line above the water
    for (const [x, z, w, d, f] of [[-1.1, 10.9, 2.2, 0.02, 16], [-1.1, 13.08, 2.2, 0.02, 32], [-1.1, 10.9, 0.02, 2.2, 1], [1.08, 10.9, 0.02, 2.2, 2]]) v.box(x, 0.5, z, w, 0.125, d, "#4f5a66", false, f);
  });
  p3m(v, "wood", () => {
    // the windlass: a drum round the beam, between two iron cheeks
    v.box(-0.75, 3.2125, 11.8225, 1.5, 0.375, 0.375, "#7a5230");
    // braces in steps from each post up to the beam
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) v.box(s > 0 ? 1.45 - (k + 1) * 0.125 - 0.0625 : -1.45 + k * 0.125 + 0.0625, 2.8 + k * 0.125, 11.9375, 0.1875, 0.125, 0.125, sh(W, 0.88));
  });
  p3m(v, false, () => {
    for (const x of [-0.8125, 0.75]) v.box(x, 3.18, 11.79, 0.0625, 0.4375, 0.4375, P_IRON2);
    for (let i = 0; i < 5; i++) v.box(-0.2 + i * 0.078, 3.2, 11.81, 0.0625, 0.4, 0.4, i % 2 ? sh(P3_ROPE, 0.86) : P3_ROPE); // the turns of the rope
    // the crank, outside the east post
    v.box(1.75, 3.37, 11.97, 0.3125, 0.08, 0.08, P_IRON).box(1.9825, 2.97, 11.97, 0.08, 0.4, 0.08, P_IRON).box(2.0625, 2.97, 11.955, 0.25, 0.11, 0.11, "#6b4527");
    // pegs through the posts, where the beam is let in
    for (const x of [-1.6625, 1.5375]) for (const [z, f] of [[12.15, 2], [11.85, 3]]) { p3Dot(v, f, z, x, 3.34, P_NAIL, 0.0625, 0.02); p3Dot(v, f, z, x + 0.06, 3.44, P_NAIL, 0.0625, 0.02); }
    // the bucket: two hoops, its bail and the knot, the water it brought up
    for (const y of [1.5625, 1.875]) v.box(-0.27, y, 11.73, 0.54, 0.0625, 0.54, P_IRON2, false, P_SIDES);
    v.box(-0.29, 1.9, 11.97, 0.04, 0.24, 0.06, P_IRON).box(0.25, 1.9, 11.97, 0.04, 0.24, 0.06, P_IRON).box(-0.29, 2.14, 11.97, 0.58, 0.04, 0.06, P_IRON);
    v.box(-0.06, 2.12, 11.94, 0.12, 0.1, 0.12, sh(P3_ROPE, 0.9)).box(-0.19, 2.004, 11.81, 0.38, 0.004, 0.38, "#2a6a9c", false, P_UP);
    for (let i = 0; i < 4; i++) v.box(-0.25 + 0.004, 1.5, 11.75 + 0.125 * i + 0.11, 0.004, 0.5, 0.012, "#4a2f18", false, 2).box(0.242, 1.5, 11.75 + 0.125 * i + 0.11, 0.012, 0.5, 0.012, "#4a2f18", false, 1); // its staves
    // the roof: flat tiles in rows on both slopes, a ridge, the boards' ends under the eaves
    const tile = (x, y, z, w, d, i) => v.box(x, y, z, w - P3_U, 0.03 + (p3r(i, y) < 0.3 ? 0.012 : 0), d, sh(R, 0.84 + p3r(i * 3.1, z) * 0.34), false, P_NOFOOT);
    for (let i = 0; i < 18; i++) { tile(-2.3 + i * 0.2555, 3.9, 10.5, 0.2555, 0.5, i); tile(-2.3 + i * 0.2555, 3.9, 13, 0.2555, 0.5, i + 40); }
    for (let i = 0; i < 8; i++) { v.box(-2.3, 3.9, 11 + i * 0.25, 0.6, 0.03, 0.25 - P3_U, sh(R, 0.84 + p3r(i, 5) * 0.34), false, P_NOFOOT); v.box(1.7, 3.9, 11 + i * 0.25, 0.6, 0.03, 0.25 - P3_U, sh(R, 0.84 + p3r(i, 9) * 0.34), false, P_NOFOOT); }
    for (let i = 0; i < 13; i++) { tile(-1.7 + i * 0.2615, 4.2, 11, 0.2615, 0.9375, i + 80); tile(-1.7 + i * 0.2615, 4.2, 12.0625, 0.2615, 0.9375, i + 120); }
    v.box(-1.76, 4.2, 11.9375, 3.52, 0.11, 0.125, "#5e141d", false, P_NOFOOT);
    for (let i = 0; i < 9; i++) for (const z of [10.47, 13.5]) v.box(-2.2 + i * 0.5375, 3.52, z, 0.125, 0.08, 0.03, sh(W, 0.8));
  });
  p3Hang(v);
}

/* --- 2 to 4. the graveyard (46-graveyard.js, its own metres from the north-west corner): what never changes there --- */
function p3Graveyard() {
  const { w: W, d: D } = GY, y0 = gyY(), X = GY.x, Z = GY.z, ST = "#6b6b75", ST2 = "#7d7d8c", PALE = "#8d8d98";
  // 2. the yard: caps on the pillars, urns on the gate's, a ridge on the walls, spear heads on the railing, kerbs along the alleys
  { const v = p3Vox("Le cimetière des fragments"), b = (x, y, z, w, h, d, c, glow, faces) => v.box(X + x, y0 + y, Z + z, w, h, d, c, glow, faces);
    p3m(v, "stone", () => {
      for (const [x, z] of [[-0.1, -0.1], [W - 0.7, -0.1], [-0.1, D - 0.7], [W - 0.7, D - 0.7]]) { b(x + 0.1, 1.96, z + 0.1, 0.6, 0.125, 0.6, ST2, false, P_NOFOOT); b(x + 0.25, 2.085, z + 0.25, 0.3, 0.125, 0.3, PALE, false, P_NOFOOT); b(x + 0.3125, 2.21, z + 0.3125, 0.1875, 0.1875, 0.1875, PALE, false, P_NOFOOT); b(x - 0.0625, 0, z - 0.0625, 0.925, 0.28125, 0.925, sh("#4d545f", 0.85), false, P_NOFOOT); }
      for (const x of [12.3, 17]) { const z = D - 0.65;
        b(x - 0.0625, 0, z - 0.0625, 0.825, 0.3125, 0.825, sh("#4d545f", 0.85), false, P_NOFOOT);
        b(x + 0.225, 3.68, z + 0.225, 0.25, 0.0625, 0.25, PALE, false, P_NOFOOT); b(x + 0.1375, 3.7425, z + 0.1375, 0.425, 0.25, 0.425, ST2, false, P_NOFOOT); b(x + 0.1, 3.9925, z + 0.1, 0.5, 0.0625, 0.5, PALE, false, P_NOFOOT); b(x + 0.2125, 4.055, z + 0.2125, 0.275, 0.09375, 0.275, ST2, false, P_NOFOOT); b(x + 0.2875, 4.14875, z + 0.2875, 0.125, 0.125, 0.125, PALE, false, P_NOFOOT); }
      // a ridge stone along the top of the walls (the front wall's carries the railing)
      p3Stones(v, true, X + 0.712, y0 + 1.32, Z + D - 0.45, 11.576, 0.0625, 0.3, ST2, 31, P_NOFOOT); p3Stones(v, true, X + 17.712, y0 + 1.32, Z + D - 0.45, 11.576, 0.0625, 0.3, ST2, 32, P_NOFOOT);
      p3Stones(v, false, X + 0.15, y0 + 1.32, Z + 0.8, D - 1.6, 0.0625, 0.3, ST2, 33, P_NOFOOT); p3Stones(v, false, X + W - 0.45, y0 + 1.32, Z + 0.8, D - 1.6, 0.0625, 0.3, ST2, 34, P_NOFOOT);
      // the foot of the front wall, outside
      b(0.7, 0, D, 11.6, 0.25, 0.0625, sh(ST, 0.82), false, 63 & ~32 & ~8); b(17.7, 0, D, 11.6, 0.25, 0.0625, sh(ST, 0.82), false, 63 & ~32 & ~8);
    });
    p3m(v, false, () => {
      for (const x0 of [0.7, 17.7]) for (let x = x0 + 0.25; x < x0 + 11.6; x += 0.5) { b(x - 0.015, 2.27, D - 0.355, 0.1, 0.05, 0.1, P_IRON2, false, P_NOFOOT); b(x + 0.0075, 2.32, D - 0.3325, 0.055, 0.1, 0.055, P_IRON, false, P_NOFOOT); }
      // kerbs of the alleys (not across the gate's leaves, not through the lamp posts' feet)
      const kerb = (Xr, x, z, len, seed) => p3Stones(v, Xr, X + x, y0 + 0.03, Z + z, len, 0.07, 0.125, "#7a7468", seed, P_NOFOOT);
      kerb(false, 13.475, 8, 3.1, 41); kerb(false, 16.4, 8, 3.1, 42); kerb(false, 13.475, 12.5, 7.9, 43); kerb(false, 16.4, 13.1, 7.3, 44);
      kerb(true, 0.8, 10.975, 11.8, 45); kerb(true, 0.8, 12.5, 12.675, 46); kerb(true, 16.525, 10.975, 12.675, 47); kerb(true, 17.15, 12.5, 12.05, 48);
      p3Moss(v, 2, Z + D + 0.0625, X + 0.8, X + 12, y0 + 0.02, y0 + 0.9, 7, 51); p3Moss(v, 2, Z + D + 0.0625, X + 18, X + 29.2, y0 + 0.02, y0 + 0.9, 7, 52);
    });
    p3Hang(v); }
  // 3. the caveau: bases and capitals on its pilasters, their flutes, dentils under the cornice, a keystone over each bay, the plaque's
  // frame, an obelisk at each end of the pediment, a worn slab before it
  { const v = p3Vox("Le caveau des fusions"), b = (x, y, z, w, h, d, c, glow, faces) => v.box(X + x, y0 + y, Z + z, w, h, d, c, glow, faces), PX = [10, 11.8, 13.7, 15.6, 17.5, 19.7], NB = 63 & ~32;
    p3m(v, false, () => {
      for (const x of PX) {
        b(x - 0.0625, 0.3, 3, 0.425, 0.1875, 0.2025, "#9a9aa6", false, NB); b(x - 0.03125, 0.4875, 3, 0.3625, 0.0625, 0.17125, PALE, false, NB);
        b(x - 0.03125, 3.2875, 3, 0.3625, 0.125, 0.17125, PALE, false, NB); b(x - 0.0625, 3.4125, 3, 0.425, 0.1875, 0.2025, "#9a9aa6", false, NB & ~4);
        for (const a of [0.07, 0.2]) b(x + a, 0.6, 3.14, 0.03125, 2.62, 0.004, sh(PALE, 0.7), false, 16);
      }
      for (let x = 9.8; x < 20.2; x += 0.25) b(x, 3.5, 3.2025, 0.125, 0.1, 0.0975, sh(PALE, 0.9), false, NB & ~4);
      for (let i = 0; i < 5; i++) { const cx = 10.45 + i * 1.9 + 0.65; b(cx - 0.125, 3.295, 3, 0.25, 0.19, 0.11, "#9a9aa6", false, NB); b(cx - 0.0625, 3.33, 3.11, 0.125, 0.125, 0.012, sh(PALE, 0.7), false, 16); }
      b(13.82, 4.24, 3.15, 2.36, 0.0625, 0.07, "#9a9aa6", false, NB); b(13.82, 3.9, 3.15, 2.36, 0.06, 0.07, "#9a9aa6", false, NB & ~8); b(13.82, 3.96, 3.15, 0.08, 0.28, 0.07, "#9a9aa6", false, NB); b(16.1, 3.96, 3.15, 0.08, 0.28, 0.07, "#9a9aa6", false, NB);
      for (const x of [10.56, 19.14]) { b(x, 4.3, 2.75, 0.3, 0.25, 0.3, PALE, false, P_NOFOOT); b(x + 0.0625, 4.55, 2.8125, 0.175, 0.25, 0.175, "#9a9aa6", false, P_NOFOOT); b(x + 0.11, 4.8, 2.86, 0.08, 0.1, 0.08, PALE, false, P_NOFOOT); }
      p3Moss(v, 2, Z + 3.3, X + 9.8, X + 20.2, y0 + 0.02, y0 + 0.3, 8, 61);
    });
    p3m(v, "stone", () => p3Stones(v, true, X + 9.9, y0 + 0.004, Z + 3.3, 10.2, 0.06, 0.375, "#77777f", 62, P_NOFOOT));
    p3Hang(v); }
  // 4. the gravedigger's corner: the barrow's wheel, struts and irons, the spade's socket, clods round the heap, a pick, a bucket, planks
  // for the pits, the lantern's hook and its post's foot
  { const v = p3Vox("Le coin du fossoyeur"), b = (x, y, z, w, h, d, c, glow, faces) => v.box(X + x, y0 + y, Z + z, w, h, d, c, glow, faces), WD = "#6b4527", WD2 = "#4a2f18", E = "#4a3520";
    p3m(v, false, () => {
      for (const [z, f] of [[20.968, 63 & ~16], [21.12, 63 & ~32]]) { const o = f & 16 ? 0 : 1; b(23.57, 0.17, z - o * 0.006, 0.1, 0.1, 0.018, "#8a6a3a", false, f); b(23.6, 0.045, z, 0.04, 0.35, 0.008, "#55555f", false, f); b(23.445, 0.2, z - o * 0.003, 0.35, 0.04, 0.011, "#55555f", false, f); }
      b(23.41, 0.01, 20.97, 0.42, 0.03, 0.16, P_RIVET); b(23.41, 0.4, 20.97, 0.42, 0.03, 0.16, P_RIVET); b(23.405, 0.04, 20.97, 0.03, 0.36, 0.16, P_RIVET); b(23.805, 0.04, 20.97, 0.03, 0.36, 0.16, P_RIVET); // the tyre
      for (const z of [20.9, 21.14]) b(23.5, 0.2, z, 0.3, 0.06, 0.06, WD2);
      for (const [x, z] of [[23.69, 20.69], [24.78, 20.69], [23.69, 21.38], [24.78, 21.38]]) b(x, 0.44, z, 0.03, 0.27, 0.03, P_IRON2);
      for (const z of [20.7, 21.29]) { b(25.34, 0.485, z, 0.17, 0.1, 0.1, sh(WD2, 0.7)); b(24.6 - 0.012, 0.004, z + 0.04, 0.124, 0.05, 0.124, sh(WD2, 0.7), false, P_NOFOOT); }
      for (let i = 1; i < 4; i++) for (const [z, f] of [[20.696, 32], [21.404, 16]]) b(23.7 + i * 0.275, 0.45, z, 0.012, 0.24, 0.004, sh(WD, 0.6), false, f);
      b(23.95, 0.64, 20.9, 0.3, 0.07, 0.3, sh(E, 1.12), false, P_NOFOOT); b(24.32, 0.64, 20.98, 0.22, 0.05, 0.2, sh(E, 0.9), false, P_NOFOOT); b(24.1, 0.71, 20.95, 0.06, 0.04, 0.06, "#8d8d98", false, P_NOFOOT);
      // the heap: clods and stones round it, the spade's socket and its bright edge
      for (let i = 0; i < 9; i++) { const a = p3r(71, i) * 6.28, r = 0.95 + p3r(72, i) * 0.35, s = 0.0625 + Math.round(p3r(73, i) * 3) * P3_U; b(26.65 + Math.cos(a) * r - s / 2, 0, 21.15 + Math.sin(a) * r * 0.85 - s / 2, s, s * 0.7, s, i % 3 ? sh(E, 0.9 + p3r(74, i) * 0.3) : "#77777f", false, P_NOFOOT); }
      b(26.2, 0.55, 20.8, 0.2, 0.07, 0.2, sh(E, 1.1), false, P_NOFOOT); b(26.8, 0.3, 21.3, 0.25, 0.08, 0.2, sh(E, 0.88), false, P_NOFOOT); b(26, 0.3, 21.5, 0.2, 0.06, 0.2, sh(E, 1.1), false, P_NOFOOT);
      b(26.585, 0.75, 21.085, 0.1, 0.16, 0.1, P_IRON2); b(26.5, 0.45, 21.086, 0.27, 0.03, 0.004, "#c9c9d2", false, 32);
      // a pick against the heap, a bucket, three planks along the wall
      b(25.55, 0.02, 21.95, 0.95, 0.06, 0.06, WD); b(25.52, 0, 21.8, 0.09, 0.1, 0.36, P_IRON2); b(25.53, 0.01, 21.74, 0.07, 0.07, 0.07, P_IRON); b(25.53, 0.01, 22.15, 0.07, 0.07, 0.07, P_IRON);
      b(27.45, 0, 20.55, 0.3, 0.3, 0.3, "#7a5230"); b(27.435, 0.05, 20.535, 0.33, 0.04, 0.33, P_IRON2, false, P_SIDES); b(27.435, 0.22, 20.535, 0.33, 0.04, 0.33, P_IRON2, false, P_SIDES); b(27.44, 0.28, 20.68, 0.03, 0.16, 0.04, P_IRON); b(27.73, 0.28, 20.68, 0.03, 0.16, 0.04, P_IRON); b(27.44, 0.44, 20.68, 0.32, 0.03, 0.04, P_IRON); b(27.49, 0.3, 20.59, 0.22, 0.004, 0.22, "#2a2018", false, P_UP);
      // the lantern: a ring under the arm, a cap, the post's foot wedged with stones
      b(28.54, 1.68, 21.14, 0.06, 0.08, 0.06, P_IRON); b(28.44, 1.68, 21.04, 0.26, 0.04, 0.26, P_IRON2, false, P_NOFOOT); b(28.535, 1.64, 21.4, 0.07, 0.12, 0.1, WD2); b(28.535, 1.54, 21.44, 0.07, 0.1, 0.06, WD2);
      b(28.42, 0, 21.42, 0.12, 0.09, 0.12, "#77777f", false, P_NOFOOT); b(28.6, 0, 21.56, 0.12, 0.07, 0.1, "#8d8d98", false, P_NOFOOT); b(28.44, 0, 21.62, 0.1, 0.06, 0.1, "#6b6b75", false, P_NOFOOT);
    });
    p3m(v, false, () => {
      // a ladder for the pits, lying along the east wall; his chest of tools with a coil of rope on it
      for (const x of [28.95, 29.27]) b(x, 0.02, 19.6, 0.06, 0.06, 2.6, WD, false, P_NOFOOT); for (let k = 0; k < 8; k++) b(29.01, 0.035, 19.8 + k * 0.32, 0.26, 0.04, 0.05, sh(WD, 0.8), false, P_NOFOOT);
      b(27.62, 0.5, 21.22, 0.86, 0.0625, 0.56, sh(WD, 0.7), false, P_NOFOOT); for (const x of [27.75, 28.3]) b(x, 0.004, 21.238, 0.0625, 0.5, 0.012, P_IRON2, false, 63 & ~16); b(27.99, 0.3, 21.238, 0.125, 0.14, 0.012, P_BRASS, false, 63 & ~16);
      b(27.85, 0.5625, 21.35, 0.4, 0.06, 0.3, P3_ROPE, false, P_NOFOOT); b(27.92, 0.6225, 21.4, 0.26, 0.05, 0.2, sh(P3_ROPE, 0.85), false, P_NOFOOT);
    });
    p3m(v, "wood", () => { b(27.65, 0, 21.25, 0.8, 0.5, 0.5, "#6b4527", false, P_NOFOOT); b(26.9, 0, 22.05, 1.5, 0.05, 0.28, "#8a6a3a", false, P_NOFOOT); b(26.98, 0.05, 22.08, 1.5, 0.05, 0.28, "#7a5a3a", false, P_NOFOOT); b(26.93, 0.1, 22.04, 1.4, 0.05, 0.28, "#8a6a3a", false, P_NOFOOT); });
    p3Hang(v); }
}

/* --- 5 and 6. the kingdom's panel and its back, the guest book (46-square.js: one board, two painted faces) --- */
function p3Board() {
  const { c, w, h, y } = GATE_BOARD, x0 = c.x - w / 2, WD = "#5a3a1e", R = "#8a2a33";
  for (const [name, s] of [["Le panneau du Royaume", 1], ["Le livre d'or", -1]]) {
    const v = p3Vox(name), zf = c.z + s * 0.1, NB = 63 & ~(s > 0 ? 32 : 16), on = (x, yy, ww, hh, e, col, glow = false) => v.box(x, yy, s > 0 ? zf : zf - e, ww, hh, e, col, glow, NB);
    p3m(v, false, () => {
      // a bead round the painting, iron corners and their rivets on the board, straps where it is hung on the posts
      const X0 = x0 + 0.1, X1 = x0 + w - 0.1, Y0 = y + 0.1, Y1 = y + h - 0.1, bead = sh(WD, 1.35);
      on(X0 - 0.0625, Y0 - 0.0625, X1 - X0 + 0.125, 0.0625, 0.024, bead); on(X0 - 0.0625, Y1, X1 - X0 + 0.125, 0.0625, 0.024, bead); on(X0 - 0.0625, Y0, 0.0625, Y1 - Y0, 0.024, sh(bead, 0.9)); on(X1, Y0, 0.0625, Y1 - Y0, 0.024, sh(bead, 0.9));
      for (const [cx, sx] of [[x0 - 0.1, 1], [x0 + w + 0.1, -1]]) for (const [cy, sy] of [[y - 0.1, 1], [y + h + 0.1, -1]]) {
        on(sx > 0 ? cx : cx - 0.3125, sy > 0 ? cy : cy - 0.0625, 0.3125, 0.0625, 0.012, P_IRON2); on(sx > 0 ? cx : cx - 0.0625, sy > 0 ? cy + 0.0625 : cy - 0.3125, 0.0625, 0.25, 0.012, P_IRON2);
        on(sx > 0 ? cx + 0.21 : cx - 0.25, sy > 0 ? cy + 0.012 : cy - 0.05, 0.04, 0.04, 0.02, P_RIVET); on(sx > 0 ? cx + 0.012 : cx - 0.05, sy > 0 ? cy + 0.21 : cy - 0.25, 0.04, 0.04, 0.02, P_RIVET);
      }
      // on the posts' own face (0.03 proud of the board's): a strap at each rail, two bolts
      for (const px of [x0 - 0.18, x0 + w - 0.07]) for (const yy of [y, y + h - 0.0625]) { v.box(px - 0.012, yy, s > 0 ? c.z + 0.13 : c.z - 0.142, 0.274, 0.0625, 0.012, P_IRON2, false, NB); v.box(px + 0.04, yy + 0.012, s > 0 ? c.z + 0.142 : c.z - 0.15, 0.04, 0.04, 0.008, P_RIVET, false, NB); v.box(px + 0.17, yy + 0.012, s > 0 ? c.z + 0.142 : c.z - 0.15, 0.04, 0.04, 0.008, P_RIVET, false, NB); }
      // the roof's side: the tiles' ends along each of its three steps
      for (let i = 0; i < 3; i++) { const rx = x0 - 0.45 + i * 0.25, rw = w + 0.9 - i * 0.5, ry = y + h + 0.2 + i * 0.25, rz = s > 0 ? c.z - 0.55 + i * 0.12 + 1.1 - i * 0.24 : c.z - 0.55 + i * 0.12, n = Math.round(rw / 0.25);
        for (let k = 0; k < n; k++) v.box(rx + (k * rw) / n, ry + 0.25, s > 0 ? rz - 0.3 : rz, rw / n - P3_U, 0.03 + (p3r(k, i + s) < 0.3 ? 0.012 : 0), 0.3, sh(i % 2 ? "#75232b" : R, 0.86 + p3r(k * 1.7, i * 3 + s) * 0.3), false, P_NOFOOT); }
    });
    if (s > 0) p3m(v, false, () => {
      // the front: a crown of brass over the title, the ridge and its two finials (one roof for both faces)
      const cx = c.x, cy = y + h + 0.012; for (const [a, b2, ww, hh] of [[-0.25, 0, 0.5, 0.03], [-0.25, 0.03, 0.0625, 0.0625], [-0.03125, 0.03, 0.0625, 0.0625], [0.1875, 0.03, 0.0625, 0.0625], [-0.14, 0.03, 0.0625, 0.03], [0.08, 0.03, 0.0625, 0.03]]) on(cx + a, cy + b2, ww, hh, 0.02, P_BRASS);
      v.box(x0 + 0.1, y + h + 0.95, c.z - 0.0625, w - 0.2, 0.09, 0.125, "#5e141d", false, P_NOFOOT);
      for (const x of [x0 + 0.1 - 0.04, x0 + w - 0.1 - 0.085]) v.box(x, y + h + 1.04, c.z - 0.0625, 0.125, 0.125, 0.125, P_BRASS, false, P_NOFOOT).box(x + 0.03, y + h + 1.165, c.z - 0.0325, 0.065, 0.09, 0.065, P_BRASS, false, P_NOFOOT);
    }); else {
      // the back: a small shelf with the ink, the quill and the blotter of whoever signs
      const sx = c.x + 0.5, sy = y - 0.07;
      p3m(v, "wood", () => { v.box(sx, sy, c.z - 0.1 - 0.25, 1.1, 0.0625, 0.25, sh(WD, 1.15), false, 63 & ~16); });
      p3m(v, false, () => {
        v.box(sx - 0.012, sy - 0.012, c.z - 0.1 - 0.262, 1.124, 0.03, 0.012, P_IRON2, false, 63 & ~16);
        v.box(sx + 0.12, sy + 0.0625, c.z - 0.3, 0.125, 0.1, 0.125, P3_INK, false, P_NOFOOT).box(sx + 0.15, sy + 0.1625, c.z - 0.27, 0.065, 0.03, 0.065, P_BRASS, false, P_NOFOOT);
        v.box(sx + 0.17, sy + 0.19, c.z - 0.25, 0.02, 0.1, 0.02, "#f3f0e7", false, P_NOFOOT).box(sx + 0.15, sy + 0.24, c.z - 0.256, 0.06, 0.09, 0.03, "#e9e4d6", false, P_NOFOOT);
        v.box(sx + 0.4, sy + 0.0625, c.z - 0.32, 0.45, 0.02, 0.19, "#e9e4d6", false, P_NOFOOT).box(sx + 0.44, sy + 0.0825, c.z - 0.29, 0.3, 0.004, 0.02, "#55555e", false, P_UP).box(sx + 0.44, sy + 0.0825, c.z - 0.24, 0.22, 0.004, 0.02, "#55555e", false, P_UP);
        v.box(sx + 0.92, sy + 0.0625, c.z - 0.29, 0.125, 0.05, 0.14, "#8a2a33", false, P_NOFOOT);
      });
    }
    p3m(v, "stone", () => { for (const px of [x0 - 0.18, x0 + w - 0.07]) v.box(px - 0.1, 0, s > 0 ? c.z + 0.004 : c.z - 0.234, 0.45, 0.1875, 0.23, "#77777f", false, P_NOFOOT & ~(s > 0 ? 32 : 16)); });
    p3Hang(v);
  }
}

/* --- 7, 19, 20. the crypt (47-chronicles-admin.js): its furniture is built again whenever an admin changes something (fillVault), the detail with it --- */
function p3Vault() {
  if (!vault.inside || vault.inside.userData.p3) return; vault.inside.userData.p3 = true;
  const Y = CRYPT.y + F;
  // 7. the levers' console: a door per unit (frame, vents, pull), the seams between units, rivets along the top, a frame round each label
  // and each lamp, the plates' screws, the slot each lever moves in, a copper conduit on the back panel
  { const v = p3Vox("Le pupitre des leviers"), z0 = -37.5, top = Y + 1, zf = z0 + 1.2, zb = z0 + 0.22, FR = "#55555f"; v.surf = false;
    v.box(-5.3125, Y + 0.004, zf, 10.625, 0.125, 0.03, "#22222a", false, 63 & ~32);
    LEVERS.forEach((L, i) => {
      const x = -5.3 + i * 1.325, cx = x + 0.66, py = top + 0.1;
      if (i) v.box(x - 0.006, Y + 0.14, zf, 0.012, 0.85, 0.004, "#1c1c22", false, 16);
      for (const [a, b, w, h] of [[0.14, 0.22, 1.05, 0.04], [0.14, 0.84, 1.05, 0.04], [0.14, 0.26, 0.04, 0.58], [1.15, 0.26, 0.04, 0.58]]) v.box(x + a, Y + b, zf, w, h, 0.012, FR, false, 63 & ~32);
      for (let k = 0; k < 3; k++) v.box(x + 0.3, Y + 0.6 + k * 0.07, zf, 0.6, 0.03, 0.006, "#16161c", false, 16);
      v.box(x + 1.02, Y + 0.4, zf, 0.05, 0.16, 0.045, P_BRASS, false, 63 & ~32);
      for (const a of [0.2, 0.52, 0.84, 1.16]) p3Dot(v, 2, zf + 0.05, x + a, top + 0.02, P_RIVET, 0.05);
      for (const [a, c] of [[0.09, 0.43], [1.18, 0.43], [0.09, 1.03], [1.18, 1.03]]) v.box(x + a, py + 0.04, z0 + c, 0.04, 0.012, 0.04, P_RIVET, false, P_NOFOOT);
      for (const [a, b, w, h] of [[0.17, 1.25, 0.96, 0.03], [0.17, 1.02, 0.96, 0.03], [0.17, 1.05, 0.03, 0.2], [1.1, 1.05, 0.03, 0.2]]) v.box(x + a, top + b, zb, w, h, 0.04, P_BRASS, false, 63 & ~32);
      for (const [a, b, w, h] of [[0.99, 0.98, 0.24, 0.03], [0.99, 0.77, 0.24, 0.03], [0.99, 0.8, 0.03, 0.18], [1.2, 0.8, 0.03, 0.18]]) v.box(x + a, top + b, zb, w, h, 0.02, "#6b6b78", false, 63 & ~32);
      if (L.kind === "lever") { v.box(cx - 0.03, py + 0.12, z0 + 0.62, 0.06, 0.004, 0.36, "#0d0d12", false, P_UP); for (const c of [0.61, 0.96]) v.box(cx - 0.12, py + 0.12, z0 + c, 0.24, 0.02, 0.03, P_BRASS, false, P_NOFOOT); }
      v.box(x + 0.6, top + 1.4, z0 + 0.02, 0.12, 0.13, 0.14, "#3a3a44", false, P_NOFOOT);
    });
    v.box(-5.3, top + 1.42, z0 + 0.05, 10.6, 0.08, 0.08, "#b87333", false, P_NOFOOT);
    p3Hang(v, vault.inside); }
  // 19. the model's table: two more pairs of legs and their rails, a rim round the model, brass on the corners, a pointer and a bin of rolled plans
  { const v = p3Vox("La maquette du bourg"), T0 = Y + 0.86, tx = -4.6, tz = -29, TW = 9.2, TD = 3.6, mw = TW - 0.4, md = TD - 1.05, LEG = "#4a2f18";
    p3m(v, "wood", () => {
      for (const x of [tx + TW / 3 - 0.1, tx + (2 * TW) / 3 - 0.1]) { for (const z of [tz + 0.1, tz + TD - 0.3]) v.box(x, Y, z, 0.2, 0.61, 0.2, LEG, false, P_SIDES); v.box(x + 0.06, Y + 0.16, tz + 0.3, 0.08, 0.09, TD - 0.6, sh(LEG, 1.15)); }
      for (const z of [tz + 0.16, tz + TD - 0.24]) v.box(tx + 0.3, Y + 0.16, z, TW - 0.6, 0.09, 0.08, sh(LEG, 1.15));
      for (const x of [tx + 0.16, tx + TW - 0.24]) v.box(x, Y + 0.16, tz + 0.3, 0.08, 0.09, TD - 0.6, sh(LEG, 1.15));
    });
    p3m(v, false, () => {
      const rim = "#7a5230";
      v.box(tx + 0.1375, T0, tz + 0.1375, mw + 0.125, 0.05, 0.0625, rim, false, P_NOFOOT).box(tx + 0.1375, T0, tz + 0.2 + md, mw + 0.125, 0.04, 0.0625, rim, false, P_NOFOOT).box(tx + 0.1375, T0, tz + 0.2, 0.0625, 0.05, md, rim, false, P_NOFOOT).box(tx + 0.2 + mw, T0, tz + 0.2, 0.0625, 0.05, md, rim, false, P_NOFOOT);
      for (const [x, z] of [[tx - 0.012, tz - 0.012], [tx + TW - 0.178, tz - 0.012], [tx - 0.012, tz + TD - 0.178], [tx + TW - 0.178, tz + TD - 0.178]]) v.box(x, T0 - 0.13, z, 0.19, 0.142, 0.19, P_BRASS);
      v.box(tx - 0.14, Y, tz + 1.3, 0.05, 1.5, 0.05, "#8a6a3a", false, P_NOFOOT).box(tx - 0.15, Y + 1.5, tz + 1.29, 0.07, 0.08, 0.07, P_BRASS, false, P_NOFOOT);
      v.box(tx + 1.2, Y, tz + 1.4, 0.45, 0.4, 0.45, "#6b4527", false, P_NOFOOT).box(tx + 1.19, Y + 0.3, tz + 1.39, 0.47, 0.05, 0.47, P_IRON2, false, P_SIDES);
      [[0.06, 0.05, 0.5], [0.24, 0.08, 0.62], [0.1, 0.25, 0.7], [0.28, 0.27, 0.45]].forEach(([a, c, hh], k) => v.box(tx + 1.2 + a, Y + 0.4, tz + 1.4 + c, 0.11, hh, 0.11, k % 2 ? "#e0d9c6" : "#f3f0e7", false, P_NOFOOT).box(tx + 1.2 + a - 0.006, Y + 0.4 + hh * 0.5, tz + 1.4 + c - 0.006, 0.122, 0.04, 0.122, k % 2 ? "#4aa3ff" : "#b3202f", false, P_SIDES));
    });
    p3Hang(v, vault.inside); }
  // 20. the cellar: each barrel as its table makes it (the same sizes as fillCellar): staves, a swollen middle, a rivet on each hoop, the
  // lid's seams and its bung, a brass tap, two chocks; the frame of « Ses yeux » and its conduit
  { const v = p3Vox("La cave"), { counts, tables } = TECH.storage, rest = Math.max(0, +counts.database_bytes - tables.reduce((n, t) => n + t.bytes, 0));
    const all = [...tables, { name: "tout le reste", bytes: rest, rest: true }], big = Math.max(...all.map((t) => t.bytes)); let z = CELLAR.z0, tier = 0; v.surf = false;
    for (const t of all) {
      const d = Math.max(CELLAR.min, CELLAR.max * Math.cbrt(t.bytes / big)), h = t.rest ? d * 0.8 : d * 1.25, col = t.rest ? "#6b5a3a" : "#8a6a3a";
      if (z + d > CELLAR.z1 && !tier) { tier = 1; z = CELLAR.z0; }
      const y = Y + tier * CELLAR.rack, x = CELLAR.x, n = Math.max(2, Math.round(d / 0.125));
      v.box(x - 0.015, y + h * 0.3, z - 0.015, d + 0.03, h * 0.4, d + 0.03, sh(col, 1.07), false, P_SIDES);
      for (let k = 1; k < n; k++) v.box(x + d + 0.015, y + 0.01, z + (k * d) / n - 0.006, 0.004, h - 0.02, 0.012, sh(col, 0.6), false, 1);
      for (const k of [0.15, 0.8]) p3Dot(v, 0, x + d + 0.03, z + d * 0.12, y + h * k + 0.015, P_RIVET, 0.04);
      v.box(x + d / 2 - 0.006, y + h + 0.03, z + 0.05, 0.012, 0.004, d - 0.1, "#3a2a18", false, P_UP).box(x + d / 2 - 0.04, y + h + 0.03, z + d * 0.7, 0.08, 0.04, 0.08, "#3a2a18", false, P_NOFOOT);
      if (d >= 0.5) v.box(x + d + 0.03, y + h * 0.12 + 0.09, z + d / 2 - 0.03, 0.12, 0.05, 0.06, P_BRASS, false, 63 & ~2).box(x + d + 0.1, y + h * 0.12 + 0.14, z + d / 2 - 0.015, 0.03, 0.07, 0.03, P_BRASS, false, P_NOFOOT).box(x + d + 0.07, y + h * 0.12 + 0.21, z + d / 2 - 0.05, 0.09, 0.025, 0.1, P_BRASS);
      for (const zz of [z - 0.08, z + d + 0.01]) v.box(x + d * 0.3, y, zz, d * 0.5, 0.07, 0.07, "#4a2f18", false, P_NOFOOT);
      z += d + CELLAR.gap;
    }
    const pz = -28.1, py = Y + 2.4;
    for (const [a, c, hh, dd] of [[0, -0.06, 0.06, 3.12], [1.25, -0.06, 0.06, 3.12], [0.06, -0.06, 1.19, 0.06], [0.06, 3, 1.19, 0.06]]) v.box(-9.62, py - 0.06 + a + (a ? 0.06 : 0), pz + c, 0.1, hh, dd, "#3a3a44", false, 63 & ~2);
    for (const [a, c] of [[-0.05, -0.05], [1.26, -0.05], [-0.05, 3.01], [1.26, 3.01]]) p3Dot(v, 0, -9.52, pz + c, py + a, P_RIVET, 0.04);
    v.box(-9.62, Y, pz + 1.47, 0.07, 2.34, 0.06, "#b87333", false, 63 & ~2 & ~8); for (const yy of [0.4, 1.2, 2]) v.box(-9.62, Y + yy, pz + 1.45, 0.085, 0.05, 0.1, P_IRON2, false, 63 & ~2);
    p3Hang(v, vault.inside); }
}

/* --- 8. the board of the day of every house (35-buildings.js): read from the board that stands there --- */
function p3DayBoard(b) {
  const m = b.board?.m; if (!m || !b.inside || b.inside.userData.p3) return; b.inside.userData.p3 = true;
  const BW = m.geometry.parameters.width, BH = m.geometry.parameters.height, by = m.position.y - BH / 2, oz = Math.abs(m.rotation.y) < 0.1 ? 1 : -1, face = m.position.z - oz * 0.012, bz = oz > 0 ? face - 0.2 : face, bx = m.position.x - BW / 2;
  const v = p3Vox("Le tableau du jour"), zF = oz > 0 ? bz + 0.23 : bz - 0.03, NB = 63 & ~(oz > 0 ? 32 : 16), WD = "#5a3a1e";
  const on = (x, y, w, h, e, col, faces = NB) => v.box(x, y, oz > 0 ? zF : zF - e, w, h, e, col, false, faces);
  p3m(v, false, () => {
    // brass on the frame's corners, their screws; a plate on the top rail
    for (const [cx, sx] of [[bx - 0.16, 1], [bx + BW + 0.16, -1]]) for (const [cy, sy] of [[by - 0.16, 1], [by + BH + 0.16, -1]]) {
      on(sx > 0 ? cx : cx - 0.3125, sy > 0 ? cy : cy - 0.16, 0.3125, 0.16, 0.012, P_BRASS); on(sx > 0 ? cx : cx - 0.16, sy > 0 ? cy + 0.16 : cy - 0.3125, 0.16, 0.1525, 0.012, P_BRASS);
      on(sx > 0 ? cx + 0.06 : cx - 0.1, sy > 0 ? cy + 0.06 : cy - 0.1, 0.04, 0.04, 0.02, P_NAIL);
    }
    on(m.position.x - 0.3, by + BH + 0.04, 0.6, 0.08, 0.012, P_BRASS); on(m.position.x - 0.22, by + BH + 0.07, 0.44, 0.02, 0.016, "#5a4518");
    // a rag on its nail
    on(bx + BW + 0.03, by + BH * 0.55, 0.1, 0.26, 0.03, "#b9b9c3"); on(bx + BW + 0.045, by + BH * 0.55 - 0.06, 0.07, 0.06, 0.03, "#9a9aa6"); on(bx + BW + 0.06, by + BH * 0.55 + 0.26, 0.04, 0.04, 0.04, P_NAIL);
    // on the ledge: three chalks and the felt
    const zl = oz > 0 ? zF + 0.03 : zF - 0.03 - 0.07, x0 = m.position.x - BW * 0.3, yl = by - 0.11;
    [["#f3f0e7", 0.1], ["#ff6b78", 0.3], ["#f5d76e", 0.46]].forEach(([c, a]) => v.box(x0 + a, yl, zl + 0.02, 0.11, 0.03, 0.03, c, false, P_NOFOOT));
    v.box(x0 + BW * 0.6 - 0.3, yl, zl, 0.18, 0.03, 0.07, "#6b4527", false, P_NOFOOT).box(x0 + BW * 0.6 - 0.3, yl + 0.03, zl, 0.18, 0.03, 0.07, "#55555e", false, P_NOFOOT);
  });
  p3m(v, "wood", () => {
    const x0 = m.position.x - BW * 0.3; on(x0, by - 0.15, BW * 0.6, 0.04, 0.125, sh(WD, 1.2), 63 & ~(oz > 0 ? 32 : 16)); on(x0, by - 0.11, BW * 0.6, 0.02, 0.02, sh(WD, 0.8));
    v.box(oz > 0 ? x0 : x0, by - 0.11, oz > 0 ? zF + 0.105 : zF - 0.125, BW * 0.6, 0.025, 0.02, sh(WD, 0.8), false, P_NOFOOT);
    if (by < 0.7) { // a stall's board stands on two legs: a foot across each, a rail between them
      for (const x of [bx + 0.3, bx + BW - 0.5]) v.box(x - 0.05, 0.004, bz - 0.15, 0.3, 0.07, 0.5, sh(WD, 0.75), false, P_NOFOOT);
      v.box(bx + 0.5, 0.22, bz + 0.06, BW - 1, 0.08, 0.08, sh(WD, 0.9));
    }
  });
  p3Hang(v, b.inside);
}

/* --- 9. the Crieur's balcony (40-castle.js): joist ends under its floor, a cap on the rail, feet and heads on its balusters, a cloth over the rail, his horn and his bell --- */
function p3Crier() {
  const v = p3Vox("Le balcon du Crieur"), WD = "#5a3a1e", RL = "#6b4527";
  p3m(v, "wood", () => { v.box(-3.63, 6.44, 51.65, 7.26, 0.04, 0.28, sh(RL, 1.25), false, P_NOFOOT); v.box(-3.63, 5.17, 51.9, 7.26, 0.36, 0.035, sh(WD, 0.8), false, 63 & ~32); });
  p3m(v, false, () => {
    for (let x = -3.4; x < 3.5; x += 0.6) v.box(x, 5.03, 51.54, 0.125, 0.17, 0.36, sh(WD, 0.7), false, 63 & ~4);
    for (let x = -3.6; x <= 3.61; x += 1.2) { v.box(x - 0.02, 5.5, 51.68, 0.22, 0.07, 0.22, sh(WD, 0.75), false, P_NOFOOT); v.box(x - 0.02, 6.2, 51.68, 0.22, 0.1, 0.22, sh(WD, 1.25), false, P_SIDES); }
    for (const x of [-3.63, 3.505]) v.box(x, 6.48, 51.665, 0.125, 0.11, 0.25, P_BRASS, false, P_NOFOOT);
    // the cloth of the day's news, hung over the rail east of the sheets; gold at its foot
    v.box(1.5, 5.62, 51.9, 1.1, 0.84, 0.036, "#8a1f2b", false, 63 & ~32).box(1.5, 6.46, 51.64, 1.1, 0.03, 0.296, "#8a1f2b", false, P_NOFOOT).box(1.5, 5.56, 51.9, 1.1, 0.06, 0.03, P_BRASS, false, 63 & ~32);
    for (let k = 0; k < 6; k++) v.box(1.53 + k * 0.19, 5.5, 51.9, 0.09, 0.06, 0.03, P_BRASS, false, 63 & ~32);
    for (const [a, b2, w, h] of [[0.4, 0.3, 0.3, 0.06], [0.34, 0.36, 0.06, 0.18], [0.7, 0.36, 0.06, 0.18], [0.4, 0.54, 0.3, 0.06], [0.52, 0.4, 0.06, 0.1]]) v.box(1.5 + a, 5.62 + b2, 51.936, w, h, 0.012, "#f5d76e", false, 63 & ~32);
    // the horn on two hooks, west of the sheets, and the hand bell on the rail
    v.box(-2.9, 5.95, 51.9, 1.0, 0.08, 0.08, P_BRASS, false, 63 & ~32).box(-3.1, 5.9, 51.9, 0.2, 0.18, 0.14, P_BRASS, false, 63 & ~32).box(-3.2, 5.86, 51.9, 0.1, 0.26, 0.18, sh(P_BRASS, 1.15), false, 63 & ~32).box(-1.9, 5.96, 51.9, 0.07, 0.06, 0.06, "#6b4527", false, 63 & ~32);
    for (const x of [-2.7, -2.2]) v.box(x, 5.9, 51.9, 0.04, 0.2, 0.1, P_IRON, false, 63 & ~32);
    v.box(-1.5, 6.48, 51.72, 0.16, 0.14, 0.16, P_BRASS, false, P_NOFOOT).box(-1.47, 6.62, 51.75, 0.1, 0.05, 0.1, sh(P_BRASS, 1.15), false, P_NOFOOT).box(-1.45, 6.67, 51.77, 0.06, 0.12, 0.06, "#6b4527", false, P_NOFOOT);
  });
  p3Hang(v);
}

/* --- 10. the Tri's piles of the day (40-castle.js): each iron plinth gets its rivets, lifting rings and a card in a brass holder --- */
function p3Piles() {
  const v = p3Vox("Les piles du jour"); v.surf = false;
  for (const px of [28.6, 32.8, 37, 41.2]) {
    for (let k = 0; k < 5; k++) if (k !== 2) p3Dot(v, 2, 23, px + 0.3 + k * 0.4 - 0.025, 0.115, P_RIVET, 0.05);
    v.box(px + 0.78, 0.06, 23, 0.64, 0.16, 0.012, P_BRASS, false, 63 & ~32).box(px + 0.81, 0.08, 23.012, 0.58, 0.12, 0.006, "#f3f0e7", false, 16).box(px + 0.86, 0.15, 23.018, 0.4, 0.02, 0.003, P3_INK, false, 16).box(px + 0.86, 0.105, 23.018, 0.28, 0.02, 0.003, P3_INK, false, 16);
    for (const [x, f] of [[px - 0.035, 63 & ~1], [px + 2.2, 63 & ~2]]) v.box(x, 0.09, 22.05, 0.035, 0.035, 0.3, P_RIVET, false, f).box(x, 0.09, 22.05, 0.035, 0.1, 0.035, P_RIVET, false, f).box(x, 0.09, 22.315, 0.035, 0.1, 0.035, P_RIVET, false, f);
    v.box(px + 0.02, 0.004, 23, 2.16, 0.04, 0.02, "#22222a", false, 63 & ~32);
  }
  p3Hang(v);
}

/* --- 11. the engine room (40-castle.js, 43-engine-room.js): the gold's plinths, the Mécano's console, the wall of who costs most --- */
function p3Engine() {
  { // the gold: under each column a foot course, rivets, a brass plate on the front, brass on the four corners of its iron top
    const v = p3Vox("L'or du jour"); v.surf = false;
    for (let i = 0; i <= TASKS.length; i++) {
      const x = 28.2 + i * 2.75, z = -42.7, zf = z + 1.3;
      p3m(v, "stone", () => v.box(x - 0.04, F, z - 0.04, 1.38, 0.08, 1.38, sh("#5d5d68", 0.78), false, P_NOFOOT));
      for (const a of [0.08, 0.24, 1.01, 1.17]) p3Dot(v, 2, zf, x + a, F + 0.19, P_RIVET, 0.05);
      v.box(x + 0.4, F + 0.1, zf, 0.5, 0.15, 0.012, P_BRASS, false, 63 & ~32).box(x + 0.44, F + 0.2, zf + 0.012, 0.42, 0.02, 0.004, P3_INK, false, 16).box(x + 0.44, F + 0.14, zf + 0.012, 0.3, 0.02, 0.004, P3_INK, false, 16);
      for (const [a, c] of [[0.1, 0.1], [1.08, 0.1], [0.1, 1.08], [1.08, 1.08]]) v.box(x + a, F + 0.36, z + c, 0.12, 0.014, 0.12, P_BRASS, false, P_NOFOOT);
      for (const [xx, f] of [[x - 0.03, 63 & ~1], [x + 1.3, 63 & ~2]]) v.box(xx, F + 0.14, z + 0.45, 0.03, 0.04, 0.4, P_RIVET, false, f); // a lifting bar each side
    }
    p3Hang(v);
  }
  { // the console: a kick plate, a door per bay of the lower panel (frame, vents, pull), a frame round each lamp, screws on the plates,
    // rivets under the top, a brass collar at the foot of each post
    const v = p3Vox("La console du Mécano"), zp = -30.66, zb = -30.6, FR = "#55555f", back = 63 & ~16; v.surf = false;
    v.box(36, F + 0.004, zb - 0.025, 9.4, 0.14, 0.025, "#22222a", false, back);
    for (let i = 0; i < 7; i++) {
      const x = 36.32 + i * 1.265;
      for (const [a, b, w, h] of [[0, 0.08, 1.17, 0.04], [0, 0.78, 1.17, 0.04], [0, 0.12, 0.04, 0.66], [1.13, 0.12, 0.04, 0.66]]) v.box(x + a, F + 0.3 + b, zp - 0.014, w, h, 0.014, FR, false, back);
      for (let k = 0; k < 4; k++) v.box(x + 0.2, F + 0.72 + k * 0.07, zp - 0.006, 0.6, 0.03, 0.006, "#0d0d12", false, 32);
      v.box(x + 0.96, F + 0.6, zp - 0.05, 0.05, 0.18, 0.05, P_BRASS, false, back);
      for (const [a, b] of [[0.06, 0.16], [1.06, 0.16], [0.06, 0.7], [1.06, 0.7]]) p3Dot(v, 3, zp - 0.014, x + a, F + 0.3 + b, P_RIVET, 0.04, 0.008);
    }
    HEALTH.forEach((h, i) => { const x = 36.7 + i * 1.3, y = F + 1.5; for (const [a, b, w, hh] of [[-0.06, -0.06, 0.82, 0.06], [-0.06, 0.7, 0.82, 0.06], [-0.06, 0, 0.06, 0.7], [0.7, 0, 0.06, 0.7]]) v.box(x + a, y + b, zp - 0.03, w, hh, 0.09, FR, false, back); });
    VERSIONS.forEach((h, i) => { const x = 41.4 + i * 1.3, y = F + 1.45; for (const [a, b] of [[0.03, 0.03], [1.02, 0.03], [0.03, 0.72], [1.02, 0.72]]) p3Dot(v, 3, zp, x + a, y + b, P_BRASS, 0.05, 0.01); });
    for (let x = 36.1; x < 45.4; x += 0.465) p3Dot(v, 3, -30.7, x, F + 2.47, P_RIVET, 0.05);
    for (let x = 36.15; x < 45.3; x += 0.62) p3Dot(v, 3, zb, x, F + 1.3, P_RIVET, 0.05);
    for (let k = 0; k < 4; k++) v.box(36.55 + k * 2.6, F + 2.6, -30.25, 0.4, 0.08, 0.4, P_BRASS, false, P_NOFOOT);
    // a copper conduit along the top of the face, a clip every bay
    v.box(36.1, F + 2.28, zb - 0.07, 9.2, 0.07, 0.07, "#b87333", false, back); for (let i = 0; i <= 7; i++) v.box(36.2 + i * 1.28, F + 2.26, zb - 0.085, 0.06, 0.11, 0.085, P_IRON2, false, back);
    p3Hang(v);
  }
  { // who costs most: iron brackets under the rail, and a counting frame on the wall under the bags (wood, iron rods, beads of two woods)
    const v = p3Vox("Qui me coûte le plus"), X = 46.98; v.surf = false;
    for (const z of [-40.8, -38.65, -36.5]) v.box(46.74, F + 2.74, z + 0.03, 0.24, 0.1, 0.06, P_IRON, false, 63 & ~1).box(46.92, F + 2.46, z + 0.03, 0.06, 0.3, 0.06, P_IRON, false, 63 & ~1);
    const z0 = -38.85, y0 = F + 1.0, L = 1.9, H = 0.72; // between the hall's post and the plaque
    p3m(v, "wood", () => { v.box(X - 0.09, y0, z0, 0.09, 0.06, L, "#6b4527", false, 63 & ~1).box(X - 0.09, y0 + H - 0.06, z0, 0.09, 0.06, L, "#6b4527", false, 63 & ~1); for (const z of [z0, z0 + L / 2 - 0.03, z0 + L - 0.06]) v.box(X - 0.09, y0 + 0.06, z, 0.09, H - 0.12, 0.06, "#5a3a1e", false, 63 & ~1 & ~12); });
    for (let k = 0; k < 4; k++) {
      const y = y0 + 0.13 + k * 0.14; v.box(X - 0.055, y + 0.02, z0 + 0.06, 0.02, 0.02, L - 0.12, P_IRON2, false, 63 & ~48);
      for (const [half, base] of [[0, z0 + 0.06], [1, z0 + L / 2 + 0.03]]) { const n = 2 + Math.floor(p3r(k + 31, half) * 4), right = p3r(k + 47, half) < 0.5; for (let j = 0; j < 5; j++) { const z = j < n !== right ? base + j * 0.085 : base + L / 2 - 0.09 - 0.085 * (5 - j); v.box(X - 0.08, y, z + 0.005, 0.07, 0.06, 0.07, (k + half) % 2 ? "#b3202f" : P_BRASS); } }
    }
    for (const z of [z0 + 0.3, z0 + L - 0.36]) v.box(X - 0.03, y0 + H, z, 0.03, 0.1, 0.06, P_IRON, false, 63 & ~1); // the two hooks it hangs by
    p3Hang(v);
  }
}

/* --- 12. the boiler (43-engine-room.js): rivets on its bands, the firebox's door, bolts in its base, rings up the chimney, a safety valve, a feed pipe with its wheel --- */
function p3Boiler() {
  const v = p3Vox("La chaudière"), CU = "#b87333", zf = -25.74; v.surf = false;
  for (const y of [0.85, 1.75]) { for (let x = 28.1; x < 28.98; x += 0.16) p3Dot(v, 2, zf, x, y, sh(P_BRASS, 0.8), 0.06, 0.02); for (let z = -27.7; z < -25.9; z += 0.3) { p3Dot(v, 1, 26.74, z, y, sh(P_BRASS, 0.8), 0.06, 0.02); p3Dot(v, 0, 29.46, z, y, sh(P_BRASS, 0.8), 0.06, 0.02); } }
  // the firebox: two iron jambs, a sill, three bars across the fire, a latch
  v.box(28.2, 0.4, -25.8, 0.09, 0.4, 0.08, P_IRON, false, 63 & ~32).box(29, 0.4, -25.8, 0.07, 0.4, 0.08, P_IRON, false, 63 & ~32).box(28.2, 0.34, -25.8, 0.87, 0.06, 0.1, P_IRON2, false, 63 & ~32);
  for (let k = 0; k < 3; k++) v.box(28.44 + k * 0.2, 0.45, -25.75, 0.035, 0.35, 0.02, P_IRON, false, 63 & ~32);
  v.box(28.18, 0.58, -25.72, 0.07, 0.05, 0.03, P_BRASS);
  for (let x = 27.0; x < 29.25; x += 0.42) p3Dot(v, 2, -25.9, x, 0.12, P_RIVET, 0.06, 0.02);
  // the chimney: a collar at its foot, a ring every metre
  v.box(27.84, 2.6, -28.01, 0.42, 0.09, 0.42, sh(CU, 0.72), false, P_NOFOOT); for (let y = 3.5; y < 6.1; y += 1) v.box(27.87, y, -27.98, 0.36, 0.07, 0.36, sh(CU, 0.72), false, 63);
  // the safety valve on the top, its weighted arm
  v.box(28.82, 2.6, -27.3, 0.16, 0.2, 0.16, P_BRASS, false, P_NOFOOT).box(28.87, 2.8, -27.25, 0.06, 0.1, 0.06, sh(P_BRASS, 1.15), false, P_NOFOOT).box(28.6, 2.9, -27.24, 0.4, 0.03, 0.04, P_IRON, false, 63).box(28.56, 2.84, -27.27, 0.1, 0.1, 0.1, P_IRON2, false, 63);
  // the feed pipe on the east side: out of the shell, down to the ground, a red wheel on it
  v.box(29.4, 1.25, -27, 0.4, 0.12, 0.12, CU, false, 63 & ~2).box(29.68, 0.06, -27, 0.12, 1.19, 0.12, CU, false, 63 & ~4).box(29.64, 0, -27.04, 0.2, 0.06, 0.2, sh(CU, 0.72), false, P_NOFOOT).box(29.46, 1.22, -27.03, 0.05, 0.18, 0.18, sh(CU, 0.72), false, 63 & ~2);
  v.box(29.565, 1.37, -26.965, 0.05, 0.12, 0.05, P_IRON, false, P_NOFOOT).box(29.44, 1.49, -26.97, 0.3, 0.04, 0.06, "#b3202f").box(29.56, 1.49, -27.09, 0.06, 0.04, 0.3, "#b3202f");
  p3Hang(v);
}

/* --- 13. the sewers (25-land.js): the big pipe's arch in courses of brick, a bar across its grille, a grille on the small one, a sluice wheel, moss at the water --- */
function p3Sewers() {
  const v = p3Vox("Les égouts"), BR = "#6b4a3a", xf = 64.7; v.surf = false;
  for (const z of [25.8, 29.4]) for (let k = 0; k < 6; k++) v.box(xf, -2 + k * 0.25 + 0.01, z + (k % 2 ? 0.02 : 0.1), 0.03, 0.22, k % 2 ? 0.76 : 0.6, sh(BR, 0.9 + p3r(k, z) * 0.3), false, 63 & ~2);
  for (let k = 0; k < 11; k++) v.box(xf, -0.48, 25.82 + k * 0.4, 0.03 + (k === 5 ? 0.03 : 0), 0.46, 0.36, sh(k === 5 ? "#7d7d8c" : BR, 0.9 + p3r(k, 7) * 0.3), false, 63 & ~2);
  v.box(64.22, -1.3, 26.6, 0.05, 0.1, 2.8, P_IRON, false, 63 & ~2).box(64.22, -0.75, 26.6, 0.05, 0.1, 2.8, P_IRON, false, 63 & ~2);
  for (let k = 0; k < 4; k++) v.box(71.6 + k * 0.25, -1.4, 20.56, 0.06, 0.9, 0.06, "#7a4a2a", false, 63 & ~12);
  v.box(71.5, -1.0, 20.62, 1, 0.07, 0.04, P_IRON, false, 63 & ~32);
  for (let k = 0; k < 5; k++) v.box(71.2 + (k % 2 ? 0.02 : 0.2), -1.6 + k * 0.26 + 0.01, 20.5, k % 2 ? 0.3 : 0.24, 0.23, 0.03, sh(BR, 0.9 + p3r(k, 3) * 0.3), false, 63 & ~32).box(72.8 - (k % 2 ? 0.32 : 0.44), -1.6 + k * 0.26 + 0.01, 20.5, k % 2 ? 0.3 : 0.24, 0.23, 0.03, sh(BR, 0.9 + p3r(k, 4) * 0.3), false, 63 & ~32);
  // the sluice: a post on the ledge south of the pipe, a red wheel, a screw down to the water
  v.box(64.86, -2, 30.5, 0.14, 1.3, 0.14, P_IRON2, false, P_NOFOOT).box(64.83, -0.7, 30.47, 0.2, 0.06, 0.2, P_IRON, false, 63).box(65.0, -1.0, 30.545, 0.12, 0.05, 0.05, P_IRON, false, 63).box(65.12, -1.2, 30.54, 0.04, 0.45, 0.06, "#b3202f").box(65.12, -1.005, 30.345, 0.04, 0.06, 0.45, "#b3202f");
  // outfalls in the north and west walls (a rusted stub, its dark mouth, the green it leaves down the wall), a ladder down to the ledge
  for (const x of [66.6, 75.6, 80.4]) v.box(x, -0.95, 20, 0.34, 0.34, 0.3, "#7a4a2a", false, 63 & ~32).box(x + 0.07, -0.88, 20.3, 0.2, 0.2, 0.012, "#0a0a0d", false, 16).box(x + 0.09, -2, 20, 0.16, 1.05, 0.02, "#5a6b2a", false, 63 & ~32 & ~8).box(x + 0.02, -2, 20.02, 0.3, 0.3, 0.02, "#46541f", false, 63 & ~32 & ~8);
  for (const z of [22.4, 32.6]) v.box(64, -0.95, z, 0.3, 0.34, 0.34, "#7a4a2a", false, 63 & ~2).box(64.3, -0.88, z + 0.07, 0.012, 0.2, 0.2, "#0a0a0d", false, 1).box(64, -2, z + 0.09, 0.02, 1.05, 0.16, "#5a6b2a", false, 63 & ~2 & ~8);
  p3m(v, "wood", () => { for (const x of [78.3, 78.84]) v.box(x, -2, 20.02, 0.07, 2.2, 0.07, "#5a3a1e", false, P_NOFOOT); });
  for (let k = 0; k < 7; k++) v.box(78.37, -1.8 + k * 0.3, 20.035, 0.47, 0.05, 0.04, "#6b4527", false, 63 & ~3);
  p3Moss(v, 0, xf + 0.03, 25.85, 26.55, -2, -1.5, 3, 61); p3Moss(v, 0, xf + 0.03, 29.45, 30.15, -2, -1.5, 3, 62); p3Moss(v, 2, 20.53, 71.2, 72.8, -1.6, -1.2, 3, 63);
  p3Hang(v);
}

/* --- 14. the register of removals (46-zz-graves.js): a stepped foot, collars on the shaft, brackets under the desk, a chain to the book, a lantern on an arm --- */
function p3Register() {
  const v = p3Vox("Le registre des retraits"), X = GY.x, Z = GY.z, y0 = gyY(), b = (x, y, z, w, h, d, c, glow, faces) => v.box(X + x, y0 + y, Z + z, w, h, d, c, glow, faces);
  p3m(v, "stone", () => { b(7.95, 0, 2.35, 0.9, 0.07, 0.8, "#5d5d68", false, P_NOFOOT); });
  p3m(v, false, () => {
    b(8.25, 0.14, 2.6, 0.3, 0.08, 0.3, "#6b6b75", false, P_NOFOOT); b(8.26, 0.5, 2.61, 0.28, 0.05, 0.28, "#3a4048", false, 63); b(8.25, 0.94, 2.6, 0.3, 0.1, 0.3, "#6b6b75", false, 63 & ~4);
    for (const z of [2.52, 2.84]) for (let k = 0; k < 3; k++) b(8.33, 0.95 - k * 0.07, z > 2.7 ? 2.86 + k * 0 : 2.64 - 0.07 * (3 - k), 0.14, 0.09, 0.07 * (3 - k), "#3a2412", false, 63 & ~4);
    for (const x of [7.95, 8.77]) for (const z of [2.4, 3.02]) b(x - 0.004, 1.03, z - 0.004, 0.088, 0.115, 0.088, P_BRASS, false, P_NOFOOT);
    // the chain: from a ring under the desk to the book's spine
    b(8.72, 0.98, 3.1, 0.05, 0.06, 0.012, P_IRON, false, 63); for (let k = 0; k < 5; k++) b(8.735 - (k % 2) * 0.01, 0.74 + k * 0.05, 3.104, 0.02 + (k % 2) * 0.02, 0.045, 0.012, P_IRON2, false, 63);
    // the lantern: an iron arm west of the desk, a candle behind four bars
    b(7.83, 1.0, 2.72, 0.12, 0.04, 0.04, P_IRON, false, 63 & ~1); b(7.8, 1.0, 2.71, 0.04, 0.5, 0.06, P_IRON, false, 63); b(7.66, 1.46, 2.71, 0.18, 0.04, 0.06, P_IRON, false, 63);
    b(7.62, 1.14, 2.66, 0.16, 0.03, 0.16, P_IRON, false, 63); b(7.62, 1.4, 2.66, 0.16, 0.03, 0.16, P_IRON, false, 63); b(7.67, 1.43, 2.7, 0.06, 0.03, 0.08, P_IRON2, false, 63);
    for (const [a, c] of [[0, 0], [0.14, 0], [0, 0.14], [0.14, 0.14]]) b(7.62 + a, 1.17, 2.66 + c, 0.02, 0.23, 0.02, P_IRON, false, P_SIDES);
    b(7.675, 1.17, 2.715, 0.05, 0.1, 0.05, "#e9e4d6", false, P_NOFOOT); b(7.685, 1.27, 2.725, 0.03, 0.06, 0.03, "#ffb347", true);
  });
  p3Hang(v);
}

/* --- 15. the chronicles (47-chronicles-admin.js): the frieze's cornice, caps, feet and three brass rails; the registers' crown, dentils, lips, label holders and plinth --- */
function p3Chronicles() {
  { const v = p3Vox("La frise des versions"), WD = "#5a3a1e", e = 63 & ~2;
    p3m(v, "wood", () => { v.box(-25.82, F + 4.05, 141.52, 0.36, 0.07, 10.96, sh(WD, 1.2), false, 63); v.box(-25.58, F + 0.35, 141.8, 0.05, 0.1, 10.4, sh(WD, 0.8), false, e); });
    p3m(v, false, () => {
      for (const z of [141.57, 152.17]) { v.box(-25.79, F + 4.12, z, 0.28, 0.06, 0.26, P_BRASS, false, P_NOFOOT); v.box(-25.78, F, z + 0.0 - 0.02, 0.26, 0.1, 0.24, sh(WD, 0.6), false, P_NOFOOT); for (const y of [0.5, 2, 3.5]) p3Dot(v, 0, -25.54, z + 0.07, F + y, P_NAIL, 0.06, 0.012); }
      // a brass rail under each row of sheets (and where a third row would come)
      for (const y of [2.8, 1.75, 0.7]) { v.box(-25.58, y, 141.82, 0.045, 0.03, 10.36, P_BRASS, false, e); for (let z = 142; z < 152.2; z += 1.8) v.box(-25.58, y - 0.05, z, 0.03, 0.05, 0.04, sh(P_BRASS, 0.7), false, e); }
      for (let z = 142.0; z < 152.1; z += 0.5) v.box(-25.54, F + 3.78, z, 0.02, 0.06, 0.12, sh(WD, 0.7), false, e); // dentils under the top rail
    });
    p3Hang(v); }
  { const v = p3Vox("Les registres"), WD = "#4a2f18", zf = 141.64, e = 63 & ~32;
    p3m(v, "wood", () => { v.box(-24.16, F + 3.3, 141.03, 9.32, 0.09, 0.68, sh(WD, 1.25), false, 63); v.box(-24.1, F, zf + 0.01, 9.2, 0.1, 0.035, sh(WD, 0.75), false, e & ~8); });
    p3m(v, false, () => {
      for (let x = -23.95; x < -15.1; x += 0.3) v.box(x, F + 3.12, zf, 0.12, 0.09, 0.03, sh(WD, 0.8), false, e);
      for (let k = 0; k <= 3; k++) { const y = F + 0.5 + k * LEDGERS.dy - 0.08 - (k === 3 ? 0.1 : 0); v.box(-24, y + 0.02, zf, 9, 0.04, 0.012, sh("#5a3a1e", 1.3), false, e); if (k < 3) for (let x = -23.3; x < -15.4; x += 1.5) v.box(x, y + 0.008, zf + 0.012, 0.26, 0.064, 0.01, P_BRASS, false, e).box(x + 0.03, y + 0.02, zf + 0.022, 0.2, 0.04, 0.004, "#f3f0e7", false, 16); }
      for (const x of [-24.1, -15.02]) { for (const y of [0.3, 1.6, 2.8]) p3Dot(v, 2, 141.65, x + 0.03, F + y, P_NAIL, 0.06); v.box(x - 0.01, F, zf - 0.02, 0.14, 0.12, 0.04, P_BRASS, false, e & ~8); }
    });
    p3Hang(v); }
}

/* --- 16. the tapestry (79-keep-rooms.js): finials on its rod, three iron brackets, a valance above with a gold edge --- */
function p3Tapestry() {
  const v = p3Vox("La tapisserie de son histoire"), Y = KY, e = 63 & ~2, G = P_BRASS; v.surf = false;
  for (const z of [-27.11, -15.25]) v.box(-9.98, Y + 6.29, z + (z < -20 ? 0 : 0), 0.18, 0.18, 0.16, G, false, 63).box(-9.96, Y + 6.31, z < -20 ? z - 0.08 : z + 0.16, 0.14, 0.14, 0.08, sh(G, 1.15), false, 63);
  for (const z of [-24.05, -21.1, -18.1]) v.box(-10, Y + 6.44, z, 0.2, 0.05, 0.06, P_IRON, false, e).box(-10, Y + 6.49, z, 0.05, 0.18, 0.06, P_IRON, false, e);
  p3m(v, "wood", () => v.box(-10, Y + 6.72, -27.0, 0.07, 0.3, 11.8, "#4a2f18", false, e));
  v.box(-9.93, Y + 6.72, -27.0, 0.012, 0.05, 11.8, G, false, e); for (let z = -26.95; z < -15.3; z += 0.4) v.box(-9.93, Y + 6.66, z, 0.012, 0.06, 0.2, G, false, e);
  for (let z = -26.6; z < -15.4; z += 1.4) v.box(-9.93, Y + 6.84, z, 0.012, 0.1, 0.1, sh(G, 1.15), false, e);
  p3Hang(v);
}

/* --- 17. the Greffier's desk (79-waiting-spells.js): a brass gallery along its back, brass on its corners and feet, a candle each side of the portrait --- */
function p3Rules() {
  const v = p3Vox("Quand je lis vos messages"), x0 = RD.x, z0 = RD.z0, G = P_BRASS; v.surf = false;
  for (let z = z0 + 0.04; z < z0 + RD.w; z += 0.515) v.box(x0 + 0.01, RD.y, z, 0.03, 0.09, 0.03, G, false, P_NOFOOT);
  v.box(x0 + 0.005, RD.y + 0.09, z0 + 0.02, 0.04, 0.025, RD.w - 0.04, sh(G, 1.15), false, 63);
  for (const z of [z0 - 0.004, z0 + RD.w - 0.086]) { v.box(x0 + RD.d - 0.086, RD.y - 0.104, z, 0.09, 0.118, 0.09, G, false, 63); v.box(x0 + RD.d - 0.066, F, z + 0.01, 0.07, 0.1, 0.07, G, false, P_NOFOOT); }
  for (let i = 0; i < 3; i++) v.box(x0 + RD.d - 0.06, 0.46, rdZ(i) - RD.pitch / 2 - 0.02, 0.02, 0.36, 0.04, sh("#4a2f18", 0.7), false, 63 & ~2); // a stile between two plates
  for (const z of [-5.3, -3.38]) { // the sconces
    v.box(29, 1.62, z - 0.08, 0.02, 0.26, 0.16, P_IRON, false, 63 & ~2).box(29.02, 1.7, z - 0.02, 0.18, 0.04, 0.04, P_IRON, false, 63 & ~2).box(29.14, 1.74, z - 0.06, 0.12, 0.03, 0.12, G, false, 63);
    v.box(29.17, 1.77, z - 0.03, 0.06, 0.2, 0.06, "#e9e4d6", false, P_NOFOOT).box(29.185, 1.97, z - 0.015, 0.03, 0.06, 0.03, "#ffb347", true);
  }
  p3Hang(v);
}

export function init() {
/*RUN*/
p3Well(); p3Graveyard(); p3Board(); p3Crier(); p3Piles();
  p3Engine(); p3Boiler(); if (!SEW.on) p3Sewers(); p3Register(); p3Chronicles(); p3Tapestry(); p3Rules();
  for (const b of buildings) if (b.kind === "salon") p3DayBoard(b);
  { const fill0 = fillVault; set_fillVault(() => { fill0(); p3Vault(); }); p3Vault(); }
}
