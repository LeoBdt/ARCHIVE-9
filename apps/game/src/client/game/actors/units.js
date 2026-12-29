import { add, solid } from "../engine/three-setup.js";
import { fiche } from "../ui/info-sheet.js";
import { figUnit } from "./figures.js";

/* ---------- the nine ARCHIVE units, built from their 16 × 16 sprites (lot 24) ---------- */
export const SPC = { r: "#ff4757", w: "#e9e9ee", k: "#2b2b35", V: "#16161c", E: "#ff4757", g: "#6b6b78", d: "#5c1420", p: "#e9e4d6", n: "#c9a66b", i: "#34343c" };
export let SPR;
// [name, what it does (the task it already runs under ARCHIVE-9's name)]
export const UNITS = {
  1: ["Le Portier", "Il décide à qui s'adresse chaque message et garde la porte entre bots."],
  2: ["Le Greffier", "Il lit les conversations finies et en tire les fragments, avec leurs sources."],
  3: ["Le Concierge", "Il range les dossiers : il déplace, fusionne, retire."],
  4: ["Le Portraitiste", "Il réécrit le résumé et l'accroche de chaque dossier. Il n'a pas de bouche."],
  5: ["L'Éclaireur", "Il part chercher sur le web quand ARCHIVE-9 l'envoie."],
  6: ["L'Imprimeur", "Il tire les fichiers et regarde les images."],
  7: ["Le Crieur", "Il accueille les gens en vocal, de sa propre voix."],
  8: ["Le Mécano", "Il veille sur la santé, les coûts et les versions."],
  9: ["ARCHIVE-9", "Le chef : il répond, réfléchit, change d'humeur, agit."],
};
export const unitTip = (n, ...parts) => fiche(`ARCHIVE-${n}${n < 9 ? " · " + UNITS[n][0] : ""}`, UNITS[n][1], ...parts, { n }); // parts: as in fiche() (29-fiche.js); its figures are the big numbers of its « poste »
export const units = [];
export function unit(n, px = 0.13) {
  const u = figUnit(n, px); units.push(u); return u; // drawn detail: 31-figures.js
}
// a unit put somewhere, looking along `rot`
export const post = (n, x, y, z, rot = 0, px) => { const u = unit(n, px); u.position.set(x, y, z); u.rotation.y = rot; if (n !== 2 && n !== 3 && n !== 9) solid(x - 0.7, y, z - 0.45, 1.4, 2, 0.9); return add(u); };

export function init() {
SPR = (() => {
  const BASE = ["................", ".......rr.......", ".......ww.......", "...wwwwwwwwww...", "..wkkkkkkkkkkw..", "..wkVVVVVVVVkw..", "..wkVEEEEEEVkw..", "..wkVVVVVVVVkw..", "..wkkkkkkkkkkw..", "..wkgkgkgkgkkw..", "..wkkkkkkkkkkw..", "...wwwwwwwwww...", "................", ".....dddddd.....", "......dddd......", "................"];
  const withVisor = (map, v, c = 4) => map.map((r, i) => (i >= 5 && i <= 7 ? r.slice(0, c) + v[i - 5] + r.slice(c + v[i - 5].length) : r));
  const setRows = (map, rows) => { const m = [...map]; for (const k in rows) m[k] = rows[k]; return m; };
  const s = { 9: BASE };
  s[1] = withVisor(["................", ".......rr.......", ".......ww.......", "....wwwwwwww....", "...wkkkkkkkkw...", "...wkVVVVVVkw...", "...wkVVVVVVkw...", "...wkVVVVVVkw...", "...wkkkkkkkkw...", "...wkgkgkgkkw...", "...wkkkkkkkkw...", "....wwwwwwww....", "................", "......dddd......", ".......dd.......", "................"], ["VVVVVV", "VVEEVV", "VVVVVV"], 5);
  s[2] = withVisor(setRows(BASE, { 0: "...............p", 1: ".......rr.....pp", 2: ".......ww....pp.", 3: "...wwwwwwwwwwd.." }), ["VEEEVEEV", "VVVVVVVV", "VEEVEEEV"]);
  s[3] = withVisor(setRows(BASE, { 9: "..wwwwwwwwwwww..", 10: "..wppppppppppw..", 11: "..wpppprrppppw..", 12: "..wppppppppppw..", 13: "...wwwwwwwwww...", 14: "................", 15: ".....dddddd....." }), ["VVVVVVVV", "VVEEEEVV", "VVVVVVVV"]);
  s[4] = withVisor(setRows(BASE, { 1: "...pp...rr......", 2: "...ww...ww......" }), ["VVVEEVVV", "VVEVVEVV", "VVVEEVVV"]);
  s[5] = withVisor(setRows(BASE, { 0: ".....rrrrrr.....", 1: ".......ww.......", 2: ".......ww.......", 13: "................", 14: "......dddd......" }), ["VEEVVEEV", "EVVEEVVE", "VEEVVEEV"]);
  s[6] = withVisor(setRows(BASE, { 10: "..wkddddddddkw..", 11: "...wwppppppww...", 12: "....pppppppp....", 13: "....piipiiip....", 14: "....pppppppp....", 15: "....piiiipip...." }), ["VEEVVEEV", "VEEVVEEV", "VVVVVVVV"]);
  s[7] = withVisor(setRows(BASE, { 4: "..wkkkkkkkkkkw.r", 5: "..wkVVVVVVVVkwr.", 6: "..wkVVVVVVVVkwr.", 7: "..wkVVVVVVVVkwr.", 8: "..wkkkkkkkkkkw.r" }), ["VEVVVVEV", "VVVVVVVV", "VVEEEEVV"]);
  s[8] = withVisor(setRows(BASE, { 0: ".......rr.......", 1: "......rrrr......", 2: ".......rr......." }), ["VVVEVVVV", "EEEVVEEE", "VVVVEVVV"]);
  return s;
})();
}
