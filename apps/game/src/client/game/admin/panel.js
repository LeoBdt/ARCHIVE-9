import { $ } from "../engine/boot.js";
import { GARDE_GATE } from "../ui/wardrobe-gate.js";
import { S, hv } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { ACCESS_FORCED, ADMIN, setAccess, set_setAccess } from "../world/chronicles-crypt.js";
import { mapOpen } from "../camera/views.js";
import { hk } from "../ui/pointing.js";
import { OPT, toggleOpts } from "../ui/options.js";
import { bookOpen, toggleBook } from "../world/places.js";
import { toggleMap } from "../ui/map.js";
import { EMW, emoClose } from "../emotes/emotes.js";
import { SHOPUI, shopLeave } from "../shop/shop.js";

/* ---------- the game's admin panel (« Panneau du jeu »): the owner runs the game from inside the game ----------
   Not the crypt (47-chronicles-admin.js): that one drives the BOT's settings. This one drives the GAME: who enters, players, additions, ROY,
   the drawn characters, the world's defaults, health, the log. Owner only: nobody else gets the button, the hash or the element's content.
   One file a section (89-zzz-panneau-N-*.js), each calls pnSection(). PN is a var: functions declared here are called by earlier files
   (the wheel, the shop) before this line has run, and must find « nothing yet » rather than a dead zone. */
export let PN;
// THE ONE WAY TO WRITE HTML HERE: pnH`<b>${value}</b>` escapes every value; only what pnH itself made (or a list of it) goes in as markup.
// pnSet is the one place that touches innerHTML, and it refuses anything else.
export class PnSafe { constructor(s) { this.s = s; } toString() { return this.s; } }
const pnEsc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pnVal = (v) => (v == null ? "" : v instanceof PnSafe ? v.s : Array.isArray(v) ? v.map(pnVal).join("") : pnEsc(v));
export function pnH(str, ...vals) { let o = str[0]; vals.forEach((v, i) => { o += pnVal(v) + str[i + 1]; }); return new PnSafe(o); }
export function pnSet(el, safe) {
  if (!(safe instanceof PnSafe)) throw new Error("pnSet: not made by pnH");
  const t = document.createElement("template"); t.innerHTML = safe.s; pnMorph(el, t.content);
  // no style= in the markup (the site's CSP refuses it): a colour, a width, a slider's fill are data, set here
  for (const x of el.querySelectorAll("[data-col]")) x.style.setProperty("--c", x.dataset.col);
  for (const x of el.querySelectorAll("[data-w]")) x.style.width = Math.max(0, Math.min(100, +x.dataset.w)) + "%";
  for (const x of el.querySelectorAll("input[type=range]")) pnFill(x);
}
// Makes a's content that of b by changing only what differs. Written anew at each letter, the panel lost the field being typed in (Chrome sends
// « change » while the field is being removed, which drew again inside the first draw). A thing with a data-f is found again by it, wherever it goes;
// what stood before it is put aside rather than the thing moved: a field that is moved loses the cursor.
function pnMorph(a, b) {
  const key = (x) => (x.nodeType === 1 ? x.dataset.f : null), old = new Map(); for (const x of a.childNodes) if (key(x)) old.set(key(x), x);
  const want = new Set([...b.childNodes].map(key).filter(Boolean)); let c = a.firstChild;
  for (const w of [...b.childNodes]) {
    const k = key(w); let x = k ? old.get(k) : null;
    if (x && x.nodeName !== w.nodeName) x = null;
    if (x) { if (x.parentNode !== a) a.insertBefore(x, c); else while (c !== x) { const n = c.nextSibling; c.remove(); c = n; } }
    else { while (c && key(c) && !want.has(key(c))) { const n = c.nextSibling; c.remove(); c = n; } if (!k && c && !key(c) && c.nodeName === w.nodeName) x = c; }
    if (!x) { a.insertBefore(w, c); continue; }
    c = x.nextSibling; pnSame(x, w);
  }
  while (c) { const n = c.nextSibling; c.remove(); c = n; }
}
function pnSame(x, w) {
  if (x.nodeType !== 1) { if (x.nodeValue !== w.nodeValue) x.nodeValue = w.nodeValue; return; }
  for (const t of [...x.attributes]) if (t.name !== "style" && !w.hasAttribute(t.name)) x.removeAttribute(t.name);
  for (const t of w.attributes) if (x.getAttribute(t.name) !== t.value) x.setAttribute(t.name, t.value);
  if (x.nodeName !== "TEXTAREA") pnMorph(x, w);
  // what is being typed is his: a field is rewritten only when he is not in it, or once he has validated it (PN.done)
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(x.nodeName) && (x !== document.activeElement || PN?.done === x) && x.value !== w.value) x.value = w.value;
}
const pnFill = (x) => x.style.setProperty("--v", `${((+x.value - +x.min) / (+x.max - +x.min)) * 100}%`);

