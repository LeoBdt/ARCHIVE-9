import { T, V, fr, hash, pick, rng, short, usd } from "../engine/boot.js";
import { DEC, DOSSIERS, DRAWERS, FILES, HEALTH, MOODS, OUT, PASS_CALLS, SEEN, SKILLS, STATUS, STEPS, TASKS, TIDY, TOOLS, VERSIONS, VOICE, WELL, seedOf } from "../data/server-data.js";
import { S, Vox, add, dispose, h2, mesh, onTop, sh, simT, solid, stone } from "../engine/three-setup.js";
import { g4In } from "../engine/grain-named.js";
import { SEATS } from "../actors/seats-list.js";
import { SURF, surfAs } from "../engine/surfaces.js";
import { g3Cloth, g3Fit } from "../engine/grain-fitted.js";
import { g4Crystal, g4Marks, g4Throne } from "./built-details.js";
import { FM } from "./shapes.js";
import { label } from "../engine/labels.js";
import { CX, CZ, KEEP, banner, barrel, bush, crate, deco, lantern, oak, planter } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { post, unitTip } from "../actors/units.js";
import { figBin, figPile } from "../actors/figures.js";
import { posteScroll, posteStamp, posteTri } from "./stations.js";
import { TENTS, TENT_AT } from "./square-paving.js";
import { brazierAt, flameAt, torchAt } from "./flames.js";
import { drawEmblem, emblemCells } from "../engine/emoji-emblem.js";
import { F, WORLD_DECO, bookcase, buildings, candle, chest, finish, flag, hall, hot, msgs, msgsFig, riders, rug, stLabel, station, stool, table, wing } from "./buildings.js";
import { fmKeep, fmTower, fmWall } from "./shapes-placed.js";
import { player } from "../actors/people.js";
import { atTable, inRack } from "../data/flows.js";
import { enterSt, lbWidth } from "../camera/views.js";
import { talkHm } from "../data/replies.js";
import { drawRack, pileCard, rackGauges } from "../data/piles.js";
import { bookAtSlot, hourSand } from "./waiting-room-spell-tower.js";
import { html } from "../../ui/html.ts";

/* --- the castle: walls, towers, gate, courtyard --- */
export const torches = [];
// a fire: the drawn flame of 33-flames.js (cubes on the grid, redrawn ten times a second, sparks)
export function fireAt(x, y, z, s = 1) { return flameAt(x, y, z, s); }
export const fires = [];
export const A9 = {}; // the units at their posts
export const OUT_ST = {};

// keep: ARCHIVE-9 himself, on his throne
export let keep;
// le Tri: where each message gets its decision. East of the plaza, not on the way to the keep.
export let tri;
export function drawBin(k) {
  const bin = tri.bins[k]; if (bin.mesh) dispose(bin.mesh);
  const v = new Vox(), n = DEC[k], layers = Math.min(24, Math.ceil(Math.sqrt(n) * 0.9));
  v.surf = false; figBin(v, bin.p.x, F + 0.2, bin.p.z, layers * 0.1, OUT[k].col);
  bin.mesh = add(v.build()); bin.lbl.set(`${OUT[k].label} · ${fr(n)}`);
}

// La salle d'attente: one table per conversation waiting for the analysis, its pile and its three gauges
// PACKET_TOKENS = ANALYSIS_TIMING.fullTokens (packages/core schedule.ts): a conversation that weighs a packet is read without waiting for its end
export const PACKET_TOKENS = 8000;
// the bot's round: `at` when the next one starts (ms; null: it hasn't said), `next` the same on the game's clock. PASS_EVERY: seconds between two
export let PASS_EVERY = 300;
export const set_PASS_EVERY = (s) => (PASS_EVERY = s);
export const pass = { at: null, step: null, packet: null, get next() { return simT + (this.at === null ? PASS_EVERY : (this.at - Date.now()) / 1000); } };
export const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
// the two rows stand against the north and south walls (their inner faces are z -7 and 7): 0.6 m further from the aisle than before, so that from
// the door and from the aisle the gauges of the east tables (2.5 m high) no longer stand in front of the board of appointments and of the rack
export let SLOTS_W;
export let waiting;
// every table at once (a pile came, one was read, the order changed): one sheet per message up to 26, then each sheet holds more
let piles = null;
export function drawTables() {
  if (piles) dispose(piles); const v = new Vox(); v.surf = false; // a data object carries no grain (31-figures.js)
  SLOTS_W.forEach((p, i) => {
    const t = atTable(i), { x, z } = p; waiting.tlbl[i].set(!t?.n ? "" : `${msgs(t.n)} · ${fr(t.tokens)} tokens`);
    if (!t?.n) return;
    const per = Math.ceil(t.n / 26), n = Math.ceil(t.n / per);
    figPile(v, x, F + 0.8, z, n);
  });
  drawRack(v); waiting.rackLb?.set(`${inRack().length} au casier`); piles = add(v.build());
}
// the gauges are redrawn together twice a second: glass tube, coloured fill, nothing overlaps
export let gauges = null, gaugeAt = -1;
export const GAUGE = ["#4aa3ff", "#3ddc84", "#f5d76e"];
export function drawGauges() {
  if (gauges) dispose(gauges);
  const v = new Vox(), H = 1.5, left = pass.step ? 1 : 1 - Math.max(0, pass.next - simT) / PASS_EVERY;
  for (const [t, cv] of SLOTS_W.map((p, i) => [i, atTable(i)])) {
    if (!cv) continue;
    [Math.min(1, cv.tokens / PACKET_TOKENS), cv.quiet(), left].forEach((f, i) => {
      const x = SLOTS_W[t].x + 1.9 + i * 0.5, y = F + 0.9, z = SLOTS_W[t].z + 0.75, fh = Math.max(0.04, Math.min(1, f) * H);
      v.box(x, y, z, 0.3, fh, 0.3, GAUGE[i], true); if (fh < H) v.box(x, y + fh, z, 0.3, H - fh, 0.3, "#16161c");
      g4Marks(v, x, y, z, 0.3, H, fh);
      v.box(x - 0.04, y + H, z - 0.04, 0.38, 0.1, 0.38, f >= 1 ? GAUGE[i] : "#6b6b75", f >= 1);
    });
  }
  rackGauges(v, left);
  hourSand(left);
  gauges = add(v.build(false));
}

// L'atelier: the six steps of a pass, one bench each
export let atelier;

// Les archives: one shelf per dossier, one row per drawer, one scroll per fragment.
// The stacks: aisles across the room, on both sides of a nave; shelves on both sides of each aisle, back to back with the next one.
// Nothing here is a cap: the room is as deep as the dossiers need (see archLayout), a dossier that outgrows its shelf gets a wider one.
const ARCH = {
  X0: -48, Z0: -42, W: 30, // against the north-west corner of the courtyard; 30 wide leaves a lane of 4 to the keep's corner tower
  UNIT: 2.5,        // one place along a row: a shelf with its two sides (2.46) and a hair of air
  NAVE: 3,          // two can pass, one of them carrying scrolls
  AISLE: 3.4,       // the camera of a shelf stands 2.9 in front of it and stays in its aisle
  DEEP: 0.6,        // a shelf, back to front
  FRONT: 8.8,       // the reading room by the door: the hearth (6.2 long), the concierge's desk, the index
  MIN_SCROLL: 0.07, // the thinnest scroll you can still point at up close (about 6 screen pixels at ×3)
};  // scrolls side by side in one drawer of a shelf one place wide
// how many places a dossier takes: its fullest drawer must fit
const shelfSpan = (ds) => Math.min(ARCH.PER, Math.max(1, Math.ceil(Math.max(...DRAWERS.map((_, d) => ds.items.filter((x) => x === d).length)) / ARCH.ROW_CAP)));
// places are given in the order of the dossiers (a shelf only moves when one before it widens): aisle by aisle from the door,
// north side then south side, west of the nave then east, from the nave outwards. A new aisle (4 × PER places) opens when the last one is full.
function archLayout(dossiers) {
  let aisle = 0, seg = 0, j = 0; const places = [];
  for (const ds of dossiers) {
    const span = shelfSpan(ds);
    if (j + span > ARCH.PER) { j = 0; if (++seg === 4) { seg = 0; aisle++; } }
    places.push({ ds, span, aisle, north: seg < 2, east: seg % 2 === 1, j }); j += span;
  }
  return { places, aisles: aisle + 1 };
}
export let archives;
// where each scroll of a shelf lies: side by side in its drawer, thinner when the drawer fills up
// (a drawer fills from the left of whoever stands in front of the shelf)
const slotAt = (s, dr, j, sp) => V(s.f > 0 ? s.p.x + 0.05 + (j + 0.5) * sp : s.p.x + s.W - 0.05 - (j + 0.5) * sp, 0.24 + dr * 0.36, s.p.z + s.f * 0.2);
export function shelfSlots(s) {
  const counts = DRAWERS.map((_, d) => s.ds.items.filter((x) => x === d).length), seen = DRAWERS.map(() => 0);
  return s.ds.items.map((dr, k) => { const sp = Math.min(0.16, s.W / Math.max(counts[dr], 1)); return { k, dr, sp, p: slotAt(s, dr, seen[dr]++, sp) }; });
}
// the scrolls of a shelf, redrawn when one comes or goes (the cases are drawn once, all together)
export function drawShelf(s) {
  if (s.mesh) dispose(s.mesh);
  const sv = new Vox();
  for (const t of shelfSlots(s)) { const w = t.sp * 0.8; posteScroll(sv, t, w, s.f, DRAWERS[t.dr][1]); continue;  }
  s.mesh = s.scrolls = sv.build(false); s.mesh.visible = S.st !== s.st; add(s.mesh);
}
export const slotOf = (s, dr) => { const n = s.ds.items.filter((x) => x === dr).length; return slotAt(s, dr, n, Math.min(0.16, s.W / Math.max(n + 1, 1))); };

// Le trésor, devenu salle des machines: the gold spent today by task, and the mechanic's console (health, versions)
export let treasury;
export function drawCol(c) {
  if (c.draw) return c.draw(c);
  if (c.mesh) dispose(c.mesh);
  const v = new Vox(), { x, z } = c.p, t = c.t;
  const H = 2.2, f = t.id === "pass" ? PASS_CALLS.n / 400 : t.cap ? t.spent / t.cap : t.spent / 0.1;
  const n = Math.max(1, Math.round((Math.min(f, 1.15) * H) / 0.12));
  for (let k = 0; k < n; k++) v.box(x + (k % 2) * 0.04, F + 0.36 + k * 0.12, z + (k % 3) * 0.02, 0.8, 0.09, 0.8, t.id === "pass" ? (k % 2 ? "#4aa3ff" : "#2f7fd0") : k % 2 ? "#f5d76e" : "#d9b84a");
  if (t.cap) { v.box(x + 0.98, F + 0.36, z + 0.35, 0.08, H + 0.4, 0.08, "#2b2b35"); v.box(x + 1.06, F + 0.36 + H, z + 0.36, 0.6, 0.35, 0.05, "#b3202f"); }
  c.mesh = add(v.build());
  c.lbl.set(t.id === "pass" ? `pass · ${fr(PASS_CALLS.n)}` : `${t.label} · ${usd(t.spent)}`);
}

// L'imprimerie: the press prints the files, the magnifying glass looks at the images
export let printery;

// La tour des sorts: one book per skill
export let spells;
// the shelves, the books and the lectern are in 79-waiting-spells.js (bookAtSlot, drawBooks)
export const bookAt = (k) => bookAtSlot(k);

// what each building is for, readable from outside: a hanging sign with its emblem, one line of text when you come close
const ROLE = { tri: "chaque message y reçoit sa décision", waiting: "les conversations y attendent l'analyse", atelier: "la passe : six étapes, dont l'analyse", archives: "les dossiers et leurs fragments", treasury: "les coûts du jour, la santé, les versions", printery: "fichiers tirés, images regardées", spells: "un livre par skill appris", keep: "ARCHIVE-9 répond, réfléchit, agit", private: "rien ne s'y voit" };
export const IPAL = { w: "#f3f0e7", k: "#2b2b35", r: "#b3202f", y: "#f5d76e", s: "#d9b84a", p: "#c4a0ff", b: "#4aa3ff" };
const ICONS = {
  tri: ["wwwwwwww", "kwwwwwwk", "wkwwwwkw", "wwkwwkww", "wwwkkwww", "wwwrrwww", "wwwrrwww", "wwwwwwww"],
  waiting: ["ssssssss", ".wwwwww.", "..wyyw..", "...yy...", "...wy...", "..wyyw..", ".wyyyyw.", "ssssssss"],
  atelier: [".y.yy.y.", "yyyyyyyy", ".yy..yy.", "yy....yy", "yy....yy", ".yy..yy.", "yyyyyyyy", ".y.yy.y."],
  archives: [".rrrrrr.", "rwwwwwwr", ".wkkkkw.", ".wwwwww.", ".wkkkkw.", ".wwwwww.", "rwwwwwwr", ".rrrrrr."],
  treasury: ["..yyyy..", ".yyyyyy.", "yyyssyyy", "yysyyyyy", "yysyyyyy", "yyyssyyy", ".yyyyyy.", "..yyyy.."],
  printery: ["wwwwww..", "wkkkkww.", "wwwwwwww", "wkkkkkkw", "wwwwwwww", "wkkkkkkw", "wwwwwwww", "wrrwwwww"],
  spells: ["...pp...", "...pp...", "pppppppp", ".pppppp.", "..pppp..", ".pppppp.", ".pp..pp.", "p......p"],
};
export const signs = [];
// the salons tell themselves apart: over the door, an emblem drawn from the channel's emoji; by the wall, something of its own
export let EPAL;
// the emoji a channel's name starts with (a flag, a skin tone, a joined one: whole), "" when it has none
export const emojiAt = (name) => /^[^\p{L}\p{N}]*?(\p{RI}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{EMod})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{EMod})?)*)/u.exec(name)?.[1] ?? "";
export const emojiOf = (name) => emojiAt(name).replace(/\uFE0F/g, "");
const emojiMap = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/\uFE0F/g, ""), v]));
export let EMBLEM;
// a name without an emoji (or a glyph this machine cannot draw): a speech bubble. Any other emoji: read off its own glyph (34-emblem.js)
export const NO_EMBLEM = [".wwwwww.", "wwwwwwww", "wkwkwkww", "wwwwwwww", ".wwwwww.", "..ww....", ".ww.....", "........"];
// P(dx, y, dz, w, h, d, colour, glow): dx along the wall from the door's middle, dz out from the wall. W(dx, dz): that spot in the world
let PROPS;
// The thing by the wall is only drawn by hand (PROPS): a glyph is a flat picture, it says nothing of a shape to build. Every other emoji, and a name
// without one, gets the stone tub of flowers; the emblem over the door tells the house apart. A rename changes the emblem, never the thing.
const NO_PROP = (P) => { P(2.8, 0, 0.5, 1.2, 0.6, 1.2, "#7d7d8c"); P(2.95, 0.6, 0.65, 0.9, 0.05, 0.9, "#4a3a26"); P(3.1, 0.65, 0.8, 0.2, 0.4, 0.2, "#3a7d44"); P(3.05, 1.05, 0.75, 0.3, 0.25, 0.3, "#ff9aa2"); P(3.5, 0.65, 1.1, 0.2, 0.3, 0.2, "#3a7d44"); P(3.45, 0.95, 1.05, 0.3, 0.25, 0.3, "#f5d76e"); };
export let signLb; // from 26 m down to 4.5 m of the door: nearer, the line at the bottom says the name
// outside, things move with what happens inside
export let EXT;

// Assigned from other files.
export const set_gaugeAt = (v) => (gaugeAt = v);


