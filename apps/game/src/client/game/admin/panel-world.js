import { S } from "../engine/three-setup.js";
import { AC, BUS, BUSES, BUS_NODE, applyMix, set_applyMix } from "../sound/sound.js";
import { MOOD_FACE, WX, WXI, WXS, syncWxButton, weatherOfFace } from "../world/weather.js";
import { OPT, REPLAY, pct, saveOpt } from "../ui/options.js";
import { AUDIO } from "../sound/audio.js";
import { REPLAY_BIG } from "../ui/announce-queue.js";
import { bannerTry } from "../ui/banners.js";
import { L_ } from "../world/lights.js";
import { PN, pnClose, pnDraw, pnH, pnLog, pnSection } from "./panel.js";
import { PN_WX } from "./panel-images.js";
import { pnSeg } from "./panel-access.js";
import { pnHeures, pnLieux } from "./panel-lights.js";

const PN_MT = [["meteo", "Météo et annonces"], ["son", "Son"], ["heures", "Lumières des heures"], ["lieux", "Lumières des lieux"]];
// a slider: its name, its value beside it. g: which table it writes (pnSlide), k: the row
export const pnSl = (g, k, label, v, min, max, txt, step = 5) => pnH`<label for="pns-${g}-${k}">${label}</label><input id="pns-${g}-${k}" type="range" min="${min}" max="${max}" step="${step}" value="${Math.round(v * 100)}" data-i="slide" data-g="${g}" data-k="${k}" data-f="s-${g}-${k}"><b>${txt}</b>`;
export let PN_SLIDE;
function pnMonde() {
  const t = PN.ui.mt ?? "meteo"; if (t === "heures" || t === "lieux") PN.el.dataset.view = "aside";
  return pnH`<h3>Monde</h3><div class="pn-tabs" role="group">${PN_MT.map(([id, l]) => pnH`<button data-a="mt" data-v="${id}" data-f="mt-${id}" aria-pressed="${t === id}">${l}</button>`)}</div>${t === "son" ? pnMondeSon() : t === "heures" ? pnHeures() : t === "lieux" ? pnLieux() : pnMeteo()}`;
}
function pnMeteo() {
  const mood = weatherOfFace(WXS.face ?? MOOD_FACE[S.mood]);
  return pnH`<h3>Météo pour tous</h3>${pnSeg("wx", WXS.hand ?? "", [["", `Humeur d'ARCHIVE-9 (${WXI[mood].name.toLowerCase()})`], ...WX.map((w) => [w.id, w.name])], "wx", PN_WX)}
<h3>Rejouer une annonce</h3><div class="pn-acts pn-pad">${[...REPLAY, ...REPLAY_BIG].map(([k, l]) => pnH`<button class="pn-b2" data-a="replayann" data-k="${k}" data-f="ann-${k}">${l}</button>`)}</div>`;
}
function pnMondeSon() {
  const rows = (g, L) => pnH`<div class="pn-mx mark">${L.map(([k, l]) => pnSl(g, k, l, PN_SLIDE[g].get(k), 0, 150, pct(PN_SLIDE[g].get(k))))}</div>`;
  const moved = BUSES.some(([k]) => (PN.s.mix[k] ?? 1) !== 1) || Object.values(OPT.beds).some((v) => v !== 1);
  return pnH`<h3>Niveau de base de chaque famille</h3>${rows("bus", BUSES)}<div class="pn-cols"><div><h3>Nappes d'ambiance</h3>${rows("bed", Object.entries(AUDIO.beds))}</div><div><h3>Sons de la météo</h3>${rows("bed", Object.entries({ ...AUDIO.weather.beds, ...AUDIO.weather.shots }))}</div></div>
<div class="pn-acts pn-pad"><button class="pn-b2" data-a="mix0" data-f="mix0" aria-disabled="${!moved}">Remettre le son d'origine</button></div>`;
}

export function init() {
/* ---------- admin panel, « Monde »: what the world is for everyone: weather, the sound's base mix, the lights, the announcements ----------
   Prod: one document of world settings, sent to every player with the world's snapshot and again when it changes. A player's own volumes
   (Options › Mixage) multiply the base mix; nobody but the owner tunes the beds, the weather's sounds or the lights.
   Mockup: all of it acts at once on this page. The beds and the lights are kept where they were (OPT.beds, OPT.lum). */
// the base level of a family of sounds, times the player's own fader (20-sound.js)
{ const a0 = applyMix; set_applyMix(() => { a0(); if (!AC || !PN?.s?.mix) return; for (const [k] of BUSES) { const w = PN.s.mix[k] ?? 1, n = BUS[BUS_NODE[k] ?? k]; if (w !== 1 && n) n.gain.setTargetAtTime((OPT.mix[k] ?? 1) * w, AC.currentTime, 0.05); } }); }
PN_SLIDE = {
  bus: { get: (k) => PN.s.mix[k] ?? 1, set: (k, v) => { PN.s.mix[k] = v; applyMix(); }, txt: pct, name: (k) => "Niveau de base, " + BUSES.find((b) => b[0] === k)[1].toLowerCase() },
  bed: { get: (k) => OPT.beds[k] ?? 1, set: (k, v) => { OPT.beds[k] = v; applyMix(); saveOpt(); }, txt: pct, name: (k) => "Niveau, " + ({ ...AUDIO.beds, ...AUDIO.weather.beds, ...AUDIO.weather.shots }[k] ?? k).toLowerCase() },
};
pnSection("monde", pnMonde, {
  mt(el) { PN.ui.mt = el.dataset.v; L_.force = null; pnDraw(); },
  wx(el) { const to = el.dataset.v || null, was = WXS.hand; if (to === was) return; WXS.hand = to; syncWxButton(); pnLog("monde", "Météo pour tous", was ? WXI[was].name : "Humeur d'ARCHIVE-9", to ? WXI[to].name : "Humeur d'ARCHIVE-9"); pnDraw(); },
  // seen as a player sees it: the panel steps aside
  replayann(el) { pnClose(); bannerTry(el.dataset.k); },
  mix0() { for (const [k] of BUSES) if ((PN.s.mix[k] ?? 1) !== 1) pnLog("monde", PN_SLIDE.bus.name(k), pct(PN.s.mix[k]), pct(1)); for (const k in OPT.beds) if (OPT.beds[k] !== 1) pnLog("monde", PN_SLIDE.bed.name(k), pct(OPT.beds[k]), pct(1)); PN.s.mix = {}; OPT.beds = {}; applyMix(); saveOpt(); pnDraw(); },
}, {
  // a slider acts while it moves (it is tuned by ear and by eye) and writes one row in the log when it is let go
  slide(el, type) {
    const T_ = PN_SLIDE[el.dataset.g], k = el.dataset.k, v = +el.value / 100, id = el.dataset.g + ":" + k; PN.ui.s0 ??= {}; PN.ui.s0[id] ??= T_.get(k);
    T_.set(k, v); el.nextElementSibling.textContent = T_.txt(v, k);
    if (type === "change") { const was = PN.ui.s0[id]; delete PN.ui.s0[id]; if (was !== v) pnLog("monde", T_.name(k), T_.txt(was, k), T_.txt(v, k)); T_.done?.(k); }
  },
});
}
