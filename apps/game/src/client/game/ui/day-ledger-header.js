import { keep } from "../world/castle.js";



export function init() {
/* ---------- the day's register: a bare head, the title then the count and its word on the same line; no portrait, no keeper, no room (Léo, 28/12) ---------- */
{
  const fill1 = keep.ledger.fill; keep.ledger.fill = (el) => { fill1(el); el.querySelector(".ph")?.classList.add("c3nu"); };
}
}
