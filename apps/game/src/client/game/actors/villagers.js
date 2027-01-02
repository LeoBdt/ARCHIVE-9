import { atOnce, whenBuilt } from "../engine/slices.js";
import { $, T, V, fr, hash, pick, rng, short } from "../engine/boot.js";
import { CH, GUESTS, READ_AT, SERVER, VOICE, seedOf } from "../data/server-data.js";
import { HASH, HIT, S, Vox, add, dispose, dyn, hv, mesh, simT } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { ROADS } from "../world/town.js";
import { MZ } from "../world/land.js";
import { fiche } from "../ui/info-sheet.js";
import { buildings, oneDec } from "../world/buildings.js";
import { OUT_ST, archives } from "../world/castle.js";
import { SECRETS } from "../world/surroundings.js";
import { GATE_BOARD, SQUARE, drawColumn, drawGate, drawSquare, whenFr } from "../world/square.js";
import { BOND, MEMBERS, affinityOf, bondOf, dayFr, faceOf, memberOf } from "./member-looks.js";
import { laneOf } from "./gait.js";
import { photoStart } from "./photo-screen.js";
import { after, bodies, movers, person, player, salonSeat, seatSalon, stride, villagers, visitors } from "./people.js";
import { walk } from "../data/flows.js";
import { enterSt, follow, unfollow } from "../camera/views.js";
import { PROGRESS, SUBS, ZONES, freshProgress, secretId } from "../world/places.js";
import { freeBench, seatFree, villagerSit } from "./seats.js";
import { html } from "../../ui/html.ts";
import { SAVES } from "../../net/saves.ts";
import { SITE, siteWord } from "../../net/site.ts";

