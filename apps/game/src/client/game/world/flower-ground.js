import { col } from "../engine/three-setup.js";
import { groundAt, mountAt } from "./land.js";

/* ---------- no flower on hard ground (Léo, 28/12: « certaines fleurs positionnées sur du béton, comme à l'entrée du jeu ») ----------
   A flower stands on the land's grass and on nothing else. Every low flat thing the world lays (a paving tile, a slab, a kerb, a path's
   earth, a rock's flat) is noted here as it is laid, whoever lays it (Vox.box, 10-three.js); the land's grass and the plants themselves are
   not (their Vox says soft), nor anything green (worn grass, moss).
   Nothing else of the two scatters moves: every draw is made and every place is taken as before, only the flower is left out.
   - 47-zz-formes.js (the flowers by the ways, the last thing laid): fleurOk() once the flower's place is drawn and taken.
   - 45-around.js (the patches, scattered before the ways get their edges and kerbs): each is laid as ever and its corners in the plants'
     mesh are kept (fleurMark, fleurLaid); 47-zzz-fleurs.js asks once the world stands and folds away those on hard ground.
   FLEURS.at: where each one stands (x, z, ...), FLEURS.cut: how many were left out.
   Counted in the built world by tools/steps/e2fleurs.mjs. */
// FLEUR_TALL: a flower's height (the patches' stem, 0.3 m): what is lower than that would let it stick out (a kerb, a slab, a step); what is
// taller hides it or already keeps the scatter away. FLEUR_LOW: a thin thing (two texels) is noted at any height, the rest only at the flat
// land's level. FLEUR_FOOT: half the 10 cm under a flower (its stem is one texel, 6 cm). FLEUR_G: the registry's cells, m
export const FLEUR_LOW = 0.125, FLEUR_TALL = 0.3, FLEUR_FOOT = 0.05, FLEUR_G = 8;
// FLEUR_GREEN: green is green when it leads red and blue by a third (linear): the palest grass of the land leads by 2.2, the rock's darkest
// slate (#16181a and the like) by 1.2
const FLEUR_GREEN = 1.3;
export const FLEURS = { at: [], cut: 0, grid: new Map(), big: [], n: 0, late: [], pend: null };
// from Vox.box, for every box no thicker than FLEUR_LOW and every box whose top is within a flower's height of the flat land (a floor, a
// bank, a kerb) (col: its colour, just set)
export function fleurTile(v, x, y, z, w, h, d) {
  if (v.soft || (col.g > FLEUR_GREEN * col.r && col.g > FLEUR_GREEN * col.b) || w <= 0 || d <= 0) return;
  const t = [x, z, x + w, z + d, y + h], G = FLEUR_G, i0 = Math.floor(x / G), i1 = Math.floor((x + w) / G), j0 = Math.floor(z / G), j1 = Math.floor((z + d) / G); FLEURS.n++;
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > 64) return void FLEURS.big.push(t);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 4096 + j, a = FLEURS.grid.get(k); if (a) a.push(t); else FLEURS.grid.set(k, [t]); }
}
// is the ground hard under a flower's foot: the mountain's rock, or a noted thing whose top is at the ground or up to a flower's height over it. On a height, also what was
// laid at the flat land's level: the shapes of a way are laid flat and lifted with the ground afterwards (47-relief-after.js)
export function fleurDur(x, z) {
  const g = groundAt(x, z), r = FLEUR_FOOT, hit = (t) => x + r > t[0] && x - r < t[2] && z + r > t[1] && z - r < t[3] && ((t[4] >= g - 0.02 && t[4] <= g + FLEUR_TALL) || (g > 0 && t[4] >= -0.02 && t[4] <= FLEUR_TALL));
  if (mountAt(x - r, z - r) > 0 || mountAt(x + r, z - r) > 0 || mountAt(x - r, z + r) > 0 || mountAt(x + r, z + r) > 0) return true;
  return (FLEURS.grid.get(Math.floor(x / FLEUR_G) * 4096 + Math.floor(z / FLEUR_G))?.some(hit) ?? false) || FLEURS.big.some(hit);
}
// a flower of the scatter at (x, z): true if it may stand there
export function fleurOk(x, z) { if (fleurDur(x, z)) { FLEURS.cut++; return false; } FLEURS.at.push(x, z); return true; }
// a flower about to be laid in v at (x, z), then laid: which of v's corners are its own (FLEURS.late: x, z, from, to)
export function fleurMark(x, z, v) { FLEURS.pend = [x, z, v.q.a?.[0].length ?? 0]; }
export function fleurLaid(v) { const p = FLEURS.pend; FLEURS.late.push(p[0], p[1], p[2], v.q.a?.[0].length ?? 0); FLEURS.pend = null; }
