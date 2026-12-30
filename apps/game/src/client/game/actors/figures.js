import { T } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { FACES, HASH, Vox, add, dispose, hv, sh } from "../engine/three-setup.js";
import { SPC, SPR } from "./units.js";
import { grainOf } from "./figures-grain.js";
import { F } from "../world/buildings.js";
import { person, player, stride } from "./people.js";

/* ---------- drawn detail on who lives here and what they handle: people, the ARCHIVE units, the data objects (letters, piles, scrolls…) ----------
   Léo's picks of 25/12 (choix/textures.html): people 3 « Accessoire », units 3 « Demi-pixel », objects 3 « Objets riches ».
   Everything is drawn on the grid of 16 points a metre (a unit: on the half-pixel of its sprite), in flat colours: never a tile on any of these
   (surf = false). No two faces of different colours share a plane: what is laid on a face stands 4 mm or more proud of it (#figcheck counts them).
   */
export const FIG_BRASS = "#d9b84a", FIG_LEATHER = "#3a2a1c", FIG_PAPER = "#f3f0e7", FIG_PAPER2 = "#d9d4c4", FIG_INK = "#33333b", FIG_SEAL = "#b3202f";
export const FIG_TROUSERS = ["#2b3350", "#3a2f2a", "#2f3a33", "#3b3b45", "#4a3a2a"], FIG_SCARF = ["#b3202f", "#1d4f7a", "#1f6a45", "#7a5400", "#7a5ab8"];
export const figH = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.3) * 43758.5453; return s - Math.floor(s); }, figQ = (n) => Math.round(n * 16) / 16;
export const figVox = () => { const v = new Vox(); v.surf = false; return v; };
// which faces of a box are drawn (FACES, 10-three.js): what is laid flat on a face has no back
const FIG_F = { front: 63 & ~32, back: 63 & ~16, up: 63 & ~8, noFoot: 63 & ~8 };

/* --- someone: the same build and the same pivots as person() (50-people.js), so stride(), the seats and the emotes move him the same.
   From the name: trousers, the side of the parting, the clothes (waistcoat, buttoned tunic or braces) and one accessory (hat, scarf, apron, satchel).
   Skin, hair and shirt are drawn as before (the avatar's for a member, 48-looks.js). 5 meshes as before: the body, two legs, two arms --- */

/* --- an ARCHIVE unit: the same 16 × 16 sprite as unit() (30-units.js), given depth. The shell stands proud, the dark face is set in, the visor
   deeper still; the back is a closed shell with cooling slots, a port and its light, a cable; two feet, a seam and a grip on each side; on the
   half-pixel: the bright heart of the eyes, the keys, a glint on the glass, the four corners of the shell --- */
