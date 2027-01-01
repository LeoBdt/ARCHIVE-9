import { $, DEVTOOLS } from "../engine/boot.js";
import { UI2 } from "../ui2/state.js";
import { GARDE_GATE } from "./wardrobe-gate.js";
import { GATEKEEP, LOAD } from "./loading-screen.js";
import { HASH, S, cam, hv } from "../engine/three-setup.js";
import { WEAR_SAVE, wearDress, wearKeep, wearPlayerSkin } from "../actors/wear-player.js";
import { player } from "../actors/people.js";
import { toggleOpts } from "./options.js";
import { GARDE_CSS } from "./wardrobe-css.js";
import { GARDE_VUES } from "./wardrobe-views.js";
import { GARDE_UI } from "./wardrobe-screens.js";
import { FOND, fondMode, fondOff, fondOn, fondWarm } from "./wardrobe-backdrop.js";
import { ARRIVE } from "../camera/arrival.js";
import { pnPhotoCase } from "../admin/panel-characters.js";
import { clk, frame } from "../engine/loop.js";
import { addRules, html, put } from "../../ui/html.ts";
import { ONB } from "../onboarding/switch.js";
import { ENTRY } from "../entry/switch.js";
import { DEFAULT_COLORS, defaultPicture, loadPicture, pictureUrl, readPortrait, REAL_PICTURE, sendPortrait } from "../../net/portrait.ts";
import { PORTRAIT_PX } from "@archive-9/game-protocol/portrait";
import { SITE } from "../../net/site.ts";

/* ---------- the entry and the wardrobe in the game: when they open, what they do to the player, what they keep ----------
   The two screens are the validated page's (87-garde-2-ecrans.js, its stylesheet in 87-garde-0-css.js). They are mounted in a shadow root
   over the game: none of their class names meets the game's style.css, and the game's global button rules do not reach them (their own
   buttons sink when pressed, as written in their stylesheet). Their screen is the page's: 1120 × 640 in the middle, the game dimmed around.
   While one is open the game hears no key and no click (01-garde-gate.js).
   - The entry: once, the first time someone comes in, between the loading screen's button and the arrival. « Entrer dans le Royaume » puts
     the chosen character on the player, keeps it, and the arrival plays. After that the game opens straight on the arrival.
     Options, « Dev (maquette) », « Rejouer l'entrée » plays it again (a temporary line).
     Another profile picture since: the same place asks which character to keep (the case « change »).
   - The wardrobe: Options, « Mon personnage », « Ouvrir la garde-robe ». « Enregistrer » dresses the player in the world at once and keeps
     the skin. A paid piece that is not owned can be tried on, not saved (wearOwns, 32-wear-6-joueur.js).
   Test hooks: #entree (or #entree=panne, plafond, change, change-non) forces the entry once the world stands; #intro&entree plays it where
   a first visit meets it, before the arrival; #garde opens the wardrobe (#garde=modele: as after a « yes » to the model);
   #gdo=next,yes,wear:head:crown… clicks [data-a] (and [data-g]) one after the other, every 0.9 s, then body[data-gaudit] says what overflows
   the screen or is clipped (the page's own audit), body[data-gmiss] what could not be clicked, body[data-gstate] where things stand.
   No other hash is touched: without « entree » or « garde » in it, a hash that holds a test word never meets these screens. */
