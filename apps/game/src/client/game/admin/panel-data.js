import { rng } from "../engine/boot.js";
import { TASKS } from "../data/server-data.js";
import { hv } from "../engine/three-setup.js";
import { WITEMS } from "../actors/wear-pieces.js";
import { SECRETS } from "../world/surroundings.js";
import { MEMBERS } from "../actors/member-looks.js";
import { SUBS, ZONES } from "../world/places.js";
import { emoDef } from "../emotes/emotes.js";
import { PREMIUM } from "../emotes/premium.js";
import { ZONE_EM } from "../emotes/zone.js";
import { MAP_EM } from "../emotes/map.js";
import { GARDE_SLOTS } from "../ui/wardrobe-views.js";
import { ROY_PRICE, SHOP_FAM, SHOP_RAR, emoShop, petOf } from "../shop/shop.js";
import { PN, pnNow } from "./panel.js";



export function init() {
/* ---------- the admin panel's made-up data: what the service `game` would answer. #panneau-donnees=vide|plein (default: a few) ----------
   Its own generator (never Math.random: the camera tests replace it, and the world's seeded draws must not move). Everything here is read by
   the sections; what the owner changes is kept in PN.s and PN.d for the session. */
{
  const kind = (PN.kind = ["vide", "plein"].includes(hv("panneau-donnees")) ? hv("panneau-donnees") : "peu"), R = rng(93217), ri = (a, b) => a + Math.floor(R() * (b - a + 1)), one = (a) => a[Math.floor(R() * a.length)];
  const now = Date.now(), ago = (min) => new Date(now - min * 60000).toISOString(), snow = () => "3" + Array.from({ length: 17 }, () => ri(0, 9)).join("");
  const uuid = () => "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => ri(0, 15).toString(16));
  // the server's members: the mockup's own (48-looks.js), then pseudos as Discord has them; two are there to break a careless page
  const LONG = "Jean-Baptiste-Emmanuel de la Tour du Pin Gouvernet dit « le Très Patient Archiviste du Royaume »", HTML = `<img src=x onerror="document.title='XSS'"><b>Pirate</b>`;
  const base = MEMBERS.filter((m) => !m.bot).map((m) => m.name), tails = ["_", ".exe", "2009", "_off", "TV", "•°", "x", "-le-vrai", " ⚔", "404"];
  // plein: 164 members, eight pages of 20 and a rest, so a search and « Afficher plus » are both needed
  const names = kind === "plein" ? [...base, LONG, HTML, ...Array.from({ length: 164 - base.length - 2 }, (_, i) => (one(base) ?? "Membre") + one(tails) + (i % 3 ? "" : ri(2, 99)))] : [...base, LONG, HTML];
  PN.members = names.map((name) => ({ id: snow(), name }));
  PN.me = PN.members.find((m) => m.name === "Kurt") ?? PN.members[0];
  // what can be owned: read from the game's own tables when a section needs it (pnCatalog, 89-zzz-panneau-4-ajouts.js)
  const N = { zones: ZONES.length, subs: SUBS.length, secrets: SECRETS.length };
  const pets = SHOP_FAM.filter((f) => SHOP_RAR[f.rar].price).map((f) => "pet:" + f.id), emos = [...PREMIUM, ...ZONE_EM, ...MAP_EM].map((d) => "emote:" + d.id), fits = GARDE_SLOTS.flatMap((sl) => WITEMS[sl.id].filter((x) => x.rar).map((x) => `outfit:${sl.id}:${x.id}`));
  const some = (L, n) => { const o = new Set(); for (let i = 0; i < n && L.length; i++) o.add(one(L)); return [...o]; };
  // players: nobody / the two traps, a newcomer, a finisher, one barred, a few between / everybody
  const count = kind === "vide" ? 0 : kind === "plein" ? names.length - 1 : 9, pool = PN.members.filter((m) => m !== PN.me);
  const chosen = kind === "peu" ? [pool.find((m) => m.name === LONG), pool.find((m) => m.name === HTML), ...pool.slice(0, 7)].filter((m, i, L) => m && L.indexOf(m) === i) : pool.slice(0, count);
  PN.players = chosen.map((m, i) => {
    const k = i === 2 ? 0 : i === 3 ? 1 : R(), last = i < 4 ? ri(0, 30) : ri(1, 60 * 24 * 20), on = k > 0 && R() < (kind === "plein" ? 0.12 : 0.34);
    return { id: m.id, name: m.name, on, at: on ? one(ZONES).name : null, first: ago(last + ri(60, 60 * 24 * 40)), last: on ? ago(0) : ago(last), playS: Math.round(k * ri(600, 86400)), zones: Math.round(k * N.zones), subs: Math.round(k * k * N.subs), secrets: Math.floor(k * k * (N.secrets + 0.5)), arch: Math.floor(k * 9.5),
      own: k > 0.2 ? [...some(pets, ri(0, 3)), ...some(emos, ri(0, 3)), ...some(fits, ri(0, 5))] : [], barred: i === 5 ? { at: ago(4000), why: "Insultes répétées en jeu" } : null };
  });
  // ROY movements of the game, newest first. A gain is a secret found (the bank pays), a purchase goes back to the bank
  const label = (key) => { const [k, a, b] = key.split(":"); return k === "pet" ? petOf(a)?.name ?? a : k === "emote" ? "Émote " + (emoDef(a)?.name ?? a) : WITEMS[a]?.find((x) => x.id === b)?.name ?? b; };
  const cost = (key) => { const [k, a, b] = key.split(":"); return k === "pet" ? ROY_PRICE.pet[petOf(a).rar] : k === "emote" ? emoShop(a).price : ROY_PRICE.outfit[WITEMS[a].find((x) => x.id === b).rar]; };
  PN.label = label; PN.cost = cost; PN.uuid = uuid; PN.ago = ago;
  PN.moves = [];
  for (const p of PN.players) {
    for (const key of p.own) PN.moves.push({ id: uuid(), at: ago(ri(5, 60 * 24 * 9)), pid: p.id, kind: "achat", n: cost(key), reason: label(key), st: "applied", tries: 1 });
    for (let i = 0; i < p.secrets; i++) PN.moves.push({ id: uuid(), at: ago(ri(5, 60 * 24 * 9)), pid: p.id, kind: "gain", n: 150, reason: "Secret : " + SECRETS[i].name, st: "applied", tries: 1 });
  }
  PN.moves.sort((a, b) => (a.at < b.at ? 1 : -1));
  // the cases that need him: a payment that failed (nothing given), a gain still owed (bank empty), one still waiting for an answer
  if (PN.players.length) {
    const [a, b, c] = [PN.players[0], PN.players[1] ?? PN.players[0], PN.players[PN.players.length - 1]];
    PN.moves.unshift(
      { id: uuid(), at: ago(3), pid: c.id, kind: "achat", n: ROY_PRICE.pet.rare, reason: label("pet:renard"), st: "pending", tries: 1, err: "Pas de réponse en 4 s" },
      { id: uuid(), at: ago(41), pid: a.id, kind: "achat", n: ROY_PRICE.emote.zone, reason: "Émote Aurore", st: "failed", tries: 2, err: "Pas de réponse, 2 essais de 4 s. Rien n'a été donné." },
      { id: uuid(), at: ago(95), pid: b.id, kind: "gain", n: 150, reason: "Secret : " + SECRETS[0].name, st: "failed", tries: 1, err: "422 bank_insufficient_funds. Le gain reste dû." });
  }
  // characters drawn from Discord pictures: one row a member who went through the entry (87-garde-2-ecrans.js: validated, redrawn, refused, no answer)
  PN.photos = PN.players.map((p, i) => ({ at: p.first, pid: p.id, res: i % 7 === 3 ? "refus" : i % 9 === 5 ? "panne" : i % 3 ? "ok" : "redo", cost: 0 })).map((x) => ({ ...x, cost: x.res === "ok" ? 0.0004 : x.res === "redo" ? 0.0011 : 0 })).sort((a, b) => (a.at < b.at ? 1 : -1));
  // health of the service `game`. Memory: the site's container has 256 Mo (PLAN-PROD § 7), the game's own limit is to be measured
  const online = PN.players.filter((p) => p.on).length;
  PN.health = { at: pnNow(), tickHz: 20, tickMs: +(0.6 + online * 0.05).toFixed(2), mem: 61 + online * 2, memMax: 256, up: ago(60 * 31), sockets: online + (kind === "vide" ? 0 : 1),
    game: { v: "0.7.2", commit: "f0d49fa", at: ago(60 * 31) }, essai: kind === "vide" ? { on: false } : { on: true, v: "0.8.0-essai", pr: 131, commit: "a41c0de", at: ago(190), mem: 48, inside: kind === "plein" ? 3 : 1 },
    errors: kind === "vide" ? [] : [{ at: ago(41), n: 2, msg: "roy: POST /api/bank/payments sans réponse (4 s)" }, { at: ago(95), n: 1, msg: "roy: 422 bank_insufficient_funds" }, ...(kind === "plein" ? [{ at: ago(12), n: 37, msg: "ws: message refusé, rythme dépassé (joueur " + PN.players[9].id + ")" }, { at: ago(300), n: 4, msg: "vision: modèle sans réponse (30 s)" }, { at: ago(700), n: 1, msg: "ws: origine refusée" }] : [])] };
  // what he sets. Defaults of the mockup: open to all (the mockup is played as a visitor), every addition for everyone, Royaume Games answering.
  // secret 150 ROY: the 7 secrets together pay about one day of what a member earns elsewhere (≈ 950 ROY, PLAN.md). Cap a day: 20 players finding all of them
  PN.s = { mode: "all", testers: kind === "vide" ? [] : PN.members.filter((m) => ["Nico", "Lou", "Malik"].includes(m.name) || (kind === "plein" && [LONG, HTML].includes(m.name))).map((m) => m.id), closed: false,
    msg: "Le Royaume est fermé un moment. Je reviens vite.", twoWin: true, sw: kind === "plein" ? { "emote:dragon": 3, "pet:renard": 2, "zone:foothills": 2 } : {},
    secret: 150, cap: 150 * SECRETS.length * 20, link: kind === "plein" || hv("panneau-roy") === "panne" ? "down" : hv("panneau-roy") === "cle" ? "key" : "ok", bank: kind === "vide" ? 0 : 1284500, linkAt: ago(kind === "plein" ? 38 : 1),
    photoBudget: TASKS.find((t) => t.id === "vision").cap ?? 0, photoSpent: kind === "vide" ? 0 : kind === "plein" ? TASKS.find((t) => t.id === "vision").cap ?? 0 : TASKS.find((t) => t.id === "vision").spent, photoStop: false, mix: {} };
  // the log starts with what was done before today (nothing in « vide »)
  PN.log = kind === "vide" ? [] : [
    { at: ago(95), who: "Kurt", sec: "roy", what: "Prix des familiers rares", before: "8 000 ROY", after: "10 000 ROY" },
    { at: ago(60 * 26), who: "Kurt", sec: "joueurs", what: `Exclusion de ${PN.players[5]?.name ?? "un joueur"}`, before: "En jeu", after: "Exclu : insultes répétées en jeu" },
    { at: ago(60 * 31), who: "Kurt", sec: "ouverture", what: "Qui peut entrer", before: "Les testeurs", after: "Tous les membres" },
    { at: ago(60 * 50), who: "Kurt", sec: "ouverture", what: "Testeur ajouté", before: null, after: HTML },
    ...(kind === "plein" ? Array.from({ length: 70 }, (_, i) => { const [sec, what, before, after] = one([["ajouts", "Émote Bal", "Moi", "Testeurs"], ["ajouts", "Familier Chouette de l'observatoire", "Testeurs", "Tous"], ["monde", "Lumière, midi, soleil", "2,50", "2,30"], ["monde", "Météo pour tous", "Humeur d'ARCHIVE-9", "Clair"], ["roy", "Plafond versé par jour", "15 000 ROY", "24 000 ROY"], ["roy", "Prix, tenues, épique", "5 000 ROY", "6 000 ROY"], ["persos", "Budget des photos par jour", "0,10 $", "0,20 $"], ["ouverture", "Testeur ajouté", null, one(base)]]); return { at: ago(60 * 52 + i * 173), who: "Kurt", sec, what, before, after }; }) : []),
  ];
  PN.nameOf = (id) => PN.members.find((m) => m.id === id)?.name ?? id;
}
}
