import { REDUCED, V } from "../engine/boot.js";
import { simT } from "../engine/three-setup.js";
import { keep } from "../world/castle.js";
import { player } from "../actors/people.js";
import { burst } from "../data/flows.js";
import { cineEnd, cineStart } from "../ui/announce-queue.js";
import { ROY, royCoin, royNum, shopPurse } from "../shop/shop.js";
import { html, put } from "../../ui/html.ts";
import { TXT } from "./texts.js";
import { LAYER, PIC, el, hudShow } from "./page.js";
import { letterFly, letterGone, letterHand } from "./letter.js";
import { myName } from "./sheet.js";

/* ---------- the answer: your letter goes up to the eye, it is read, the answer comes down to you with your pay ---------- */
// PAY: what a secret pays too (the admin panel's « Un secret rapporte »). Into this browser's purse, like every coin until the server holds it
export const PAY = 150;
const EYE = [0, 15.7, -13.2], T_UP = 1.5, T_READ = 2.7, T_DOWN = 1.1, T_END = 4.1;
const A = { box: null, done: null, paid: false };
/** The scene: the camera at your back, low, then up the tower with the letter. `then`: once it is over, or skipped. */
export function answerPlay(then) {
  const p = player.position.clone(), eye = V(...EYE), at0 = V(Math.max(-2.2, Math.min(2.2, p.x * 0.4 + 1.2)), 1.5, Math.min(5.4, p.z + 5.6)) /* between the two lamps of the court, before the well */; player.rotation.y = Math.PI; let over = false, t0 = null, step = 0;
  const end = () => { if (over) return; over = true; letterGone(); cineEnd(show); then(); };
  const show = { word: "passer", skip: end,
    cam(pos, look) {
      const t = simT - (t0 ??= simT), k = REDUCED ? 1 : Math.min(1, Math.max(0, (t - 0.2) / 1.5)), up = k * k * (3 - 2 * k), back = Math.min(1, Math.max(0, (t - T_READ - 0.2) / T_DOWN)), e = back * back * (3 - 2 * back);
      pos.copy(at0); pos.y += up * 0.5; look.set(p.x * (1 - up), 2.4 + up * 9.4 - e * 4.5, p.z - 3 - up * 6);
      if (step === 0) { step = 1; letterFly("letter", letterHand(), eye, T_UP, 2.5, () => { burst(eye, "#ff4757", 18, 5); keep.readAt = simT; }); } // SOUND: paper that takes off; a low note when the eye takes it
      if (step === 1 && t > T_READ) { step = 2; burst(eye, "#fbf8ee", 14, 4); letterFly("reply", eye, V(p.x + 1.3, 2.1, p.z + 2.6), T_DOWN, 1.5, () => { /* the sheet opens where it lands */ }); } // SOUND: the quill (SFX.quill), as for every answer
      if (t > (REDUCED ? 1.6 : T_END)) end();
    } };
  cineStart(show);
}
/** The answer, on paper, on the right: you can read it, or walk away and it is put away by itself, paid all the same. */
export function answerShow(word, paid, done) {
  A.done = done; A.paid = paid; const b = (A.box ??= el("acc-sheet reply")), who = myName(); b.className = "acc-sheet reply";
  put(b, html`<header><img src="${PIC.letter()}" alt=""><h2>${TXT.sign}</h2></header>
<p class="acc-first">${TXT.answer[word ?? "hello"](who)}</p><p>${TXT.answerMore}</p>${paid ? "" : html`<p class="acc-pay">${royCoin}<b>${TXT.pay(royNum(PAY))}</b></p>`}
<footer><button type="button" class="acc-b1" data-a="take">${paid ? TXT.close : TXT.take(royNum(PAY))}</button></footer>`);
  b.querySelector("button").onclick = answerTake; LAYER.append(b); void b.offsetWidth; b.classList.add("in");
}
export const answerOpen = () => !!A.done;
/** Put away unread, nothing paid. */
export function answerDrop() { A.done = null; A.box?.remove(); }
export function answerTake() {
  const done = A.done; if (!done) return; A.done = null;
  if (!A.paid) {
    // the coins go to the purse, which comes back on screen to receive them. SOUND: coins (SFX.coin), one by one
    hudShow("purse"); const from = A.box.querySelector(".coin").getBoundingClientRect(), to = document.querySelector("#broy").getBoundingClientRect();
    if (!REDUCED) for (let i = 0; i < 7; i++) { const c = el("acc-coin"); put(c, royCoin); c.style.cssText = `left:${from.left}px;top:${from.top}px;--x:${to.left + to.width / 2 - from.left - 12}px;--y:${to.top + 8 - from.top}px;--w:${i * 70}ms`; LAYER.append(c); setTimeout(() => c.remove(), 1400); }
    ROY.st.bal += PAY; ROY.st.moves.unshift({ at: new Date().toISOString(), t: TXT.reason, n: PAY, s: "Le Royaume" }); ROY.save(); setTimeout(shopPurse, REDUCED ? 0 : 600);
  }
  const b = A.box; b.classList.remove("in"); setTimeout(() => { if (!A.done) b.remove(); }, 400); done();
}
