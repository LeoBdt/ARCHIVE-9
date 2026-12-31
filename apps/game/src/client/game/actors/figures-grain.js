import { T } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { BOTS } from "../data/server-data.js";
import { FACES, HASH, MAT, R, cam, hv, nearSolids, scene, sh, simT } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { SPC, SPR } from "./units.js";
import { FIG_BRASS, FIG_LEATHER, figUnit } from "./figures.js";
import { skSh } from "./skin-shade.js";
import { wearPaint } from "./wear-paint.js";
import { SQUARE } from "../world/square.js";
import { person, stride } from "./people.js";
import { OPT } from "../ui/options.js";
import { html, put } from "../../ui/html.ts";

/* ---------- a finer grain on everyone: one drawing at 32 points a metre, shown two ways (Léo's pick of 27/12, choix/grain.html) ----------
   A figure stays what 31-figures.js builds (A: flat boxes on the 16 grid). Its boxes are read back from the Vox (userData.bx, the colours from
   the mesh), and the rules below draw on their faces, a point of 1/32 m at a time, from what the figure is: a person's clothes and accessory,
   a bot member's shell, an ARCHIVE unit's sprite. Nothing at random.
   C « peau dessinée »: the drawing printed in one small picture per figure, carried by A's own boxes (same lighting, hard pixels).
   B « relief »: every run of one colour is a thin box 5 mm proud of the face, laid over C: the same points, the same colours.
   So going from C to B only shows five more meshes (one per limb: they hang from the limb's own group and swing with it): the outline and the
   colours do not change. B is built the first time a figure comes near and kept; everything is freed when the figure leaves the world.
   #grain=a (as before) | b (relief everywhere) | c (drawn skin everywhere) | bc (relief near, drawn skin far); default b; Options: « Détail
   des personnages ». #fps: the counter. #foule=N: N villagers around the square. #graincheck: faces that fight, per kind of figure. */
export let GRAIN;
// called by the builders (person(), 50-people.js; figUnit(), 31-figures.js) on what they return: people, bot members, units
export function grainOf(g) { const u = g.userData; if ((!u.grain) && (u.unit || u.fig || u.wearParts || BOTS.has(u.name))) GRAIN.add(g); return g; }

