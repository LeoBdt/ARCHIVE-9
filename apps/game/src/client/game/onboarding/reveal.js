import { V } from "../engine/boot.js";
import { keep } from "../world/castle.js";
import { salons } from "../data/flows.js";
import { burst } from "../data/flows.js";
import { figThing } from "../actors/figures.js";
import { UNIT, add } from "../engine/three-setup.js";
import { ARRIVE, ARR_PLAN, arrivalSkip } from "../camera/arrival.js";
import { html, put } from "../../ui/html.ts";
import { TXT } from "./texts.js";
import { LAYER, el, hush, lidsShut, onScreen, say } from "./page.js";

/* ---------- the way in, told: the gate opens on your pass, the houses say their channel's name, the letters run, the eye at the end is ARCHIVE-9 ----------
   It is the arrival's own machine (camera/arrival.js) with a third plan: the gate shorter, then on over the town to the keep. */
// seconds from the start. go: you run in; the climb and the flight are counted from it
const GO = 6.6, TOWN = GO + 2.3, LETTERS = GO + 5.6, EYE = GO + 8.7, DOWN = GO + 11.6;
export const PLAN = { from: 262, stop: 224, speed: 8, run: 11, seen: 246, walk: 0.5, lift: 3.4, open: 5.7, go: GO, top: 0.4, down: 0.9,
  cam: [[0, 1.2, 2, 275.5, 0, 3.5, 252], [2.2, -1.8, 3.2, 257, 0, 5.4, 222], [3.7, -2.8, 2.6, 245, 0, 6.6, 214], [4.8, 2.6, 2.4, 235.5, 0, 6.2, 213], [5.9, 3.2, 2.8, 231.5, 0.5, 4.4, 212], [GO, 0, 3.2, 229, 0, 4.2, 204]],
  rise: [[0.9, 0, 7.5, 226, 0, 6, 196], [1.7, 0, 16.5, 216, 0, 9, 170], [2.5, 0, 25, 206, 0, 8, 120], [3.4, 0, 35, 197, 0, 3, 80], [5.4, 0, 36, 188, 0, 2, 74], [7, 0, 31, 142, 0, 5, 24], [8.6, 0, 25, 74, 0, 13, -14], [9.9, 0, 18.5, 26, 0, 15.7, -14], [11.2, 0, 15.9, -4.5, 0, 15.7, -14]],
  drift: [0, 15.8, -6.2, 0, 15.7, -14] };
/** The three pictures kept when nothing may move: the open gate, the town, the eye. */
export const STILLS = [[[3.2, 2.6, 232, 0, 5, 205], "gate"], [[0, 35, 194, 0, 2, 76], "town"], [[0, 18, 14, 0, 15.6, -14], "eye"]];
const RV = { names: [], letters: [], said: {}, last: 0, shut: false };

