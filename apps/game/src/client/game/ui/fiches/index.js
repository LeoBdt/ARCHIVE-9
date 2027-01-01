import "../../../style-fiches.css";
import { startA9 } from "./throne.js";
import { startTombs } from "./tombs.js";
import { startOrders } from "./orders.js";

/* The cards that take more than words: a removed fragment, ARCHIVE-9 on its throne, the table of orders and its counters.
   Run on a finished world: it only gives its things other words, and puts the counters on the table. */
export function init() {
  startTombs();
  startA9();
  startOrders();
}