export function init() {
{
  const v = new Vox(true), st = "#8d8d98", st2 = "#7d7d8c", wood = "#5a3a1e", pieces = [];
  const piece = (box) => { const pv = new Vox(); pieces.push([pv, box]); return pv; };
  const wall = (x, z, w, d, h = 7) => {
    const v = piece([x - 0.5, 0, z - 0.5, x + w + 0.5, h + 2, z + d + 0.5]); solid(x, 0, z, w, h + 1, d); stone(v, x, 0, z, w, h, d, st, x + z);
    FM.later.push((fv, free) => fmWall(fv, free, x, z, w, d, h, st)); // its foot, its cordon (47-zz-formes.js)
    // (none inside a corner tower, where the wall ends: its side lay in the tower's own face and the two flickered)
    for (let k = 0; k < Math.max(w, d); k += 2) if (Math.abs((w > d ? x : z) + k + 0.5) < (w > d ? CX : CZ) - 4) { if (w > d) v.box(x + k, h, z + (z > 0 ? 1 : 0), 1, 1, 1, st2); else v.box(x + (x > 0 ? 1 : 0), h, z + k, 1, 1, 1, st2); }
  };
  wall(-CX, -CZ, 2 * CX, 2); wall(-CX, CZ - 2, 42, 2); wall(10, CZ - 2, 42, 2); wall(-CX, -CZ + 2, 2, 2 * CZ - 4); wall(CX - 2, -CZ + 2, 2, 2 * CZ - 4);
  const tower = (x, z, h, roofed) => {
    const v = piece([x - 0.5, 0, z - 0.5, x + 8.5, h + 9, z + 8.5]); solid(x, 0, z, 8, roofed ? h + 1 : h + 0.6, 8); stone(v, x, -2, z, 8, h + 2, 8, st2, x * 3 + z);
    FM.later.push((fv, free) => fmTower(fv, free, x, z, 8, 8, { hex: st2, slab: h, over: 0.4, y0: 1, talus: true }));
    v.box(x - 0.4, h, z - 0.4, 8.8, 0.6, 8.8, st);
    for (let k = 0; k < 9; k += 2) (roofed || k !== 2 ? v.box(x - 0.4 + k, h + 0.6, z - 0.4, 0.8, 1, 0.8, st) : v).box(x - 0.4 + k, h + 0.6, z + 7.6, 0.8, 1, 0.8, st); // (no merlon where the lookout's stair comes up)
    for (let k = 2; k < 7; k += 2) v.box(x - 0.4, h + 0.6, z - 0.4 + k, 0.8, 1, 0.8, st).box(x + 7.6, h + 0.6, z - 0.4 + k, 0.8, 1, 0.8, st);
    for (const yy of [4, 8]) v.box(x + 3.7, yy, z - 0.06, 0.6, 1.6, 0.06, "#16161c").box(x + 3.7, yy, z + 8, 0.6, 1.6, 0.06, "#16161c").box(x - 0.06, yy, z + 3.7, 0.06, 1.6, 0.6, "#16161c").box(x + 8, yy, z + 3.7, 0.06, 1.6, 0.6, "#16161c");
    if (roofed) { surfAs(v, "roof", () => { for (let i = 0; i < 4; i++) v.box(x + 0.6 + i, h + 0.6 + i * 1.6, z + 0.6 + i, 6.8 - 2 * i, 1.6, 6.8 - 2 * i, "#8a2a33"); }); flag(x + 4, h + 9.2, z + 4, "#b3202f"); }
    return v;
  };
  tower(-CX - 4, -CZ - 4, 12, true); tower(CX - 4, -CZ - 4, 12, true); tower(-CX - 4, CZ - 4, 12, true); const seTower = tower(CX - 4, CZ - 4, 12, false);
  // the scout's lookout on the south-east tower
  { const v = seTower;
  for (const [x, z] of [[47.8, 43.8], [55.8, 43.8], [47.8, 51.8], [55.8, 51.8]]) v.box(x, 13.6, z, 0.4, 2.6, 0.4, wood); // on the corner merlons: the floor is free
  surfAs(v, "roof", () => { for (let i = 0; i < 3; i++) v.box(47.4 + i * 1.3, 16.2 + i * 0.7, 43.4 + i * 1.3, 9.2 - i * 2.6, 0.7, 9.2 - i * 2.6, "#8a2a33"); });
  v.box(54.2, 13.6, 47.2, 1.6, 0.12, 0.3, wood).box(55.2, 12.6, 47.2, 0.2, 1, 0.3, wood); }
  // gate: two towers, the arch, the raised portcullis, the crier's balcony
  for (const x of [-10, 4]) {
    const v = piece([x - 0.5, 0, 42.5, x + 6.5, 16, 52.5]); solid(x, 0, 43, 6, 12, 9); stone(v, x, -2, 43, 6, 13, 9, st2, x + 50);
    FM.later.push((fv, free) => fmTower(fv, free, x, 43, 6, 9, { hex: st2, slab: 11, over: 0.4, y0: 1, talus: true }));
    v.box(x - 0.4, 11, 42.6, 6.8, 0.6, 9.8, st);
    for (let k = 0; k < 7; k += 2) v.box(x - 0.4 + k, 11.6, 42.6, 0.8, 1, 0.8, st).box(x - 0.4 + k, 11.6, 51.6, 0.8, 1, 0.8, st);
    for (let k = 2; k < 8; k += 2) v.box(x - 0.4, 11.6, 42.6 + k, 0.8, 1, 0.8, st).box(x + 5.6, 11.6, 42.6 + k, 0.8, 1, 0.8, st);
    torchAt(v, x + 3, 6, 52, "+z"); torches.push(V(x + 3, 6.6, 53.4));
    banner(x + 2.3, 11, 52.02, "x", "#b3202f", v, 3.2); flag(x + 3, 15.4, 47.5, "#b3202f");
  }
  { const v = piece([-4.5, 4, 44.5, 4.5, 12, 52.5]); // a passage through the gatehouse, x 2.3 to 3.9: the way to the balcony (45-climbs.js)
  for (const q of [[-4, 5.5, 45, 6.3, 4.5, 5], [2.3, 8, 45, 1.6, 2, 5], [3.9, 5.5, 45, 0.1, 4.5, 5]]) { stone(v, ...q, st2, 4); solid(...q); }
  for (let x = -4; x < 4; x += 2) v.box(x, 10, 49, 1, 1, 1, st).box(x, 10, 45, 1, 1, 1, st);
  for (let x = -3.6; x < 3.8; x += 0.8) v.box(x, 4.3, 47, 0.2, 1.2, 0.2, "#2b2b35"); v.box(-4, 4.5, 46.95, 8, 0.2, 0.3, "#2b2b35");
  v.box(-3.6, 5.2, 50, 7.2, 0.3, 1.9, wood); for (let x = -3.6; x < 3.7; x += 1.2) v.box(x, 5.5, 51.7, 0.18, 0.9, 0.18, wood); v.box(-3.6, 6.3, 51.68, 7.2, 0.14, 0.22, "#6b4527");
  for (const x of [-3.4, 3.1]) v.box(x, 4.2, 50, 0.3, 1, 0.3, wood); }
  // the well (capability_gaps, wishes), in the middle of the plaza
  for (const [x, z, w, d] of [[-1.8, 10.2, 3.6, 0.7], [-1.8, 13.1, 3.6, 0.7], [-1.8, 10.9, 0.7, 2.2], [1.1, 10.9, 0.7, 2.2]]) { stone(v, x, 0, z, w, 1.1, d, st2, 8); solid(x, 0, z, w, 1.1, d); }
  v.box(-1.1, 0, 10.9, 2.2, 0.5, 2.2, "#2a6a9c");
  v.box(-1.75, 1.1, 11.85, 0.3, 2.5, 0.3, wood).box(1.45, 1.1, 11.85, 0.3, 2.5, 0.3, wood).box(-1.75, 3.3, 11.9, 3.5, 0.22, 0.22, wood).box(-2.3, 3.6, 10.5, 4.6, 0.3, 3, "#8a2a33").box(-1.7, 3.9, 11, 3.4, 0.3, 2, "#75232b").box(-0.25, 1.5, 11.75, 0.5, 0.5, 0.5, "#6b4527").box(-0.03, 2, 11.97, 0.06, 1.3, 0.06, "#c9a66b");
  // where the voice tents stood (they are on the square now, 46-square.js): a training yard. Sand in a low frame, three straw men, a rack of staves
  v.box(-28.6, 0, 34.8, 16.2, 0.1, 8.2, "#6b4527"); for (let x = 0; x < 16; x += 2) for (let z = 0; z < 8; z += 2) v.top(-28.5 + x, 0.11, 34.9 + z, 2, 2, ["#b8a274", "#ad976a", "#c0ab7e"][Math.floor(h2(x + 3, z) * 3)]);
  for (const x of [-26.2, -20.6, -15]) { v.box(x - 0.1, 0, 40.9, 0.2, 2, 0.2, wood).box(x - 0.8, 1.3, 40.92, 1.6, 0.16, 0.16, wood).box(x - 0.32, 0.7, 40.7, 0.64, 0.95, 0.6, "#d9b84a").box(x - 0.24, 1.75, 40.76, 0.48, 0.44, 0.48, "#c9a63a").box(x - 0.34, 1.1, 40.68, 0.68, 0.1, 0.64, "#8a2a33"); solid(x - 0.35, 0, 40.7, 0.7, 2.1, 0.6); }
  v.box(-31.3, 0, 36, 0.2, 1.3, 0.2, wood).box(-31.3, 0, 40.4, 0.2, 1.3, 0.2, wood).box(-31.32, 1.1, 36, 0.24, 0.12, 4.6, "#6b4527"); for (let k = 0; k < 6; k++) v.box(-31.05, 0.05, 36.5 + k * 0.7, 0.1, 1.9, 0.1, k % 2 ? "#8a6a3a" : "#7a5a3a"); solid(-31.35, 0, 36, 0.45, 1.3, 4.6);
  // courtyard: lanterns along the lanes, planters, barrels, a cart
  for (const z of [36, 20, 4, -9]) { lantern(-4.3, z, v); lantern(4.05, z, v); }
  torches.push(V(4.2, 3.2, 36), V(-4.2, 3.2, 4), V(4.2, 3.2, -9), V(0, 5, -30));
  planter(-8.5, -12.6, 3.4, 1.6, v); planter(5.1, -12.6, 3.4, 1.6, v); planter(-9, 8, 2.4, 2.4, v); planter(6.6, 14, 2.4, 2.4, v);
  barrel(22.4, 33.6, v); barrel(23.6, 34.4, v); crate(22.2, 35.8, 1.1, 0, v); crate(23.7, 36, 0.8, 0, v); crate(22.4, 35.9, 0.7, 1.1, v);
  barrel(-24.6, 11.4, v); barrel(-23.5, 11.8, v); crate(21.5, -10.6, 1, 0, v); barrel(24, -26.5, v);
  v.box(8.6, 0.7, 36, 3.4, 0.5, 1.9, wood).box(8.6, 1.2, 36, 0.14, 0.6, 1.9, "#6b4527").box(11.86, 1.2, 36, 0.14, 0.6, 1.9, "#6b4527").box(8.9, 1.2, 36.2, 2.8, 0.5, 1.5, "#d9b84a").box(12, 0.8, 36.4, 1.8, 0.12, 0.12, wood).box(12, 0.8, 37.4, 1.8, 0.12, 0.12, wood);
  for (const [x, z] of [[9, 35.7], [11, 35.7], [9, 37.9], [11, 37.9]]) v.box(x, 0, z, 0.9, 0.9, 0.2, "#2b2b35"); solid(8.6, 0, 35.7, 3.4, 1.7, 2.4);
  for (const x of [13, 17, 21, -22, -18, -14]) bush(x, 44.2, 1, v);
  oak(42, 41.5, rng(4), v); oak(-42, 40, rng(6), v); oak(-40, 14.5, rng(8), v); oak(22, 14, rng(12), v);
  add(v.build()); pieces.forEach(([pv]) => add(pv.build()));
}
OUT_ST.well = station(null, "Le puits", V(5, 3.8, 18), V(0, 1, 12), { mark: V(0, 5.4, 12), line: "" });
hot(OUT_ST.well, -1.9, 0, 10.1, 3.8, 4.2, 3.8, { parts: () => [{ box: [-1.8, 0, 10.2, 3.6, 1.1, 3.6], tip: () => fiche("Au fond du puits", ["choses qu'il n'a pas su faire", WELL.gap]) }, { box: [-0.3, 1.45, 11.7, 0.6, 0.6, 0.6], tip: () => fiche("Le seau", ["vœux notés", WELL.wish]) }], tip: () => fiche("Le puits", ["choses qu'il n'a pas su faire", WELL.gap], ["vœux notés", WELL.wish]) });
A9[7] = post(7, 0, 5.5, 50.9);
OUT_ST.crier = station(null, "Le balcon du Crieur", V(0, 8.2, 60), V(0, 6.8, 50.9), { mark: V(0, 9.2, 50.9) });
hot(OUT_ST.crier, -1.2, 5.5, 50.2, 2.4, 2.6, 1.4, { tip: () => unitTip(7, ["accueils en vocal aujourd'hui", SEEN.voice]) });
{ const xs = TENTS.slice(0, 2).map((t) => t.x), cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : TENT_AT[0][0], cz = TENT_AT[0][1]; // the two of the west half; the others are on the other side of the square
  OUT_ST.tents = station(null, "Les tentes des vocaux", V(cx, 5.4, cz + 8.6), V(cx, 1.6, cz - 0.6), { mark: V(cx, 6.6, cz - 0.6), on: () => VOICE.length > 0 }); }
VOICE.forEach((_, i) => { const t = TENTS[i], last = i >= TENT_AT.length - 1; hot(OUT_ST.tents, t.x - 2.6, 0, t.z - 2.6, 5.2, 5, 5.2, { tip: () => ((L) => fiche(L[0][0], ...L.flatMap(([name, who, n], k) => [k ? html`<b>${name}</b>` : "", who.length ? who.join(", ") : n ? `${n} personne${n > 1 ? "s" : ""}` : "personne en ce moment"])))(last ? VOICE.slice(TENT_AT.length - 1) : [VOICE[i]]) }); });
A9[5] = post(5, 52, 12.6, 48, 0.7);
OUT_ST.scout = station(null, "Le mirador de l'Éclaireur", V(54, 16, 57), V(52, 13.8, 48), { mark: V(52, 19.4, 48) });
hot(OUT_ST.scout, 50.8, 12.6, 47, 2.4, 2.6, 2, { tip: () => unitTip(5, ["recherches sur le web aujourd'hui", SEEN.web]) });

// keep: ARCHIVE-9 himself, on his throne
keep = (() => {
  const x0 = -11, z0 = -40, w = 22, d = 26, h = 24, zf = z0 + d;
  SURF.stone = "keep"; // its own stone, not the ramparts' (12-surfaces.js)
  const { base, top } = hall({ x0, z0, w, d, h, wall: "#6b6b75", roof: "#9e1726", door: "s", roofKind: "crenels", floor: "stone", low: 4.5, DH: 3.8, DW: 4, wins: [...[-5.4, -0.6, 4.2].map((x) => ["s", x, 8.6, 1.2, 2]), ...[-8, 6.8].map((x) => ["s", x, 19.5, 1.2, 2])] });
  top.box(-4.5, 14, zf, 9, 3.4, 0.3, "#16161c").box(-4.9, 13.6, zf, 9.8, 0.4, 0.45, "#e9e9ee").box(-4.9, 17.4, zf, 9.8, 0.4, 0.45, "#e9e9ee").box(-4.9, 14, zf, 0.4, 3.4, 0.45, "#e9e9ee").box(4.5, 14, zf, 0.4, 3.4, 0.45, "#e9e9ee");
  top.box(-0.3, 18, zf, 0.6, 1.4, 0.3, "#e9e9ee").box(-0.5, 19.4, zf, 1, 0.8, 0.4, "#ff4757", true);
  for (const x of [-9.6, 8.2]) banner(x, 12.6, zf + 0.04, "x", "#b3202f", top, 6);
  // four corner towers from the ground up, standing proud of the walls (they only take the walls' thickness inside): the keep reads as a keep from any side
  for (const [x, z] of [[x0 - 3, z0 - 3], [x0 + w - 1, z0 - 3], [x0 - 3, zf - 1], [x0 + w - 1, zf - 1]]) {
    wing(base, top, { x0: x, z0: z, w: 4, d: 4, h: h + 3, wall: "#5d5d68", roof: "#8a2a33", roofKind: "spire", low: 4.5, seed: 2 });
    top.box(x - 0.3, h + 2.4, z - 0.3, 4.6, 0.6, 4.6, "#6b6b75"); for (const yy of [8, 14, 20]) top.box(x + 1.7, yy, z - 0.06, 0.6, 1.6, 0.06, "#16161c").box(x + 1.7, yy, z + 4, 0.6, 1.6, 0.06, "#16161c").box(x - 0.06, yy, z + 1.7, 0.06, 1.6, 0.6, "#16161c").box(x + 4, yy, z + 1.7, 0.06, 1.6, 0.6, "#16161c");
  }
  SURF.stone = null;
  const b = { kind: "keep", x0, z0, w, d, h, side: "s", name: "Le donjon", roofH: 6, low: 4.5, ext: [x0 - 3, z0 - 3, x0 + w + 3, zf + 3, h + 9] };
  b.tip = () => fiche("Le donjon", "ARCHIVE-9 est sur son trône.", ["Humeur", MOODS[S.mood][0]]);
  finish(b, base, top);
  FM.later.push((fv, free) => fmKeep(fv, free, b)); // plinth, bands, quoins, corbels (47-zz-formes.js)
  const eye = new Vox(); eye.box(-3.2, 15.2, zf + 0.31, 6.4, 1, 0.08, "#ff4757", true); b.eye = eye.build(); b.top.add(b.eye);
  { const p = mesh(0.2, 3.4, 0.2, "#2b2b35"); p.position.set(0, h + 2.2, -27); add(p); riders.push(p); } b.flag = flag(0, h + 6, -27, MOODS[0][1], 3.6, 2);
  // inside: carpet, dais, throne, mood banners, stained glass, columns, braziers
  rug(-1.6, -33, 3.2, 17.9, "#8a1f2b");
  deco.box(-7, F, -39, 14, 0.3, 6.2, "#7d7d8c").box(-5, F + 0.3, -39, 10, 0.3, 4.8, "#8d8d98").top(-1.6, F + 0.62, -36.4, 3.2, 2.1, "#8a1f2b");
  solid(-7, 0, -39, 14, 0.34, 6.2); solid(-5, 0, -39, 10, 0.64, 4.8);
  g4Throne(deco);
  solid(-2.9, 0, -38.9, 5.8, 8, 3.3);
  A9[9] = b.a9 = post(9, 0, 1.75, -36.3, 0, 0.34); b.mouth = V(0, 5, -34.4);
  b.moodFlags = [-7, 5.4].map((x) => { onTop(b, new Vox().box(x - 0.15, 8.2, -38.95, 1.9, 0.2, 0.3, "#5a3a1e")); const m = mesh(1.6, 5.6, 0.12, MOODS[0][1]); m.position.set(x + 0.8, 5.4, -38.82); return add(m); }); // they hang on the north wall: they go with it
  for (const x of [-9.7, 8.3]) for (let k = 0; k < 4; k++) deco.box(x, 1.2 + k * 0.7, -38.99, 1.4, 0.64, 0.05, ["#b3202f", "#f5d76e", "#4aa3ff", "#c4a0ff"][k], true);
  for (const x of [-4.4, 3.4]) for (const z of [-18.5, -31]) { stone(deco, x, F, z, 1, 4.4, 1, "#8d8d98", 5); deco.box(x - 0.15, F, z - 0.15, 1.3, 0.4, 1.3, "#7d7d8c").box(x - 0.15, 4.3, z - 0.15, 1.3, 0.3, 1.3, "#7d7d8c"); solid(x, 0, z, 1, 4.6, 1); }
  for (const x of [-3.6, 3]) { solid(x, 0, -32.6, 0.6, 1.4, 0.6); fires.push(fireAt(x + 0.3, brazierAt(deco, x + 0.3, F, -32.3, 0.5), -32.3, 0.6)); }
  // the portraitist's gallery (west wall): one portrait per dossier, no mouth
  const SKIN = ["#f1c9a5", "#e0ac85", "#c68863", "#8d5a3b", "#5c3a24"], HAIR = ["#2b1d14", "#5a3a1e", "#a8642b", "#e3c16f", "#1a1a20"], SHIRT = ["#2a3a5c", "#3d2a4f", "#1f4a40", "#5a2a2a", "#4a4020", "#26404f", "#b3202f"];
  b.gallery = station(b, "La galerie du Portraitiste", V(-0.6, 3, -26.9), V(-10, 2.5, -26.9), { mark: V(-9.2, 5.2, -26.9), line: "" });
  // three rows fit under the upper wall (which goes away when you are inside); the columns share the wall between the dais and the easel
  const GAL = { z0: -32.4, z1: -21.4, rows: 3, y0: 0.75, dy: 1.22 }, gcols = Math.ceil(DOSSIERS.length / GAL.rows), gp = (GAL.z1 - GAL.z0) / gcols, gw = Math.min(1.15, gp - 0.1), gk = gw / 1.15, gh = 1.1, gy = gh / 1.4;
  b.portraits = DOSSIERS.map((ds, i) => {
    const z = GAL.z0 + (i % gcols) * gp, y = GAL.y0 + Math.floor(i / gcols) * GAL.dy, r = rng(seedOf(ds.name)), x = -9.98;
    deco.box(x, y, z, 0.1, gh, gw, "#d9b84a").box(x + 0.1, y + 0.12 * gy, z + 0.12 * gk, 0.03, 1.16 * gy, 0.91 * gk, i ? "#26404f" : "#1d4f7a");
    if (i) { const skin = pick(SKIN, r), hair = pick(HAIR, r), shirt = pick(SHIRT, r); deco.box(x + 0.13, y + 0.12 * gy, z + 0.22 * gk, 0.03, 0.34 * gy, 0.71 * gk, shirt).box(x + 0.13, y + 0.46 * gy, z + 0.32 * gk, 0.03, 0.5 * gy, 0.5 * gk, skin).box(x + 0.14, y + 0.86 * gy, z + 0.3 * gk, 0.03, 0.16 * gy, 0.54 * gk, hair).box(x + 0.15, y + 0.66 * gy, z + 0.4 * gk, 0.02, 0.08 * gy, 0.08 * gk, "#1a1a20").box(x + 0.15, y + 0.66 * gy, z + 0.66 * gk, 0.02, 0.08 * gy, 0.08 * gk, "#1a1a20"); }
    else deco.box(x + 0.13, y + 0.12 * gy, z + 0.3 * gk, 0.03, 0.6 * gy, 0.55 * gk, "#8d8d98").box(x + 0.13, y + 0.72 * gy, z + 0.3 * gk, 0.03, 0.2 * gy, 0.15 * gk, "#8d8d98").box(x + 0.13, y + 0.72 * gy, z + 0.7 * gk, 0.03, 0.2 * gy, 0.15 * gk, "#8d8d98").box(x + 0.14, y + 0.12 * gy, z + 0.48 * gk, 0.03, 0.3 * gy, 0.2 * gk, "#b3202f", true);
    const glow = mesh(0.04, gh + 0.1, gw + 0.1, "#f5d76e", true); glow.position.set(x + 0.04, y + gh / 2, z + gw / 2); glow.visible = false; add(glow);
    const day = 20 - (seedOf(ds.name) % 9);
    hot(b.gallery, -10, y, z, 0.4, gh, gw, { tip: () => fiche(`Dossier ${i ? "de " + ds.name : "du Royaume"}`, ["fragments", ds.items.length], ["Résumé réécrit", "", `${day} déc.`]) });
    return { ds, glow };
  });
  A9[4] = post(4, -6.4, 0, -20.6, -Math.PI / 2);
  deco.box(-8.6, F, -19.6, 0.12, 2, 0.12, "#5a3a1e").box(-8.6, F, -18.5, 0.12, 2, 0.12, "#5a3a1e").box(-8.1, F, -19.05, 0.12, 1.8, 0.12, "#5a3a1e").box(-8.55, 0.9, -19.7, 0.1, 1.3, 1.4, "#e9e4d6").box(-8.44, 1.2, -19.4, 0.03, 0.6, 0.7, "#c68863");
  hot(b.gallery, -7.2, 0, -21.5, 1.8, 2.6, 1.8, { tip: () => unitTip(4, "Jamais sur Discord") });
  // the table of orders (east wall): the tools he used today
  table(7.6, -28.4, 1.8, 8.4);
  b.orders = station(b, "La table des ordres", V(4.4, 3.8, -24.2), V(8.6, 0.9, -24.2), { mark: V(8.5, 2.9, -24.2), line: "" });
  TOOLS.forEach(([name], i) => {
    const z = -27.9 + i * 1.32, c = ["#1d4f7a", "#1f6a45", "#7a5400", "#3d2a4f", "#b3202f", "#26404f"][i];
    deco.box(8.05, F + 0.9, z, 0.9, 0.22, 0.5, "#e9e4d6").box(8.0, F + 0.9, z - 0.03, 0.12, 0.26, 0.56, c).box(8.88, F + 0.9, z - 0.03, 0.12, 0.26, 0.56, c).box(8.38, F + 1.12, z + 0.17, 0.24, 0.05, 0.16, "#b3202f");
    hot(b.orders, 7.9, 0.9, z - 0.1, 1.2, 0.6, 0.7, { tip: () => fiche(name, ["fois aujourd'hui", TOOLS[i][1]]) });
  });
  candle(8.9, F + 0.9, -20.6); bookcase(-9.9, -17.6, 2.2, "z", 1, 2.6); chest(7.8, -17.4);
  // the throne
  b.throne = station(b, "Le trône d'ARCHIVE-9", V(0, 5.4, -21.5), V(0, 4.5, -36.3), { mark: V(0, 10.8, -36.3), log: "keep", line: "" });
  hot(b.throne, -2.3, 2.6, -37.4, 4.6, 5, 2.4, { tip: () => unitTip(9, STATUS[S.status], ["Humeur", MOODS[S.mood][0]], ["réponses aujourd'hui", fr(DEC.replied)], ["dépensés", usd(TASKS[1].spent)]) });
  for (const x of [-7, 5.4]) hot(b.throne, x, 2.6, -39, 1.6, 5.6, 0.5, { tip: () => fiche("Bannière d'humeur", MOODS[S.mood][0], "Elle change à chaque réflexion") });
  b.bubble = label(STATUS[0], V(0, 9.9, -36.3), "a9", () => S.st === b.throne && !!STATUS[S.status], 80);
  return b;
})();
// le Tri: where each message gets its decision. East of the plaza, not on the way to the keep.
tri = (() => {
  const x0 = 26, z0 = 20, w = 20, d = 16, h = 6;
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall: "#8d8d98", roof: "#5a3a1e", door: "w", floor: "tiles" });
  // the sack room: a lower wing to the south, its gable across the main one (an L from above), a loading hatch and its hoist beam
  wing(base, top, { x0: 31, z0: z0 + d, w: 6, d: 7, h: 5, wall: "#8d8d98", roof: "#5a3a1e", seed: 7, wins: [["e", 38.4, 3.4, 1.2, 1.2], ["w", 38.4, 3.4, 1.2, 1.2]] });
  base.box(32.6, 0, z0 + d + 7, 2.8, 2.6, 0.08, "#4a2f18").box(32.5, 2.6, z0 + d + 7, 3, 0.2, 0.14, "#3a2a18").box(33.95, 0, z0 + d + 7.02, 0.1, 2.6, 0.08, "#2b2b35");
  top.box(33.85, 6.9, z0 + d + 7, 0.3, 0.3, 1.5, "#4a2f18").box(33.96, 5.6, z0 + d + 8.2, 0.08, 1.3, 0.08, "#c9a66b");
  const b = { kind: "tri", x0, z0, w, d, h, roofH, side: "w", name: "Le Tri", desk: V(33.8, 1.27, 28), bins: {}, ext: [x0, z0, x0 + w, z0 + d + 9, h + roofH] };
  b.tip = () => fiche("Le Tri", "Chaque message y reçoit sa décision et sa raison.", Object.entries(OUT).map(([k, o]) => [o.label, fr(DEC[k])]));
  finish(b, base, top);
  rug(27.4, 26.6, 5, 2.8, "#26404f");
  // the counter, the stamp pad, the porter behind it
  deco.box(33, F, 25.4, 1.6, 1.1, 5.2, "#6b4527").box(32.9, F + 1.1, 25.3, 1.8, 0.12, 5.4, "#8a6a3a");
  // (the paper pile and the ink on the counter stay solid as they were: drawn by hand now, their boxes are in no Vox the collisions read)
  solid(33.2, F + 1.22, 29.6, 0.9, 0.3, 0.7); solid(34.1, F + 1.22, 26.6, 0.25, 0.3, 0.25);
  posteTri(33.8, 28);
  solid(33, 0, 25.4, 1.6, 1.2, 5.2);
  A9[1] = post(1, 36.2, 0, 28, -Math.PI / 2);
  deco.box(33.7, F + 1.22, 27.05, 0.2, 2.1, 0.2, "#4a2f18").box(33.7, F + 1.22, 28.75, 0.2, 2.1, 0.2, "#4a2f18").box(33.6, F + 3.3, 26.95, 0.4, 0.24, 2.1, "#5a3a1e");
  b.stamp = new T.Group(); posteStamp(b.stamp);
  b.stamp.position.set(33.8, 2.3, 28); add(b.stamp);
  b.guichet = station(b, "Le guichet du Portier", V(29.6, 3.4, 31.4), V(35, 1.5, 28), { mark: V(34.6, 3.6, 28), log: "tri", line: "" });
  hot(b.guichet, 35.2, 0, 27, 2, 2.6, 2, { tip: () => unitTip(1, ["messages triés aujourd'hui", fr(Object.values(DEC).reduce((s, n) => s + n, 0))], ["dépensés", usd(TASKS[0].spent)]) });
  hot(b.guichet, 32.9, 0.9, 25.3, 1.8, 1.4, 5.4, { tip: () => fiche("Le guichet", Object.keys(DEC).filter((k) => OUT[k] && DEC[k]).map((k) => [OUT[k].label, fr(DEC[k])]), Object.keys(DEC).some((k) => OUT[k] && DEC[k]) ? "" : "Aucun message aujourd'hui") });
  // one pile per decision, along the north wall
  b.piles = station(b, "Les piles du jour", V(35.9, 5.4, 33), V(35.9, 1.4, 21.8), { mark: V(35.9, 4.4, 22.4), log: "tri", line: "" });
  Object.keys(OUT).forEach((k, i) => {
    const p = V(28.8 + i * 4.2, F, 21.5); deco.box(p.x - 0.2, F, p.z - 0.1, 2.2, 0.2, 1.6, "#3a3a44").box(p.x - 0.2, F + 0.2, p.z - 0.1, 2.2, 0.5, 0.1, "#3a3a44").box(p.x - 0.2, F + 0.2, p.z - 0.1, 0.1, 0.5, 1.6, "#3a3a44").box(p.x + 1.9, F + 0.2, p.z - 0.1, 0.1, 0.5, 1.6, "#3a3a44");
    b.bins[k] = { p, mesh: null, lbl: stLabel(b.piles, "", V(p.x + 0.9, 3.4, p.z + 0.7)) }; solid(p.x - 0.2, 0, p.z - 0.1, 2.2, 2.6, 1.6);
    hot(b.piles, p.x - 0.2, 0, p.z - 0.1, 2.2, 3.2, 1.6, { bars: () => [[DEC[k] / Math.max(1, Object.values(DEC).reduce((s, n) => s + n, 0)), OUT[k].col]], tip: () => fiche(`${OUT[k].label} · ${fr(DEC[k])}`, ...OUT[k].reasons.map((r) => "« " + r + " »")) });
  });
  // the chute to the sewers, bookcases, a bench
  deco.box(42.2, F, 32.2, 2.6, 0.3, 0.3, "#3a3a44").box(42.2, F, 34.5, 2.6, 0.3, 0.3, "#3a3a44").box(42.2, F, 32.5, 0.3, 0.3, 2, "#3a3a44").box(44.5, F, 32.5, 0.3, 0.3, 2, "#3a3a44").top(42.5, F + 0.02, 32.5, 2, 2, "#0a0a0d");
  for (let k = 0; k < 4; k++) deco.box(42.6 + k * 0.5, F + 0.2, 32.5, 0.12, 0.06, 2, "#2b2b35");
  solid(42.2, 0, 32.2, 2.6, 0.34, 2.6);
  b.chute = station(b, "La trappe des égouts", V(39.4, 3.8, 29.6), V(43.5, 0.3, 33.5), { mark: V(43.5, 2, 33.5) });
  hot(b.chute, 42.2, 0, 32.2, 2.6, 1, 2.6, { tip: () => fiche("La trappe", ["messages ignorés aujourd'hui", fr(DEC.ignored)]) });
  bookcase(44.4, 22, 6, "z", -1); bookcase(28, 34.4, 5, "x", -1, 2); stool(30.2, 22.4); stool(38.6, 33.6); candle(33.4, F + 1.22, 26.9);
  return b;
})();
Object.keys(OUT).forEach(drawBin);
// the two rows stand against the north and south walls (their inner faces are z -7 and 7): 0.6 m further from the aisle than before, so that from
// the door and from the aisle the gauges of the east tables (2.5 m high) no longer stand in front of the board of appointments and of the rack
SLOTS_W = Array.from({ length: 6 }, (_, i) => V(31.4 + (i % 3) * 5.4, 0, i < 3 ? -7 : 5.2));
waiting = (() => {
  const x0 = 28, z0 = -8, w = 20, d = 16, h = 6;
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall: "#b8ae96", roof: "#26404f", door: "w", roofKind: "hip" });
  // the belfry: a tower from the ground against the south wall, the clock of the pass on its four faces (dressed further down, with the other outsides)
  const BEL = { x0: 41, z0: z0 + d, w: 5, d: 5, h: 17 };
  wing(base, top, { ...BEL, wall: "#b8ae96", roof: "#26404f", roofKind: "spire", seed: 11 });
  const b = { kind: "waiting", x0, z0, w, d, h, roofH, side: "w", name: "La salle d'attente", convs: new Map(), belfry: BEL, ext: [x0, z0, x0 + w, z0 + d + 5, BEL.h + 6] };
  b.tip = () => { let n = 0; for (const c of b.convs.values()) n += c.n; return fiche("La salle d'attente", [`conversation${b.convs.size > 1 ? "s" : ""}`, b.convs.size], msgsFig(n, " en attente de la passe")); };
  finish(b, base, top);
  rug(29.4, -1.6, 16, 3.2, "#5a2a2a");
  SLOTS_W.forEach((p) => { table(p.x, p.z, 3.6, 1.8, 0.8, "#7a5a3a"); deco.box(p.x + 1.75, F + 0.8, p.z + 0.5, 1.7, 0.1, 0.8, "#2b2b35"); });
  // the hourglass of the pass, by the middle of the east wall (HG, 79-waiting-spells.js)
  solid(45.35, 0, -0.65, 1.3, 3.3, 1.3);
  // a table per conversation, in the order they are read (oldest first): a table is full with one, its pile (1.1 m) and its three gauges (1.7 m)
  // take 3.1 of its 3.6 m. The next ones wait in the rack (RACK, 68-piles.js) and come to a table when one is freed.
  // A click on a pile opens every one of its messages (pileCard, 68-piles.js)
  b.tlbl = [];
  b.slots = SLOTS_W.map((p, i) => {
    const conv = () => atTable(i), north = i < 3;
    const st = station(b, () => { const t = atTable(i); return !t ? "Table libre" : `${short(t.where)} · depuis ${talkHm(t.firstAt)}`; }, V(p.x + 1.8, 2.7, p.z + (north ? 5.6 : -3.8)), V(p.x + 1.8, 1.5, p.z + 0.9), { mark: V(p.x + 1.8, 3.7, p.z + 0.9), on: () => !!atTable(i), line: "" });
    b.tlbl[i] = stLabel(st, "", V(p.x + 0.8, 2.9, p.z + 0.9));
    // under the mouse: the pile, or one of the three gauges (same boxes as drawTables and drawGauges)
    const parts = () => { const cv = conv(); if (!cv) return []; const left = pass.step ? 1 : 1 - Math.max(0, pass.next - simT) / PASS_EVERY; return [
      { box: [p.x + 0.2, 0.8, p.z + 0.4, 1.25, 2, 0.95], tip: () => fiche("La pile", msgsFig(cv.n), ["tokens", fr(cv.tokens)]) },
      { box: [p.x + 1.85, 0.9, p.z + 0.7, 0.4, 1.6, 0.4], tip: () => fiche("Poids", [`tokens sur ${fr(PACKET_TOKENS)}`, fr(cv.tokens)], { g: ["", `${Math.round(Math.min(1, cv.tokens / PACKET_TOKENS) * 100)} % d'un paquet`, Math.min(1, cv.tokens / PACKET_TOKENS), GAUGE[0]] }) },
      { box: [p.x + 2.35, 0.9, p.z + 0.7, 0.4, 1.6, 0.4], tip: () => fiche("Calme", { g: ["", cv.quiet() >= 1 ? "plus personne n'écrit" : `on y parle encore : ${Math.round(cv.quiet() * 100)} % du calme qu'il faut`, cv.quiet(), GAUGE[1]] }) },
      { box: [p.x + 2.85, 0.9, p.z + 0.7, 0.4, 1.6, 0.4], tip: () => fiche("Passe", { g: ["", `${pass.step ? "en cours : " + pass.step : "dans " + mmss(pass.next - simT)} (${Math.round(left * 100)} %)`, left, GAUGE[2]] }) },
    ]; };
    hot(st, p.x, 0, p.z, 3.6, 3, 1.8, { parts, verb: "Lire ses messages", click: () => { const t = atTable(i); if (t) pileCard(t); },
      bars: () => { const cv = conv(); return cv ? [[Math.min(1, cv.tokens / PACKET_TOKENS), GAUGE[0]], [cv.quiet(), GAUGE[1]], [pass.step ? 1 : 1 - Math.max(0, pass.next - simT) / PASS_EVERY, GAUGE[2]]] : []; },
      tip: () => { const cv = conv(); return cv ? fiche(cv.where, msgsFig(cv.n), ["tokens", fr(cv.tokens)], { g: ["Poids", `${Math.round(Math.min(1, cv.tokens / PACKET_TOKENS) * 100)} % d'un paquet`, Math.min(1, cv.tokens / PACKET_TOKENS), GAUGE[0]] }, { g: ["Calme", cv.quiet() >= 1 ? "oui, plus personne n'écrit" : "pas encore, on y parle", cv.quiet(), GAUGE[1]] }, { g: ["Passe", pass.step ? "en cours" : "dans " + mmss(pass.next - simT), pass.step ? 1 : 1 - Math.max(0, pass.next - simT) / PASS_EVERY, GAUGE[2]] }) : fiche("Table libre"); } });
    return st;
  });
  b.glass = station(b, "Le sablier de la passe", V(40.4, 2.8, 0), V(46, 1.8, 0), { mark: V(46, 4.3, 0) });
  hot(b.glass, 45.35, 0, -0.65, 1.3, 3.3, 1.3, { tip: () => fiche("Le sablier de la passe", pass.step ? ["Passe en cours", pass.step] : ["Prochaine passe dans", mmss(pass.next - simT)]) });
  stool(29.6, 4.6); stool(29.6, 5.8); barrel(46, 6);
  return b;
})();

