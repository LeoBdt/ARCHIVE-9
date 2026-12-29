import { REDUCED, V, short } from "../engine/boot.js";
import { CH, VOICE } from "../data/server-data.js";
import { HASH, S, SPILL, Vox, add, dispose, dyn, hv, scene, sh, simT } from "../engine/three-setup.js";
import { feed, rollEl } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { TENTS } from "./square-paving.js";
import { drawEmblem, emblemCells } from "../engine/emoji-emblem.js";
import { buildings, outdoor, smokers } from "./buildings.js";
import { OUT_ST } from "./castle.js";
import { joinVoice } from "./square.js";
import { SETTINGS } from "./chronicles-crypt.js";
import { MEMBERS } from "../actors/member-looks.js";
import { after } from "../actors/people.js";
import { SALONS, placeAll, tentFolk } from "../actors/villagers.js";
import { burst, newMessage, writersOf } from "../data/flows.js";
import { follow } from "../camera/views.js";
import { SUBS, locate } from "./places.js";
import { PLACES } from "../ui/map.js";
import { lgAdd, lgAffair, lgStep } from "../ui/day-ledger.js";
import { orbMeshes, puff } from "../engine/loop.js";

/* ---------- the life of a channel's house: built, renamed, shut, opened again ---------- */
// Everything comes from the settings and the channel directory; each event is one line on the till roll and one in the day's ledger.
//   built   a channel starts being listened to: its place is taken at once (23-town.js) and stays a building site while its history is caught up
//           (prod: channel_directory.listened_at set, the catch-up not over), then the house stands. Here the catch-up lasts CATCHUP_S.
//   renamed only the emblem over the door is repainted, and the name everywhere it is written. Same place, same colours (the id has not moved).
//   shut    no longer listened to, or deleted on Discord: shutters closed, no light, no smoke. The house and its messages stay, you may still go in.
//   opened  listened to again: the shutters open.
// prod: a journal entry (kind setting) per event, written where the setting or the Discord event is handled; the game only plays it.
const CATCHUP_S = 25, PAINT_S = 1.2, LIFE = { log: [] };
function lifeSay(b, what) {
  feed(what); const at = Date.now(); lgAdd(lgAffair({ at, kind: "setting", what, source: "Salons écoutés", steps: [lgStep("setting", at, what)], calls: [] }));
  LIFE.log.push([+simT.toFixed(1), what]); document.body.dataset.life = JSON.stringify({ log: LIFE.log, id: b.c.id, name: b.name, place: PLACES.find((p) => p[2] === b)?.[0], sub: SUBS.find((s) => s.b === b)?.id, roof: b.roofC, shut: !!b.c.shut, lit: b.litN, site: !!b.c.site });
}
// the pieces of a house that are not in its group: its yard, its furniture, its chart, its flag, the tower's orb, the door leaf
const houseBits = (b) => [b.group, b.inside, b.yardG, b.board?.m, b.flag?.parent?.parent, b.leaf?.g, orbMeshes.find((m) => Math.hypot(m.position.x - b.mid.x, m.position.z - b.mid.z) < 2)].filter(Boolean);

