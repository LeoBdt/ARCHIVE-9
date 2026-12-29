import { fr } from "../engine/boot.js";
import { GARDE_GATE } from "../ui/wardrobe-gate.js";
import { S } from "../engine/three-setup.js";
import { PN, PN_ACT, PN_IN, pnAsk, pnDraw, pnH, pnLog, pnNow, pnRank, pnSection, pnSet } from "./panel.js";
import { pnAva, pnIcon } from "./panel-images.js";

/* ---------- admin panel, « Ouverture »: who may enter, the testers, the switch that shuts the game without a redeploy ----------
   Prod: one row of settings read by the page /jeu, its files and its API at every request (PLAN-PROD § 8: 404 for whoever may not enter,
   not a hidden door), and by the service `game`, which drops the connections that lost the right. */
// shared by the lists of every section: a search that ignores case and accents, and « Afficher plus » by pages of 20
// (20 rows of 34 px fill the window's 680 px: one page is one screen)
export const PN_PAGE = 20, pnNorm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const pnFind = (L, q, text) => { const n = pnNorm(q ?? "").trim(); return n ? L.filter((x) => pnNorm(text(x)).includes(n)) : L; };
export function pnPaged(key, L, row, none) {
  const n = (PN.ui[key] ??= PN_PAGE), S = L.slice(0, n);
  return pnH`${L.length ? S.map(row) : pnH`<p class="pn-none">${none}</p>`}${L.length > n ? pnH`<div class="pn-more"><span>${fr(n)} sur ${fr(L.length)}</span><button class="pn-b2" data-a="more" data-k="${key}" data-f="more-${key}">Afficher plus</button></div>` : ""}`;
}
// a search field: data-k where its text is kept, data-p the list it sends back to its first page
export const pnSearch = (k, p, label) => pnH`<input class="pn-q" type="search" data-i="q" data-k="${k}" data-p="${p}" data-f="q-${k}" value="${PN.ui[k] ?? ""}" placeholder="${label}" aria-label="${label}" autocomplete="off" spellcheck="false">`;
// one choice among a few: the Options' boxes to tick
export const pnSeg = (act, cur, list, f, ico) => pnH`<div class="pn-seg" role="group">${list.map(([v, l]) => pnH`<button data-a="${act}" data-v="${v}" data-f="${f}-${v}" aria-pressed="${cur === v}">${ico?.[v] ? pnIcon(ico[v]) : ""}${l}</button>`)}</div>`;

export const PN_MODE = { owner: "Moi seul", testers: "Les testeurs", all: "Tous les membres" };
// may the one who looks enter? The owner always does (he shuts the game to work in it)
function pnCanEnter() { const r = pnRank(), s = PN.s; return r === 3 || (!s.closed && (s.mode === "all" || (s.mode === "testers" && r === 2))); }
export const pnOnline = () => PN.players.filter((p) => p.on);
export const pnIsTester = (id) => PN.s.testers.includes(id);

/* --- what the others meet: the shut game's words, or the site's « not found » when the game is not for them --- */
const pnShutHtml = (closed) => (closed ? pnH`<div class="pn-shut"><i class="face"></i><h1>ARCHIVE-9 · LE JEU</h1><p>${PN.s.msg}</p></div>` : pnH`<div class="pn-shut nf"><h1>404</h1><p>Cette page n'existe pas.</p></div>`);
// mockup: the screen really comes up for a visitor or a tester; « lever l'écran » is the mockup's own way back (prod has none)
function pnGate() {
  const on = !pnCanEnter() && !PN.skip, was = !PN.shut.hidden; if (!on && !was) return;
  PN.shut.hidden = !on; document.body.classList.toggle("pnshut", on); document.body.dataset.pnshut = on ? (PN.s.closed ? "ferme" : "404") : "";
  if (on) { pnSet(PN.shut, pnH`${pnShutHtml(PN.s.closed)}<button class="pn-b2" id="pnskip">Maquette : lever l'écran</button>`); S.keys.clear(); GARDE_GATE.on = true; GARDE_GATE.fn = (e) => { if (e.type === "click" && e.target.id === "pnskip") { PN.skip = true; pnGate(); } }; }
  else { PN.shut.textContent = ""; if (!PN.open) { GARDE_GATE.on = false; GARDE_GATE.fn = null; } }
}

