import { soundBytes } from "../sound/files.js";
import { BUF, SND } from "../sound/sound.js";
import { html, put } from "../../ui/html.ts";
import { LOAD2 } from "./loading2/switch.js";

/* ---------- the loading screen: what really loads, one line per step, then the way in (88-arrival.js) ---------- */
// Every line is a real step with its measured time; nothing moves on its own. The page shows the first line before any script runs.
// Steps: engine (the page, three.js, the renderer), land, castle, around (the world, built in that order by the files 25 to 85),
// image (the first frame: every shader is compiled there), sounds (decoded beside the world, 24-loading.js).
// Prod: one more line waits for the server before the way in opens, LOAD.wait("live", ...) with the snapshot (/api/royaume)
// and the first event of /api/live (its `ready`). The page.html list then gets <li data-s="live"><b>Les nouvelles du serveur</b>.
export const LOAD = { cur: "engine", t0: 0, on: true, waits: [], done: false };
const loadLi = (id) => document.querySelector(`#load li[data-s="${id}"]`);
const loadMs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`);
function loadSet(id, state, text) { const li = loadLi(id); if (!li) return; li.className = state; if (text != null) li.querySelector("span").textContent = text; loadBar(); LOAD2.set(id, state, text); }
// the bar: one block a step, the first one not over is named under it with its rank (the sounds decode beside the others: their count shows in the list)
function loadBar() {
  const lis = [...document.querySelectorAll("#load li")], at = lis.findIndex((li) => li.className !== "done"), bar = document.querySelector("#load .bar"), nw = document.querySelector("#load .nw");
  put(bar, lis.map((li, i) => html`<i class="${li.className === "done" ? "done" : i === at ? "now" : ""}"></i>`));
  nw.style.display = at < 0 ? "none" : ""; if (at >= 0) put(nw, html`<b>${lis[at].querySelector("b").textContent}</b><span>${at + 1} sur ${lis.length}</span>`);
}
// the current step is over (its time is written), `next` begins (null: the last one is over)
export function loadStep(next) {
  const now = performance.now();
  if (LOAD.cur) loadSet(LOAD.cur, "done", loadMs(now - LOAD.t0));
  LOAD.cur = next; LOAD.t0 = now; if (next) loadSet(next, "now", "");
}
// lets the browser paint the screen before the next heavy step: a frame, then a task (the timer alone when the tab is hidden)
export const loadPaint = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 50); });
// something the way in must wait for (prod: the server); its line shows while it runs
// the samples decode in an offline context (it needs no click): the real one, made at the first click, only plays them (20-sound.js skips what is here)
export let PRELOAD;
export function preloadSounds() {
  const names = Object.keys(SND), OAC = window.OfflineAudioContext ?? window.webkitOfflineAudioContext, t = performance.now();
  if (!names.length || !OAC) return loadSet("sounds", "done", "aucun");
  const ctx = new OAC(2, 1, 48000); let n = 0;
  const one = () => { n++; loadSet("sounds", n < names.length ? "now" : "done", n < names.length ? `${n} sur ${names.length}` : `${names.length} · ${loadMs(performance.now() - t)}`); };
  loadSet("sounds", "now", `0 sur ${names.length}`);
  PRELOAD.all = Promise.all(names.map((name) => {
    PRELOAD.pending.add(name);
    return soundBytes(name).then((bytes) => ctx.decodeAudioData(bytes)).then((b) => { BUF[name] ??= b; }).catch(() => { LOAD2.lost(name); /* a sound that can't load stays silent */ }).finally(() => { PRELOAD.pending.delete(name); one(); });
  }));
}
// While it loads and while the arrival plays, keys and clicks go to the screen in front, never to the game behind it.
// GATEKEEP.fn sees them first (88-arrival.js: enter, skip); it returns true to let one through to the game.
export const GATEKEEP = { on: true, fn: null };
// once the loading screen is gone
export const onceIn = (fn) => { const t = setInterval(() => { if (!GATEKEEP.on) { clearInterval(t); fn(); } }, 200); };

export function init() {
// something the way in must wait for (prod: the server); its line shows while it runs
// the samples decode in an offline context (it needs no click): the real one, made at the first click, only plays them (20-sound.js skips what is here)
PRELOAD = { pending: new Set(), all: Promise.resolve() };
for (const type of ["pointerdown", "pointerup", "click", "dblclick", "wheel", "keydown", "keyup", "contextmenu"])
  addEventListener(type, (e) => { if (!GATEKEEP.on) return; if (GATEKEEP.fn?.(e)) return; e.stopImmediatePropagation(); if (e.type === "wheel") e.preventDefault(); }, { capture: true, passive: false });
}