// L'atelier: the six steps of a pass, one bench each
atelier = (() => {
  const x0 = -48, z0 = -10, w = 22, d = 20, h = 7;
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall: "#f3f0e7", roof: "#8a2a33", door: "e", tex: "plain", beams: "#5a3a1e", roofKind: "monitor" });
  const b = { kind: "atelier", x0, z0, w, d, h, roofH, side: "e", name: "L'atelier", benches: [], ext: [x0, z0, x0 + w, z0 + d + 4, h + roofH] };
  b.tip = () => fiche("L'atelier : la passe", pass.step ? ["En cours", pass.step] : ["Prochaine passe dans", mmss(pass.next - simT)], pass.step && pass.packet ? ["paquet", `${pass.packet[0]}/${pass.packet[1]}`] : "");
  finish(b, base, top);
  rug(-44, -2, 16, 4, "#1f4a40");
  // two « postes » for the six benches: with the roof on, no place in the room sees both walls at once (three benches a wall, 15.6 m each)
  b.all = station(b, "Les établis de la passe, étapes 1 à 3", V(-37.7, 4, 4), V(-37.7, 1.3, -7.8), { mark: V(-38, 3.6, -7.8), log: "pass", line: "" });
  b.all2 = station(b, "Les établis de la passe, étapes 4 à 6", V(-37.7, 4, -4), V(-37.7, 1.3, 7.8), { mark: V(-38, 3.6, 7.8), log: "pass", line: "" });
  b.greffe = station(b, "L'établi du Greffier", V(-40.4, 3.6, 3), V(-43.7, 1.3, 7.6), { mark: V(-43.7, 3.6, 7.2), log: "frag", line: "" });
  const WHO = ["le code", "le code", "ARCHIVE-4", "ARCHIVE-2", "ARCHIVE-9", "ARCHIVE-3"];
  STEPS.forEach((st, i) => {
    const bx = -45.5 + (i % 3) * 6, bz = i < 3 ? -8.5 : 7.1, y = F + 0.9;
    table(bx, bz, 3.6, 1.4);
    if (i === 0) deco.box(bx + 0.4, y, bz + 0.3, 0.9, 0.7, 0.8, "#3a3a44").box(bx + 0.5, y + 0.7, bz + 0.4, 0.7, 0.05, 0.6, "#16161c").box(bx + 1.8, y, bz + 0.5, 0.9, 0.1, 0.5, "#e0d9c6");
    if (i === 1) for (let k = 0; k < 12; k++) deco.box(bx + 0.4 + (k % 4) * 0.45, y + 0.02, bz + 0.2 + Math.floor(k / 4) * 0.38, 0.28, 0.28, 0.28, k % 3 ? "#4aa3ff" : "#235a86", true);
    if (i === 2) { for (let k = 0; k < 6; k++) deco.box(bx + 0.4 + (k % 2) * 0.05, y + k * 0.06, bz + 0.3, 1, 0.05, 0.8, k % 2 ? "#f3f0e7" : "#e0d9c6"); deco.box(bx + 1.8, y, bz + 0.5, 0.2, 0.3, 0.2, "#16161c").box(bx + 1.86, y + 0.3, bz + 0.56, 0.06, 0.6, 0.06, "#e9e9ee"); }
    if (i === 3) { deco.box(bx + 0.5, y, bz + 0.25, 1.1, 0.12, 0.9, "#8a1f2b").box(bx + 1.6, y, bz + 0.25, 1.1, 0.12, 0.9, "#8a1f2b").box(bx + 0.56, y + 0.12, bz + 0.3, 1, 0.04, 0.8, "#e9e4d6").box(bx + 1.64, y + 0.12, bz + 0.3, 1, 0.04, 0.8, "#e9e4d6"); candle(bx + 0.15, y, bz + 0.2); }
    if (i === 4) deco.box(bx + 0.8, y, bz + 0.9, 1.6, 1.5, 0.14, "#d9b84a").box(bx + 0.94, y + 0.14, bz + 0.86, 1.32, 1.22, 0.06, "#9fd0f0", true);
    if (i === 5) { deco.box(bx + 0.5, y, bz + 0.4, 1.8, 1, 0.7, "#4a2f18"); DRAWERS.forEach(([, c], k) => deco.box(bx + 0.56 + (k % 4) * 0.43, y + 0.08 + Math.floor(k / 4) * 0.46, bz + 0.36, 0.38, 0.38, 0.05, c)); }
    const lamp = mesh(0.4, 0.4, 0.4, "#3a3a44", true); lamp.position.set(bx + 3.25, y + 0.5, bz + 0.7); add(lamp); deco.box(bx + 3.17, y, bz + 0.62, 0.16, 0.3, 0.16, "#2b2b35");
    const bench = { st, lamp, state: "off", p: V(bx + 1.6, 1.2, bz + 0.7), lbl: stLabel(i < 3 ? b.all : b.all2, st, V(bx + 1.6, 2.7, bz + 0.7)) };
    b.benches.push(bench);
    hot(i < 3 ? b.all : b.all2, bx, 0, bz, 3.6, 2.6, 1.4, { tip: () => fiche(`${i + 1}. ${st}`, ["Fait par", WHO[i]], html`<em>${{ off: "en attente", on: "en cours", done: "fini", idle: "rien à faire cette fois" }[bench.state]}</em>`) });
  });
  A9[2] = post(2, -43.7, 0, 5.7); b.home = V(-43.7, 0, 5.7);
  hot(b.greffe, -44.7, 0, 4.8, 2, 2.6, 1.8, { tip: () => unitTip(2, pass.packet ? `Paquet ${pass.packet[0]} sur ${pass.packet[1]} en cours` : ["Prochaine analyse dans", mmss(pass.next - simT)]) });
  hot(b.greffe, -45.5, 0.9, 7.1, 3.6, 1.2, 1.4, { tip: () => fiche("Le registre de l'analyse", ["Coût aujourd'hui", usd(TASKS[2].spent)], TASKS[2].cap !== null && ["sur", usd(TASKS[2].cap)]) });
  // the packets of the analysis: one crate each, by the door
  b.crates = [0, 1, 2].map((k) => { const m = mesh(0.9, 0.9, 0.9, "#3a3a44"); m.position.set(-29.4, 0.5, 4.4 + k * 1.2); add(m); return m; }); solid(-29.85, 0, 3.95, 0.9, 0.95, 3.3);
  bookcase(-46.9, -3, 6, "z", 1); barrel(-28.6, -8.2); crate(-29, 8, 0.9); stool(-36, 3);
  return b;
})();
ARCH.PER = Math.floor((ARCH.W - 2 - ARCH.NAVE) / 2 / ARCH.UNIT); // places from the nave to a side wall
ARCH.ROW_CAP = Math.floor((ARCH.UNIT - 0.4) / ARCH.MIN_SCROLL);
archives = (() => {
  const { places, aisles } = archLayout(DOSSIERS), { X0: x0, Z0: z0, W: w, UNIT, AISLE, DEEP } = ARCH, pitch = AISLE + 2 * DEEP;
  // two aisles today (40 places, 32 taken). A third still fits in the courtyard (60 places, south wall at z -17.4); after that the stacks need a gallery above.
  const d = 2 + aisles * pitch + ARCH.FRONT, h = 9, zs = z0 + d, cx = x0 + w / 2, rows1 = z0 + 1 + aisles * pitch;
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall: "#6b6b75", roof: "#1d4f7a", door: "s", floor: "stone", roofKind: "hip", roofFlat: 8 });
  // a dome on its drum, over the nave
  { const y = h + roofH, cz = z0 + d / 2, st = "#b8b8c4";
    stone(top, cx - 3.5, y, cz - 3.5, 7, 2, 7, st, 6); for (const [u, t] of [[-1.5, -3.56], [0.5, -3.56], [-1.5, 3.5], [0.5, 3.5]]) top.box(cx + u, y + 0.5, cz + t, 1, 1.1, 0.06, "#ffffff", "lit").box(cx + t, y + 0.5, cz + u, 0.06, 1.1, 1, "#ffffff", "lit");
    top.box(cx - 3.8, y + 2, cz - 3.8, 7.6, 0.3, 7.6, "#8d8d98"); [[3.4, 1.1], [2.9, 0.9], [2.2, 0.8], [1.3, 0.6]].reduce((yy, [r, t], i) => (top.box(cx - r, yy, cz - r, 2 * r, t, 2 * r, i % 2 ? "#1d4f7a" : "#19446a"), yy + t), y + 2.3);
    top.box(cx - 0.3, y + 5.7, cz - 0.3, 0.6, 0.5, 0.6, "#d9b84a").box(cx - 0.1, y + 6.2, cz - 0.1, 0.2, 1, 0.2, "#d9b84a"); }
  const b = { kind: "archives", x0, z0, w, d, h, roofH: roofH + 7.2, side: "s", name: "Les archives", shelves: [], aisles };
  b.tip = () => fiche("Les archives", [`fragments dans ${DOSSIERS.length} dossiers`, fr(DOSSIERS.reduce((s, x) => s + x.items.length, 0))]);
  finish(b, base, top);
  rug(cx - 1.1, rows1 + 0.2, 2.2, zs - 1.2 - rows1, "#26404f");
  const title = (ds) => (ds.name === "Le Royaume" ? "Dossier du Royaume" : `Dossier de ${ds.name}`);
  const frames = new Vox();
  places.forEach(({ ds, span, aisle, north, east, j }, i) => {
    // p: the shelf's left end and the line its scrolls lie on; f: +1 it faces south, -1 north; az: the middle of its aisle
    const W = span * UNIT - 0.4, f = north ? 1 : -1, at = rows1 - (aisle + 1) * pitch, az = at + pitch / 2;
    const p = V(east ? cx + ARCH.NAVE / 2 + j * UNIT + 0.2 : cx - ARCH.NAVE / 2 - (j + span) * UNIT + 0.2, 0, north ? at + 0.15 : at + pitch - 0.15), mx = p.x + W / 2;
    const zb = (dz, dd) => (f > 0 ? p.z + dz : p.z - dz - dd);
    solid(p.x - 0.18, 0, zb(-0.15, DEEP), W + 0.36, 2.8, DEEP);
    const st = station(b, title(ds), V(mx, 1.5, p.z + f * 2.9), V(mx, 1.45, p.z), { quiet: true, log: "sh" + i, line: "", chart: () => DRAWERS.map(([n, c], dr) => [n, ds.items.filter((x) => x === dr).length, c]),
      // the drawers' names hang beside the case (the labels below): the view holds the first and the last, and half the widest one each side
      hold: () => [0, DRAWERS.length - 1].map((dr) => V(f > 0 ? p.x - 0.3 : p.x + W + 0.3, 0.42 + dr * 0.36, p.z + f * 0.35)), pad: () => Math.max(0, ...DRAWERS.map(([n], dr) => lbWidth(`${n} · ${ds.items.filter((x) => x === dr).length}`))) / 2 });
    const sh_ = { ds, p, f, W, az, aisle, north, mesh: null, st }; st.shelf = sh_; b.shelves.push(sh_);
    hot(st, p.x - 0.18, 0, zb(-0.15, 0.7), W + 0.36, 2.9, 0.7, { tip: () => fiche(st.name, [ds.items.length > 1 ? "fragments" : "fragment", ds.items.length]) });
    // the case: back, sides, top, a board under each drawer, the drawers' colours down one side, a brass plate (red for the Royaume)
    frames.box(p.x - 0.1, F, zb(-0.15, 0.1), W + 0.2, 2.7, 0.1, "#4a2f18").box(p.x - 0.18, F, zb(-0.15, 0.6), 0.08, 2.7, 0.6, "#5a3a1e").box(p.x + W + 0.1, F, zb(-0.15, 0.6), 0.08, 2.7, 0.6, "#5a3a1e").box(p.x - 0.22, F + 2.7, zb(-0.18, 0.66), W + 0.44, 0.1, 0.66, "#5a3a1e");
    for (let dr = 0; dr <= DRAWERS.length; dr++) frames.box(p.x - 0.1, 0.12 + dr * 0.36, zb(-0.05, 0.5), W + 0.2, 0.05, 0.5, "#6b4527");
    DRAWERS.forEach(([, c], dr) => frames.box(f > 0 ? p.x - 0.2 : p.x + W + 0.16, 0.22 + dr * 0.36, zb(0.45, 0.02), 0.04, 0.2, 0.02, c));
    frames.box(mx - 0.45, F + 2.72, zb(0.48, 0.03), 0.9, 0.16, 0.03, i ? "#d9b84a" : "#b3202f", !i);
  });
  add(frames.build());
  // up close, the names of the drawers (one set of labels, wherever you look); walking by, the name of the nearest shelf and no other
  DRAWERS.forEach(([n], dr) => (label("", V(0, 0, 0), "", () => !!S.st?.shelf, 12).tick = (l) => { const s = S.st.shelf; l.pos.set(s.f > 0 ? s.p.x - 0.3 : s.p.x + s.W + 0.3, 0.42 + dr * 0.36, s.p.z + s.f * 0.35); l.set(`${n} · ${s.ds.items.filter((x) => x === dr).length}`); }));
  { let near = null; const lb = label("", V(0, 0, 0), "", () => { near = null; if (S.room !== b || S.st || S.follow) return false; let bd = 2.6; for (const s of b.shelves) { const dd = Math.hypot(Math.min(Math.max(player.position.x, s.p.x), s.p.x + s.W) - player.position.x, s.p.z + s.f * 0.45 - player.position.z); if (dd < bd && (player.position.z - s.p.z) * s.f > 0) { bd = dd; near = s; } } return !!near; }, 40);
    lb.tick = (l) => { l.pos.set(near.p.x + near.W / 2, 3.25, near.p.z + near.f * 0.3); l.set(`${near.st.name} · ${near.ds.items.length}`); }; }
  // where the units walk: the nave, then the aisle of a shelf
  b.hub = V(cx, 0, rows1 + 0.9);
  b.front = (s) => (s.way ? [...s.way] : s.az == null ? [s.p] : [V(cx, 0, s.az), V(s.p.x + s.W / 2, 0, s.az)]);
  b.inWay = () => [V(cx, 0, zs + 3), V(cx, 0, zs + 1), V(cx, 0, zs - 3.5)];
  // the reading room, south of the stacks (everything hangs from the south wall, so it follows when an aisle is added)
  const Z = (z) => z + zs + 22;
  // the index by the door: one small drawer per dossier, in alphabetical order (the Royaume first); click one to stand in front of its shelf
  { const ROWS = 4, CW = 0.42, CH = 0.34, sorted = [...b.shelves].sort((p, q) => (p.ds === DOSSIERS[0] ? -1 : q.ds === DOSSIERS[0] ? 1 : p.ds.name.localeCompare(q.ds.name, "fr"))), cols = Math.ceil(sorted.length / ROWS);
    const iw = cols * CW + 0.2, ix = cx - 3.4 - iw, iz = zs - 1.5, mx = ix + iw / 2;
    deco.box(ix, F, iz, iw, 0.5, 0.5, "#4a2f18").box(ix, F + 0.5, iz + 0.06, iw, ROWS * CH + 0.1, 0.44, "#5a3a1e").box(ix - 0.06, F + 0.6 + ROWS * CH, iz - 0.04, iw + 0.12, 0.1, 0.58, "#6b4527");
    b.index = station(b, "L'index des dossiers", V(mx, 1.9, iz - 4.4), V(mx, 1.2, iz), { mark: V(mx, 3.2, iz + 0.2), line: "" });
    sorted.forEach((sh_, k) => {
      const c = cols - 1 - (k % cols), r = Math.floor(k / cols), x = ix + 0.1 + c * CW, y = F + 0.55 + (ROWS - 1 - r) * CH;
      deco.box(x + 0.02, y + 0.02, iz, CW - 0.04, CH - 0.04, 0.08, sh_.ds === DOSSIERS[0] ? "#8a2a33" : "#74502c").box(x + CW / 2 - 0.07, y + CH / 2 - 0.03, iz - 0.04, 0.14, 0.06, 0.05, "#d9b84a").box(x + 0.08, y + CH - 0.13, iz - 0.02, CW - 0.16, 0.07, 0.03, "#e9e4d6");
      hot(b.index, x, y, iz - 0.06, CW, CH, 0.2, { tip: () => fiche(sh_.ds.name, [sh_.ds.items.length > 1 ? "fragments" : "fragment", sh_.ds.items.length], ["Allée", sh_.aisle + 1], ["côté", sh_.north ? "nord" : "sud"]), click: () => enterSt(sh_.st) });
    });
  }
  // the concierge's desk, the hearth where removed fragments burn, a reading table
  table(-28.6, Z(-26.4), 3, 1.6); deco.box(-28.2, F + 0.9, Z(-26), 0.9, 0.1, 0.6, "#e9e4d6").box(-26.6, F + 0.9, Z(-26.1), 0.5, 0.5, 0.5, "#4a2f18"); candle(-26.2, F + 0.9, Z(-25.2));
  A9[3] = post(3, -27.1, 0, Z(-28.2)); b.home = V(-27.1, 0, Z(-28.2));
  b.desk = station(b, "Le bureau du Concierge", V(-30.8, 3.2, Z(-30.4)), V(-27.2, 1.3, Z(-27)), { mark: V(-27.1, 3.7, Z(-26)), log: "tidy", line: "Le rangement a lieu à la passe du soir." });
  hot(b.desk, -28.1, 0, Z(-29.1), 2, 2.6, 1.8, { tip: () => unitTip(3, ["déplacés aujourd'hui", TIDY.move], ["fusionnés", TIDY.merge], ["retirés", TIDY.delete]) });
  stone(deco, -46.9, F, Z(-31.4), 1.4, 2.6, 0.8, "#7d7d8c", 3); stone(deco, -46.9, F, Z(-26.4), 1.4, 2.6, 0.8, "#7d7d8c", 4);
  deco.box(-46.95, F + 2.6, Z(-31.6), 1.7, 0.5, 6.2, "#5d5d68").box(-46.9, F, Z(-30.6), 1.2, 0.2, 4.2, "#2b2b35").box(-46.4, F + 0.2, Z(-29.6), 0.3, 0.3, 1, "#4a2f18").box(-46.5, F + 0.2, Z(-28.4), 0.3, 0.25, 1.2, "#3a2a18").box(-46.95, F + 0.2, Z(-30.6), 0.2, 2.4, 4.2, "#16161c");
  solid(-46.95, 0, Z(-31.6), 1.7, 3.2, 6.2); fires.push(fireAt(-46.1, F + 0.45, Z(-28.4), 1.3)); b.hearth = V(-46.2, 0.9, Z(-28.5));
  // where the Concierge stands to burn a fragment (1.75 clear of the hearth's stone) and his way there from the nave: both hang from the hearth, so they follow it when an aisle is added
  b.fireSpot = { p: V(b.hearth.x + 2.7, 0, b.hearth.z) }; b.fireSpot.way = [V(cx - 3, 0, b.hearth.z - 1.5), b.fireSpot.p];
  b.fire = station(b, "La cheminée", V(-40.4, 3, Z(-28.5)), V(-46.2, 1.2, Z(-28.5)), { mark: V(-45.8, 4.2, Z(-28.5)) });
  hot(b.fire, -46.95, 0, Z(-31.6), 1.7, 3.2, 6.2, { tip: () => fiche("La cheminée", ["fragments retirés aujourd'hui par le rangement", TIDY.delete]) });
  chest(-21.6, Z(-24.6)); stool(-30, Z(-25.4)); barrel(-46.6, Z(-24.4)); bookcase(-24.4, Z(-23.55), 2.4, "x", -1); table(-22.2, Z(-29.6), 1.6, 2.6); stool(-23.2, Z(-28.6)); candle(-21.6, F + 0.9, Z(-28.9));
  return b;
})();
archives.shelves.forEach(drawShelf);

