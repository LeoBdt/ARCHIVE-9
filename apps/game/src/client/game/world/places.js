import { inSewers2 } from "./sewers-hook.js";
import { $, DBG } from "../engine/boot.js";
import { HASH, S, hv, simT } from "../engine/three-setup.js";
import { feed } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { ROADS, SETBACK, STREET_W, TOWN_CLEAR } from "./town.js";
import { CZ, MX, MZ, biome, mountAt, nearSewer } from "./land.js";
import { TENTS } from "./square-paving.js";
import { buildings } from "./buildings.js";
import { SECRETS, carnet, set_carnet } from "./surroundings.js";
import { player } from "../actors/people.js";
import { mapOpen } from "../camera/views.js";
import { drawMap } from "../ui/map.js";
import { ANN, announce, finalesSync } from "../ui/announce-queue.js";
import { bannerShow, bnVal, lookOf, momentOf } from "../ui/banners.js";
import { bookFinale } from "./finale-secrets.js";
import { bookPlaces } from "./finale-places.js";
import { ARCH_N, archCount, bookArchives } from "./finale-archives.js";
import { landingBanner } from "../ui/map-landing-banner.js";
import { SAVES } from "../../net/saves.ts";
import { bookLayout } from "../ui/window-looks.js";
import { html, put } from "../../ui/html.ts";

