import { SPC, SPR } from "../actors/units.js";

/* ---------- who keeps a « poste »: the face on its panel ---------- */
const PORTRAITS = {};
export function portrait(n) {
  if (PORTRAITS[n]) return PORTRAITS[n];
  const cvs = document.createElement("canvas"); cvs.width = cvs.height = 16; const c = cvs.getContext("2d");
  SPR[n].forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "." || (y >= 13 && !row.includes("p"))) return; c.fillStyle = SPC[ch] ?? "#ff4757"; c.fillRect(x, y, 1, 1); }));
  return (PORTRAITS[n] = cvs.toDataURL());
}
const KEEPER = { tri: 1, waiting: 2, atelier: 2, archives: 3, treasury: 8, printery: 6, spells: 9, keep: 9, salon: 9, chronicles: 8 };
export const KEEPER_AT = { "La galerie du Portraitiste": 4, "Le balcon du Crieur": 7, "Les tentes des vocaux": 7, "Le mirador de l'Éclaireur": 5, "La longue-vue": 5, "Le cimetière des fragments": 3, "Le caveau des fusions": 3, "Le coin du fossoyeur": 3, "Les égouts": 1 };
export const keeperOf = (st) => KEEPER_AT[st.name] ?? (st.b ? KEEPER[st.b.kind] : 9) ?? 9;