/* ---------- villagers: every member once, where the data puts him ---------- */
// Where a member is: the first of these that holds.
//   1. he plays the game right now: he IS his player (a lantern in his hand, his name over his head), never a villager too
//      A member who never came into the game isn't met in it: none of the next ones holds for him
//   2. he is in a voice channel: at the voice tents (voice is now; a message is minutes ago)
//   3. he wrote less than 5 min ago (HOUSE_MIN, the owner's rule): in the house of the salon he wrote in last, at its table
//   4. he wrote, or left the game, less than 24 rolling hours ago (AWAKE_MIN): he is out for a stroll, on the roads and the benches.
//      He walks out of the house when his 5 minutes are up, and walks back in when he writes again.
//   5. longer ago: not shown at all, until he writes or plays. The gate board counts him among the members, not the awake.
// The bots follow the same rule, and are always there (Léo, 28/12).
// (`here` keeps the site's own 45 min, royaume.ts HERE_MS: the boards that say « here » read it, the villagers do not.)
// 2 and 4 come with the snapshot (voice.channels[].members, people[].last), 1 from the players of the game server.
const HERE_MIN = 45;
const HOUSE_MIN = 5;
export const AWAKE_MIN = 24 * 60;
let VSPEED;
let LOAD_MS;
// the villagers' clock (vfast=N: N times faster, to watch someone leave a table, stroll, then go)
export const vclock = () => LOAD_MS + simT * 1000 * VSPEED;
let MIDNIGHT;
// (55-flows.js has salons(), but it comes later)
export let SALONS;
let salonOf;
// vn=N: exactly N members awake, their last messages spread over the 24 hours, denser near now (the cube of an even spread: 15 % of them under
// 5 min, about what 40 awake members give on a busy evening). Members are made up past the sample's own; vn=0: everyone has been away for days
let VN;
// the players of a made-up server (dev/design-extras.js): empty for the real one
let SIM_PLAYERS;
function placeOf(m) {
  if (m.playing) return "player";
  if (!m.bot && !m.played) return "home";
  if (!m.bot) { const i = VOICE.findIndex(([, who]) => who.includes(m.name)); if (i >= 0) return "voice:" + i; }
  const L = m.last, ago = L?.b ? (vclock() - L.at) / 60000 : Infinity;
  if (ago < HOUSE_MIN) return "seat:" + L.c.id;
  return Math.min(ago, m.playedAt ? (vclock() - m.playedAt) / 60000 : Infinity) < AWAKE_MIN ? "walk" : "home";
}
// walkers: everyone awake who is not at a table or a tent is on the roads, whatever their number: nobody is hidden (decided 25/12; there was a
// cap of one walker per 8 m of road, 82 here, the rest sent home). What it costs: tools/walkperf.mjs
// walkers: whoever is outdoors by himself, name -> his figure (strolling, on a bench, coming out of a house or going back into one)
let placedOnce = false;
export const walkers = new Map();
export let tentFolk;
export const placeAll = () => atOnce(placing());
function* placing() {
  for (const c of CH) { for (const n of Object.keys(c.at)) { const ago = (vclock() - c.at[n]) / 60000; if (ago >= HERE_MIN) { Reflect.deleteProperty(c.at, n); Reflect.deleteProperty(c.ago, n); } else c.ago[n] = ago; } c.here = Object.keys(c.at).sort((a, b) => c.at[b] - c.at[a]); }
  const want = new Map(MEMBERS.map((m) => [m, placeOf(m)]));
  const followed = S.follow?.userData.villager ? S.follow.userData.name : null;
  for (const b of SALONS) {
    yield;
    const g = MEMBERS.filter((m) => { return want.get(m) === "seat:" + b.c.id && !walkers.has(m.name) && (!placedOnce || (b.guests ?? []).includes(m.name) || m.arrived === b); }).sort((x, y) => y.last.at - x.last.at), key = g.map((m) => m.name).join();
    if (key !== b.vkey) {
      // whoever leaves gets up from where he sat (strollOut), the others keep their seats (seatSalon, 50-people.js)
      const left = (b.guests ?? []).filter((n) => !g.some((m) => m.name === n)).map((n) => [n, b.folk.find((p) => p.userData.name === n)?.position.clone()]);
      b.vkey = key; b.guests = g.map((m) => m.name); seatSalon(b); g.forEach((m) => (m.arrived = null));
      for (const [n, at] of left) { const m = memberOf.get(n), p = want.get(m); if (at && (p === "walk" || p?.startsWith("seat:"))) { const f = walker(m, at.setY(0)); f.userData.busy = true; walk(f, houseWay(b, at).reverse(), GO_SPEED, () => { f.userData.busy = false; if (f.userData.inb) goIn(f, f.userData.inb); else stroll(f); }); } }
    }
  }
  VOICE.forEach(([, who], i) => {
    const t = tentFolk[i], names = who.filter((n) => want.get(memberOf.get(n)) === "voice:" + i), key = names.join(); if (key === t.key) return; t.key = key;
    t.folk.forEach(unplace); t.folk = [];
    // around the bench of the tent: three by it, then rows in front (prod: as many as the channel holds)
    const tent = OUT_ST.tents.hots[i]?.position ?? V(-26, 0, 38);
    names.forEach((n, k) => { const pos = k < 3 ? V(tent.x - 1.2 + k * 1.2, 0, tent.z - 0.6 + (k % 2) * 0.9) : V(tent.x - 2.4 + ((k - 3) % 5) * 1.2, 0, tent.z + 3.4 + Math.floor((k - 3) / 5) * 1.1); const p = placeFigure(n, pos); p.lookAt(tent.x, 0, tent.z - 0.1); t.folk.push(p); });
  });
  for (const [n, p] of walkers) { const w = want.get(memberOf.get(n)); if (w !== "walk" && !w.startsWith("seat:")) { unplace(p); walkers.delete(n); } }
  for (const [m, p] of want) {
    yield;
    const f = walkers.get(m.name);
    if (p === "walk") { if (f) f.userData.inb = null; else { const g = walker(m, roadPoint(rng(seedOf(m.name) + 3))); after(Math.random() * 4, () => stroll(g)); } }
    // he wrote: back to that house. Away until now, he comes in by the nearest end of the road
    else if (p.startsWith("seat:")) { const b = m.last.b; if ((b.guests ?? []).includes(m.name)) continue; const g = f ?? walker(m, V(b.mid.x < 0 ? -84 : 88, 0, b.road.z)); if (g.userData.inb !== b) { g.userData.inb = b; if (!g.userData.busy) goIn(g, b); } }
  }
  placedOnce = true;
  if (followed && !S.follow?.parent) { const p = figureOf(followed); if (p) follow(p); }
  if (HASH.includes("vcheck")) document.body.dataset.vcheck = JSON.stringify(Object.fromEntries([...want].filter(([, p]) => p !== "home").map(([m, p]) => [m.name, p])));
}
// a figure who walks by himself
function walker(m, at) { const f = placeFigure(m.name, at); f.userData.lane = laneOf(m.name); walkers.set(m.name, f); bodies.push([f, f.userData.q]); return f; }
export const figureOf = (n) => villagers.find((p) => p.userData.name === n && p.parent);
// a figure outside the salons (the tents, the roads): in your way like anyone
function placeFigure(n, pos) {
  const p = person(n); p.position.copy(pos); add(p); villagers.push(p); dressVillager(p);
  const q = [0, 0, 0, 0, 0, 0]; dyn.push(q); p.userData.q = q; q.splice(0, 6, pos.x - 0.35, 0, pos.z - 0.3, pos.x + 0.35, 1.9, pos.z + 0.3);
  return p;
}
function unplace(p) {
  const i = villagers.indexOf(p); if (i >= 0) villagers.splice(i, 1);
  const q = p.userData.q, k = dyn.indexOf(q); if (k >= 0) dyn.splice(k, 1); const j = bodies.findIndex((x) => x[0] === p); if (j >= 0) bodies.splice(j, 1);
  for (const mv of movers) if (mv.o === p) movers.delete(mv);
  seatFree(p); p.userData.gone = true; dispose(p);
}
// what every member's figure carries: his bond on his left arm, the box the mouse finds, his short line, his card
export function dressVillager(p) {
  const n = p.userData.name, m = memberOf.get(n); if (!m || p.userData.villager) return; p.userData.villager = true;
  const L = p.userData.limbs;
  if (!m.bot && L) { const band = mesh(0.22, 0.12, 0.28, BOND[bondOf(affinityOf(n) ?? 0)][1]); band.position.y = -0.16; band.castShadow = false; L[2].add(band); }
  const hit = new T.Mesh(new T.BoxGeometry(0.9, 2, 0.9), HIT); hit.position.y = 1; hit.userData.thing = p; p.add(hit);
  Object.assign(p.userData, { tip: () => fiche(n, whereNow(m)), cap: () => html`<span class=k>${n}</span> : ${whereNow(m)}`, card: () => villagerCard(m) });
}
const salonName = (c) => short(c.name);
function whereNow(m) {
  const p = placeOf(m), at = p.split(":")[1];
  if (p === "player") return "joue en ce moment";
  if (p.startsWith("voice")) return `en vocal, ${VOICE[+at][0]}`;
  if (p.startsWith("seat")) return walkers.has(m.name) ? `rentre à ${salonName(m.last.c)}` : `à la table de ${salonName(m.last.c)}`;
  return p === "walk" ? (walkers.get(m.name)?.userData.seat ? "assis sur un banc" : "se promène dans le bourg") : "absent depuis plus de 24 h";
}
function lastLine(m) {
  const L = m.last; if (!L) return "il y a plus de 24 h";
  const ago = (vclock() - L.at) / 60000, d = new Date(Date.now() - (vclock() - L.at));
  return `dans ${salonName(L.c)}, ${ago < 1 ? "à l'instant" : ago < 60 ? `il y a ${Math.floor(ago)} min` : whenFr(d)}`;
}
function villagerCard(m) {
  const n = m.name;
  if (m.bot) return html`<div class="vc">${faceOf(m)}<div><h2>${n}</h2><p class="tag">Un bot du serveur, ${whereNow(m)}.</p></div></div><dl><dt>Dernier message</dt><dd>${lastLine(m)}</dd></dl>`;
  const a = affinityOf(n), [bl, bc] = BOND[bondOf(a ?? 0)], held = SITE.dossier(m.id).read(), t = held.data?.top;
  return html`${[html`<div class="vc">${faceOf(m)}<div><h2>${n}</h2>${!t ? html`<p class="tag">${siteWord(held)}</p>` : t.tagline ? html`<p class="tag">« ${t.tagline} »</p>` : ""}</div></div>`,
    html`<p class="bond" data-css="--c:${bc}"><i></i>${bl}<span>affinité ${(a ?? 0) > 0 ? "+" : ""}${a ?? 0}</span></p>`,
    html`<dl><dt>Où</dt><dd>${whereNow(m)}</dd><dt>Dernier message</dt><dd>${lastLine(m)}</dd><dt>Fragments</dt><dd>${m.ds.items.length}</dd>${t ? html`<dt>Messages</dt><dd>${fr(m.messages)} archivés</dd><dt>Connu</dt><dd>depuis le ${dayFr(new Date(t.since))}</dd>` : ""}</dl>`,
    t?.peers.length ? html`<h3>Parle surtout avec</h3><p>${t.peers.map(([x, k]) => `${x} (${fr(k)})`).join(", ")}<br><em>réponses et mentions, 90 derniers jours</em></p>` : "",
    archives.shelves.some((s) => s.ds.name === n) ? html`<div class="made"><button data-shelf="${n}">Aller à son étagère</button></div>` : ""]}`;
}
// his shelf in the archives, from the card (the same way a flow's « made » button opens a « poste »)
function toShelf(n) { const s = archives.shelves.find((x) => x.ds.name === n); if (!s) return; snd("metalClick", null, 0.4); unfollow(); enterSt(s.st); }
// someone wrote in a salon (said() calls this for every letter): the place he is at follows the message
export function wrote(b, who) {
  const m = memberOf.get(who), c = b?.c; if (!m || !c || m.playing) return;
  const was = placeOf(m); c.at[who] = vclock(); c.ago[who] = 0; if (!c.here.includes(who)) c.here.unshift(who);
  if (!m.bot && (m.last?.at ?? 0) >= MIDNIGHT) m.today++; else if (!m.bot) m.today = 1;
  m.last = { c, b, at: vclock() };
  if (placeOf(m) !== was || !(b.guests ?? []).includes(who)) placeAll();
}