export function figUnit(n, px = 0.13) {
  const g = new T.Group(), body = new T.Group(), b = figVox(), ev = figVox(), S_ = SPR[n], shell = SPC.w, at = (r, c) => S_[r]?.[c] ?? ".";
  const rowsW = S_.map((row, i) => (row.includes("w") && i >= 3 ? i : -1)).filter((i) => i >= 0), top = Math.min(...rowsW), bot = Math.max(...rowsW);
  S_.forEach((row, r) => {
    if (r >= 13 && !row.includes("p")) return; // the sprite's drawn shadow: the sun does it here
    for (let c = 0; c < 16;) {
      const ch = row[c]; let e = c; while (e < 16 && row[e] === ch) e++;
      const x = (c - 8) * px, w = (e - c) * px, y = (15 - r) * px, c0 = c; c = e;
      if (ch === ".") continue;
      // the aerial's stem: grey, a pixel deep (under the Portraitiste's brush, which stands at the front: there too)
      if (r < 3 && ch !== "r" && ch !== "p") b.box(x, y, at(r - 1, c0) === "p" ? 2 * px : -px * 0.5, w, px, px, ch === "w" ? "#b9b9c4" : SPC[ch]);
      else if (ch === "w") b.box(x, y, -3 * px, w, px, 6 * px, r === top ? "#f6f6fa" : r === bot ? sh(shell, 0.82) : shell);
      else if (ch === "k") b.box(x, y, -2.6 * px, w, px, 5.3 * px, SPC.k);
      else if (ch === "V") b.box(x, y, -2.6 * px, w, px, 4.9 * px, SPC.V);
      else if (ch === "E") { b.box(x, y, -2.6 * px, w, px, 4.9 * px, SPC.k); ev.box(x, y, 2.3 * px, w, px, 0.35 * px, SPC.E, true); ev.box(x + px * 0.25, y + px * 0.25, 2.65 * px, w - px * 0.5, px * 0.5, 0.06 * px, "#ffb0b6", true, FIG_F.front); }
      else if (ch === "g") { b.box(x, y, -2.6 * px, w, px, 5 * px, SPC.k); b.box(x, y + px * 0.25, 2.4 * px, w, px * 0.5, 0.3 * px, "#8a8a96", false, FIG_F.front); }
      else if (ch === "r") b.box(x, y, -px, w, px, 2 * px, SPC.r, true);
      else if (ch === "p") b.box(x, y, 2 * px, w, px, px, SPC.p);
      else if (ch === "i") b.box(x, y, 2 * px, w, px, px, SPC.p).box(x, y, 3 * px, w, px, 0.2 * px, SPC.i, false, FIG_F.front);
      else b.box(x, y, -3 * px, w, px, 6 * px, SPC[ch]);
    }
  });
  // the back: a closed shell (the old one showed the dark face again), a hair proud of the shell's rim
  const kr = S_.map((row, i) => (row.includes("k") ? i : -1)).filter((i) => i >= 0), k0 = Math.min(...kr), k1 = Math.max(...kr), kc0 = Math.min(...kr.map((i) => S_[i].indexOf("k"))), kc1 = Math.max(...kr.map((i) => S_[i].lastIndexOf("k")));
  const bx = (kc0 - 8) * px, bw = (kc1 + 1 - kc0) * px, by = (15 - k1) * px, bh = (k1 + 1 - k0) * px;
  b.box(bx + 0.03 * px, by + 0.03 * px, -3.05 * px, bw - 0.06 * px, bh - 0.06 * px, 0.55 * px, sh(shell, 0.9), false, FIG_F.back);
  for (let i = 0; i < 3 && bh - (2 + i * 1.5) * px >= px * 0.99; i++) b.box(bx + px, by + bh - (2 + i * 1.5) * px, -3.15 * px, bw * 0.45, px * 0.5, 0.12 * px, SPC.k, false, FIG_F.back); // cooling slots
  b.box(bx + bw - 2.5 * px, by + px, -3.17 * px, 1.5 * px, 1.5 * px, 0.14 * px, SPC.g, false, FIG_F.back).box(bx + bw - 2 * px, by + 1.5 * px, -3.25 * px, 0.5 * px, 0.5 * px, 0.1 * px, SPC.r, true, FIG_F.back); // a port and its light
  b.box(bx + px * 2, by + px * 0.5, -3.25 * px, px * 0.5, px * 0.5, 0.2 * px, SPC.k).box(bx + px * 2, by - px * 1.2, -3.25 * px, px * 0.5, px * 1.7, 0.5 * px, SPC.k); // a cable, down from the back
  // the sides, where the sprite leaves them free (the Crieur's sound waves, the Greffier's quill stand there)
  const free = (c, r0, r1) => { for (let r = r0; r <= r1; r++) if (at(r, c) !== ".") return false; return true; }, cL = kc0 - 2, cR = kc1 + 2;
  for (const s of [-1, 1]) {
    const xo = s > 0 ? bx + bw + px : bx - px, c = s > 0 ? cR : cL; // the shell's outer face on that side
    b.box(xo - 0.02 * px, by + px, -2 * px, 0.04 * px, bh - 2 * px, 0.25 * px, sh(shell, 0.7)); // a seam
    b.box(s > 0 ? bx + bw + px * 0.2 : bx - px * 1.2, by - 1.6 * px, -1.5 * px, px, 0.6 * px, 3 * px, SPC.k); // a foot
    if (free(c, k0, k1)) b.box(s > 0 ? xo : xo - 0.5 * px, by + bh * 0.4, -px, 0.5 * px, 2 * px, 2 * px, "#b9b9c4"); // a grip
  }
  // the shell's four cut corners, each filled on the half-pixel
  for (const [c, r, sx, sy] of [[kc0 - 1, k1 + 1, -1, -1], [kc1 + 1, k1 + 1, 1, -1], [kc0 - 1, k0 - 1, -1, 1], [kc1 + 1, k0 - 1, 1, 1]]) {
    if (at(r, c) !== "." || at(r, c - sx) !== "w" || at(r - sy, c) !== "w") continue;
    b.box(sx > 0 ? bx + bw : bx - px * 0.5, sy > 0 ? by + bh : by - px * 0.5, -3 * px, px * 0.5, px * 0.5, 6 * px, "#9a9aa6");
  }
  // a glint on the glass, top left of the visor, where no eye is lit
  if (at(k0 + 1, kc0 + 1) === "V") b.box(bx + px * 1.5, by + bh - px * 2.5, 2.3 * px, px * 0.5, px * 1.5, 0.05 * px, "#33333f", false, FIG_F.front);
  if (at(k0 + 1, kc0 + 2) === "V") b.box(bx + px * 2, by + bh - px * 2, 2.3 * px, px * 0.5, px, 0.05 * px, "#33333f", false, FIG_F.front);
  const eyes = ev.build(); body.add(b.build(), eyes); g.add(body);
  g.userData = { unit: n, body, eyes, px, ph: n * 1.7 }; return grainOf(g); // a finer grain on it: 31-zz-grain.js
}