// Le trésor, devenu salle des machines: the gold spent today by task, and the mechanic's console (health, versions)
treasury = (() => {
  const x0 = 26, z0 = -44, w = 22, d = 16, h = 7;
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall: "#7d7d8c", roof: "#7a5400", door: "w", floor: "tiles", roofKind: "sawtooth" });
  const b = { kind: "treasury", x0, z0, w, d, h, roofH, side: "w", name: "La salle des machines", cols: [], out: V(30, 1, -36) };
  b.tip = () => fiche("La salle des machines", ["Dépensé aujourd'hui", usd(TASKS.reduce((s, t) => s + t.spent, 0))], ["Token Pass", `${fr(PASS_CALLS.n)} appels au forfait`]);
  finish(b, base, top); b.coinOut = V(30, 1, -36);
  rug(27.4, -37.4, 9, 2.8, "#7a5400");
  b.gold = station(b, "L'or du jour", V(37.2, 4.6, -35.4), V(37.2, 1.3, -42), { mark: V(37.2, 4.4, -41.6), log: "gold", line: "" });
  [...TASKS, { id: "pass", label: "Token Pass" }].forEach((t, i) => {
    const p = V(28.4 + i * 2.75, 0, -42.5); deco.box(p.x - 0.2, F, p.z - 0.2, 1.3, 0.3, 1.3, "#5d5d68").box(p.x - 0.1, F + 0.3, p.z - 0.1, 1.1, 0.06, 1.1, "#3a3a44"); solid(p.x - 0.2, 0, p.z - 0.2, 1.3, 2.9, 1.3);
    const c = { t, p, mesh: null, lbl: stLabel(b.gold, "", V(p.x + 0.45, 3.5, p.z + 0.45)) }; b.cols.push(c);
    deco.box(p.x + 0.25, F + 4.3, p.z + 0.25, 0.3, 0.5, 0.3, "#d9b84a");
    // c.item and c.tip / c.draw: 43-engine-room.js turns the pass column into the tank
    hot(b.gold, p.x - 0.2, 0, p.z - 0.2, 1.3, 3.2, 1.3, c.item = { bars: () => (t.cap ? [[t.spent / t.cap, "#f5d76e"]] : []), tip: () => c.tip?.() ?? (t.id === "pass" ? fiche("Token Pass", ["appels aujourd'hui", fr(PASS_CALLS.n)], ["Payés par le forfait", "0 $"]) : fiche(t.label, ["aujourd'hui", usd(t.spent)], t.cap ? ["Plafond", usd(t.cap)] : "Sans plafond")) });
  });
  deco.box(28.2, F + 4.8, -42.4, 19.4, 0.35, 0.35, "#8a6a3a").box(46.55, F, -42.4, 0.35, 5.1, 0.35, "#8a6a3a");
  // the console: three health lamps, three version plates, pipes, a wheel that turns
  deco.box(36, F, -30.6, 9.4, 2.4, 1.4, "#3a3a44").box(35.9, F + 2.4, -30.7, 9.6, 0.2, 1.6, "#2b2b35").box(36.2, F + 0.3, -30.66, 9, 0.9, 0.08, "#2b2b35");
  for (let k = 0; k < 4; k++) deco.box(36.6 + k * 2.6, F + 2.6, -30.2, 0.3, 1.6, 0.3, "#8a6a3a").box(36.5 + k * 2.6, F + 4.2, -30.3, 0.5, 0.2, 0.5, "#d9b84a");
  solid(36, 0, -30.6, 9.4, 2.6, 1.4);
  b.console = station(b, "La console du Mécano", V(40.6, 3.2, -36.2), V(40.6, 1.6, -30.4), { mark: V(40.6, 4.2, -30.8) });
  HEALTH.forEach(([n, val], i) => { deco.box(36.7 + i * 1.3, F + 1.5, -30.66, 0.7, 0.7, 0.06, "#16161c").box(36.85 + i * 1.3, F + 1.65, -30.7, 0.4, 0.4, 0.05, "#3ddc84", true); hot(b.console, 36.6 + i * 1.3, 1.4, -30.9, 0.9, 0.9, 0.4, { tip: () => fiche(n, val) }); });
  VERSIONS.forEach(([n, val], i) => { deco.box(41.4 + i * 1.3, F + 1.45, -30.66, 1.1, 0.8, 0.06, "#e9e4d6").box(41.5 + i * 1.3, F + 1.95, -30.7, 0.9, 0.12, 0.05, "#33333b").box(41.5 + i * 1.3, F + 1.65, -30.7, 0.6, 0.1, 0.05, "#b3202f"); hot(b.console, 41.3 + i * 1.3, 1.4, -30.9, 1.2, 0.9, 0.4, { tip: () => fiche(`Version : ${n}`, val) }); });
  b.wheel = new T.Group(); for (let k = 0; k < 4; k++) { const m = mesh(0.22, 1.8, 0.14, "#d9b84a"); m.rotation.z = (k * Math.PI) / 4; b.wheel.add(m); } b.wheel.position.set(45.9, 1.5, -31.5); b.wheel.rotation.y = Math.PI / 2; add(b.wheel);
  deco.box(45.8, F, -31.7, 0.3, 1.5, 0.4, "#2b2b35");
  A9[8] = post(8, 40.6, 0, -32.8, 0);
  hot(b.console, 39.6, 0, -33.6, 2, 2.6, 1.8, { tip: () => unitTip(8, "Tout répond. Rien à signaler.") });
  chest(27.6, -31); chest(27.6, -41.4); barrel(46, -34.6);
  return b;
})();
treasury.cols.forEach(drawCol);

