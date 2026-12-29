import { fr, rng, usd } from "../engine/boot.js";
import { PN, PN_ACT, PN_NAV, pnDay, pnDraw, pnH, pnNow, pnSection } from "./panel.js";
import { PN_MODE, PN_PAGE, pnFind, pnOnline, pnPaged, pnSearch } from "./panel-access.js";
import { PN_LINK } from "./panel-roy.js";

/* ---------- admin panel, « État » (where it opens: is all well, what waits for him) and « Journal » (who did what, before → after) ----------
   Prod: « État » is one read of the service `game` (its own counters: sockets, tick, memory, errors of the last 24 h, its version) and of
   the trial's (`game-essai`, PLAN-PROD § 9). The panel shows versions; it does not deploy (the scripts on the server do: the web container
   cannot restart another one). « Journal » is a table every route of this panel writes to, in the same transaction as the change. */
let PN_SECNAME;
// what waits for him, each line a way to its section
function pnAlerts() {
  const s = PN.s, bad = PN.moves.filter((m) => m.st !== "applied").length, pan = PN.photos.filter((x) => x.res === "panne").length, sw = Object.keys(s.sw).length, er = PN.health.errors.reduce((n, e) => n + e.n, 0);
  return [s.closed && ["ouverture", "Le jeu est fermé"], s.mode !== "all" && ["ouverture", `Entrée : ${PN_MODE[s.mode].toLowerCase()}`], s.link !== "ok" && ["roy", PN_LINK[s.link][1] + ", la boutique est fermée"], bad && ["roy", `${fr(bad)} ${bad > 1 ? "mouvements ROY à rejouer" : "mouvement ROY à rejouer"}`],
    s.photoStop && ["persos", "Envoi des photos arrêté"], !s.photoStop && s.photoSpent >= s.photoBudget && ["persos", "Budget des photos dépensé"], pan && ["persos", `${fr(pan)} ${pan > 1 ? "personnages sans réponse du modèle" : "personnage sans réponse du modèle"}`],
    sw && ["ajouts", `${fr(sw)} ${sw > 1 ? "ajouts pas encore pour tous" : "ajout pas encore pour tous"}`], er && ["etat", `${fr(er)} ${er > 1 ? "erreurs" : "erreur"} en 24 h`]].filter(Boolean);
}
function pnEtat() {
  const s = PN.s, H = PN.health, A = pnAlerts(), on = pnOnline().length + 1, E = H.essai;
  return pnH`<h3>À regarder<b>${fr(A.length)}</b></h3><div class="pn-list pn-al">${A.length ? A.map(([sec, t]) => pnH`<button class="pn-li" data-a="sec" data-id="${sec}" data-f="al-${sec}-${t}"><b>${t}</b><span>${PN_SECNAME[sec]}</span></button>`) : pnH`<p class="pn-none">Rien à signaler</p>`}</div>
<div class="pn-tiles"><div><span>Jeu</span><b class="${s.closed ? "bad" : "ok"}">${s.closed ? "Fermé" : "Ouvert"}</b><small>${PN_MODE[s.mode]}</small></div><div><span>En jeu</span><b>${fr(on)}</b><small>${fr(PN.players.length + 1)} venus</small></div>
<div><span>Royaume Games</span><b class="${PN_LINK[s.link][0]}">${s.link === "ok" ? "Répond" : s.link === "key" ? "Clé refusée" : "Ne répond pas"}</b><small>${pnDay(s.linkAt)}</small></div><div><span>Photos</span><b class="${s.photoStop ? "bad" : ""}">${s.photoStop ? "Arrêtées" : usd(s.photoSpent)}</b><small>sur ${usd(s.photoBudget)}</small></div></div>
<h3>Service du jeu</h3><dl class="pn-kv"><dt>Joueurs connectés</dt><dd>${fr(on)}</dd><dt>Connexions ouvertes</dt><dd>${fr(H.sockets + 1)}</dd><dt>Tick du serveur</dt><dd>${H.tickHz} par seconde, ${String(H.tickMs).replace(".", ",")} ms de calcul</dd><dt>En marche depuis</dt><dd>${pnDay(H.up)}</dd><dt>Relevé</dt><dd>${pnDay(H.at)}</dd></dl>
<div class="pn-meter"><span>Mémoire</span><i><b data-w="${(H.mem / H.memMax) * 100}" class="${H.mem / H.memMax > 0.85 ? "full" : ""}"></b></i><span>${fr(H.mem)} sur ${fr(H.memMax)} Mo</span></div>
<div class="pn-acts pn-pad"><button class="pn-b2" data-a="hread" data-f="hread">Relire</button></div>
<h3>Versions</h3><table class="pn-t left"><thead><tr><th></th><th>Version</th><th>Commit</th><th>En ligne depuis</th><th>Mémoire</th><th>Dedans</th></tr></thead><tbody><tr><th>Le jeu, /jeu</th><td>${H.game.v}</td><td><code>${H.game.commit}</code></td><td>${pnDay(H.game.at)}</td><td>${fr(H.mem)} Mo</td><td>${fr(on)}</td></tr>
<tr><th>L'essai, /jeu-essai</th>${E.on ? pnH`<td>${E.v}, PR ${E.pr}</td><td><code>${E.commit}</code></td><td>${pnDay(E.at)}</td><td>${fr(E.mem)} Mo</td><td>${fr(E.inside)}</td>` : pnH`<td colspan="5">Éteint</td>`}</tr></tbody></table>
${E.on ? pnH`<dl class="pn-kv"><dt>L'essai laisse entrer</dt><dd>Moi et les ${fr(s.testers.length)} testeurs</dd><dt>Son porte-monnaie</dt><dd>Faux, à part des vrais ROY</dd></dl>` : ""}
<h3>Erreurs en 24 h<b>${fr(H.errors.reduce((n, e) => n + e.n, 0))}</b></h3><div class="pn-list pn-er">${H.errors.length ? H.errors.map((e) => pnH`<div class="pn-li"><time>${pnDay(e.at)}</time><span class="n">${fr(e.n)} fois</span><b>${e.msg}</b></div>`) : pnH`<p class="pn-none">Aucune erreur</p>`}</div>`;
}
function pnJournal() {
  const f = PN.ui.jf ?? "", L = pnFind(PN.log.filter((r) => !f || r.sec === f), PN.ui.qj, (r) => `${r.who} ${r.what} ${r.before ?? ""} ${r.after ?? ""}`), used = PN_NAV.filter(([id]) => PN.log.some((r) => r.sec === id));
  return pnH`<h3>Journal des actions<b>${fr(PN.log.length)}</b></h3><div class="pn-bar"><select data-i="jf" data-f="jf" aria-label="Section">${[["", "Toutes les sections"], ...used].map(([id, l]) => pnH`<option value="${id}" ${f === id ? pnH`selected` : ""}>${l}</option>`)}</select>${pnSearch("qj", "pj", "Chercher dans le journal")}</div>
<div class="pn-list pn-jr">${pnPaged("pj", L, (r) => pnH`<div class="pn-li"><time>${pnDay(r.at)}</time><span>${r.who}</span><span>${PN_SECNAME[r.sec]}</span><b>${r.what}</b><span class="ba">${r.before != null ? pnH`<s>${r.before}</s>` : ""}${r.before != null && r.after != null ? pnH`<i>→</i>` : ""}${r.after != null ? pnH`<u>${r.after}</u>` : ""}</span></div>`, PN.log.length ? "Aucune action ne correspond" : "Aucune action")}</div>`;
}

export function init() {
/* ---------- admin panel, « État » (where it opens: is all well, what waits for him) and « Journal » (who did what, before → after) ----------
   Prod: « État » is one read of the service `game` (its own counters: sockets, tick, memory, errors of the last 24 h, its version) and of
   the trial's (`game-essai`, PLAN-PROD § 9). The panel shows versions; it does not deploy (the scripts on the server do: the web container
   cannot restart another one). « Journal » is a table every route of this panel writes to, in the same transaction as the change. */
PN_SECNAME = Object.fromEntries(PN_NAV);
// its own draw, never Math.random (10-three.js): the figures move a little at each reading, as a real one would
{ const R = rng(4471); PN_ACT.hread = () => { const H = PN.health, on = pnOnline().length; H.at = pnNow(); H.tickMs = +(0.6 + on * 0.05 + R() * 0.3).toFixed(2); H.mem = Math.round(61 + on * 2 + R() * 6); H.sockets = on + (PN.kind === "vide" ? 0 : 1); pnDraw(); }; }
pnSection("etat", pnEtat);
pnSection("journal", pnJournal, {}, { jf(el) { PN.ui.jf = el.value; PN.ui.pj = PN_PAGE; pnDraw(); } });
PN.badge.etat = () => pnAlerts().length;
}
