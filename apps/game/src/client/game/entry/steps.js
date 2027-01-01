import { GARDE_UI } from "../ui/wardrobe-screens.js";
import { html } from "../../ui/html.ts";
import { icon } from "./art.js";
import { TXT } from "./texts.js";
import { toLook } from "@archive-9/game-protocol/look";
import { SUBS } from "../world/places.js";
import { SECRETS } from "../world/surroundings.js";
import { avatar, b1, b2, cap, link, myName, nameSize, photo, since, stamp } from "./parts.js";

/* ---------- what each step of the entry says and offers. The words are the entry's own (stepView, ui/wardrobe-screens.js); their place on the page is this file's ---------- */
const C = () => GARDE_UI.core;
const PATH = html`<span class="en-path"><b>Options</b><i>›</i><b>Mon personnage</b></span>`;
const quote = (a) => html`<h4>Ce qu'elle a vu</h4><blockquote class="en-quote"><img src="${icon("eye")}" alt="">${a.says}</blockquote>`;
const PARTS = ["castle", "town", "you"];
const keypad = (k) => (k === "ZQSD" ? html`<span class="en-pad">${["Z", "Q", "S", "D"].map(cap)}</span>` : cap(k));

const jeu = () => html`<dl class="en-facts">${C().GAME_FACTS.map(([k, v], i) => html`<div data-hot="${PARTS[i]}"><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
<h4>Les touches</h4><div class="en-keys">${C().KEYS.map(([k, l]) => html`<div>${keypad(k)}<span>${l}</span></div>`)}</div>`;

const perso = (st) => html`<div class="en-from">${photo(avatar(st.a, 224), "snap")}<div><h4>${C().why(st) === "default" ? "Les couleurs de ton avatar" : "Les couleurs de ta photo"}</h4><div class="en-inks">${st.a.pal.map((c) => html`<i data-css="--c:${c}"></i>`)}</div></div></div>
<p>Tu pourras tout changer dans la garde-robe.</p>`;

const wait = (st) => html`<div class="en-wait">${photo(html`${avatar(st.a, 208)}<b class="en-scan"></b>`, "snap")}<div><p>DeepSeek la compare à ton personnage.</p><div class="en-run">${Array.from({ length: 10 }, () => html`<i></i>`)}</div><p>Quelques secondes.</p></div></div>`;

const question = (st) => html`<div class="en-doors">
<section><h5>Oui</h5><div class="en-trip">${avatar(st.a, 64)}<img src="${icon("arrow")}" alt=""><img class="eye" src="${icon("eye")}" alt=""></div><ul><li>Ta photo part chez l'IA au clic</li><li>Sans pseudo ni messages</li><li>Tu vois ce qu'elle propose</li></ul>${b1("Envoyer à l'IA", "yes")}</section>
<section><h5>Non</h5><div class="en-trip">${avatar(st.a, 64)}<img class="lock" src="${icon("lock")}" alt=""></div><ul><li>Rien ne part</li><li>Tu gardes ce personnage</li><li>Pour changer d'avis : ${PATH}</li></ul>${b2("Ne rien envoyer", "no")}</section></div>`;

function modele(st) {
  const w = C().why(st);
  if (w === "cap" && st.consent !== "yes") return html`<div class="en-stay">${photo(avatar(st.a, 200), "snap")}<img class="shut" src="${icon("shut")}" alt=""></div><p>Tu gardes ce personnage. Tu pourras demander l'avis de l'IA plus tard dans ${PATH}</p>`;
  if (st.wait) return wait(st); if (st.consent === null) return question(st);
  if (st.consent === "no") return html`<div class="en-stay">${photo(avatar(st.a, 200), "snap")}<img src="${icon("lock")}" alt=""></div><p>Tu peux changer d'avis maintenant, ou plus tard dans ${PATH}</p>`;
  if (st.res === "down") return html`<div class="en-stay">${photo(avatar(st.a, 200), "snap")}<img class="shut" src="${icon("shut")}" alt=""></div><p>Tu peux réessayer maintenant, ou plus tard dans ${PATH}</p>`;
  if (st.res === "many") return html`<div class="en-stay">${photo(avatar(st.a, 200), "snap")}<img class="shut" src="${icon("shut")}" alt=""></div><p>Tu pourras redemander demain dans ${PATH}</p>`;
  if (st.res === "gone") return html`<div class="en-stay">${photo(avatar(st.a, 200), "snap")}<img class="shut" src="${icon("shut")}" alt=""></div><p>Recharge la page pour repartir de la nouvelle.</p>`;
  if (st.res === "forgotten") return html`<div class="en-stay">${photo(avatar(st.a, 200), "snap")}<img src="${icon("lock")}" alt=""></div>`;
  if (st.res === "ok") return html`<div class="en-saw">${photo(avatar(st.a, 200), "snap")}<div>${quote(st.a)}</div></div>`;
  return html`<h4>Ce qu'elle change</h4><ul class="en-chg">${st.a.ch.map((c) => html`<li>${c}</li>`)}</ul>${quote(st.a)}`;
}

