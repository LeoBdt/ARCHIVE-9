import { PN } from "../admin/panel.js";
import { drag, mapOpen, set_drag } from "../camera/views.js";
import { $ } from "../engine/boot.js";
import { fieldOf } from "../engine/keys.js";
import { cv } from "../engine/three-setup.js";
import { EMW, emoClose } from "../emotes/emotes.js";
import { SHOPUI } from "../shop/shop.js";
import { bookOpen } from "../world/places.js";
import { GARDE_GATE } from "./wardrobe-gate.js";

/* ---------- the mouse is held while it turns the view, and while a wheel is open ----------
   Its arrow is hidden and cannot leave the window (another screen, the edge); it comes back where it was. A click alone never holds it.
   The browser may refuse (Safari, or just after Escape): then all goes on as without it. Escape is the browser's while it holds: losing the mouse cancels the wheel. */
const LOCK = { asked: false };
const held = () => document.pointerLockElement === cv;
const over = () => GARDE_GATE.on || SHOPUI.open || PN.open || mapOpen() || bookOpen() || $("#opts").style.display === "block" || $("#veil").style.display === "flex";
const wanted = () => document.hasFocus() && !over() && (EMW.open || drag?.moved > 6);

function hold() {
  if (LOCK.asked || held() || !cv.requestPointerLock) return;
  LOCK.asked = true; const no = () => { LOCK.asked = false; };
  // older browsers give no promise back: the two events answer then
  try { cv.requestPointerLock()?.catch(no); } catch { no(); }
}
const letGo = () => { if (held()) document.exitPointerLock(); };
function watch() { if (!held()) return; if (!wanted()) return letGo(); requestAnimationFrame(watch); }

export function init() {
  document.addEventListener("pointerlockerror", () => { LOCK.asked = false; });
  document.addEventListener("pointerlockchange", () => {
    LOCK.asked = false; if (held()) return watch();
    // taken back by the browser (Escape, another window)
    if (EMW.open) emoClose(false); if (drag?.moved > 6) { set_drag(null); cv.style.cursor = "grab"; }
  });
  // every wheel says so on the page (emoOpen)
  new MutationObserver(() => (wanted() ? hold() : letGo())).observe(document.body, { attributeFilter: ["class"] });
  addEventListener("pointermove", (e) => {
    if (!drag || e.pointerType !== "mouse") return;
    // held, the pointer's place no longer changes: only its steps do
    if (held()) { drag.x = e.clientX - e.movementX; drag.y = e.clientY - e.movementY; } else if (wanted()) hold();
  }, true);
  addEventListener("focusin", (e) => { if (fieldOf(e)) letGo(); }, true);
}