/* --- the building site --- */
function siteStart(b) {
  const v = new Vox(), { x0, z0, w, d, h } = b, H = Math.min(h, 7), wood = "#8a6a3a", dark = "#6b4527", wall = "#cfc3a4"; b.closed = true;
  // walls half up, each side a little higher than the last; the frame of what is to come; a scaffold with two decks and a ladder on the street side
  [[x0, z0, w, 1, 2.6], [x0, z0 + d - 1, w, 1, 1], [x0, z0 + 1, 1, d - 2, 1.8], [x0 + w - 1, z0 + 1, 1, d - 2, 2.2]].forEach(([x, z, a, c, t]) => v.box(x, 0, z, a, t, c, wall).box(x, t, z, a, 0.12, c, "#b8ae96"));
  for (const [x, z] of [[x0, z0], [x0 + w - 0.4, z0], [x0, z0 + d - 0.4], [x0 + w - 0.4, z0 + d - 0.4]]) v.box(x, 0, z, 0.4, H, 0.4, dark); v.box(x0, H - 0.4, z0, w, 0.4, 0.4, dark).box(x0, H - 0.4, z0 + d - 0.4, w, 0.4, 0.4, dark).box(x0, H - 0.4, z0, 0.4, 0.4, d, dark);
  const o = b.side === "s" ? 1 : -1, zf = o > 0 ? z0 + d + 0.3 : z0 - 1.5; for (let k = 0; k <= 4; k++) for (const z of [zf, zf + 1.04]) v.box(x0 + (k * (w - 0.16)) / 4, 0, z, 0.16, H + 0.6, 0.16, wood);
  for (const y of [2.4, 4.8]) if (y < H) v.box(x0 - 0.2, y, zf, w + 0.4, 0.12, 1.2, "#a8864a").box(x0 - 0.2, y + 0.9, o > 0 ? zf + 1.06 : zf, w + 0.4, 0.1, 0.1, wood);
  for (const dx of [0, 0.7]) v.box(x0 + 2 + dx, 0, zf + (o > 0 ? 1.24 : -0.14), 0.1, 5.4, 0.1, dark); for (let y = 0.4; y < 5.3; y += 0.45) v.box(x0 + 2, y, zf + (o > 0 ? 1.24 : -0.14), 0.8, 0.07, 0.1, dark);
  // materials in the middle, and a flag of cloth on the frame
  for (let k = 0; k < 3; k++) v.box(x0 + 2.4, k * 0.35, z0 + 3 + k * 0.1, 3.4 - k * 0.4, 0.35, 1.6 - k * 0.2, k % 2 ? "#6b4527" : "#8a6a3a"); v.box(x0 + w - 4.6, 0, z0 + 3, 1.6, 0.9, 1.6, "#b0a68e").box(x0 + w - 0.3, H, z0 + 0.1, 0.12, 1.6, 0.12, dark).box(x0 + w - 0.2, H + 0.9, z0 + 0.12, 1.2, 0.6, 0.08, "#d9b84a");
  b.siteG = add(v.build()); b.hidden = houseBits(b); for (const m of b.hidden) m.visible = false;
  // the way in is boarded up while it lasts
  b.siteQ = [b.mid.x - 2, 0, o > 0 ? z0 + d - 1 : z0, b.mid.x + 2, 3, o > 0 ? z0 + d : z0 + 1]; dyn.push(b.siteQ);
}
function siteEnd(b) {
  dispose(b.siteG); dyn.splice(dyn.indexOf(b.siteQ), 1); for (const m of b.hidden) m.visible = true; b.closed = false; b.c.site = false;
  if (!REDUCED) for (let k = 0; k < 14; k++) puff(V(b.x0 + Math.random() * b.w, 0.4 + Math.random() * 3, b.side === "s" ? b.z0 + b.d + 0.8 : b.z0 - 0.8), "#d9cfb6", 0.9); snd("chop", b.door, 0.8);
}

