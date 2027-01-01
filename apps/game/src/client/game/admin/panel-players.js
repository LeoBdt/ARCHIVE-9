import { SAVES } from "../../net/saves.ts";
import { fr } from "../engine/boot.js";
import { WITEMS } from "../actors/wear-pieces.js";
import { PURSE } from "../../net/purse.ts";
import { WEAR_OWNED, wearKeep } from "../actors/wear-player.js";
import { SECRETS } from "../world/surroundings.js";
import { PROGRESS, SUBS, ZN, ZONES, resetProgress } from "../world/places.js";
import { emoDef } from "../emotes/emotes.js";
import { PREMIUM } from "../emotes/premium.js";
import { ZONE_EM } from "../emotes/zone.js";
import { MAP_EM } from "../emotes/map.js";
import { GARDE_SLOTS } from "../ui/wardrobe-views.js";
import { ROY, SHOP_FAM, SHOP_RAR, petFollow, roy } from "../shop/shop.js";
import { PN, pnAsk, pnDay, pnDraw, pnH, pnLog, pnNow, pnSection } from "./panel.js";
import { pnAva, pnChar, pnPic } from "./panel-images.js";
import { PN_PAGE, pnFind, pnIsTester, pnPaged, pnSearch, pnSeg } from "./panel-access.js";

/* ---------- admin panel, « Joueurs »: who is in, who came, how far each one is, what each one owns; and what he can do to one ----------
   Prod: the progress and inventory tables of the game (PLAN-PROD étape 4), presence from the service `game`. Giving an object writes an
   inventory row without any ROY movement; taking one back deletes the row and gives no ROY back. */
// the owner himself is the mockup's real player: his row reads the game's own state, and what is done to it really happens
function pnMe() {
  const own = [...ROY.st.own.pet.map((x) => "pet:" + x), ...ROY.st.own.emote.map((x) => "emote:" + x), ...[...WEAR_OWNED].map((x) => "outfit:" + x)];
  return { id: PN.me.id, name: PN.me.name, me: true, on: true, at: ZN.zone?.name ?? ZONES[0].name, first: PN.ago(60 * 24 * 12), last: pnNow(), playS: PROGRESS.playedS, zones: Object.keys(PROGRESS.zones).length, subs: Object.keys(PROGRESS.subs).length, secrets: Object.keys(PROGRESS.secrets).length, arch: Object.keys(PROGRESS.archives).length, own, barred: null };
}
const pnAll = () => [pnMe(), ...PN.players], pnPl = (id) => (id === PN.me.id ? pnMe() : PN.players.find((p) => p.id === id));
const pnDur = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${fr(h)} h ${String(m).padStart(2, "0")}` : `${m} min`; };
// everything that can be owned, by family (the shop's own tables; a pet that is never sold is won, not given here)
export function pnCatalog() {
  return [["Familiers", PN.fam.filter((f) => SHOP_RAR[f.rar].price).map((f) => "pet:" + f.id)], ["Émotes", [...PREMIUM, ...ZONE_EM, ...MAP_EM].map((d) => "emote:" + d.id)], ["Tenues", GARDE_SLOTS.flatMap((sl) => PN.fit[sl.id].filter((x) => x.rar).map((x) => `outfit:${sl.id}:${x.id}`))]];
}
const pnPlState = (p) => (p.barred ? "Exclu" : p.on ? `En jeu, ${p.at}` : `Vu le ${pnDay(p.last)}`);

function pnJoueurs() {
  if (PN.ui.pl && pnPl(PN.ui.pl)) return pnJoueur(pnPl(PN.ui.pl));
  const A = pnAll(), f = PN.ui.pf ?? "all", L = pnFind(A.filter((p) => (f === "on" ? p.on : f === "bar" ? p.barred : true)), PN.ui.qp, (p) => p.name + " " + p.id).sort((a, b) => (b.me ? 1 : 0) - (a.me ? 1 : 0) || (b.on ? 1 : 0) - (a.on ? 1 : 0) || (a.last < b.last ? 1 : -1));
  const n = (k) => fr(A.filter((p) => (k === "on" ? p.on : k === "bar" ? p.barred : true)).length);
  return pnH`<h3>Joueurs<b>${fr(A.length)}</b></h3><div class="pn-bar">${pnSeg("pf", f, [["all", `Tous (${n("all")})`], ["on", `En jeu (${n("on")})`], ["bar", `Exclus (${n("bar")})`]], "pf")}${pnSearch("qp", "pp", "Chercher un pseudo ou un identifiant")}</div>