/* --- the section --- */
function pnOuverture() {
  const s = PN.s, on = pnOnline(), T = s.testers.map((id) => PN.members.find((m) => m.id === id)).filter(Boolean), q = PN.ui.qt ?? "";
  const cand = q.trim() ? pnFind(PN.members.filter((m) => !pnIsTester(m.id) && m !== PN.me), q, (m) => m.name + " " + m.id) : [];
  return pnH`<h3>Qui peut entrer</h3>${pnSeg("mode", s.mode, [["owner", PN_MODE.owner], ["testers", `${PN_MODE.testers} (${fr(T.length)})`], ["all", `${PN_MODE.all} (${fr(PN.members.length)})`]], "mode")}
<dl class="pn-kv"><dt>Les autres lisent</dt><dd>${s.mode === "all" ? "Rien : tout le monde entre" : "404, cette page n'existe pas"}</dd><dt>En jeu maintenant</dt><dd>${fr(on.length + 1)}</dd></dl>
<h3>Fermeture</h3><div class="pn-row2"><div><p class="pn-state ${s.closed ? "bad" : "ok"}">${s.closed ? "Le jeu est fermé" : "Le jeu est ouvert"}</p>
<div class="pn-acts">${s.closed ? pnH`<button class="pn-b1" data-a="reopen" data-f="shut">Rouvrir le jeu</button>` : pnH`<button class="pn-b1 red" data-a="shut" data-f="shut">Fermer le jeu</button>`}</div>
<label class="pn-lab" for="pnmsg">Ce que lisent les joueurs</label><textarea id="pnmsg" data-i="msg" data-f="msg" rows="3" maxlength="${PN_MSG_MAX}">${s.msg}</textarea><p class="pn-count">${fr(s.msg.length)} sur ${fr(PN_MSG_MAX)} caractères</p></div>
<div class="pn-prev" aria-label="Aperçu">${pnShutHtml(true)}</div></div>
<h3>Testeurs<b>${fr(T.length)}</b></h3><div class="pn-list">${T.length ? T.map((m) => pnH`<div class="pn-li" data-f="t-${m.id}">${pnAva(m.name)}<b>${m.name}</b><code>${m.id}</code><button class="pn-b3" data-a="tdel" data-id="${m.id}" data-f="tdel-${m.id}">Retirer</button></div>`) : pnH`<p class="pn-none">Aucun testeur</p>`}</div>
<div class="pn-add">${pnSearch("qt", "pt", "Chercher un membre du serveur")}</div>
${q.trim() ? pnH`<div class="pn-list">${pnPaged("pt", cand, (m) => pnH`<div class="pn-li" data-f="c-${m.id}">${pnAva(m.name)}<b>${m.name}</b><code>${m.id}</code><button class="pn-b2" data-a="tadd" data-id="${m.id}" data-f="tadd-${m.id}">Ajouter</button></div>`, "Aucun membre à ce nom")}</div>` : ""}
<h3>Deux fenêtres pour moi</h3>${s.mode === "all" ? pnH`<p class="pn-state">Coupé : le jeu est ouvert à tous</p>` : pnSeg("twowin", s.twoWin ? "1" : "0", [["1", "Autorisé"], ["0", "Coupé"]], "tw")}`;
}
// the shut screen's box holds four lines of 30 characters at 390 px wide: the message may not be longer than what is read at a glance there
const PN_MSG_MAX = 120;

