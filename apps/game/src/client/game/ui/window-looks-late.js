import { fr } from "../engine/boot.js";
import { kc } from "./info-sheet.js";
import { keep } from "../world/castle.js";
import { LG } from "./day-ledger.js";
import { EMW, EW, emoEl } from "../emotes/emotes.js";
import { EMO_LOCK, emoAcc, emoLocked, emoPage, emoPages } from "../emotes/premium.js";
import { add as addHtml, html, put } from "../../ui/html.ts";

export const emoIcon = (rows) => html`<svg width="33" height="33" viewBox="0 0 11 11" shape-rendering="crispEdges">${rows.map((r, y) => [...r].map((ch, x) => (ch === "#" ? html`<rect x="${x}" y="${y}" width="1" height="1"/>` : "")))}</svg>`;

// the open page (premPage): each slice its icon, its name and its key, and the pages' names in the middle
export function wheelNames() {
  const L = emoPage(), R_ = EW.r0 + (EW.r1 - EW.r0) * 0.52 + 3; // a label sits a little past the middle of its slice, where the slice is wide enough for it
  emoEl.querySelectorAll("b").forEach((el, i) => { if (i >= L.length) return; const a = (i * Math.PI * 2) / L.length; el.style.left = Math.round((EW.n / 2 + Math.sin(a) * R_) * 2) + "px"; el.style.top = Math.round((EW.n / 2 - Math.cos(a) * R_) * 2) + "px"; put(el, html`${L[i].face ?? emoIcon(L[i].icon)}<span>${L[i].name}</span>${emoLocked(L[i]) ? EMO_LOCK : L[i].tag ?? kc(i + 1)}`); el.classList.toggle("lk", emoLocked(L[i])); });
  const P = emoPages(), wt = emoEl.querySelector(".wt"); wt.classList.toggle("one", P.length < 2); put(wt.querySelector("div"), P.map((p, i) => html`<a${i === EMW.page ? html` class="on"` : ""}>${p.name}</a>`)); emoEl.style.setProperty("--acc", emoAcc());
}

export function init() {
/* ---------- the chosen looks, for what is built late: the emote wheel (85-emotes*.js), the day's ledger (81-ledger.js) ---------- */
/* --- the wheel: the four pages by their names, each emote its icon, its name and its key, the one aimed at named in the middle --- */
EW.r0 = 42; // the middle disc holds a name on two rows (« Pluie d'étoiles »: 150 px at 17 px): 84 px of radius on screen
addHtml(emoEl.querySelector(".in"), html`<div class="wt">${kc("A")}<div></div>${kc("E")}</div>`);

/* --- the day's ledger: its count in the panel's head, the hour and the range over its lines, « Afficher plus » at the foot --- */
{ const fill0 = keep.ledger.fill; keep.ledger.fill = (el) => {
  // the head and the foot take their final height before the lines are measured
  const head = el.querySelector(".ph"); if (head) addHtml(head, html`<div class="pk"><b>${fr(LG.view.length)}</b><span>${LG.view.length > 1 ? "affaires" : "affaire"}</span></div>`);
  const foot = el.querySelector(".pf .pv"); if (foot) addHtml(foot, html`<button type="button" data-pg="hold">Afficher plus</button>`);
  fill0(el); foot?.querySelector("[data-pg=hold]").remove();
  const nav = el.querySelector(".lg-nav"), first = el.querySelector(".lg-row time"); if (!nav || !foot) return;
  foot.append(...nav.querySelectorAll("button")); if (first) addHtml(nav, html`<b>${first.textContent.slice(0, 2)} h</b>`, "afterbegin");
}; }
}
