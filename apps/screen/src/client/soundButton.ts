// The sound button, over the canvas: there when the browser holds the sound back, or when the mouse moves.
import { blocked, soundWanted, toggleSound, unlock } from "./player.ts";

const STYLE = [
  "position:fixed",
  "right:16px",
  "bottom:16px",
  "padding:8px 12px",
  "font:12px/1 ui-monospace,monospace",
  "letter-spacing:.08em",
  "color:#e9e9ee",
  "background:#0e0e12",
  "border:2px solid #ff4d5e",
  "border-radius:0",
  "cursor:pointer",
  "transition:opacity .3s",
  "z-index:2",
].join(";");

export function soundButton(): void {
  const b = document.createElement("button");
  b.type = "button";
  b.style.cssText = STYLE;
  document.body.append(b);
  let until = 0;
  const label = () => {
    const off = !soundWanted() || blocked();
    b.textContent = off ? "ACTIVER LE SON" : "COUPER LE SON";
    b.setAttribute("aria-pressed", String(!off));
    const show = blocked() || Date.now() < until;
    b.style.opacity = show ? "1" : "0";
    b.style.pointerEvents = show ? "auto" : "none";
  };
  b.addEventListener("click", () => {
    if (soundWanted() && blocked()) void unlock().then(label);
    else toggleSound();
    until = Date.now() + 3000;
    label();
  });
  window.addEventListener("pointermove", () => {
    until = Date.now() + 3000;
    label();
  });
  // Any click on the page counts as the gesture the browser waits for.
  window.addEventListener("pointerdown", () => void unlock().then(label));
  window.setInterval(label, 500);
  label();
}
