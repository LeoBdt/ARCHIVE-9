/* ---------- the keyboard, before anyone else hears it: what is typed in a field is not for the game ----------
   Its listener comes right after the one of the screens that hold every key (ui/wardrobe-gate.js) and before all the others. */
const NOT_TYPED = new Set(["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"]);
const SLIDES = /^(arrow(up|down|left|right)|home|end|pageup|pagedown)$/;

/** The field an event happens in, when you write or choose something there. */
export function fieldOf(e) {
  const el = e.composedPath?.()[0] ?? e.target, name = el?.nodeName;
  return name === "TEXTAREA" || name === "SELECT" || el?.isContentEditable || (name === "INPUT" && !NOT_TYPED.has(el.type)) ? el : null;
}
/** A slider keeps the few keys that move it, the others still play. */
const slides = (e) => { const el = e.composedPath?.()[0] ?? e.target; return el?.nodeName === "INPUT" && (el.type === "range" || el.type === "radio") && SLIDES.test((e.key ?? "").toLowerCase()); };

/** Held, it shows what can be clicked: beside the hand that walks, at the same place on every keyboard, and no browser or system wants it. */
export const SHOW_KEY = "f";

/* --- what is held down: each part of the game says here how it lets go --- */
const LETGO = [];
export const onRelease = (fn) => { LETGO.push(fn); };
export function releaseKeys() { for (const fn of LETGO) fn(); }

/** Keeps a key from the game. Escape leaves the field first; while an accent or a word is being composed it only cancels that. */
export function guardKey(e) {
  const field = fieldOf(e);
  if (!field && !slides(e)) {
    // Alt or Cmd takes the keyboard to the browser or the system, and what is let go meanwhile is never heard: all is let go now
    if (e.key === "Alt" || e.key === "AltGraph" || e.key === "Meta") { if (e.key === "Alt") e.preventDefault(); /* else Windows goes to the browser's menu */ if (e.type === "keydown") releaseKeys(); }
    // Ctrl + S, Cmd + M, Alt + D: theirs, not the game's
    else if (e.type === "keydown" && e.key !== "Control" && (e.metaKey || e.ctrlKey || e.altKey)) e.stopImmediatePropagation();
    return;
  }
  e.stopImmediatePropagation();
  if (field && e.type === "keydown" && e.key === "Escape" && !e.isComposing && e.keyCode !== 229) field.blur();
}

export function init() {
  for (const type of ["keydown", "keyup", "keypress"]) addEventListener(type, guardKey, true);
  // the window left, another tab, a menu open over the page: the key let go there is not heard here
  for (const type of ["blur", "contextmenu"]) addEventListener(type, releaseKeys);
  document.addEventListener("visibilitychange", () => { if (document.hidden) releaseKeys(); });
  // a key held as you enter a field: its release will be heard by the field, not by the game
  addEventListener("focusin", (e) => { if (fieldOf(e)) releaseKeys(); }, true);
}
