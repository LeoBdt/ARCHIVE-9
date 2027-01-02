import { whenBuilt } from "../engine/slices.js";
import { V, short } from "../engine/boot.js";
import { CH } from "../data/server-data.js";
import { add } from "../engine/three-setup.js";
import { g4Slate } from "../engine/grain-named-rules.js";
import { MAIN_W, ROADS, SLOTS, STREET_W } from "./town.js";
import { KEEP, deco } from "./land.js";
import { fiche } from "../ui/info-sheet.js";
import { hot, msgsFig, station } from "./buildings.js";
import { OUT_ST, emojiAt } from "./castle.js";
import { far } from "./surroundings.js";
import { PIXFONT, paintedPlane } from "./square.js";



export function init() {
/* ---------- more channels than the land can house: the board of those without a house ---------- */
// The land holds PLACES_ALL.length houses (23-town.js; 61 today). A channel past that is not lost: its name, its messages and its last hour are on
// this board, at the crossing of the last street. A house never moves, so the first to have been listened to keep theirs.
if (CH.length > SLOTS.length) {
  const list = CH.slice(SLOTS.length), rz = ROADS.at(-1), w = 6.4, h = 3.4, x0 = MAIN_W + 2, z = rz + STREET_W + 4, y = 0.9, COLS = 3, ROWS = 14, wood = "#5a3a1e"; // 42 names on its face; the rest in its line
  KEEP.push([x0 - 1, z - 3, x0 + w + 1, z + 9]);
  for (const x of [x0 - 0.2, x0 + w - 0.05]) deco.box(x, 0, z - 0.13, 0.25, y + h + 0.5, 0.26, "#4a2f18"); deco.box(x0 - 0.1, y - 0.1, z - 0.1, w + 0.2, h + 0.2, 0.2, wood); far.box(x0 - 0.5, y + h + 0.1, z - 0.6, w + 1, 0.25, 1.2, "#26404f").box(x0 - 0.25, y + h + 0.35, z - 0.35, w + 0.5, 0.25, 0.7, "#1f3440");
  const P = paintedPlane(384, 204, w - 0.2, h - 0.2); P.m.position.set(x0 + w / 2, y + h / 2, z + 0.11); add(P.m);
  const paint = () => { const g = P.g, plain = (c) => c.name.replace(emojiAt(c.name), "").replace(/^[┃\s]+/, "").toUpperCase(); g.fillStyle = "#2b2b35"; g.fillRect(0, 0, 384, 204); g4Slate(g, 384, 204, 2); g.fillStyle = "#f5d76e"; g.font = PIXFONT(16, true); g.textBaseline = "top"; g.fillText("SALONS SANS MAISON", 10, 6); g.font = PIXFONT(8); g.fillStyle = "#e9e9ee"; list.slice(0, COLS * ROWS).forEach((c, k) => { g.save(); g.translate(10 + Math.floor(k / ROWS) * 124, 32 + (k % ROWS) * 12); const m = g.measureText(plain(c)).width; g.scale(Math.min(1, 116 / m), 1); g.fillText(plain(c), 0, 0); g.restore(); }); P.tex.needsUpdate = true; };
  paint(); whenBuilt(paint, { also: document.fonts?.ready });
  const st = station(null, "Les salons sans maison", V(x0 + w / 2, 3.2, z + 7), V(x0 + w / 2, y + h / 2, z), { quiet: true, line: `${list.length} salons écoutés n'ont plus de place le long des rues.` }); OUT_ST.overflow = st;
  const cw = w / COLS, rh = (h - 0.55) / ROWS;
  hot(st, x0, y, z - 0.05, w, h, 0.2, { parts: list.slice(0, COLS * ROWS).map((c, k) => ({ box: [x0 + Math.floor(k / ROWS) * cw, y + h - 0.55 - (k % ROWS + 1) * rh, z + 0.08, cw, rh, 0.08], tip: () => fiche(c.name, msgsFig(c.n), ["dans la dernière heure", c.hp + c.hb]) })), tip: () => fiche("Les salons sans maison", list.length > COLS * ROWS ? `et ${list.length - COLS * ROWS} de plus : ${list.slice(COLS * ROWS).map((c) => short(c.name)).join(", ")}` : ["salons", list.length]) });
}
}