// L'imprimerie: the press prints the files, the magnifying glass looks at the images
printery = (() => {
  const x0 = 30, z0 = -24, w = 18, d = 12, h = 6;
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall: "#f3f0e7", roof: "#3d2a4f", door: "w", tex: "plain", beams: "#5a3a1e", roofKind: "gambrel" });
  // two dormers on the yard side, a paper loft's hatch under the ridge
  for (const z of [z0 + 2.2, z0 + d - 4.2]) top.box(x0 - 0.9, h + 0.9, z, 1.6, 1.5, 2, "#f3f0e7").box(x0 - 0.96, h + 1.15, z + 0.4, 0.06, 1, 1.2, "#ffffff", "lit").box(x0 - 1.1, h + 2.4, z - 0.2, 2.4, 0.3, 2.4, "#3d2a4f").box(x0 - 1.1, h + 2.7, z + 0.4, 2.4, 0.3, 1.2, "#342443");
  const b = { kind: "printery", x0, z0, w, d, h, roofH, side: "w", name: "L'imprimerie" };
  b.tip = () => fiche("L'imprimerie", ["fichiers tirés", FILES.length], ["images regardées aujourd'hui", SEEN.images]);
  finish(b, base, top);
  rug(31.4, -19.4, 6, 2.8, "#3d2a4f");
  // the press
  deco.box(37.62, F, -22.38, 3.76, 0.9, 1.76, "#4a2f18").box(37.9, F + 0.9, -22.2, 3.2, 0.08, 1.4, "#e9e4d6").box(37.6, F, -22.4, 0.4, 3.4, 0.4, "#5a3a1e").box(41, F, -22.4, 0.4, 3.4, 0.4, "#5a3a1e").box(37.6, F, -21, 0.4, 3.4, 0.4, "#5a3a1e").box(41, F, -21, 0.4, 3.4, 0.4, "#5a3a1e").box(37.5, F + 3.4, -22.5, 4, 0.4, 2, "#4a2f18").box(39.3, F + 2.2, -21.7, 0.4, 1.2, 0.4, "#2b2b35");
  solid(37.6, 0, -22.4, 3.8, 3.8, 1.8);
  b.platen = mesh(2.8, 0.3, 1.2, "#2b2b35"); b.platen.position.set(39.5, 2.1, -21.5); add(b.platen);
  // the drying line: a sheet per file of the day, the last five (it is 5 m long, a sheet every 0.9)
  const drying = FILES.slice(-5); for (let k = 0; k < drying.length; k++) deco.box(32.4 + k * 0.9, F + 2.2 - (k % 2) * 0.05, -22.86, 0.7, 0.9, 0.04, "#e9e4d6").box(32.5 + k * 0.9, F + 2.6, -22.82, 0.5, 0.06, 0.03, "#33333b"); deco.box(32, F + 3.1, -22.9, 5, 0.06, 0.06, "#c9a66b");
  for (let k = 0; k < 5; k++) deco.box(42.4 + (k % 2) * 0.04, F + k * 0.07, -22.3, 0.9, 0.06, 1.2, k % 2 ? "#e9e4d6" : "#e0d9c6"); solid(42.4, 0, -22.3, 0.95, 0.36, 1.2);
  b.press = station(b, "La presse", V(39.5, 3.2, -15.6), V(39.5, 1.6, -21.6), { mark: V(39.5, 4.6, -21.6), log: "print", line: "" });
  hot(b.press, 37.5, 0, -22.5, 4, 3.8, 2, { tip: () => fiche("La presse", "Fichiers tirés aujourd'hui :", ...FILES) });
  drying.forEach((f, k) => hot(b.press, 32.4 + k * 0.9, F + 2.1, -22.9, 0.7, 1.05, 0.12, { quiet: true, frame: false, tip: () => fiche(f, "Tiré aujourd'hui") }));
  A9[6] = post(6, 39.5, 0, -19.2, Math.PI); b.home = V(39.5, 0, -19.2);
  hot(b.press, 38.5, 0, -20.1, 2, 2.8, 1.8, { tip: () => unitTip(6, "Certifié conforme") });
  // the magnifying glass over a picture
  table(42.6, -16.4, 3.6, 2.4);
  for (let k = 0; k < 16; k++) deco.box(43.3 + (k % 4) * 0.4, F + 0.9, -15.9 + Math.floor(k / 4) * 0.35, 0.4, 0.04, 0.35, ["#4aa3ff", "#3ddc84", "#f5d76e", "#b3202f", "#c4a0ff"][(k * 7) % 5]);
  deco.box(44.1, F + 0.9, -16.2, 0.12, 1.5, 0.12, "#2b2b35").box(43.5, F + 2.2, -15.8, 1.3, 0.1, 0.12, "#d9b84a").box(43.5, F + 2.2, -14.72, 1.3, 0.1, 0.12, "#d9b84a").box(43.5, F + 2.2, -15.8, 0.12, 0.1, 1.2, "#d9b84a").box(44.68, F + 2.2, -15.8, 0.12, 0.1, 1.2, "#d9b84a").box(43.62, F + 2.22, -15.68, 1.06, 0.04, 0.96, "#9fd0f0", true);
  b.loupe = station(b, "La loupe", V(40.6, 3.8, -18.6), V(44.2, 1.3, -15.3), { mark: V(44.2, 3.4, -15.3) });
  hot(b.loupe, 42.6, 0, -16.4, 3.6, 2.6, 2.4, { tip: () => fiche("La loupe", ["images regardées aujourd'hui", SEEN.images], ["dépensés", usd(TASKS[3].spent)]) });
  bookcase(31.1, -14.7, 5, "x", -1, 2); barrel(46, -22.4); crate(45.6, -19.4, 0.9);
  return b;
})();

