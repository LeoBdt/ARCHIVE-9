import { REDUCED } from "../engine/boot.js";
import { player, stride } from "../actors/people.js";
import { WEAR_SAVE, wearDress, wearPlayerSkin, wearReskin } from "../actors/wear-player.js";
import { emoEnd, emoPlay } from "../emotes/emotes.js";
import { FX_SMOKE, FX_TX, fxDust } from "../emotes/particles.js";
import { ME } from "../world/waiting-room-spell-tower.js";
import { gardeOuvre } from "../ui/wardrobe-game.js";
import { GARDE_UI } from "../ui/wardrobe-screens.js";
import { fondOn } from "../ui/wardrobe-backdrop.js";
import { T } from "../engine/boot.js";
import { hv, simT } from "../engine/three-setup.js";
import { SRC, lampPick } from "../world/lights.js";
import { html, put } from "../../ui/html.ts";
import { WORDS } from "./state.ts";
import { TXT } from "./texts.js";
import { LAYER, PIC, el, onScreen, sprite } from "./page.js";

/* ---------- the pass and the first letter: one sheet of paper in the pass, before the shut gate, and beside it you, for real ----------
   The character is not a picture: it is your own figure on the road, between two braziers, looking at you. Another outfit changes it there.
   Prod: the avatar is the member's own (GARDE_UI.AVATARS holds the made-up ones), the name comes with the ticket. */
const P = { box: null, step: null, i: 0, skins: [], names: [], turn: 0, yaw: 0, drag: null, on: false, send: null, t: 0, sealing: false, leave: 1 };
/* a warm light held up before your face, one of the world's own lamps while the sheet is up: the pass is dark, you are not */
let lamp;
function light(on) { const p = player.position; if (!lamp) SRC.push((lamp = { p: p.clone(), col: new T.Color("#ffd9a6"), i: 22, d: 9, place: null, on: () => (lamp.k ? 1 : Math.max(0, 1 - (simT - lamp.off) / 1.2)), k: 0, off: -9, b: null, fl: 0.4 })); lamp.k = on ? 1 : 0; lamp.off = simT; if (on) { lamp.p.set(p.x + 1.3, 2.5, p.z + 3); lampPick(); } }
export const passOpen = () => P.on;
export const myName = () => hv("moi") ?? (ME.name === "Toi" ? null : ME.name);
const avatar = () => GARDE_UI.AVATARS[GARDE_UI.ST.ava];
const CROWN = () => sprite([".+......+......+", ".++....+++....++", ".+++..++#++..+++", ".+++++++++++++++", ".++#+++#+++#++++", ".+++++++++++++++", ".+++++++++++++++", "..-------------."], { "+": "#c8232f", "#": "#fbf8ee", "-": "#7a1620" });