export const GARDE = { host: null, root: null, stage: null, scr: null, flow: null };
// what the game's frame changes in the page's stylesheet: the stage is the whole window, with nothing of its own behind
const GARDE_CSS_JEU = `
:host{all:initial}
.stage{position:fixed;inset:0;height:auto;background:none;color:#e9e9ee;font:13px/1.45 "JetBrains Mono",ui-monospace,Menlo,monospace;outline:0!important}
.shade{inset:-3000px}
/* over the pass (87-garde-4-fond.js) the entry's shade is a quarter, the wardrobe's four fifths: the sheet is opaque, the shade only keeps the picture quieter than it; #voile=hex tries another */
.stage.col .shade{background:var(--voile,#0a0a0d40)}`;
export function gardeActive() { return GARDE.root?.activeElement ?? null; }
// noir (the entry): "noir", nothing of the game shows behind and the game does not run, its frame is held until the screen goes;
// "col", the pass in its mist behind the shade (87-garde-4-fond.js)
function gardeMount(shade, noir) {
  gardeUnmount();
  const host = document.createElement("div"); host.id = "garde"; host.style.cssText = "position:fixed;inset:0;z-index:60" + (noir === "noir" ? ";background:#000" : "");
  if (noir === "noir") frame.hold = true; else if (noir === "col") fondOn();
  const root = host.attachShadow({ mode: "open" });
  addRules(GARDE_CSS + GARDE_CSS_JEU, root);
  if (shade && !ENTRY.wardrobe) UI2.garde?.(root); // [ui2]
  put(root, html`<div class="stage${noir === "col" ? " col" : ""}" tabindex="0"${noir === "col" && hv("voile") ? html` data-css="--voile:#0a0a0d${hv("voile")}"` : ""}><div class="scr">${shade ? html`<div class="shade"></div>` : ""}<div class="flow"></div></div></div>`);
  document.body.append(host);
  Object.assign(GARDE, { host, root, stage: root.querySelector(".stage"), scr: root.querySelector(".scr"), flow: root.querySelector(".flow") });
  S.keys.clear(); GARDE_GATE.on = true; GARDE.stage.focus({ preventScroll: true });
}
function gardeUnmount() {
  if (!GARDE.host) return;
  if (frame.hold) { frame.hold = false; if (frame.held) { frame.held = false; clk.getDelta(); requestAnimationFrame(frame); } }
  fondOff(); GARDE.host.remove(); GARDE_VUES.rest(); Object.assign(GARDE, { host: null, root: null, stage: null, scr: null, flow: null }); GARDE_GATE.on = false; }