/** Three outfits on a rail. The one tried on has left its hanger: it is on you. */
const retouche = (st, k) => html`<div class="en-rail">${[0, 1, 2].map((i) => { const n = st.ideas * 3 + i, s = GARDE_UI.idea(st, n), on = st.edit && C().same(st.edit, s); return html`<button type="button" class="en-outfit${on ? " on" : ""}" data-a="idea" data-g="${n}" data-fk="idea-${i}" aria-pressed="${String(!!on)}"><img src="${C().thumb(s, st.a, Math.round(150 * k), Math.round(186 * k), "body+1.45", 0.25)}" width="150" height="186" alt=""><b>${on ? "Portée" : "Essayer"}</b></button>`; })}</div>
<div class="en-row">${b2("Ouvrir la garde-robe", "edit")}${link("D'autres idées", "ideas")}${st.edit ? link("Revenir au mien", "forget") : ""}</div>`;

/** The pass: who enters, the box the stamp falls in, and what waits behind the gate. */
const entrer = (st, k) => html`<div class="en-pass"><div class="en-pass-p"><img src="${C().thumb(GARDE_UI.onbSkin(st), st.a, Math.round(116 * k), Math.round(136 * k), "head+1.15", 0.2)}" width="116" height="136" alt=""></div><div class="en-pass-t"><b class="${nameSize(myName(st.a))}">${myName(st.a)}</b><span>${since(st.a)}</span>${avatar(st.a, 44)}</div><div class="en-visa"><span>${TXT.visa}</span>${stamp(TXT.admitted)}</div></div>
${st.chg ? "" : html`<h4>Ce qui t'attend</h4><div class="en-tally"><div><img src="${icon("chest")}" alt=""><b>${SECRETS.length}</b><span>secrets à dévoiler</span></div><div><img src="${icon("sign")}" alt=""><b>${SUBS.length}</b><span>lieux à découvrir</span></div><div><img src="${icon("bot")}" alt=""><b>9</b><span>ARCHIVE à rencontrer</span></div></div>`}`;

const nouvelle = (st, V) => html`<div class="en-swap">${photo(avatar(st.prev, 184), "snap")}<img src="${icon("arrow")}" alt="">${photo(avatar(st.a, 184), "snap")}</div>${V.tail}`;

/** The body of a step, under its title. k: the sheet's scale, for the pictures. */
export function body(st, id, V, k) {
  if (id === "jeu") return jeu(); if (id === "perso") return perso(st); if (id === "modele") return modele(st);
  if (id === "retouche") return retouche(st, k); if (id === "choix") return ""; if (id === "photo") return nouvelle(st, V);
  return entrer(st, k);
}

/** The request, as it is sent: over the two pages. */
export function request(st) {
  const a = st.a, ans = st.consent === "yes" && (st.res === "ok" || st.res === "redo");
  return html`<div class="en-req"><header><h3>La requête</h3>${b2("Fermer", "req", { fk: "reqx" })}</header><div><section><h4>Ce qui part</h4><div class="en-req-s">${avatar(a, a.photo ? 128 : 64)}<pre>Ta photo de profil, ${a.photo?.width ?? 512} × ${a.photo?.height ?? 512} px</pre></div><pre>${JSON.stringify(toLook(a.code))}</pre><h4>À qui</h4><pre>DeepSeek, tâche « vision »</pre><h4>La réponse</h4><pre>${ans ? C().answer2(a) : st.res === "down" ? "Aucune réponse" : "Pas encore de réponse"}</pre></section><section><h4>La consigne</h4><pre>${C().PROMPT2}</pre></section></div></div>`;
}
/** In the game, when the profile picture changed: a card, or its short form once put off. */
export const alertCard = (st) => (st.later
  ? html`<button type="button" class="en-alert min" data-a="see" data-fk="see">${avatar(st.a, 40)}<b>Photo de profil changée</b>${cap("Voir")}</button>`
  : html`<div class="en-alert"><h3>Ta photo de profil a changé</h3><div class="en-swap">${avatar(st.prev, 80)}<img src="${icon("arrow")}" alt="">${avatar(st.a, 80)}<p>J'ai refait un personnage par le code. Le tien ne bouge pas tant que tu n'as pas choisi.</p></div><div class="en-row">${b1("Voir le nouveau", "see")}${b2("Garder le mien", "keepmine")}<span class="en-sp"></span>${link("Plus tard", "later")}</div></div>`);
