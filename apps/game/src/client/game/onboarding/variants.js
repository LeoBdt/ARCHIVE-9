import { REDUCED, T, V } from "../engine/boot.js";
import { S, add, dispose, simT } from "../engine/three-setup.js";
import { ARRIVE, passDraw, setGate } from "../camera/arrival.js";
import { mapOpen } from "../camera/views.js";
import { player } from "../actors/people.js";
import { figThing, figUnit, figVox } from "../actors/figures.js";
import { floorAt } from "../actors/physics.js";
import { burst, salons } from "../data/flows.js";
import { FX_GOLD, FX_SMOKE, FX_TX, fxDust, fxPut, fxRnd } from "../emotes/particles.js";
import { annBusy, cineEnd, cineStart } from "../ui/announce-queue.js";
import { html, put } from "../../ui/html.ts";
import { TXT } from "./texts.js";
import { LAYER, ask, asked, el, hudShow, hush, letterOf, onScreen, say, unask } from "./page.js";
import { MAIN, length, nearest, pointAt } from "./route.ts";

/* ---------- three other ways in, to compare with the told one (index.js, « a ») ----------
   b: nobody speaks. You have your legs at once, outside; the road itself carries the keys, cut in its stones, each where it is of use.
   c: ARCHIVE-1, who keeps the gate, walks you to the keep. It waits when you stop, and leaves you be when you go elsewhere.
   d: you arrive as every message does: a letter among the letters, a few seconds, and you unfold before the keep.
   from: where you stand at first (z), facing the gate. start(api), tick(dt, api) while the way lasts, draw(dt) every frame, stop() when it is left.
   api.arrived(): the end of the way. api.skip(): on your own. Only you see what they put in the world: the others see someone walk in. */
const GATE_Z = 214, KEEP = V(0, 0, -5), me = () => ({ x: player.position.x, y: player.position.y + 1.2, z: player.position.z });
const ghost = (g) => { g.traverse((m) => (m.raycast = () => { /* the pointer goes through */ })); return add(g); };
const ease = (now, want, speed, dt) => now + (want - now) * (REDUCED ? 1 : 1 - Math.exp(-dt * speed));

/* the gate, for someone who walks up to it: open while you are near and outside, shut again once you are well in */
export const DOOR = { want: 0, k: 0 };
export function door(dt) {
  const z = player.position.z, was = DOOR.k; if (z > GATE_Z && z < 240) DOOR.want = 1; else if (z < 192) DOOR.want = 0;
  DOOR.k = Math.min(1, Math.max(0, DOOR.k + (DOOR.want ? dt / 1.9 : -dt / 1.4))); if (was !== DOOR.k) doorAt(DOOR.k);
}
export function doorAt(k) { DOOR.k = k; ARRIVE.port = Math.min(1, k * 1.6); setGate(Math.max(0, (k * 1.6 - 0.6))); passDraw(); }

