import { $, T } from "../engine/boot.js";
import { DRAWERS, DRAWER_KEYS } from "../data/server-data.js";
import { UNIT, add } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { fiche } from "./info-sheet.js";
import { archives, shelfSlots } from "../world/castle.js";
import { html, put } from "../../ui/html.ts";
import { SITE, siteWord } from "../../net/site.ts";

/* ---------- a fragment's card (the site's index card) ---------- */
export const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const today = () => { const d = new Date(); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
// The scrolls of a shelf come from the snapshot, which only counts them: the j-th of a drawer is that drawer's j-th fragment in GET /api/dossiers/:id.
// null: not there (yet), and why
function fragOf(s, j, dr) {
  if (!s.ds.id) return { word: "Il n'est plus là." };
  const held = SITE.dossier(s.ds.id).read(), f = held.data?.drawers.get(DRAWER_KEYS[dr])?.[j];
  return f ? { f } : { word: held.data ? "Il n'est plus là." : siteWord(held) };
}
export const dayOf = (at) => { const d = new Date(at); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fragTip = (s, j, dr) => { const { f, word } = fragOf(s, j, dr); return f ? fiche(`#${f.ref}`, [f.nat[0], DRAWERS[dr][0], dayOf(f.at)]) : fiche(DRAWERS[dr][0], word); };
// a card opened before its answer came is drawn again with it, unless another one took its place
export function redrawWhen(route, draw) {
  if (route.read().state !== "loading") return; const veil = $("#veil"), card = veil.firstElementChild;
  route.settled().then(() => { if (veil.style.display !== "none" && veil.firstElementChild === card) draw(); });
}
function openCard(s, j, dr) {
  const { f, word } = fragOf(s, j, dr), veil = $("#veil"), whose = `Dossier ${s.ds.name === "Le Royaume" ? "du Royaume" : "de " + s.ds.name}`, place = f?.messageId ? SITE.message(f.messageId) : null, where = place?.read().data?.place;
  const drawer = html`<span class="dr" data-css="background:${DRAWERS[dr][1]}">${DRAWERS[dr][0]}</span>`;
  put(veil, html`<div class="card">${f ? html`<span class="ref">#${f.ref}</span>${drawer}<span class="stamp ${f.nat[1] === "dashed" ? "dashed" : ""}">${f.nat[0]}</span><p>${f.text}</p><div class="meta">${whose} · fiabilité <span class="conf">${[1, 2, 3, 4, 5].map((i) => html`<i class="${i <= f.conf ? "on" : ""}"></i>`)}</span></div><div class="meta">${dayOf(f.at)}${where ? ` · dans ${where}` : ""}${f.link ? html` · <button>Voir le message</button>` : ""}</div>` : html`${drawer}<p>${word}</p><div class="meta">${whose}</div>`}<button class="x">Fermer</button></div>`);
  veil.style.display = "flex"; $("#tip").style.display = "none"; snd("bookFlip2", null, 0.5);
  veil.querySelector(".x").onclick = closeCard; veil.onclick = (e) => e.target === veil && closeCard();
  const see = veil.querySelector(".meta button"); if (see) see.onclick = () => window.open(f.link, "_blank", "noopener");
  if (!f && s.ds.id) redrawWhen(SITE.dossier(s.ds.id), () => openCard(s, j, dr)); else if (place) redrawWhen(place, () => openCard(s, j, dr));
}
export function closeCard() { $("#veil").style.display = "none"; }
// a shelf seen up close: every scroll becomes its own object, hover pulls it out, click reads it
let CREAM;
let RIB;

export function init() {
// a shelf seen up close: every scroll becomes its own object, hover pulls it out, click reads it
CREAM = new T.MeshLambertMaterial({ color: "#e9e4d6" });
RIB = DRAWERS.map(([, c]) => new T.MeshLambertMaterial({ color: c }));
archives.shelves.forEach((s) => s.views.forEach((st) => {
  st.enter = () => {
    // a shelf that faces north is the same thing turned around: the pull of a hovered scroll stays towards you
    const g = new T.Group(), k = s.f; if (k < 0) g.rotation.y = Math.PI;
    const seen = {};
    for (const t of shelfSlots(s)) {
      const j = (seen[t.dr] = (seen[t.dr] ?? -1) + 1);
      const m = new T.Group(), body = new T.Mesh(UNIT, CREAM), band = new T.Mesh(UNIT, RIB[t.dr]);
      body.scale.set(t.sp * 0.8, t.h, 0.3); band.scale.set(t.sp * 0.45, t.h * 0.54, 0.02); band.position.z = 0.155; m.add(body, band); m.position.set(k * t.p.x, t.p.y, k * t.p.z);
      const item = { root: m, tip: () => fragTip(s, j, t.dr), click: () => openCard(s, j, t.dr) };
      body.userData.hot = band.userData.hot = { st, item }; g.add(m);
    }
    add(g); st.extra = g; s.scrolls.visible = false;
  };
  st.leave = () => { st.extra?.removeFromParent(); st.extra = null; s.scrolls.visible = true; };
}));
}
