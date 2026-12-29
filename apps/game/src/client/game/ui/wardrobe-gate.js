/* ---------- while the entry or the wardrobe is open (87-garde-*.js), keys and clicks are theirs: none reaches the game behind ----------
   This file comes before every other listener of the page (it sorts before 01-loading.js), so its own are the first to hear an event: they
   hand it to the screen in front (GARDE_GATE.fn) and stop it there. What a click does by itself (a button pressed, a colour picker opened)
   still happens. */
export const GARDE_GATE = { on: false, fn: null };

export function init() {
for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "mousedown", "mousemove", "mouseup", "click", "dblclick", "wheel", "keydown", "keyup", "keypress", "contextmenu"])
  addEventListener(type, (e) => { if (!GARDE_GATE.on) return; e.stopImmediatePropagation(); GARDE_GATE.fn?.(e); }, { capture: true, passive: false });
}