/* ---------- b: the keys are in the stones ---------- */
const GLYPH = {
  Z: ["11111", "00010", "00100", "01000", "11111"], Q: ["01110", "10001", "10101", "10010", "01101"], S: ["01111", "10000", "01110", "00001", "11110"], D: ["11110", "10001", "10001", "10001", "11110"],
  W: ["10001", "10001", "10101", "11011", "10001"], A: ["01110", "10001", "11111", "10001", "10001"], M: ["10001", "11011", "10101", "10001", "10001"], J: ["00111", "00001", "00001", "10001", "01110"],
  "^": ["00100", "01110", "11011", "10001"],
  // a mouse, its left button down, an arrow on each side
  "@": ["0000011100000", "0010110101000", "0110110101100", "1110111101110", "0110100101100", "0010100101000", "0000111100000"],
};
const PX = 0.2, W = { tiles: [], walked: 0, last: null, yaw: 0 };
/** A key cut in the road: a slab, its letters in pale stone. x, z: its middle. keys: what puts it down. */
function tile(id, word, x, z, keys = []) {
  const g = new T.Group(), slab = figVox(), ink = figVox(), rows = [...word].map((c) => GLYPH[c]).filter(Boolean), h = Math.max(...rows.map((r) => r.length)), w = rows.reduce((n, r) => n + r[0].length + 1, -1), bw = (w + 3) * PX, bh = (h + 3) * PX;
  slab.box(-bw / 2, 0, -bh / 2, bw, 0.1, bh, "#5a3a1e").box(-bw / 2 + 0.1, 0.1, -bh / 2 + 0.1, bw - 0.2, 0.05, bh - 0.2, "#26221d");
  let at = 0; for (const r of rows) { for (const [y, row] of r.entries()) for (const [i, c] of [...row].entries()) if (c === "1") ink.box((at + i - w / 2) * PX, 0.15, (y - h / 2) * PX, PX, 0.03, PX, "#fff3dc", true); at += r[0].length + 1; }
  g.add(slab.build(false), ink.build(false)); g.position.set(x, 0, z); ghost(g); W.tiles.push({ id, g, keys, y: floorAt(x, z, 1) + 0.02, down: 0, out: false, k: 0 });
}
const known = (id) => { for (const q of W.tiles) if (q.id === id && !q.out) { q.out = true; const p = q.g.position; fxDust(p.x, p.y + 0.3, p.z, 8, 1.4, FX_GOLD, FX_SMOKE, FX_TX); } };
const pressed = (e, down) => { const k = e.key.toUpperCase(); for (const q of W.tiles) if (q.keys.includes(k)) q.down = down; };
export const WORLD = {
  from: 243,
  start() {
    for (const q of W.tiles) dispose(q.g); Object.assign(W, { tiles: [], walked: 0, last: null, yaw: S.yaw }); doorAt(0); DOOR.want = 0; const z = WORLD.from - 5.2;
    for (const [code, x, dz] of [["KeyW", 0, -1.75], ["KeyA", -1.75, 0], ["KeyS", 0, 0], ["KeyD", 1.75, 0]]) tile("walk", letterOf(code), x, z + dz, [letterOf(code)]);
    tile("turn", "@", 0, 226); tile("run", "MAJ", 0, 188, ["SHIFT"]); tile("run", "^", 0, 185.4); tile("run", "^", 0, 183.7); tile("map", "M", 0, 128, ["M"]);
    if (!W.on) { W.on = true; addEventListener("keydown", (e) => pressed(e, 1)); addEventListener("keyup", (e) => pressed(e, 0)); }
  },
  stop() { for (const q of W.tiles) q.out = true; },
  tick(dt, api) {
    door(dt); const p = player.position; if (W.last) W.walked += Math.hypot(p.x - W.last.x, p.z - W.last.z); W.last = { x: p.x, z: p.z };
    if (W.walked > 7) { known("walk"); api.learn("walk"); } if (Math.abs(S.yaw - W.yaw) > 0.6 && p.z < 236) known("turn"); if (S.keys.has("shift") && p.z < 200) known("run"); if (mapOpen()) { known("map"); hudShow("map"); }
    if (p.z < 200 && nearest(MAIN, [p.x, p.z]).off > 16) return api.skip(); // off the road, on your own: the game's bars are back
    if (p.distanceTo(KEEP) < 8) { WORLD.stop(); api.arrived(TXT.b.here); }
  },
  // up out of the road as you come, down under your key, gone once known. SOUND: stone on stone
  draw(dt) {
    for (const q of W.tiles) { const p = q.g.position, near = Math.hypot(p.x - player.position.x, p.z - player.position.z) < 34; q.k = ease(q.k, q.out || !near ? 0 : 1, 7, dt); p.y = q.y - 0.34 * (1 - q.k) - 0.09 * q.down; q.g.visible = q.k > 0.02; }
    if (W.tiles.length && W.tiles.every((q) => q.out && q.k < 0.02)) { for (const q of W.tiles) dispose(q.g); W.tiles = []; }
  },
};

