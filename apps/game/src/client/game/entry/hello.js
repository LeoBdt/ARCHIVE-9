import { REDUCED, V } from "../engine/boot.js";
import { add, dispose, simT } from "../engine/three-setup.js";
import { figUnit } from "../actors/figures.js";
import { player } from "../actors/people.js";
import { FX_GOLD, FX_SMOKE, FX_TX, fxDust } from "../emotes/particles.js";
import { FOND } from "../ui/wardrobe-backdrop.js";
import { html } from "../../ui/html.ts";
import { ENTRY } from "./switch.js";
import { faceLamp } from "./lamp.js";
import { b1, myName } from "./parts.js";
import { TXT } from "./texts.js";

/* ---------- before anything is asked: ARCHIVE-9 at its gate, who says hello ----------
   It is there for real, on the road, face to face with you: you have no figure yet, the booklet makes it. You say hello back, it leaves for the
   castle over the gate, and the booklet opens. Nothing waits for the words to be written: the button is there from the start. */
const LETTER_MS = 18, GO = 750, H = { g: null, on: false, k: 0, x: 0, z: 0, hop: -9, left: null, timer: 0, all: "" };
// « Toi » is what the game calls someone it has no name for
const name = () => (myName() === "Toi" ? null : myName());
const lines = () => TXT.hello.lines;
export const helloOpen = () => H.on;

const line = (text) => html`<p class="en-said" aria-label="${text}"><b></b><i>${text}</i></p>`;
export const helloHtml = () => html`<div class="en-hello" role="dialog" aria-label="${TXT.hello.title(name())}"><h3>${TXT.hello.title(name())}</h3>${lines().map(line)}<footer>${b1(TXT.hello.reply, "hello", { fk: "pri", key: "Entrée", main: true })}</footer></div>`;

/** ARCHIVE-9 comes, the camera before it. */
export function helloStart() {
  const p = player.position; Object.assign(H, { on: true, k: 1, x: p.x, z: p.z - 1, hop: simT, left: null }); H.g = add(figUnit(9)); player.visible = false; FOND.pan = 0; faceLamp(V(H.x, 0, H.z)); ENTRY.cam = camera; place();
}
/** Its words, written one after the other; it bobs up at each. Drawn again (another window size), they are all there. */
export function helloWrite(host, whole = false) {
  clearInterval(H.timer); const rows = [...host.querySelectorAll(".en-said")], text = lines(), t0 = performance.now(); let at = -1;
  const show = () => {
    let n = whole || REDUCED ? Infinity : (performance.now() - t0) / LETTER_MS - 14; // a breath after the hello
    rows.forEach((row, i) => { const c = Math.max(0, Math.min(text[i].length, Math.floor(n))); if (c && i > at) { at = i; H.hop = simT; } row.firstChild.textContent = text[i].slice(0, c); row.lastChild.textContent = text[i].slice(c); n -= text[i].length + 12; });
    if (n >= 0 || !rows[0].isConnected) clearInterval(H.timer);
  };
  H.timer = setInterval(show, LETTER_MS); show();
}
/** You said hello: it goes, `then` the booklet. SOUND: its two notes, then the air it leaves behind */
export function helloEnd(then) {
  clearInterval(H.timer); H.left = simT; const p = H.g.position; if (!REDUCED) fxDust(p.x, p.y + 0.2, p.z, 14, 2, FX_GOLD, FX_SMOKE, FX_TX); setTimeout(() => { H.on = false; then(); }, REDUCED ? 0 : GO);
}
function gone() { if (H.g) dispose(H.g); H.g = null; player.visible = true; faceLamp(null); ENTRY.cam = null; FOND.pan = FOND.on ? 1 : FOND.pan; }
function place() {
  const u = H.left === null ? 0 : simT - H.left, up = Math.max(0, u - 0.22), hop = Math.min(1, (simT - H.hop) / 0.32), g = H.g;
  g.position.set(H.x, 0.4 + (REDUCED ? 0 : Math.sin(simT * 2.2) * 0.06 + Math.sin(hop * Math.PI) * 0.16) + up * up * 9, H.z - up * up * 16); g.rotation.y = REDUCED ? 0 : Math.min(1, up / 0.3) * Math.PI + Math.sin(simT * 0.8) * 0.08;
}
/* the last word on the camera while it speaks; once the booklet comes, back to the entry's own picture in half a second */
function camera(pos, look, dt) {
  if (H.g) place(); if (!H.on) H.k = REDUCED ? 0 : Math.max(0, H.k - dt / 0.5); if (H.k <= 0) return gone();
  const e = H.k * H.k * (3 - 2 * H.k), side = REDUCED ? 0 : Math.sin(simT * 0.35) * 0.14; FOND.pan = 1 - H.k;
  pos.lerp(AT.set(H.x + side, 1.5, H.z + 6.6), e); look.lerp(TO.set(H.x, 0.95, H.z), e);
}
let AT, TO;
export function init() { AT = V(0, 0, 0); TO = V(0, 0, 0); }