/* --- who looks: 3 the owner, 2 a tester, 1 anyone else (a site admin is « anyone » for the game: PLAN-PROD § 8) --- */
// mockup: the access switch of Options › Dev, or the address (#proprio, #testeur)
export function pnRank() { const f = ACCESS_FORCED ?? (hk("testeur") ? "testeur" : OPT.admin); return f === "owner" ? 3 : f === "testeur" ? 2 : 1; }
const pnOwner = () => pnRank() === 3;

/* --- the sections, in the order he comes for them: is all well, open or shut, one player, what is released, money, the model, tuning, who did what --- */
export const PN_NAV = [["etat", "État"], ["ouverture", "Ouverture"], ["joueurs", "Joueurs"], ["ajouts", "Ajouts"], ["roy", "Boutique et ROY"], ["persos", "Personnages"], ["monde", "Monde"], ["journal", "Journal"]];
export const PN_SEC = {}, PN_ACT = {}, PN_IN = {};
// draw() returns pnH markup; acts: { name(el, event) } for [data-a] clicks; ins: { name(el) } for [data-i] inputs (input and change)
export function pnSection(id, draw, acts = {}, ins = {}) { PN_SEC[id] = draw; Object.assign(PN_ACT, acts); Object.assign(PN_IN, ins); }

/* --- the log of admin actions: every change made here writes one row (who, what, when, before → after) --- */
export const pnNow = () => new Date().toISOString();
export function pnLog(sec, what, before = null, after = null) { PN.log.unshift({ at: pnNow(), who: ADMIN.me || "Kurt", sec, what, before, after }); }
// 28/12 à 14:05
export const pnDay = (iso) => { const d = new Date(iso), z = (n) => String(n).padStart(2, "0"); return `${z(d.getDate())}/${z(d.getMonth() + 1)} à ${z(d.getHours())}:${z(d.getMinutes())}`; };

// a heavy action asks first: PN.ask = { title, lines: [what will happen], ok: label, run() }. Drawn by pnDraw over the section
export function pnAsk(title, lines, ok, run) { PN.ask = { title, lines, ok, run }; pnDraw(); PN.el.querySelector(".pn-ask [data-a=askno]")?.focus(); }

// a field that leaves the page says « change » on its way out: what it asks to draw waits for the drawing in hand
export function pnDraw() {
  if (!PN.open) return; if (PN.busy) { PN.again = true; return; }
  PN.busy = true; try { pnDraw1(); } finally { PN.busy = false; }
  if (PN.again) { PN.again = false; pnDraw(); }
}
function pnDraw1() {
  const main = PN.el.querySelector(".pn-main"), top = main?.scrollTop ?? 0, f = document.activeElement, fk = PN.el.contains(f) ? f.dataset.f : null, sel = fk && f.selectionStart != null ? [f.selectionStart, f.selectionEnd] : null;
  delete PN.el.dataset.view; // a section may ask for the narrow window that leaves the picture in sight (data-view=aside)
  const a = PN.ask, body = PN_SEC[PN.sec]?.() ?? pnH``;
  PN.el.dataset.sec = PN.sec;
  pnSet(PN.el, pnH`<div class="pn-in win"><header class="pn-hd"><h2>Panneau du jeu</h2><span class="pn-who">${ADMIN.me || "Kurt"}, propriétaire</span><button class="pn-x" data-a="close" aria-label="Fermer le panneau">X</button></header>
<nav class="pn-nav" aria-label="Sections">${PN_NAV.map(([id, l]) => pnH`<button data-a="sec" data-id="${id}" data-f="nav-${id}" aria-pressed="${PN.sec === id}">${l}${pnBadge(id)}</button>`)}<span class="pn-esc"><kbd class="kc rd">Échap</kbd>fermer</span></nav>
<div class="pn-main" tabindex="-1">${a ? pnH`<div class="pn-ask" role="alertdialog" aria-label="${a.title}"><h3>${a.title}</h3><ul>${a.lines.map((l) => pnH`<li>${l}</li>`)}</ul><div class="pn-acts"><button class="pn-b2" data-a="askno">Annuler</button><button class="pn-b1" data-a="askok">${a.ok}</button></div></div>` : ""}${body}</div></div>`);
  const m = PN.el.querySelector(".pn-main"); m.scrollTop = top;
  if (fk && document.activeElement?.dataset?.f !== fk) { const x = PN.el.querySelector(`[data-f="${CSS.escape(fk)}"]`); if (x) { x.focus({ preventScroll: true }); if (sel && x.setSelectionRange) try { x.setSelectionRange(...sel); } catch { /* this kind of field has no selection */ } } }
}
const pnBadge = (id) => { const n = PN.badge[id]?.() ?? 0; return n ? pnH`<b class="pn-n">${n}</b>` : ""; };

