import { SAVES } from "../../net/saves.ts";
import { $ } from "../engine/boot.js";
import { HASH, S, SMOOTH, hv } from "../engine/three-setup.js";
import { BUSES, applyMix, snd } from "../sound/sound.js";
import { RELIEF_ON } from "../world/relief.js";
import { setAccess } from "../world/chronicles-crypt.js";
import { musicChosen, musicStart } from "../sound/audio.js";
import { bannerTry } from "./banners.js";
import { kc } from "./info-sheet.js";
import { lumOpts, lumWire } from "../world/lights.js";
import { emoOpts } from "../emotes/emotes.js";
import { gardeOpts, gardeOptsWire } from "./wardrobe-game.js";
import { optsLayout } from "./window-looks.js";
import { optsReplay } from "./announce-queue.js";
import { optsPets } from "../shop/pets-panel.js";
import { html, put } from "../../ui/html.ts";

/* ---------- options: looks and sounds to try, and the mixing desk (kept with the account, net/saves.ts) ---------- */
export const OPT = { devFly: false, bots: false, music: "*", musicRate: "normal", amb: true, relief: true, smooth: true, stats: "off", admin: "", secret: "secret_heal", mix: {}, beds: {}, v: 4 };
// a save from before the rotation existed held the old default (one looping piece): it moves to the rotation.
// Before v4 (Léo's picks of 21/12, fourth round) the discoveries had other sounds and a choice of looks: what was decided is gone from the save, what is still a choice takes its new default
const OPT_OLD = ["discover", "sub", "known", "secret", "finale", "grave", "bnZone", "bnSub", "bnKnown", "bnSecret", "bnFinale", "bnWelcome"];
// the default mix, from the measured levels (tools/loud.sh, mean dB): music under the ambience, the ambience under what happens.
// The music plays at -30, the bed a place owns outdoors at -42 (town, lake, pass), footsteps at -36 to -40, the cues at -17 to -27:
// 20 % (-14 dB) puts the music at -44, 2 dB under those beds and still over the birds of noon (-49). The rest already sits in order
// 28/12 (Léo: « 100 % ça fait trop, faut mieux fine tune »). Three families play raw takes at a volume, not at a level in dB, and were the loud ones
// (tools/vol2/mixtable.py: each take's mean × the volume its call gives it):
// - the effects of the world (letters, coins, doors, bells): median -24.8, the loudest -15.7, as loud as the announcements (median -24.5). At 35 %
//   (-9 dB) their loudest take is at the median announcement and their median 9 dB under it: an effect no longer covers a discovery or an emote;
// - your steps: -36 (stone) to -40 (grass), over the bed of the place you walk in (-42: the town's murmur, the lake, the pass). At 50 % (-6 dB) the
//   loudest ground is at that bed's level and grass (-46) stays over the birds of noon (-49);
// - the interface: its loudest take (a book shut, -23) was over most of the world's. At 45 % (-7 dB) it is at -30, 6 dB under the world's loudest.
// Set in dB by the tables and already in order, left at 100 %: ambience, weather, discoveries, emotes and the bird's journey (their own fader now)
const MIX_DEF = { music: 0.2, steps: 0.5, world: 0.35, ui: 0.45 }, MIX_WAS = { music: 0.2 };
export const saveOpt = () => { SAVES.keep("a9-opts", JSON.stringify(OPT)); };
export const CHOICES = [
  ["Musique", "music", [["", "Aucune"], ["*", "Toutes, tour à tour"], ["town-theme", "Town Theme"], ["the-old-tower-inn", "The Old Tower Inn"], ["minstrel-dance", "Minstrel Dance"], ["the-bards-tale", "The Bard's Tale"], ["exploration", "Exploration"], ["harvest-season", "Harvest Season"], ["market-day", "Market Day"], ["rejoicing", "Rejoicing"], ["kings-feast", "King's Feast"], ["lament-for-a-warriors-soul", "Lament for a Warrior's Soul"], ["rising-moon", "Rising Moon"], ["a-new-town", "A New Town"]]],
  ["Silences entre deux morceaux", "musicRate", [["rare", "Longs"], ["normal", "Moyens"], ["often", "Courts"]]],
  ["Ambiance", "amb", [[true, "Oui"], [false, "Non"]]],
  ["Messages des bots", "bots", [[true, "Oui"], [false, "Non"]]], // their letters and their count on the houses (the bots themselves always show)
  ["Relief de la campagne", "relief", [[true, "Oui"], [false, "Non"]], "dev"], // 24-relief.js: the land is laid once, so the page loads again
  ["Lissage des bords", "smooth", [[true, "Oui"], [false, "Non"]]], // 10-three.js: a canvas is smooth or not from its birth, so the page loads again
  ["Les chiffres du jeu", "stats", [["off", "Cachés"], ["line", "Trois chiffres"], ["list", "La liste"]], "capot"], // ui/stats.js
  ["Accès (maquette)", "admin", [["", "Visiteur"], ["testeur", "Testeur"], ["admin", "Admin"], ["owner", "Propriétaire"]], "dev"],
  // what is still a choice among the discoveries: one sound (a place you know is the small bell). Every look is decided (76-banners.js): a land is the great seal with the brass,
  // a place the « cachet » with the flute, a place you know the wax pastille, a secret « Série », the welcome the kingdom's great seal
  ["Secret : son", "secret", [["secret_heal", "Carillon"], ["secret_chimes", "Carillon à vent"]], "dev"],
];
const listOf = (l) => (typeof l === "function" ? l() : l);
// choosing a sound plays its whole moment, as the game would (the look with it)
const TRY = { secret: "secret" };
// every announcement can be seen again (the finales have their own row, « Rejouer »: ui/announce-queue.js)
export const REPLAY = [["welcome", "Bienvenue"], ["zone", "Contrée découverte"], ["sub", "Lieu découvert"], ["knownzone", "Contrée déjà connue"], ["known", "Lieu déjà connu"], ["secret", "Secret trouvé"], ["meet", "ARCHIVE rencontrée"], ["many", "Plusieurs à la fois"]];
/* the figures under the clock: their code comes the first time they are shown */
export const STATS_KEY = "n";
let stats = null;
function applyStats() {
  if (OPT.stats !== "off") stats ??= import("./stats.js");
  stats?.then((m) => { m.statsShow(OPT.stats); }, () => { stats = null; }); // not received: the next change asks again
}
export function statsSet(v) { OPT.stats = v; saveOpt(); snd("metalClick", null, 0.4); applyStats(); if ($("#opts").style.display === "block") drawOpts(); }
/** Hidden, three figures, the list, and round again. */
export const statsNext = () => { const L = ["off", "line", "list"]; statsSet(L[(L.indexOf(OPT.stats) + 1) % L.length]); };
export function applyOpt(key) {
  setAccess(OPT.admin); S.bots = OPT.bots;
  if (!key || key === "stats") applyStats();
  if (key === "start") musicStart(); if (key === "music") musicChosen();
  if (key === "relief" && OPT.relief !== RELIEF_ON && !hv("relief")) location.reload();
  if (key === "smooth" && OPT.smooth !== SMOOTH && !hv("aa")) location.reload();
  // choosing a sound or a look shows it, where you stand
  if (TRY[key] || key?.startsWith("bn")) bannerTry(TRY[key] ?? key);
}
export let optTab; // « Lumières » is in the admin panel (89-zzz-panneau-*.js) // test hooks: #opts=mix opens the mixing desk, #opts=dec the discoveries
export const pct = (v) => Math.round(v * 100) + " %";
// replaced by dev/shop-money.js, which adds a row to it
export let drawOpts = function () {
  const el = $("#opts"), slider = (grp, k, label) => html`<label>${label}</label><input type="range" min="0" max="150" step="5" value="${Math.round((OPT[grp][k] ?? 1) * 100)}" data-g="${grp}" data-k="${k}"><b>${pct(OPT[grp][k] ?? 1)}</b>`;
  put(el, html`${[html`<div class="tabs"><button data-tab="choix" aria-pressed="${String(optTab === "choix")}">Choix</button><button data-tab="mix" aria-pressed="${String(optTab === "mix")}">Mixage</button><button data-tab="dec" aria-pressed="${String(optTab === "dec")}">Découvertes</button><button data-tab="capot" aria-pressed="${String(optTab === "capot")}">Sous le capot</button></div>`,
    optTab === "lum" ? lumOpts() : optTab !== "mix"
      ? html`${CHOICES.filter((c) => (c[3] ?? "choix") === optTab).map(([title, key, list]) => html`<h3>${title}</h3><div class="row">${listOf(list).map(([v, l], i) => html`<button data-k="${key}" data-i="${i}" aria-pressed="${String(OPT[key] === v)}">${l}</button>`)}</div>`)}${optTab === "dec" ? html`<h3>Revoir</h3><div class="row">${REPLAY.map(([k, l]) => html`<button data-replay="${k}">${l}</button>`)}</div>` : optTab === "capot" ? html`<p class="key">${kc(STATS_KEY.toUpperCase())}passe de l'un à l'autre en jeu.</p>` : html`${emoOpts()}${gardeOpts()}<div class="dev"><h3>Dev (maquette)</h3><div class="row"><button id="gentree">Rejouer l'entrée</button>${SAVES.account ? "" : html`<button id="devfly" aria-pressed="${String(OPT.devFly)}">Voyage rapide toujours actif</button>`}<button id="mxcopy">Copier les réglages</button></div>${CHOICES.filter((c) => c[3] === "dev").map(([title, key, list]) => html`<h3>${title}</h3><div class="row">${listOf(list).map(([v, l], i) => html`<button data-k="${key}" data-i="${i}" aria-pressed="${String(OPT[key] === v)}">${l}</button>`)}</div>`)}</div>`}`
      : html`<h3>Volumes</h3><div class="mx">${BUSES.map(([k, l]) => slider("mix", k, l))}</div><div class="row act"><button id="mxreset">Remettre le mixage d'origine</button></div>`]}`);
  el.querySelectorAll("[data-tab]").forEach((x) => (x.onclick = () => { optTab = x.dataset.tab; snd("metalClick", null, 0.4); drawOpts(); }));
  el.querySelectorAll("button[data-k]").forEach((x) => (x.onclick = () => { const [, key, list] = CHOICES.find((c) => c[1] === x.dataset.k); OPT[key] = listOf(list)[+x.dataset.i][0]; saveOpt(); if (!TRY[key]) snd("metalClick", null, 0.4); applyOpt(key); drawOpts(); }));
  el.querySelectorAll("[data-replay]").forEach((x) => (x.onclick = () => bannerTry(x.dataset.replay)));
  el.querySelectorAll("input[type=range]").forEach((x) => (x.oninput = () => { OPT[x.dataset.g][x.dataset.k] = +x.value / 100; x.nextElementSibling.textContent = pct(+x.value / 100); applyMix(); saveOpt(); }));
  if (optTab === "lum") lumWire(el);
  gardeOptsWire(el); // the wardrobe and the entry: 87-garde-3-jeu.js
  if ($("#mxreset")) $("#mxreset").onclick = () => { for (const [k] of BUSES) OPT.mix[k] = MIX_DEF[k] ?? 1; applyMix(); saveOpt(); drawOpts(); };
  if ($("#devfly")) $("#devfly").onclick = () => { OPT.devFly = !OPT.devFly; saveOpt(); snd("metalClick", null, 0.4); drawOpts(); };
  // the numbers as text, to send them back once tuned by ear
  if ($("#mxcopy")) $("#mxcopy").onclick = (e) => { const t = JSON.stringify(OPT); const b = e.currentTarget; (navigator.clipboard?.writeText(t) ?? Promise.reject()).then(() => (b.textContent = "Copié"), () => prompt("Réglages", t)); };
  // what the other files add to it, in this order
  optsLayout(); if (optTab === "dec") optsReplay(); optsPets();
};
export function toggleOpts() { const el = $("#opts"), on = el.style.display !== "block"; el.style.display = on ? "block" : "none"; if (on) drawOpts(); snd("metalClick", null, 0.5); }

// Assigned from other files.
export const set_drawOpts = (v) => (drawOpts = v);


export function init() {
try { const saved = JSON.parse(SAVES.read("a9-opts") ?? "{}"); if (!("musicRate" in saved)) delete saved.music; if (saved.v !== 4) for (const k of OPT_OLD) Reflect.deleteProperty(saved, k); delete saved.ui; Object.assign(OPT, saved, { v: 4 }); } catch { /* no readable save: the defaults */ }
// a save whose faders were never moved (all at 100 %, or at the default of before 28/12) takes the new default once; one that was moved is the player's: it stays
{ const still = (def) => BUSES.every(([k]) => !(k in OPT.mix) || OPT.mix[k] === (def[k] ?? 1)); if (OPT.mixV !== 2 && (still({}) || still(MIX_WAS))) OPT.mix = {}; }
OPT.mixV = 2;
for (const [k] of BUSES) OPT.mix[k] ??= MIX_DEF[k] ?? 1;
// a value that is no longer offered (an old save) takes the default: the first of the list for a look (lookOf), the one written above for a sound
{ const def = { secret: "secret_heal" }; for (const [, key, list] of CHOICES) if (def[key] && !list.some(([v]) => v === OPT[key])) OPT[key] = def[key]; }
optTab = HASH.includes("opts=mix") ? "mix" : HASH.includes("opts=dec") ? "dec" : HASH.includes("opts=capot") ? "capot" : "choix";
$("#bopt").onclick = toggleOpts;
applyOpt();
}