/* the channels' names, over their roofs: nearest first, one that would cover another waits */
function names() {
  RV.names = salons().map((b, i) => { const e = el("acc-name"); put(e, html`<b>${b.name}</b>`); LAYER.prepend(e); return { b, e, i, at: V(b.x0 + b.w / 2, (b.h ?? 6) + (b.roofH ?? 3) + 1.4, b.z0 + b.d / 2), on: false }; }).sort((p, q) => q.at.z - p.at.z || Math.abs(p.at.x) - Math.abs(q.at.x));
}
const near = (a, b) => a.x - a.w / 2 < b.x + b.w / 2 + 6 && a.x + a.w / 2 > b.x - b.w / 2 - 6 && a.y - a.h < b.y + 4 && a.y > b.y - b.h - 4;
export function namesTick(k) {
  const placed = []; let n = 0;
  for (const q of RV.names) {
    const s = k > 0 ? onScreen(q.at, 30) : null, box = s && { x: s.x, y: s.y, w: q.e.offsetWidth, h: q.e.offsetHeight }, ok = box && n < k * RV.names.length && s.y < innerHeight * 0.84 && s.y > innerHeight * 0.12 && !placed.some((o) => near(box, o));
    if (ok) { placed.push(box); q.e.style.transform = `translate(${Math.round(s.x)}px,${Math.round(s.y)}px) translate(-50%,-100%)`; } n++;
    if (ok !== q.on) { q.on = ok; q.e.classList.toggle("on", !!ok); }
  }
}
/* the letters of the picture: one leaves each house where someone is, and they run to the keep. Prod: the last messages of the day, from the channels they were written in */
function letters() {
  const from = salons().filter((b) => b.c.hp || b.guests?.length); if (!from.length) return;
  RV.letters = Array.from({ length: 14 }, (_, i) => { const b = from[i % from.length], g = add(figThing(i % 5 === 4 ? "sealed" : "letter")); g.scale.setScalar(2.2); g.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); g.visible = false;
    return { g, t: -(i * 0.22), side: ((i * 5) % 7) - 3, way: [V(b.door.x, 1.5, b.door.z), V(b.road.x, 2, b.road.z), V(0, 2.5, b.road.z), V(0, 2.5, 58), V(0, 5, 30), V(0, 13, 4), V(0, 15.6, -13.4)] }; });
}
function lettersTick(dt) {
  for (const q of RV.letters) {
    q.t += dt * 1.15; const u = Math.max(0, q.t), i = Math.min(q.way.length - 2, Math.floor(u)), k = u - i; q.g.visible = q.t > 0 && u < q.way.length - 1; if (!q.g.visible) { if (q.t > 0 && !q.in) { q.in = true; burst(q.way.at(-1), "#ff4757", 5, 2); } continue; }
    q.g.position.lerpVectors(q.way[i], q.way[i + 1], k); q.g.position.y += Math.abs(Math.sin(u * 9)) * 0.5; // side by side, not in file: they fan out over the court and close in on the eye
    q.g.position.x += q.side * Math.sin((Math.min(1, u / (q.way.length - 1))) * Math.PI) * 0.9; const d = q.way[i + 1], o = q.way[i]; q.g.rotation.set(0.5, Math.atan2(d.x - o.x, d.z - o.z), 0);
  }
}
function lettersOff() { for (const q of RV.letters) { q.g.removeFromParent(); q.g.traverse((m) => m.geometry && m.geometry !== UNIT && m.geometry.dispose()); } RV.letters = []; }

export function revealStart() { Object.assign(RV, { said: {}, shut: false }); lettersOff(); for (const q of RV.names) q.e.remove(); names(); ARR_PLAN.welcome = PLAN; }
export function revealTick(dt) {
  const t = ARRIVE.t, once = (key, at, fn) => { if (t >= at && !RV.said[key]) { RV.said[key] = true; fn(); } };
  once("gate", 2.9, () => say(TXT.gate)); once("hush", GO + 0.6, hush); once("town", TOWN, () => say(TXT.town)); once("letters", LETTERS, () => { say(TXT.letters); }); once("go", LETTERS - 1.2, letters); once("eye", EYE, () => say(TXT.eye));
  namesTick(t < TOWN - 0.2 ? 0 : t < EYE - 0.2 ? Math.min(1, (t - TOWN + 0.2) / 1.6) : 0); lettersTick(dt);
  // the eyelids: shut on the eye as the camera reaches it, the picture changes behind them (landed() opens them)
  once("lids", DOWN - 0.6, () => { lidsShut(true, 260); keep.readAt = 0; }); once("cut", DOWN + 0.1, arrivalSkip);
}
export function revealEnd() { lettersOff(); for (const q of RV.names) q.e.remove(); RV.names = []; hush(); }
/** A still of the three, for whoever asked for less motion: what is said and shown over it. */
export function still(kind) { say(TXT[kind]); namesTick(kind === "town" ? 1 : 0); }
export { names as stillNames };