/* --- the shutters --- */
// the patches of window light on the ground around this house (one mesh for the whole town, 82-lights.js): out, or back
function spillSet(b, on) {
  const m = scene.children.find((o) => o.isMesh && o.material === SPILL && o.userData.key === "spill"); if (!m) return; const p = m.geometry.attributes.position, c = m.geometry.attributes.color, full = (m.userData.full ??= c.array.slice());
  const off = (q, x, z) => Math.hypot(Math.max(q.x0 - x, 0, x - q.x0 - q.w), Math.max(q.z0 - z, 0, z - q.z0 - q.d));
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), e = off(b, x, z); if (e > 6 || buildings.some((q) => q !== b && off(q, x, z) < e)) continue; for (let k = i * 3; k < i * 3 + 3; k++) c.array[k] = on ? full[k] : 0; } c.needsUpdate = true;
}
function shutHouse(b, on) {
  const c = b.c; c.shut = on; b.litWas ??= b.litN; b.litN = on ? 0 : b.litWas; b.group.traverse((m) => { if (m.userData.key === "lit") m.visible = !on; }); spillSet(b, !on);
  for (const m of houseBits(b)) if (orbMeshes.includes(m)) m.visible = !on;
  b.emblem.cells.dim = on; drawEmblem(b); if (b.fShut) b.fShut.visible = !on; if (b.shutG) { dispose(b.shutG); b.shutG = null; } if (!on) return;
  { const k = smokers.findIndex((p) => p.x > b.x0 && p.x < b.x0 + b.w && p.z > b.z0 && p.z < b.z0 + b.d); if (k >= 0) smokers.splice(k, 1); }
  const v = new Vox(), a = sh(b.roofC, 0.8), a2 = sh(b.roofC, 0.6);
  // two leaves a window, closed over the glass, a bar across; a stall gets planks on its two sides
  for (const { s, a: u, y, ww, hh, o } of b.wins) { const X = s === "n" || s === "s", t = s === "n" || s === "w" ? o - 0.1 : o, bx = (q, yy, l, hy, th, col) => (X ? v.box(q, yy, th < 0.1 ? t : s === "n" ? t - 0.04 : t, l, hy, th, col) : v.box(th < 0.1 ? t : s === "w" ? t - 0.04 : t, yy, q, th, hy, l, col)); bx(u - 0.06, y - 0.05, ww / 2 + 0.03, hh + 0.1, 0.09, a); bx(u + ww / 2 + 0.03, y - 0.05, ww / 2 + 0.03, hh + 0.1, 0.09, a); bx(u - 0.06, y + hh * 0.45, ww + 0.12, 0.16, 0.14, a2); }
  if (b.airy) for (const x of [b.x0, b.x0 + b.w - 0.12]) for (let z = b.z0 + 0.4, k = 0; z < b.z0 + b.d - 0.5; z += 0.6, k++) v.box(x, 0, z, 0.12, 2.6, 0.58, k % 2 ? "#6b4527" : "#74502c");
  b.shutG = v.build(); b.shutG.traverse((m) => (m.userData.b = b)); b.top.add(b.shutG);
  // nobody is heard there any more: the last hour is empty, and those whose last message was there are where we last know nothing of them
  c.hp = c.hb = 0; c.lively = 0; c.here = []; c.at = {}; c.ago = {}; for (const m of MEMBERS) if (m.last?.c === c) m.last = null; placeAll();
}

/* --- the new name --- */
export function renameHouse(b, name) {
  const was = b.name, next = emblemCells(name); b.c.name = name; b.name = short(name); for (const p of PLACES) if (p[2] === b) p[0] = b.name; for (const s of SUBS) if (s.b === b) s.name = b.name;
  // the emblem is painted over from the left, column by column
  const N = 12, step = (k) => { drawEmblem(b, next, k / N); if (k % 3 === 0) { burst(V(b.mid.x + (b.emblem.o > 0 ? -0.96 + (k / N) * 1.92 : 0.96 - (k / N) * 1.92), b.emblem.y0 + 1.2, b.emblem.zW + b.emblem.o * 0.3), "#f3f0e7", 3, 1); snd("cloth1", b.door, 0.3); } if (k < N) return after(PAINT_S / N, () => step(k + 1)); b.emblem.cells = next; drawEmblem(b); };
  step(1); lifeSay(b, `${was} s'appelle maintenant ${b.name}`);
}