/* --- the data objects that travel (GEO, 55-flows.js): each drawn on the grid, around its own middle --- */
const FIG_DATA = {
  // an envelope: its flap drawn as a V in steps, a wax seal in two tones, a stamp and the address
  letter: (p, x, y, z, body = FIG_PAPER, seal = FIG_SEAL) => {
    const edge = sh(body, 0.86), fold = sh(body, 0.8), w = 0.875, d = 0.5625, { up } = FIG_F;
    p.box(x - w / 2, y, z - d / 2, w, 0.0625, d, edge).box(x - w / 2, y + 0.0625, z - d / 2, w, 0.0625, d, body);
    const t = y + 0.125;
    for (let i = 0; i < 5; i++) p.box(x - w / 2 + i * 0.0625, t, z - d / 2 + i * 0.0625, 0.125, 0.008, 0.0625, fold, false, up).box(x + w / 2 - 0.125 - i * 0.0625, t, z - d / 2 + i * 0.0625, 0.125, 0.008, 0.0625, fold, false, up);
    p.box(x - 0.125, t, z + 0.03, 0.25, 0.03, 0.25, seal, false, up).box(x - 0.0625, t + 0.03, z + 0.09, 0.125, 0.015, 0.125, sh(seal, 1.3), false, up);
    p.box(x + 0.26, t, z - 0.25, 0.125, 0.01, 0.1875, "#1d4f7a", false, up).box(x + 0.28, t + 0.01, z - 0.23, 0.085, 0.004, 0.1475, "#9fd0f0", false, up);
    for (let i = 0; i < 2; i++) p.box(x - 0.365, t, z - 0.2 + i * 0.09, 0.235, 0.006, 0.03, sh(body, 0.6), false, up);
  },
  // an answer: a corner mark, it goes back to someone
  reply: (p, x, y, z) => { FIG_DATA.letter(p, x, y, z, "#ff4757", "#f3f0e7"); const t = y + 0.125; p.box(x - 0.375, t, z + 0.16, 0.1875, 0.008, 0.0625, FIG_PAPER, false, FIG_F.up).box(x - 0.375, t, z + 0.1, 0.0625, 0.008, 0.06, FIG_PAPER, false, FIG_F.up); },
  // a sealed one (a secret): a band on each side of its gold seal
  sealed: (p, x, y, z) => { FIG_DATA.letter(p, x, y, z, "#2b2b45", "#f5d76e"); p.box(x - 0.4375, y + 0.125, z - 0.03, 0.3, 0.012, 0.06, "#4a4a70", false, FIG_F.up).box(x + 0.1375, y + 0.125, z - 0.03, 0.3, 0.012, 0.06, "#4a4a70", false, FIG_F.up); },
  // a crumpled sheet: facets of three papers, dark creases between them
  wad: (p, x, y, z) => {
    const C = ["#d8d0ba", "#c2baa4", "#e6dfcc", "#b3ab96"];
    p.box(x - 0.1875, y, z - 0.1875, 0.375, 0.3125, 0.375, C[0]).box(x - 0.25, y + 0.0625, z - 0.125, 0.125, 0.1875, 0.25, C[1]).box(x + 0.125, y + 0.125, z - 0.25, 0.125, 0.25, 0.25, C[2]).box(x - 0.125, y + 0.3125, z - 0.0625, 0.25, 0.0625, 0.1875, C[2]).box(x - 0.0625, y + 0.0625, z + 0.1875, 0.1875, 0.1875, 0.0625, C[3]).box(x - 0.125, y + 0.125, z - 0.25, 0.1875, 0.125, 0.0625, C[1]);
    p.box(x - 0.1925, y + 0.1875, z - 0.0625, 0.39, 0.03, 0.0625, "#8f8873").box(x, y + 0.3125, z - 0.1925, 0.0625, 0.005, 0.39, "#8f8873");
    p.box(x + 0.0625, y + 0.375, z, 0.125, 0.0625, 0.125, C[0]).box(x - 0.3125, y, z + 0.0625, 0.0625, 0.0625, 0.125, C[3]).box(x - 0.1875, y + 0.25, z + 0.1875, 0.125, 0.02, 0.0075, FIG_INK, false, FIG_F.front);
  },
  // a ticket: notched ends, the Portier's stamp on it, its number in three strokes
  ticket: (p, x, y, z) => {
    const c = "#c9c9d2", red = "#8a2a33", { up } = FIG_F;
    p.box(x - 0.1875, y, z - 0.125, 0.375, 0.0625, 0.25, c).box(x - 0.25, y, z - 0.125, 0.0625, 0.0625, 0.0625, c).box(x - 0.25, y, z + 0.0625, 0.0625, 0.0625, 0.0625, c).box(x + 0.1875, y, z - 0.125, 0.0625, 0.0625, 0.0625, c).box(x + 0.1875, y, z + 0.0625, 0.0625, 0.0625, 0.0625, c);
    const t = y + 0.0625; p.box(x - 0.125, t, z - 0.0625, 0.1875, 0.006, 0.03, red, false, up).box(x - 0.125, t, z + 0.04, 0.1875, 0.006, 0.03, red, false, up).box(x - 0.125, t, z - 0.0325, 0.03, 0.006, 0.0725, red, false, up).box(x + 0.0325, t, z - 0.0325, 0.03, 0.006, 0.0725, red, false, up);
    for (let i = 0; i < 3; i++) p.box(x + 0.11, t, z - 0.09 + i * 0.0625, 0.02, 0.006, 0.03, "#7d7d8c", false, up);
    p.box(x - 0.07, t, z - 0.015, 0.08, 0.007, 0.03, red, false, up);
  },
  // a scroll: round in steps, its two ends rolled on a wooden rod, a ribbon and its knot, a corner of the sheet let loose with two lines on it
  scroll: (p, x, y, z, body = "#e9e4d6", tie = FIG_SEAL) => {
    const e = sh(body, 0.84);
    p.box(x - 0.375, y + 0.0625, z - 0.125, 0.75, 0.125, 0.25, body).box(x - 0.375, y, z - 0.0625, 0.75, 0.25, 0.125, body);
    for (const s of [-1, 1]) p.box(s > 0 ? x + 0.375 : x - 0.385, y + 0.0625, z - 0.0625, 0.01, 0.125, 0.125, e).box(s > 0 ? x + 0.385 : x - 0.45, y + 0.09, z - 0.03, 0.065, 0.0625, 0.0625, "#6b4527");
    p.box(x - 0.0625, y + 0.05, z - 0.135, 0.125, 0.15, 0.27, tie).box(x - 0.0625, y - 0.01, z - 0.07, 0.125, 0.27, 0.14, tie).box(x - 0.09, y + 0.26, z - 0.03, 0.18, 0.05, 0.0625, sh(tie, 1.25));
    p.box(x + 0.125, y, z + 0.125, 0.25, 0.02, 0.125, body).box(x + 0.16, y + 0.02, z + 0.16, 0.18, 0.004, 0.02, sh(body, 0.6), false, FIG_F.up).box(x + 0.16, y + 0.02, z + 0.2, 0.12, 0.004, 0.02, sh(body, 0.6), false, FIG_F.up);
  },
  order: (p, x, y, z) => FIG_DATA.scroll(p, x, y, z, "#ff4757", "#e9e9ee"),
  // coins: round in steps, three in a pile, a rim and its mark on the top one
  coin: (p, x, y, z, c = "#f5d76e") => {
    for (let i = 0; i < 3; i++) {
      const ox = x + [0, 0.0625, -0.03][i], oz = z + [0, -0.03, 0.0625][i], oy = y + i * 0.11;
      p.box(ox - 0.25, oy, oz - 0.125, 0.5, 0.1, 0.25, c, true).box(ox - 0.125, oy, oz - 0.25, 0.25, 0.1, 0.5, c, true).box(ox - 0.1875, oy, oz - 0.1875, 0.375, 0.1, 0.375, c, true);
      if (i === 2) p.box(ox - 0.125, oy + 0.1, oz - 0.125, 0.25, 0.012, 0.25, sh(c, 0.72), true, FIG_F.up).box(ox - 0.03, oy + 0.112, oz - 0.09, 0.06, 0.006, 0.18, "#fff6c9", true, FIG_F.up);
    }
  },
  jeton: (p, x, y, z) => FIG_DATA.coin(p, x, y, z, "#4aa3ff"),
  // a book: boards, the block of pages set in, bands and a clasp, a title plate and its corners, a ribbon
  book: (p, x, y, z, c = "#3d2a4f") => {
    const gold = "#f5d76e", { front } = FIG_F;
    p.box(x - 0.3, y, z - 0.2, 0.6, 0.7, 0.0625, c).box(x - 0.3, y, z + 0.1375, 0.6, 0.7, 0.0625, c).box(x - 0.3, y, z - 0.1375, 0.0625, 0.7, 0.275, c).box(x - 0.2375, y + 0.03, z - 0.1375, 0.5075, 0.64, 0.275, FIG_PAPER);
    for (const by of [0.08, 0.56]) p.box(x - 0.305, y + by, z - 0.205, 0.07, 0.0625, 0.41, gold);
    p.box(x - 0.2, y + 0.4, z + 0.2, 0.4, 0.16, 0.008, gold, false, front).box(x - 0.15, y + 0.46, z + 0.208, 0.3, 0.03, 0.004, c, false, front);
    p.box(x + 0.26, y + 0.3, z - 0.21, 0.06, 0.1, 0.42, gold).box(x - 0.05, y + 0.64, z - 0.1, 0.04, 0.12, 0.02, FIG_SEAL).box(x - 0.2, y + 0.12, z + 0.2, 0.0625, 0.0625, 0.008, gold, false, front).box(x + 0.1375, y + 0.12, z + 0.2, 0.0625, 0.0625, 0.008, gold, false, front);
  },
  // a file: a folder with its tab, sheets showing at the edge, lines, a label, a red marker, a paper clip
  file: (p, x, y, z) => {
    const F_ = "#d9c08a", { up } = FIG_F;
    p.box(x - 0.375, y, z - 0.4375, 0.75, 0.03, 0.875, sh(F_, 0.85)).box(x - 0.35, y + 0.03, z - 0.41, 0.72, 0.03, 0.82, FIG_PAPER).box(x - 0.375, y + 0.06, z - 0.4375, 0.75, 0.02, 0.8, F_).box(x + 0.375, y, z - 0.3, 0.0625, 0.08, 0.25, F_);
    const t = y + 0.08; for (let i = 0; i < 4; i++) p.box(x - 0.28, t, z - 0.34 + i * 0.11, [0.5, 0.38, 0.44, 0.3][i], 0.005, 0.04, FIG_INK, false, up);
    p.box(x - 0.3, t, z + 0.14, 0.3, 0.006, 0.16, FIG_PAPER, false, up).box(x - 0.27, t + 0.006, z + 0.19, 0.2, 0.003, 0.03, FIG_INK, false, up).box(x + 0.1, t, z + 0.16, 0.1875, 0.015, 0.1875, FIG_SEAL, false, up);
    p.box(x + 0.2, t, z - 0.4375, 0.03, 0.01, 0.16, "#8d8d98", false, up).box(x + 0.26, t, z - 0.4375, 0.03, 0.01, 0.12, "#8d8d98", false, up).box(x + 0.2, t, z - 0.2775, 0.09, 0.01, 0.03, "#8d8d98", false, up);
  },
};
const FIG_GEO = {};
// one travelling object, built like GEO[kind].build(false); null for a kind that has no drawing here (plus, minus)
export function figThing(kind) {
  if (!FIG_DATA[kind]) return null;
  if (!FIG_GEO[kind]) { const p = figVox(); FIG_DATA[kind](p, 0, 0, 0); FIG_GEO[kind] = p; }
  return FIG_GEO[kind].build(false);
}

