import { GESTURES } from "../ui/info-sheet.js";
import { REDUCED } from "../engine/boot.js";
import { SHOW_KEY } from "../engine/keys.js";
import { cam } from "../engine/three-setup.js";
import { tmp } from "../engine/labels.js";
import { html, put } from "../../ui/html.ts";
import { TXT } from "./texts.js";

/* ---------- what the first minutes write on the page: one layer over the game, ARCHIVE-9's strip, the key asked for, the eyelids ---------- */
export let LAYER;
export const el = (cls, tag = "div") => { const e = document.createElement(tag); e.className = cls; return e; };
const pictures = new Map();
/** A tiny picture: rows of characters, one colour each. */
export function sprite(rows, colours) {
  const key = rows.join("") + JSON.stringify(colours); if (pictures.has(key)) return pictures.get(key);
  const c = document.createElement("canvas"); c.width = rows[0].length; c.height = rows.length; const g = c.getContext("2d");
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (colours[ch]) { g.fillStyle = colours[ch]; g.fillRect(x, y, 1, 1); } }));
  const url = c.toDataURL(); pictures.set(key, url); return url;
}
const INK = "#26221d", PAPER = "#fbf8ee", RED = "#c8232f";
export const PIC = {
  letter: () => sprite(["kkkkkkkkkkkk", "kwkwwwwwwkwk", "kwwkwwwwkwwk", "kwwwkrrkwwwk", "kwwwwrrwwwwk", "kwwwwwwwwwwk", "kwwwwwwwwwwk", "kkkkkkkkkkkk"], { k: INK, w: PAPER, r: RED }),
  // the same letter, large: its flap, its folds
  envelope: () => sprite(Array.from({ length: 24 }, (_, y) => Array.from({ length: 36 }, (_, x) => { const m = Math.min(x, 35 - x); if (!m || !y || y === 23) return "k"; const flap = Math.round(m * 0.72); return y === flap || y === flap + 1 ? (y === flap ? "k" : "s") : y > 13 && 23 - y === Math.round(m * 0.6) ? "s" : y < flap ? "f" : "w"; }).join("")), { k: "#5a3a1e", s: "#c9b98f", w: PAPER, f: "#efe8d3" }),
  arrow: () => sprite(["....r....", "...rrr...", "..rrrrr..", ".rrrrrrr.", "rrr.r.rrr", "rr..r..rr", "....r....", "....r....", "....r...."], { r: RED }),
  mouse: () => sprite(["..kkkkk..", ".kwwkwwk.", "kwwwkwwwk", "kwwwkwwwk", "kkkkkkkkk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", ".kwwwwwk.", "..kkkkk.."], { k: INK, w: PAPER }),
  click: () => sprite(["..kkkkk..", ".krrkwwk.", "krrrkwwwk", "krrrkwwwk", "kkkkkkkkk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", ".kwwwwwk.", "..kkkkk.."], { k: INK, w: PAPER, r: RED }),
  right: () => sprite(["..kkkkk..", ".kwwkrrk.", "kwwwkrrrk", "kwwwkrrrk", "kkkkkkkkk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", "kwwwwwwwk", ".kwwwwwk.", "..kkkkk.."], { k: INK, w: PAPER, r: RED }),
};

/** Where a point of the world is on the screen, or null behind you or out of it. */
export function onScreen(p, margin = 0) {
  tmp.copy(p).project(cam); if (tmp.z > 1) return null;
  const x = ((tmp.x + 1) / 2) * innerWidth, y = ((1 - tmp.y) / 2) * innerHeight;
  return x < margin || y < margin || x > innerWidth - margin || y > innerHeight - margin ? null : { x, y };
}

/* --- ARCHIVE-9's strip: what it says, and under it how far the letter still has to go --- */
const SAY = { box: null, text: "", at: 0, until: 0, seen: 0 };
const LETTER_MS = 24; // a character: 40 a second, faster than anyone reads
/** `ms`: how long it stays, nothing: until something else is said. */
export function say(text, ms = 0) {
  if (SAY.text === text && !SAY.until) return;
  Object.assign(SAY, { text, at: performance.now(), until: ms ? performance.now() + ms : 0, seen: -1 });
  const p = SAY.box.querySelector("p"); p.setAttribute("aria-label", text); put(p, html`<span>${text}</span><b></b>`);
  SAY.box.classList.add("on"); SAY.box.classList.remove("new"); void SAY.box.offsetWidth; SAY.box.classList.add("new");
}
export function hush() { SAY.text = ""; SAY.box.classList.remove("on"); }
export const saying = () => SAY.text;
export function goal(metres, turn) {
  const row = SAY.box.querySelector(".acc-goal"), on = metres !== null; row.hidden = !on; if (!on) return;
  const b = row.querySelector("b"), text = `${Math.max(0, Math.round(metres))}\u00a0m`; if (b.textContent !== text) b.textContent = text;
  row.querySelector(".acc-turn").style.transform = `rotate(${Math.round((turn * 180) / Math.PI / 15) * 15}deg)`; // it turns by notches, as pixels do
}
function sayTick() {
  if (!SAY.text) return; const now = performance.now(); if (SAY.until && now > SAY.until) return hush();
  const n = REDUCED ? SAY.text.length : Math.min(SAY.text.length, Math.floor((now - SAY.at) / LETTER_MS)); if (n === SAY.seen) return;
  SAY.seen = n; SAY.box.querySelector("p b").textContent = SAY.text.slice(0, n);
}

