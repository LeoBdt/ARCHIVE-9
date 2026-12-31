import * as T from "three";
import { V } from "../engine/boot.js";
import { S, Vox, add, cam, h2, sh, solid, stone } from "../engine/three-setup.js";
import { SEATS } from "../actors/seats-list.js";
import { player } from "../actors/people.js";
import { mapOpen } from "../camera/views.js";
import { fiche } from "../ui/info-sheet.js";
import { PLACES } from "../ui/map.js";
import { addRules, html } from "../../ui/html.ts";
import { MH, groundAt, inWater, lineDist, mIdx, onTrail } from "./land.js";
import { L_, haloTex, src } from "./lights.js";
import { MORE } from "./more-hook.js";
import { landAt, showBanner } from "./places.js";
import { RL, reliefAt } from "./relief.js";
import { PIXFONT } from "./square.js";
import { posteLamp } from "./stations.js";
import { tipBox } from "./surroundings.js";

/* ---------- places made only to walk to, climb and play in (trials: hippodrome, grand-arbre, labyrinthe, epave, ruines, observatoire) ----------
   They say nothing of the server and count for nothing. What they share is here: the bay each one takes from the mountains, the way that leads
   to it, its sign, its lamps, its name when you arrive, its pin on the map, what E does there and what it keeps on this browser. */

/* --- the bay: a floor level with the kingdom's, and the rock around it stepped back so that it is a hollow, not a well. The range behind stays whole --- */
const LEDGE = [8, 14, 22, 30, 38, 46, 56, 64];
export function bay([x0, z0, x1, z1], inside) {
  const was = new Set(), R = LEDGE.length, H = 4;
  return {
    taken: (x, z) => was.has(mIdx(x, z)),
    carve() {
      const cells = []; for (let x = Math.floor(x0 / H) * H + 2; x < x1; x += H) for (let z = Math.floor(z0 / H) * H + 2; z < z1; z += H) if (inside(x, z)) cells.push([x, z]);
      const best = new Map(); for (const [x, z] of cells) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const k = mIdx(x + i * H, z + j * H), d = Math.round(Math.hypot(i, j)); if (k >= 0 && d <= R && d < (best.get(k)?.[0] ?? 99)) best.set(k, [d, x + i * H, z + j * H]); }
      for (const [k, [d, x, z]] of best) { if (!MH[k]) continue; if (!d) { was.add(k); MH[k] = 0; } else MH[k] = Math.max(4, Math.min(MH[k], LEDGE[d - 1] + 2 * Math.round(h2(x * 0.37, z * 0.61) * 3 - 1.5))); }
    },
  };
}

/* --- one place --- */
// o: { id, name, at: [x, z], r: how near its name shows, box, and the hooks of MORE.lands }. offer(): what E does right here, { text, run } or null. step(dt, near)
const AWAY = 30, busy = () => S.tp || S.st || S.follow || S.intro || mapOpen();
export function outing(o) {
  const L = Object.assign(o, { left: -99, here: false, clock: 0, glow: null, near: null, d: 999 });
  L.line = () => { const q = L.offer && !busy() ? L.offer() : null; return q ? html`<kbd>${q.key ?? "E"}</kbd> ${q.text}` : L.note?.() ?? null; };
  L.tick = (dt) => {
    if (!L.built) return; const p = player.position; L.clock += dt; L.d = Math.hypot(p.x - o.at[0], p.z - o.at[1]);
    const inIt = o.inside ? o.inside(p) : L.d < o.r;
    if (inIt && !busy()) { if (!L.here && L.clock - L.left > AWAY) showBanner("sub", { id: "outing-" + o.id, name: o.name, zone: landAt(p) }, true); L.here = true; L.left = L.clock; } else if (L.here && L.clock - L.left > 3) L.here = false;
    if (L.near) L.near.visible = Math.hypot(cam.position.x - o.at[0], cam.position.z - o.at[1]) < (o.seen ?? 130);
    if (L.glow) { L.glow.visible = L_.lamp > 0.02; L.glow.material.opacity = 0.9 * L_.lamp; }
    L.step?.(dt, L.d < o.r + 50);
  };
  MORE.lands.push(L);
  addEventListener("keydown", (e) => { if (e.repeat || e.key.toLowerCase() !== "e" || !L.offer || busy()) return; const q = L.offer(); if (!q) return; e.stopImmediatePropagation(); q.run(); }, true);
  return L;
}
// it goes up: make(v, far, near) fills three Vox, what gives its outline, what stops nobody and casts no shadow, what is only drawn from near by
export function raise(L, make) {
  L.lamps = []; RL.scope = 0; try {
    const v = new Vox(true), far = new Vox(), near = new Vox(); L.v = v; L.root = new T.Group(); L.root.name = "outing-" + L.id; L.near = new T.Group();
    make(v, far, near); L.root.add(v.build(), far.build(false)); L.near.add(near.build(false)); L.root.add(L.near); add(L.root);
  } finally { RL.scope = null; }
  if (L.lamps.length) { L.glow = new T.Points(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(L.lamps.flat(), 3)), new T.PointsMaterial({ map: haloTex, color: "#ffb45a", size: 4.2, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false })); L.glow.raycast = () => { /* the pointer goes through */ }; L.root.add(L.glow); }
  const pin = [L.name, V(L.at[0], groundAt(...L.at), L.at[1])]; pin.walk = true; PLACES.push(pin); L.built = true;
}

