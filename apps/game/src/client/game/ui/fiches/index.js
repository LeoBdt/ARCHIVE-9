import "../../../style-fiches.css";
import { startA9 } from "./throne.js";
import { startTombs } from "./tombs.js";
import { startOrders } from "./orders.js";

/* Reworked cards (a trial: trial/trials/fiches.ts): a removed fragment, ARCHIVE-9 on its throne, the table of orders and its counters.
   Run on a finished world: it only gives its things other words, and puts the counters on the table. */
export function init() {
  document.documentElement.classList.add("fiches");
  startTombs();
  startA9();
  startOrders();
}