// who plays right now, by their id: they come, their villager goes, and back
export function plays(ids) { for (const m of MEMBERS) { m.playing = !m.bot && ids.has(m.id); if (m.playing) m.played = true; } placeAll(); }
// someone came to the server, or left it, while you play
export function settle(id, name) {
  if (memberOf.has(name)) return; const m = { id, name, bot: false, ds: { id, name, items: [] }, seen: null, last: null, today: 0, played: !SAVES.account }; MEMBERS.push(m); memberOf.set(name, m);
}
export function depart(name) {
  const m = memberOf.get(name); if (!m) return; MEMBERS.splice(MEMBERS.indexOf(m), 1); memberOf.delete(name);
  const f = walkers.get(name); if (f) { walkers.delete(name); unplace(f); } for (const [, who] of VOICE) if (who.includes(name)) who.splice(who.indexOf(name), 1);
  placeAll();
}

/* --- the walk of those who wander: along the bourg's roads, from a door to the square to another door --- */
// each road a line; a walker keeps to his side of it (lane, 1.6 off the middle of a 6 m road)
let H_ROADS;
let V_ROAD;
function roadPoint(r) { if (r() < 0.25) return V(0, 0, V_ROAD.z0 + r() * (V_ROAD.z1 - V_ROAD.z0)); return V(-80 + r() * 164, 0, pick(H_ROADS, r)); }
// which road a point stands by: a crossing road (its z) or the main road ("v")
export const roadOf = (p) => { let best = "v", bd = Math.abs(p.x) + (p.z < V_ROAD.z0 || p.z > V_ROAD.z1 ? 99 : 0); for (const rz of H_ROADS) { const d = Math.abs(p.z - rz); if (d < bd) { bd = d; best = rz; } } return best; };
// the way from a point outdoors to another beside a road (bR: that road): along his lane, through the crossings
function roadWay(p, to, bR) {
  const lane = p.userData.lane, on = (q, rd) => (rd === "v" ? V(lane, 0, q.z) : V(q.x, 0, rd + lane)), cross = (rz) => V(lane, 0, rz + lane), a = roadOf(p.position), pts = [on(p.position, a)];
  if (a !== bR) { if (a !== "v") pts.push(cross(a)); if (bR !== "v") pts.push(cross(bR)); }
  pts.push(on(to, bR), to); return pts.filter((q, i) => i === 0 || q.distanceTo(pts[i - 1]) > 1);
}
// from a house's door to a seat of its table: the lane inside the door, then round the table behind the stools
function houseWay(b, seat) {
  const out = b.door.clone().addScaledVector(b.out, 1.4).setY(0), inn = b.door.clone().addScaledVector(b.out, -2.4).setY(0), s = b.seats[0], way = [out, inn];
  if (s?.sit) { const c = s.to, rx = Math.max(...b.seats.map((q) => Math.abs(q.p.x - c.x))) + 0.3, rz = Math.max(...b.seats.map((q) => Math.abs(q.p.z - c.z))) + 0.3, end = Math.atan2((seat.z - c.z) / rz, (seat.x - c.x) / rx), a0 = b.out.z > 0 ? 2.3 : -2.3; for (let k = 0, n = Math.max(1, Math.ceil(Math.abs(end - a0) / 0.6)); k <= n; k++) { const a = a0 + ((end - a0) * k) / n; way.push(V(c.x + rx * Math.cos(a), 0, c.z + rz * Math.sin(a))); } }
  way.push(seat.clone().setY(0)); return way;
}
// someone who goes somewhere is quicker than someone who strolls (1.9 to 2.5)
const GO_SPEED = 3.6;
// he wrote: he gets up, walks back to the house and takes a seat (placeAll then seats him with the others)
function goIn(f, b) {
  if (f.userData.gone) return; for (const mv of movers) if (mv.o === f) movers.delete(mv);
  seatFree(f); f.position.y = 0; stride(f, 0, 0); f.userData.busy = true;
  const m = memberOf.get(f.userData.name), i = salonSeat(b, m.name), at = b.seats[i]?.p ?? b.mid, out = b.door.clone().addScaledVector(b.out, 1.4).setY(0);
  walk(f, [...(f.position.distanceTo(out) < 5 ? [] : roadWay(f, out, b.road.z)), ...houseWay(b, at)], GO_SPEED, () => {
    f.userData.busy = false; if (f.userData.gone) return;
    // he wrote elsewhere on the way, or stayed so long on the road that his 5 minutes are over
    if (f.userData.inb && f.userData.inb !== b) { b.taken?.delete(m.name); return goIn(f, f.userData.inb); } if (!f.userData.inb) { b.taken?.delete(m.name); return walk(f, houseWay(b, at).reverse(), GO_SPEED, () => stroll(f)); }
    const seen = S.follow === f; walkers.delete(m.name); unplace(f); m.arrived = b; placeAll(); if (seen) { const p = figureOf(m.name); if (p) follow(p); }
  });
}
// those who may write in b from outside: they stroll, wrote there last, and the site still counts them there (45 min)
export const strollersOf = (b) => [...walkers].filter(([n]) => { const L = memberOf.get(n).last; return L?.b === b && vclock() - L.at < HERE_MIN * 60000; }).map(([n]) => n);
export function stroll(p) {
  if (p.userData.gone || p.userData.busy || p.userData.inb) return; for (const mv of movers) if (mv.o === p) return; seatFree(p); p.position.y = 0;
  const r = Math.random, k = r();
  // a bench now and then: he sits a while (villagerSit, 85-seats.js), if a place is free
  if (r() < 0.3) { const q = freeBench(p); if (q) { q.who = p; p.userData.seatTo = q; const pre = V(q.out.x, 0, q.out.z); return walk(p, [...roadWay(p, pre, q.road), q.out.clone()], 1.9 + (seedOf(p.userData.name) % 5) * 0.15, () => { if (p.userData.gone) return; if (q.who !== p) return stroll(p); /* another player took it meanwhile */ villagerSit(p, q); after(25 + r() * 60, () => { if (p.userData.seat === q) stroll(p); }); }); } }
  // a salon's door, the square, or somewhere along a road
  let to, door = null;
  if (k < 0.45) { const b = pick(SALONS); door = b; to = b.door.clone().addScaledVector(b.out, 1.4); }
  else if (k < 0.65) to = V(SQUARE.c.x - 2 + r() * 4, 0, SQUARE.rz + SQUARE.sz * 3.6);
  else to = roadPoint(r);
  const bR = door ? door.road.z : roadOf(to);
  walk(p, roadWay(p, to, bR), 1.9 + (seedOf(p.userData.name) % 5) * 0.15, () => { if (door) p.lookAt(door.door.x, 0, door.door.z); after(5 + r() * 12, () => stroll(p)); });
}