/* ---------- places: the lands of the kingdom (zones) and the smaller places inside them (sub-zones) ---------- */
// A shape is a test on a point { x, y, z }.
const nearP = (x, z, r) => (p) => Math.hypot(p.x - x, p.z - z) < r, inRect = (x0, z0, x1, z1) => (p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;
const landIs = (n) => (p) => biome(p.x, p.z) === n;
// the town is wherever salons stand. TOWN: the box around the first two streets, their salons and the private cabins, wider by the exit margin; to the
// north it starts where the drawbridge ends. TOWN_MORE: what grew past it, house by house and street by street (one box would swallow the farm and the fields)
export let TOWN;
let TOWN_MORE;
// Zones. The first whose shape holds wins and the last one holds everywhere: every point of the map has exactly one zone.
// `at` is where the name is written on the map's zone layer.
let ZONE_DEFS;
// Sub-zones placed by hand. The first whose shape holds wins (the islet before the lake, the cave before the waterfall).
// Wherever a sub-zone holds, the zone is its parent: a sub-zone never straddles two zones.
let SPOT_DEFS;
const slugId = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export let ZONES;
export let zoneById;
export const landAt = (p) => ZONES.find((z) => z.shape(p));
// Every building you can enter is a sub-zone of the zone its door opens on: a building added later needs nothing here.
// Its id is its kind (one of a kind in the castle) or, for a salon, the channel's own id (the prototype has only names).
export let SUBS;
export let subById;
const subAt = (p) => SUBS.find((s) => s.shape(p)) ?? null;
// where a point is: its sub-zone if any, and its zone
export function locate(p) { const sub = subAt(p); return { sub, zone: sub ? sub.zone : landAt(p) }; }

// Calibration. Speeds are the player's: 8 m/s walking, 15 m/s running (90-loop.js).
const ZONE_HZ = 10; // position read 10 times a second: 1.5 m between two reads at a run, well under the smallest sub-zone (the well, 10 m across)
const ENTER_S = 0.4; // you are somewhere once you stayed 0.4 s (4 reads): short enough to feel instant, long enough to drop a single stray read
const ZONE_EXIT_M = 6; // you leave a zone 6 m past its edge = a run during ENTER_S (15 × 0.4): stepping back within the delay never flips it
const SUB_EXIT_M = 3; // same rule for a sub-zone at a walk (8 × 0.4 = 3.2), people do not run indoors
const PASS_S = 1.4; // a sub-zone you already know only shows once you stayed 1.4 s: the walk across the longest one you just pass through (the drawbridge, 11 m at 8 m/s)
const AWAY_S = 30; // a place greets you again after 30 s away: 240 m at a walk, more than the widest zone, so you really went somewhere else

// What the player has done, one serialisable object. Kept with the account (net/saves.ts), which holds what
// the server confirmed; on this browser when the site keeps none.
// { v: 1, zones: { "castle": "2026-12-21T10:02:11.000Z" }, subs: { "tri": "…" }, secrets: { "la-grotte": "…" }, playedS: 5400, walkedM: 12800 }
// zones / subs / secrets: id → ISO date of the discovery. playedS: seconds in the game. walkedM: metres walked.
// archives: number of the ARCHIVE unit → ISO date you met it (78-archives.js). finales: secrets / places / archives → ISO date its finale played (74-queue.js).
export const PROGRESS_KEY = "a9-progress", secretId = (s) => slugId(s.name);
export const freshProgress = () => ({ v: 1, zones: {}, subs: {}, secrets: {}, archives: {}, finales: {}, playedS: 0, walkedM: 0 });
// test hooks that make up a progress (lastsecret, lastplace, met=, metall, annq): nothing of it is saved
let PROGRESS_SIM;
export let PROGRESS;
export function saveProgress() { if (ZN.dry || PROGRESS_SIM) return; SAVES.keep(PROGRESS_KEY, JSON.stringify(PROGRESS)); }
// the server's word on something found: its date, or null when it doesn't count (you weren't there). Said quietly: what you found by yourself was announced
export function bookSet(kind, id, at) {
  const book = PROGRESS[{ zone: "zones", sub: "subs", secret: "secrets", archive: "archives" }[kind]]; if (at) book[id] = at; else Reflect.deleteProperty(book, id);
  if (kind === "secret") for (const s of SECRETS) if (secretId(s) === id) s.found = !!at;
  carnet();
}
function loadProgress() {
  const stamp = new Date().toISOString();
  try {
    const p = JSON.parse(SAVES.read(PROGRESS_KEY) ?? "null");
    if (p?.v === 1) { for (const k of ["zones", "subs", "secrets", "archives", "finales"]) Object.assign(PROGRESS[k], p[k]); PROGRESS.playedS = +p.playedS || 0; PROGRESS.walkedM = +p.walkedM || 0; }
    // before v3i: two lists of French names (a9-zones mixed zones and places, a9-secrets). Their dates are unknown: the day of the move.
    if (SAVES.account) { for (const s of SECRETS) s.found = !!PROGRESS.secrets[secretId(s)]; return; }
    const oldZ = JSON.parse(localStorage.getItem("a9-zones") ?? "null"), oldS = JSON.parse(localStorage.getItem("a9-secrets") ?? "null");
    if (Array.isArray(oldZ)) for (const n of oldZ) { const z = ZONES.find((x) => x.name === n) ?? (n === "La cour du château" ? zoneById.castle : null), s = SUBS.find((x) => x.name === n); if (z) PROGRESS.zones[z.id] ??= stamp; if (s) { PROGRESS.subs[s.id] ??= stamp; PROGRESS.zones[s.zone.id] ??= stamp; } }
    if (Array.isArray(oldS)) for (const n of oldS) { const s = SECRETS.find((x) => x.name === n); if (s) PROGRESS.secrets[secretId(s)] ??= stamp; }
    if (oldZ || oldS) { localStorage.removeItem("a9-zones"); localStorage.removeItem("a9-secrets"); saveProgress(); }
  } catch { /* no readable save: a fresh start */ }
  for (const s of SECRETS) s.found = !!PROGRESS.secrets[secretId(s)];
}
// the one reset, never a player's: a tool of dev/. Everything PROGRESS holds, what waits in the queue, and what the finales left in the world
function forgetProgress() { Object.assign(PROGRESS, freshProgress()); ANN.q.length = 0; ANN.owed = 0; for (const s of SECRETS) s.found = s.late = false; Object.assign(ZN, { zone: null, sub: null, candZ: null, candS: null, left: {}, wait: { zone: null, sub: null } }); saveProgress(); finalesSync(); }

// where you stand right now: the land (zone) and, inside it, the smaller place (sub), or null. Read by the ambience and the music.
export const WHERE = { zone: null, sub: null };
// zone / sub: where you are (settled). candZ / candS: where the last reads put you, and since when. left: when you last left each place.
// wait: the banner each kind still owes. until: when the banner on screen ends (game clock, in seconds).
export const ZN = { zone: null, sub: null, candZ: null, sinceZ: 0, candS: null, sinceS: 0, left: {}, wait: { zone: null, sub: null }, until: 0, showing: null, acc: 0, last: null, log: [], dry: false };
export const zoneSettled = () => ZN.zone !== null && ZN.candZ === ZN.zone && ZN.candS === ZN.sub;
// eight points around you: "still within m metres of it" without one rule per shape
const RING = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
const within = (test, p, m) => RING.some(([dx, dz]) => test({ x: p.x + dx * m, y: p.y, z: p.z + dz * m }));
// where you are, holding on to where you were: a place is left only once you are past its edge by the exit margin
export function resolve(p) {
  let { sub, zone } = locate(p);
  if (ZN.sub && !sub && within((q) => subAt(q) === ZN.sub, p, SUB_EXIT_M)) sub = ZN.sub;
  if (sub) zone = sub.zone; else if (ZN.zone && zone !== ZN.zone && within((q) => !subAt(q) && landAt(q) === ZN.zone, p, ZONE_EXIT_M)) zone = ZN.zone;
  return { sub, zone };
}
export const zlog = (...a) => { if (DBG) { ZN.log.push([+simT.toFixed(1), ...a]); document.body.dataset.zlog = JSON.stringify(ZN.log.slice(-60)); } };
// A place says its name: its announcement takes its turn in the one queue (74-queue.js); bannerShow (76-banners.js) draws it when it comes.
// A place you know is only greeted if the screen is free, and if you are still there when its turn comes. force: a test hook, a replay
export function showBanner(kind, place, force = false, also = null) {
  const first = kind.endsWith("first"), big = kind.startsWith("zone");
  // a walk replayed without the world (zoneWalk, 82-map-zones.js): on the game's clock, nothing drawn
  if (ZN.dry) { ZN.until = simT + bnVal(lookOf(momentOf(kind)).ms, { big }) / 1000; zlog("show", kind, place.id); return; }
  announce(first ? (big ? "zone" : "sub") : "known", () => bannerShow(kind, place, also), { tag: place.id, still: first || force ? null : () => ZN[big ? "zone" : "sub"] === place });
}
// What settle() owes goes to the queue: the land first, then the place. A discovery is always announced; a place you know only if you are still there.
export function pumpBanners() {
  if (landingBanner()) return;
  const w = ZN.wait; if (ZN.dry && simT < ZN.until) return;
  if (w.zone) {
    const { place, first } = w.zone; w.zone = null;
    // a place you already know rides on its land's pastille, as a line under its name
    // a land and a place of it found in the same step: one banner says both
    const also = first && w.sub?.first && w.sub.place.zone === place ? w.sub.place : null; if (also) w.sub = null;
    if (first || place === ZN.zone) { if (w.sub && !w.sub.first && place === ZN.zone) w.sub = null; showBanner(first ? "zone-first" : "zone", place, false, also); if (ZN.dry) return; }
  }
  if (w.sub) { const { place, first } = w.sub; w.sub = null; if (first || place === ZN.sub) showBanner(first ? "sub-first" : "sub", place); }
}
export function settle(kind, place, quiet = false) {
  const now = simT, was = ZN[kind]; if (was) ZN.left[was.id] = now;
  ZN[kind] = place; WHERE[kind] = place ? { id: place.id, name: place.name } : null; zlog(kind, place?.id ?? null);
  if (!place) { ZN.wait[kind] = null; return; }
  const book = kind === "zone" ? PROGRESS.zones : PROGRESS.subs, first = !book[place.id];
  if (first) { book[place.id] = new Date().toISOString(); saveProgress(); carnet?.(); }
  // where you begin is no arrival; a place you just left does not greet you again
  if (quiet) return;
  if (first) feed(`${kind === "zone" ? "Contrée découverte" : "Lieu découvert"} : ${place.name}`);
  if (!first && now - (ZN.left[place.id] ?? -AWAY_S - 1) <= AWAY_S) return;
  // found at the arrival, under the welcome: its seal plays now that you come back to it
  const owed = !first && !!PROGRESS.later?.includes(place.id); if (owed) { PROGRESS.later = PROGRESS.later.filter((id) => id !== place.id); saveProgress(); }
  ZN.wait[kind] = { place, first: first || owed };
}
// every frame; reads the position ZONE_HZ times a second
export function zoneTick(dt) {
  if ((ZN.acc += dt) < 1 / ZONE_HZ) return; const step = ZN.acc; ZN.acc = 0;
  // following a thing, riding the pigeon or looking at a « poste »: you are where you were, nothing is announced
  if (S.tp || S.st || S.follow) { ZN.last = null; return; }
  const p = player.position, now = simT, start = ZN.zone === null, r = resolve(p);
  PROGRESS.playedS += step; if (ZN.last) PROGRESS.walkedM += Math.hypot(p.x - ZN.last.x, p.z - ZN.last.z); (ZN.last ??= p.clone()).copy(p);
  if (r.zone !== ZN.candZ) { ZN.candZ = r.zone; ZN.sinceZ = now; }
  if (r.sub !== ZN.candS) { ZN.candS = r.sub; ZN.sinceS = now; }
  if (start) { settle("zone", r.zone, true); if (r.sub) settle("sub", r.sub, true); return; }
  // a sub-zone you know, in the zone you are in, waits a little longer: walking through it says nothing
  const known = r.sub && PROGRESS.subs[r.sub.id] && r.sub.zone === ZN.zone;
  if (r.sub !== ZN.sub && now - ZN.sinceS >= (known ? PASS_S : ENTER_S)) {
    // a sub-zone brings its zone with it
    if (r.sub && r.sub.zone !== ZN.zone) { if (ZN.sub) settle("sub", null); settle("zone", r.sub.zone); }
    settle("sub", r.sub);
  }
  if (r.zone !== ZN.zone && now - ZN.sinceZ >= ENTER_S) { if (ZN.sub && ZN.sub.zone !== r.zone) settle("sub", null); settle("zone", r.zone); }
  pumpBanners();
}
// test hook (#zone=Name[&first]): the banner of a place, by its name
export function arrive(name, first) { const z = ZONES.find((x) => x.name === name), s = SUBS.find((x) => x.name === name); showBanner((z || !s ? "zone" : "sub") + (first ? "-first" : ""), z ?? s ?? { id: "test", name, zone: ZONES[0] }, true); }

/* ---------- the notebook: secrets found, ARCHIVE units met, places discovered ---------- */
export const bookOpen = () => $("#book").style.display === "flex";
// the page it is open at (test hook: #book=arch, #book=lieux)
export let BOOK;
export function drawBook() {
  const n = SECRETS.filter((s) => s.found).length, zn = Object.keys(PROGRESS.zones).length, sn = SUBS.filter((s) => PROGRESS.subs[s.id]).length;
  const zone = (z) => {
    const ok = !!PROGRESS.zones[z.id], got = z.subs.filter((s) => PROGRESS.subs[s.id]), left = z.subs.length - got.length;
    return html`<div class="z${ok ? " ok" : ""}"><i></i><b>${ok ? z.name : "? ? ?"}</b>${z.subs.length ? html`<em>${got.length} sur ${z.subs.length}</em>` : ""}<div class="zs">${got.map((s) => html`<span>${s.name}</span>`)}${ok && left > 0 ? html`<span class="no">${left} à découvrir</span>` : ""}</div></div>`;
  };
  // three pages: the secrets, the nine ARCHIVE (78-archives.js), the lands and their places
  const pages = {
    sec: [`Secrets ${n}/${SECRETS.length}`, () => html`<h3>Secrets : ${n} sur ${SECRETS.length}</h3>${bookFinale()}${SECRETS.map((s) => html`<div class="s${s.found ? " ok" : ""}"><i></i><b>${s.found ? s.name : "? ? ?"}</b><p>${s.found ? s.text() : s.hint}</p></div>`)}`],
    arch: [`ARCHIVE ${archCount()}/${ARCH_N}`, bookArchives],
    lieux: [`Lieux ${sn}/${SUBS.length}`, () => html`<h3>Contrées : ${zn} sur ${ZONES.length}</h3><h3 class="r">Lieux : ${sn} sur ${SUBS.length}</h3>${bookPlaces()}${ZONES.map(zone)}`],
  };
  put($("#book .in"), html`<h2>Carnet</h2><div class="tabs">${Object.entries(pages).map(([k, [l]]) => html`<button data-pg="${k}" aria-pressed="${String(k === BOOK.page)}">${l}</button>`)}</div>${pages[BOOK.page][1]()}<div class="act"><button id="bclose">Fermer</button></div>`);
  $("#book .in").querySelectorAll("[data-pg]").forEach((x) => (x.onclick = () => { BOOK.page = x.dataset.pg; snd("bookFlip2", null, 0.5); drawBook(); }));
  $("#bclose").onclick = toggleBook;
  bookLayout();
}
export function toggleBook() { const el = $("#book"), on = !bookOpen(); el.style.display = on ? "flex" : "none"; if (on) drawBook(); snd(on ? "bookOpen" : "bookClose", null, 0.6); }

// the one way back to the first day: places, secrets, the map's bird, time played and metres walked are all in PROGRESS (75-places.js)
export function resetProgress() { forgetProgress(); carnet(); if (mapOpen()) drawMap(); }

export function init() {
// the town is wherever salons stand. TOWN: the box around the first two streets, their salons and the private cabins, wider by the exit margin; to the
// north it starts where the drawbridge ends. TOWN_MORE: what grew past it, house by house and street by street (one box would swallow the farm and the fields)
TOWN = (() => { const q = [-86, ROADS[0], 90, ROADS[1]], near = (b) => b.kind === "private" || (b.kind === "salon" && b.z0 < ROADS[1] + SETBACK + 1 && Math.abs(b.mid.x) < 90); for (const b of buildings) if (near(b)) { q[0] = Math.min(q[0], b.x0); q[1] = Math.min(q[1], b.z0); q[2] = Math.max(q[2], b.x0 + b.w); q[3] = Math.max(q[3], b.z0 + b.d); } q[3] = Math.max(q[3], ROADS[1] + STREET_W); return [q[0] - 6, MZ + 3, q[2] + 6, q[3] + 6]; })();
TOWN_MORE = [...TOWN_CLEAR];
// Zones. The first whose shape holds wins and the last one holds everywhere: every point of the map has exactly one zone.
// `at` is where the name is written on the map's zone layer.
ZONE_DEFS = [
  { id: "castle", name: "Le château", color: "#d9a520", at: [0, -52], shape: (p) => (Math.abs(p.x) < MX && Math.abs(p.z) < MZ) || (Math.abs(p.x) < 6 && p.z >= MZ && p.z < MZ + 3) || nearSewer(p.x, p.z) || inSewers2(p) },
  { id: "town", name: "Le bourg des salons", color: "#b3202f", at: [0, 102], shape: (p) => inRect(...TOWN)(p) || TOWN_MORE.some((q) => inRect(...q)(p)) },
  { id: "foothills", name: "Les contreforts", color: "#8d8d99", at: [0, -206], shape: (p) => mountAt(p.x, p.z) > 3 },
  { id: "rust-woods", name: "Les bois roux", color: "#d9772b", at: [136, 40], shape: landIs(1) },
  { id: "pine-woods", name: "La pinède noire", color: "#2f8f6b", at: [84, -140], shape: landIs(2) },
  { id: "cherry-woods", name: "Le bois des cerisiers", color: "#e58fb6", at: [-132, -44], shape: landIs(3) },
  { id: "orchards", name: "Les vergers", color: "#b7c23a", at: [-40, 156], shape: landIs(4) },
  { id: "meadows", name: "Les prés du Royaume", color: "#5fb04a", at: [-84, 10], shape: () => true },
];
// Sub-zones placed by hand. The first whose shape holds wins (the islet before the lake, the cave before the waterfall).
// Wherever a sub-zone holds, the zone is its parent: a sub-zone never straddles two zones.
SPOT_DEFS = [
  { id: "sewers", name: "Les égouts", parent: "castle", shape: (p) => (p.y < -1 && nearSewer(p.x, p.z)) || inSewers2(p) },
  { id: "drawbridge", name: "Le pont-levis", parent: "castle", shape: (p) => Math.abs(p.x) < 6 && p.z >= CZ && p.z < MZ + 3 },
  { id: "well", name: "Le puits", parent: "castle", shape: nearP(0, 12, 5) },
  { id: "voice-tents", name: "Les tentes des vocaux", parent: "town", shape: (p) => TENTS.some((t) => Math.abs(p.x - t.x) < 4 && Math.abs(p.z - t.z) < 4) },
  { id: "cave", name: "La grotte", parent: "cherry-woods", shape: (p) => p.y < 4 && p.x > -188 && p.x < -173 && p.z > -88 && p.z < -80 },
  { id: "willow-islet", name: "L'îlot du saule", parent: "cherry-woods", shape: nearP(-126, -18, 5) },
  { id: "waterfall", name: "La cascade", parent: "cherry-woods", shape: nearP(-166, -78, 20) },
  { id: "lake", name: "Le lac", parent: "cherry-woods", shape: (p) => ((p.x + 122.5) / 34) ** 2 + ((p.z + 18.5) / 27) ** 2 < 1 },
  { id: "graveyard", name: "Le cimetière des fragments", parent: "pine-woods", shape: inRect(100, -124, 136, -92) },
  { id: "stone-circle", name: "Le cercle de pierres", parent: "meadows", shape: nearP(-134, 126, 13) },
  { id: "mill", name: "Le moulin", parent: "meadows", shape: nearP(-112, 63, 17) },
  { id: "farm", name: "La ferme", parent: "orchards", shape: inRect(20, 134, 98, 170) },
  { id: "south-pass", name: "Le col du Sud", parent: "orchards", shape: (p) => p.z > 176 && Math.abs(p.x) < 34 },
  { id: "watchtower", name: "La tour du guet", parent: "meadows", shape: nearP(160, -20, 15) },
  { id: "belvedere", name: "Le belvédère", parent: "foothills", shape: (p) => p.y > 10 && p.x > -13 && p.x < 16 && p.z < -185 },
];
ZONES = ZONE_DEFS.map((z) => ({ ...z, subs: [] }));
zoneById = Object.fromEntries(ZONES.map((z) => [z.id, z]));
// Every building you can enter is a sub-zone of the zone its door opens on: a building added later needs nothing here.
// Its id is its kind (one of a kind in the castle) or, for a salon, the channel's own id (the prototype has only names).
SUBS = [
  ...buildings.filter((b) => !b.closed).map((b) => ({ id: b.kind === "salon" ? `salon-${b.c.id ?? slugId(b.c.name)}` : b.kind, name: b.name, b, zone: landAt(b.door.clone().addScaledVector(b.out, 1.6)), shape: (p) => p.x > b.x0 && p.x < b.x0 + b.w && p.z > b.z0 && p.z < b.z0 + b.d })),
  ...SPOT_DEFS.map((s) => ({ ...s, zone: zoneById[s.parent] })),
];
{ const ids = new Set(); for (const s of SUBS) { if (ids.has(s.id)) s.id += "-" + slugId(s.name); ids.add(s.id); s.zone.subs.push(s); } }
subById = Object.fromEntries(SUBS.map((s) => [s.id, s]));
// test hooks that make up a progress (lastsecret, lastplace, met=, metall, annq): nothing of it is saved
PROGRESS_SIM = /lastsecret|lastplace|metall|[#&]met=|annq|pethint/.test(HASH);
PROGRESS = freshProgress();
loadProgress();
addEventListener("pagehide", saveProgress);
// the page it is open at (test hook: #book=arch, #book=lieux)
BOOK = { page: ["arch", "lieux"].includes(hv("book")) ? hv("book") : "sec" };
set_carnet(() => { $("#bbook span").textContent = `Carnet ${Math.max(0, SECRETS.filter((s) => s.found).length - ANN.owed)}/${SECRETS.length}`; if (bookOpen()) drawBook(); });
carnet(); $("#bbook").onclick = toggleBook; $("#book").onclick = (e) => { if (e.target.id === "book") toggleBook(); };
}
