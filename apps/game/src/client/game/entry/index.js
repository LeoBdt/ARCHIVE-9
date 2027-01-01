import { REDUCED } from "../engine/boot.js";
import { GARDE_UI } from "../ui/wardrobe-screens.js";
import { html, put } from "../../ui/html.ts";
import BOOKLET_CSS from "../../style-entry.css?inline";
import { art, icon } from "./art.js";
import { alertCard, body, request } from "./steps.js";
import { b1, b2, holder, link, photo, stamp, steps } from "./parts.js";
import { canvas, figure, kingdom } from "./stage.js";
import { closet, closetPictures } from "./closet.js";
import { GARDE_VUES } from "../ui/wardrobe-views.js";
import { helloEnd, helloHtml, helloOpen, helloStart, helloWrite } from "./hello.js";

/* ---------- the entry: a booklet of the Royaume, open before the gate ----------
   The left page is yours and never changes place: your picture, your name. The right page asks one thing at a time. The states, the actions
   and the words are those of the entry (GARDE_UI.core): this file only decides how they are laid out and what moves.
   The sheet is drawn for 1240 × 700 and scaled whole to the window: the same page on a small laptop and on a large screen. */
const W = 1240, H = 700, PHOTO = [440, 520];
// it goes by halves from 1 up: its pictures are drawn on a grid of 2 px, and stay on whole pixels
const scale = () => { const s = fit(); return s >= 1 ? Math.floor(s * 2) / 2 : s; };
const fit = () => Math.round(Math.min(2.4, Math.max(0.6, Math.min((innerWidth - 24) / W, (innerHeight - 20) / H))) * 100) / 100;

const dress = (root) => { for (const [name, value] of Object.entries(art())) root.style.setProperty(name, value); };