/* --- players: a lantern in the hand, the name over the head (players only), the card of their game --- */
// One sign, the lantern: a crown would say rank (owner, admin), an outline is lost at the game's low resolution and costs a second pass;
// a lantern says « a traveller », lights up at night, is one glowing box, and you carry one too: you learn the sign on yourself.
export function giveLantern(p) {
  const L = p.userData.limbs; if (!L) return; const v = new Vox();
  v.box(-0.02, -0.8, -0.02, 0.04, 0.16, 0.04, "#2b2b35").box(-0.18, -0.86, -0.18, 0.36, 0.06, 0.36, "#2b2b35").box(-0.15, -1.2, -0.15, 0.3, 0.34, 0.3, "#ffc46b", "hand").box(-0.18, -1.26, -0.18, 0.36, 0.06, 0.36, "#2b2b35");
  L[3].add(v.build(false));
}
// the game of those players, shaped like PROGRESS (75-places.js)
const SIM_PROGRESS = new Map();
function simProgress(n) {
  if (SIM_PROGRESS.has(n)) return SIM_PROGRESS.get(n);
  const r = rng(hash(n) + 23), p = freshProgress(), nz = 3 + Math.floor(r() * 4), now = Date.now(), stamp = (k) => new Date(now - (k * 37 + r() * 30) * 60000).toISOString();
  ZONES.slice(0, nz).forEach((z, i) => { p.zones[z.id] = stamp(nz * 3 - i); z.subs.slice(0, 1 + Math.floor(r() * 4)).forEach((s, j) => (p.subs[s.id] = stamp(nz * 3 - i - j * 0.3))); });
  SECRETS.slice(0, Math.floor(r() * 4)).forEach((s, i) => (p.secrets[secretId(s)] = stamp(i * 5 + 2)));
  p.playedS = 1800 + Math.floor(r() * 9000); p.walkedM = 2000 + Math.floor(r() * 14000);
  SIM_PROGRESS.set(n, p); return p;
}
const agoHm = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : `${Math.floor(s / 60)} min`);
function playerCard(n) {
  const p = simProgress(n), m = memberOf.get(n), sn = Object.keys(p.subs).length, last = discoveries(n, p)[0];
  return html`${[html`<div class="vc">${m ? faceOf(m) : ""}<div><h2>${n}</h2><p class="tag">joue en ce moment</p></div></div>`,
    html`<dl><dt>Contrées</dt><dd>${Object.keys(p.zones).length} sur ${ZONES.length}</dd><dt>Lieux</dt><dd>${sn} sur ${SUBS.length}</dd><dt>Secrets</dt><dd>${Object.keys(p.secrets).length} sur ${SECRETS.length}</dd><dt>Temps de jeu</dt><dd>${agoHm(p.playedS)}</dd><dt>À pied</dt><dd>${oneDec(p.walkedM / 1000)} km</dd>${last ? html`<dt>Dernière découverte</dt><dd>${last.text}, ${whenFr(last.at)}</dd>` : ""}</dl>`]}`;
}
// what was found, by its title: never when, where or how. A secret's name is a hint: it only says that it is one
const TITLED = { zone: ["contrée découverte", (id) => ZONES.find((z) => z.id === id)?.name], sub: ["lieu découvert", (id) => SUBS.find((s) => s.id === id)?.name] };
function titled(who, kind, id) { if (kind === "secret") return [{ who, short: "un secret", text: "un secret trouvé" }]; const [what, nameOf] = TITLED[kind], short = nameOf(id); return short ? [{ who, short, text: `${what} : ${short}` }] : []; }
// one player's, newest first
const discoveries = (who, p) => Object.entries({ zone: p.zones, sub: p.subs, secret: p.secrets }).flatMap(([kind, book]) => Object.entries(book).flatMap(([id, at]) => titled(who, kind, id).map((d) => ({ ...d, at: new Date(at) })))).sort((a, b) => b.at - a.at);
// the guest book, newest first: the site's list (GUESTS), under what you found since it was read. Without accounts, only yours
export function guestBook() {
  const yours = discoveries("Toi", PROGRESS).filter((d) => !SAVES.account || d.at > READ_AT);
  return [...[...yours, ...SIM_PLAYERS.flatMap((n) => discoveries(n, simProgress(n)))].sort((a, b) => b.at - a.at), ...GUESTS.flatMap((g) => titled(g.who, g.kind, g.id))];
}
const villageTick = () => { placeAll(); after(2, villageTick); }, squareTick = () => { drawSquare(); drawColumn(); drawGate(); after(0.5, squareTick); };

