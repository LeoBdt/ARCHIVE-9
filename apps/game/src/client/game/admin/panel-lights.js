import { fr } from "../engine/boot.js";
import { S } from "../engine/three-setup.js";
import { LOOKS, PHASE, PHASES, SKYV, sky } from "../world/sky.js";
import { LUM, LUM0, LUM_KEYS, LUM_SL, L_, lumChanged, lumSave } from "../world/lights.js";
import { PN, PN_ACT, PN_IN, pnAsk, pnDraw, pnH, pnLog } from "./panel.js";
import { pnFind, pnSearch } from "./panel-access.js";
import { PN_SLIDE, pnSl } from "./panel-world.js";

/* ---------- admin panel, « Monde », the lights: the nine hours of the day (60-sky.js) and each place's own light (82-lights.js) ----------
   The place lights were Options › Lumières: they are the world's, not a player's, and moved here. Tuned by eye: the window stands aside
   and nothing dims the picture. */
const PN_HK = [["hemiI", "Ciel", 400], ["sunI", "Soleil", 400], ["shadow", "Ombres", 100]], pnNum2 = (v) => v.toFixed(2).replace(".", ",");
const pnHourMoved = (id) => PN_HK.some(([k]) => LOOKS[id][k] !== PN.hours0[id][k]);
export function pnHeures() {
  const open = (PN.ui.ho ??= S.phase);
  return pnH`<h3>Les neuf heures</h3><div class="pn-acc">${PHASES.map((p) => pnH`<div class="${p.id === open ? "on" : ""}"><button data-a="ho" data-id="${p.id}" data-f="ho-${p.id}" aria-expanded="${p.id === open}">${p.name}${pnHourMoved(p.id) ? pnH`<em>modifié</em>` : ""}${S.phase === p.id ? pnH`<b>maintenant</b>` : ""}</button>
${p.id === open ? pnH`<div class="pn-mx">${PN_HK.map(([k, l, max]) => pnSl("hour", p.id + "." + k, l, LOOKS[p.id][k], 0, max, pnNum2(LOOKS[p.id][k])))}</div><div class="pn-acts"><button class="pn-b2" data-a="hsee" data-f="hsee" aria-pressed="${SKYV.mode === p.id}">Voir cette heure</button><button class="pn-b3" data-a="h0" data-f="h0" aria-disabled="${!pnHourMoved(p.id)}">Valeurs d'origine</button></div>` : ""}</div>`)}</div>
<div class="pn-acts pn-pad"><button class="pn-b2" data-a="hparis" data-f="hparis" aria-disabled="${SKYV.mode === null}">Revenir à l'heure de Paris</button></div>`;
}
export function pnLieux() {
  const here = L_.place, open = (PN.ui.lo ??= here), L = pnFind(Object.keys(LUM), PN.ui.ql, (id) => LUM[id].name);
  return pnH`<h3>Lumière de chaque lieu<b>${fr(Object.keys(LUM).length)}</b></h3><div class="pn-bar">${pnSearch("ql", "pl2", "Chercher un lieu")}</div>
<div class="pn-acc">${L.length ? L.map((id) => { const p = LUM[id]; return pnH`<div class="${id === open ? "on" : ""}"><button data-a="lo" data-id="${id}" data-f="lo-${id}" aria-expanded="${id === open}"><i class="pn-sw1" data-col="${p.col}"></i>${p.name}${lumChanged(id) ? pnH`<em>modifié</em>` : ""}${id === here ? pnH`<b>ici</b>` : ""}</button>
${id === open ? pnH`<div class="pn-mx"><label for="pnlc">Couleur</label><input id="pnlc" type="color" value="${p.col}" data-i="lumcol" data-f="lumcol"><b>${p.col}</b>${LUM_SL.map(([k, l, a, z, f]) => pnSl("lum", id + "." + k, l, p[k], a, z, f(p[k])))}</div><div class="pn-acts"><button class="pn-b2" data-a="ltry" data-f="ltry" aria-pressed="${L_.force === id}">Essayer là où je suis</button><button class="pn-b3" data-a="l0" data-f="l0" aria-disabled="${!lumChanged(id)}">Valeurs d'origine</button></div>` : ""}</div>`; }) : pnH`<p class="pn-none">Aucun lieu à ce nom</p>`}</div>
<div class="pn-acts pn-pad"><button class="pn-b2" data-a="lall" data-f="lall" aria-disabled="${!Object.keys(LUM).some(lumChanged)}">Tout remettre d'origine</button></div>`;
}
const pnLumTxt = (id) => LUM_KEYS.map((k) => (k === "col" ? LUM[id][k] : LUM_SL.find((s) => s[0] === k)[4](LUM[id][k]))).join(", ");

