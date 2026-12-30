import { REF, hash, pick, rng } from "../engine/boot.js";

// Fragments nobody wrote, for the day's ledger until it reads the journal, and for the made-up servers (dev/site.ts).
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
// the k-th fragment of a dossier, in the drawer dr; rooms: the names of the channels it can come from
export function madeUpFragment(name, k, dr, rooms) {
  const r = rng(hash(name + k) + 1), who = name === "Le Royaume" ? pick(["Nico", "Lou", "Malik", "Sacha", "Jade"], r) : name;
  const day = new Date(Date.now() - Math.floor(r() * 60) * 86400000);
  const nat = NATURE[r() < 0.6 ? 0 : r() < 0.5 ? 1 : r() < 0.5 ? 2 : 3];
  return { ref: Array.from({ length: 6 }, () => REF[Math.floor(r() * REF.length)]).join(""), text: pick(POOL[dr % POOL.length], r).replaceAll("{n}", who), nat, selon: pick(["Lou", "Nico", "Malik"], r), conf: 2 + Math.floor(r() * 4), at: day.getTime(), where: pick(rooms, r) ?? "un salon" };
}