export function* init() {
/* ---------- villagers: every member once, where the data puts him ---------- */
// Where a member is: the first of these that holds.
//   1. he plays the game right now: he IS his player (a lantern in his hand, his name over his head), never a villager too
//   2. he is in a voice channel: at the voice tents (voice is now; a message is minutes ago)
//   3. he wrote less than 5 min ago (HOUSE_MIN, the owner's rule): in the house of the salon he wrote in last, at its table
//   4. he wrote, or left the game, less than 24 rolling hours ago (AWAKE_MIN): he is out for a stroll, on the roads and the benches.
//      He walks out of the house when his 5 minutes are up, and walks back in when he writes again.
//   5. longer ago: not shown at all, until he writes or plays. The gate board counts him among the members, not the awake.
// The bots follow the same rule, and are always there (Léo, 28/12).
// (`here` keeps the site's own 45 min, royaume.ts HERE_MS: the boards that say « here » read it, the villagers do not.)
// 2 and 4 come with the snapshot (voice.channels[].members, people[].last), 1 from the players of the game server.
VSPEED = Math.max(1, +hv("vfast") || 1);
LOAD_MS = Date.now();
MIDNIGHT = (() => { const d = new Date(), p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d).split(":").map(Number); return LOAD_MS - (p[0] * 60 + p[1]) * 60000 - d.getSeconds() * 1000; })();
// (55-flows.js has salons(), but it comes later)
SALONS = buildings.filter((b) => b.kind === "salon");
salonOf = new Map(SALONS.map((b) => [b.c, b]));
// when each one last wrote in each salon (prod: here[].at), from the sample's "minutes ago"
for (const c of CH) { c.at = {}; for (const n of c.here) c.at[n] = LOAD_MS - c.ago[n] * 60000; }
// vn=N: exactly N members awake, their last messages spread over the 24 hours, denser near now (the cube of an even spread: 15 % of them under
// 5 min, about what 40 awake members give on a busy evening). Members are made up past the sample's own; vn=0: everyone has been away for days
VN = hv("vn") != null && hv("vn") !== "" ? Math.max(0, +hv("vn") || 0) : null;
if (VN !== null) {
  for (const c of CH) { c.here = []; c.at = {}; c.ago = {}; } VOICE.forEach((v) => (v[1].length = 0));
  for (let i = MEMBERS.filter((m) => !m.bot).length; i < VN + visitors.length; i++) { const m = { name: `Membre ${i + 1}`, bot: false, ds: { name: `Membre ${i + 1}`, items: [] } }; MEMBERS.push(m); memberOf.set(m.name, m); }
  SERVER.members = MEMBERS.filter((m) => !m.bot).length; const players = visitors.map((v) => v.userData.name);
  MEMBERS.filter((m) => !m.bot && !players.includes(m.name)).forEach((m, i) => (m.simAgo = i < VN ? AWAKE_MIN * ((i + 0.5) / VN) ** 3 : AWAKE_MIN * (1.5 + i % 9)));
}
// the latest salon of each member: where he is still « here », else his last message of the last 24 hours (the bots too: they stroll like anyone,
// decided 25/12). vn=N makes them up
for (const m of MEMBERS) {
  let best = null; for (const c of CH) if (c.at[m.name] && (!best || c.at[m.name] > best.at)) best = { c, b: salonOf.get(c), at: c.at[m.name] };
  const r = rng(seedOf(m.name) + 17);
  if (!best && m.simAgo == null && m.seen) best = { c: m.seen.c, b: salonOf.get(m.seen.c), at: LOAD_MS - m.seen.ago * 60000 };
  if (!best && m.simAgo != null) { const c = pick(CH.flatMap((x) => Array(Math.ceil(Math.sqrt(x.n) / 10)).fill(x)), r); best = { c, b: salonOf.get(c), at: LOAD_MS - m.simAgo * 60000 }; if (best.at > LOAD_MS - HERE_MIN * 60000) c.at[m.name] = best.at; }
  m.last = best;
  m.today = m.bot ? 0 : m.wrote; // messages of the day, for the podium
}
// connected players are members: their villager is them
SIM_PLAYERS = visitors.map((v) => v.userData.name);
for (const n of SIM_PLAYERS) { const m = memberOf.get(n); if (m) m.playing = true; }
tentFolk = VOICE.map(() => ({ key: "", folk: [] }));
$("#track").addEventListener("click", (e) => { const b = e.target.closest("[data-shelf]"); if (b) toShelf(b.dataset.shelf); });

