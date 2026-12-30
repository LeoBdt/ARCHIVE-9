import { REDUCED, V } from "../engine/boot.js";
import { S, UNIT, add, cam, simT } from "../engine/three-setup.js";
import { player } from "../actors/people.js";
import { burst, salons } from "../data/flows.js";
import { figThing } from "../actors/figures.js";
import { html, put } from "../../ui/html.ts";
import { LAYER, el, onScreen } from "./page.js";

/* ---------- the town, shown while you walk through it ----------
   Between two points of the road the camera goes up behind you, the houses say their channel's name, a letter leaves each and they run past you
   to the eye of the keep. Your legs stay yours: turn round, stop, or go fast, and it comes back down. Only you see it. */
const FROM = 164, TO = 88, MOST = 7, UP = [34, 17], AHEAD = 55; // z where it begins and ends; seconds at most; how far back and how high; what it looks at
const RV = { names: [], letters: [], k: 0, at: null, off: false, sent: false };

/* the channels' names, over their roofs: nearest first, one that would cover another waits */
function names() {
  RV.names = salons().map((b, i) => { const e = el("acc-name"); put(e, html`<b>${b.name}</b>`); LAYER.prepend(e); return { b, e, i, at: V(b.x0 + b.w / 2, (b.h ?? 6) + (b.roofH ?? 3) + 1.4, b.z0 + b.d / 2), on: false }; }).sort((p, q) => q.at.z - p.at.z || Math.abs(p.at.x) - Math.abs(q.at.x));
}
const near = (a, b) => a.x - a.w / 2 < b.x + b.w / 2 + 6 && a.x + a.w / 2 > b.x - b.w / 2 - 6 && a.y - a.h < b.y + 4 && a.y > b.y - b.h - 4;
function namesTick(k) {
  const placed = []; let n = 0;
  for (const q of RV.names) {
    const s = k > 0 ? onScreen(q.at, 30) : null, box = s && { x: s.x, y: s.y, w: q.e.offsetWidth, h: q.e.offsetHeight }, ok = box && n < k * RV.names.length && s.y < innerHeight * 0.84 && s.y > innerHeight * 0.12 && !placed.some((o) => near(box, o));
    if (ok) { placed.push(box); q.e.style.transform = `translate(${Math.round(s.x)}px,${Math.round(s.y)}px) translate(-50%,-100%)`; } n++;
    if (ok !== q.on) { q.on = ok; q.e.classList.toggle("on", !!ok); }
  }
}
/* one leaves each house where someone is, and they run to the keep. Prod: the last messages of the day, from the channels they were written in */
function letters() {
  // from the houses beside you and ahead: they go away from you, over the road
  const z = player.position.z + 4, from = salons().filter((b) => (b.c.hp || b.guests?.length) && b.road.z < z); if (!from.length) return;
  RV.letters = Array.from({ length: 18 }, (_, i) => { const b = from[i % from.length], g = add(figThing(i % 5 === 4 ? "sealed" : "letter")); g.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); g.visible = false;
    return { g, t: -(i * 0.2), side: ((i * 5) % 7) - 3, way: [V(b.door.x, 1.5, b.door.z), V(b.road.x, 5, b.road.z), V(0, 7, b.road.z), V(0, 7, 58), V(0, 9, 30), V(0, 14, 4), V(0, 15.6, -13.4)] }; });
}
function lettersTick(dt) {
  for (const q of RV.letters) {
    q.t += dt * 1.15; const u = Math.max(0, q.t), i = Math.min(q.way.length - 2, Math.floor(u)), k = u - i; q.g.visible = q.t > 0 && u < q.way.length - 1; if (!q.g.visible) { if (q.t > 0 && !q.in) { q.in = true; burst(q.way.at(-1), "#ff4757", 5, 2); } continue; }
    q.g.scale.setScalar(1.7 + 2.3 * RV.k); // big enough to be read as letters from up there
    q.g.position.lerpVectors(q.way[i], q.way[i + 1], k); q.g.position.y += Math.abs(Math.sin(u * 9)) * 0.5; // side by side, not in file: they fan out over the court and close in on the eye
    q.g.position.x += q.side * Math.sin((Math.min(1, u / (q.way.length - 1))) * Math.PI) * 0.9; const d = q.way[i + 1], o = q.way[i]; q.g.rotation.set(0.5, Math.atan2(d.x - o.x, d.z - o.z), 0);
    if (q.g.position.distanceTo(cam.position) < 17) q.g.visible = false; // never across the picture
  }
}
function lettersOff() { for (const q of RV.letters) { q.g.removeFromParent(); q.g.traverse((m) => m.geometry && m.geometry !== UNIT && m.geometry.dispose()); } RV.letters = []; }

const turned = () => Math.abs(Math.atan2(Math.sin(S.yaw), Math.cos(S.yaw))) > 0.8;
/** 0: the usual camera, 1: all the way up. */
export const townView = () => RV.k;
/** `on`: you are on the road with your letter. */
export function townTick(dt, on) {
  const z = player.position.z, here = on && z < FROM && z > TO;
  if (here && RV.at === null) { RV.at = simT; names(); }
  const up = here && !RV.off && simT - RV.at < MOST && !turned() && !S.follow; if (RV.at !== null && !up && RV.k > 0.5) RV.off = true; // once is enough
  RV.k = Math.min(1, Math.max(0, RV.k + (up ? dt / 1.3 : -dt / 1.1))); if (RV.names.length) { namesTick(RV.k > 0.35 ? Math.min(1, (RV.k - 0.35) / 0.5) : 0); if (RV.off && !RV.k) namesOff(); }
  // as they are spoken of; whoever runs sees them too
  if (up && RV.k > 0.7 && z < 142 && !RV.sent) { RV.sent = true; letters(); }
  if (RV.k > 0) S.sign = null; // the name over the nearest door would say a second time what the houses say
  lettersTick(dt);
}
/** The camera's place while it is up. Without motion it stays where it is: the names and the letters are enough. */
export function townCam(pos, look) {
  if (RV.k <= 0 || REDUCED) return; const e = RV.k * RV.k * (3 - 2 * RV.k), p = player.position, x = Math.sin(S.cy), z = Math.cos(S.cy);
  pos.lerp(AT.set(p.x + x * UP[0], p.y + UP[1], p.z + z * UP[0]), e); look.lerp(TOP.set(p.x - x * AHEAD, 2, p.z - z * AHEAD), e);
}
function namesOff() { for (const q of RV.names) q.e.remove(); RV.names = []; }
export function townOff() { lettersOff(); namesOff(); Object.assign(RV, { k: 0, at: null, off: false, sent: false }); }
let AT, TOP;
export function init() { AT = V(0, 0, 0); TOP = V(0, 0, 0); }
