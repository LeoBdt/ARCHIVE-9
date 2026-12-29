import { fr } from "../engine/boot.js";
import { kc } from "./info-sheet.js";
import { keep } from "../world/castle.js";
import { LG } from "./day-ledger.js";
import { EMW, EW, emoDraw, emoEl, set_emoDraw } from "../emotes/emotes.js";
import { EMO_LOCK, emoAcc, emoLocked, emoPage, emoPages, premDraw, premPage, set_premPage } from "../emotes/premium.js";
import { emoShop, roy } from "../shop/shop.js";

export const emoIcon = (rows) => `<svg width="33" height="33" viewBox="0 0 11 11" shape-rendering="crispEdges">${rows.map((r, y) => [...r].map((ch, x) => (ch === "#" ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : "")).join("")).join("")}</svg>`;

export function init() {
/* ---------- the chosen looks, for what is built late: the emote wheel (85-emotes*.js), the day's ledger (81-ledger.js) ---------- */
/* --- the wheel: the four pages by their names, each emote its icon, its name and its key, the one aimed at named in the middle --- */
EW.r0 = 42; // the middle disc holds a name on two rows (« Pluie d'étoiles »: 150 px at 17 px): 84 px of radius on screen
emoEl.querySelector(".in").insertAdjacentHTML("beforeend", `<div class="wt">${kc("A")}<div></div>${kc("E")}</div>`);
{ const page0 = premPage; set_premPage((n) => {
  page0(n); const L = emoPage(), R_ = EW.r0 + (EW.r1 - EW.r0) * 0.52 + 3; // a label sits a little past the middle of its slice, where the slice is wide enough for it
  emoEl.querySelectorAll("b").forEach((el, i) => { if (i >= L.length) return; const a = (i * Math.PI * 2) / L.length; el.style.left = Math.round((EW.n / 2 + Math.sin(a) * R_) * 2) + "px"; el.style.top = Math.round((EW.n / 2 - Math.cos(a) * R_) * 2) + "px"; el.innerHTML = `${emoIcon(L[i].icon)}<span>${L[i].name}</span>${emoLocked(L[i]) ? EMO_LOCK : kc(i + 1)}`; el.classList.toggle("lk", emoLocked(L[i])); });
  const P = emoPages(), wt = emoEl.querySelector(".wt"); wt.classList.toggle("one", P.length < 2); wt.querySelector("div").innerHTML = P.map((p, i) => `<a${i === EMW.page ? ` class="on"` : ""}>${p.name}</a>`).join(""); emoEl.style.setProperty("--acc", emoAcc());
}); }
// the ring alone on the canvas (the icons are with their names); the middle says what letting go will do
set_emoDraw(() => {
  const LK = emoPage().map(emoLocked), { n, r0, r1 } = EW, N = emoPage().length, seg = (Math.PI * 2) / N, c = emoEl.querySelector("canvas").getContext("2d"), im = c.createImageData(n, n), h = n / 2, put = (x, y, hex) => { const k = (y * n + x) * 4, v = parseInt(hex.slice(1), 16); im.data[k] = v >> 16; im.data[k + 1] = (v >> 8) & 255; im.data[k + 2] = v & 255; im.data[k + 3] = 255; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x + 0.5 - h, dy = y + 0.5 - h, r = Math.hypot(dx, dy); if (r > r1) continue;
    if (r < r0 - 3) { put(x, y, r > r0 - 4 ? (EMW.pick < 0 ? emoAcc() : "#e9e9ee") : "#0d0d12"); continue; }
    const t = (Math.atan2(dx, -dy) + Math.PI * 2 + seg / 2) % (Math.PI * 2), a = t % seg, i = Math.floor(t / seg), side = r * Math.sin(Math.min(a, seg - a, Math.PI / 2));
    if (r < r0 || side < 1.5) continue; // the gap between two slices
    put(x, y, r > r1 - 1.2 || r < r0 + 1.2 || side < 2.7 ? (LK[i] && i !== EMW.pick ? "#55555f" : "#e9e9ee") : i === EMW.pick ? (LK[i] ? "#33333b" : emoAcc()) : LK[i] ? "#1c1c22" : "#0d0d12");
  }
  c.putImageData(im, 0, 0); emoEl.querySelector("p").innerHTML = EMW.pick < 0 ? `<strong>Annuler</strong>` : LK[EMW.pick] ? `<small>Bloquée</small><strong>${emoPage()[EMW.pick].name}</strong><small class="pr">${roy(emoShop(emoPage()[EMW.pick].id).price)}<br>à la boutique</small>` : `<small>Jouer</small><strong>${emoPage()[EMW.pick].name}</strong>`; premDraw();
});

/* --- the day's ledger: its count in the panel's head, the hour and the range over its lines, « Afficher plus » at the foot --- */
{ const fill0 = keep.ledger.fill; keep.ledger.fill = (el) => {
  // the head and the foot take their final height before the lines are measured
  el.querySelector(".ph")?.insertAdjacentHTML("beforeend", `<div class="pk"><b>${fr(LG.view.length)}</b><span>${LG.view.length > 1 ? "affaires" : "affaire"}</span></div>`);
  const foot = el.querySelector(".pf .pv"); foot?.insertAdjacentHTML("beforeend", `<button type="button" data-pg="hold">Afficher plus</button>`);
  fill0(el); foot?.querySelector("[data-pg=hold]").remove();
  const nav = el.querySelector(".lg-nav"), first = el.querySelector(".lg-row time"); if (!nav || !foot) return;
  foot.append(...nav.querySelectorAll("button")); if (first) nav.insertAdjacentHTML("afterbegin", `<b>${first.textContent.slice(0, 2)} h</b>`);
}; }
}
