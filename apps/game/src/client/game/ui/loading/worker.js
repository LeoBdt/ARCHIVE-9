// The loading screen's picture, on a thread of its own: the page's thread builds the world in pieces of up to a second and more, this one goes on.
import { Show } from "./show.js";
import { pen } from "./pixels.js";
let show = null, live = false; const early = []; // what was said before it could listen
const next = globalThis.requestAnimationFrame ? (f) => requestAnimationFrame(f) : (f) => setTimeout(() => f(performance.now()), 16);
function run(now) { live = false; if (!show) return; if (show.left === null && now - drawn < 30) return ask(); drawn = now; if (show.frame(now)) { show = null; postMessage("gone"); close(); return; } if (!show.still || show.left !== null) ask(); }
const ask = () => { if (!live) { live = true; next(run); } };
let drawn = -1e9; // 30 pictures a second are enough while it works beside the build; as many as the display has on the way out
// One dot, at once: the page has to take in the canvas's first picture itself, later ones reach the screen without it. Painting the robot first (60 ms) came after the build had taken the page's thread, and nothing showed for a second.
function start(m) {
  const c = pen(m.canvas); m.canvas.width = m.L.W; m.canvas.height = m.L.H; c.fillStyle = "#0a0a0d"; c.fillRect(0, 0, 1, 1);
  next(() => setTimeout(() => { show = new Show(m.canvas, m); for (const e of early) show.tell(e); ask(); }, 0));
}
addEventListener("message", ({ data: m }) => { if (m.k === "start") start(m); else if (show) { show.tell(m); ask(); } else early.push(m); });