/* --- open, close. While it is open every key and click is its own: the same gate as the wardrobe (01-garde-gate.js), nothing reaches the game --- */
function pnEvent(e) {
  if (e.type === "keydown") {
    if (e.key === "Escape") { e.preventDefault(); if (PN.ask) PN_ACT.askno(); else pnClose(); return; }
    // Tab stays inside the panel
    if (e.key === "Tab") { const L = [...PN.el.querySelectorAll("button:not([disabled]),input,select,textarea,[tabindex='0']")].filter((x) => x.offsetParent), i = L.indexOf(document.activeElement), to = e.shiftKey ? (i <= 0 ? L.length - 1 : -1) : i === L.length - 1 || i < 0 ? 0 : -1; if (to >= 0 && L.length) { e.preventDefault(); L[to].focus(); } }
    return;
  }
  if (e.type !== "click") return;
  const b = e.target.closest?.("[data-a]"); if (!b || !PN.el.contains(b) || b.getAttribute("aria-disabled") === "true") return;
  snd("metalClick", null, 0.4); PN_ACT[b.dataset.a]?.(b, e);
}
function pnOpen(sec) {
  if (!pnOwner() || PN.open || GARDE_GATE.on) return false; // someone else, or the entry or the wardrobe holds the screen
  if (SHOPUI.open) shopLeave(); if ($("#opts").style.display === "block") toggleOpts(); if (mapOpen()) toggleMap(); if (bookOpen()) toggleBook(); if (EMW.open) emoClose(false);
  if (PN_SEC[sec]) PN.sec = sec; PN.open = true; PN.ask = null; PN.el.hidden = false; document.body.classList.add("pnopen"); S.keys.clear();
  GARDE_GATE.on = true; GARDE_GATE.fn = pnEvent; pnDraw(); PN.el.querySelector(`[data-f="nav-${PN.sec}"]`)?.focus(); snd("metalClick", null, 0.5); return true;
}
export function pnClose() {
  if (!PN.open) return; PN.open = false; PN.ask = null; PN.el.hidden = true; PN.el.textContent = ""; document.body.classList.remove("pnopen");
  for (const f of PN.onClose) f(); GARDE_GATE.on = false; GARDE_GATE.fn = null; PN.btn.focus(); PN.btn.blur(); snd("metalClick", null, 0.5);
}
export function pnAccess() { const own = pnOwner(); PN.btn.hidden = !own; if (!own && PN.open) pnClose(); for (const f of PN.onAccess) f(); }
// test hooks: #panneau opens it, #panneau=joueurs on a section (owner only, like the button); body[data-pn] says what is on screen
export function pnHook() { if (hk("panneau")) pnOpen(hv("panneau")); document.body.dataset.pn = JSON.stringify({ open: PN.open, sec: PN.open ? PN.sec : null, btn: !PN.btn.hidden, rank: pnRank() }); }

export function init() {
/* ---------- the game's admin panel (« Panneau du jeu »): the owner runs the game from inside the game ----------
   Not the crypt (47-chronicles-admin.js): that one drives the BOT's settings. This one drives the GAME: who enters, players, additions, ROY,
   the drawn characters, the world's defaults, health, the log. Owner only: nobody else gets the button, the hash or the element's content.
   One file a section (89-zzz-panneau-N-*.js), each calls pnSection(). PN is a var: functions declared here are called by earlier files
   (the wheel, the shop) before this line has run, and must find « nothing yet » rather than a dead zone. */
PN = null;

/* --- the window --- */
PN = { open: false, sec: "etat", el: document.createElement("section"), btn: document.createElement("button"), log: [], ask: null, ui: {}, s: {} };
PN.el.id = "pn"; PN.el.hidden = true; PN.el.setAttribute("role", "dialog"); PN.el.setAttribute("aria-modal", "true"); PN.el.setAttribute("aria-label", "Panneau du jeu");
document.body.append(PN.el);
// in the top bar, for the owner only (pnAccess keeps it so)
PN.btn.id = "bpan"; PN.btn.hidden = true; PN.btn.dataset.l = "Panneau du jeu"; $(".hud.tr").append(PN.btn);
pnSet(PN.btn, pnH`<i class="ic pan"></i><span>Panneau du jeu</span>`);
PN.btn.onclick = () => (PN.open ? pnClose() : pnOpen());
Object.assign(PN_ACT, {
  close: () => pnClose(),
  sec: (el) => { PN.sec = el.dataset.id; PN.ask = null; pnDraw(); PN.el.querySelector(".pn-main").scrollTop = 0; },
  askno: () => { PN.ask = null; pnDraw(); },
  askok: () => { const a = PN.ask; PN.ask = null; a?.run(); pnDraw(); },
});
// a section may hang a count on its name in the navigation (things that wait for him): PN.badge[id] = () => n
PN.badge = {}; PN.onClose = [];
// what is typed or slid: these events are not behind the gate. A text field redraws on « input » (a search), the rest on « change »
for (const type of ["input", "change"]) PN.el.addEventListener(type, (e) => { const x = e.target.closest("[data-i]"); if (x) { PN.done = type === "change" ? x : null; try { PN_IN[x.dataset.i]?.(x, e.type); } finally { PN.done = null; } } if (x?.type === "range") pnFill(x); });
// the access changed (the mockup's switch): the button follows, and a panel left open by an owner who is no longer one shuts and empties
PN.onAccess = [];
{ const s0 = setAccess; set_setAccess((l) => { s0(l); pnAccess(); }); }
}