export function init() {
const SIZE = new T.Vector2();
/* ---------- a finer grain on everyone: one drawing at 32 points a metre, shown two ways (Léo's pick of 27/12, choix/grain.html) ----------
   A figure stays what 31-figures.js builds (A: flat boxes on the 16 grid). Its boxes are read back from the Vox (userData.bx, the colours from
   the mesh), and the rules below draw on their faces, a point of 1/32 m at a time, from what the figure is: a person's clothes and accessory,
   a bot member's shell, an ARCHIVE unit's sprite. Nothing at random.
   C « peau dessinée »: the drawing printed in one small picture per figure, carried by A's own boxes (same lighting, hard pixels).
   B « relief »: every run of one colour is a thin box 5 mm proud of the face, laid over C: the same points, the same colours.
   So going from C to B only shows five more meshes (one per limb: they hang from the limb's own group and swing with it): the outline and the
   colours do not change. B is built the first time a figure comes near and kept; everything is freed when the figure leaves the world.
   #grain=a (as before) | b (relief everywhere) | c (drawn skin everywhere) | bc (relief near, drawn skin far); default b; Options: « Détail
   des personnages ». #fps: the counter. #foule=N: N villagers around the square. #graincheck: faces that fight, per kind of figure. */
GRAIN = (() => {
  const TH = 0.005, PPM = 32, EPS = 0.01, SIDES = ["f", "b", "l", "r"];
  const FK = ["r", "l", "t", null, "f", "b"], BACK = { r: 1, l: 0, t: 3, f: 5, b: 4 }; // FACES[i] -> its key; the face of a thin box that lies on the body
  // face -> axis of i, its size, axis of j, its size, axis of the normal, its size, which side
  const DIM = { f: ["x", "w", "y", "h", "z", "d", 1], b: ["x", "w", "y", "h", "z", "d", -1], r: ["z", "d", "y", "h", "x", "w", 1], l: ["z", "d", "y", "h", "x", "w", -1], t: ["x", "w", "z", "d", "y", "h", 1] };
  const near = (a, b) => Math.abs(a - b) < 1e-5, kc = new T.Color();
  const BRASS = FIG_BRASS, LEATHER = FIG_LEATHER, CLOTH = "#e8e2d2", WHITE = "#f3f0e7", EYE = "#1a1a20";
  const mixc = (a, b, t) => "#" + new T.Color(a).lerp(new T.Color(b), t).getHexString();

  /* ----- the boxes of a Vox group, with their colour (read from the first face drawn: the Vox shades each face by FACES[f][2]) ----- */
  function cellsOf(grp, pi, ppm) {
    const out = [];
    for (const b of grp.userData.bx ?? []) {
      const m = grp.children.find((c) => c.userData.key === b[6]); let f0 = 0; while (f0 < 6 && !(b[9] & (1 << f0))) f0++; if (!m || f0 === 6) continue;
      const C = m.geometry.attributes.color.array, s = b[6] === "a" ? FACES[f0][2] : 1; kc.setRGB(C[b[7]] / s, C[b[7] + 1] / s, C[b[7] + 2] / s);
      out.push({ x: b[0], y: b[1], z: b[2], w: b[3] - b[0], h: b[4] - b[1], d: b[5] - b[2], col: "#" + kc.getHexString(), solid: b[6] === "a", from: b[7], faces: b[9], pi, ppm, g: {} });
    }
    return out;
  }
  function grid(c, k) {
    if (c.g[k]) return c.g[k];
    const [, us, , vs] = DIM[k], W = Math.max(1, Math.round(c[us] * c.ppm)), H = Math.max(1, Math.round(c[vs] * c.ppm));
    return (c.g[k] = { W, H, c, k, px: new Array(W * H).fill(null),
      p(i, j, col) { if (i >= 0 && j >= 0 && i < W && j < H) this.px[j * W + i] = col; return this; },
      r(i, j, w, h, col) { for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) this.p(i + a, j + b, col); return this; },
      row(j, i0, i1, col) { for (let i = i0; i <= Math.min(i1, W - 1); i++) this.p(i, j, col); return this; },
      colm(i, j0, j1, col) { for (let j = j0; j <= Math.min(j1, H - 1); j++) this.p(i, j, col); return this; },
      frame(i0, j0, i1, j1, col) { return this.row(j0, i0, i1, col).row(j1, i0, i1, col).colm(i0, j0, j1, col).colm(i1, j0, j1, col); },
      at(i, j) { return i >= 0 && j >= 0 && i < W && j < H ? this.px[j * W + i] : null; } });
  }
  const span = (G, i0, i1, j0, j1) => { const c = G.c, [ua, us, va, vs] = DIM[G.k]; return [c[ua] + (i0 * c[us]) / G.W, c[ua] + (i1 * c[us]) / G.W, c[va] + (j0 * c[vs]) / G.H, c[va] + (j1 * c[vs]) / G.H]; };
  const plane = (c, k) => { const na = DIM[k][4], ns = DIM[k][5]; return DIM[k][6] > 0 ? c[na] + c[ns] : c[na]; };
  // the box that hides the point (i, j) of a face, or whose own face would lie in the plane of a thin box laid there
  function cover(list, G, i, j) {
    const c = G.c, [ua, us, va, vs, na, ns, s] = DIM[G.k], q = plane(c, G.k) + s * TH, [u0, u1, v0, v1] = span(G, i, i + 1, j, j + 1), e = 1e-4;
    for (const K of list) {
      if (K === c || K.gone || K[na] > q + 0.0049 || K[na] + K[ns] < q - 0.0049) continue;
      if (Math.min(u1, K[ua] + K[us]) - Math.max(u0, K[ua]) > e && Math.min(v1, K[va] + K[vs]) - Math.max(v0, K[va]) > e) return K;
    }
    return null;
  }
  // runs of one colour -> as few rectangles as a simple sweep finds
  function rects(W, H, px) {
    const done = new Uint8Array(W * H), out = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const c = px[j * W + i]; if (c === null || done[j * W + i]) continue;
      let w = 1; while (i + w < W && px[j * W + i + w] === c && !done[j * W + i + w]) w++;
      let h = 1; grow: while (j + h < H) { for (let a = 0; a < w; a++) if (px[(j + h) * W + i + a] !== c || done[(j + h) * W + i + a]) break grow; h++; }
      for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[(j + b) * W + i + a] = 1;
      out.push([i, j, w, h, c]);
    }
    return out;
  }

  /* ================= the rules: a person (figPerson, 31-figures.js) =================
     i runs along x (front, back, top) or z (sides), j goes up (top: along z). The pieces are found by their place and size in figPerson.
     Own rules: the face, the hair (locks, hairline, parting on the side figPerson chose), the three clothes (waistcoat, buttoned tunic, braces),
     the belt and its buckle, sleeves, cuffs, hands, trousers, knees, shoes and soles, the four accessories (hat, scarf, apron, satchel).
     A box no rule knows gets the plain ones (plainOn: a hem, a seam): none today (#graincheck counts them). */
  function plainOn(c) { for (const k of SIDES) { const S = grid(c, k); if (S.W < 4 || S.H < 4) { Reflect.deleteProperty(c.g, k); continue; } S.row(0, 0, S.W - 1, sh(c.col, 0.74)); if (S.W >= 8) S.colm(S.W >> 1, 1, S.H - 1, sh(c.col, 0.84)); } }
  function paintPerson(P, fig) {
    const M = P[0], is = (c, w, h, d) => near(c.w, w) && near(c.h, h) && (d === undefined || near(c.d, d)), take = (list, f) => { const c = list.find((x) => x.solid && !x.id && f(x)); if (c) c.id = 1; return c; }, takeAll = (list, f) => list.filter((x) => x.solid && !x.id && f(x)).map((c) => ((c.id = 1), c));
    const head = take(M, (c) => is(c, 0.5, 0.5, 0.5) && near(c.y, 1.4)), torso = take(M, (c) => is(c, 0.7, 0.575, 0.4)), belt = take(M, (c) => is(c, 0.72, 0.125, 0.42)), cap = take(M, (c) => is(c, 0.54, 0.15, 0.54) && near(c.y, 1.8));
    if (!head || !torso || !cap) { for (const part of P) for (const c of part) if (c.solid) plainOn(c); return; }
    const sk = head.col, hair = cap.col, tc = torso.col, pants = P[1]?.find((c) => is(c, 0.24, 0.7, 0.24))?.col ?? "#2b3350";
    // A's eyes, mouth and nose leave: the drawing replaces them
    for (const c of M) if (near(c.z, 0.25) && c.d <= 0.031 && c.y > 1.4 && c.y < 1.9) c.gone = c.id = 1;
    const hairs = [cap, ...takeAll(M, (c) => c.col === hair && c.y >= 1.5 && c.y < 1.9 && (is(c, 0.54, 0.3, 0.14) || (near(c.w, 0.27) && near(c.d, 0.14)) || near(c.w, 0.03)))];
    takeAll(M, (c) => c.d <= 0.0041 || (near(c.h, 0.02) && near(c.y, 1.95))); // the shade under the chin, the light on the hair: as they are

    /* the face, 16 × 16: eyes of three points with a pupil, brows, a nose, a mouth that smiles, cheeks, ears */
    {
      const F = grid(head, "f"), shade = skSh(sk, 0.82), lip = mixc(sk, "#7a1f24", 0.55), brow = sh(hair, 0.7), blush = mixc(sk, "#d0453a", 0.25);
      F.row(0, 0, 15, skSh(sk, 0.9));
      for (const X of [(i) => i, (i) => 15 - i]) {
        for (const i of [3, 4, 5]) { F.r(X(i), 5, 1, 2, WHITE); F.p(X(i), 8, brow); }
        F.r(X(4), 5, 1, 2, EYE); F.p(X(2), 7, brow); F.p(X(1), 3, blush); F.p(X(2), 3, blush);
      }
      F.colm(8, 4, 6, shade); F.p(7, 4, skSh(sk, 1.1));
      F.row(2, 6, 9, lip); F.p(5, 3, lip); F.p(10, 3, lip); F.row(1, 7, 8, shade);
      for (const k of ["l", "r"]) { const S = grid(head, k); S.row(0, 0, 15, skSh(sk, 0.9)); S.r(6, 3, 3, 4, skSh(sk, 0.84)); S.r(7, 4, 1, 2, skSh(sk, 0.62)); }
      grid(head, "b").row(0, 0, 15, skSh(sk, 0.9));
      // the hairline: under the hair, one column in three ends in a lock one point lower (front, nape, temples)
      for (const k of SIDES) {
        const S = grid(head, k);
        for (let i = 0; i < 16; i++) {
          if ((i * 5 + k.charCodeAt(0)) % 3) continue;
          for (let j = 0, freeJ = -1; j < 16; j++) {
            const K = cover(M, S, i, j);
            if (!K) { freeJ = j; continue; }
            if (hairs.includes(K)) { if (freeJ === j - 1 && S.at(i, freeJ) === null) S.p(i, freeJ, K.col); break; }
          }
        }
      }
    }
    /* hair: locks on the hair's own boxes, a parting on the crown, on the side of the short fringe */
    {
      const dk = sh(hair, 0.68), lt = sh(hair, 1.32);
      for (const c of hairs) {
        for (const k of SIDES) {
          const [, us, , vs] = DIM[k]; if (c[us] < 0.06 || c[vs] < 0.045) continue;
          const S = grid(c, k), { W, H } = S;
          for (let i = 0; i < W; i++) { if (i % 3 === 1) S.colm(i, i % 6 === 1 ? 0 : 1, H - 2, dk); else if (i % 3 === 2 && H >= 4) S.p(i, H - 2, lt); }
        }
        if (c === cap) { const S = grid(c, "t"), { W, H } = S, ip = Math.round(W * (fig.part > 0 ? 0.68 : 0.32)); for (let j = 1; j < H; j += 3) for (let i = 0; i < W; i++) if ((i + j) % 7) S.p(i, j, sh(hair, 0.82)); S.colm(ip, Math.floor(H / 3), H - 1, dk); }
      }
    }
    /* the chest, 22 × 18 in front and behind, 13 × 18 on the sides. Any cloth: a hem, the side seams, the fold of the back, two folds at the
       waist, the shoulder seams. Then what the clothes are */
    {
      const TF = grid(torso, "f"), TB = grid(torso, "b"), dk = sh(tc, 0.74), lt = sh(tc, 1.22), brassDot = (c) => grid(c, "f").p(1, 0, sh(BRASS, 0.55)).p(0, 1, sh(BRASS, 1.3));
      for (const k of SIDES) grid(torso, k).row(0, 0, 99, dk);
      for (const k of ["l", "r"]) grid(torso, k).colm(6, 1, 17, dk);
      TB.colm(11, 2, 13, dk); TF.colm(4, 1, 5, dk).colm(17, 1, 5, dk);
      for (const S of [TF, TB]) S.row(15, 0, 2, dk).row(15, 19, 21, dk);
      if (fig.style === 0) {
        // a waistcoat: the edge of its opening, a hem, a welt pocket and its lit flap, the armhole; shirt buttons and the collar's tips between
        // the panels; behind: the middle seam, a half belt and its two buttons
        for (const c of takeAll(M, (c) => is(c, 0.25, 0.575, 0.02))) { const S = grid(c, "f"), W = S.W, H = S.H, left = c.x < 0, d2 = sh(c.col, 0.7); S.colm(left ? W - 1 : 0, 0, H - 1, d2).row(0, 0, W - 1, d2).row(5, 2, 5, sh(c.col, 0.6)).row(6, 2, 5, sh(c.col, 1.35)).colm(left ? 0 : W - 1, 12, H - 1, sh(c.col, 0.82)); }
        const strip = take(M, (c) => is(c, 0.2, 0.575, 0.01)); if (strip) { const S = grid(strip, "f"); S.colm(2, 0, S.H - 1, sh(strip.col, 0.86)); for (const j of [2, 6, 10, 14]) S.p(3, j, sh(strip.col, 0.5)); S.p(1, 15, sh(strip.col, 0.7)).p(4, 15, sh(strip.col, 0.7)); }
        const back = take(M, (c) => is(c, 0.7, 0.575, 0.02)); if (back) { const S = grid(back, "b"), d2 = sh(back.col, 0.7); S.row(0, 0, S.W - 1, d2).colm(11, 1, S.H - 1, d2).row(6, 7, 14, d2).p(7, 6, BRASS).p(14, 6, BRASS).colm(0, 12, S.H - 1, sh(back.col, 0.82)).colm(S.W - 1, 12, S.H - 1, sh(back.col, 0.82)); }
      } else if (fig.style === 1) {
        // a tunic: stitches along the placket, a breast pocket with its button, an open collar, shaded buttons; a yoke behind
        for (let j = 1; j <= 10; j += 2) TF.p(9, j, lt).p(12, j, lt);
        TF.row(8, 14, 18, dk).colm(14, 8, 11, dk).colm(18, 8, 11, dk).row(11, 14, 18, dk).p(16, 10, BRASS); TB.row(13, 0, 21, dk);
        take(M, (c) => is(c, 0.0625, 0.5, 0.015));
        const collar = take(M, (c) => is(c, 0.375, 0.0625, 0.02)); if (collar) grid(collar, "f").r(5, 0, 2, 2, sk).p(4, 0, sh(collar.col, 0.7)).p(7, 0, sh(collar.col, 0.7));
        for (const c of takeAll(M, (c) => is(c, 0.0625, 0.0625, 0.01))) brassDot(c);
      } else {
        // braces: stitched, a brass clip at the belt and an adjuster on the chest; the shirt's placket, its buttons and a breast pocket; a yoke
        TF.colm(10, 0, 15, sh(tc, 0.86)); for (const j of [2, 6, 10, 14]) TF.p(11, j, sh(tc, 0.5));
        TF.row(8, 12, 15, dk).colm(12, 8, 11, dk).colm(15, 8, 11, dk).row(11, 12, 15, dk); TB.row(13, 0, 21, dk);
        for (const c of takeAll(M, (c) => is(c, 0.0625, 0.575, 0.015))) { const fr = c.z > 0, S = grid(c, fr ? "f" : "b"), st = sh(LEATHER, 2.1); for (let j = 2; j < S.H; j++) S.p(j % 2, j, st); S.r(0, 0, 2, 2, BRASS); if (fr) S.r(0, 12, 2, 1, BRASS); }
      }
      /* the belt: a stitched edge, three holes, the trousers' loops; a glint on the buckle */
      if (belt) {
        const st = sh(LEATHER, 2.1), F = grid(belt, "f"), B = grid(belt, "b");
        for (const k of SIDES) { const S = grid(belt, k); for (let i = 0; i < S.W; i += 2) S.p(i, S.H - 1, st).p(i + 1, 0, st); }
        for (const i of [15, 17, 19]) F.p(i, 2, sh(BRASS, 0.7));
        for (const i of [3, 19]) F.colm(i, 0, 3, pants); for (const i of [3, 11, 19]) B.colm(i, 0, 3, pants);
        const buckle = take(M, (c) => is(c, 0.125, 0.125, 0.02) && c.col === BRASS); if (buckle) grid(buckle, "f").p(0, 3, sh(BRASS, 1.3)).p(3, 0, sh(BRASS, 0.6));
        take(M, (c) => is(c, 0.0625, 0.0625, 0.005));
      }
    }
    /* the accessory */
    if (fig.extra === 0) {
      // a straw hat: rings and spokes on the brim, a stitched edge; the crown woven, a crease on top; the band stitched, with a brass buckle
      const brim = take(M, (c) => is(c, 0.75, 0.0625, 0.75)), crown = take(M, (c) => is(c, 0.44, 0.1775, 0.44)), band = take(M, (c) => is(c, 0.45, 0.0625, 0.45));
      if (brim) { const S = grid(brim, "t"), W = S.W, d2 = sh(brim.col, 0.76); S.frame(1, 1, W - 2, S.H - 2, d2); for (let i = 3; i < W - 3; i += 3) S.p(i, 3, d2).p(i, S.H - 4, d2).p(3, i, d2).p(W - 4, i, d2); for (const k of SIDES) { const E = grid(brim, k); for (let i = 0; i < E.W; i += 2) E.p(i, 0, d2); } }
      if (crown) { const d2 = sh(crown.col, 0.8); for (const k of SIDES) { const S = grid(crown, k); for (let j = 2; j < S.H; j++) for (let i = j % 2; i < S.W; i += 2) S.p(i, j, d2); } const S = grid(crown, "t"); S.frame(1, 1, S.W - 2, S.H - 2, d2).colm(S.W >> 1, 3, S.H - 4, sh(crown.col, 0.66)); }
      if (band) { for (const k of SIDES) { const S = grid(band, k); for (let i = 0; i < S.W; i += 2) S.p(i, 1, sh(LEATHER, 2.1)); } grid(band, "f").r(9, 0, 2, 2, BRASS); }
    } else if (fig.extra === 1) {
      // a knitted scarf: ribs, a fold around the neck; two stripes on the end, a fringe at its foot
      const ring = take(M, (c) => is(c, 0.54, 0.11, 0.54)), end = take(M, (c) => is(c, 0.14, 0.3, 0.04)), tip = take(M, (c) => is(c, 0.14, 0.05, 0.04));
      if (ring) { const d2 = sh(ring.col, 0.76); for (const k of SIDES) { const S = grid(ring, k); for (let i = 1; i < S.W; i += 2) S.colm(i, 0, S.H - 1, d2); S.row(S.H - 1, 0, S.W - 1, sh(ring.col, 1.2)); } const S = grid(ring, "t"); for (let i = 1; i < S.W; i += 2) S.p(i, 0, d2).p(i, S.H - 1, d2).p(0, i, d2).p(S.W - 1, i, d2); }
      if (end) { const S = grid(end, "f"), d2 = sh(end.col, 0.76); for (let i = 1; i < S.W; i += 2) S.colm(i, 0, S.H - 1, d2); S.row(2, 0, S.W - 1, sh(end.col, 1.3)).row(4, 0, S.W - 1, sh(end.col, 1.3)); }
      if (tip) { const S = grid(tip, "f"); for (let i = 1; i < S.W; i += 2) S.colm(i, 0, S.H - 1, sh(tip.col, 0.55)); }
    } else if (fig.extra === 2) {
      // an apron: hems, its ties at the waist, a crease; a stitched pocket in two halves; the straps' seams
      const panel = take(M, (c) => is(c, 0.44, 0.5, 0.025)), pocket = take(M, (c) => is(c, 0.25, 0.125, 0.01));
      if (panel) { const S = grid(panel, "f"), d2 = sh(panel.col, 0.8); S.row(0, 0, S.W - 1, d2).colm(0, 1, S.H - 1, d2).colm(S.W - 1, 1, S.H - 1, d2).row(11, 1, S.W - 2, sh(panel.col, 0.88)).colm(S.W >> 1, 12, S.H - 1, sh(panel.col, 0.92)).row(S.H - 1, 2, S.W - 3, d2); }
      if (pocket) { const S = grid(pocket, "f"), d2 = sh(pocket.col, 0.72); S.row(S.H - 1, 0, S.W - 1, d2).colm(S.W >> 1, 0, S.H - 2, d2); for (let i = 0; i < S.W; i += 2) S.p(i, 0, d2); }
      for (const c of takeAll(M, (c) => is(c, 0.0625, 0.18, 0.025))) { const S = grid(c, "f"); S.colm(c.x < 0 ? 1 : 0, 0, S.H - 1, sh(c.col, 0.8)); }
    } else {
      // a satchel: the strap's stitches; the bag's stitched edge and a pocket seam, the flap's edge, a glint on the clasp
      const bag = take(M, (c) => is(c, 0.1, 0.25, 0.29)), flap = take(M, (c) => is(c, 0.11, 0.075, 0.3)), clasp = take(M, (c) => is(c, 0.03, 0.0625, 0.0625));
      for (const c of takeAll(M, (c) => is(c, 0.125, 0.0625, 0.03))) { const S = grid(c, "f"); S.p(0, 1, sh(c.col, 1.9)).p(2, 1, sh(c.col, 1.9)).p(1, 0, sh(c.col, 0.6)).p(3, 0, sh(c.col, 0.6)); }
      if (bag) { const S = grid(bag, "r"), st = sh(bag.col, 1.6), d2 = sh(bag.col, 0.7); for (let i = 0; i < S.W; i += 2) S.p(i, 0, st); for (let j = 0; j < S.H; j += 2) S.p(0, j, st).p(S.W - 1, j, st); S.row(3, 2, S.W - 3, d2); for (const k of ["f", "b"]) grid(bag, k).colm(1, 0, 7, d2); }
      if (flap) { const S = grid(flap, "r"); S.row(0, 0, S.W - 1, sh(flap.col, 0.62)); for (let i = 1; i < S.W; i += 2) S.p(i, S.H - 1, sh(flap.col, 1.6)); }
      if (clasp) grid(clasp, "r").p(0, 1, sh(BRASS, 1.3)).p(1, 0, sh(BRASS, 0.55));
    }
    /* arms: the sleeve's seam, an elbow patch and a crease, the shoulder seam, a button on the cuff; the fingers, the thumb, the knuckles.
       Nothing on the face that looks at the chest */
    for (const pi of [3, 4]) {
      const part = P[pi] ?? [], sd = pi === 3 ? -1 : 1, outer = sd < 0 ? "l" : "r";
      const sl = take(part, (c) => is(c, 0.18, 0.5, 0.24)), hand = take(part, (c) => is(c, 0.18, 0.12, 0.24)), cuff = take(part, (c) => near(c.h, 0.0625) && near(c.w, 0.19));
      if (sl) {
        const k = sl.col, H = grid(sl, "f").H, dk = sh(k, 0.74);
        grid(sl, outer).colm(3, 0, H - 1, dk);
        grid(sl, "b").r(1, 6, 4, 3, dk).r(2, 7, 2, 1, sh(k, 1.15));
        grid(sl, "f").row(7, 1, 4, dk).row(9, 0, 1, dk);
        for (const f of ["f", "b", outer]) grid(sl, f).row(H - 1, 0, 9, dk);
      }
      if (cuff) grid(cuff, outer).p(2, 0, BRASS);
      if (hand) { const S = grid(hand, outer), c = sh(hand.col, 0.7); for (const i of [1, 3, 5]) S.colm(i, 0, 1, c); grid(hand, "f").colm(sd < 0 ? 4 : 1, 0, 2, c); grid(hand, "b").row(2, 1, 4, c); }
    }
    /* legs: a hem over the shoe, a crease in front, the outer seam, a slanted pocket, a back pocket, a crease behind the knee, the knee worn
       pale; the shoe's toe cap, its lace, a heel piece, an eyelet; a tread under the sole */
    for (const pi of [1, 2]) {
      const part = P[pi] ?? [], sd = pi === 1 ? -1 : 1, outer = sd < 0 ? "l" : "r";
      const leg = take(part, (c) => is(c, 0.24, 0.7, 0.24)), up = take(part, (c) => near(c.h, 0.125) && near(c.w, 0.26)), sole = take(part, (c) => near(c.h, 0.04) && near(c.w, 0.28)), knee = take(part, (c) => near(c.h, 0.0625) && near(c.w, 0.25));
      if (leg) {
        const pc = leg.col, dk = sh(pc, 0.72), F = grid(leg, "f"), B = grid(leg, "b");
        let j0 = 0; while (j0 < B.H && cover(part, B, B.W >> 1, j0)) j0++; // the first row no shoe hides
        for (const f of SIDES) grid(leg, f).row(j0, 0, 9, dk);
        F.colm(sd < 0 ? 4 : 3, j0 + 1, 19, sh(pc, 0.84));
        for (let n = 0; n < 3; n++) F.p(sd < 0 ? n : 7 - n, 19 + n, dk);
        grid(leg, outer).colm(4, j0 + 1, 21, dk);
        B.row(16, 2, 5, dk).row(19, 2, 5, dk).colm(2, 16, 19, dk).colm(5, 16, 19, dk).row(13, 1, 6, sh(pc, 0.84));
      }
      if (knee) { const S = grid(knee, "f"), w = sh(leg?.col ?? knee.col, 1.12); S.p(3, 0, w).p(4, 0, w).row(1, 2, 5, w); }
      if (up) {
        const dk = sh(up.col, 0.6), lace = mixc(up.col, CLOTH, 0.45), T2 = grid(up, "t"); // a lace the colour of worn cord: pale cloth read as a white toe
        grid(up, "f").row(2, 1, 6, dk).p(3, 3, lace).p(4, 3, lace);
        T2.p(3, T2.H - 1, lace).p(4, T2.H - 1, lace).row(T2.H - 2, 2, 5, dk);
        for (const f of ["l", "r"]) grid(up, f).r(0, 2, 2, 2, dk).p(7, 3, lace).colm(6, 2, 3, dk);
      }
      if (sole) for (const f of SIDES) { const S = grid(sole, f); for (let i = 0; i < S.W; i += 2) S.p(i, 0, "#34343e"); }
    }
    for (const part of P) for (const c of part) if (c.solid && !c.id) { c.plain = 1; plainOn(c); }
  }

  /* ================= a bot member (person(), 50-people.js): a shell, a head with a screen, an aerial =================
     Own rules, all of them: on every side of the body a base and its lit edge, a panel seam and its four rivets, the lit rim under the neck;
     in front a row of louvres and a hatch with its hinges and handle; behind a grille and a port; on the sides a grip and three slots.
     The head: the neck's shadow, a bezel around the screen and its lit sill, a speaker, rivets; an ear bolt on each side; slots behind;
     on top the panel's seam and the ring of the aerial's foot. The aerial: three rings and a dark tip. */
  function paintBot(P) {
    const M = P[0], body = M.find((c) => c.solid && near(c.w, 0.8) && near(c.h, 1.2)), head = M.find((c) => c.solid && near(c.w, 0.7) && near(c.h, 0.6)), aer = M.find((c) => c.solid && near(c.w, 0.1) && near(c.h, 0.3));
    for (const c of [body, head, aer]) if (c) c.id = 1;
    if (body) {
      const k = body.col, dk = sh(k, 0.62), lt = sh(k, 1.25), F = grid(body, "f"), B = grid(body, "b");
      for (const f of SIDES) { const S = grid(body, f), w = S.W, h = S.H; S.row(0, 0, w - 1, dk).row(1, 0, w - 1, dk).row(2, 0, w - 1, lt).frame(2, 5, w - 3, h - 4, dk).row(h - 1, 0, w - 1, lt); for (const [i, j] of [[1, 4], [w - 2, 4], [1, h - 3], [w - 2, h - 3]]) S.p(i, j, lt); }
      for (const j of [8, 10, 12, 14]) F.row(j, 6, 19, dk);
      F.frame(6, 19, 19, 31, dk).row(25, 15, 17, dk).p(6, 22, lt).p(6, 28, lt);
      for (let i = 7; i <= 18; i += 2) B.colm(i, 17, 30, dk);
      B.r(11, 8, 4, 4, dk).r(12, 9, 2, 2, lt);
      for (const f of ["l", "r"]) { const S = grid(body, f); S.r(8, 15, 3, 8, dk).colm(9, 16, 21, sh(k, 0.42)); for (const j of [27, 29, 31]) S.row(j, 5, 13, dk); }
    }
    if (head) {
      const k = head.col, dk = sh(k, 0.6), lt = sh(k, 1.3), F = grid(head, "f"), B = grid(head, "b"), W = F.W, H = F.H;
      for (const f of SIDES) { const S = grid(head, f); S.row(0, 0, S.W - 1, dk).row(S.H - 1, 0, S.W - 1, lt); }
      F.frame(2, 5, 19, 12, dk).row(4, 3, 18, lt); for (let i = 7; i <= 14; i += 2) F.p(i, 2, dk);
      for (const [i, j] of [[1, 2], [W - 2, 2], [1, H - 3], [W - 2, H - 3]]) { F.p(i, j, lt); B.p(i, j, lt); }
      for (const j of [6, 8, 10]) B.row(j, 5, 16, dk);
      for (const f of ["l", "r"]) { const S = grid(head, f); S.frame(7, 7, 11, 11, dk).p(9, 9, lt).colm(3, 1, S.H - 2, dk); }
      const Tp = grid(head, "t"); Tp.frame(1, 1, Tp.W - 2, Tp.H - 2, dk).frame(8, 6, 13, 12, dk);
    }
    if (aer) for (const f of SIDES) { const S = grid(aer, f); S.row(0, 0, S.W - 1, sh(aer.col, 0.6)).row(3, 0, S.W - 1, sh(aer.col, 1.6)).row(6, 0, S.W - 1, sh(aer.col, 1.6)).row(S.H - 1, 0, S.W - 1, sh(aer.col, 0.5)); }
    for (const c of M) if (c.solid && !c.id) { c.plain = 1; plainOn(c); }
  }

  /* ================= an ARCHIVE unit (figUnit, 31-figures.js): its 16 × 16 sprite given depth =================
     q points to a sprite pixel (4 for a unit of 0.13 m a pixel, 11 for ARCHIVE-9 in the keep: a point stays about 1/32 m).
     Own rules. The shell, front and back, read from the sprite around each point: a rim where the shell ends, a bezel where it meets the dark
     face, a rivet at each end of a run of shell, a panel seam in the middle of the long runs and half way up the sides, louvres on the chin.
     Its sides: a panel line, two rivets every other row, a louvre on the others. Its top: the panel's seam, four rivets, the ring of the
     aerial's foot. The dark face: the glass's bezel, the shadow of the shell's lip, four screws. The glass: a scan line a sprite row.
     The keys: a dot each. The back plate: a seam, four rivets, a panel line, and a serial plate that counts the unit's number in dots.
     Feet: a tread. Grips: ridges. The aerial's stem: a ring a pixel. Paper (the Greffier's, the Imprimeur's): ruled lines.
     Left as they are: the lit eyes and the aerial's light (they glow), A's own small parts (corners, glints, slots, port, cable). */
  function paintUnit(P, u) {
    const M = P[0], px = u.px, q = Math.max(2, Math.round(px * PPM)), m = q >> 1, rv = Math.max(1, Math.round(q / 5)), S_ = SPR[u.unit];
    const at = (r, c) => (r >= 13 && !(S_[r] ?? "").includes("p") ? "." : S_[r]?.[c] ?? "."), out = (ch) => ch === ".", dark = (ch) => "kVEg".includes(ch), glass = (ch) => ch === "V" || ch === "E", isW = (ch) => !out(ch) && !dark(ch);
    const kr = S_.map((row, i) => (row.includes("k") ? i : -1)).filter((i) => i >= 0), k0 = Math.min(...kr), k1 = Math.max(...kr), kc0 = Math.min(...kr.map((i) => S_[i].indexOf("k"))), kc1 = Math.max(...kr.map((i) => S_[i].lastIndexOf("k")));
    const dp = (c, z, d) => near(c.z / px, z) && near(c.d / px, d), rowOf = (c) => 15 - Math.round(c.y / px), colOf = (c) => Math.round(c.x / px) + 8;
    for (const c of M) {
      if (!c.solid) continue;
      const r = rowOf(c), c0 = colOf(c);
      if (dp(c, -3, 6) && near(c.h, px)) {
        // the shell (and whatever else of the sprite is as deep as it)
        c.id = 1; const n = Math.round(c.w / px), rim = sh(c.col, 0.78), bez = sh(c.col, 0.6), seam = sh(c.col, 0.8), riv = sh(c.col, 0.5), midRow = (k0 + k1) >> 1;
        for (const k of ["f", "b"]) {
          const G = grid(c, k);
          for (let i = 0; i < G.W; i++) for (let j = 0; j < G.H; j++) {
            const cc = c0 + Math.floor(i / q), li = i % q, L = at(r, cc - 1), Rr = at(r, cc + 1), U = at(r - 1, cc), D = at(r + 1, cc), wU = r > 3 && isW(U);
            if ((li === 0 && out(L)) || (li === q - 1 && out(Rr)) || (j === 0 && out(D))) G.p(i, j, rim);
            else if (k === "f" && ((li === 0 && dark(L)) || (li === q - 1 && dark(Rr)) || (j === 0 && dark(D)) || (j === q - 1 && dark(U)))) G.p(i, j, bez);
            else if (li >= m && li < m + rv && j >= m && j < m + rv && (isW(L) !== isW(Rr) || wU !== isW(D))) G.p(i, j, riv);
            else if ((n >= 3 && cc === 8 && li === 0) || (n === 1 && r === midRow && j === 0 && wU && isW(D))) G.p(i, j, seam);
            else if (k === "f" && n >= 3 && out(D) && r > k1 && (cc - kc0 === 1 || cc - kc0 === 2 || kc1 - cc === 1 || kc1 - cc === 2) && li >= 1 && li <= q - 2 && j >= 1 && j <= q - 2 && j % 3 === 1) G.p(i, j, SPC.k);
          }
        }
        for (const [k, nb] of [["l", at(r, c0 - 1)], ["r", at(r, c0 + n)]]) {
          if (!out(nb)) continue;
          const G = grid(c, k); G.colm(2 * q, 0, q - 1, seam);
          if (r % 2 === 0) G.r(m, m, rv, rv, riv).r(6 * q - m - rv, m, rv, rv, riv); else G.row(m, 3 * q + 1, 5 * q - 2, SPC.k);
          if (out(at(r + 1, k === "l" ? c0 : c0 + n - 1))) G.row(0, 0, 6 * q - 1, rim);
        }
        if (n >= 3 && out(at(r - 1, c0))) {
          const G = grid(c, "t"); G.frame(1, 1, G.W - 2, G.H - 2, seam);
          for (const [i, j] of [[3, 3], [G.W - 3 - rv, 3], [3, G.H - 3 - rv], [G.W - 3 - rv, G.H - 3 - rv]]) G.r(i, j, rv, rv, riv);
          let a = -1, b = -1; for (let cc = c0; cc < c0 + n; cc++) if (r - 1 < 3 && at(r - 1, cc) === "w") { if (a < 0) a = cc; b = cc; }
          if (a >= 0) G.frame((a - c0) * q - 1, Math.round(2.5 * q) - 1, (b + 1 - c0) * q, Math.round(3.5 * q), sh(c.col, 0.66));
        }
      } else if (dp(c, -2.6, 5.3) && c.col === SPC.k) {
        // the dark face around the glass
        c.id = 1; const G = grid(c, "f");
        for (let i = 0; i < G.W; i++) for (let j = 0; j < G.H; j++) {
          const cc = c0 + Math.floor(i / q), li = i % q;
          if ((li === 0 && glass(at(r, cc - 1))) || (li === q - 1 && glass(at(r, cc + 1))) || (j === 0 && glass(at(r + 1, cc))) || (j === q - 1 && glass(at(r - 1, cc)))) G.p(i, j, "#4a4a58");
          else if (j === q - 1 && at(r - 1, cc) === "w") G.p(i, j, "#1c1c24");
          else if ((cc === kc0 || cc === kc1) && (r === k0 || r === k1) && li >= m && li < m + rv && j >= m && j < m + rv) G.p(i, j, "#6b6b78");
        }
      } else if (dp(c, -2.6, 4.9) && c.col === SPC.V) { c.id = 1; const G = grid(c, "f"); G.row(0, 0, G.W - 1, "#20202a"); }
      else if (dp(c, -2.6, 4.9) || dp(c, -2.6, 5)) c.id = 1; // behind an eye or a key
      else if (dp(c, 2.4, 0.3)) { c.id = 1; const G = grid(c, "f"); G.r(m, 0, rv, Math.max(1, G.H >> 1), "#4c4c58"); }
      else if (dp(c, -3.05, 0.55)) {
        // the back plate
        c.id = 1; const G = grid(c, "b"), W = G.W, H = G.H, dk = sh(c.col, 0.76), n = u.unit, i0 = W - 13, j0 = H - 2 * q - 2;
        G.frame(1, 1, W - 2, H - 2, dk).colm(Math.round(W * 0.56), 2, H - 3, dk);
        for (const [i, j] of [[3, 3], [W - 3 - rv, 3], [3, H - 3 - rv], [W - 3 - rv, H - 3 - rv]]) G.r(i, j, rv, rv, sh(c.col, 0.5));
        G.r(i0, j0, 11, 5, sh(c.col, 0.7)); for (let t = 0; t < n; t++) G.p(i0 + 1 + (t % 5) * 2, j0 + 3 - Math.floor(t / 5) * 2, "#16161c");
      } else if (near(c.h, 0.6 * px) && near(c.d, 3 * px)) { c.id = 1; for (const k of ["f", "l", "r"]) { const G = grid(c, k); for (let i = 0; i < G.W; i += 2) G.p(i, 0, "#474754"); G.row(G.H - 1, 0, G.W - 1, "#3a3a46"); } }
      else if (near(c.w, 0.5 * px) && near(c.h, 2 * px) && near(c.d, 2 * px)) { c.id = 1; for (const k of ["l", "r", "f", "b"]) { const G = grid(c, k); for (let j = 1; j < G.H; j += 2) G.row(j, 0, G.W - 1, sh(c.col, 0.72)); } }
      else if (r < 3 && near(c.h, px) && near(c.d, px) && c.col === "#b9b9c4") { c.id = 1; for (const k of SIDES) { const G = grid(c, k); G.row(0, 0, G.W - 1, sh(c.col, 0.68)); } }
      else if (near(c.d, px) && near(c.z, 2 * px) && c.col === SPC.p) { c.id = 1; const G = grid(c, "f"); if (G.W >= 3) G.row(m, 1, G.W - 2, "#bdb7a8"); }
      else c.id = 1; // A's small parts: as they are
    }
  }

  /* ----- a figure -> its parts (one per Vox group: [body, two legs, two arms], a bot's one shell, a unit's shell and eyes) with their drawing.
     A point that another box hides (of any part, limbs at rest), that repeats its box's colour or lies on a face the Vox does not draw is not
     kept; a face left empty carries nothing ----- */
  function partsOf(f) {
    const g = f.g, u = g.userData, groups = [], ppm = u.unit && !u.wearParts ? Math.max(2, Math.round(u.px * PPM)) / u.px : PPM;
    if (u.wearParts) groups.push(...u.wearParts); // a wardrobe figure lists its own parts (32-wear-2-figure.js)
    else if (u.unit) for (const grp of u.body.children) { if (grp.userData.vox) groups.push([grp, 0, 0]); }
    else { groups.push([g.children[0], 0, 0]); for (const pv of u.limbs ?? []) groups.push([pv.children[0], pv.position.x, pv.position.y]); }
    const parts = groups.filter(([grp]) => grp?.userData.vox).map(([grp, ox, oy], pi) => { const base = grp.children.find((c) => c.userData.key === "a") ?? null; return { grp, ox, oy, base, geoA: base?.geometry ?? null, cells: cellsOf(grp, pi, ppm), det: null, geoC: null }; });
    const cells = parts.map((p) => p.cells);
    if (u.wearParts) wearPaint(parts, u, { grid, cover, DIM, SIDES, plainOn, near, mixc }); // its rules: 32-wear-4-paint.js
    else if (u.unit) paintUnit(cells, u); else if (u.fig) paintPerson(cells, u.fig); else paintBot(cells);
    let points = 0, top = 0;
    for (const P of parts) {
      const all = P.cells.concat(...parts.filter((o) => o !== P).map((o) => o.cells.map((c) => ({ ...c, x: c.x + o.ox - P.ox, y: c.y + o.oy - P.oy }))));
      for (const c of P.cells) {
        top = Math.max(top, c.y + c.h + P.oy);
        for (const k of Object.keys(c.g)) {
          const G = c.g[k]; let n = 0;
          if (c.solid && !c.gone && c.faces & (1 << FK.indexOf(k))) G.px = G.px.map((col, i) => (col === null || col === c.col || cover(all, G, i % G.W, (i / G.W) | 0) ? null : (n++, col)));
          if (n) points += n; else Reflect.deleteProperty(c.g, k);
        }
      }
    }
    f.parts = parts; f.points = points; f.mid = top / 2;
  }

  /* ----- C: the grids in one small picture, the boxes carry it. Every grid sits on a multiple of 4 points and is padded to one with its own
     edge, and the picture's sides are powers of two: the two first smaller copies of the picture (mipmaps) mix nothing from a neighbour.
     Up close a point keeps hard edges (nearest); once a point is smaller than a pixel the card reads the smaller copies and blends two of them
     (NearestMipmapLinear): the drawing fades into its mean colour instead of crawling. The faces that carry no drawing read a white block
     of 16 × 16, white down to the fifth copy. ----- */
  const rgbOf = (() => { const mm = new Map(); return (hex) => { let v = mm.get(hex); if (v === undefined) { v = parseInt(hex.slice(1), 16); mm.set(hex, v); } return v; }; })();
  const SIZES = [[64, 64], [128, 64], [128, 128], [256, 128], [256, 256], [512, 256], [512, 512], [1024, 512], [1024, 1024], [2048, 1024], [2048, 2048]];
  function buildC(f) {
    const white = { W: 16, H: 16, white: true }, grids = [white];
    for (const P of f.parts) for (const c of P.cells) for (const k in c.g) grids.push(c.g[k]);
    grids.sort((a, b) => b.H - a.H || b.W - a.W);
    let AW = 0, AH = 0; const up4 = (n) => (n + 3) & ~3;
    for (const [w, h] of SIZES) {
      let x = 0, y = 0, rh = 0, ok = true;
      for (const G of grids) { const gw = up4(G.W), gh = up4(G.H); if (gw > w) { ok = false; break; } if (x + gw > w) { y += rh; x = 0; rh = 0; } G.reg = [x, y]; x += gw; rh = Math.max(rh, gh); }
      if (ok && y + rh <= h) { AW = w; AH = h; break; }
    }
    if (!AW) return false;
    const D = new Uint8Array(AW * AH * 4).fill(255);
    for (const G of grids) { if (G.white) continue; const gw = up4(G.W), gh = up4(G.H), own = rgbOf(G.c.col); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const col = G.px[Math.min(j, G.H - 1) * G.W + Math.min(i, G.W - 1)], v = col === null ? own : rgbOf(col), o = ((G.reg[1] + j) * AW + G.reg[0] + i) * 4; D[o] = v >> 16; D[o + 1] = (v >> 8) & 255; D[o + 2] = v & 255; } }
    const tex = new T.DataTexture(D, AW, AH, T.RGBAFormat); tex.colorSpace = T.SRGBColorSpace; tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
    // MAT with the picture: the same shader, hooks and uniforms as every voxel (weather, grain of what is built), one program for all figures
    const mat = MAT.clone(); mat.map = tex; mat.onBeforeCompile = MAT.onBeforeCompile; mat.customProgramCacheKey = () => "grain" + (MAT.customProgramCacheKey?.() ?? "");
    f.mat = mat; f.tex = [AW, AH]; f.trisC = 0;
    const wu = (white.reg[0] + 8) / AW, wv = (white.reg[1] + 8) / AH;
    for (const P of f.parts) {
      if (!P.base) continue;
      const pos = [], nor = [], colr = [], uv = [], sf = [], surfA = P.geoA.attributes.surf?.array;
      for (const c of P.cells) {
        if (!c.solid || c.gone) continue;
        kc.set(c.col); let nth = 0;
        for (let fi = 0; fi < 6; fi++) {
          if (!(c.faces & (1 << fi))) continue;
          const [nn, qd, s0] = FACES[fi], k = FK[fi], G = k ? c.g[k] : null;
          for (const i of [0, 1, 2, 0, 2, 3]) {
            const [a, b, e] = qd[i]; pos.push(c.x + a * c.w, c.y + b * c.h, c.z + e * c.d); nor.push(nn[0], nn[1], nn[2]);
            if (G) { const uu = k === "r" || k === "l" ? e : a, vv = k === "t" ? e : b; colr.push(s0, s0, s0); uv.push((G.reg[0] + EPS + uu * (G.W - 2 * EPS)) / AW, (G.reg[1] + EPS + vv * (G.H - 2 * EPS)) / AH); }
            else { colr.push(kc.r * s0, kc.g * s0, kc.b * s0); uv.push(wu, wv); }
          }
          if (surfA) for (let v = 0; v < 6; v++) sf.push(surfA[c.from / 3 + nth * 6 + v]);
          nth++;
        }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(colr, 3)); geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      if (surfA) geo.setAttribute("surf", new T.Float32BufferAttribute(sf, 1));
      P.geoC = geo; f.trisC += pos.length / 9; wear(P, geo, mat); P.geoA.dispose(); // A's copy on the card is not drawn any more (it comes back by itself if A is worn again)
    }
    return (f.C = true);
  }
  // a part's mesh takes a geometry and a material; your dithered shape behind a wall (ghost(), 10-three.js) follows the geometry
  function wear(P, geo, mat) { P.base.geometry = geo; P.base.material = mat; for (const k of P.base.children) if (k.userData.ghost) k.geometry = geo; }

  /* ----- B: the thin boxes, one mesh a part, in the part's own group. A thin box has no face against the body; it casts no shadow (5 mm) ----- */
  function buildD(f) {
    f.trisD = 0;
    for (const P of f.parts) {
      if (!P.base) continue;
      const pos = [], nor = [], colr = [];
      for (const c of P.cells) for (const k in c.g) {
        const G = c.g[k], [ua, , va, , na, , s] = DIM[k], pl = plane(c, k), at = {}, sz = {};
        for (const [i, j, w, h, hex] of rects(G.W, G.H, G.px)) {
          const [u0, u1, v0, v1] = span(G, i, i + w, j, j + h);
          at[ua] = u0; at[va] = v0; at[na] = s > 0 ? pl : pl - TH; sz[ua] = u1 - u0; sz[va] = v1 - v0; sz[na] = TH; kc.set(hex);
          for (let fi = 0; fi < 6; fi++) {
            if (fi === BACK[k]) continue;
            const [nn, qd, s0] = FACES[fi];
            for (const n of [0, 1, 2, 0, 2, 3]) { const [a, b, e] = qd[n]; pos.push(at.x + a * sz.x, at.y + b * sz.y, at.z + e * sz.z); nor.push(nn[0], nn[1], nn[2]); colr.push(kc.r * s0, kc.g * s0, kc.b * s0); }
          }
        }
      }
      if (!pos.length) continue;
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(colr, 3));
      const m = new T.Mesh(geo, MAT); m.receiveShadow = true; m.raycast = () => { /* the pointer goes through */ }; m.userData.grainD = true; m.visible = false; P.grp.add(m); P.det = m; f.trisD += pos.length / 9;
    }
    return (f.D = true);
  }
  function dropD(f) { for (const P of f.parts ?? []) if (P.det) { P.det.removeFromParent(); P.det.geometry.dispose(); P.det = null; } f.D = f.near = false; }
  // back to A, everything of ours freed (gone: the figure left the world, whose dispose() only knows the geometry worn that day: A's goes too)
  function free(f, gone) {
    dropD(f);
    for (const P of f.parts ?? []) { if (P.geoC) { if (P.base.geometry === P.geoC) wear(P, P.geoA, P.base.material === f.mat ? MAT : P.base.material); P.geoC.dispose(); } if (gone) P.geoA?.dispose(); }
    if (f.mat) { f.mat.map.dispose(); f.mat.dispose(); }
    f.parts = f.mat = null; f.C = false;
  }

  /* ----- who is drawn how, every frame ----- */
  const live = new Set(), fresh = [], crowd = [], HM = hv("grain"), MODES = ["a", "b", "c", "bc"];
  let frameNo = 0, lastN = 0, pending = 0;
  const mode = () => {  if (MODES.includes(HM)) return HM; try { return MODES.includes(OPT.grain) ? OPT.grain : "b"; } catch { return "b"; } };
  // 0: not in the world, 1: there but hidden, 2: shown
  const state = (o) => { let v = 2; for (; o; o = o.parent) { if (o === scene) return v; if (!o.visible) v = 1; } return 0; };
  function add(g) {
    const u = g.userData, grp = u.wearParts ? u.wearParts[0][0] : u.unit ? u.body.children[0] : g.children[0], base = grp?.children?.find((c) => c.userData.key === "a"); if (!base) return;
    const f = (u.grain = { g, parts: null, mat: null, C: false, D: false, near: false, seen: -1, wait: 0, mid: 1 });
    // a figure met again after it was dropped from the list (built long before it was shown): drawing it brings it back
    base.onBeforeRender = (r, s, camera) => { if (camera === cam) { f.seen = frameNo; live.add(f); } };
    fresh.push(f);
  }
  // a figure drawn once, out of the world (a small picture): its drawing printed at once. At that size the relief can't be told from it
  function print(g) {
    if (mode() === "a") return;
    const f = { g, parts: null, mat: null, C: false, D: false, near: false };
    partsOf(f); if (buildC(f)) g.userData.grain = f;
  }
  function tick(camera) {
    frameNo++; const md = mode(), t0 = performance.now(); let built = 0; pending = 0;
    // building is spread: 4 ms a frame at most (a quarter of a frame at 60 a second), one figure at least
    const can = () => built === 0 || performance.now() - t0 < 4;
    /* N, the distance under which the relief is shown: where one point of the drawing (1/32 m) covers 1.5 pixels of the picture really drawn
       (its height in pixels, the Options' « Pixels » included, and the camera's angle of the moment). Further, a box 5 mm thick and under a
       pixel and a half wide cannot be told from its print. A figure changes side 5 % before or after N (10 % in all), so one standing at N
       does not flip at every step of the camera. 1200 pixels high at 50°: 26.8 m. */
    const N = (lastN = ((1 / PPM) * (R.getSize(SIZE).y / 2)) / (1.5 * Math.tan((camera.fov * Math.PI) / 360)));
    // (one dressed again before it was ever drawn is dropped: printing the same body twice whitens it)
    for (let i = fresh.length - 1; i >= 0; i--) { const f = fresh[i]; if (f.g.userData.grain !== f) fresh.splice(i, 1); else if (state(f.g)) { live.add(f); fresh.splice(i, 1); } else if (++f.wait > 120) fresh.splice(i, 1); }
    for (const f of live) {
      const st = state(f.g);
      if (!st) { free(f, true); live.delete(f); continue; }
      if (md === "a") { if (f.parts) free(f); continue; }
      if (st < 2) continue;
      if (!f.C) { if (!can()) { pending++; continue; } if (!f.parts) partsOf(f); built++; if (!buildC(f)) { f.parts = null; live.delete(f); f.g.userData.grain = null; continue; } }
      // whoever put the voxels' material back on a part (an effect that ends) gets the picture again
      for (const P of f.parts) if (P.base && P.base.geometry === P.geoC && P.base.material === MAT) P.base.material = f.mat;
      let want = md === "b";
      if (md === "bc") { const e = f.parts[0].base.matrixWorld.elements, d = Math.hypot(e[12] - camera.position.x, e[13] + f.mid * f.g.scale.y - camera.position.y, e[14] - camera.position.z); want = d < N * (f.near ? 1.05 : 0.95); }
      if (want && !f.D) { if (can()) { buildD(f); built++; } else { pending++; want = false; } }
      if (md === "c" && f.D) dropD(f);
      if (want !== f.near || want) { f.near = want; for (const P of f.parts) if (P.det) { P.det.visible = want; P.det.renderOrder = P.base.renderOrder; } }
    }
    for (let i = 0; i < crowd.length; i++) if (i % 3 === 0) stride(crowd[i], simT * 7 + i, 1);
  }

  /* ----- #fps (and with #grain=): the counter, bottom left. Real time between two frames, averaged over a second ----- */
  const HUD = HASH.includes("fps") || HM !== null, PERF = HASH.includes("grainperf"); let el = null, t1 = 0, n1 = 0, calm = 0, pf = null;
  function after() {
    const now = performance.now();
    if (PERF && !document.body.dataset.grainperf) {
      // #grainperf: once nothing is left to build, 30 frames on the real clock, written to body[data-grainperf]
      calm = pending ? 0 : calm + 1;
      if (calm === 12) pf = { t: now, n: 0 }; else if (pf && ++pf.n === 30) document.body.dataset.grainperf = JSON.stringify({ ...count(), ms: +((now - pf.t) / 30).toFixed(1) });
    }
    if (!HUD) return;
    if (!el) { el = document.createElement("div"); el.id = "gfps"; el.className = "hud win"; document.body.append(el); t1 = now; n1 = 0; return; }
    if (++n1 && now - t1 < 1000) return;
    const c = count(), ms = (now - t1) / n1, fr = (v, d = 0) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
    put(el, html`<span>Images par seconde</span><b>${fr(1000 / ms, ms > 100 ? 1 : 0)}</b><span>Millisecondes par image</span><b>${fr(ms, 1)}</b><span>Personnages affichés</span><b>${fr(c.seen)}</b><span>En relief</span><b>${fr(c.b)}</b><span>Triangles</span><b>${fr(c.tris)}</b><span>Relief jusqu'à</span><b>${fr(c.N, 1)} m</b>`);
    t1 = now; n1 = 0;
  }
  function count() { let seen = 0, b = 0; for (const f of live) if (f.seen === frameNo) { seen++; if (f.near) b++; } return { mode: mode(), live: live.size, seen, b, tris: R.info.render.triangles, calls: R.info.render.calls, N: +lastN.toFixed(1), size: [R.domElement.width, R.domElement.height] }; }
  { const b = scene.onBeforeRender, a = scene.onAfterRender;
    scene.onBeforeRender = function (rd, sc, camera, ...more) { b.call(this, rd, sc, camera, ...more); if (camera === cam) tick(camera); };
    scene.onAfterRender = function (rd, sc, camera, ...more) { a.call(this, rd, sc, camera, ...more); if (camera === cam && !rd.getRenderTarget()) after(); }; }

  /* ----- #foule=N: N villagers around the square, to see it full (they stand on a sunflower's spiral, 0.9 √i m from the middle: about 1.6 m
     from one to the next, room to walk between two bodies 0.7 wide; a spot where something stands is skipped). One in three marks time, so
     limbs are seen moving. They are not in your way and not on the camera's path: no collision box. body[data-foule]: how many, where ----- */
  if (hv("foule")) { const t = setInterval(() => {
    let c; try { if (GATEKEEP.on) return; c = SQUARE.c; } catch { return; } clearInterval(t);
    const N = Math.max(0, Math.round(+hv("foule")) || 0);
    for (let i = 0; crowd.length < N && i < N * 8 + 40; i++) {
      const a = i * 2.39996, r = 2.2 + 0.9 * Math.sqrt(i), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = groundAt(x, z);
      if (nearSolids(x, z).some((s) => x > s[0] - 0.5 && x < s[3] + 0.5 && z > s[2] - 0.5 && z < s[5] + 0.5 && s[4] > y + 0.3 && s[1] < y + 1.9)) continue;
      const p = person("Foule " + (crowd.length + 1)); p.position.set(x, y, z); p.rotation.y = Math.atan2(c.x - x, c.z - z); scene.add(p); crowd.push(p);
    }
    document.body.dataset.foule = `${crowd.length} ${c.x.toFixed(1)},${c.z.toFixed(1)}`;
  }, 200); }

  /* ----- #graincheck: faces that fight between the thin boxes and the body or what it wears. Each kind of figure is built at rest (160 names:
     every clothes × accessory × parting; a bot member; the nine units, and ARCHIVE-9 at the keep's size) and its boxes, A's and the thin ones,
     are searched as the sheet did (choix/grain): two faces of different colours turned the same way, less than 4.9 mm apart, overlapping, one
     of them in the open. body[data-graincheck]: figures, thin boxes and triangles of each kind, pairs with a thin box (0 wanted), boxes on the
     plain rules ----- */
  function fights(cells) {
    const outp = [], E = 1e-4;
    const hidden = (p) => cells.some((b) => p[0] > b[0] + E && p[0] < b[0] + b[3] - E && p[1] > b[1] + E && p[1] < b[1] + b[4] - E && p[2] > b[2] + E && p[2] < b[2] + b[5] - E);
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      for (const far of [0, 1]) {
        const F = cells.map((b, i) => ({ i, p: b[a] + far * b[3 + a] })).sort((x, y) => x.p - y.p);
        for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length && F[j].p - F[i].p < 0.0049; j++) {
          const A = cells[F[i].i], B = cells[F[j].i]; if (A[6] === B[6] || (!A[7] && !B[7])) continue;
          const u0 = Math.max(A[u], B[u]), u1 = Math.min(A[u] + A[3 + u], B[u] + B[3 + u]), v0 = Math.max(A[v], B[v]), v1 = Math.min(A[v] + A[3 + v], B[v] + B[3 + v]);
          if (u1 - u0 < 0.002 || v1 - v0 < 0.002) continue;
          const pos = far ? F[j].p + 0.002 : F[i].p - 0.002; let seen = false;
          for (const fu of [0.1, 0.5, 0.9]) for (const fv of [0.1, 0.5, 0.9]) { const pt = []; pt[a] = pos; pt[u] = u0 + (u1 - u0) * fu; pt[v] = v0 + (v1 - v0) * fv; if (!hidden(pt)) seen = true; }
          if (seen && !(F[j].p - F[i].p >= 0.001 && Math.min(u1 - u0, v1 - v0) < 0.04)) outp.push(`${"xyz"[a]}${far ? "+" : "-"} [${A.slice(0, 7).map((n) => (n.toFixed ? +n.toFixed(4) : n))}] [${B.slice(0, 7).map((n) => (n.toFixed ? +n.toFixed(4) : n))}]`);
        }
      }
    }
    return outp;
  }
  function checkOne(g) {
    const f = { g }; partsOf(f); const cells = []; let thin = 0, plain = 0, base = 0;
    for (const P of f.parts) for (const c of P.cells) {
      if (c.gone) continue; cells.push([c.x + P.ox, c.y + P.oy, c.z, c.w, c.h, c.d, c.col, 0]); if (c.plain) plain++; if (c.solid) for (let fi = 0; fi < 6; fi++) if (c.faces & (1 << fi)) base += 2;
      for (const k in c.g) { const G = c.g[k], [ua, , va, , na, , s] = DIM[k], pl = plane(c, k); for (const [i, j, w, h, hex] of rects(G.W, G.H, G.px)) { const [u0, u1, v0, v1] = span(G, i, i + w, j, j + h), at = {}, sz = {}; at[ua] = u0; at[va] = v0; at[na] = s > 0 ? pl : pl - TH; sz[ua] = u1 - u0; sz[va] = v1 - v0; sz[na] = TH; cells.push([at.x + P.ox, at.y + P.oy, at.z, sz.x, sz.y, sz.z, hex, 1]); thin++; } }
    }
    return { bad: fights(cells), thin, plain, base, points: f.points };
  }
  if (new RegExp("(?:^#|&)graincheck(?:&|$)").test(HASH)) { const t = setInterval(() => {
    try { if (GATEKEEP.on) return; } catch { return; } clearInterval(t);
    const res = {}, bad = [], see = (kind, name, g) => { const r = checkOne(g), k = (res[kind] ??= { n: 0, thin: 0, base: 0, plain: 0, fights: 0 }); k.n++; k.thin += r.thin; k.base += r.base; k.plain += r.plain; k.fights += r.bad.length; for (const b of r.bad.slice(0, 3)) if (bad.length < 12) bad.push(name + " " + b); };
    const combos = new Set();
    for (let i = 0; i < 160; i++) { const p = person("figcheck " + i); combos.add(Object.values(p.userData.fig).join("")); see("personne", "perso " + i, p); }
    for (const n of BOTS) { see("bot", n, person(n)); break; }
    for (let n = 1; n <= 9; n++) see("unité", "unité " + n, figUnit(n));
    see("ARCHIVE-9 du donjon", "A9", figUnit(9, 0.34));
    for (const k in res) { const r = res[k]; r.thin = Math.round(r.thin / r.n); r.trisA = Math.round(r.base / r.n); r.trisB = r.trisA + r.thin * 10; delete r.base; }
    document.body.dataset.graincheck = JSON.stringify({ tenues: combos.size, ...res, bad });
  }, 200); }

  return { add, live, mode, free, count, tick, print };
})();
}
