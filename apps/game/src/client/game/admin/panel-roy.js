import { fr } from "../engine/boot.js";
import { GARDE_SLOTS } from "../ui/wardrobe-views.js";
import { ROY, ROY_PRICE, SHOP_EMO, SHOP_RAR, roy, royNum, shopPurse } from "../shop/shop.js";
import { PN, pnDay, pnDraw, pnH, pnLog, pnNow, pnSection } from "./panel.js";
import { pnAva, pnMovePic } from "./panel-images.js";
import { PN_PAGE, pnFind, pnPaged, pnSearch, pnSeg } from "./panel-access.js";

/* ---------- admin panel, « Boutique et ROY »: the link with Royaume Games, what the game pays and takes, the prices, every movement ----------
   Prod: the game's table of movements (the UUID written BEFORE the call: waiting → applied / failed) and its price table, both read and
   written by the service `game` only (it holds the ROY key). « Rejouer » sends the same UUID again: Royaume Games answers « duplicate »
   if it had applied it, so nothing is ever paid twice. The bank's balance is GET /api/bank, never copied.
   Mockup: the prices are the shop's own table (ROY_PRICE, 89-shop.js) and change there at once; a link that is down really shuts the shop's
   purchases (ROY.down); what a secret pays and the daily cap are kept and logged only (a secret pays nothing in the mockup). */
export const PN_LINK = { ok: ["ok", "Royaume Games répond"], down: ["bad", "Royaume Games ne répond pas"], key: ["bad", "Clé refusée (401)"] };
const PN_MV = { applied: ["ok", "Appliqué"], pending: ["wait", "En attente"], failed: ["bad", "Échoué"] };
const pnLinkSync = () => { ROY.down = PN.s.link !== "ok"; shopPurse(); };
// the game's movements, the owner's own real purchases among them (the mockup's wallet), newest first
const pnMoves = () => [...ROY.st.moves.map((m, i) => ({ id: "local-" + i, at: m.at, pid: PN.me.id, kind: m.n < 0 ? "achat" : "gain", n: Math.abs(m.n), reason: m.t, st: "applied", tries: 1 })), ...PN.moves].sort((a, b) => (a.at < b.at ? 1 : -1));
const PN_PRICE = [["pet", "Familiers", () => Object.keys(ROY_PRICE.pet).filter((r) => ROY_PRICE.pet[r] || PN.price0.pet[r]).map((r) => [r, SHOP_RAR[r].name, PN.fam.filter((f) => f.rar === r).length])],
  ["outfit", "Tenues", () => Object.keys(ROY_PRICE.outfit).map((r) => [r, SHOP_RAR[r].name, GARDE_SLOTS.reduce((n, sl) => n + PN.fit[sl.id].filter((x) => x.rar === r).length, 0)])],
  ["emote", "Émotes", () => SHOP_EMO.map(([k, name, L]) => [k, name, L.length])]];

function pnRoy() {
  const s = PN.s, M = pnMoves(), ok = M.filter((m) => m.st === "applied"), day = new Date().toDateString(), week = Date.now() - 7 * 864e5;
  const sum = (k, f) => ok.filter((m) => m.kind === k && f(m)).reduce((t, m) => t + m.n, 0), today = (m) => new Date(m.at).toDateString() === day, in7 = (m) => +new Date(m.at) >= week, all = () => true;
  const paid = sum("gain", today), f = PN.ui.mf ?? "all", L = pnFind(M.filter((m) => f === "all" || m.st === f), PN.ui.qm, (m) => PN.nameOf(m.pid) + " " + m.reason + " " + m.id);
  const [lc, lt] = PN_LINK[s.link], n = (k) => fr(M.filter((m) => k === "all" || m.st === k).length);
  return pnH`<h3>Royaume Games</h3><div class="pn-pad"><p class="pn-state ${lc}">${lt}</p><dl class="pn-kv flat"><dt>Dernière réponse</dt><dd>${pnDay(s.linkAt)}</dd><dt>Banque</dt><dd>${s.link === "ok" ? roy(s.bank) : "Inconnue"}</dd><dt>Boutique</dt><dd>${s.link === "ok" ? "Ouverte" : "Fermée, le jeu continue"}</dd></dl>
<div class="pn-acts"><button class="pn-b2" data-a="ping" data-f="ping">Tester la liaison</button><span class="pn-mock">Maquette${pnSeg("link", s.link, [["ok", "Répond"], ["down", "Ne répond pas"], ["key", "Clé refusée"]], "link")}</span></div></div>
<h3>Versé et dépensé</h3><table class="pn-t"><thead><tr><th></th><th>Aujourd'hui</th><th>7 jours</th><th>Depuis le début</th></tr></thead><tbody>
<tr><th>Versé par le jeu</th><td>${roy(paid)}</td><td>${roy(sum("gain", in7))}</td><td>${roy(sum("gain", all))}</td></tr>
<tr><th>Dépensé par les joueurs</th><td>${roy(sum("achat", today))}</td><td>${roy(sum("achat", in7))}</td><td>${roy(sum("achat", all))}</td></tr></tbody></table>
<div class="pn-meter"><span>Plafond du jour</span><i><b data-w="${s.cap ? (paid / s.cap) * 100 : 100}" class="${paid >= s.cap ? "full" : ""}"></b></i><span>${roy(paid)} sur ${roy(s.cap)}</span></div>
<h3>Gains</h3><div class="pn-form"><label for="pnsec">Un secret rapporte</label><span><input id="pnsec" type="number" min="1" step="1" inputmode="numeric" data-i="rset" data-k="secret" data-f="rset-secret" value="${s.secret}">ROY</span>
<label for="pncap">Plafond versé par jour</label><span><input id="pncap" type="number" min="0" step="1" inputmode="numeric" data-i="rset" data-k="cap" data-f="rset-cap" value="${s.cap}">ROY</span></div>
<h3>Prix</h3><div class="pn-prices">${PN_PRICE.map(([g, title, rows]) => pnH`<div><h4>${title}</h4>${rows().map(([k, name, cnt]) => pnH`<label for="pnp-${g}-${k}">${name}<small>${fr(cnt)}</small></label><span><input id="pnp-${g}-${k}" type="number" min="1" step="1" inputmode="numeric" data-i="price" data-g="${g}" data-k="${k}" data-f="p-${g}-${k}" value="${ROY_PRICE[g][k]}">${ROY_PRICE[g][k] !== PN.price0[g][k] ? pnH`<em>modifié</em>` : ""}</span>`)}</div>`)}</div>
<div class="pn-acts pn-pad"><button class="pn-b2" data-a="price0" data-f="price0" aria-disabled="${JSON.stringify(ROY_PRICE) === JSON.stringify(PN.price0)}">Prix d'origine</button></div>
<h3>Mouvements<b>${fr(M.length)}</b></h3><div class="pn-bar">${pnSeg("mf", f, [["all", `Tous (${n("all")})`], ["pending", `En attente (${n("pending")})`], ["failed", `Échoués (${n("failed")})`]], "mf")}${pnSearch("qm", "pm", "Chercher un joueur, un objet, un identifiant")}</div>
<div class="pn-list pn-mv">${pnPaged("pm", L, (m) => pnH`<div class="pn-li" data-f="mv-${m.id}"><time>${pnDay(m.at)}</time><b>${pnAva(PN.nameOf(m.pid))}${PN.nameOf(m.pid)}</b><span class="what">${pnMovePic(m)}${m.reason}</span><span class="n ${m.kind === "gain" ? "ok" : ""}">${m.kind === "gain" ? "+" : "−"}${royNum(m.n)}</span><span class="${PN_MV[m.st][0]}">${PN_MV[m.st][1]}</span>
${m.st === "applied" ? "" : pnH`<p>${m.err}<code>${m.id}</code><button class="pn-b2" data-a="replay" data-id="${m.id}" data-f="replay-${m.id}">Rejouer avec le même identifiant</button></p>`}</div>`, M.length ? "Aucun mouvement ne correspond" : "Aucun mouvement")}</div>`;
}
const pnInt = (el, min) => { const v = Math.round(+el.value); return Number.isFinite(v) && el.value !== "" && v >= min ? v : null; };