<div class="pn-list pn-pl">${pnPaged("pp", L, (p) => pnH`<button class="pn-li" data-a="pl" data-id="${p.id}" data-f="pl-${p.id}"><b>${pnAva(p.name)}${p.name}${p.me ? pnH`<i class="pn-tag">Moi</i>` : ""}${pnIsTester(p.id) ? pnH`<i class="pn-tag">Testeur</i>` : ""}</b><span class="${p.barred ? "bad" : p.on ? "ok" : ""}">${pnPlState(p)}</span><span>${p.zones}/${ZONES.length} contrées · ${p.subs}/${SUBS.length} lieux · ${p.secrets}/${SECRETS.length} secrets</span><span>${fr(p.own.length)} ${p.own.length > 1 ? "objets" : "objet"}</span></button>`, A.length > 1 || PN.ui.qp ? "Aucun joueur ne correspond" : "Personne n'est encore venu")}</div>`;
}
// what may be given: the shop's tiles, one family at a time. A tile is picked, then given: nothing leaves on the first click
function pnGift(cat) {
  const g = cat.find((c) => c[0] === PN.ui.gk) ?? cat[0], L = pnFind(g[1], PN.ui.qg, PN.label), k = PN.ui.gift;
  return pnH`<div class="pn-tabs" role="group">${cat.map(([n, A]) => pnH`<button data-a="gk" data-v="${n}" data-f="gk-${n}" aria-pressed="${g[0] === n}">${n}<b>${fr(A.length)}</b></button>`)}</div>
<div class="pn-bar">${pnSearch("qg", "pg", "Chercher un objet")}<button class="pn-b1" data-a="give" data-f="give" aria-disabled="${!k}">${k ? `Donner : ${PN.label(k)}` : "Donner"}</button></div>
<div class="pn-pick">${pnPaged("pg", L, (x) => pnH`<button data-a="gpick" data-k="${x}" data-f="gp-${x}" aria-pressed="${x === k}">${pnPic(x)}<span>${PN.label(x).replace(/^Émote /, "")}</span></button>`, "Rien à ce nom")}</div>`;
}
function pnJoueur(p) {
  const M = PN.moves.filter((m) => m.pid === p.id && m.st === "applied"), sum = (k) => M.filter((m) => m.kind === k).reduce((s, m) => s + m.n, 0) + (p.me && k === "achat" ? ROY.st.moves.reduce((s, m) => s - Math.min(0, m.n), 0) : 0);
  const cat = pnCatalog().map(([g, L]) => [g, L.filter((k) => !p.own.includes(k))]).filter(([, L]) => L.length);
  return pnH`<div class="pn-back"><button class="pn-b3" data-a="plback" data-f="plback">Revenir à la liste</button></div>