/* ---------- c: ARCHIVE-1 walks you there ---------- */
const WAY = [[0, 236], ...MAIN], END = length(WAY) - 3, G = { g: null, box: null };
function tell(key, text, s = 5) {
  if (G.said.has(key)) return; G.said.add(key); Object.assign(G, { at: simT, until: simT + s }); put(G.box.querySelector("p"), html`${text}`);
  G.box.querySelector("button").hidden = G.said.size > 2; // said with its first two lines; after that, walking off is enough
  G.box.classList.remove("new"); void G.box.offsetWidth; G.box.classList.add("on", "new"); // SOUND: ARCHIVE-1's own two notes
}
/* it says its last line and goes back to its gate */
function bye(text) { if (!G.g || G.leaving) return; if (asked() === "walk") unask(); tell("bye", text, 4.5); G.leaving = simT + 4.5; }
export const GUIDE = {
  from: 232,
  start(api) {
    if (G.g) dispose(G.g); G.box?.remove(); doorAt(0); DOOR.want = 0;
    Object.assign(G, { g: ghost(figUnit(1, 0.115)), box: el("acc-bub"), along: Math.max(8.5, nearest(WAY, [player.position.x, player.position.z]).along + 5), v: 0, said: new Set(), far: 0, leaving: 0, walked: 0, last: null, turn: 0, y: 0, at: simT, until: 0 });
    put(G.box, html`<b>${TXT.c.name}</b><p></p><button type="button" class="acc-lk">${TXT.c.alone}</button>`); G.box.querySelector("button").onclick = () => { bye(TXT.c.bye); api.skip(); };
    LAYER.append(G.box); tell("hello", TXT.c.hello, 99);
  },
  stop() { bye(TXT.c.bye); },
  tick(dt, api) {
    door(dt); const p = player.position, near = nearest(WAY, [p.x, p.z]), gap = G.along - near.along; if (G.last) G.walked += Math.hypot(p.x - G.last.x, p.z - G.last.z); G.last = { x: p.x, z: p.z };
    // five metres ahead of you, at your pace. You stop: it stops and turns to you. The gate has to be open for it too
    const top = S.keys.has("shift") ? 19 : 9, free = DOOR.k > 0.8 || G.along < 14 || p.z < GATE_Z, go = gap < 6.5 && G.walked > 0.4 && G.along < END && free;
    G.v = ease(G.v, go ? Math.min(top, 3 + (6.5 - gap) * 4) : 0, 9, dt); G.along = Math.min(END, G.along + G.v * dt);
    if (G.walked < 3) { if (simT - G.at > 1.2 && asked() !== "walk") ask("walk", TXT.k.walk, me); return; }
    if (asked() === "walk") { api.learn("walk"); tell("follow", TXT.c.follow); }
    if (simT > G.until - 1) {
      const b = salons().find((h) => (h.guests ?? []).length && Math.hypot(h.door.x - p.x, h.door.z - p.z) < 18);
      if (p.z < 203 && !G.said.has("town")) tell("town", TXT.c.town); else if (b && p.z < 190 && !G.said.has("house")) tell("house", TXT.house(b.name, b.guests)); else if (p.z < 120 && p.z > 64 && !G.said.has("letters")) tell("letters", TXT.c.letters); else if (p.z < 64) tell("bridge", TXT.c.bridge);
    }
    // gone your own way: that is allowed, and said once
    G.far = near.off > 14 || Math.abs(gap) > 30 ? G.far + dt : 0; if (G.far > 4) { bye(TXT.c.free); return api.skip(); }
    if (p.distanceTo(KEEP) < 7.5) { bye(TXT.c.there); api.arrived(null, 4.6); }
  },
  draw(dt) {
    const u = G.g; if (!u) return; const { spot, heading } = pointAt(WAY, G.along); u.position.x = spot[0] + 0.9; u.position.z = spot[1]; G.y = ease(G.y, floorAt(u.position.x, u.position.z, G.y + 1), 12, dt); u.position.y = G.y + 0.35 + (REDUCED ? 0 : Math.sin(simT * 2.4) * 0.07);
    // it looks where it goes, and at you when it speaks or waits
    const ahead = G.v > 2.5 && simT - G.at > 1.8, want = ahead ? heading : Math.atan2(player.position.x - u.position.x, player.position.z - u.position.z); G.turn += Math.atan2(Math.sin(want - G.turn), Math.cos(want - G.turn)) * (REDUCED ? 1 : 1 - Math.exp(-dt * 7)); u.rotation.y = G.turn; u.rotation.x = ahead && !REDUCED ? 0.13 : 0;
    if (G.leaving && simT > G.leaving) { const k = Math.min(1, (simT - G.leaving) / 0.5); u.scale.setScalar(1 - k); if (k >= 1) { const p = u.position; fxDust(p.x, p.y + 0.8, p.z, 14, 2, FX_SMOKE, FX_SMOKE, FX_TX); dispose(u); G.g = null; G.box.remove(); return; } }
    if (simT > G.until) G.box.classList.remove("on");
    const s = onScreen({ x: u.position.x, y: u.position.y + 2.3, z: u.position.z }); G.box.classList.toggle("away", !s); if (!s) return;
    const w = G.box.offsetWidth, h = G.box.offsetHeight, x = Math.min(innerWidth - w / 2 - 12, Math.max(w / 2 + 12, s.x)), y = Math.max(h + (annBusy() ? 235 : 76), s.y); // under a land's banner when there is one
    G.box.style.transform = `translate(${Math.round(x - w / 2)}px,${Math.round(y - h)}px)`; G.box.style.setProperty("--tip", `${Math.round(s.x - x)}px`);
  },
};