// #entree=noir is a backdrop, not a case
function gardeCas() { if (GARDE.me) return WEAR_SAVE.entree ? "change" : "premier"; const c = hv("entree"); return !c || c === "noir" ? pnPhotoCase() : c; } // pnPhotoCase: « plafond » when the owner stopped the pictures or the day's budget is spent (admin panel)
// The player's own picture, read while the world loads: the way in waits for it, and never fails for it
async function gardeMe() {
  const [me, known] = await Promise.all([SITE.me.settled(), readPortrait()]), { id = "0", name, avatar: seen = null } = me.data ?? {}, avatar = known ? known.avatar : seen;
  const url = pictureUrl(id, avatar, PORTRAIT_PX), [photo, hi, cvs] = await Promise.all([loadPicture(url), avatar ? loadPicture(pictureUrl(id, avatar, 64), 64) : null, loadPicture(pictureUrl(id, avatar, avatar ? 16 : 64), 16)]);
  const read = !avatar || (hi && cvs), defaultColor = DEFAULT_COLORS[defaultPicture(id)];
  GARDE.me = GARDE_UI.meet({ id, name, avatar: read ? avatar : null, broken: !me.data || !read, defaultColor, photo: read && photo ? { url, width: photo.width, height: photo.height } : null, cvs: (read && cvs) || gardePlain(defaultColor), hi, off: !known, cap: known?.cap, send: (look) => sendPortrait(avatar, look) }, read ? known?.answer : null);
  if (GARDE.me.broken || !WEAR_SAVE.entree) return;
  // they came in before this was kept: from now on, a change is one
  if (WEAR_SAVE.avatar === undefined) { WEAR_SAVE.avatar = avatar ?? ""; wearKeep(); }
  // the one before, if Discord still has it: else their character's head stands for it
  else if (gardeChanged()) { const was = pictureUrl(id, WEAR_SAVE.avatar || null, PORTRAIT_PX); if (await loadPicture(was)) GARDE.prev = { url: was }; }
}
const gardePlain = (color) => { const c = Object.assign(document.createElement("canvas"), { width: 16, height: 16 }), g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 16, 16); return c; };
// not the picture their character was settled on any more
const gardeChanged = () => !!GARDE.me && !GARDE.me.broken && !GARDE.later && !!WEAR_SAVE.entree && WEAR_SAVE.avatar !== undefined && WEAR_SAVE.avatar !== (GARDE.me.avatar ?? "");
// the second version of the entry and of the wardrobe (entry/): its rules in the same root, the kit's over them with ?ui=2
function gardeNext() { addRules(ENTRY.css, GARDE.root); UI2.entry?.(GARDE.root); GARDE.stage.classList.add("next"); }
// the entry. ex: the case (premier: a first visit). then: what follows once the player is in
function gardeEntree(ex, then) {
  const U = GARDE_UI, fond = fondMode(); gardeMount(false, fond);
  if (ENTRY.play) gardeNext();
  (ENTRY.play ?? U.onbA)(GARDE.flow, { a: U.AVATARS[U.ST.ava], ex, scr: GARDE.scr, mine: wearPlayerSkin(), prev: GARDE.prev,
    // « Plus tard »: their character stays, and the question comes back at the next visit
    ...(GARDE.me ? { later: () => { GARDE.later = true; gardeUnmount(); then?.(); } } : {}), done: (st) => {
    Object.assign(WEAR_SAVE, { entree: true, ia: st.consent ?? WEAR_SAVE.ia, res: st.res });
    if (GARDE.me && !GARDE.me.broken) WEAR_SAVE.avatar = GARDE.me.avatar ?? "";
    wearDress(U.onbSkin(st)); if (fond !== "col") { gardeUnmount(); return then?.(); }
    // over the pass: the arrival starts under the sheet, which fades in half a second
    const host = GARDE.host; host.style.transition = "opacity .5s"; host.style.opacity = 0; fondOff(); then?.(); setTimeout(() => { if (GARDE.host === host) gardeUnmount(); }, 500);
  } });
}
// called by the way in (arrivalEnter, 88-arrival.js) with itself: true when the entry takes the player first, and calls back when he is through
export function gardeEntryFirst(then) {
  const forced = HASH.includes("entree") && !GARDE.played;
  if (!forced && ((WEAR_SAVE.entree && !gardeChanged()) || HASH.includes("intro"))) return false;
  // black behind the sheet (Léo, 28/12): the loading screen goes, the arrival's own frame (its bars, its « passer ») waits, and the arrival
  // only starts once the player is through
  GARDE.played = true; $("#load").style.visibility = "hidden"; $("#cine").style.visibility = "hidden"; const t0 = performance.now();
  gardeEntree(gardeCas(), () => { $("#cine").style.visibility = ""; then(); }); GARDE.ms = performance.now() - t0; return true;
}
// the wardrobe, on the player's own skin. The model's character is offered when he said yes to the model and it drew another one
export function gardeOuvre(then) {
  const U = GARDE_UI, a = U.AVATARS[U.ST.ava], mo = (GARDE.me || WEAR_SAVE.ia === "yes") && a.verdict === "redo"; gardeMount(true);
  const o = { a, start: wearPlayerSkin(), model: mo ? a.redo : null, modelNote: !a.avatar ? "Pas de photo à envoyer" : GARDE.me && !a.verdict ? "Pas d'avis de l'IA sur cette photo" : !GARDE.me && WEAR_SAVE.ia !== "yes" ? "Photo non envoyée à l'IA" : "L'IA a validé celui du code", onSave: (s) => wearDress(s), onClose: () => { gardeUnmount(); then?.(); } };
  if (ENTRY.wardrobe) { gardeNext(); ENTRY.wardrobe(GARDE.flow, GARDE.scr, o); } else U.EDITORS.A(GARDE.flow, o);
}
// Options (70-options.js): the wardrobe's line, and the one the entry points at: another character from the picture, the model's opinion with it
export function gardeOpts() { return html`<h3>Mon personnage</h3><div class="row"><button id="gwear">Ouvrir la garde-robe</button>${GARDE.me?.avatar ? html`<button id="gphoto">Refaire d'après ma photo</button>` : ""}${ONB.opts?.()}</div>`; }
export function gardeOptsWire(el) {
  const w = el.querySelector("#gwear"), r = el.querySelector("#gentree"), again = el.querySelector("#gphoto");
  ONB.optsWire?.(el);
  GARDE_VUES.warm(); // the Options are open: the wardrobe may be next
  if (w) w.onclick = () => { toggleOpts(); gardeOuvre(); };
  if (r) r.onclick = () => { toggleOpts(); gardeEntree(pnPhotoCase()); };
  if (again) again.onclick = () => { toggleOpts(); gardeEntree("avis"); };
}

/* ----- test hooks ----- */
// the page's audit (99-main.js): what leaves the screen, what is cut by its own box
// The size of a slot's pictures, 7 tiles a row. The panel is 530 px high: 8 of padding, the colours (69 at most), a title per group (31 each),
// 6 between rows; a tile is its picture + 35 (its name, its frame). Three rows fit at the page's 66 px; four (the fullest slots) need 58.
export function gardeTile(free, paid) { return Math.ceil(free / 7) + Math.ceil(paid / 7) > 3 ? 58 : 66; }
function gardeAudit() {
  const out = [], box = GARDE.stage.getBoundingClientRect();
  for (const el of GARDE.scr.querySelectorAll("*")) {
    if (el.closest("svg") || el.tagName === "INPUT") continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el), name = el.tagName.toLowerCase() + "." + [...el.classList].join(".");
    if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) { if (!el.classList.contains("shade")) out.push("out " + name); }
    else if (cs.overflow !== "visible" && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) out.push("clip " + name + " " + (el.scrollWidth - el.clientWidth) + "x" + (el.scrollHeight - el.clientHeight));
  }
  return [...new Set(out)].slice(0, 14).join(" | ") || "none";
}

