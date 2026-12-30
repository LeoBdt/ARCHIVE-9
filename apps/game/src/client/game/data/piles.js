import { $, V, fr, short } from "../engine/boot.js";
import { S, Vox, add, hv, simT, solid } from "../engine/three-setup.js";
import { label } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { figHole } from "../actors/figures.js";
import { F, hot, msgs, msgsFig, station } from "../world/buildings.js";
import { GAUGE, PACKET_TOKENS, PASS_EVERY, SLOTS_W, drawTables, mmss, pass, waiting } from "../world/castle.js";
import { showVeil } from "../world/chronicles-crypt.js";
import { looks } from "../actors/member-looks.js";
import { after } from "../actors/people.js";
import { analysed, atTable, gone, inRack, msgTokens, showPass, toWaiting, waitOrder } from "./flows.js";
import { LIVE, houseOf, rereadWaiting } from "./live.js";
import { closeCard } from "../ui/fragment-card.js";
import { follow, setCap } from "../camera/views.js";
import { CONV_GAP_MS, restOf, talkHm, talkLoad } from "./replies.js";
import { portrait } from "../ui/portraits.js";
import { add as addHtml, html } from "../../ui/html.ts";

/* ---------- « En attente »: what the messages say, the piles at load, and a pile opened (every one of its messages) ---------- */
// From GET /api/jeu/attente (apps/web/src/server/world-live.ts): a public salon's messages with their text, of a private one only how many and
// how heavy. At most 1500 messages wait there at once.

/* --- the site's list, laid out: one pile per conversation, without the messages whose letter is still on its way --- */
let GOT = null; // the last list: { at, list }
export const ROAD = new Map(); // messages on their way: id -> { room, at }
const DOOR = new Set(); // letters come to the waiting room before the site said which pile is theirs
const holds = (c, id, room) => (c.messages.length ? c.messages.some((m) => m.id === id) : c.room === room);
function lay(c, force = false) {
  const b = houseOf(c.room); if (!b) return null;
  const text = c.messages.length > 0, off = [...ROAD].filter(([id, r]) => r.room === c.room && (text ? c.messages.some((m) => m.id === id) : r.at <= GOT.at)), n = c.count - off.length;
  if (n <= 0 && !force) { waiting.convs.delete(c.id); return null; }
  let cv = waiting.convs.get(c.id);
  if (!cv) { cv = { id: c.id, room: c.room, where: b.c?.name ?? b.bare, b, hidden: !text, quiet: () => Math.min(1, Math.max(0, Date.now() - cv.lastAt) / CONV_GAP_MS) }; waiting.convs.set(c.id, cv); }
  const all = text ? talkLoad(b, c.messages) : [], light = all.filter((m) => ROAD.has(m.id));
  cv.msgs = all.filter((m) => !ROAD.has(m.id)); cv.n = Math.max(0, n);
  cv.tokens = text ? Math.max(0, c.tokens - light.reduce((s, m) => s + msgTokens(m.text), 0)) : Math.round((c.tokens * cv.n) / c.count);
  cv.firstAt = cv.msgs[0]?.at ?? c.firstAt; cv.lastAt = cv.msgs.at(-1)?.at ?? c.lastAt; return cv;
}
export function showWaiting(w, quiet = false) {
  GOT = { at: w.at, list: w.conversations }; showPass(w.pass, quiet);
  const ids = new Set(GOT.list.map((c) => c.id));
  for (const cv of [...waiting.convs.values()]) if (!ids.has(cv.id)) { waiting.convs.delete(cv.id); analysed(cv); }
  for (const c of GOT.list) lay(c);
  drawTables();
  for (const L of [...DOOR]) { DOOR.delete(L); toWaiting(L); }
}
// the pile a letter goes to; null: the analysis has it already; undefined: not known yet, the letter waits by the door
export function pileOf(L) {
  const { id, room, at } = L.userData, c = GOT?.list.findLast((x) => holds(x, id, room)); if (c) return waiting.convs.get(c.id) ?? lay(c, true);
  if (GOT && GOT.at > at) return null;
  if (!DOOR.has(L)) { DOOR.add(L); after(DOOR_S, () => { if (DOOR.delete(L)) { landed(id); gone(L, "Posée à la salle d'attente"); } }); rereadWaiting(); } return undefined;
}
const DOOR_S = 40; // the site doesn't answer: it isn't left standing there
export function landed(id) { const r = ROAD.get(id); if (!r) return; ROAD.delete(id); const c = GOT?.list.findLast((x) => holds(x, id, r.room)); if (c) { lay(c); drawTables(); } }

