import { pnAccess, pnHook } from "./panel.js";



export function init() {
/* ---------- the admin panel, last: every section is registered, the access is known ---------- */
pnAccess(); pnHook();
}