/* --- piles of sheets. A pile says a count: the number of sheets and the pile's height are the caller's, only the drawing changes ---
   Sheets one point thick, two papers in turn, each shifted by one point at most (from its rank: the same pile is drawn the same every time),
   a coloured slip sticking out about one sheet in seven, four lines on the top sheet, a wax seal on it. */
// the day's pile of a decision in its tray (drawBin, 40-castle.js): (x, y, z) the tray's inner corner, `high` the pile's height, col the decision's colour
export function figBin(v, x, y, z, high, col) {
  const tray = "#3a3a44", rim = sh(tray, 1.5), t = 0.0625, layers = Math.round(high / t);
  // the tray's lit rim and its label, on the tray of the room (40-castle.js: walls 0.1 thick, 0.5 high over a 0.2 floor)
  v.box(x - 0.2, y + 0.5, z - 0.1, 2.2, 0.03, 0.1, rim).box(x - 0.2, y + 0.5, z, 0.1, 0.03, 1.5, rim).box(x + 1.9, y + 0.5, z, 0.1, 0.03, 1.5, rim);
  v.box(x + 0.5, y - 0.17, z + 1.5, 0.875, 0.125, 0.02, FIG_PAPER, false, FIG_F.front).box(x + 0.5625, y - 0.14, z + 1.52, 0.125, 0.0625, 0.01, col, false, FIG_F.front).box(x + 0.75, y - 0.125, z + 1.52, 0.5, 0.03, 0.01, FIG_INK, false, FIG_F.front);
  for (let i = 0; i < layers; i++) {
    const ox = figQ((figH(i, x, 1) - 0.5) * 0.1875), oz = figQ((figH(i, z, 2) - 0.5) * 0.125), c = i % 2 ? col : sh(col, 0.84);
    v.box(x + 0.03 + ox, y + i * t, z + 0.125 + oz, 1.75, t, 1.25, c);
    if (ox <= 0 && figH(i, x, 7) < 0.14) v.box(x + 1.78 + ox, y + i * t, z + 0.3 + figQ(figH(i, 3) * 0.8), 0.0625, t, 0.1875, ["#ff4757", "#f5d76e", "#4aa3ff"][i % 3]);
  }
  if (!layers) return;
  const ty = y + layers * t;
  for (let i = 0; i < 4; i++) v.box(x + 0.25, ty, z + 0.3 + i * 0.1875, [1.2, 0.9, 1.1, 0.6][i], 0.004, 0.0625, sh(col, 0.55), false, FIG_F.up);
  v.box(x + 1.3, ty, z + 0.95, 0.25, 0.02, 0.25, FIG_SEAL, false, FIG_F.up).box(x + 1.36, ty + 0.02, z + 1.01, 0.125, 0.01, 0.125, sh(FIG_SEAL, 1.3), false, FIG_F.up);
}
// a conversation's pile on its table (drawTables, 40-castle.js): n sheets, one per message up to 26; it stays inside the pile's hover box
// (x + 0.2 to x + 1.45, z + 0.4 to z + 1.35)
export function figPile(v, x, y, z, n) {
  const t = 0.0625, col = FIG_PAPER;
  for (let i = 0; i < n; i++) {
    const ox = figQ((figH(i, x, 1) - 0.5) * 0.1875), oz = figQ((figH(i, z, 2) - 0.5) * 0.125);
    v.box(x + 0.2625 + ox, y + i * t, z + 0.475 + oz, 1.0625, t, 0.8, i % 2 ? col : sh(col, 0.84));
    if (ox <= 0 && figH(i, x, 7) < 0.14) v.box(x + 1.325 + ox, y + i * t, z + 0.5625 + figQ(figH(i, 3) * 0.5), 0.0625, t, 0.125, ["#ff4757", "#f5d76e", "#4aa3ff"][i % 3]);
  }
  if (!n) return;
  const ty = y + n * t;
  for (let i = 0; i < 4; i++) v.box(x + 0.375, ty, z + 0.5875 + i * 0.125, [0.6875, 0.5, 0.625, 0.375][i], 0.004, 0.0625, sh(col, 0.55), false, FIG_F.up);
  v.box(x + 0.9875, ty, z + 0.9875, 0.1875, 0.02, 0.1875, FIG_SEAL, false, FIG_F.up).box(x + 1.05, ty + 0.02, z + 1.05, 0.0625, 0.01, 0.0625, sh(FIG_SEAL, 1.3), false, FIG_F.up);
}
// a pigeonhole of the rack (drawRack, 68-piles.js): the same n sheets as before (0.016 apart: 26 fill the hole), their edges towards the room
export function figHole(v, x, y, z, n, k) {
  for (let i = 0; i < n; i++) {
    const oz = Math.floor(figH(i, k, 2) * 3) * 0.015;
    v.box(x + 0.08, y + 0.01 + i * 0.016, z + 0.05 + oz, 0.4, 0.016, 0.3, i % 2 ? FIG_PAPER : sh(FIG_PAPER, 0.84), false, 63 & ~1);
    if (figH(i, k, 7) < 0.14) v.box(x + 0.05, y + 0.01 + i * 0.016, z + 0.09 + Math.floor(figH(i, k, 3) * 4) * 0.0625, 0.03, 0.016, 0.0625, ["#ff4757", "#f5d76e", "#4aa3ff"][i % 3], false, 63 & ~1);
  }
  if (!n) return;
  const ty = y + 0.01 + n * 0.016;
  for (let i = 0; i < 2; i++) v.box(x + 0.14 + i * 0.0625, ty, z + 0.11, 0.03, 0.004, [0.1875, 0.125][i], FIG_INK, false, FIG_F.up);
}