function outfits() {
  const a = avatar(), st = { a, use: "code", base: "code", res: null };
  P.skins = [a.code, ...[0, 1, 2].map((n) => GARDE_UI.idea(st, n))]; P.names = [a.avatar ? TXT.outfits[0] : TXT.outfitNone, ...TXT.outfits.slice(1)];
  // someone who already has a character keeps it first
  if (WEAR_SAVE.skin) { P.skins.unshift(wearPlayerSkin()); P.names.unshift(TXT.outfitMine); }
}
function wear(i, how = 1) {
  P.i = (i + P.skins.length) % P.skins.length; emoEnd(player); wearReskin(player, P.skins[P.i]); P.t = 0; P.hop = how ? 0.36 : 0;
  if (how) { const p = player.position; fxDust(p.x, 0.3, p.z, 12, 2, FX_SMOKE, FX_SMOKE, FX_TX); }
  const b = P.box?.querySelector(".acc-wear b"); if (b) b.textContent = P.names[P.i];
}
const passHtml = () => {
  const a = avatar(), who = myName() ?? TXT.you;
  return html`<header><img src="${CROWN()}" alt=""><h2>${TXT.pass}</h2></header>
<div class="acc-id"><img class="acc-photo" src="${a.url}" alt=""><div><b class="${who.length > 14 ? "long" : ""}">${who}</b><span>${TXT.since}</span></div><div class="acc-visa"><i>${TXT.visa}</i><em>${TXT.stamp}</em></div></div>
<h3>${TXT.made}</h3><p>${a.avatar ? TXT.from : TXT.fromNone}</p>
<div class="acc-wear"><span>${TXT.outfit}</span><button type="button" data-a="prev" aria-label="${TXT.prev}">◀</button><b aria-live="polite">${P.names[P.i]}</b><button type="button" data-a="next" aria-label="${TXT.next}">▶</button></div>
<footer><button type="button" class="acc-lk" data-a="skip">${TXT.skip}</button><button type="button" class="acc-b2" data-a="wardrobe">${TXT.wardrobe}</button><button type="button" class="acc-b1" data-a="mine">${TXT.mine}</button></footer>`;
};
const wordHtml = () => html`<header><img src="${PIC.letter()}" alt=""><h2>${TXT.to}</h2></header>
<h3>${TXT.word}</h3><p>${TXT.wordLead}</p>
<div class="acc-words">${WORDS.map((w) => html`<button type="button" data-a="word" data-w="${w}">${TXT.words[w]}</button>`)}</div>
<p class="acc-note">${TXT.wordNote}</p>
<footer>${P.alone ? "" : html`<button type="button" class="acc-lk" data-a="back">${TXT.back}</button>`}<button type="button" class="acc-lk" data-a="noword">${TXT.noWord}</button></footer>`;
export function passDraw(step) {
  P.step = step; P.sealing = false; put(P.box, step === "word" ? wordHtml() : passHtml()); P.box.className = `acc-sheet ${step}`; void P.box.offsetWidth; P.box.classList.add("in");
}
function act(name, button) {
  if (P.sealing) return;
  if (name === "prev" || name === "next") return wear(P.i + (name === "next" ? 1 : -1));
  if (name === "wardrobe") { wearDress(P.skins[P.i]); P.box.hidden = true; return gardeOuvre(() => { P.box.hidden = false; fondOn(); outfits(); wear(0, 0); }); }
  if (name === "skip" || name === "back" || name === "noword") return P.send(name === "noword" ? "skip" : name);
  if (name === "mine") {
    P.sealing = true; wearDress(P.skins[P.i]); WEAR_SAVE.entree = true; wearDress(P.skins[P.i]); P.yaw = 0;
    P.box.classList.add("stamped"); // SOUND: the stamp on paper (0.12 s after), then a short fanfare of two notes with the hop
    setTimeout(() => { P.hop = 0.5; P.t = 0; emoPlay(player, "salut"); }, 260); setTimeout(() => P.send("mine"), REDUCED ? 500 : 1150);
  }
  if (name === "word") {
    // the other lines go, yours is folded in and sealed, then it is in your hands. SOUND: paper folded, wax pressed
    P.sealing = true; button.classList.add("mine"); const w = button.dataset.w; if (REDUCED) return void setTimeout(() => P.send("word", w), 300);
    P.box.classList.add("sealed", "folding"); setTimeout(() => {
      const r = P.box.getBoundingClientRect(), v = el("acc-env"), to = onScreen(player.position.clone().setY(2.9)) ?? { x: innerWidth * 0.36, y: 120 }; put(v, html`<img src="${PIC.envelope()}" alt=""><i></i>`); LAYER.append(v); P.box.classList.add("gone");
      v.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;--x:${to.x - r.left - r.width / 2}px;--y:${to.y - r.top - r.height / 2}px`; setTimeout(() => { v.remove(); P.send("word", w); }, 1350);
    }, 420);
  }
}
// step "word" to begin with: the character was made in the entry just before, there is no pass to go back to
export function passShow(step, send) {
  P.send = send; P.alone = step === "word"; P.on = true; P.turn = P.yaw = 0; if (!P.box) { P.box = el("acc-sheet"); P.box.setAttribute("role", "dialog"); P.box.onclick = (e) => { const b = e.target.closest("[data-a]"); if (b) act(b.dataset.a, b); }; }
  LAYER.append(P.box); P.box.hidden = false; outfits(); wear(0, 0); document.body.classList.add("acc-pass"); fondOn(); light(true); passDraw(step); emoPlay(player, "salut");
}
export function passClose() { P.on = false; light(false); P.box.classList.remove("in"); const b = P.box; setTimeout(() => { if (!P.on) b.remove(); }, 400); document.body.classList.remove("acc-pass"); emoEnd(player); player.position.y = 0; P.leave = 0; }

/* every event while the sheet is up: the paper gets its clicks, a drag beside it turns the character, the keys choose */
export function passGate(e) {
  const inside = e.target instanceof Element && P.box.contains(e.target);
  if (e.type === "pointerdown" && !inside) { P.drag = e.clientX; return false; }
  if (e.type === "pointerup") P.drag = null;
  if (e.type === "keydown" && !e.metaKey && !e.ctrlKey) {
    const k = e.key;
    if (P.step === "pass" && (k === "ArrowLeft" || k === "ArrowRight")) act(k === "ArrowRight" ? "next" : "prev");
    else if (P.step === "word" && k === "Escape" && !P.alone) act("back");
    else if (P.step === "word" && WORDS[+k - 1]) act("word", P.box.querySelectorAll("[data-w]")[+k - 1]);
    else if (k === "Enter" && e.target.tagName !== "BUTTON" && P.step === "pass") act("mine");
    return false;
  }
  return inside;
}
/** You on the road, before the camera: you breathe, you hop when something changes, you follow the mouse. */
export function passTick(dt) {
  // the sheet gone, you turn your back to the camera and face the gate
  if (!P.on) { if (P.leave < 1) { P.leave = REDUCED ? 1 : Math.min(1, P.leave + dt / 0.45); player.rotation.y = P.turn + (Math.PI - P.turn) * P.leave; } return; }
  P.t += dt; stride(player, 0, 0); P.turn += (P.yaw - P.turn) * (1 - Math.exp(-dt * 8)); player.rotation.y = P.turn;
  player.position.y = P.hop && P.t < P.hop ? Math.sin((P.t / P.hop) * Math.PI) * 0.28 : 0;
}
/** From the front, you on the left third, the gate far behind; a slow drift so that the picture lives. */
export function passCam(pos, look, t) {
  const z = player.position.z, wide = innerWidth / innerHeight, side = Math.min(1.45, 0.62 * wide), d = REDUCED ? 0 : Math.sin(t * 0.35) * 0.12;
  pos.set(0.35 + d, 1.55, z + 4.3); look.set(side + d * 0.4, 1.3, z - 1);
}
export function init() {
  addEventListener("pointermove", (e) => { if (P.on && P.drag !== null) { P.yaw += (e.clientX - P.drag) * 0.012; P.drag = e.clientX; } }, true);
}