/* --- what they are made of --- */
export const EARTHS = ["#b59c6c", "#a98f60", "#bfa779"];
// a way of beaten earth along a line, on whatever height the land has; not over a trail that is there already
export function way(v, line, w = 1.3) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of line) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const auto = v.auto; v.auto = false;
  for (let x = Math.floor(x0 - 3); x <= x1 + 3; x++) for (let z = Math.floor(z0 - 3); z <= z1 + 3; z++) {
    const a = x + 0.5, b = z + 0.5; if (lineDist(line, a, b) > w + h2(x, z) * 0.35 || onTrail(a, b, -0.2) || inWater(a, b) || groundAt(a, b) !== reliefAt(a, b)) continue;
    v.top(x, reliefAt(a, b) + 0.03, z, 1, 1, EARTHS[Math.floor(h2(z, x) * 3)]);
  }
  v.auto = auto;
}
export const nearWay = (line, w = 2.6) => (x, z) => lineDist(line, x, z) < w;
// a lamp post like the kingdom's: its light, its halo
export function lamp(L, v, x, z, y = reliefAt(x, z)) { posteLamp((...a) => v.box(...a), x, y, z); solid(x, y, z, 0.25, 3.2, 0.25); light(L, x + 0.12, y + 2.9, z + 0.12, 24, 15); }
export function light(L, x, y, z, i = 24, d = 15, col = "#ffb45a", on = "lamp") { const s = src(V(x, y, z), col, i, d, null, on); if (on === "lamp") L.lamps.push([x, y, z]); return s; }
// words painted on a plank, in the game's own letters
export function painted(text, w, h, { ink = "#f3f0e7", bg = "#3a2a18", px = 32 } = {}) {
  const c = document.createElement("canvas"), tex = new T.CanvasTexture(c); c.width = Math.round(w * px); c.height = Math.round(h * px); tex.colorSpace = T.SRGBColorSpace; tex.magFilter = T.NearestFilter; tex.minFilter = T.LinearFilter; tex.generateMipmaps = false;
  const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: tex })); m.raycast = () => { /* the pointer goes through */ };
  const paint = (t) => { const g = c.getContext("2d"), rows = [t].flat(); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle"; let s = Math.floor((c.height / rows.length) * 0.72); g.font = PIXFONT(s); const wide = Math.max(...rows.map((r) => g.measureText(r.toUpperCase()).width)); if (wide > c.width * 0.92) { s = Math.floor((s * c.width * 0.92) / wide); g.font = PIXFONT(s); } rows.forEach((r, i) => g.fillText(r.toUpperCase(), c.width / 2, ((i + 0.55) * c.height) / rows.length)); tex.needsUpdate = true; };
  let now = text; m.userData.say = (t) => { now = t; paint(t); }; paint(text); document.fonts?.load?.(PIXFONT(16)).then(() => paint(now), () => { /* the fallback font stays */ }); return m;
}
// a signpost of its own, one arm turned towards where it leads
export function sign(L, x, z, name, [tx, tz]) {
  const y = reliefAt(x, z), g = new T.Group(), v = new Vox(), a = Math.atan2(tz - z, tx - x);
  L.root.add(((q) => (q.box(x - 0.14, y, z - 0.14, 0.28, 2.3, 0.28, "#4a2f18").box(x - 0.24, y, z - 0.24, 0.48, 0.25, 0.48, "#3a3a44").box(x - 0.2, y + 2.3, z - 0.2, 0.4, 0.12, 0.4, "#3a3a44"), q.build()))(new Vox())); solid(x - 0.14, y, z - 0.14, 0.28, 2.3, 0.28);
  v.box(-0.35, 0, -0.06, 3.35, 0.46, 0.12, "#3a2a18").box(3, 0.08, -0.06, 0.18, 0.3, 0.12, "#3a2a18").box(3.18, 0.16, -0.06, 0.16, 0.14, 0.12, "#3a2a18").box(-0.35, 0.4, -0.075, 3.35, 0.07, 0.15, "#8a6a3a").box(-0.35, -0.01, -0.075, 3.35, 0.07, 0.15, "#8a6a3a");
  g.add(v.build()); for (const f of [1, -1]) { const m = painted(name, 2.8, 0.32); m.position.set(1.56, 0.23, f * 0.068); m.rotation.y = f > 0 ? 0 : Math.PI; g.add(m); }
  g.position.set(x, y + 1.66, z); g.rotation.y = -a; L.root.add(g); RL.scope = 0; tipBox(x - 0.5, y, z - 0.5, 1, 2.4, 1, () => fiche("Par ici", name)); RL.scope = null;
}
export const seat = (x, y, z, yaw, w) => SEATS.push({ x, y, z, yaw, w });
// a wall of courses, with its collision in one piece
export function wall(v, x, y, z, w, h, d, c, stand = true) { const a = v.auto; v.auto = false; stone(v, x, y, z, w, h, d, c); v.auto = a; if (stand) solid(x, y, z, w, h, d); }
export const mix = (list, a, b = 0) => list[Math.floor(h2(a, b) * list.length) % list.length], tone = (c, a, b = 0, k = 0.1) => sh(c, 1 - k + h2(a + 0.7, b - 3.1) * 2 * k);