// La tour des sorts: one book per skill
spells = (() => {
  const x0 = -46, z0 = 23, w = 12 /* (28/12: 2 m more on the court's side, free: the camera has its room between the door and the lectern) */, d = 10, h = 14;
  const { base, top, roofH } = hall({ x0, z0, w, d, h, wall: "#7d7d8c", roof: "#3d2a4f", door: "e", roofKind: "spire", floor: "stone" });
  // a hoarding under the spire (a timber gallery wider than the shaft, on its brackets) and a stair turret up the north-west corner: no other tower has this outline
  { const wd = "#5a3a1e", y = h - 3;
    for (const [bx, bz, bw, bd] of [[x0 - 1, z0 - 1, w + 2, 1], [x0 - 1, z0 + d, w + 2, 1], [x0 - 1, z0, 1, d], [x0 + w, z0, 1, d]]) top.box(bx, y, bz, bw, 0.3, bd, "#4a2f18").box(bx, y + 0.3, bz, bw, 2, bd, wd).box(bx, y + 2.3, bz, bw, 0.25, bd, "#4a2f18");
    for (let k = 0.6; k < w + 1; k += 2) top.box(x0 - 1 + k, y + 1, z0 - 1.04, 0.8, 0.7, 0.05, "#16161c").box(x0 - 1 + k, y + 1, z0 + d + 1, 0.8, 0.7, 0.05, "#16161c").box(x0 - 1.04, y + 1, z0 - 1 + k, 0.05, 0.7, 0.8, "#16161c").box(x0 + w + 1, y + 1, z0 - 1 + k, 0.05, 0.7, 0.8, "#16161c");
    for (let k = 1; k < w; k += 2.6) top.box(x0 + k, y - 0.8, z0 - 0.7, 0.3, 0.8, 0.7, wd).box(x0 + k, y - 0.8, z0 + d, 0.3, 0.8, 0.7, wd).box(x0 - 0.7, y - 0.8, z0 + k, 0.7, 0.8, 0.3, wd).box(x0 + w, y - 0.8, z0 + k, 0.7, 0.8, 0.3, wd);
    wing(base, top, { x0: x0 - 2, z0: z0 - 2, w: 3, d: 3, h: h + 5, wall: "#6f6f7d", roof: "#3d2a4f", roofKind: "spire", seed: 13 });
    for (const yy of [5, 9, 13.5]) top.box(x0 - 2.06, yy, z0 - 0.9, 0.06, 1.3, 0.5, "#c4a0ff", true).box(x0 - 0.9, yy + 1.5, z0 - 2.06, 0.5, 1.3, 0.06, "#c4a0ff", true); }
  const b = { kind: "spells", x0, z0, w, d, h, roofH, side: "e", name: "La tour des sorts", hots: [], ext: [x0 - 2, z0 - 2, x0 + w + 1, z0 + d + 1, h + roofH] };
  b.tip = () => fiche("La tour des sorts", ["skills, un livre chacun", SKILLS.n]);
  finish(b, base, top);
  rug(-43.4, 25.6, 4.8, 4.8, "#3d2a4f");
  deco.box(-44.9, F, 24.4, 0.1, 2.9, 7.2, "#4a2f18").box(-44.9, F, 24.3, 0.7, 2.9, 0.1, "#4a2f18").box(-44.9, F, 31.6, 0.7, 2.9, 0.1, "#4a2f18");
  for (let k = 0; k < 4; k++) deco.box(-44.8, F + 0.1 + k * 0.9, 24.4, 0.6, 0.08, 7.2, "#5a3a1e"); solid(-44.9, 0, 24.3, 0.7, 3, 7.4);
  deco.box(-41.5, F, 27.5, 0.9, 1.1, 0.9, "#4a2f18").box(-41.7, F + 1.1, 27.3, 1.3, 0.1, 1.3, "#5a3a1e"); solid(-41.5, 0, 27.5, 0.9, 1.2, 0.9);
  b.orb = mesh(0.6, 0.6, 0.6, "#c4a0ff", true); b.orb.position.set(-41.05, 1.75, 27.95); add(b.orb);
  b.books = station(b, "Les grimoires", V(-39.6, 2.2, 28), V(-44.6, 1.6, 28), { mark: V(-44.2, 3.6, 28), line: "" });
  candle(-37.6, F, 24.3); stool(-38.6, 30.6);
  return b;
})();
for (const b of buildings) b.role = b.kind === "salon" ? () => b.c.site ? "sa maison est en chantier" : b.c.shut ? "n'est plus écouté, ses messages restent" : `${b.c.hp + (S.bots ? b.c.hb : 0)} messages dans la dernière heure` : () => ROLE[b.kind];
archives.signOff = 5.4; // its porch takes the usual spot
for (const b of buildings) {
  const rows = ICONS[b.kind]; if (!rows) continue;
  const lat = V(b.out.z, 0, -b.out.x), P0 = b.door.clone().addScaledVector(lat, b.signOff ?? 4.7).addScaledVector(b.out, -0.3), piv = P0.clone().addScaledVector(lat, -1.35);
  deco.box(P0.x - 0.14, 0, P0.z - 0.14, 0.28, 4.9, 0.28, "#4a2f18").box(P0.x - 0.25, 0, P0.z - 0.25, 0.5, 0.3, 0.5, "#3a3a44"); solid(P0.x - 0.2, 0, P0.z - 0.2, 0.4, 4.9, 0.4);
  const arm = mesh(lat.x ? 1.9 : 0.16, 0.16, lat.x ? 0.16 : 1.9, "#4a2f18"); arm.position.copy(P0).addScaledVector(lat, -0.9).setY(4.6); add(arm);
  const v = new Vox(), px = 0.27;
  v.box(-1.2, -2.55, -0.08, 2.4, 2.4, 0.16, "#3a2a18").box(-1.3, -2.65, -0.1, 2.6, 0.12, 0.2, "#6b4527").box(-1.3, -0.17, -0.1, 2.6, 0.12, 0.2, "#6b4527").box(-0.9, -0.15, -0.03, 0.08, 0.3, 0.06, "#2b2b35").box(0.82, -0.15, -0.03, 0.08, 0.3, 0.06, "#2b2b35");
  rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === ".") return; v.box(-1.08 + c * px, -0.28 - (r + 1) * px, 0.08, px, px, 0.05, IPAL[ch], ch !== "k" && ch !== "w").box(1.08 - (c + 1) * px, -0.28 - (r + 1) * px, -0.13, px, px, 0.05, IPAL[ch], ch !== "k" && ch !== "w"); }));
  const sw = new T.Group(), g = new T.Group(); sw.add(v.build()); g.add(sw); g.position.copy(piv).setY(4.55); g.rotation.y = Math.atan2(b.out.x, b.out.z); add(g); signs.push(sw);
}
// the salons tell themselves apart: over the door, an emblem drawn from the channel's emoji; by the wall, something of its own
EPAL = { ...IPAL, g: "#3ddc84", o: "#ff9b3d", n: "#8a6a3a", c: "#ff9aa2", d: "#8d8d98" };
EMBLEM = emojiMap({
  "🧠": [".cc.cc..", "cccccccc", "cckcckcc", "cccccccc", "ckccckcc", "cccccccc", ".cccccc.", "...cc..."],
  "🎯": ["..rrrr..", ".rwwwwr.", "rwrrrrwr", "rwryyrwr", "rwryyrwr", "rwrrrrwr", ".rwwwwr.", "..rrrr.."],
  "🚀": ["...ww...", "..wwww..", "..wbbw..", "..wbbw..", "..wwww..", ".rwwwwr.", ".r.yy.r.", "...oo..."],
  "🧑‍💻": ["dddddddd", "dgkggkkd", "dkgggkkd", "dgkgkkkd", "dddddddd", "...dd...", "..dddd..", "........"],
  "🖍️": ["......rr", ".....rrr", "....yyr.", "...yyy..", "..yyy...", ".nyy....", "wnn.....", "ww......"],
  "🍳": ["........", ".dddd...", "dwwwwd..", "dwyywdnn", "dwyywdnn", "dwwwwd..", ".dddd...", "........"],
  "📝": [".wwwwww.", ".wddddw.", ".wwwwww.", ".wdddww.", ".wwwwww.", ".wddddw.", ".wwwwww.", "........"],
  "🎵": ["...wwww.", "...wwww.", "...w..w.", "...w..w.", "...w..w.", ".www.www", ".www.www", "........"],
  "🏋️": ["........", "dd....dd", "dd....dd", "dddddddd", "dddddddd", "dd....dd", "dd....dd", "........"],
  "🗳️": ["...ww...", "..www...", ".bbbbbb.", "bbkkkkbb", "bbbbbbbb", "bbbbbbbb", "bbbbbbbb", "........"],
  "📸": ["..dd....", "dddddddd", "ddwwwdyd", "dwbbbwdd", "dwbbbwdd", "ddwwwddd", "dddddddd", "........"],
  "💰": ["..nnnn..", "...ss...", "..nnnn..", ".nnnnnn.", "nnnyynnn", "nnnyynnn", "nnnnnnnn", ".nnnnnn."],
  "🕹️": ["...rr...", "..rrrr..", "...rr...", "...dd...", "...dd...", ".dddddd.", "ddrddddd", "dddddddd"],
  "🌞": ["y..yy..y", ".y....y.", "..yyyy..", "y.yyyy.y", "y.yyyy.y", "..yyyy..", ".y....y.", "y..yy..y"],
  "✉️": ["........", "wwwwwwww", "wdwwwwdw", "wwdwwdww", "wwwddwww", "wwwwwwww", "wwwwwwww", "........"],
  "💚": [".gg..gg.", "gggggggg", "gggggggg", "gggggggg", ".gggggg.", "..gggg..", "...gg...", "........"],
  "🎤": ["..dddd..", "..dwdd..", "..dddd..", "..dddd..", ".w.dd.w.", ".w.dd.w.", "..wwww..", "...ww..."],
});
// P(dx, y, dz, w, h, d, colour, glow): dx along the wall from the door's middle, dz out from the wall. W(dx, dz): that spot in the world
PROPS = emojiMap({
  "🧠": (P) => { P(2.7, 0, 0.4, 1.3, 0.5, 1.3, "#7d7d8c"); P(2.85, 0.5, 0.55, 1, 0.14, 1, "#6b6b75"); P(3, 0.64, 0.7, 0.7, 0.5, 0.7, "#ff9aa2", true); P(3.1, 1.14, 0.8, 0.5, 0.22, 0.5, "#ffc2c7", true); },
  "🎯": (P) => { P(2.9, 0, 0.5, 0.14, 1.2, 0.14, "#4a2f18"); P(3.9, 0, 0.5, 0.14, 1.2, 0.14, "#4a2f18"); P(3.4, 0, 0.3, 0.14, 1.3, 0.14, "#4a2f18"); P(2.7, 0.7, 0.62, 1.5, 1.5, 0.2, "#f3f0e7"); P(2.95, 0.95, 0.82, 1, 1, 0.04, "#b3202f"); P(3.2, 1.2, 0.86, 0.5, 0.5, 0.04, "#f5d76e"); P(3.9, 1.5, 0.86, 0.06, 0.06, 0.5, "#8a6a3a"); },
  "🚀": (P) => { P(3, 0, 0.6, 0.9, 0.3, 0.9, "#3a3a44"); P(3.2, 0.3, 0.8, 0.5, 1.5, 0.5, "#e9e9ee"); P(3.2, 1.8, 0.8, 0.5, 0.25, 0.5, "#b3202f"); P(3.3, 2.05, 0.9, 0.3, 0.25, 0.3, "#b3202f"); P(3, 0.3, 0.95, 0.2, 0.6, 0.2, "#b3202f"); P(3.7, 0.3, 0.95, 0.2, 0.6, 0.2, "#b3202f"); P(3.32, 1.1, 1.3, 0.26, 0.26, 0.03, "#4aa3ff", true); },
  "🧑‍💻": (P) => { P(2.5, 0, 0.3, 2.1, 0.8, 0.9, "#6b4527"); P(2.45, 0.8, 0.25, 2.2, 0.1, 1, "#8a6a3a"); P(2.7, 0.9, 0.4, 0.9, 0.7, 0.5, "#2b2b35"); P(2.8, 1, 0.9, 0.7, 0.5, 0.03, "#3ddc84", true); P(3.9, 0.9, 0.5, 0.5, 0.12, 0.5, "#d9b84a"); P(4.05, 1.02, 0.65, 0.2, 0.2, 0.2, "#8a6a3a"); },
  "🖍️": (P) => { P(2.4, 0, 0.3, 0.16, 2.1, 0.16, "#4a2f18"); P(4.4, 0, 0.3, 0.16, 2.1, 0.16, "#4a2f18"); P(2.4, 0.9, 0.32, 2.16, 1.2, 0.12, "#8a6a3a"); P(2.7, 1.3, 0.44, 0.45, 0.55, 0.03, "#f5d76e"); P(3.3, 1.1, 0.44, 0.45, 0.55, 0.03, "#4aa3ff"); P(3.9, 1.4, 0.44, 0.4, 0.5, 0.03, "#ff9aa2"); P(3.3, 1.75, 0.44, 0.4, 0.3, 0.03, "#f3f0e7"); },
  "🍳": (P, W) => { P(2.8, 0, 0.4, 1.5, 0.12, 1.4, "#6b6b75"); P(2.8, 0, 1, 0.12, 1.9, 0.12, "#2b2b35"); P(4.18, 0, 1, 0.12, 1.9, 0.12, "#2b2b35"); P(2.8, 1.9, 1, 1.5, 0.1, 0.12, "#2b2b35"); P(3.52, 1.3, 1.03, 0.06, 0.6, 0.06, "#2b2b35"); P(3.15, 0.7, 0.66, 0.8, 0.6, 0.8, "#2b2b35"); P(3.25, 1.3, 0.76, 0.6, 0.03, 0.6, "#f5a03d", true); const p = W(3.6, 1.1); fires.push(fireAt(p.x, 0.12, p.z, 0.6)); },
  "📝": (P) => { P(2.8, 0, 0.45, 0.9, 0.12, 0.6, "#4a2f18"); P(3.1, 0, 0.6, 0.3, 1.1, 0.3, "#4a2f18"); P(2.75, 1.1, 0.4, 1, 0.12, 0.7, "#6b4527"); P(2.85, 1.22, 0.5, 0.8, 0.05, 0.5, "#f3f0e7"); P(2.95, 1.27, 0.6, 0.5, 0.02, 0.06, "#33333b"); P(2.95, 1.27, 0.75, 0.4, 0.02, 0.06, "#33333b"); P(3.6, 1.22, 0.5, 0.06, 0.4, 0.06, "#e9e9ee"); },
  "🎵": (P) => { P(2.7, 0, 0.5, 0.9, 0.7, 0.9, "#8a2a33"); P(2.66, 0.7, 0.46, 0.98, 0.08, 0.98, "#e9e4d6"); P(2.66, 0.1, 0.46, 0.98, 0.08, 0.98, "#d9b84a"); P(3.9, 0, 0.4, 0.6, 0.7, 0.3, "#a8642b"); P(4.1, 0.7, 0.45, 0.2, 0.9, 0.2, "#6b4527"); P(4.05, 1.6, 0.42, 0.3, 0.2, 0.26, "#4a2f18"); },
  "🏋️": (P) => { P(2.6, 0, 0.5, 0.16, 1, 0.16, "#2b2b35"); P(4.3, 0, 0.5, 0.16, 1, 0.16, "#2b2b35"); P(2.4, 1, 0.52, 2.3, 0.12, 0.12, "#8d8d98"); P(2.4, 0.7, 0.3, 0.2, 0.72, 0.56, "#2b2b35"); P(4.5, 0.7, 0.3, 0.2, 0.72, 0.56, "#2b2b35"); P(3.2, 0, 1.2, 0.5, 0.45, 0.5, "#2b2b35"); P(3.35, 0.45, 1.35, 0.2, 0.2, 0.2, "#2b2b35"); },
  "🗳️": (P) => { P(2.7, 0, 0.4, 1.6, 0.8, 1, "#6b4527"); P(3, 0.8, 0.6, 1, 0.8, 0.6, "#1d4f7a"); P(3.2, 1.6, 0.83, 0.6, 0.03, 0.14, "#16161c"); P(3.4, 1.55, 0.86, 0.3, 0.4, 0.04, "#f3f0e7"); },
  "📸": (P) => { P(2.8, 0, 0.5, 0.12, 2, 0.12, "#6b4527"); P(3.9, 0, 0.5, 0.12, 2, 0.12, "#6b4527"); P(3.35, 0, 0.2, 0.12, 1.8, 0.12, "#6b4527"); P(2.7, 0.8, 0.62, 1.4, 1.1, 0.1, "#d9b84a"); P(2.8, 0.9, 0.72, 1.2, 0.9, 0.03, "#4aa3ff"); P(2.8, 0.9, 0.75, 1.2, 0.3, 0.02, "#3ddc84"); P(3.6, 1.5, 0.75, 0.25, 0.25, 0.02, "#f5d76e", true); },
  "💰": (P) => { P(2.8, 0, 0.5, 1.3, 0.7, 0.9, "#4a2f18"); P(2.76, 0.7, 0.46, 1.38, 0.3, 0.98, "#5a3a1e"); P(2.76, 0.3, 0.46, 1.38, 0.1, 0.98, "#d9b84a"); P(3.35, 0.55, 1.4, 0.2, 0.25, 0.05, "#d9b84a"); P(4.2, 0, 0.9, 0.4, 0.3, 0.4, "#f5d76e", true); },
  "🕹️": (P) => { P(2.8, 0, 0.6, 0.8, 0.8, 0.8, "#f3f0e7"); P(3.1, 0.3, 1.4, 0.2, 0.2, 0.03, "#16161c"); P(2.9, 0.8, 0.7, 0.18, 0.02, 0.18, "#16161c"); P(3.32, 0.8, 1.12, 0.18, 0.02, 0.18, "#16161c"); P(3.8, 0, 0.9, 0.55, 0.55, 0.55, "#b3202f"); P(3.98, 0.55, 1.08, 0.18, 0.02, 0.18, "#f3f0e7"); },
  "🌞": (P) => { P(3.4, 0, 0.9, 0.1, 2.6, 0.1, "#e9e9ee"); P(2.5, 2.6, 0.02, 1.9, 0.14, 1.9, "#f5d76e"); P(2.9, 2.74, 0.42, 1.1, 0.14, 1.1, "#ff9b3d"); P(2.7, 0, 0.5, 0.7, 0.3, 1.3, "#1d4f7a"); P(2.7, 0.3, 0.5, 0.7, 0.5, 0.2, "#1d4f7a"); },
  "✉️": (P) => { P(3, 0, 0.6, 0.2, 1, 0.2, "#6b4527"); P(2.7, 1, 0.4, 0.8, 0.5, 0.6, "#b3202f"); P(2.9, 1.2, 1, 0.4, 0.06, 0.03, "#16161c"); P(3.5, 1.3, 0.6, 0.06, 0.4, 0.06, "#f5d76e"); P(3.8, 0, 0.5, 0.7, 0.5, 0.7, "#c9a66b"); P(3.9, 0.5, 0.6, 0.5, 0.35, 0.5, "#b89558"); },
  "💚": (P) => { P(2.5, 0, 0.4, 2.1, 0.4, 1.2, "#6b4527"); P(2.6, 0.4, 0.5, 1.9, 0.04, 1, "#4a3a26"); for (let k = 0; k < 6; k++) { P(2.72 + (k % 3) * 0.62, 0.44, 0.62 + Math.floor(k / 3) * 0.5, 0.3, 0.3 + (k % 2) * 0.12, 0.3, k % 2 ? "#3a7d44" : "#2e6b3a"); if (k % 2) P(2.78 + (k % 3) * 0.62, 0.86, 0.68 + Math.floor(k / 3) * 0.5, 0.18, 0.14, 0.18, "#f3f0e7"); } },
  "🎤": (P) => { P(2.4, 0, 0.3, 2.3, 0.3, 1.4, "#6b4527"); P(3.5, 0.3, 0.9, 0.08, 1.3, 0.08, "#2b2b35"); P(3.44, 1.6, 0.84, 0.2, 0.26, 0.2, "#8d8d98"); P(3.3, 0.3, 0.75, 0.5, 0.06, 0.4, "#2b2b35"); P(2.5, 0.3, 1.5, 0.25, 0.25, 0.2, "#f5d76e", true); P(4.4, 0.3, 1.5, 0.25, 0.25, 0.2, "#ff9aa2", true); },
});
for (const b of buildings) {
  if (b.kind !== "salon") continue;
  const c = b.c, o = b.side === "s" ? 1 : -1, stall = !c.cat, tower = c.cat === "AGENTS", emo = emojiOf(c.name), hs = hash(c.id), deco = c.yard ?? WORLD_DECO;
  const zW = stall ? (o > 0 ? b.z0 + b.d + 0.6 : b.z0 - 0.6) : o > 0 ? b.z0 + b.d : b.z0, zP = stall ? zW - o * 4 : zW;
  const tv = new Vox(), y0 = stall ? 3.3 : 3.5;
  const B = (dx, y, dz, w, h, d, col, glow) => tv.box(b.mid.x + dx, y, o > 0 ? zW + dz : zW - dz - d, w, h, d, col, glow);
  const px0 = (dx, w) => (stall ? b.x0 - 0.2 - (dx - 2.2) - w : b.mid.x + dx);
  const P = (dx, y, dz, w, h, d, col, glow) => { const x = px0(dx, w), z = o > 0 ? zP + dz : zP - dz - d; deco.box(x, y, z, w, h, d, col, glow); if (glow && h >= 0.3) solid(x, y, z, w, h, d); };
  const W = (dx, dz) => V(px0(dx, 0), 0, zP + o * dz);
  // the board over the door (on a stall: standing on the awning's edge)
  B(-1.2, y0, 0.02, 2.4, 2.4, 0.12, "#3a2a18"); B(-1.3, y0 - 0.1, 0, 2.6, 0.12, 0.2, "#6b4527"); B(-1.3, y0 + 2.38, 0, 2.6, 0.12, 0.2, "#6b4527"); B(-1.3, y0, 0, 0.1, 2.4, 0.2, "#6b4527"); B(1.2, y0, 0, 0.1, 2.4, 0.2, "#6b4527");
  b.emblem = { o, zW, y0, cells: emblemCells(c.name), g: null }; drawEmblem(b); // on its own: a rename repaints it (89-town-life.js)
  // its own thing by the wall, where nothing else grows
  (PROPS[emo] ?? NO_PROP)(P, W);
  { const a = W(2.1, -0.1), e = W(4.8, 2); KEEP.push([Math.min(a.x, e.x), Math.min(a.z, e.z), Math.max(a.x, e.x), Math.max(a.z, e.z)]); }
  if (tower) {
    // towers: long cloths by the door, or a wooden walk under the spire
    if (hs % 2) g4In("tentures", (hex) => (hex === b.roofC ? "cloth3" : null), () => { for (const dx of [-3.5, 2.1]) { B(dx, 4.4, 0.02, 1.4, 3.6, 0.1, b.roofC); B(dx, 4, 0.02, 0.5, 0.4, 0.1, b.roofC); B(dx + 0.9, 4, 0.02, 0.5, 0.4, 0.1, b.roofC); B(dx - 0.15, 8, 0, 1.7, 0.18, 0.2, "#5a3a1e"); } });
    else { tv.box(b.x0 - 0.7, b.h - 2.4, b.z0 - 0.7, b.w + 1.4, 0.25, b.d + 1.4, "#5a3a1e"); const nx = Math.round((b.w + 1.2) / 2.3), nz = Math.round((b.d + 1.2) / 2.3); for (const [x, z] of [...Array.from({ length: nx + 1 }, (_, k) => [[b.x0 - 0.7 + (k * (b.w + 1.2)) / nx, b.z0 - 0.7], [b.x0 - 0.7 + (k * (b.w + 1.2)) / nx, b.z0 + b.d + 0.5]]).flat(), ...Array.from({ length: nz + 1 }, (_, k) => [[b.x0 - 0.7, b.z0 - 0.7 + (k * (b.d + 1.2)) / nz], [b.x0 + b.w + 0.5, b.z0 - 0.7 + (k * (b.d + 1.2)) / nz]]).flat()]) tv.box(x, b.h - 2.15, z, 0.2, 0.85, 0.2, "#4a2f18"); /* (the posts stop under the rail: 5 cm into it, their sides lay in its sides) */ tv.box(b.x0 - 0.7, b.h - 1.3, b.z0 - 0.7, b.w + 1.4, 0.12, 0.2, "#6b4527").box(b.x0 - 0.7, b.h - 1.3, b.z0 + b.d + 0.5, b.w + 1.4, 0.12, 0.2, "#6b4527").box(b.x0 - 0.7, b.h - 1.3, b.z0 - 0.7, 0.2, 0.12, b.d + 1.4, "#6b4527").box(b.x0 + b.w + 0.5, b.h - 1.3, b.z0 - 0.7, 0.2, 0.12, b.d + 1.4, "#6b4527"); }
  } else if (!stall) {
    // houses: a porch, a bench with flowers, or the winter's wood
    const D = (dx, y, dz, w, h, d, col) => deco.box(b.mid.x + dx, y, o > 0 ? zW + dz : zW - dz - d, w, h, d, col);
    if (hs % 3 === 0) { for (const dx of [-2.3, 2.1]) D(dx, 0, 1.5, 0.2, 2.9, 0.2, "#4a2f18"); for (let i = 0; i < 3; i++) B(-2.7, 3.3 - i * 0.2, 0.2 + i * 0.6, 5.4, 0.2, 0.64, i % 2 ? sh(b.roofC, 0.85) : b.roofC); }
    else if (hs % 3 === 1) { SEATS.push({ x: b.mid.x - 3.65, y: 0.54, z: zW + o * 0.7, yaw: o > 0 ? 0 : Math.PI, w: 1.9 }); D(-4.6, 0.4, 0.3, 1.9, 0.14, 0.7, "#6b4527"); D(-4.5, 0, 0.4, 0.16, 0.4, 0.5, "#4a2f18"); D(-2.96, 0, 0.4, 0.16, 0.4, 0.5, "#4a2f18"); D(-4.6, 0.54, 0.3, 1.9, 0.6, 0.12, "#5a3a1e"); D(-2.5, 0, 0.3, 0.6, 0.5, 0.6, "#8a4a3a"); D(-2.4, 0.5, 0.4, 0.4, 0.3, 0.4, "#3a7d44"); D(-2.35, 0.8, 0.45, 0.3, 0.2, 0.3, ["#ff9aa2", "#f5d76e", "#c4a0ff"][hs % 3 + (hs >> 4) % 2]); }
    else { for (let r = 0; r < 3; r++) { D(-4.6, r * 0.4, 0.3, 1.9 - r * 0.4, 0.4, 1, r % 2 ? "#6b4527" : "#5a3a1e"); for (let j = 0; j < 4 - r; j++) D(-4.52 + j * 0.44, r * 0.4 + 0.06, 1.3, 0.34, 0.28, 0.03, "#c9a66b"); } D(-2.5, 0, 0.5, 0.5, 0.5, 0.5, "#5a3a1e"); D(-2.44, 0.5, 0.7, 0.06, 0.5, 0.1, "#8d8d98"); D(-2.44, 0.94, 0.56, 0.06, 0.1, 0.4, "#6b4527"); }
    { const x = b.mid.x - 4.8, z = o > 0 ? zW : zW - 1.9; KEEP.push([x, z, x + 2.9, z + 1.9]); }
  }
  onTop(b, tv);
}
// the buildings of the courtyard: each one gets what tells it apart from afar
{
  const wood = "#4a2f18", iron = "#2b2b35", cream = "#f3f0e7";
  // le Tri, a post office: a striped awning over the door, a pillar box, mail sacks, a bell on the ridge
  { const t = new Vox(), ry = tri.h + tri.roofH;
    for (let k = 0; k < 6; k++) g3Cloth(t, () => t.box(24.3, 3.02, 26.2 + k * 0.6, 1.7, 0.2, 0.6, k % 2 ? cream : "#b3202f").box(24.3, 2.72, 26.2 + k * 0.6, 0.08, 0.3, 0.6, k % 2 ? "#b3202f" : cream));
    t.box(26.7, ry, 27.4, 0.2, 1.7, 0.2, wood).box(26.7, ry, 28.4, 0.2, 1.7, 0.2, wood).box(26.3, ry + 1.7, 27.2, 1, 0.2, 1.6, "#5a3a1e").box(26.5, ry + 1.9, 27.5, 0.6, 0.2, 1, wood).box(26.55, ry + 0.75, 27.75, 0.5, 0.6, 0.5, "#d9b84a").box(26.65, ry + 1.35, 27.85, 0.3, 0.35, 0.3, "#b8862e").box(26.72, ry + 0.6, 27.92, 0.16, 0.16, 0.16, iron);
    onTop(tri, t);
    deco.box(24.9, 0, 25.3, 0.7, 1.5, 0.7, "#b3202f").box(24.84, 1.5, 25.24, 0.82, 0.16, 0.82, "#8a1f2b").box(24.86, 1, 25.45, 0.05, 0.1, 0.4, "#16161c").box(24.86, 0.5, 25.45, 0.05, 0.3, 0.4, cream);
    deco.box(24.6, 0, 30.2, 0.8, 0.7, 0.8, "#c9a66b").box(24.8, 0.7, 30.4, 0.4, 0.25, 0.4, "#b89558").box(24.58, 0.3, 30.5, 0.03, 0.2, 0.2, "#b3202f").box(24.7, 0, 31.2, 0.7, 0.55, 0.7, "#b89558").box(24.9, 0.55, 31.4, 0.3, 0.2, 0.3, "#c9a66b");
  }
  // la salle d'attente: a clock turret on the roof, two benches, a roped queue to the door
  { const t = new Vox(), ry = waiting.h + waiting.roofH;
    // the belfry's four dials, its louvres under the spire, a gilt finial; a small vent on the hip roof where the turret was
    { const { x0: bx, z0: bz, w: bw, h: bh } = waiting.belfry, cx = bx + bw / 2, cz = bz + bw / 2, y = bh - 5;
      t.box(bx - 0.06, y, cz - 1, 0.06, 2, 2, cream, true).box(bx + bw, y, cz - 1, 0.06, 2, 2, cream, true).box(cx - 1, y, bz + bw, 2, 2, 0.06, cream, true);
      t.box(bx - 0.1, y + 1, cz - 0.05, 0.05, 0.8, 0.1, iron).box(bx - 0.1, y + 1, cz - 0.05, 0.05, 0.1, 0.6, iron).box(bx + bw + 0.05, y + 1, cz - 0.05, 0.05, 0.8, 0.1, iron).box(bx + bw + 0.05, y + 1, cz - 0.6, 0.05, 0.1, 0.6, iron).box(cx - 0.05, y + 1, bz + bw + 0.05, 0.1, 0.8, 0.05, iron).box(cx - 0.05, y + 1, bz + bw + 0.05, 0.6, 0.1, 0.05, iron);
      for (let k = 0; k < 3; k++) t.box(bx - 0.05, bh - 2.2 + k * 0.6, bz + 1, bw + 0.1, 0.25, bw - 2, "#2b2b35").box(bx + 1, bh - 2.2 + k * 0.6, bz + bw - 0.05, bw - 2, 0.25, 0.1, "#2b2b35");
      t.box(bx - 0.3, bh - 0.3, bz - 0.3, bw + 0.6, 0.3, bw + 0.6, "#8f8672").box(bx - 0.3, y - 0.6, bz - 0.3, bw + 0.6, 0.3, bw + 0.6, "#8f8672").box(cx - 0.1, bh + 4.5, cz - 0.1, 0.2, 1.4, 0.2, "#d9b84a");
      t.box(37.4, ry, -0.6, 1.2, 0.5, 1.2, "#b8ae96").box(37.2, ry + 0.5, -0.8, 1.6, 0.3, 1.6, "#1d3340"); }
    onTop(waiting, t);
    const bench = (x, z, w, back) => g3Fit("bench", () => deco.box(x, 0.4, z, w, 0.14, 0.7, "#6b4527").box(x + 0.1, 0, z + 0.1, 0.16, 0.4, 0.5, wood).box(x + w - 0.26, 0, z + 0.1, 0.16, 0.4, 0.5, wood).box(x, 0.54, back > 0 ? z + 0.58 : z, w, 0.6, 0.12, "#5a3a1e"));
    bench(23.4, 3.3, 2.4, 1); bench(23.4, -4, 2.4, -1); /* room to stand between bench and rope */ SEATS.push({ x: 24.6, y: 0.54, z: 3.6, yaw: Math.PI, w: 2.4 }, { x: 24.6, y: 0.54, z: -3.6, yaw: 0, w: 2.4 });
    for (const z of [-2.15, 1.95]) { for (const x of [22.4, 24.6, 26.8]) deco.box(x, 0, z, 0.2, 1, 0.2, "#d9b84a").box(x - 0.05, 0, z - 0.05, 0.3, 0.1, 0.3, iron).box(x - 0.03, 1, z - 0.03, 0.26, 0.12, 0.26, "#d9b84a"); deco.box(22.6, 0.78, z + 0.07, 4.2, 0.08, 0.06, "#b3202f"); solid(22.4, 0, z, 4.6, 1, 0.2); }
  }
  // l'atelier: a brick chimney (it smokes while a pass runs), a hoist over the door, an anvil, the wood
  { const t = new Vox(), brick = "#8a4a3a";
    t.box(-44, 7, -6.4, 1.4, 9.4, 1.4, brick).box(-44.12, 16.4, -6.52, 1.64, 0.3, 1.64, "#3a3a44"); for (let k = 0; k < 8; k++) t.box(-44.02 + (k % 2) * 0.72, 8 + k * 1.1, -6.42, 0.72, 0.12, 1.44, sh(brick, 0.8));
    t.box(-26.2, 6.1, -0.15, 2.9, 0.3, 0.3, wood).box(-23.75, 4.5, -0.04, 0.08, 1.6, 0.08, "#c9a66b").box(-24.1, 3.7, -0.4, 0.8, 0.8, 0.8, "#8a6a3a").box(-24.14, 3.695, -0.44, 0.14, 0.81, 0.14, "#5a3a1e").box(-23.4, 3.695, 0.3, 0.14, 0.81, 0.14, "#5a3a1e");
    // the wood store: a lean-to against the south wall, on three posts
    for (let i = 0; i < 4; i++) t.box(-37.4, 3.1 - i * 0.28, 10 + i * 0.9, 9.8, 0.25, 1, i % 2 ? "#8a2a33" : "#75232b");
    for (const x of [-37, -32.6, -28.2]) deco.box(x, 0, 13, 0.3, 2.4, 0.3, wood); deco.box(-37.2, 2.2, 13, 9.4, 0.2, 0.3, wood);
    for (let r = 0; r < 4; r++) deco.box(-36.4, r * 0.4, 10.2 + r * 0.15, 7.6, 0.4, 1.9 - r * 0.3, r % 2 ? "#6b4527" : "#5a3a1e"); for (let j = 0; j < 12; j++) deco.box(-36.3 + j * 0.62, 0.05 + (j % 4) * 0.4, 12.1 - (j % 4) * 0.15, 0.4, 0.3, 0.03, "#c9a66b");
    onTop(atelier, t);
    deco.box(-24.9, 0, 2.3, 0.8, 0.6, 0.8, "#5a3a1e").box(-25.05, 0.6, 2.42, 1.1, 0.2, 0.56, iron).box(-24.85, 0.8, 2.5, 0.7, 0.18, 0.4, "#3a3a44").box(-25.2, 0.98, 2.46, 1.4, 0.2, 0.48, iron).box(-24.7, 1.18, 2.62, 0.5, 0.08, 0.1, "#8a6a3a").box(-24.3, 1.14, 2.56, 0.2, 0.16, 0.22, "#8d8d98");
    for (let r = 0; r < 3; r++) { deco.box(-25.8, r * 0.42, -8.6 + r * 0.25, 1.5, 0.42, 2.4 - r * 0.5, r % 2 ? "#6b4527" : "#5a3a1e"); for (let j = 0; j < 5 - r; j++) deco.box(-24.3, 0.06 + r * 0.42, -8.5 + r * 0.25 + j * 0.47, 0.03, 0.3, 0.36, "#c9a66b"); }
  }
  // les archives: a porch on two columns under a pediment, a rose window, ivy up the corner
  { const t = new Vox(), stn = "#b8b8c4", ax = archives.mid.x, az = archives.z0 + archives.d;
    for (const x of [ax - 2.7, ax + 1.9]) { stone(deco, x, 0.3, az + 1.1, 0.8, 4, 0.8, stn, 3); deco.box(x - 0.15, 0, az + 0.95, 1.1, 0.3, 1.1, "#8d8d98"); t.box(x - 0.15, 4.3, az + 0.95, 1.1, 0.3, 1.1, "#8d8d98"); }
    t.box(ax - 3.1, 4.6, az, 6.2, 0.5, 2.2, stn); for (let i = 0; i < 3; i++) t.box(ax - 3.1 + i, 5.1 + i * 0.45, az, 6.2 - i * 2, 0.45, 2.2, i % 2 ? "#a8a8b4" : stn);
    [".bppb.", "bpyypb", "pyrryp", "pyrryp", "bpyypb", ".bppb."].forEach((row, r) => [...row].forEach((ch, k) => { if (ch !== ".") t.box(ax - 0.72 + k * 0.24, 8.4 - r * 0.24, az + 0.02, 0.24, 0.24, 0.05, IPAL[ch], true); }));
    for (let k = 0; k < 12; k++) { const x = -47.7 + k * 0.62, hh = k < 4 ? 3.6 + 3 * h2(k, 3) : 1 + 2.4 * h2(k, 3); for (let y = 0; y < hh; y += 0.5) (y < 3 ? deco : t).box(x + (h2(k, y) - 0.5) * 0.3, y, az + 0.02, 0.5, 0.5, 0.07, ["#2e6b3a", "#3a7d44", "#25552f"][Math.floor(h2(k + 9, y) * 3)]); }
    onTop(archives, t);
  }
  // la salle des machines: a copper boiler by the wall, pipes along the front, a tall stack (it steams at every call paid)
  { const t = new Vox(), cu = "#b87333", cu2 = "#8a5a2b", ry = treasury.h + treasury.roofH;
    deco.box(26.9, 0, -27.7, 2.4, 0.3, 1.8, "#3a3a44").box(26.8, 0.3, -27.8, 2.6, 2, 2, cu).box(26.74, 0.8, -27.86, 2.72, 0.16, 2.12, cu2).box(26.74, 1.7, -27.86, 2.72, 0.16, 2.12, cu2).box(27, 2.3, -27.6, 2.2, 0.3, 1.6, cu2).box(27.9, 2.6, -27.95, 0.3, 0.4, 0.3, cu);
    deco.box(27.3, 1.05, -25.8, 0.5, 0.5, 0.05, cream, true).box(27.5, 1.25, -25.76, 0.08, 0.22, 0.03, "#b3202f").box(28.3, 0.45, -25.8, 0.7, 0.5, 0.05, "#ff9b3d", true).box(26.75, 1.05, -27.1, 0.05, 0.5, 0.5, cream, true);
    t.box(27.9, 3, -27.95, 0.3, 3.2, 0.3, cu).box(25.7, 3.2, -43.6, 0.28, 0.28, 15.4, cu); for (let z = -43; z < -28.4; z += 3.6) t.box(25.64, 3.14, z, 0.4, 0.4, 0.3, cu2);
    t.box(44, treasury.h, -40.5, 1, treasury.roofH + 2.6, 1, "#3a3a44").box(43.92, ry + 2.2, -40.58, 1.16, 0.3, 1.16, "#d9b84a").box(43.92, ry + 0.6, -40.58, 1.16, 0.2, 1.16, cu2);
    onTop(treasury, t);
  }
  // l'imprimerie: three barrels of ink, a reel of paper, bales tied up
  { const ink = (x, z, c) => { barrel(x, z); deco.box(x + 0.12, 1.19, z + 0.12, 0.66, 0.03, 0.66, c).box(x - 0.02, 0.45, z + 0.3, 0.02, 0.3, 0.3, c); };
    ink(28.6, -23, "#16161c"); ink(28.6, -21.8, "#b3202f"); ink(27.5, -22.4, "#1d4f7a");
    deco.box(27.6, 0, -15.5, 1.5, 1.5, 1.3, cream).box(27.58, 0.55, -15.52, 1.54, 0.4, 1.34, "#e0d9c6").box(27.57, 0.55, -15.05, 0.03, 0.4, 0.4, "#8a6a3a");
    deco.box(27.7, 0, -13.7, 1.2, 0.45, 0.9, "#e9e4d6").box(27.75, 0.45, -13.65, 1.1, 0.4, 0.8, "#e0d9c6").box(28.2, 0, -13.72, 0.12, 0.87, 0.94, "#8a6a3a");
  }
  // la tour des sorts: crystals at its foot, a band of runes half-way up
  { const t = new Vox();
    const crystal = (x, z) => { g4Crystal(deco, x, 0.14, z, 0.5, 1.46, 0.5, "#c4a0ff"); g4Crystal(deco, x + 0.42, 0.14, z + 0.32, 0.38, 0.84, 0.38, "#9f7aea"); g4Crystal(deco, x - 0.3, 0.14, z + 0.26, 0.33, 0.52, 0.33, "#e0ccff"); deco.box(x - 0.4, 0, z - 0.1, 1.3, 0.14, 0.9, "#5d5d68"); solid(x - 0.3, 0, z, 1.1, 1.2, 0.7); };
    crystal(-33.3, 30.8); crystal(-47.2, 33.4); crystal(-41, 33.6); crystal(-47.4, 27);
    for (let k = 0; k < 7; k++) { const a = 1 + k * 1.2, hh = [0.7, 0.4, 0.7, 0.5][k % 4], y = 9 + (k % 2) * 0.2, c = k % 3 ? "#c4a0ff" : "#e0ccff";
      t.box(-45 + a, y, 22.94, 0.4, hh, 0.06, c, true).box(-45 + a, y, 33, 0.4, hh, 0.06, c, true).box(-46.06, y, 23 + a, 0.06, hh, 0.4, c, true).box(-34, y, 23 + a, 0.06, hh, 0.4, c, true);
      if (k % 3 === 1) t.box(-45 + a - 0.2, y + hh, 22.94, 0.8, 0.14, 0.06, c, true).box(-45 + a - 0.2, y + hh, 33, 0.8, 0.14, 0.06, c, true).box(-46.06, y + hh, 23 + a - 0.2, 0.06, 0.14, 0.8, c, true).box(-34, y + hh, 23 + a - 0.2, 0.06, 0.14, 0.8, c, true); }
    onTop(spells, t);
  }
  // le donjon: two braziers that never go out, a runner of red cloth to the door
  for (const x of [-4.5, 3.5]) { solid(x - 0.25, 0, -13.85, 1.5, 2, 1.5); fires.push(fireAt(x + 0.5, brazierAt(deco, x + 0.5, 0, -13.1), -13.1, 1.15)); }
  deco.top(-1.2, 0.1, -14, 2.4, 6, "#d9b84a").top(-1, 0.11, -14, 2, 6, "#8a1f2b");
}
signLb = label("", V(0, 0, 0), "sign", () => !!S.sign && S.sign !== S.near && !S.st && !S.room && !S.follow && !S.tp, 90); // from 26 m down to 4.5 m of the door: nearer, the line at the bottom says the name
// outside, things move with what happens inside
EXT = (() => {
  const cog = (x, y, z) => { const g = new T.Group(); for (let k = 0; k < 4; k++) { const m = mesh(0.3, 2.7, 0.22, "#d9b84a"); m.rotation.z = (k * Math.PI) / 4; g.add(m); } g.add(mesh(0.8, 0.8, 0.34, "#8a6a3a")); g.position.set(x, y, z); g.rotation.y = Math.PI / 2; return add(g); };
  // the Tri's four lanterns, one per decision, on a rack of their own in front of the wall: the last decision's one is lit and flares
  deco.box(23.3, 0, 18.5, 0.3, 3.9, 0.3, "#4a2f18").box(23.3, 0, 24.7, 0.3, 3.9, 0.3, "#4a2f18").box(23.2, 3.6, 18.2, 0.5, 0.3, 7.1, "#5a3a1e").box(23.1, 0, 18.3, 0.7, 0.3, 0.7, "#3a3a44").box(23.1, 0, 24.5, 0.7, 0.3, 0.7, "#3a3a44");
  const lamps = Object.keys(OUT).map((k, i) => {
    const z = 19.6 + i * 1.5, g = new T.Group(), core = mesh(0.46, 0.56, 0.46, OUT[k].col, true), cage = new Vox();
    deco.box(23.42, 3.0, z - 0.03, 0.06, 0.6, 0.06, "#2b2b35");
    cage.box(-0.33, 0.3, -0.33, 0.66, 0.1, 0.66, "#2b2b35").box(-0.33, -0.4, -0.33, 0.66, 0.1, 0.66, "#2b2b35"); for (const [a, b] of [[-0.33, -0.33], [0.25, -0.33], [-0.33, 0.25], [0.25, 0.25]]) cage.box(a, -0.3, b, 0.08, 0.6, 0.08, "#2b2b35");
    g.add(cage.build(), core); g.position.set(23.45, 2.6, z); g.userData = { k, core }; core.userData.b = tri; return add(g);
  });
  // the dial of the pass on the waiting room
  deco.box(27.82, 0.9, -5.2, 0.18, 2.4, 2.4, "#e9e4d6").box(27.76, 0.8, -5.3, 0.1, 2.6, 0.1, "#4a2f18").box(27.76, 0.8, -2.8, 0.1, 2.6, 0.1, "#4a2f18").box(27.76, 3.3, -5.3, 0.1, 0.1, 2.6, "#4a2f18").box(27.76, 0.8, -5.3, 0.1, 0.1, 2.6, "#4a2f18");
  for (let k = 0; k < 12; k++) deco.box(27.78, 2.05 + Math.cos((k * Math.PI) / 6) * 1 - 0.05, -4.05 + Math.sin((k * Math.PI) / 6) * 1, 0.06, 0.1, 0.1, k % 3 ? "#8d8d98" : "#2b2b35");
  const hand = new T.Group(), hm = mesh(0.08, 0.95, 0.12, "#b3202f", true); hm.position.y = 0.42; hand.add(hm); hand.position.set(27.74, 2.1, -4); add(hand);
  // the printery's sheets drying on a line
  deco.box(33.9, 0, -11.5, 0.2, 2.8, 0.2, "#4a2f18").box(42.9, 0, -11.5, 0.2, 2.8, 0.2, "#4a2f18").box(33.905, 2.7, -11.44, 9.19, 0.05, 0.05, "#c9a66b"); solid(33.9, 1.2, -11.55, 9.2, 1.5, 0.3);
  const sheets = [0, 1, 2, 3, 4].map((i) => { const pv = new T.Group(), m = mesh(1.1, 1.4, 0.05, i % 2 ? "#f3f0e7" : "#e0d9c6"); m.position.y = -0.7; pv.add(m); pv.position.set(35.4 + i * 1.6, 2.7, -11.4); return add(pv); });
  const orb = mesh(0.9, 0.9, 0.9, "#c4a0ff", true); orb.position.set(-40, spells.h + spells.roofH + 1.4, 28); add(orb); riders.push(orb);
  const shards = [0, 1, 2].map((i) => { const m = mesh(0.3, 0.6, 0.3, "#e0ccff", true); m.position.set(-40 + Math.cos(i * 2.1) * 1.6, spells.h + spells.roofH + 1.4, 28 + Math.sin(i * 2.1) * 1.6); riders.push(m); return add(m); });
  return { cogM: cog(25.8, 1.7, -41), cogA: cog(-25.8, 1.7, 5.6), lamps, hand, sheets, orb, shards, chimney: V(-43.3, 17.2, -5.7), stack: V(44.5, treasury.h + treasury.roofH + 3.2, -40), spin: 0, spinA: 0 };
})();
}
