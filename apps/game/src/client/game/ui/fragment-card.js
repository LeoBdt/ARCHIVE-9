import { $, REF, T, hash, pick, rng } from "../engine/boot.js";
import { CH, DRAWERS } from "../data/server-data.js";
import { UNIT, add } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { fiche } from "./info-sheet.js";
import { archives, shelfSlots } from "../world/castle.js";
import { html, put } from "../../ui/html.ts";

/* ---------- a fragment's card (the site's index card) ---------- */
const NATURE = [["FAIT", ""], ["SELON", "who"], ["POUR RIRE", ""], ["DÉDUIT ?", "dashed"]];
const POOL = [
  ["On dit « faire un Théo » quand quelqu'un casse un truc en voulant l'améliorer ; ça vient de l'alim cramée en direct en vocal, et depuis personne n'overclocke quoi que ce soit sans qu'on le lui ressorte.", "« prêt samedi » veut dire jamais : ça vient du serveur Factorio de Sacha, annoncé prêt pour un samedi d'octobre, devenu une unité de temps.", "Le grille-pain de {n} « se prend pour un serveur » parce qu'il fait du bruit la nuit ; il a un surnom, une tier-list, et un salon où personne ne poste."],
  ["{n} a raté son train pour Lyon le 12 décembre parce qu'il finissait une partie classée, puis a raconté toute la soirée qu'il « avait gagné quand même ».", "{n} a passé une nuit entière à essayer de traduire le code inventé de Glyphrain après la mise à jour des agents, et pense encore avoir trouvé la clé.", "Pendant le sondage pour renommer le vocal, {n} a voté onze fois avec des comptes de test avant que Kurt ne s'en rende compte."],
  ["{n} ne mange pas de coriandre, « même cachée », et le rappelle dès que quelqu'un poste une recette dans #cuisine.", "{n} écoute surtout du rap français des années 2000 et a eu trois fois le même album dans son wrapped.", "{n} préfère les jeux de gestion aux jeux de tir, mais joue quand même aux jeux de tir parce que tout le monde y joue."],
  ["{n} est en alternance dans une boîte de logistique à Rouen : trois semaines en entreprise, une semaine à l'école.", "{n} cherche un stage de fin d'études en développement web pour avril, plutôt à Paris, et a demandé des relectures de CV dans #tech."],
  ["{n} et Lou se connaissent depuis le collège ; ils se chambrent tout le temps, mais c'est elle qu'il appelle quand ça ne va pas.", "{n} répond presque toujours aux messages de Nico dans la minute, même tard la nuit."],
  ["{n} veut monter un serveur Minecraft moddé pour janvier et a déjà demandé qui serait partant dans #game.", "{n} prépare un voyage au Japon pour l'été 2027 avec deux amis du serveur et tient un tableur des prix des billets."],
  ["{n} s'est fait une entorse à la cheville au foot le 8 décembre et ne vient pas aux soirées avant la fin du mois.", "{n} dit qu'il dort mal depuis la reprise des cours et se couche rarement avant 2 h."],
];
export const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const today = () => { const d = new Date(); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export function fragInfo(s, k, dr) {
  const r = rng(hash(s.ds.name + k) + 1), who = s.ds.name === "Le Royaume" ? pick(["Nico", "Lou", "Malik", "Sacha", "Jade"], r) : s.ds.name;
  const day = new Date(Date.now() - Math.floor(r() * 60) * 86400000);
  const nat = NATURE[r() < 0.6 ? 0 : r() < 0.5 ? 1 : r() < 0.5 ? 2 : 3];
  return { ref: Array.from({ length: 6 }, () => REF[Math.floor(r() * REF.length)]).join(""), text: pick(POOL[dr % POOL.length], r).replaceAll("{n}", who), nat, selon: pick(["Lou", "Nico", "Malik"], r), conf: 2 + Math.floor(r() * 4), when: `${day.getDate()} ${MONTHS[day.getMonth()]}`, where: pick(CH.filter((c) => c.n > 30), r)?.name ?? "un salon" };
}
const natOf = (f) => (f.nat[0] === "SELON" ? `SELON ${f.selon.toUpperCase()}` : f.nat[0]);
function openCard(s, k, dr) {
  const f = fragInfo(s, k, dr), veil = $("#veil");
  put(veil, html`<div class="card"><span class="ref">#${f.ref}</span><span class="dr" data-css="background:${DRAWERS[dr][1]}">${DRAWERS[dr][0]}</span><span class="stamp ${f.nat[1] === "dashed" ? "dashed" : ""}">${natOf(f)}</span><p>${f.text}</p><div class="meta">Dossier ${s.ds.name === "Le Royaume" ? "du Royaume" : "de " + s.ds.name} · fiabilité <span class="conf">${[1, 2, 3, 4, 5].map((i) => html`<i class="${i <= f.conf ? "on" : ""}"></i>`)}</span></div><div class="meta">${f.when} · dans ${f.where} · <button>Voir le message</button></div><button class="x">Fermer</button></div>`);
  veil.style.display = "flex"; $("#tip").style.display = "none"; snd("bookFlip2", null, 0.5);
  veil.querySelector(".x").onclick = closeCard; veil.onclick = (e) => e.target === veil && closeCard();
}
export function closeCard() { $("#veil").style.display = "none"; }
// a shelf seen up close: every scroll becomes its own object, hover pulls it out, click reads it
let CREAM;
let RIB;

export function init() {
// a shelf seen up close: every scroll becomes its own object, hover pulls it out, click reads it
CREAM = new T.MeshLambertMaterial({ color: "#e9e4d6" });
RIB = DRAWERS.map(([, c]) => new T.MeshLambertMaterial({ color: c }));
archives.shelves.forEach((s) => {
  s.st.enter = () => {
    // a shelf that faces north is the same thing turned around: the pull of a hovered scroll stays towards you
    const g = new T.Group(), k = s.f; if (k < 0) g.rotation.y = Math.PI;
    for (const t of shelfSlots(s)) {
      const m = new T.Group(), body = new T.Mesh(UNIT, CREAM), band = new T.Mesh(UNIT, RIB[t.dr]);
      body.scale.set(t.sp * 0.8, 0.13, 0.3); band.scale.set(t.sp * 0.45, 0.07, 0.02); band.position.z = 0.155; m.add(body, band); m.position.set(k * t.p.x, t.p.y, k * t.p.z);
      const item = { root: m, tip: () => { const f = fragInfo(s, t.k, t.dr); return fiche(`#${f.ref}`, [natOf(f), DRAWERS[t.dr][0], f.when]); }, click: () => openCard(s, t.k, t.dr) };
      body.userData.hot = band.userData.hot = { st: s.st, item }; g.add(m);
    }
    add(g); s.st.extra = g; s.scrolls.visible = false;
  };
  s.st.leave = () => { s.st.extra?.removeFromParent(); s.st.extra = null; s.scrolls.visible = true; };
});
}