/* --- what is kept on this browser: best times, what was found --- */
const KEY = "a9-outings"; let book = null;
export function kept(name) { if (!book) { try { book = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { book = {}; } } return (book[name] ??= {}); }
export function keep() { try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* no room: it is kept for this visit */ } }

/* --- the slip of paper at the top of the screen while something is going on (a race, a run) --- */
let slip = null;
export function hud(rows) {
  if (!slip) { if (!rows) return; addRules(`#outing{position:fixed;left:50%;top:16px;transform:translateX(-50%);display:none;gap:22px;padding:9px 20px 8px;background:#f3f0e7;color:#26221d;border:2px solid #16161c;box-shadow:4px 4px 0 #0a0a0d80;font:700 20px/1.15 "Silkscreen",monospace;text-transform:uppercase;white-space:nowrap;pointer-events:none;z-index:6}#outing span{display:block;text-align:center}#outing small{display:block;font:400 11px/1.3 "Silkscreen",monospace;color:#5a2a22}`); slip = document.createElement("div"); slip.id = "outing"; document.body.append(slip); }
  slip.style.display = rows ? "flex" : "none"; if (rows) L_put(rows);
}
const L_put = (rows) => { rows.forEach(([k, t], i) => { let e = slip.children[i]; if (!e) { e = document.createElement("span"); e.append(document.createElement("small"), document.createTextNode("")); slip.append(e); } if (e.firstChild.textContent !== k) e.firstChild.textContent = k; if (e.lastChild.nodeValue !== t) e.lastChild.nodeValue = t; }); while (slip.children.length > rows.length) slip.lastChild.remove(); };
export const seconds = (t) => `${t.toFixed(1).replace(".", ",")} s`;