/* ---------- d: a letter among the letters ---------- */
const PATH = [[0, 15, 276], [0, 6, 250], [0, 2.6, 228], [0, 2.8, 208], [0, 2, 186], [0, 1.8, 150], [0, 1.9, 104], [0, 2.4, 62], [0, 2.6, 40], [0.4, 3.4, 20], [0.3, 2.6, 6], [0, 1.6, -1.5]];
const TIME = 7.4, F = { show: null, curve: null };
/* where the letter is after u of its time: off slowly, fast through the town, slow again before the keep */
const pace = (u) => { const a = 0.14, b = 0.24, v = 1 / (1 - a / 2 - b / 2); return u < a ? (v * u * u) / (2 * a) : u < 1 - b ? v * (u - a / 2) : 1 - (v * (1 - u) ** 2) / (2 * b); };
export const FLIGHT = {
  from: null,
  start(api) {
    const curve = (F.curve ??= new T.CatmullRomCurve3(PATH.map((p) => V(...p)), false, "centripetal")), q = V(0, 0, 0), ahead = V(0, 0, 0);
    // yours in the middle, eight others around it: they go in by the eye, you stop at its foot
    const letters = Array.from({ length: 9 }, (_, i) => { const g = ghost(figThing(i % 4 === 3 ? "sealed" : "letter")), s = i % 2 ? -1 : 1; g.scale.setScalar(i ? 1.6 : 2.1); return { g, lag: i ? (i % 2 ? -0.012 : 0.016) * Math.ceil(i / 2) : 0, x: i ? s * (1.4 + (i % 3) * 0.6) : 0, y: i ? ((i * 7) % 5) * 0.3 - 0.3 : 0 }; });
    player.position.set(0, 0, -1.5); player.rotation.y = 0; player.visible = false; doorAt(1); let t0 = null, last = 0, said = 0, over = false;
    const end = () => { if (over) return; over = true; for (const l of letters) dispose(l.g); player.visible = true; doorAt(0); const p = player.position; burst(V(p.x, 1.6, p.z), "#ff4757", 16, 4); fxDust(p.x, 0.4, p.z, 22, 3, FX_GOLD, FX_SMOKE, FX_TX); hush(); cineEnd(show); api.landed(); }; // SOUND: wax that breaks, paper that opens
    const show = { word: "passer", skip: end, cam(pos, look) {
      const t = simT - (t0 ??= simT), k = REDUCED ? 0.55 : pace(Math.min(1, t / TIME)), dt = Math.min(0.1, t - last); last = t;
      for (const l of letters) { const v = Math.min(1, Math.max(0, k + l.lag)), up = l.x ? Math.max(0, v - 0.88) / 0.12 : 0; curve.getPointAt(v, l.g.position); l.g.position.x += l.x * (1 - up); l.g.position.y += l.y + Math.sin(t * 5 + l.x * 4) * 0.12 + up * up * 12; l.g.position.z -= up * 9; l.g.rotation.set(0.75, Math.PI + Math.sin(t * 2.3 + l.x) * 0.22, Math.sin(t * 3 + l.x * 3) * 0.2); l.g.visible = !l.x || up < 0.98; }
      q.copy(letters[0].g.position); if (!REDUCED && dt) fxPut(q.x + fxRnd(0.3), q.y, q.z + 0.4, fxRnd(0.3), 0.2, 2, FX_GOLD, FX_SMOKE, FX_TX * 1.4, 0.6);
      curve.getPointAt(Math.min(1, k + 0.05), ahead); pos.set(q.x * 0.6, q.y + 1.5, q.z + 5.4); look.set(ahead.x, ahead.y - 0.5 + 6.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, (k - 0.78) / 0.2))), Math.min(q.z - 4, ahead.z - 3)); // the eye of the keep on the way, then back to you
      if (said === 0 && t > 0.9) { said = 1; say(TXT.d.one); } else if (said === 1 && t > (REDUCED ? 3 : 4.3)) { said = 2; say(TXT.d.two); }
      if (t > (REDUCED ? 5.5 : TIME)) end();
    } };
    F.show = show; cineStart(show);
  },
  stop() { F.show?.skip(); }, tick() { /* the show does it */ }, draw() { /* the same */ },
};
export const WAYS = { b: WORLD, c: GUIDE, d: FLIGHT };