export function init() {
if (REAL_PICTURE) LOAD.waits.push(gardeMe().catch((e) => console.error("picture:", e)));
// every key and click, from the gate. A click on [data-a] goes to the component that carries it; a key to the wardrobe when it is open, else to the entry
GARDE_GATE.fn = (e) => {
  if (!GARDE.root) return;
  const t = e.composedPath()[0], el = t instanceof Element ? t : null, inside = !!el && GARDE.root.contains(el);
  if (e.type.startsWith("pointer") || e.type === "dblclick") GARDE_VUES.pointer(e, el);
  if (e.type === "click" && inside) {
    const act = el.closest("[data-a]"); if (!act || act.getAttribute("aria-disabled") === "true") return;
    let n = act; while (n && !n.__comp) n = n.parentElement;
    n?.__comp.act(act.dataset.a, act.dataset.g, act, e);
  } else if (e.type === "keydown") {
    const tag = inside ? el.tagName : "";
    if ((tag === "INPUT" && el.type === "text") || tag === "TEXTAREA" || e.altKey || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() !== "z")) return;
    const comp = GARDE.scr.querySelector(".edlayer")?.__comp ?? GARDE.flow.__comp;
    if (comp?.key?.({ key: e.key, target: inside ? el : GARDE.stage })) e.preventDefault();
  }
};

