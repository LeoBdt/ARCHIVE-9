import { SAVES } from "../../net/saves.ts";
import { $, REDUCED, T, V } from "../engine/boot.js";
import { HIT, S, UNIT, add, cam, cv, hv, nearSolids, resize, scene, simT } from "../engine/three-setup.js";
import { LOG, tmp } from "../engine/labels.js";
import { audioOn, master, snd } from "../sound/sound.js";
import { groundAt, CRYPT } from "../world/land.js";
import { Fiche, bubbleHtml, fiche, ficheBody, ficheKind, ficheOf, kc } from "../ui/info-sheet.js";
import { UNITS } from "../actors/units.js";
import { buildings } from "../world/buildings.js";
import { found, secretNear } from "../world/surroundings.js";
import { player } from "../actors/people.js";
import { fieldOf, onRelease } from "../engine/keys.js";
import { closeCard } from "../ui/fragment-card.js";
import { routeHtml } from "../ui/follow-route.js";
import { OL, PIN, behindOf, fitPanel, hotBox, olBlocked, partBox, pinItem, pinText, readDoor, targetOf, tipFor } from "../ui/pointing.js";
import { pileCard } from "../data/piles.js";
import { STATS_KEY, statsNext, toggleOpts } from "../ui/options.js";
import { MUS } from "../sound/audio.js";
import { bookOpen, toggleBook } from "../world/places.js";
import { keeperOf, portrait } from "../ui/portraits.js";
import { toggleMap } from "../ui/map.js";
import { emoKey, emoKeyUp } from "../emotes/emotes.js";
import { hitT } from "../actors/physics.js";
import { SIT, seatNear, sitDown, standUp } from "../actors/seats.js";
import { CAM_FLOOR, CAM_GAP, CAM_TALL, CAM_THICK, rockAt } from "./camera.js";
import { CAM_THRESH, camStation, roomAnchor, roomRay, stRoom } from "./camera-rooms.js";
import { SW_OUTOLD, doorKey } from "./glide-sweep.js";
import { SHOPUI } from "../shop/shop.js";
import { archiveAt, metArchive } from "../world/finale-archives.js";
import { vault } from "../world/chronicles-crypt.js";
import { Html, html, put, update } from "../../ui/html.ts";