<h3 class="pn-name">${pnAva(p.name)}${pnChar(p.me ? "toi" : p.name)}${p.name}${p.me ? pnH`<i class="pn-tag">Moi</i>` : ""}${pnIsTester(p.id) ? pnH`<i class="pn-tag">Testeur</i>` : ""}</h3>
<dl class="pn-kv"><dt>Identifiant Discord</dt><dd><code>${p.id}</code></dd><dt>État</dt><dd>${pnPlState(p)}${p.barred ? pnH`, depuis le ${pnDay(p.barred.at)}${p.barred.why ? pnH` : ${p.barred.why}` : ""}` : ""}</dd>
<dt>Première venue</dt><dd>${pnDay(p.first)}</dd><dt>Temps de jeu</dt><dd>${pnDur(p.playS)}</dd>
<dt>Contrées</dt><dd>${p.zones} sur ${ZONES.length}</dd><dt>Lieux</dt><dd>${p.subs} sur ${SUBS.length}</dd><dt>Secrets</dt><dd>${p.secrets} sur ${SECRETS.length}</dd><dt>ARCHIVE rencontrées</dt><dd>${p.arch} sur 9</dd>
<dt>ROY gagnés en jeu</dt><dd>${roy(sum("gain"))}</dd><dt>ROY dépensés en jeu</dt><dd>${roy(sum("achat"))}</dd></dl>
<h3>Objets<b>${fr(p.own.length)}</b></h3><div class="pn-list">${p.own.length ? p.own.map((k) => pnH`<div class="pn-li" data-f="own-${k}">${pnPic(k)}<b>${PN.label(k)}</b><button class="pn-b3" data-a="take" data-k="${k}" data-f="take-${k}">Reprendre</button></div>`) : pnH`<p class="pn-none">Aucun objet</p>`}</div>
${cat.length ? pnH`<div class="pn-acts pn-pad"><button class="pn-b2" data-a="gopen" data-f="gopen" aria-expanded="${!!PN.ui.gopen}">${PN.ui.gopen ? "Fermer le choix" : "Donner un objet"}</button></div>${PN.ui.gopen ? pnGift(cat) : ""}` : ""}
<h3>Agir</h3><div class="pn-acts pn-pad">${p.on && !p.me ? pnH`<button class="pn-b2" data-a="kick" data-f="kick">Terminer sa partie</button>` : ""}${p.me && SAVES.account ? "" : pnH`<button class="pn-b2" data-a="wipe" data-f="wipe">Remettre sa progression à zéro</button>`}${p.me ? "" : p.barred ? pnH`<button class="pn-b2" data-a="unbar" data-f="bar">Lever l'exclusion</button>` : pnH`<button class="pn-b1 red" data-a="bar" data-f="bar">Exclure du jeu</button>`}</div>
${p.me || p.barred ? "" : pnH`<div class="pn-add"><input type="text" data-i="why" data-f="why" value="${PN.ui.why ?? ""}" maxlength="200" placeholder="Raison de l'exclusion" aria-label="Raison de l'exclusion"></div>`}`;
}
const pnCur = () => pnPl(PN.ui.pl);
function pnOwnSet(p, key, has) {
  if (!p.me) { const q = PN.players.find((x) => x.id === p.id); q.own = has ? [...q.own, key] : q.own.filter((k) => k !== key); return; }
  if (!PURSE.madeUp) return; // what you own is the server's to say
  const [k, a, b] = key.split(":"), id = k === "outfit" ? a + ":" + b : a;
  if (has) ROY.give(k, id); else if (k === "outfit") { WEAR_OWNED.delete(id); wearKeep(); } else { ROY.st.own[k] = ROY.st.own[k].filter((x) => x !== a); if (k === "pet" && ROY.st.pet === a) petFollow(null); }
  ROY.save();
}

export function init() {
// the full lists, whatever the switches of « Ajouts » hide from the shop (they empty SHOP_FAM and WITEMS in place)
PN.fam = [...SHOP_FAM]; PN.fit = Object.fromEntries(GARDE_SLOTS.map((sl) => [sl.id, [...WITEMS[sl.id]]]));
PN.label = (key) => { const [k, a, b] = key.split(":"); return k === "pet" ? PN.fam.find((f) => f.id === a)?.name ?? a : k === "emote" ? "Émote " + (emoDef(a)?.name ?? a) : PN.fit[a]?.find((x) => x.id === b)?.name ?? b; };
pnSection("joueurs", pnJoueurs, {
  pf(el) { PN.ui.pf = el.dataset.v; PN.ui.pp = PN_PAGE; pnDraw(); },
  pl(el) { PN.ui.pl = el.dataset.id; PN.ui.gift = ""; PN.ui.why = ""; PN.ui.gopen = false; PN.ui.qg = ""; pnDraw(); PN.el.querySelector(".pn-main").scrollTop = 0; PN.el.querySelector("[data-f=plback]")?.focus(); },
  plback() { const id = PN.ui.pl; PN.ui.pl = null; pnDraw(); PN.el.querySelector(`[data-f="pl-${id}"]`)?.focus(); },
  gopen() { PN.ui.gopen = !PN.ui.gopen; PN.ui.gift = ""; pnDraw(); },
  gk(el) { PN.ui.gk = el.dataset.v; PN.ui.gift = ""; PN.ui.pg = PN_PAGE; pnDraw(); },
  gpick(el) { PN.ui.gift = PN.ui.gift === el.dataset.k ? "" : el.dataset.k; pnDraw(); },
  give() { const p = pnCur(), k = PN.ui.gift; if (!k) return; pnOwnSet(p, k, true); PN.ui.gift = ""; pnLog("joueurs", `Objet donné à ${p.name}`, null, PN.label(k)); pnDraw(); },
  take(el) { const p = pnCur(), k = el.dataset.k; pnAsk(`Reprendre « ${PN.label(k)} » à ${p.name} ?`, ["L'objet quitte son inventaire tout de suite.", "Aucun ROY ne lui est rendu."], "Reprendre", () => { pnOwnSet(p, k, false); pnLog("joueurs", `Objet repris à ${p.name}`, PN.label(k), null); }); },
  kick() { const p = pnCur(); pnAsk(`Terminer la partie de ${p.name} ?`, ["Sa connexion est coupée tout de suite.", "Sa progression et ses objets sont gardés. Il peut revenir."], "Terminer sa partie", () => { Object.assign(PN.players.find((x) => x.id === p.id), { on: false, at: null, last: pnNow() }); pnLog("joueurs", `Partie de ${p.name}`, "En jeu", "Terminée"); }); },
  wipe() {
    const p = pnCur();
    pnAsk(`Remettre à zéro la progression de ${p.name} ?`, [`${p.zones} contrées, ${p.subs} lieux, ${p.secrets} secrets et ${p.arch} ARCHIVE rencontrées sont oubliés.`, "Ses objets et ses ROY restent.", "Un secret déjà payé ne paie pas une seconde fois."], "Remettre à zéro",
      () => { const was = `${p.zones} contrées, ${p.subs} lieux, ${p.secrets} secrets`; if (p.me) resetProgress(); else Object.assign(PN.players.find((x) => x.id === p.id), { zones: 0, subs: 0, secrets: 0, arch: 0, playS: 0 }); pnLog("joueurs", `Progression de ${p.name}`, was, "Zéro"); });
  },
  bar() {
    const p = pnCur(), why = (PN.ui.why ?? "").trim();
    pnAsk(`Exclure ${p.name} du jeu ?`, [p.on ? "Sa partie est coupée tout de suite." : "Il n'est pas en jeu.", "Il lit : 404, cette page n'existe pas.", "Sa progression, ses objets et ses ROY sont gardés.", why ? `Raison notée : ${why}` : "Aucune raison notée."], "Exclure",
      () => { Object.assign(PN.players.find((x) => x.id === p.id), { on: false, at: null, last: p.on ? pnNow() : p.last, barred: { at: pnNow(), why } }); pnLog("joueurs", `Exclusion de ${p.name}`, "Peut entrer", why ? `Exclu : ${why}` : "Exclu"); });
  },
  unbar() { const p = pnCur(); PN.players.find((x) => x.id === p.id).barred = null; pnLog("joueurs", `Exclusion de ${p.name}`, "Exclu", "Peut entrer"); pnDraw(); },
}, { why(el) { PN.ui.why = el.value; } });
}