/* --- the rack: the conversations that have no table yet ---
   0 waiting: tables and rack are empty. 1 to 6: a table each. More: the six oldest, read first, keep the tables, the next ones take a pigeonhole
   each, in the same order, with the same three gauges. The rack fills the free piece of the east wall, from the hourglass to the barrel (4.2 m)
   and as high as a member can read it (3.5 m): 7 columns of 0.6 m (a sheet is 0.35 wide, the gauges 0.2) and 6 rows of 0.5. Past those 42 the
   last pigeonhole holds the rest and says how many. The plate on top gives the count and opens the whole list. */
const RACK = { x: 46.35, z: 1.5, y: 0.45, d: 0.6, cols: 7, rows: 6, w: 0.6, h: 0.5 };
const rackCell = (k) => [RACK.x, RACK.y + (RACK.rows - 1 - Math.floor(k / RACK.cols)) * RACK.h, RACK.z + (k % RACK.cols) * RACK.w];
export function rackSpot(k) { const [x, y, z] = rackCell(Math.min(k, RACK.n - 1)); return V(x + 0.1, y + 0.3, z + 0.25); }
// what each pigeonhole holds: one conversation, or (the last one, when there are too many) all the others
const rackHold = () => { const L = inRack(); return L.length <= RACK.n ? L.map((cv) => [cv]) : [...L.slice(0, RACK.n - 1).map((cv) => [cv]), L.slice(RACK.n - 1)]; };
const sumN = (l) => l.reduce((s, c) => s + c.n, 0);
export function drawRack(v) {
  rackHold().forEach((l, k) => {
    const [x, y, z] = rackCell(k), n = Math.min(26, sumN(l)); // the same 26 sheets as on a table, thinner: a full pigeonhole
    figHole(v, x, y, z, n, k);
  });
}
export function rackGauges(v, left) {
  rackHold().forEach((l, k) => {
    if (l.length > 1) return; const [cv] = l, [x, y, z] = rackCell(k), H = RACK.h - 0.12;
    [Math.min(1, cv.tokens / PACKET_TOKENS), cv.quiet(), left].forEach((f, i) => { const zz = z + 0.39 + i * 0.065, fh = Math.max(0.02, Math.min(1, f) * H); v.box(x + 0.08, y + 0.01, zz, 0.05, fh, 0.05, GAUGE[i], true); if (fh < H) v.box(x + 0.08, y + 0.01 + fh, zz, 0.05, H - fh, 0.05, "#16161c"); for (const q of [0.25, 0.5, 0.75]) if (Math.abs(q * H - fh) > 0.01) v.box(x + 0.074, y + 0.01 + q * H - 0.004, zz + (q === 0.5 ? 0.01 : 0.025), 0.006, 0.008, q === 0.5 ? 0.04 : 0.025, q * H < fh ? "#1f2a2a" : "#b9b9c4", true, 2); });
  });
}

/* --- a pile opened: every message, oldest first, a page at a time ---
   A page is what fits on the screen (measured: rows are added until the card would pass 86 % of the window), so nothing scrolls inside the card and
   no text is cut. The newest page first, like the site (which shows the last 5, then the rest). Each line follows its message (67-replies.js restOf). */
