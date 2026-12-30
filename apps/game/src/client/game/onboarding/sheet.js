import { REDUCED, V } from "../engine/boot.js";
import { hv } from "../engine/three-setup.js";
import { player, stride } from "../actors/people.js";
import { emoEnd, emoPlay } from "../emotes/emotes.js";
import { ME } from "../world/waiting-room-spell-tower.js";
import { fondOn } from "../ui/wardrobe-backdrop.js";
import { faceLamp } from "../entry/lamp.js";
import { html, put } from "../../ui/html.ts";
import { WORDS } from "./state.ts";
import { TXT } from "./texts.js";
import { LAYER, PIC, el, onScreen } from "./page.js";

/* ---------- the first letter: a sheet of paper in the pass, before the shut gate, and beside it you, for real ----------
   The character is not a picture: it is your own figure on the road, between two braziers, looking at you. Prod: the name comes with the ticket. */
const P = { box: null, turn: 0, yaw: 0, drag: null, on: false, send: null, sealing: false, leave: 1 };
export const sheetOpen = () => P.on;
export const myName = () => hv("moi") ?? (ME.name === "Toi" ? null : ME.name);
const wordHtml = () => html`<header><img src="${PIC.letter()}" alt=""><h2>${TXT.to}</h2></header>
<h3>${TXT.word}</h3><p>${TXT.wordLead}</p>
<div class="acc-words">${WORDS.map((w) => html`<button type="button" data-a="word" data-w="${w}">${TXT.words[w]}</button>`)}</div>
<p class="acc-note">${TXT.wordNote}</p>
<footer><button type="button" class="acc-lk" data-a="skip">${TXT.noWord}</button></footer>`;
function act(name, button) {
  if (P.sealing) return; if (name !== "word") return P.send(name);
  // the other lines go, yours is folded in and sealed, then it is in your hands. SOUND: paper folded, wax pressed
  P.sealing = true; button.classList.add("mine"); const w = button.dataset.w; if (REDUCED) return void setTimeout(() => P.send("word", w), 300);
  P.box.classList.add("sealed", "folding"); setTimeout(() => {
    const r = P.box.getBoundingClientRect(), v = el("acc-env"), to = onScreen(player.position.clone().setY(2.9)) ?? { x: innerWidth * 0.36, y: 120 }; put(v, html`<img src="${PIC.envelope()}" alt=""><i></i>`); LAYER.append(v); P.box.classList.add("gone");
    v.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;--x:${to.x - r.left - r.width / 2}px;--y:${to.y - r.top - r.height / 2}px`; setTimeout(() => { v.remove(); P.send("word", w); }, 1350);
  }, 420);
}
export function sheetShow(send) {
  Object.assign(P, { send, on: true, turn: 0, yaw: 0, sealing: false }); if (!P.box) { P.box = el(""); P.box.setAttribute("role", "dialog"); P.box.onclick = (e) => { const b = e.target.closest("[data-a]"); if (b) act(b.dataset.a, b); }; }
  put(P.box, wordHtml()); P.box.className = "acc-sheet word"; LAYER.append(P.box); void P.box.offsetWidth; P.box.classList.add("in");
  document.body.classList.add("acc-pass"); fondOn(); const p = player.position; faceLamp(V(p.x, 0, p.z)); emoPlay(player, "salut");
}
export function sheetClose() { P.on = false; faceLamp(null); P.box.classList.remove("in"); const b = P.box; setTimeout(() => { if (!P.on) b.remove(); }, 400); document.body.classList.remove("acc-pass"); emoEnd(player); player.position.y = 0; P.leave = 0; }

/* every event while the sheet is up: the paper gets its clicks, a drag beside it turns the character, 1 2 3 choose */
export function sheetGate(e) {
  const inside = e.target instanceof Element && P.box.contains(e.target);
  if (e.type === "pointerdown" && !inside) { P.drag = e.clientX; return false; }
  if (e.type === "pointerup") P.drag = null;
  if (e.type === "keydown" && !e.metaKey && !e.ctrlKey) { if (WORDS[+e.key - 1]) { act("word", P.box.querySelectorAll("[data-w]")[+e.key - 1]); return false; } return inside && (e.key === "Tab" || e.key === "Enter" || e.key === " "); }
  return inside;
}
/** You on the road, before the camera: you breathe, you turn with the mouse. */
export function sheetTick(dt) {
  // the sheet gone, you turn your back to the camera and face the gate
  if (!P.on) { if (P.leave < 1) { P.leave = REDUCED ? 1 : Math.min(1, P.leave + dt / 0.45); player.rotation.y = P.turn + (Math.PI - P.turn) * P.leave; } return; }
  stride(player, 0, 0); P.turn += (P.yaw - P.turn) * (1 - Math.exp(-dt * 8)); player.rotation.y = P.turn;
}
/** From the front, you on the left third, the gate far behind; a slow drift so that the picture lives. */
export function sheetCam(pos, look, t) {
  const z = player.position.z, wide = innerWidth / innerHeight, side = Math.min(1.45, 0.62 * wide), d = REDUCED ? 0 : Math.sin(t * 0.35) * 0.12;
  pos.set(0.35 + d, 1.55, z + 4.3); look.set(side + d * 0.4, 1.3, z - 1);
}
export function init() {
  addEventListener("pointermove", (e) => { if (P.on && P.drag !== null) { P.yaw += (e.clientX - P.drag) * 0.012; P.drag = e.clientX; } }, true);
}