/* --- the walk of those who wander: along the bourg's roads, from a door to the square to another door --- */
// each road a line; a walker keeps to his side of it (lane, 1.6 off the middle of a 6 m road)
H_ROADS = ROADS;
V_ROAD = { x: 0, z0: MZ + 4, z1: ROADS[ROADS.length - 1] };
[player, ...visitors].forEach(giveLantern);
visitors.forEach((v) => { const n = v.userData.name, hit = new T.Mesh(new T.BoxGeometry(0.9, 2, 0.9), HIT); hit.position.y = 1; hit.userData.thing = v; v.add(hit); Object.assign(v.userData, { tip: () => fiche(n, "joue en ce moment"), cap: () => html`<span class=k>${n}</span> joue en ce moment`, card: () => playerCard(n) }); });

// first placement, then every 2 s: who left a table, who left a door, who went home. The square, the column and the board follow.
yield* placing();
after(2, villageTick); after(0.1, squareTick); photoStart();
whenBuilt(() => { GATE_BOARD.key = null; drawGate(); }, { also: document.fonts?.ready });
// who=Name: follow that member (his card opens); add &shelf to go on to his shelf from the card
after(0.2, () => { const n = hv("who"); if (!n) return; const p = figureOf(n) ?? visitors.find((v) => v.userData.name === n); if (p) follow(p); if (HASH.includes("shelf")) after(0.3, () => toShelf(n)); });
}