export function init() {
PN.hours0 = Object.fromEntries(PHASES.map((p) => [p.id, Object.fromEntries(PN_HK.map(([k]) => [k, LOOKS[p.id][k]]))]));
PN_SLIDE.hour = { get: (k) => { const [id, f] = k.split("."); return LOOKS[id][f]; }, set: (k, v) => { const [id, f] = k.split("."); LOOKS[id][f] = v; sky(); }, txt: pnNum2,
  name: (k) => { const [id, f] = k.split("."); return `Lumière, ${PHASE[id].name.toLowerCase()}, ${PN_HK.find((h) => h[0] === f)[1].toLowerCase()}`; }, done: () => pnDraw() };
PN_SLIDE.lum = { get: (k) => { const [id, f] = k.split("."); return LUM[id][f]; }, set: (k, v) => { const [id, f] = k.split("."); LUM[id][f] = v; lumSave(); }, txt: (v, k) => LUM_SL.find((s) => s[0] === k.split(".")[1])[4](v),
  name: (k) => { const [id, f] = k.split("."); return `Lumière, ${LUM[id].name}, ${LUM_SL.find((s) => s[0] === f)[1].toLowerCase()}`; }, done: () => pnDraw() };
Object.assign(PN_ACT, {
  ho(el) { PN.ui.ho = PN.ui.ho === el.dataset.id ? "" : el.dataset.id; pnDraw(); },
  hsee() { SKYV.mode = SKYV.mode === PN.ui.ho ? null : PN.ui.ho; sky(); pnDraw(); },
  hparis() { SKYV.mode = null; sky(); pnDraw(); },
  h0() { const id = PN.ui.ho; for (const [k, l] of PN_HK) if (LOOKS[id][k] !== PN.hours0[id][k]) { pnLog("monde", PN_SLIDE.hour.name(id + "." + k), pnNum2(LOOKS[id][k]), pnNum2(PN.hours0[id][k])); LOOKS[id][k] = PN.hours0[id][k]; } sky(); pnDraw(); },
  lo(el) { PN.ui.lo = PN.ui.lo === el.dataset.id ? "" : el.dataset.id; L_.force = null; pnDraw(); },
  ltry() { L_.force = L_.force === PN.ui.lo ? null : PN.ui.lo; pnDraw(); },
  l0() { const id = PN.ui.lo, was = pnLumTxt(id); Object.assign(LUM[id], LUM0[id]); lumSave(); pnLog("monde", `Lumière, ${LUM[id].name}`, was, pnLumTxt(id)); pnDraw(); },
  lall() { pnAsk("Remettre toutes les lumières des lieux d'origine ?", [`${fr(Object.keys(LUM).filter(lumChanged).length)} lieux modifiés reprennent leurs valeurs.`], "Tout remettre", () => { for (const id in LUM) if (lumChanged(id)) { const was = pnLumTxt(id); Object.assign(LUM[id], LUM0[id]); pnLog("monde", `Lumière, ${LUM[id].name}`, was, pnLumTxt(id)); } lumSave(); }); },
});
PN_IN.lumcol = (el, type) => { const id = PN.ui.lo; PN.ui.c0 ??= LUM[id].col; LUM[id].col = el.value; el.nextElementSibling.textContent = el.value; lumSave(); if (type === "change") { if (PN.ui.c0 !== el.value) pnLog("monde", `Lumière, ${LUM[id].name}, couleur`, PN.ui.c0, el.value); PN.ui.c0 = null; pnDraw(); } };
// a light tried « where I stand » does not outlive the panel
PN.onClose.push(() => { L_.force = null; });
}