export function init() {
PN_ACT.more = (el) => { PN.ui[el.dataset.k] += PN_PAGE; pnDraw(); };
PN_IN.q = (el) => { PN.ui[el.dataset.k] = el.value; PN.ui[el.dataset.p] = PN_PAGE; pnDraw(); };
PN.shut = document.createElement("div"); PN.shut.id = "pnshut"; PN.shut.hidden = true; document.body.append(PN.shut);
PN.onAccess.push(() => { PN.skip = false; pnGate(); });
pnSection("ouverture", pnOuverture, {
  mode(el) {
    const to = el.dataset.v, was = PN.s.mode; if (to === was) return;
    const out = to === "all" ? [] : pnOnline().filter((p) => to === "owner" || !pnIsTester(p.id));
    pnAsk(`Laisser entrer : ${PN_MODE[to].toLowerCase()} ?`, [to === "all" ? `Les ${fr(PN.members.length)} membres du serveur peuvent entrer.` : "Les autres lisent : 404, cette page n'existe pas.", out.length ? `${fr(out.length)} en jeu sont déconnectés tout de suite.` : "Personne en jeu n'est déconnecté.", ...(to === "all" && PN.s.twoWin ? ["Deux fenêtres pour moi : coupé."] : [])], "Appliquer",
      () => { PN.s.mode = to; for (const p of out) { p.on = false; p.at = null; p.last = pnNow(); } pnLog("ouverture", "Qui peut entrer", PN_MODE[was], PN_MODE[to]); if (to === "all" && PN.s.twoWin) { PN.s.twoWin = false; pnLog("ouverture", "Deux fenêtres pour moi", "Autorisé", "Coupé"); } pnGate(); });
  },
  shut() {
    const n = pnOnline().length;
    pnAsk("Fermer le jeu ?", [n ? `${fr(n)} en jeu sont déconnectés tout de suite. Leur progression est gardée.` : "Personne n'est en jeu.", `Ils lisent : « ${PN.s.msg} »`, "La boutique et les gains s'arrêtent. Je peux toujours entrer."], "Fermer le jeu",
      () => { PN.s.closed = true; for (const p of pnOnline()) { p.on = false; p.at = null; p.last = pnNow(); } pnLog("ouverture", "Jeu", "Ouvert", "Fermé"); pnGate(); });
  },
  reopen() { PN.s.closed = false; pnLog("ouverture", "Jeu", "Fermé", "Ouvert"); pnGate(); pnDraw(); },
  tadd(el) { PN.s.testers.push(el.dataset.id); pnLog("ouverture", "Testeur ajouté", null, PN.nameOf(el.dataset.id)); pnDraw(); },
  tdel(el) {
    const id = el.dataset.id, p = PN.players.find((x) => x.id === id), cut = PN.s.mode === "testers" && p?.on;
    const run = () => { PN.s.testers = PN.s.testers.filter((x) => x !== id); if (cut) { p.on = false; p.at = null; p.last = pnNow(); } pnLog("ouverture", "Testeur retiré", PN.nameOf(id), null); };
    if (cut) pnAsk(`Retirer ${PN.nameOf(id)} des testeurs ?`, ["Sa partie en cours est coupée tout de suite."], "Retirer", run); else { run(); pnDraw(); }
  },
  twowin(el) { const to = el.dataset.v === "1"; if (to === PN.s.twoWin) return; PN.s.twoWin = to; pnLog("ouverture", "Deux fenêtres pour moi", to ? "Coupé" : "Autorisé", to ? "Autorisé" : "Coupé"); pnDraw(); },
}, {
  // the message: kept as typed; one row in the log when he leaves the field, not one a letter
  msg(el, type) { if (type === "input") { PN.ui.msg0 ??= PN.s.msg; PN.s.msg = el.value; const c = el.parentNode.querySelector(".pn-count"), p = PN.el.querySelector(".pn-prev p"); if (c) c.textContent = `${fr(el.value.length)} sur ${fr(PN_MSG_MAX)} caractères`; if (p) p.textContent = el.value; } else if (PN.ui.msg0 != null) { if (PN.ui.msg0 !== PN.s.msg) pnLog("ouverture", "Message de fermeture", PN.ui.msg0, PN.s.msg); PN.ui.msg0 = null; } },
});
}