/* --- #figcheck: two faces of different colours in one plane, both in the open, flicker (Léo saw it on the hammer and the towers).
   Every figure and object of this file is built and searched: body[data-figcheck] = how many were looked at, and the pairs found (0 wanted).
   A pair counts when a point of the shared patch is not inside a third box --- */
export function figFights(v) {
  const B = v.bx ?? [], out = [], AX = [[0, 1, 2, 3], [0, 1, 2, 0], [1, 0, 2, 4], [1, 0, 2, 1], [2, 0, 1, 5], [2, 0, 1, 2]]; // per face: its axis, the two others, where its plane is
  const colOf = (b, f) => { let k = 0; for (let i = 0; i < f; i++) if (b[9] & (1 << i)) k++; const c = v.q[b[6]][2], o = b[7] + k * 18, s = b[6] === "a" ? FACES[f][2] : 1; return [c[o] / s, c[o + 1] / s, c[o + 2] / s].map((n) => Math.round(n * 200)).join(",") + b[6]; };
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) for (let f = 0; f < 6; f++) {
    const a = B[i], b = B[j]; if (!(a[9] & (1 << f)) || !(b[9] & (1 << f))) continue;
    const [ax, u, w, at] = AX[f]; if (Math.abs(a[at] - b[at]) > 2e-4) continue;
    const u0 = Math.max(a[u], b[u]), u1 = Math.min(a[u + 3], b[u + 3]), w0 = Math.max(a[w], b[w]), w1 = Math.min(a[w + 3], b[w + 3]);
    if (u1 - u0 < 1e-4 || w1 - w0 < 1e-4 || colOf(a, f) === colOf(b, f)) continue;
    // in the open? nine points of the patch, a hair outside the plane
    let open = false; const sgn = at >= 3 ? 1 : -1;
    for (let s = 0; s < 9 && !open; s++) { const q = [0, 0, 0]; q[ax] = a[at] + sgn * 5e-4; q[u] = u0 + ((s % 3) + 0.5) / 3 * (u1 - u0); q[w] = w0 + (Math.floor(s / 3) + 0.5) / 3 * (w1 - w0); open = !B.some((c) => q[0] > c[0] && q[0] < c[3] && q[1] > c[1] && q[1] < c[4] && q[2] > c[2] && q[2] < c[5]); }
    if (open) out.push(`${["+x", "-x", "+y", "-y", "+z", "-z"][f]} ${a.slice(0, 6).map((n) => +n.toFixed(3))} / ${b.slice(0, 6).map((n) => +n.toFixed(3))}`);
  }
  return out;
}