const pileName = (cv) => (cv.b.c ? short(cv.where) : cv.b.bare === "message privé" ? "Message privé" : "Un salon privé");
const PILE_KIND = { done: ["FINIE", "#1f6a45"], open: ["EN COURS", "#7a5400"], full: ["UN PAQUET PLEIN", "#8a4a1e"] };
const pileKind = (cv) => (cv.quiet() >= 1 ? "done" : cv.tokens >= PACKET_TOKENS ? "full" : "open");
const pileWho = (m) => (m.bot ? "ARCHIVE-9" : m.who);
const pilePeople = (cv) => [...new Set(cv.msgs.map(pileWho))];
export function pileFace(m) { const u = m.bot ? portrait(9) : looks(m.who)?.url; return u ? html`<img class="fc" src="${u}" alt="">` : html`<i class="fc">${pileWho(m)[0] ?? "?"}</i>`; }
// one card, paged by measure: head, then rows [start, end) of n; `again(end, ends)` opens another page (ends: the pages after it, for « d'après »)
function pagedVeil({ head, n, noun, row, click, end, ends, again, back }) {
  showVeil(html`${back ? html`<button class="back">${back[0]}</button>` : ""}${head}<div class="meta pg"><span>${noun} 0000 à 0000 sur 0000</span></div><div class="pl"></div><div class="nav"><button data-k="old">‹ D'avant</button><button data-k="new">D'après ›</button></div>`, (el) => {
    const card = el.querySelector(".card"), list = el.querySelector(".pl"), nav = el.querySelector(".nav"); card.classList.add("fit");
    if (back) el.querySelector(".back").onclick = back[1];
    let start = end;
    while (start > 0) { addHtml(list, row(start - 1), "afterbegin"); if (card.scrollHeight > card.clientHeight + 1 && start < end) { list.firstElementChild.remove(); break; } start--; }
    if (start === 0 && end === n) { nav.remove(); el.querySelector(".pg").remove(); }
    else {
      el.querySelector(".pg span").textContent = `${noun} ${fr(start + 1)} à ${fr(end)} sur ${fr(n)}`;
      const [old, nw] = nav.querySelectorAll("button"); old.style.visibility = start > 0 ? "" : "hidden"; nw.style.visibility = end < n ? "" : "hidden";
      old.onclick = () => again(start, [...ends, end]); nw.onclick = () => again(ends.at(-1), ends.slice(0, -1));
    }
    list.querySelectorAll("[data-i]").forEach((x) => (x.onclick = () => click(+x.dataset.i)));
  });
}
export function pileCard(cv, end = cv.msgs.length, ends = [], back = null) {
  const [chip, col] = PILE_KIND[pileKind(cv)], live = waiting.convs.has(cv.id), left = pass.step ? "en cours" : "dans " + mmss(pass.next - simT);
  const head = html`${[html`<span class="dr" data-css="background:${live ? col : "#33333b"}">${live ? chip : "ANALYSÉE"}</span><h2>${pileName(cv)}</h2>`,
    cv.hidden ? "" : html`<div class="meta"><span>${pilePeople(cv).join(", ")}</span></div>`,
    html`<div class="meta"><span>${msgs(cv.n)}</span><span>${fr(cv.tokens)} / ${fr(PACKET_TOKENS)} tokens</span><span>${cv.firstAt === cv.lastAt ? `à ${talkHm(cv.firstAt)}` : `de ${talkHm(cv.firstAt)} à ${talkHm(cv.lastAt)}`}</span></div>`,
    live ? html`<div class="meta"><span>silence ${Math.round(cv.quiet() * 15)} / 15 min</span><span>passe ${left}</span></div>` : ""]}`;
  if (cv.hidden) return showVeil(html`${back ? html`<button class="back">${back[0]}</button>` : ""}${head}<p class="hid">${msgs(cv.n)} : je n'en montre que le nombre.</p>`, (el) => back && (el.querySelector(".back").onclick = back[1]));
  const L = cv.msgs;
  pagedVeil({ head, n: L.length, noun: "messages", end, ends, back,
    row: (i) => { const m = L[i]; return html`<button class="row pm" data-i="${i}"><time>${talkHm(m.at)}</time>${pileFace(m)}<span class="w"><b>${pileWho(m)}</b>${m.text ? m.text : "(sans texte)"}</span><i class="go">Suivre</i></button>`; },
    click: (i) => { closeCard(); snd("metalClick", null, 0.4); const o = restOf(L[i]); follow(o); setCap(o.userData.cap?.() ?? ""); },
    again: (e, es) => pileCard(cv, e, es, back) });
}
// the rack's plate: the list of what it holds, each one opens its pile
function overCard(list, end = list.length, ends = []) {
  const all = list.reduce((s, c) => s + c.n, 0), me = () => overCard(list, end, ends);
  pagedVeil({ head: html`<h2>${list.length} conversation${list.length > 1 ? "s" : ""} au casier</h2><div class="meta"><span>${msgs(all)}</span><span>${fr(list.reduce((s, c) => s + c.tokens, 0))} tokens</span></div>`, n: list.length, noun: "conversations", end, ends,
    row: (i) => { const c = list[i]; return html`<button class="row" data-i="${i}"><b>${pileName(c)}</b> · ${msgs(c.n)} · ${fr(c.tokens)} tokens<small>${c.firstAt === c.lastAt ? `à ${talkHm(c.firstAt)}` : `de ${talkHm(c.firstAt)} à ${talkHm(c.lastAt)}`}${c.hidden ? "" : " · " + pilePeople(c).join(", ")}</small></button>`; },
    click: (i) => pileCard(list[i], undefined, [], ["Le casier", me]),
    again: (e, es) => overCard(list, e, es) });
}

