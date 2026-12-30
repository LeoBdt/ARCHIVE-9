import { tmp } from "../engine/labels.js";
import { UI2 } from "./state.js";

/* The names over things: on whole pixels, so their letters stay sharp while you walk. */
const HALF = CSS.supports("width", "round(1.5px, 1px)") ? "round(-50%, 1px)" : "-50%";
UI2.label = (l) => {
  const x = Math.round(((tmp.x + 1) / 2) * innerWidth), y = Math.round(((1 - tmp.y) / 2) * innerHeight), t = `translate(calc(${x}px + ${HALF}),calc(${y}px - 100%))`;
  if (l.at2 !== t) l.el.style.transform = l.at2 = t;
};