export function init() {
if ((new RegExp("(?:^#|&)figcheck(?:&|$)").test(HASH))) { const figT = setInterval(() => {
  try { if (GATEKEEP.on) return; } catch { return; } clearInterval(figT); // once the world stands
  const bad = [], see = (name, v) => { for (const f of figFights(v)) bad.push(name + " : " + f); }; let n = 0, boxes = 0, combos = new Set();
  // people: the Vox of a body and of each limb, over enough names to meet every clothes × accessory × parting
  const voxOf = (o) => { const l = []; o.traverse((m) => m.userData.vox && m.userData.bx && l.push({ bx: m.userData.bx, q: { a: [null, null, m.children[0].geometry.attributes.color.array] } })); return l; };
  for (let i = 0; i < 160; i++) { const p = person("figcheck " + i); combos.add(Object.values(p.userData.fig).join("")); voxOf(p).forEach((v) => { see("perso " + i + " " + Object.values(p.userData.fig).join(""), v); boxes += v.bx.length; }); n++; dispose(p); }
  for (let u = 1; u <= 9; u++) { const keep = Vox.prototype.build; let got = []; Vox.prototype.build = function (s) { got.push(this); return keep.call(this, s); }; figUnit(u); Vox.prototype.build = keep; got.forEach((v) => see("unité " + u, v)); n++; }
  for (const k in FIG_DATA) { figThing(k); see(k, FIG_GEO[k]); n++; }
  for (const h of [0, 0.4, 2.4]) { const v = figVox(); figBin(v, 28.8, F + 0.2, 21.5, h, "#ff4757"); see("bac " + h, v); n++; }
  for (const k of [1, 7, 26]) { const v = figVox(); figPile(v, 31.4, F + 0.8, -6.4, k); see("pile " + k, v); const w = figVox(); figHole(w, 46.35, 0.45, 1.5, k, k); see("case " + k, w); n += 2; }
  document.body.dataset.figcheck = `${n} objets, ${combos.size} tenues sur 24, ${boxes / 160} boîtes par personne en moyenne | faces qui se battent ${bad.length}${bad.length ? " : " + [...new Set(bad.map((s) => s.replace(/^perso \d+ /, "perso ")))].slice(0, 40).join(" ; ") : ""}`;
}, 200); }
// #figshow: a line-up before you, to look at them all at once (captures): people standing, striding, seated, an arm up; three units; every
// travelling object and a pile on the ground
if (new RegExp("(?:^#|&)figshow(?:[=&]|$)").test(HASH)) { const figT = setInterval(() => {
  try { if (GATEKEEP.on) return; } catch { return; } clearInterval(figT);
  const { x, y, z } = player.position, seen = new Set(); let k = 0;
  // #figshow=u: the nine units instead, from the front, from three quarters and from behind
  if (hv("figshow") === "u") { for (let n = 1; n <= 9; n++) [0, 0.8, 2.6].forEach((rot, j) => { const u = figUnit(n); u.position.set(x - 8.8 + (n - 1) * 2.2, y - 0.3 + j * 1.7, z - 4 - j * 2.2); u.rotation.y = rot; add(u); }); return; }
  for (let i = 0; k < 10 && i < 400; i++) { const p = person("figshow " + i), f = p.userData.fig; if (!f || seen.has(f.extra * 3 + f.style) || (k < 8 && Math.floor(k / 2) !== f.extra)) continue; seen.add(f.extra * 3 + f.style);
    p.position.set(x - 5.4 + k * 1.2, y, z - 3); const L = p.userData.limbs; if (k === 1 || k === 6) stride(p, 1.2, 1); if (k === 3) { L[0].rotation.x = L[1].rotation.x = -1.45; L[2].rotation.x = L[3].rotation.x = -0.5; } if (k === 4) { L[2].rotation.x = -2.7; L[3].rotation.z = 1.2; } if (k === 9) p.rotation.y = Math.PI; if (k === 8) p.rotation.y = 1.2; add(p); k++; }
  [9, 2, 6].forEach((n, i) => { const u = figUnit(n); u.position.set(x - 3 + i * 3, y, z - 6); u.rotation.y = [0, 0.9, Math.PI][i]; add(u); });
  Object.keys(FIG_DATA).forEach((kind, i) => { const g = figThing(kind); g.position.set(x - 5 + i * 1, y + 0.02, z - 1.2); g.rotation.y = 0.25; add(g); });
  const v = figVox(); figPile(v, x + 3.6, y, z - 6.4, 17); figBin(v, x - 8, y + 0.2, z - 6.4, 0.9, "#ff4757"); add(v.build());
}, 200); }
}