export function init() {
RACK.n = RACK.cols * RACK.rows; RACK.W = RACK.cols * RACK.w; RACK.H = RACK.rows * RACK.h;
{
  const { x, z, y, d, W, H, cols, rows, w, h } = RACK, v = new Vox(), wood = "#5a3a1e", dark = "#3a2a18";
  v.box(x + d - 0.06, y, z, 0.06, H, W, dark).box(x, F, z - 0.08, d, y + H - F + 0.08, 0.08, wood).box(x, F, z + W, d, y + H - F + 0.08, 0.08, wood);
  for (let r = 0; r <= rows; r++) v.box(x, y + r * h - 0.04, z, d - 0.06, 0.05, W, r === rows ? wood : "#6b4527");
  for (let c = 1; c < cols; c++) v.box(x + 0.04, y, z + c * w - 0.02, d - 0.1, H, 0.04, "#6b4527");
  v.box(x + 0.06, y + H + 0.06, z + W / 2 - 0.8, 0.08, 0.3, 1.6, "#d9b84a"); add(v.build()); solid(x, 0, z - 0.08, d, y + H, W + 0.16);
}
waiting.rack = station(waiting, "Le casier des conversations", V(41, 3.4, 3.6), V(46.6, 2, 3.6), { mark: V(46.4, 4.5, 3.6), on: () => inRack().length > 0, line: "",
  // seen whole, its two uprights and its plate too, from the lowest board up (under it the tables of the room stand before its feet)
  clear: () => [RACK.x, RACK.y - 0.04, RACK.z - 0.08, RACK.x + RACK.d, RACK.y + RACK.H + 0.36, RACK.z + RACK.W + 0.08] });
hot(waiting.rack, RACK.x + 0.02, RACK.y + RACK.H + 0.04, RACK.z + RACK.W / 2 - 0.84, 0.14, 0.34, 1.68, { verb: "Voir la liste", click: () => overCard(inRack()), tip: () => { const l = inRack(); return fiche(`${l.length} conversation${l.length > 1 ? "s" : ""} au casier`, msgsFig(sumN(l)), ["tokens", fr(l.reduce((s, c) => s + c.tokens, 0))]); } });
hot(waiting.rack, RACK.x, RACK.y, RACK.z, RACK.d, RACK.H, RACK.W, { quiet: true, tip: () => fiche("Les cases"),
  verb: (h) => (h.part?.hold.length > 1 ? "Voir la liste" : "Lire ses messages"), click: (h) => { const l = h.part?.hold; if (l) { if (l.length > 1) overCard(l); else pileCard(l[0]); } },
  parts: () => rackHold().map((hold, k) => { const [x, y, z] = rackCell(k), [cv] = hold; return { hold, box: [x - 0.02, y, z + 0.02, 0.5, RACK.h - 0.05, RACK.w - 0.04], tip: () => (hold.length > 1 ? fiche(`${hold.length} conversations de plus`, msgsFig(sumN(hold))) : fiche(cv.where, [...msgsFig(cv.n, " depuis"), talkHm(cv.firstAt)], { g: ["Poids", `${Math.round(Math.min(1, cv.tokens / PACKET_TOKENS) * 100)} % d'un paquet`, Math.min(1, cv.tokens / PACKET_TOKENS), GAUGE[0]] }, { g: ["Calme", cv.quiet() >= 1 ? "oui, plus personne n'écrit" : "pas encore, on y parle", cv.quiet(), GAUGE[1]] }, { g: ["Passe", pass.step ? "en cours" : "dans " + mmss(pass.next - simT), pass.step ? 1 : 1 - Math.max(0, pass.next - simT) / PASS_EVERY, GAUGE[2]] })) }; }) });
// the count on its plate, read from anywhere in the room
waiting.rackLb = label("", V(RACK.x - 0.05, RACK.y + RACK.H + 0.12, RACK.z + RACK.W / 2), "", () => S.room === waiting && (!S.st || S.st === waiting.rack) && inRack().length > 0, 40);

/* --- the piles at load --- */
{ const w = typeof LIVE.waiting === "function" ? LIVE.waiting() : LIVE.waiting; if (w) showWaiting(w, true); else drawTables(); }
// test hook (#pile=K[&sim=S]): after S s (or 0.5 s), open the pile of the K-th conversation (0-5 on the tables, then in the rack), or the rack's list
// (pile=casier); <body data-pile> = the tables, the rack, then what the card shows and its height
if (hv("pile")) after((+hv("sim") || 0.5) - 0.1, () => {
  const k = hv("pile"), L = waitOrder(), say = (x) => (x ? `${short(x.where)}:${x.n}:${x.tokens}:${pileKind(x)}` : "-");
  document.body.dataset.pile = `${SLOTS_W.map((_, i) => say(atTable(i))).join(" | ")} || casier ${inRack().length} en ${rackHold().length} cases`;
  if (k === "casier") { if (!inRack().length) return; overCard(inRack()); } else if (L[+k]) pileCard(L[+k]); else return;
  const c = $("#veil .card"); document.body.dataset.pile += ` || rows ${c.querySelectorAll("[data-i]").length} ${c.querySelector(".pg")?.textContent ?? "all"} card ${c.offsetHeight}/${innerHeight} sh ${c.scrollHeight} ch ${c.clientHeight} scroll ${c.scrollHeight > c.clientHeight + 1 ? "OVER" : "ok"}`;
});
}
