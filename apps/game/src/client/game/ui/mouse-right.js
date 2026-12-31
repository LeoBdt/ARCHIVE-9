import { S, cv } from "../engine/three-setup.js";
import { fieldOf } from "../engine/keys.js";
import { drag } from "../camera/views.js";
import { GESTURES } from "./info-sheet.js";

/* ---------- the mouse stays free: the view turns while the right button is down (a trial: trial/trials/souris.ts) ----------
   No capture, so no message from the browser. The left button only points and clicks. A finger still drags the view.
   camera/views.js turns by the steps of `drag`: they are taken away from it, before it hears of them, when the right button isn't down. */
const RIGHT = 2; // in `buttons`
const STILL = 6; // px: past that a press is no click any more (camera/views.js, the same)
const P = { turning: false, turned: false };
// Ctrl and a click is a Mac's right click
const isRight = (e) => (e.buttons & RIGHT) !== 0 || (e.ctrlKey && (e.buttons & 1) !== 0);

export function init() {
  GESTURES.set("Glisser", "Clic droit");
  const before = (type, on) => addEventListener(type, (e) => { if (e.pointerType === "mouse" && e.target === cv) on(e); }, true);
  const after = (type) => cv.addEventListener(type, (e) => { if (e.pointerType === "mouse") cursor(); });
  before("pointerdown", (e) => { P.turning = P.turned = isRight(e); });
  before("pointermove", (e) => {
    P.turning = isRight(e); P.turned ||= P.turning; if (!drag || P.turning) return;
    drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY;
  });
  // a right press opens nothing, even one that didn't move
  before("pointerup", () => { if (drag && P.turned) drag.moved = STILL + 1; P.turning = P.turned = false; });
  const cursor = () => { if (P.turning) cv.style.cursor = "grabbing"; else if (/grab/.test(cv.style.cursor)) cv.style.cursor = "default"; };
  for (const type of ["pointerdown", "pointermove", "pointerup"]) after(type);
  cv.style.cursor = "default";
  // no menu over the game; a field you write in keeps its own
  addEventListener("contextmenu", (e) => { if (!fieldOf(e)) e.preventDefault(); });
  // the button let go out of the window, or the window left: nothing keeps turning
  addEventListener("blur", () => { P.turning = P.turned = false; if (S.st || !drag) return; drag.moved = STILL + 1; });
}
