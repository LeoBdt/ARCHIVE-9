// The loading screen's picture, on a thread of its own: the page's thread builds the world in pieces of up to a second and more, this one goes on.
import { Show } from "./show.js";
let show = null, live = false;
const next = globalThis.requestAnimationFrame ? (f) => requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
function run(now) { live = false; if (!show) return; if (show.frame(now)) { show = null; postMessage("gone"); close(); return; } if (first) { first = false; postMessage("first"); } if (!show.still || show.left !== null) ask(); }
const ask = () => { if (!live) { live = true; next(run); } };
let first = true;
addEventListener("message", ({ data: m }) => { if (m.k === "start") show = new Show(m.canvas, m); else show?.tell(m); ask(); });