export function play(host, ctx) {
  const C = GARDE_UI.core, st = C.onbState(ctx); let k = scale(), shown = null, ready = "", seen = -1, room = null, leaving = false;
  const root = ctx.scr.parentElement; dress(root);
  const size = () => { k = scale(); ctx.scr.style.zoom = k; }; size();
  const resized = () => { if (st.done) return; size(); if (room) room.draw(k); else draw(); }; addEventListener("resize", resized);
  const api = { act, key, draw: () => C.keepFocus(host, draw) }; host.__comp = api;

  /* --- the left page --- */
  // [key, label, skin]: one picture, or two side by side; with `keep` each has its button
  function left(V, id) {
    const n = V.figs.length, pick = (f) => (V.keep ? (st.use === f ? html`<span class="en-kept">Gardé</span>` : b2("Garder celui-ci", "use", { g: f, fk: "use-" + f, small: true })) : "");
    if (id === "jeu") return html`${photo(html`${canvas("toy", PHOTO[0], PHOTO[1], k)}<b class="en-flag" data-f="castle">Le château</b><b class="en-flag" data-f="town">Le bourg</b><b class="en-flag" data-f="you">Toi</b>`, "sky air")}<div class="en-title"><img src="${C.CROWN}" alt=""><b>Le Royaume</b></div>`;
    if (n < 2) return html`${photo(html`${canvas("f-" + V.figs[0][0], PHOTO[0], PHOTO[1], k)}${V.stamp ? stamp(V.stamp) : ""}`, "sky")}${holder(st.a)}`;
    const w = 202, h = V.keep ? 440 : 500;
    return html`<div class="en-pair">${V.figs.map(([f, label]) => html`<figure class="${V.keep && st.use === f ? "on" : ""}">${photo(canvas("f-" + f, w, h, k), "sky")}<figcaption>${label}</figcaption>${pick(f)}</figure>`)}</div>`;
  }
  // several to choose from and nothing else to say: they take the two pages
  const spread = (V) => html`<div class="en-spread"><h3>${V.h}</h3><p class="en-lead">${V.lead}</p><div class="en-three">${V.figs.map(([f, label]) => html`<figure class="${st.use === f ? "on" : ""}">${photo(canvas("f-" + f, 300, 284, k), "sky")}<figcaption>${label}</figcaption>${st.use === f ? html`<span class="en-kept">Gardé</span>` : b2("Garder celui-ci", "use", { g: f, fk: "use-" + f, small: true })}</figure>`)}</div></div>`;
  const foot = (V) => html`<footer class="en-foot">${st.step ? link("Retour", "back", { back: true }) : ""}<span class="en-sp"></span>${V.links.map(([label, a]) => link(label, a, { fk: "l-" + a }))}${V.pri ? b1(V.pri[0], V.pri[1], { fk: "pri", key: "Entrée", red: V.pri[2] === "red", main: true }) : ""}</footer>`;

  // a first visit, the pass behind (on black there is no road to stand on)
  let hi = !st.chg && root.classList.contains("col");
  function draw() {
    if (hi) { const again = helloOpen(); if (!again) helloStart(); put(host, helloHtml()); return helloWrite(host, again); }
    if (st.done) { removeEventListener("resize", resized); return ctx.done(st); }
    if (st.alert) return put(host, alertCard(st));
    const S = C.stepsOf(st), id = S[st.step], V = C.stepView(st, id), name = id + "|" + V.h, fresh = name !== shown, onward = st.step > seen; shown = name; seen = Math.max(seen, st.step);
    // what follows the two pictures of « Ta photo de profil a changé »: the paragraph the entry writes there
    if (id === "photo") V.tail = html`<p>J'ai refait un personnage par le code. ${V.sent}</p>`;
    const wide = id === "choix";
    put(host, html`<div class="en-book${fresh ? " fresh" : ""}" data-step="${id}"><div class="en-cover"><i></i><i></i><i></i><i></i></div><div class="en-pages${wide ? " wide" : ""}">
${wide ? "" : html`<div class="en-l">${left(V, id)}</div>`}${steps(S, st.step, st.max, C.STEP_NAME(st), fresh && onward)}
${wide ? spread(V) : html`<section class="en-r"><h3>${V.h}</h3>${V.lead ? html`<p class="en-lead">${V.lead}</p>` : ""}${body(st, id, V, k)}</section><div class="en-fold"></div>`}
${foot(V)}</div>${st.req ? request(st) : ""}</div>`);
    // the wardrobe is one click away from a character: its pictures, for the one that is kept
    if (!st.done && id !== "jeu" && id !== "photo") { const s = JSON.stringify(GARDE_UI.onbSkin(st)); if (s !== ready) { ready = s; GARDE_VUES.ahead("wardrobe", () => closetPictures({ a: st.a, start: GARDE_UI.onbSkin(st) }, k)); } }
    if (id === "jeu") return toy();
    const born = id === "perso" && fresh && onward && !REDUCED; if (born) fromPhoto();
    for (const [f, , s] of V.figs) {
      const show = () => host.querySelector(`[data-v="f-${f}"]`) && figure(host, "f-" + f, s, { wave: V.wave, hop: fresh, spin: V.spin });
      if (born) setTimeout(show, 620); else show();
    }
  }
  /* --- the toy: what is read stands up, and the flags follow it --- */
  function toy() {
    const flags = Object.fromEntries([...host.querySelectorAll(".en-flag")].map((e) => [e.dataset.f, e]));
    const v = kingdom(host, "toy", (at) => { for (const f in at) if (flags[f]) flags[f].style.transform = `translate(${Math.round(at[f][0] * PHOTO[0])}px,${Math.round(at[f][1] * PHOTO[1])}px) translate(-50%,-100%)`; });
    const hot = (f) => { if (v) v.hot = f; for (const e of host.querySelectorAll("[data-hot],[data-f]")) e.classList.toggle("hot", (e.dataset.hot ?? e.dataset.f) === f); };
    for (const e of host.querySelectorAll("[data-hot],[data-f]")) { e.onpointerenter = () => hot(e.dataset.hot ?? e.dataset.f); e.onpointerleave = () => hot(null); }
  }
  /* --- the character is made of the picture: its pixels leave it, one by one, and gather where the character then stands. SOUND: a handful of small ticks, then the hop --- */
  function fromPhoto() {
    const from = host.querySelector(".en-from .en-px"), to = host.querySelector(".en-l .v3"); if (!from || !to) return; const book = host.querySelector(".en-book"), z = book.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), g = st.a.cvs.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, 16, 16).data, bits = document.createElement("div"); bits.className = "en-bits"; book.append(bits);
    for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) {
      if ((x + y) % 2) continue; const i = (y * 16 + x) * 4, e = document.createElement("i"), s = a.width / 16 / k, x0 = (a.left - z.left) / k + x * s, y0 = (a.top - z.top) / k + y * s, x1 = (b.left - z.left + b.width * (0.36 + (x / 16) * 0.28)) / k, y1 = (b.top - z.top + b.height * (0.2 + (y / 16) * 0.6)) / k; e.style.cssText = `width:${s}px;height:${s}px;background:rgb(${g[i]},${g[i + 1]},${g[i + 2]})`; bits.append(e);
      e.animate([{ transform: `translate(${x0}px,${y0}px)` }, { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 60 - ((x * 7 + y * 3) % 40)}px)`, offset: 0.5 }, { transform: `translate(${x1}px,${y1}px)` }], { duration: 460, delay: ((x * 5 + y * 11) % 16) * 14, easing: "steps(12)", fill: "both" });
    }
    setTimeout(() => bits.remove(), 720);
  }

  /* --- what is pressed --- */
  function act(name, g) {
    if (leaving) return true;
    if (hi) { if (name === "hello") { leaving = true; host.querySelector(".en-hello").classList.add("out"); helloEnd(() => { leaving = hi = false; draw(); }); } return true; }
    if (name === "edit") { openCloset(); return true; }
    // « Plus tard »: the game takes the booklet away, nothing is left to draw
    if (name === "later" && ctx.later) removeEventListener("resize", resized);
    // the pass is stamped, you jump, then the gate. SOUND: the stamp (0.1 s after the click), two short notes with the jump
    if (name === "enter" && !REDUCED) { leaving = true; const book = host.querySelector(".en-book"); book.classList.add("signed"); const s = C.stepView(st, "entrer").figs[0]; setTimeout(() => figure(host, "f-" + s[0], s[2], { wave: true, hop: true }), 180); setTimeout(() => { leaving = false; C.onbAct(ctx, st, api, name, g); }, 950); return true; }
    return C.onbAct(ctx, st, api, name, g);
  }
  function openCloset() {
    const layer = document.createElement("div"); layer.className = "en-layer edlayer"; ctx.scr.append(layer); host.hidden = true;
    room = closet(layer, { a: st.a, start: GARDE_UI.onbSkin(st), model: st.res === "redo" ? st.a.redo : null, k, saveCloses: true, onSave: (s) => { st.edit = s; st.use = "edit"; }, onClose: () => { room = null; layer.remove(); host.hidden = false; root.focus({ preventScroll: true }); draw(); } });
  }
  function key(e) {
    if (st.done || st.alert) return false; const tag = e.target.tagName;
    if (hi) { if (e.key === "Enter" && tag !== "BUTTON") act("hello"); return e.key === "Enter" && tag !== "BUTTON"; }
    if (e.key === "Escape" && st.req) { act("req"); return true; }
    if (e.key === "ArrowLeft") { act("back"); return true; }
    if (e.key === "ArrowRight" && st.step < st.max) { act("goto", st.step + 1); return true; }
    if (e.key === "Enter" && tag !== "BUTTON") { host.querySelector("[data-pri]")?.click(); return true; }
    return false;
  }
  icon("left"); draw(); return api;
}

/* the wardrobe by itself, later in the game (Options, « Mon personnage ») and from the pass: the same two pages. It stays open once saved */
export function wardrobe(host, scr, o) {
  dress(scr.parentElement); let k = scale(); scr.style.zoom = k; let room = null;
  const resized = () => { k = scale(); scr.style.zoom = k; room.draw(k); }; addEventListener("resize", resized);
  const layer = document.createElement("div"); layer.className = "en-layer edlayer"; host.append(layer);
  room = closet(layer, { ...o, k, onClose: () => { removeEventListener("resize", resized); layer.remove(); o.onClose(); } });
}

/** Its pictures, drawn before it opens, when there is time. */
export const wardrobeAhead = (o) => GARDE_VUES.ahead("wardrobe", () => closetPictures(o, scale()));

export { BOOKLET_CSS };
