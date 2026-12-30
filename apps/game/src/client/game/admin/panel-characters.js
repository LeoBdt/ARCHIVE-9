import { fr, usd } from "../engine/boot.js";
import { PN, pnAsk, pnDay, pnDraw, pnH, pnLog, pnNow, pnSection } from "./panel.js";
import { pnAva, pnChar } from "./panel-images.js";
import { PN_PAGE, pnFind, pnPaged, pnSearch, pnSeg } from "./panel-access.js";

/* ---------- admin panel, « Personnages »: the characters drawn from Discord pictures by the vision model ----------
   Prod: the vision task's own budget (ai_usage, as the site's other tasks) and one row a run (member, verdict, cost). A member who refused
   never has his picture sent (PLAN-PROD § 3). Stopped, or the day's budget spent: the entry keeps the character made by the code and says so.
   Mockup: the stop switch and a spent budget really change the entry (its « plafond » case, 87-garde-2-ecrans.js: Options › Dev, « Rejouer
   l'entrée »); the runs and the money are made up. */
const PN_RES = { ok: ["ok", "Validé"], redo: ["ok", "Redessiné"], refus: ["", "Refus du membre"], panne: ["bad", "Sans réponse"] };
// which case of the entry a newcomer meets (87-garde-3-jeu.js); « premier » before the panel exists
export function pnPhotoCase() { const s = PN?.s; return s && (s.photoStop || s.photoSpent >= s.photoBudget) ? "plafond" : "premier"; }
function pnPersos() {
  const s = PN.s, P = PN.photos, day = new Date().toDateString(), T = P.filter((x) => new Date(x.at).toDateString() === day), n = (L, r) => fr(L.filter((x) => x.res === r).length);
  const f = PN.ui.ff ?? "all", L = pnFind(P.filter((x) => f === "all" || x.res === f), PN.ui.qf, (x) => PN.nameOf(x.pid)), full = s.photoSpent >= s.photoBudget;
  return pnH`<h3>Envoi des photos au modèle</h3><div class="pn-pad"><p class="pn-state ${s.photoStop ? "bad" : full ? "wait" : "ok"}">${s.photoStop ? "Envoi arrêté" : full ? "Budget du jour dépensé" : "Les photos partent au modèle"}</p>
<dl class="pn-kv flat"><dt>Un nouveau lit</dt><dd>${s.photoStop || full ? "Plafond du jour atteint, il garde le personnage du code" : "Rien : son personnage est vérifié"}</dd></dl>
<div class="pn-acts">${s.photoStop ? pnH`<button class="pn-b1" data-a="fgo" data-f="fstop">Reprendre l'envoi</button>` : pnH`<button class="pn-b1 red" data-a="fstop" data-f="fstop">Arrêter l'envoi</button>`}</div></div>
<h3>Budget du jour</h3><div class="pn-form"><label for="pnbud">Budget par jour</label><span><input id="pnbud" type="number" min="0" step="0.01" inputmode="decimal" data-i="fbud" data-f="fbud" value="${s.photoBudget}">$</span></div>
<div class="pn-meter"><span>Dépensé aujourd'hui</span><i><b data-w="${s.photoBudget ? (s.photoSpent / s.photoBudget) * 100 : 100}" class="${full ? "full" : ""}"></b></i><span>${usd(s.photoSpent)} sur ${usd(s.photoBudget)}</span></div>
<h3>Résultats</h3><table class="pn-t"><thead><tr><th></th><th>Validés</th><th>Redessinés</th><th>Refus du membre</th><th>Sans réponse</th></tr></thead><tbody>
<tr><th>Aujourd'hui</th><td>${n(T, "ok")}</td><td>${n(T, "redo")}</td><td>${n(T, "refus")}</td><td>${n(T, "panne")}</td></tr><tr><th>Depuis le début</th><td>${n(P, "ok")}</td><td>${n(P, "redo")}</td><td>${n(P, "refus")}</td><td>${n(P, "panne")}</td></tr></tbody></table>
<h3>Passages<b>${fr(P.length)}</b></h3><div class="pn-bar">${pnSeg("ff", f, [["all", "Tous"], ["refus", `Refus (${n(P, "refus")})`], ["panne", `Sans réponse (${n(P, "panne")})`]], "ff")}${pnSearch("qf", "pf2", "Chercher un pseudo")}</div>
<div class="pn-list pn-ph">${pnPaged("pf2", L, (x) => pnH`<div class="pn-li" data-f="ph-${x.pid}"><time>${pnDay(x.at)}</time><span class="pn-duo">${pnAva(PN.nameOf(x.pid))}${x.res === "refus" || x.res === "panne" ? "" : pnChar(PN.nameOf(x.pid))}</span><b>${PN.nameOf(x.pid)}</b><span class="${PN_RES[x.res][0]}">${PN_RES[x.res][1]}</span><span class="n">${x.cost ? usd(x.cost) : ""}</span>${x.res === "panne" ? pnH`<button class="pn-b2" data-a="fredo" data-id="${x.pid}" data-f="fredo-${x.pid}" aria-disabled="${s.photoStop || full}">Relancer</button>` : pnH`<span></span>`}</div>`, P.length ? "Aucun passage ne correspond" : "Aucun personnage dessiné")}</div>`;
}

export function init() {
pnSection("persos", pnPersos, {
  ff(el) { PN.ui.ff = el.dataset.v; PN.ui.pf2 = PN_PAGE; pnDraw(); },
  fstop() { pnAsk("Arrêter l'envoi des photos ?", ["Plus aucune photo ne part au modèle.", "Un nouveau garde le personnage fait par le code et lit : plafond du jour atteint.", "Les personnages déjà dessinés ne changent pas."], "Arrêter l'envoi", () => { PN.s.photoStop = true; pnLog("persos", "Envoi des photos au modèle", "En marche", "Arrêté"); }); },
  fgo() { PN.s.photoStop = false; pnLog("persos", "Envoi des photos au modèle", "Arrêté", "En marche"); pnDraw(); },
  // one more call for a run the model never answered: the picture is sent again, once
  fredo(el) { const x = PN.photos.find((p) => p.pid === el.dataset.id && p.res === "panne"); if (!x) return; Object.assign(x, { res: "ok", cost: 0.0004, at: pnNow() }); PN.s.photoSpent += x.cost; pnLog("persos", `Personnage de ${PN.nameOf(x.pid)} relancé`, PN_RES.panne[1], PN_RES.ok[1]); pnDraw(); },
}, {
  fbud(el, type) { if (type !== "change") return; const v = +el.value, was = PN.s.photoBudget; if (el.value === "" || !Number.isFinite(v) || v < 0 || v === was) return pnDraw(); PN.s.photoBudget = v; pnLog("persos", "Budget des photos par jour", usd(was), usd(v)); pnDraw(); },
});
PN.badge.persos = () => PN.photos.filter((x) => x.res === "panne").length;
}