/* ---------- views: the kingdom, a room, a « poste » ---------- */
export let ray;
export let ndc;
export const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
// WHAT CAN BE REACHED, and nothing else (the mouse and F both ask here):
// 1. what is in the place you look at: the same room, or the open when you are in the open (S.room; a stall without walls is the open);
// 2. in an opened « poste », its own parts and the diamonds of its neighbours, never the big thing itself (wholeOf);
// 3. nothing behind a wall, a window or a piece of furniture: the ray stops at the first solid or glass box (olBlocked, 66-point.js).
// Buildings answer nothing: their name is on their sign. The one door that acts is a private salon's: it says what it is.
export const roomKey = (b) => (b?.airy ? null : b ?? null);
export const inPlace = (p) => roomKey(buildings.find((b) => p.x > b.x0 && p.x < b.x0 + b.w && p.z > b.z0 && p.z < b.z0 + b.d && p.y < b.h));
let PICK_P;
function canReach(o) {
  const u = o.userData;
  if (u.hot) {
    const { st, item } = u.hot; if (!o.scale.x || !(st.on?.() ?? true)) return false; // a quiet « poste » keeps its diamond at size 0
    if (S.st) return item ? st === S.st && !wholeOf(st, item) : st !== S.st && !!st.b && st.b === S.st.b;
    return st.b === S.room && (!!st.b || o.position.distanceTo(player.position) < 90);
  }
  if (S.st || u.thing === player) return false;
  if (u.door) return !S.room;
  return inPlace(u.thing.getWorldPosition(PICK_P)) === roomKey(S.room);
}
export function pickList() { const list = []; scene.traverse((o) => { const u = o.userData; if ((u.thing || u.hot || u.door) && o.isMesh && shown(o) && canReach(o)) list.push(o); }); return list; }
// the first thing on `ray` among `list`: {} when there is none, or when the decor stands before it
export function pickRay(list) {
  let fb = null;
  for (const h of ray.intersectObjects(list, false)) {
    const o = h.object, u = o.userData; if (olBlocked(ray.ray.origin, h.point)) return fb ?? {};
    if (u.thing) return { thing: u.thing };
    if (u.door) return { door: u.door };
    const { st, item } = u.hot;
    // from outside too, some things answer by their parts only: a tomb, never the whole yard around it
    if (!S.st && item?.tight) { const part = hotPart(item); if (part) return { st, item, part }; continue; }
    if (!S.st || !item) return { st, item: S.st ? undefined : item };
    const hit = { st, item, point: h.point, object: o, part: hotPart(item) };
    // an object made of parts answers by its parts: between two of them there is nothing
    if (!hit.part && partsOf(item).length) continue;
    if (!item.click && !item.root) { fb ??= hit; continue; }
    return hit;
  }
  return fb ?? {};
}
function hitAt(e) {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, cam);
  return pickRay(pickList());
}
export const partsOf = (item) => (typeof item.parts === "function" ? item.parts() : item.parts) ?? [];
// an object without parts or a click that fills more than half of its « poste » is the « poste » itself: once inside, it is no target any more
export function wholeOf(st, item) {
  if (item.click || item.root || item.parts) return false;
  const vol = (b) => { const s = b.getSize(new T.Vector3()); return s.x * s.y * s.z; }, box = (l) => l.reduce((b, m) => b.union(new T.Box3().setFromCenterAndSize(m.position, m.scale)), new T.Box3());
  return vol(box(st.hots.filter((m) => m.userData.hot.item === item))) > 0.5 * vol(box(st.hots));
}
// which part of a hot object the mouse ray crosses first (see the contract above hot()): null when it has no parts or the ray misses them all
function hotPart(item) {
  const parts = partsOf(item); if (!parts.length) return null;
  const o = ray.ray.origin, d = ray.ray.direction; let best = null, bt = Infinity;
  for (const p of parts) for (const [x, y, z, w, h, dd] of p.zones ?? [p.box]) { const t = hitT(o, d.x, d.y, d.z, [x, y, z, x + w, y + h, z + dd], 1e4); if (t < bt) { bt = t; best = p; } }
  return best;
}
// what the mouse points at lights up: one outline for everything that can be clicked (66-point.js), the whole object or only the part
// under the mouse; in a « poste » its line in the panel too
const HOV = { item: null, part: null, hit: null };
export let hovered = null; // all of it, for the diamonds (ui2/markers.js)
export function setHover(h) {
  HOV.item = h?.item ?? null; HOV.part = h?.part ?? null; HOV.hit = h?.point ? h : null;
  OL.hover = targetOf(h); hovered = h;
  showRow();
}
// the same thing on the panel's side: its line stands out, with what is exactly under the mouse written below it (and the pinned one stays)
function showRow() {
  const el = $("#panel"), want = new Map();
  for (const [it, part, hit] of [[PIN.item, PIN.part, PIN.hit], [HOV.item, HOV.part, HOV.hit]]) {
    const i = it ? PANEL.rows.get(it) : undefined; if (i === undefined) continue;
    const exact = part ? part.tip() : hit ? it.tip(hit) : ""; want.set(i, exact && String(ficheOf(exact)) !== PANEL.text[i] ? ptHtml(exact) : (want.get(i) ?? ""));
  }
  el.querySelectorAll(".it.hov").forEach((x) => { if (!want.has(+x.dataset.i)) { x.classList.remove("hov", "pin"); update(x.querySelector(".pt"), ""); } });
  for (const [i, h] of want) {
    const row = el.querySelector(`.it[data-i="${i}"]`); if (!row) continue;
    row.classList.add("hov"); row.classList.toggle("pin", !!PIN.item && PANEL.rows.get(PIN.item) === i);
    update(row.querySelector(".pt"), h);
  }
  return want.size > 0;
}
export function setCap(cap) { S.cap = cap; }
/* ---------- following a thing: the camera stays on it, the panel tells its whole way (past, now, next) ---------- */
export let FOLLOW;
// view offset (px): the subject sits in the middle of what the open panel leaves free
export const VO = { x: 0, y: 0, tx: 0, ty: 0 };
export let HALO;
export function follow(o) { if (S.st) leaveSt(); S.follow = o; S.tr = 0.6; o.getWorldPosition(FOLLOW.pos); FOLLOW.acc = 0; }
export function unfollow() { if (!S.follow) return; S.follow = null; setCap(""); S.tr = 0.9; }
// pixel pictograms of the flows, 7 × 7
const PICTO = {
  letter: ["#######", "##...##", "#.#.#.#", "#..#..#", "#.....#", "#.....#", "#######"],
  reply: ["...#...", "..##...", ".######", "..##..#", "...#..#", "......#", "..#####"],
  ticket: [".......", "#######", "#.....#", "#.###.#", "#.....#", "#######", "......."],
  wad: ["..###..", ".#.#.#.", "##..###", "#.##..#", "###..##", ".#.##.#", "..###.."],
  scroll: ["##...##", "#######", ".#...#.", ".#.#.#.", ".#...#.", "#######", "##...##"],
  coin: ["..###..", ".#####.", "##.#.##", "##.#.##", "##.#.##", ".#####.", "..###.."],
  heart: [".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."],
  file: ["#####..", "#...##.", "#.....#", "#.###.#", "#.....#", "#.###.#", "#######"],
  bird: [".......", "##...##", ".##.##.", "..###..", "...#...", ".......", "......."],
  order: ["...#...", "..###..", ".#####.", "#######", "..###..", "..###..", "..###.."],
  book: ["######.", "#.....#", "#.###.#", "#.....#", "#.###.#", "#.....#", "######."],
  drop: ["...#...", "..###..", "..###..", ".#####.", ".#####.", ".#####.", "..###.."],
  person: ["..###..", "..###..", "...#...", ".#####.", "...#...", "..#.#..", ".#...#."],
};
const PICS = {};
export function picto(def) {
  const key = def.pic + def.col; if (PICS[key]) return PICS[key];
  const cvs = document.createElement("canvas"); cvs.width = cvs.height = 9; const c = cvs.getContext("2d"); c.fillStyle = def.col;
  PICTO[def.pic].forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && c.fillRect(x + 1, y + 1, 1, 1)));
  return (PICS[key] = cvs.toDataURL());
}
export const unitName = (n) => (n < 9 ? `ARCHIVE-${n} · ${UNITS[n][0]}` : "ARCHIVE-9");
// until a message's outcome is known, the steps that depend on it say so
export const IF_BRANCH = { replied: "seulement s'il répond" };
function trackHtml(o) {
  const tr = o.userData.tr, live = !!o.parent, foot = html`<div class="tk-f"><button class="foot esc">${kc("Échap", "rd")}revenir à moi</button></div>`;
  const hid = FOLLOW.behind && live ? [FOLLOW.behind.inside ? "Caché dans" : "Caché par", FOLLOW.behind.b.name] : null;
  // card(): what a thing without a way says about itself in the panel (a villager, a player); tip() stays the short line under the mouse.
  // A card with its own layout is shown as written; anything else is a fiche: its title on top, its parts under
  if (!tr) {
    const c = (o.userData.card ?? o.userData.tip)?.() ?? "", own = c instanceof Html && !(c instanceof Fiche), f = own ? null : ficheOf(c) ?? fiche("");
    return html`${[own ? html`<div class="one">${c}</div>` : html`<div class="tk-h">${f.n ? html`<img class="pf" src="${portrait(f.n)}" alt="">` : f.col ? html`<i class="chip" data-css="background:${f.col}"></i>` : ""}<div>${f.k ? html`<small>${f.k}</small>` : ""}<h2>${f.t}</h2></div></div><div class="tk-b">${ficheBody(f)}</div>`,
      html`${hid ? html`<p class="behind">${hid[0]} <b>${hid[1]}</b></p>` : ""}${foot}`]}`;
  }
  return html`${routeHtml(o, hid)}${foot}`; // 65-zz-suivi.js
}
function drawTrack() {
  const el = $("#track"), o = S.follow; if (!o) { if (FOLLOW.html) { FOLLOW.html = ""; el.classList.remove("on"); } return; }
  const h = trackHtml(o); if (String(h) !== FOLLOW.html) { FOLLOW.html = String(h); put(el, h); el.classList.add("on"); fitPanel(el); }
}
// how far a thing goes along a direction, hat and all: every part of it that is drawn, as it stands now
let UP, corner;
export function reachOf(o, way) {
  let far = -Infinity; o.updateWorldMatrix(true, true);
  o.traverseVisible((m) => {
    if (!m.isMesh || m.material === HIT) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const { min, max } = m.geometry.boundingBox;
    for (let k = 0; k < 8; k++) far = Math.max(far, corner.set(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z).applyMatrix4(m.matrixWorld).dot(way));
  });
  return far;
}
// every frame: where the followed thing is, its halo in the flow's colour, the panel (four times a second), the view offset
export function followTick(dt) {
  const o = S.follow, on = !!o;
  if (on !== FOLLOW.on) { FOLLOW.on = on; document.body.classList.toggle("fl", on); crumb(); FOLLOW.acc = 0; }
  if (o?.parent) o.getWorldPosition(FOLLOW.pos);
  HALO.visible = on && !!o.parent && !S.st;
  if (HALO.visible) {
    const u = HALO.userData; u.mat.color.set(o.userData.tr?.def.col ?? "#e9e9ee"); HALO.position.copy(FOLLOW.pos);
    u.ring.rotation.y = REDUCED ? 0 : simT * 1.6; u.rest = Math.max(1.5, reachOf(o, UP) - FOLLOW.pos.y + 0.42); u.tip.position.y = u.rest + (REDUCED ? 0 : Math.sin(simT * 3) * 0.12); u.tip.rotation.y = REDUCED ? 0.78 : simT * 2;
  }
  if ((FOLLOW.acc -= dt) <= 0) {
    FOLLOW.acc = 0.25; FOLLOW.behind = on && o.parent && !S.room && !S.st ? behindOf(FOLLOW.pos) : null; drawTrack();
    const el = SHOPUI.open ? SHOPUI.el : S.st && S.st.view !== "scope" ? $("#panel") : on ? $("#track") : null, r = el?.getBoundingClientRect();
    VO.tx = VO.ty = 0;
    if (r?.width) { if (r.width > innerWidth * 0.6) VO.ty = (innerHeight - r.top) / 2; else if (r.left + r.right > innerWidth) VO.tx = (innerWidth - r.left) / 2; else VO.tx = -r.right / 2; }
  }
  const k = 1 - Math.exp(-dt * 6); VO.x += (VO.tx - VO.x) * k; VO.y += (VO.ty - VO.y) * k;
  if (Math.abs(VO.x) + Math.abs(VO.y) > 0.5) cam.setViewOffset(innerWidth, innerHeight, VO.x, VO.y, innerWidth, innerHeight); else if (cam.view?.enabled) cam.clearViewOffset();
}
export function crumb() {
  // the thing you follow is not you: its room is not written as yours
  const el = $("#crumb"), b = S.st?.b ?? (S.follow ? null : S.room); el.style.display = S.st || b ? "flex" : "none"; if (!S.st && !b) return;
  put(el, html`<button data-k="0">Le Royaume</button>${b ? html`<span>›</span>${S.st ? html`<button data-k="1">${b.name}</button>` : html`<b>${b.name}</b>`}` : ""}${S.st ? html`<span>›</span><b>${S.st.name}</b>` : ""}`);
  el.querySelectorAll("button").forEach((x) => (x.onclick = () => { if (S.st) leaveSt(); if (x.dataset.k === "0" && S.room) exitRoom(); }));
}
// the panel of a « poste »: everything its objects would tell you one by one, and what just happened there
export let panelHtml = "";
// rows: which line of the panel speaks for which hot object; text: what each line says
export const PANEL = { rows: new Map(), text: [], from: 0 };
export const mates = (st) => (st.b ? st.b.stations.filter((x) => x.on?.() ?? true) : [st]);
function stStep(d) { const l = mates(S.st), i = l.indexOf(S.st); if (l.length > 1) enterSt(l[(i + d + l.length) % l.length]); }
// what a part says exactly, under its line in the panel
const ptHtml = (x) => { const f = ficheOf(x); return f ? html`<b>${f.t}</b>${ficheBody(f)}` : ""; };
export function drawPanel() {
  // you are writing in it: drawn again, the field would be another one and the keys would go back to the game
  if (S.st && S.st === PANEL.st && $("#panel").contains(document.activeElement) && fieldOf({ target: document.activeElement })) return; PANEL.st = S.st;
  const st = S.st, el = $("#panel"); if (!st) { if (panelHtml) { panelHtml = ""; el.classList.remove("on"); PANEL.rows.clear(); } return; }
  const seen = new Map(), items = []; PANEL.rows.clear();
  for (const m of st.hots) { const it = m.userData.hot.item; if (it?.quiet) continue; const t = it?.tip?.(); if (!t) continue; const key = String(t); if (!seen.has(key)) { seen.set(key, items.length); items.push([ficheOf(t), it.bars?.() ?? []]); } PANEL.rows.set(it, seen.get(key)); }
  PANEL.text = items.map((x) => String(x[0])); const all = mates(st), nav = all.length > 1 ? html`<span class="pv"><button data-go="-1" aria-label="Poste précédent">‹</button>${kc("Tab")}poste ${all.indexOf(st) + 1} sur ${all.length}<button data-go="1" aria-label="Poste suivant">›</button></span>` : html`<span class="pv"></span>`;
  const n = keeperOf(st), bar = ([f, c]) => html`<span class="bar"><i data-css="width:${Math.round(Math.min(1, Math.max(0, f)) * 100)}%;background:${c}"></i></span>`;
  const log = (LOG[st.log] ?? []).slice(0, items.length > 5 ? 3 : 6).map(([t, x]) => html`<div class="l"><time>${t}</time><span>${x}</span></div>`);
  const detail = st.detail?.() ?? null, chart = st.chart?.() ?? [], cmax = Math.max(1, ...chart.map((r) => r[1]));
  // one block per thing: its name, its figures. The unit's own fiche comes first: what it does as text, its figures in big
  const block = ([f, bs], i) => f.n != null
    ? html`<div class="it pu" data-i="${i}">${f.n !== n ? html`<h3>${f.t}</h3>` : ""}${f.body.filter((x) => x.line).map((x) => html`<p>${x.line}</p>`)}${f.body.some((x) => x.row) ? html`<div class="pn">${f.body.filter((x) => x.row).map((x) => html`<div><b>${x.row[1]}</b><span>${[x.row[0], x.row[2]].filter(Boolean).join(" ")}</span></div>`)}</div>` : ""}${ficheBody({ body: f.body.filter((x) => x.g) })}<div class="pt"></div></div>`
    : html`<div class="it" data-i="${i}"><h3>${f.t}</h3>${ficheBody(f, bs)}<div class="pt"></div></div>`;
  const order = items.map((x, i) => i).sort((a, b) => (items[b][0].n != null) - (items[a][0].n != null));
  const where = st.b ? `${st.b.name}${st.b.kind === "salon" ? ` · ${st.b.role()}` : ""}` : "";
  const h = html`${[html`<div class="ph"><img class="face" src="${portrait(n)}" alt=""><h2>${st.name}</h2><span class="who">${n < 9 ? `ARCHIVE-${n} · ${UNITS[n][0]}` : "ARCHIVE-9"}</span>${where ? html`<span class="where">${where}</span>` : ""}</div><div class="body">`,
    html`${st.line ? html`<p class="pq say">${st.line}</p>` : ""}${detail === null ? "" : html`<div class="pq">${detail}</div>`}`,
    chart.length ? html`<div class="chart">${chart.map(([l, v, c]) => html`<span>${l}</span>${bar([v / cmax, c])}<b>${v}</b>`)}</div>` : "",
    st.sheet?.() ?? "",
    PIN.item?.quiet ? PIN.part?.sheet?.() ?? html`<div class="pinb">${ptHtml(pinText())}</div>` : "",
    html`<div class="its">${order.map((i) => block(items[i], i))}</div>`,
    html`${log.length ? html`<div class="log"><h3>Derniers passages</h3>${log}</div>` : ""}</div><div class="pf">${nav}<button class="foot esc">${kc("Échap", "rd")}revenir</button></div>`]}`;
  // more than 8 things: two columns of blocks (the engine room's dials are 9; one column would not fit a window 900 high)
  if (String(h) !== panelHtml) { panelHtml = String(h); put(el, h); el.classList.add("on"); el.classList.toggle("ledger", !!st.sheet); el.classList.toggle("many", items.length > 8); el.classList.remove("wide"); st.fill?.(el); fitPanel(el); showRow(); }
}
// How a « poste » is looked at. orbit (default): framed on the box of its hot objects, from the side its author chose (cam → look),
// far enough to hold it all in what the panel leaves free (a hot item with `frame: false` is left out of that box; `fit: false` on the
// « poste » keeps the author's cam and look as they are). scope: you stay at `eye` and only look around (cone: [yaw, up, down] in radians).
export const FOV = 50, SCOPE = { min: 6 }; // scope: from the naked eye (50°) down to 6°, about × 8
export let BOX;
const FRAME_MARGIN = 1.12; // 12 % of air around what a « poste » holds
// ST_LINE: the help line at the bottom takes 16 + its two rows (measured: stshare). ST_FOVS: from the game's field to 80°, past which the edges stretch.
// ST_TURNS: every 20° around, the author's side first (a room too small for a whole row is seen from a corner).
// ST_FREE: on a small window a long panel leaves a strip (600 high, a panel of 430: 26 px, and a camera asked 231 m away): the picture is framed in a third of the
// height at least, the panel covers what is beyond
const ST_FREE = 1 / 3;
const ST_LINE = 56;
const ST_FOVS = [50, 60, 70, 80];
let ST_TURNS;
// ST_HID: a view that hides everything costs this much; a tenth hidden, 3: a step of field. ST_SEE: 40 lines a view at most (a shelf of 300 scrolls
// is sampled one in 8; one thing hidden in 40 still weighs more than a change of height). ST_TRY: the 60 cheapest views are looked at, no more
// (2400 lines: what opening a « poste » may take, under a tenth of a second)
const ST_HID = 30;
const ST_SEE = 40;
const ST_TRY = 60;
let ST_A;
let ST_B;
// ST_AT: where a thing of a « poste » is looked for behind another one of its things: its middle and the middles of its eight eighths (the nine
// points F tries first, AID_AT), then its eight corners, a twentieth in (a screen behind a unit often shows by one edge only)
let ST_AT;
// would a « poste » camera in the open stand in a building (its roof too), a big thing, the rock or the ground
function stInside(x, y, z) {
  if (y < groundAt(x, z) + CAM_FLOOR || rockAt(x, y, z, CAM_FLOOR)) return true;
  for (const b of buildings) { if (!b.group || b.airy || b.cam?.under) continue; const m = CAM_GAP; if (x > b.x0 - m && x < b.x0 + b.w + m && z > b.z0 - m && z < b.z0 + b.d + m && y < b.h + (b.roofH ?? 2) + m) return true; }
  for (const q of nearSolids(x, z)) if (q[4] - q[1] >= CAM_TALL && Math.min(q[3] - q[0], q[5] - q[2]) >= CAM_THICK && x > q[0] - CAM_GAP && x < q[3] + CAM_GAP && y > q[1] - CAM_GAP && y < q[4] + CAM_GAP && z > q[2] - CAM_GAP && z < q[5] + CAM_GAP) return true;
  return false;
}
// `clearOfThings` on the « poste »: its camera never ends in the furniture around it (a wide shelf asks for more than its aisle), and
// it takes a wider field before it turns (along an aisle, a shelf is soon seen edge on)
const inThing = (p) => nearSolids(p.x, p.z).some((q) => p.x > q[0] - 0.2 && p.x < q[3] + 0.2 && p.y > q[1] && p.y < q[4] + 0.2 && p.z > q[2] - 0.2 && p.z < q[5] + 0.2);
export function stView(st) {
  if (st.view === "scope") { const d = tmp.subVectors(st.look, st.eye).normalize(); return { sy: Math.atan2(d.x, d.z), sp: Math.asin(d.y) }; }
  stBox(st);
  const c = BOX.getCenter(new T.Vector3()), half = BOX.getSize(new T.Vector3()).multiplyScalar(0.5), d0 = tmp.subVectors(st.cam, st.look), sy0 = Math.atan2(d0.x, d0.z);
  // the free part of the screen: what the panel leaves, and above the help line at the bottom (the picture is shifted so that its middle is the middle of that part)
  const p = $("#panel").getBoundingClientRect(), wide = p.width > innerWidth * 0.6, freeW0 = wide || !p.width ? innerWidth : innerWidth - p.width - 28, pad = (typeof st.pad === "function" ? st.pad() : st.pad) ?? 0, freeW = Math.max(freeW0 / 2, freeW0 - 2 * pad), freeH = Math.max(innerHeight * ST_FREE, (wide ? innerHeight - p.height - 32 : innerHeight) - 2 * ST_LINE);
  // the distance from which every corner of the box is inside that free part, seen from (sy, sp) with that field of view
  const fit = (sy, sp, fov) => {
    const t0 = Math.tan((fov * Math.PI) / 360), th = t0 * (freeW / innerHeight), tv = t0 * (freeH / innerHeight);
    const n = [Math.sin(sy) * Math.cos(sp), Math.sin(sp), Math.cos(sy) * Math.cos(sp)], r = [Math.cos(sy), 0, -Math.sin(sy)], u = [-Math.sin(sy) * Math.sin(sp), Math.cos(sp), -Math.cos(sy) * Math.sin(sp)]; let d = 0;
    for (let k = 0; k < 8; k++) { const q = [k & 1 ? half.x : -half.x, k & 2 ? half.y : -half.y, k & 4 ? half.z : -half.z], dot = (v) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2]; d = Math.max(d, dot(n) + Math.max(Math.abs(dot(r)) / th, Math.abs(dot(u)) / tv)); }
    return Math.max(3, d * FRAME_MARGIN);
  };
  const sp0 = Math.min(1.2, Math.max(0.1, Math.asin(d0.y / d0.length()))), room = st.b ? stRoom(st.b, st.look) : null;
  const dirOf = (sy, sp) => [Math.sin(sy) * Math.cos(sp), Math.sin(sp), Math.cos(sy) * Math.cos(sp)];
  // `fit: false`: the author's own camera, as long as it holds everything
  // (and only if the room gives it that distance: brought closer by a wall, it held less than everything)
  if (st.fit === false) { const l = d0.length(), sp = Math.asin(d0.y / l); if (l >= fit(sy0, sp, FOV) / FRAME_MARGIN - 0.01 && (!room || roomRay(room, roomAnchor(room, st.look, null).clone(), dirOf(sy0, sp), l, null) >= l * 0.995)) return { c: st.look, sd: l, sy: sy0, sp }; }
  // what stands before the parts of the « poste » seen from there (the shelf across the aisle, a lectern, a gauge): the share of them the mouse
  // would not reach. One line to the near face of each (ST_SEE of them at most, evenly taken), cut by the decor as a click is (olBlocked, 66-point.js)
  const boxes = [], done = new Set();
  for (const m of st.hots) { const it = m.userData.hot.item; if (!it || it.frame === false || wholeOf(st, it)) continue; const parts = partsOf(it); if (!parts.length) boxes.push(Object.assign(hotBox(m), { it })); else if (!done.has(it)) { done.add(it); for (const part of parts) boxes.push(Object.assign(partBox(part.box), { it })); } }
  // its own things stand before each other too (a unit at his console): the first box on the mouse's line takes the click, unless it has none and
  // the one behind has (pickRay); a thing made of parts answers by its parts only. One counts as hidden when another is first at the nine points F
  // tries on it; then by how much of it is covered (ST_AT), so that the view where it shows most is taken
  const own = [], had = new Set();
  for (const m of st.hots) { const it = m.userData.hot.item; if (!it || !shown(m) || wholeOf(st, it)) continue; const parts = partsOf(it), act = !!(it.click || it.root); if (!parts.length) own.push([it, act, hotBox(m)]); else if (!had.has(it)) { had.add(it); for (const part of parts) own.push([it, act, partBox(part.box)]); } }
  for (const q of boxes) { const act = !!(q.it.click || q.it.root); q.blk = own.filter(([it, a]) => it !== q.it && (a || !act)).map((o) => o[2]); }
  // `clear` on the « poste »: the whole of that box is to be seen, not its parts only (a rack shows its 42 pigeonholes, full or empty)
  const whole = st.clear ? stWhole(st) : null;
  // (a « poste » whose parts only come when it opens, a shelf and its scrolls: the box of the whole, cut in 4 by 4 across its two longest sides)
  if (!boxes.length) { const lo = [c.x - half.x, c.y - half.y, c.z - half.z], sz = [half.x * 2, half.y * 2, half.z * 2], thin = sz.indexOf(Math.min(...sz)), [u, w] = [0, 1, 2].filter((k) => k !== thin);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const q = [...lo, lo[0] + sz[0], lo[1] + sz[1], lo[2] + sz[2]]; q[u] = lo[u] + (sz[u] * i) / 4; q[u + 3] = lo[u] + (sz[u] * (i + 1)) / 4; q[w] = lo[w] + (sz[w] * j) / 4; q[w + 3] = lo[w] + (sz[w] * (j + 1)) / 4; boxes.push(q); } }
  const every = Math.max(1, Math.ceil(boxes.length / ST_SEE));
  const hid = (px, py, pz) => {
    let n = 0, of = 0;
    for (let i = 0; i < boxes.length; i += every) {
      const q = boxes[i], cx = (q[0] + q[3]) / 2, cy = (q[1] + q[4]) / 2, cz = (q[2] + q[5]) / 2; let dx = px - cx, dy = py - cy, dz = pz - cz; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const t = Math.min(l, (q[3] - q[0]) / 2 / Math.max(1e-6, Math.abs(dx)), (q[4] - q[1]) / 2 / Math.max(1e-6, Math.abs(dy)), (q[5] - q[2]) / 2 / Math.max(1e-6, Math.abs(dz)));
      of++; if (olBlocked(ST_A.set(px, py, pz), ST_B.set(cx + dx * t, cy + dy * t, cz + dz * t))) n++;
      else if (q.blk?.length) { let cov = 0, k = 0; for (const [ax, ay, az] of ST_AT) { const ex = q[0] + (q[3] - q[0]) * ax - px, ey = q[1] + (q[4] - q[1]) * ay - py, ez = q[2] + (q[5] - q[2]) * az - pz, tq = hitT(ST_A, ex, ey, ez, q, 2) - 1e-4; if (q.blk.some((b) => hitT(ST_A, ex, ey, ez, b, 2) < tq)) cov++; else if (k < 9) { cov = 0; break; } k++; } n += cov / ST_AT.length; }
    }
    if (whole) for (const q of stLattice(whole, ST_A.set(px, py, pz), 4)) { of++; if (olBlocked(ST_A, q)) n++; }
    return of ? n / of : 0;
  };
  // the cheapest view first; what it hides is added to its cost (ST_HID a whole), and the search stops when no view left can be cheaper
  const pickView = (list, at) => { let best = null, n = 0; list.sort((x, y) => x.cost - y.cost); for (const v of list) { if (best && (v.cost >= best.cost || ++n > ST_TRY)) break; v.cost += at(v); if (!best || v.cost < best.cost) best = v; } return best; };
  if (!room) {
    // in the open: the author's side unless the camera would stand in a building, under its roof, in the rock, or behind something: then a little
    // to one side, higher or lower, as in a room
    const list = [];
    for (const dy of ST_TURNS) for (let k = 0; k < 9; k++) { const sp = k ? 0.1 + (k - 1) * 0.15 : sp0, sy = sy0 + dy; list.push({ cost: Math.abs(dy) * 4 + Math.abs(sp - sp0) * 1.5, sd: fit(sy, sp, FOV), sy, sp, fov: FOV }); }
    const best = pickView(list, (v) => { const r = dirOf(v.sy, v.sp), x = c.x + r[0] * v.sd, y = Math.max(0.5, c.y + r[1] * v.sd), z = c.z + r[2] * v.sd; return (stInside(x, y, z) ? 100 : 0) + ST_HID * hid(x, y, z); });
    return { c, sd: best.sd, sy: best.sy, sp: best.sp, fov: FOV };
  }
  // the roof is on: the camera stands in the room (camStation). The author's side and height if the room gives the distance; else the nearest
  // view that holds it all: a little to one side (along the room), higher under the ceiling or lower, and only then a wider field (ST_FOVS).
  // Each step away from the author's view costs: a field step more than a turn, a turn more than a change of height
  const a = roomAnchor(room, c, null).clone(), list = [];
  for (const fov of ST_FOVS) for (const dy of ST_TURNS) for (let k = 0; k < 9; k++) {
    const sp = k ? 0.1 + (k - 1) * 0.15 : sp0, sy = sy0 + dy, d = fit(sy, sp, fov), p = stEye(st, c, sy, sp, d), got = p.distanceTo(a) / d;
    const cost = (fov - FOV) / 10 * (st.clearOfThings ? 0.7 : 3) + Math.abs(dy) * 4 + Math.abs(sp - sp0) * 1.5 + (got < 0.995 ? 100 * (1 - got) + 50 : 0) + (st.clearOfThings && inThing(p) ? 60 : 0);
    list.push({ cost, sd: d, sy, sp, fov, got, p });
  }
  // (judged from where the camera will really stand: stEye)
  const best = pickView(list, (v) => ST_HID * hid(v.p.x, v.p.y, v.p.z));
  return { c, sd: best.sd, sy: best.sy, sp: best.sp, fov: best.fov, got: best.got };
}
// where the camera of a « poste » ends for a view: what the loop does with it (90-loop.js: never under 0.5, then held by its room, camStation).
// Under the ground that 0.5 is over the ceiling: the camera ends against it, nearer and steeper than asked
function stEye(st, c, sy, sp, sd) { const p = new T.Vector3(c.x + Math.sin(sy) * Math.cos(sp) * sd, Math.max(st.b?.cam?.under ? -1e9 : 0.5, c.y + Math.sin(sp) * sd), c.z + Math.cos(sy) * Math.cos(sp) * sd); if (st.b) camStation(st.b, c, p); return p; }
// how wide a label is on the screen, in px (a « poste » that hangs labels beside its things asks for that room: `pad`)
export function lbWidth(text) { const el = document.createElement("div"); el.className = "lb"; el.textContent = text; $("#labels").append(el); const w = el.offsetWidth; el.remove(); return w; }
// n + 1 by n + 1 points on the face of a box that is turned to `from`, across its two longest sides, edges and corners included
export function stLattice(box, from, n) {
  const lo = box.min.toArray(), hi = box.max.toArray(), sz = hi.map((v, k) => v - lo[k]), thin = sz.indexOf(Math.min(...sz)), [u, w] = [0, 1, 2].filter((k) => k !== thin), f = from.toArray(), out = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const q = [0, 0, 0]; q[thin] = f[thin] > (lo[thin] + hi[thin]) / 2 ? hi[thin] : lo[thin]; q[u] = lo[u] + (sz[u] * i) / n; q[w] = lo[w] + (sz[w] * j) / n; out.push(new T.Vector3(...q)); }
  return out;
}
// the box a « poste » is judged clear on: the piece of furniture it names (`clear: () => [x0, y0, z0, x1, y1, z1]`), else the box of what it holds
export function stWhole(st) { stBox(st); if (typeof st.clear !== "function") return BOX.clone(); const q = st.clear(); return new T.Box3(new T.Vector3(q[0], q[1], q[2]), new T.Vector3(q[3], q[4], q[5])); }
// the box of what a « poste » holds (its hot items, but those with `frame: false`), and the points it asks to hold beside them (`hold`), in BOX
export function stBox(st) {
  BOX.makeEmpty(); for (const m of st.hots) { if (m.userData.hot.item?.frame === false) continue; BOX.expandByPoint(tmp.copy(m.scale).multiplyScalar(-0.5).add(m.position)); BOX.expandByPoint(tmp.copy(m.scale).multiplyScalar(0.5).add(m.position)); }
  for (const q of st.hold?.() ?? []) BOX.expandByPoint(q);
  if (BOX.isEmpty()) BOX.setFromCenterAndSize(st.look, tmp.set(2, 2, 2));
  return BOX;
}
export function enterSt(st) {
  if (S.st) leaveSt(false); unfollow(); S.st = st; PIN.item = PIN.part = PIN.hit = PIN.t = null; PANEL.from = 0; S.tr = 0.9; drawPanel();
  { const v = stView(st); Object.assign(S, { sc: v.c ?? st.look, sd: v.sd ?? 0, sd0: v.sd ?? 0, sy: v.sy, sp: v.sp, sy0: v.sy, sp0: v.sp, fov: v.fov ?? FOV, so: V(0, 0, 0) }); }
  st.enter?.(); player.visible = false; document.body.classList.add("st"); document.body.classList.toggle("scope", st.view === "scope"); $("#tip").style.display = "none"; snd("bookOpen", null, 0.6); crumb();
  const k = archiveAt(st); if (k && SAVES.counts("archive", String(k), player.position)) metArchive(k); // (not from afar, by a link: the server only takes a meeting where you stand)
}
export function leaveSt(sound = true) { const st = S.st; if (!st) return; st.leave?.(); S.st = null; PIN.item = PIN.part = PIN.hit = PIN.t = null; S.hot = null; setHover(null); S.tr = 0.9; player.visible = true; document.body.classList.remove("st", "scope"); $("#tip").style.display = "none"; if (sound) snd("bookClose", null, 0.6); crumb(); drawPanel(); }
// you land far enough from the door wall for the camera to stand behind you in the room (86-camera.js): CAM_MIN + CAM_GAP + the wall, and a step
export function enterRoom(b) {
  // the crypt: from the map or the E key, at the foot of its stair, inside, facing the room
  if (b === vault) { player.position.set(CRYPT.x1 - 2.4, CRYPT.y, -31.5); player.rotation.y = -Math.PI / 2; unfollow(); const d = Math.PI / 2 - S.yaw; S.yaw += Math.atan2(Math.sin(d), Math.cos(d)); return; }
  if (b.foot) { const [x, y, z, way] = b.foot; player.position.set(x, y, z); player.rotation.y = way; unfollow(); const d = way + Math.PI - S.yaw; S.yaw += Math.atan2(Math.sin(d), Math.cos(d)); return; } // (the sewers: at the foot of the stair)
  doorKey(b, true); player.position.copy(b.mid).addScaledVector(b.out, Math.max(0, (b.out.x ? b.w : b.d) / 2 - 5.5)); player.rotation.y = Math.atan2(-b.out.x, -b.out.z); unfollow(); const d = b.yaw - S.yaw; S.yaw += Math.atan2(Math.sin(d), Math.cos(d));
}
export function exitRoom() { const b = S.room; if (!b) return; doorKey(b, false); player.position.copy(b.door).addScaledVector(b.out, SW_OUTOLD ? 1.6 : CAM_THRESH - 1 /* where the camera has its room behind you */); player.rotation.y = Math.atan2(b.out.x, b.out.z); }
export let drag = null;
export let tipEl;
// the bubble goes where the canvas is free: beside the mouse, on the first side where it covers no part of the interface
const HUDS = { at: -1, list: [] };
export function showTip(tip, e) {
  if (!tip) { tipEl.style.display = "none"; return; }
  update(tipEl, tip instanceof Html && !(tip instanceof Fiche) ? tip : bubbleHtml(tip)); // (a caller that hands a fiche or a plain text: laid out as a bubble too)
  tipEl.style.display = "block";
  if (performance.now() - HUDS.at > 300) { HUDS.at = performance.now(); HUDS.list = [...document.querySelectorAll(".hud")].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height); }
  const w = tipEl.offsetWidth, h = tipEl.offsetHeight, x = e.clientX, y = e.clientY, G = 16, M = 8;
  const free = (l, t) => l >= M && t >= M && l + w <= innerWidth - M && t + h <= innerHeight - M && !HUDS.list.some((r) => l < r.right + M && l + w > r.left - M && t < r.bottom + M && t + h > r.top - M);
  const spot = [[x + G, y + G], [x - G - w, y + G], [x + G, y - G - h], [x - G - w, y - G - h]].find(([l, t]) => free(l, t)) ?? [Math.max(M, Math.min(x - G - w, innerWidth - w - M)), Math.max(M, Math.min(y + G, innerHeight - h - M))];
  tipEl.style.left = spot[0] + "px"; tipEl.style.top = spot[1] + "px";
}
export const flowTip = (o) => { const t = o.userData.tip?.() ?? "", tr = o.userData.tr; return tr ? ficheKind(t, tr.def.name, tr.def.col) : t; };
export const mapOpen = () => $("#map").style.display === "flex";
const PIXELS = [1, 1.5, 2], pixLabel = () => ($("#pix span").textContent = `Pixels ×${String(S.px).replace(".", ",")}`);