/* --- the one key asked for: big caps beside what it is about. One at a time: another one takes its place --- */
const ASK = { box: null, id: null, at: null, side: 0 };
const LAYOUT = { KeyW: "z", KeyA: "q", KeyS: "s", KeyD: "d" };
/** The letter printed on a key of this keyboard (the game reads letters: Z Q S D and W A S D both walk). */
export const letterOf = (code) => (LAYOUT[code] ?? code).toUpperCase();
const cap = (name, wide = false, code = "") => html`<kbd class="acc-key${wide ? " wide" : ""}" data-code="${code}">${name}</kbd>`;
const keysOf = {
  walk: () => html`<span class="acc-four">${["KeyW", "KeyA", "KeyS", "KeyD"].map((c) => cap(letterOf(c), false, c))}</span>`,
  turn: () => { const other = GESTURES.get(TXT.drag); return html`<img class="acc-mouse drag" src="${other ? PIC.right() : PIC.click()}" alt="">${cap(other ?? TXT.drag, true)}`; },
  run: () => cap(TXT.shift, true, "ShiftLeft"),
  follow: () => html`<img class="acc-mouse" src="${PIC.click()}" alt="">${cap(TXT.click, true)}`,
  back: () => cap(TXT.esc, true, "Escape"),
  give: () => cap("E", false, "e"),
  map: () => cap("M", false, "m"),
  alt: () => html`<em>${TXT.hold}</em>${cap(SHOW_KEY.toUpperCase(), false, SHOW_KEY)}`,
  wave: () => html`<em>${TXT.hold}</em>${cap("B", false, "b")}`,
};
/** at(): the point of the world it stands by, or null for the bottom of the screen. act: what a click on it does. */
export function ask(id, words, at = null, act = null) {
  if (ASK.id === id) { ASK.at = at; return; }
  Object.assign(ASK, { id, at, side: 0 }); const b = ASK.box; b.className = `acc-ask on ${id}${act ? " act" : ""}`; b.onclick = act;
  put(b, html`<span class="acc-keys">${keysOf[id]()}</span><span class="acc-what">${words}</span>`); askPlace();
}
export function asked() { return ASK.id; }
/** done: the thing was just done, the key goes down and leaves with a mark; without, it only leaves. */
export function unask(done = false) {
  if (!ASK.id) return; ASK.id = null; ASK.box.onclick = null; ASK.box.classList.remove("on", "act"); if (done) ASK.box.classList.add("done");
}
function askPlace() {
  if (!ASK.id) return; const b = ASK.box, p = ASK.at?.(), s = p && onScreen(p, 40), w = b.offsetWidth, h = b.offsetHeight;
  b.classList.toggle("low", !s); if (!s) { b.style.transform = ""; return; }
  // beside it, on the side with room; never under the strip at the bottom, never on the bar at the top
  if (p.side) ASK.side = p.side; else if (!ASK.side) ASK.side = s.x + 60 + w > innerWidth - 20 ? -1 : 1;
  const x = ASK.side > 0 ? s.x + 44 : s.x - 44 - w, y = Math.min(innerHeight - 170 - h, Math.max(70, s.y - h / 2));
  b.classList.toggle("left", ASK.side < 0); b.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
}
function press(e, down) { for (const k of ASK.box.querySelectorAll(".acc-key[data-code]")) if (k.dataset.code === e.code || k.dataset.code === e.key.toLowerCase() || (k.dataset.code === "ShiftLeft" && e.key === "Shift")) k.classList.toggle("down", down); }

/* --- the eyelids: they shut on ARCHIVE-9's eye and open on you --- */
let lids;
export function lidsShut(shut, ms = 260) { if (REDUCED) ms = 0; lids.style.setProperty("--ms", ms + "ms"); lids.classList.toggle("shut", shut); }

/* --- the game's own bars: put away while there is nothing to read in them, back one by one --- */
export const HUD = { map: "#bmap", book: "#bbook", purse: "#broy" };
export function hudAway(on) { document.body.classList.toggle("acc-bare", on); if (on) for (const e of document.querySelectorAll(".acc-in")) e.classList.remove("acc-in"); }
export function hudShow(which) { document.querySelector(HUD[which])?.classList.add("acc-in"); }

export function pageTick() { sayTick(); askPlace(); }
/** Everything of ours off the page. */
export function pageClear() { hush(); goal(null); unask(); hudAway(false); lidsShut(false, 0); }

export function init() {
  LAYER = el(""); LAYER.id = "acc"; document.body.append(LAYER);
  lids = el("acc-lids"); put(lids, html`<i></i><i></i>`);
  SAY.box = el("acc-say"); SAY.box.setAttribute("role", "status");
  put(SAY.box, html`<i class="acc-face"></i><div><p></p><div class="acc-goal" hidden><img src="${PIC.letter()}" alt=""><b></b><img class="acc-turn" src="${PIC.arrow()}" alt=""><button type="button" class="acc-lk">${TXT.leave}</button></div></div>`);
  ASK.box = el("acc-ask");
  LAYER.append(lids, ASK.box, SAY.box);
  addEventListener("keydown", (e) => press(e, true), true); addEventListener("keyup", (e) => press(e, false), true);
  // a QWERTY keyboard: the caps say W A S D
  navigator.keyboard?.getLayoutMap?.().then((m) => { for (const c of Object.keys(LAYOUT)) if (m.get(c)) LAYOUT[c] = m.get(c); }).catch(() => { /* not told: the French keys */ });
}
export const onLeave = (fn) => { SAY.box.querySelector("button").onclick = fn; };