// a first visit meets the entry right after the loading screen: its renderer and shaders are made while that screen is up
// (no test hash, or the entry's own: a check of something else does not pay for it)
if ((!WEAR_SAVE.entree) && (DEVTOOLS.address.length < 2 || HASH.includes("entree"))) setTimeout(() => { GARDE_VUES.warm(); if (fondMode() === "col") fondWarm(); }, 0);
if (/(?:^#|&)(entree|garde|gdo)(?:[=&]|$)/.test(HASH)) {
  const todo = (hv("gdo") ?? "").split(",").filter(Boolean), miss = [];
  const state = () => JSON.stringify({ open: !!GARDE.host, window: [innerWidth, innerHeight], screen: GARDE.scr ? (({ width, height, left, top }) => [width, height, left, top].map(Math.round))(GARDE.scr.getBoundingClientRect()) : null, views: GARDE_VUES.VIEWS.size, entree: !!WEAR_SAVE.entree, ia: WEAR_SAVE.ia ?? null, trials: GARDE.root?.querySelector(".wtry-h b")?.textContent ?? null, saveOff: GARDE.root?.querySelector('[data-a="save"]')?.getAttribute("aria-disabled") ?? null, arrival: ARRIVE.phase, held: !!frame.hold, fond: [FOND.on, FOND.tris, +FOND.k.toFixed(2), cam.far, FOND.hid?.length ?? null, Math.round(FOND.ms)], back: GARDE.host?.style.background ?? null, player: player.userData.wear ? [player.userData.wear.head, player.userData.wear.top.style, player.userData.wear.back] : null });
  // what a click costs, ms: the time its own handler took + the longest gap between two frames until the next click, then the longest single
  // piece of this screen's own work in that time (a character built, a view drawn, one small picture, a frame's share of pictures, a frame
  // of views). "open": the screen's first show. Behind the wardrobe the world's own frame is in the gap too.
  const perf = []; let pf = null;
  const perfStart = (name, sync) => { for (const k in GARDE_VUES.PERF) GARDE_VUES.PERF[k] = 0; pf = { name, sync, gap: 0, last: performance.now(), on: true }; const me = pf, tick = (now) => { if (!me.on) return; me.gap = Math.max(me.gap, now - me.last); me.last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
  const perfEnd = () => { if (pf) { pf.on = false; perf.push(`${pf.name} ${Math.round(pf.sync)}+${Math.round(pf.gap)} ${Object.entries(GARDE_VUES.PERF).map(([k, v]) => k + " " + Math.round(v)).join(" ")}`); pf = null; } };
  const next = () => {
    perfEnd();
    if (!todo.length) { document.body.dataset.gperf = perf.join(" | "); if (GARDE.host) document.body.dataset.gaudit = gardeAudit(); document.body.dataset.gmiss = miss.join(",") || "none"; document.body.dataset.gstate = state(); return; }
    if (todo[0] === "wait") { todo.shift(); return setTimeout(next, 900); } // « wait »: one beat more (the mock reading of the photo takes its time)
    const s = todo.shift(), [n, ...g] = s.split(":"), el = GARDE.root?.querySelector(`[data-a="${n}"]${g.length ? `[data-g="${g.join(":")}"]` : ""}`);
    if (el && el.getAttribute("aria-disabled") !== "true") { const t0 = performance.now(); el.click(); perfStart(s, performance.now() - t0); } else miss.push(s + " (there: " + [...new Set([...(GARDE.root?.querySelectorAll("[data-a]") ?? [])].filter((x) => x.getAttribute("aria-disabled") !== "true").map((x) => x.dataset.a + (x.dataset.g ? ":" + x.dataset.g : "")))].slice(0, 12).join(" ") + ")");
    setTimeout(next, 900);
  };
  // once something is open (the entry before the arrival), or once the world stands
  const go = setInterval(() => {
    if (!GARDE.host) {
      if (GATEKEEP.on) return;
      if (HASH.includes("entree") && !GARDE.played) { GARDE.played = true; const t0 = performance.now(); gardeEntree(gardeCas()); perfStart("open", performance.now() - t0); }
      else if (/(?:^#|&)garde(?:[=&]|$)/.test(HASH) && !GARDE.played) {
        // as in the game: the Options were open first (they warm the views), the wardrobe's button comes 2 s later
        if (!GARDE.warmAt) { GARDE.warmAt = performance.now(); GARDE_VUES.warm(); return; } if (performance.now() - GARDE.warmAt < 2000) return;
        GARDE.played = true; if (hv("garde") === "modele") WEAR_SAVE.ia = "yes"; const t0 = performance.now(); gardeOuvre(); perfStart("open", performance.now() - t0); }
      else if (!todo.length) { clearInterval(go); return next(); }
      else return;
    }
    clearInterval(go); setTimeout(next, 400);
  }, 200);
}
}