// Assigned from other files.
export const set_panelHtml = (v) => (panelHtml = v);
export const set_drag = (v) => (drag = v);


export function init() {
/* ---------- views: the kingdom, a room, a « poste » ---------- */
ray = new T.Raycaster();
ndc = new T.Vector2(); UP = new T.Vector3(0, 1, 0); corner = new T.Vector3();
PICK_P = new T.Vector3();
/* ---------- following a thing: the camera stays on it, the panel tells its whole way (past, now, next) ---------- */
FOLLOW = { pos: new T.Vector3(), on: false, acc: 0, html: "" };
HALO = (() => {
  const g = new T.Group(), mat = new T.MeshBasicMaterial({ color: "#e9e9ee" }), ring = new T.Group();
  for (const [x, z, w, d] of [[-0.95, -0.95, 1.9, 0.12], [-0.95, 0.83, 1.9, 0.12], [-0.95, -0.83, 0.12, 1.66], [0.83, -0.83, 0.12, 1.66]]) { const m = new T.Mesh(UNIT, mat); m.scale.set(w, 0.12, d); m.position.set(x + w / 2, 0, z + d / 2); ring.add(m); }
  const tip = new T.Mesh(UNIT, mat); tip.scale.setScalar(0.34); tip.rotation.set(0.62, 0.78, 0); g.add(ring, tip); g.visible = false; g.userData = { mat, ring, tip };
  return add(g);
})();
$("#track").addEventListener("click", (e) => { if (e.target.closest(".esc")) return unfollow(); const b = e.target.closest("[data-m]"), m = b && S.follow?.userData.tr?.made[+b.dataset.m]; if (!m) return; snd("metalClick", null, 0.4); if (m.pile) pileCard(m.pile); else if (m.thing) follow(m.thing); else { unfollow(); enterSt(m.st); } });
$("#panel").addEventListener("click", (e) => { if (e.target.closest(".esc")) return leaveSt(); const g = e.target.closest("[data-go]"); if (g) stStep(+g.dataset.go); const m = e.target.closest("[data-more]"); if (m) { PANEL.from = +m.dataset.more; panelHtml = ""; drawPanel(); } });
// pointing at a line of the panel lights its object in the room
$("#panel").addEventListener("mouseover", (e) => { const r = e.target.closest(".it[data-i]"); if (!r) return; for (const [item, i] of PANEL.rows) if (i === +r.dataset.i) return setHover({ st: S.st, item }); });
$("#panel").addEventListener("mouseleave", () => setHover(null)); // scope: from the naked eye (50°) down to 6°, about × 8
BOX = new T.Box3();
ST_TURNS = [0, ...Array.from({ length: 9 }, (_, k) => [(k + 1) * 0.35, -(k + 1) * 0.35]).flat()];
// ST_HID: a view that hides everything costs this much; a tenth hidden, 3: a step of field. ST_SEE: 40 lines a view at most (a shelf of 300 scrolls
// is sampled one in 8; one thing hidden in 40 still weighs more than a change of height). ST_TRY: the 60 cheapest views are looked at, no more
// (2400 lines: what opening a « poste » may take, under a tenth of a second)
ST_A = new T.Vector3();
ST_B = new T.Vector3();
// ST_AT: where a thing of a « poste » is looked for behind another one of its things: its middle and the middles of its eight eighths (the nine
// points F tries first, AID_AT), then its eight corners, a twentieth in (a screen behind a unit often shows by one edge only)
ST_AT = [[0.5, 0.5, 0.5], ...[0.25, 0.75, 0.05, 0.95].flatMap((x, i) => (i < 2 ? [0.25, 0.75] : [0.05, 0.95]).flatMap((y) => (i < 2 ? [0.25, 0.75] : [0.05, 0.95]).map((z) => [x, y, z])))];
tipEl = $("#tip");
cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); if (!S.st) cv.style.cursor = "grabbing"; });
cv.addEventListener("pointermove", (e) => {
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (!S.st) { S.yaw -= dx * 0.006; S.pitch = Math.min(1.45, Math.max(0.1, S.pitch + dy * 0.004)); }
    else if (S.st.view === "scope") { const k = 0.0035 * (S.fov / FOV), [cy, up, dn] = S.st.cone; S.sy = Math.min(S.sy0 + cy, Math.max(S.sy0 - cy, S.sy + dx * k)); S.sp = Math.min(S.sp0 + up, Math.max(S.sp0 - dn, S.sp + dy * k)); }
    else { S.sy -= dx * 0.006; S.sp = Math.min(1.45, Math.max(0.03, S.sp + dy * 0.004)); }
    if (drag.moved > 6) { setHover(null); return showTip("", e); }
  }
  const h = hitAt(e), root = (S.st && h.item?.root) || null;
  if (root !== S.hot) { if (S.hot) S.hot.position.z -= 0.14; if (root) root.position.z += 0.14; S.hot = root; }
  // the mouse never moves you: it turns the view, points, follows a thing, opens a « poste ». What it points at says what a click does
  const can = h.thing || h.door || h.st ? h : null;
  setHover(can); cv.style.cursor = OL.hover ? "pointer" : drag ? "grabbing" : S.st ? "default" : "grab";
  showTip(OL.hover ? tipFor(can) : "", e);
});
cv.addEventListener("pointerup", (e) => {
  cv.style.cursor = "grab"; const d = drag; drag = null; if (!d || d.moved > 6) return;
  const h = hitAt(e);
  if (S.st) return h.st && !h.item ? enterSt(h.st) : h.item?.click ? h.item.click(h) : pinItem(h.item ? h : null);
  if (h.thing) return follow(h.thing);
  if (h.st) { enterSt(h.st); if (h.part?.sheet) pinItem(h); return; } // (a part with a sheet of its own: opened on it)
  if (h.door) return readDoor(h.door);
});
cv.addEventListener("pointerleave", () => { setHover(null); showTip(""); });
cv.addEventListener("wheel", (e) => { if (S.st?.view === "scope") S.fov = Math.min(FOV, Math.max(SCOPE.min, S.fov * (1 + Math.sign(e.deltaY) * 0.12))); else if (S.st) S.sd = Math.min(S.sd0 * 2.4 + 2, Math.max(1.4, S.sd * (1 + Math.sign(e.deltaY) * 0.1))); else S.dist = Math.min(110, Math.max(7, S.dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
addEventListener("keydown", (e) => {
  audioOn(); const k = e.key.toLowerCase(); if (emoKey(e, k)) return;
  if (k === " ") e.preventDefault();
  if (k === "escape") { if ($("#veil").style.display === "flex") closeCard(); else if (bookOpen()) toggleBook(); else if ($("#opts").style.display === "block") toggleOpts(); else if (mapOpen()) toggleMap(); else if (S.st && PIN.item) pinItem(null); else if (S.st) leaveSt(); else if (S.follow) unfollow(); else if (S.room) exitRoom(); }
  if (k === "tab" && S.st) { e.preventDefault(); stStep(e.shiftKey ? -1 : 1); }
  if (k === "m") toggleMap();
  if (k === "c") toggleBook();
  if (k === STATS_KEY && !e.repeat && !S.intro) statsNext();
  if (k === "e" && !e.repeat && SIT.q) standUp(); else if (k === "e" && !e.repeat && !mapOpen() && secretNear()) found(secretNear()); else if (k === "e" && !mapOpen() && seatNear()) sitDown(seatNear()); else if (k === "e" && !S.room && !S.st && S.near) enterRoom(S.near);
  S.keys.add(k); if (e.code) DOWN.set(e.code, k);
});
onRelease(() => { S.keys.clear(); DOWN.clear(); });
// (the letter a key gives may have changed since it went down: it is let go as what it was)
const DOWN = new Map();
addEventListener("keyup", (e) => { S.keys.delete(e.key.toLowerCase()); S.keys.delete(DOWN.get(e.code)); DOWN.delete(e.code); emoKeyUp(e.key.toLowerCase()); });
// the bots themselves are always there (Léo, 28/12). The button counts their messages or not: letters, the houses' charts and counts, lit windows
$("#bsnd").onclick = (e) => { audioOn(); S.mute = !S.mute; if (master) master.gain.value = S.mute ? 0 : 0.8; MUS.muted = S.mute; e.currentTarget.setAttribute("aria-pressed", !S.mute); $("#bsnd span").textContent = S.mute ? "Son coupé" : "Son"; snd("metalClick", null, 0.5); };
$("#bmap").onclick = () => toggleMap();
$("#pix").onclick = () => { S.px = PIXELS[(PIXELS.indexOf(S.px) + 1) % PIXELS.length]; pixLabel(); resize(); snd("metalClick", null, 0.5); };
if (hv("px")) { S.px = +hv("px"); resize(); } // #px=1|1.5|2: the Pixels setting, for captures
pixLabel();
}