export function init() {
PN.price0 = JSON.parse(JSON.stringify(ROY_PRICE));
pnLinkSync();
pnSection("roy", pnRoy, {
  mf(el) { PN.ui.mf = el.dataset.v; PN.ui.pm = PN_PAGE; pnDraw(); },
  link(el) { const was = PN.s.link; if (was === el.dataset.v) return; PN.s.link = el.dataset.v; if (PN.s.link === "ok") PN.s.linkAt = pnNow(); pnLinkSync(); pnDraw(); },
  // prod: GET /api/bank through the service; the mockup answers what the switch beside it says
  ping() { if (PN.s.link === "ok") PN.s.linkAt = pnNow(); pnLog("roy", "Liaison testée", null, PN_LINK[PN.s.link][1]); pnDraw(); },
  price0() { for (const g in PN.price0) for (const k in PN.price0[g]) if (ROY_PRICE[g][k] !== PN.price0[g][k]) { pnLog("roy", `Prix, ${PN_PRICE.find((p) => p[0] === g)[1].toLowerCase()}, ${PN_PRICE.find((p) => p[0] === g)[2]().find((r) => r[0] === k)[1].toLowerCase()}`, roy(ROY_PRICE[g][k]), roy(PN.price0[g][k])); ROY_PRICE[g][k] = PN.price0[g][k]; } pnDraw(); },
  replay(el) {
    const m = PN.moves.find((x) => x.id === el.dataset.id), was = PN_MV[m.st][1]; m.tries++;
    if (PN.s.link !== "ok") m.err = `${PN_LINK[PN.s.link][1]}, ${m.tries} essais.`;
    else if (m.kind === "gain" && PN.s.bank < m.n) m.err = `422 bank_insufficient_funds, ${m.tries} essais. Le gain reste dû.`;
    else { m.st = "applied"; m.err = null; PN.s.bank += m.kind === "achat" ? m.n : -m.n; PN.s.linkAt = pnNow(); }
    pnLog("roy", `Mouvement rejoué, ${PN.nameOf(m.pid)}, ${m.reason}`, was, PN_MV[m.st][1]); pnDraw();
  },
}, {
  rset(el, type) { if (type !== "change") return; const k = el.dataset.k, v = pnInt(el, k === "cap" ? 0 : 1), was = PN.s[k]; if (v == null || v === was) return pnDraw(); PN.s[k] = v; pnLog("roy", k === "cap" ? "Plafond versé par jour" : "Gain d'un secret", roy(was), roy(v)); pnDraw(); },
  // a price is a whole number of ROY, 1 at least (Royaume Games refuses less)
  price(el, type) {
    if (type !== "change") return; const g = el.dataset.g, k = el.dataset.k, v = pnInt(el, 1), was = ROY_PRICE[g][k]; if (v == null || v === was) return pnDraw();
    ROY_PRICE[g][k] = v; const P = PN_PRICE.find((p) => p[0] === g); pnLog("roy", `Prix, ${P[1].toLowerCase()}, ${P[2]().find((r) => r[0] === k)[1].toLowerCase()}`, roy(was), roy(v)); pnDraw();
  },
});
PN.badge.roy = () => PN.moves.filter((m) => m.st !== "applied").length + (PN.s.link === "ok" ? 0 : 1);
}
