/* ---------- grain4: the grain and the shapes Léo chose on the choice page (choix/grain-carte.html), all on ----------
   The drawings: 11-tiles.js (the tiles),
   12-zz-grain4.js (what is laid where), 12-zz-grain4b.js (what is built anew). */
export const G4 = { cx: null, n: {} };
// the boxes of fn in the tile rule(hex, w, h, d) answers, whatever their Vox says (null: as before · false: flat)
export function g4In(name, rule, fn) {  const was = G4.cx; G4.cx = { name, rule }; try { return fn(); } finally { G4.cx = was; } }
