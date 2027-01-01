import { tmp } from "../engine/labels.js";

/* The names over things: on whole pixels, so their letters stay sharp while you walk. */
const half = () => (CSS.supports("width", "round(1.5px, 1px)") ? "round(-50%, 1px)" : "-50%");
let HALF;
export function placeLabel(l) {
  HALF ??= half();
  const x = Math.round(((tmp.x + 1) / 2) * innerWidth), y = Math.round(((1 - tmp.y) / 2) * innerHeight), t = `translate(calc(${x}px + ${HALF}),calc(${y}px - 100%))`;
  if (l.at2 !== t) l.el.style.transform = l.at2 = t;
}
