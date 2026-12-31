import { $ } from "../engine/boot.js";
import { onRelease } from "../engine/keys.js";

/* ---------- skipping an animation: a key, the mouse or a finger HELD (Léo, 28/12), the button at the bottom right fills up meanwhile ----------
   One mechanism for all that takes the screen (GATEKEEP.fn, 88-arrival.js): the arrival, the three finales, the bird's flight, a map emote's wide shot.
   Let go before the end, it empties and nothing happened. One press at a time: a second key neither helps nor hinders. A key that was already down when
   the animation began (you were walking) does not count: it has to be pressed again. After a skip, the key or the finger still down does nothing in the
   game until it is let go (a space held to skip is not a jump); only the wide shot of your emote gives your walk back with the move key you hold.
   HOLD_S: a long press is half a second on phones (the default of Android and of iOS), and the time to see the button fill and let go is a
   quarter of a second (a reaction to something seen): a key hit by accident never skips, and it stays under a seventh of the shortest animation (5.6 s). */
export const HOLD_S = 0.75, HOLD_BACK = HOLD_S / 3; // it empties three times faster than it fills: gone before the next try
export const HOLD = { src: null, k: 0, fn: null, still: null, t: 0, raf: 0, eat: null, fired: 0 };
const holdKey = (e) => (e.key ?? "").toLowerCase();
function holdDraw() { const p = $("#cine p"); p.style.setProperty("--k", HOLD.k.toFixed(3)); p.classList.toggle("held", !!HOLD.src || HOLD.k > 0); }
// what the button says it does (74-queue.js, cineStart)
export function holdLabel(t = "passer") { $("#cine p em").textContent = t; }
export function holdOff() { HOLD.src = null; }
export function holdStep(dt) {
  const H = HOLD; if (H.src && H.still && !H.still()) { H.src = null; H.k = 0; } // it ended by itself
  H.k = Math.min(1, Math.max(0, H.k + (H.src ? dt / HOLD_S : -dt / HOLD_BACK)));
  if (H.src && H.k >= 1) { const fn = H.fn; H.eat = H.src; H.src = null; H.k = 0; H.fired++; fn?.(H.eat); }
  holdDraw();
}
function holdLoop(now) { const H = HOLD; H.raf = 0; const dt = Math.min(0.1, (now - H.t) / 1000); H.t = now; holdStep(dt); if (H.src || H.k > 0) H.raf = requestAnimationFrame(holdLoop); }
// every event of an animation that holds the screen comes here. press: it is one that counts. Returns what GATEKEEP.fn does: only a key let go reaches the game
export function holdGate(e, press, fn, still) {
  const H = HOLD, id = e.type.startsWith("key") ? "k:" + holdKey(e) : "p:" + e.pointerId;
  if (press && !H.src) { Object.assign(H, { src: id, fn, still }); if (!H.raf) { H.t = performance.now(); H.raf = requestAnimationFrame(holdLoop); } holdDraw(); }
  else if ((e.type === "keyup" || e.type === "pointerup") && id === H.src) holdOff();
  if (e.type === "contextmenu") e.preventDefault(); // (a finger held opens the browser's menu)
  return e.type === "keyup";
}

export function init() {
for (const t of ["blur", "pointercancel"]) addEventListener(t, holdOff);
onRelease(holdOff);
document.addEventListener("visibilitychange", () => document.hidden && holdOff());
for (const t of ["keydown", "keyup", "pointerup", "click", "pointerdown"]) addEventListener(t, (e) => {
  const H = HOLD; if (!H.eat) return; const key = H.eat[0] === "k";
  if (t === "pointerdown" || (t === "keydown" && !e.repeat && "k:" + holdKey(e) === H.eat)) { H.eat = null; return; } // a new press
  if (key ? !t.startsWith("key") || "k:" + holdKey(e) !== H.eat : t.startsWith("key")) return;
  if (t === "keyup" || t === "click") H.eat = null; e.stopImmediatePropagation(); e.preventDefault();
}, true);
}