/* --- what the data says, twice a second at most: the listened channels of the crypt's table are the same list, so shutting one there shuts its house --- */
// lifeStart is called by 90-loop.js once the towers' orbs exist
const listened = (c) => SETTINGS.listenedChannelIds.includes(c.id);
export function lifeStart() {
for (const m of MEMBERS) if (m.last && !m.last.c) m.last = null; // a server with no channel yet: nobody's last message
for (const b of SALONS) if (!listened(b.c)) shutHouse(b, true); // already so when you come in: no line
(function lifeTick() { for (const b of SALONS) if (listened(b.c) === !!b.c.shut) { const shut = !b.c.shut; shutHouse(b, shut); snd(shut ? "metalLatch" : "metalClick", b.door, 0.6); lifeSay(b, shut ? `${b.name} n'est plus écouté : volets clos, ses messages restent` : `${b.name} est de nouveau écouté`); } after(0.5, lifeTick); })();
{ const b = SALONS.find((x) => x.c.site); if (b) { siteStart(b); after(1, () => lifeSay(b, `Nouveau salon écouté : ${b.name}, sa maison est en chantier`)); after(CATCHUP_S, () => { siteEnd(b); lifeSay(b, `La maison de ${b.name} est finie, son histoire est rattrapée`); }); } }
// test hooks: salon=new (06-salons.js) · salon=rename · salon=close, 2 s after the start; body[data-life] says what happened
{ const e = hv("salon"), b = SALONS[Math.min(5, SALONS.length - 1)]; if (b && e === "rename") after(2, () => renameHouse(b, "🍕┃pizzeria")); if (b && e === "close") after(2, () => (SETTINGS.listenedChannelIds = SETTINGS.listenedChannelIds.filter((id) => id !== b.c.id))); }
}

export function init() {
for (const b of SALONS) if (b.c.yard) b.yardG = add(b.c.yard.build());
// test hook: emblems = every channel's emblem on a sheet over the page, hand-drawn or read off its glyph
if (HASH.includes("emblems")) { const el = document.createElement("div"); el.style.cssText = "position:fixed;inset:0;z-index:9999;background:#2b2b35;display:flex;flex-wrap:wrap;gap:10px;padding:14px;overflow:auto;color:#f3f0e7;font:11px monospace"; for (const c of CH) { const { n, list } = emblemCells(c.name), k = document.createElement("canvas"); k.width = k.height = n; const g = k.getContext("2d"); for (const [x, y, col] of list) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } k.style.cssText = "width:84px;height:84px;image-rendering:pixelated;background:#3a2a18;display:block"; const d = document.createElement("div"); d.style.width = "96px"; d.append(k, c.name); el.append(d); } document.body.append(el); document.body.dataset.emblems = JSON.stringify(CH.map((c) => { const { n, list } = emblemCells(c.name), g = Array.from({ length: n }, () => Array(n).fill(".")); for (const [x, y, col] of list) g[y][x] = col; return [c.name, n, g]; })); }
// test hook: vjoin (or vjoin=Name) = that person comes into the voice channel now; body[data-vjoin]: the tent, who stands at it, how far, and the zone there
if (HASH.includes("vjoin")) after(1, () => { const n = hv("vjoin") ?? "Malik"; joinVoice(n); after(2, () => { const i = VOICE.findIndex(([, w]) => w.includes(n)), t = TENTS[i], w = locate(V(t.x, 0, t.z)); document.body.dataset.vjoin = JSON.stringify({ channel: VOICE[i][0], tent: [t.x, t.z], zone: w.zone.id, sub: w.sub?.id, folk: tentFolk[i].folk.map((p) => [p.userData.name, +Math.hypot(p.position.x - t.x, p.position.z - t.z).toFixed(1)]), station: outdoor.indexOf(OUT_ST.tents), roll: rollEl.textContent.includes(n) }); }); });
// test hook: farletter = the house farthest from the gate writes now and the camera goes with its letter; body[data-farletter]: the house, then each second where the letter is, up to the decision
if (HASH.includes("farletter")) after(1, () => {
  const b = SALONS.reduce((m, x) => (Math.abs(x.door.x) + x.door.z > Math.abs(m.door.x) + m.door.z ? x : m)), t0 = simT, log = [];
  newMessage(b, writersOf(b)[0] ?? MEMBERS[0].name); let o = null; scene.traverse((x) => { if (x.userData.b === b && x.userData.tr?.flow === "message") o = x; }); if (o) follow(o);
  (function look() { const p = o?.position, out = o?.userData.out; if (p) log.push([Math.round(simT - t0), Math.round(p.x), Math.round(p.z), S.follow === o ? 1 : 0]); document.body.dataset.farletter = JSON.stringify({ from: b.name, door: [Math.round(b.door.x), Math.round(b.door.z)], out, log: log.filter((_, i) => i % 4 === 0 || i === log.length - 1) }); if (o && !out) after(1, look); })();
});
}
