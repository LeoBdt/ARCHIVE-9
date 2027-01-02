import { V } from "../engine/boot.js";
import { DRAWERS } from "../data/server-data.js";
import { atOnce } from "../engine/slices.js";
import { S, Vox, add, dispose, solid } from "../engine/three-setup.js";
import { label } from "../engine/labels.js";
import { fiche } from "../ui/info-sheet.js";
import { posteScroll } from "./stations.js";
import { F, hot, station } from "./buildings.js";
import { player } from "../actors/people.js";
import { lbWidth } from "../camera/views.js";
import { ARCH, rowAt, rowFor } from "./archive-plan.js";

/* ---------- the shelves of the archives: one per dossier, a row per drawer, a scroll per fragment (where they stand: archive-plan.js) ---------- */
const rowCount = (s, r) => s.ds.items.filter((d) => s.rows[r].drawers.includes(d)).length;
const VIEW = 2; // cases in one view
const TWIN = 0.4; // between the insides of two cases of the same shelf: their two sides (0.18 each) and a hair
// the inside of one case of a shelf: its left end on the x axis and its width (case 0 is on the left of whoever stands in front)
function boxOf(s, box) {
  if (s.cases === 1) return { x: s.p.x, w: s.W };
  const w = (s.W - TWIN * (s.cases - 1)) / s.cases, k = s.f > 0 ? box : s.cases - 1 - box; return { x: s.p.x + k * (w + TWIN), w };
}
// where each scroll of a shelf lies: side by side in its drawer, thinner when the drawer fills up (from the left of whoever stands in front of the
// shelf); where they would be too thin to point at, piled in ranks as high as the drawer lets them. { sp: from one to the next, h: how high one is }
const packOf = (s, r, n) => {
  const { w } = boxOf(s, rowAt(r).box), ranks = Math.max(1, Math.ceil(n / Math.floor((w + 1e-6) / ARCH.MIN_SCROLL))), per = Math.ceil(n / ranks);
  return { per: Math.max(per, 1), sp: Math.min(0.16, w / Math.max(per, 1)), h: Math.min(0.13, 0.28 / ranks) };
};
const slotAt = (s, r, j, { per, sp, h }) => {
  const { box, level } = rowAt(r), { x, w } = boxOf(s, box), k = (j % per) + 0.5, up = Math.floor(j / per) * h - (0.13 - h) / 2;
  return V(s.f > 0 ? x + 0.05 + k * sp : x + w - 0.05 - k * sp, s.p.y + 0.24 + level * ARCH.ROW + up, s.p.z + s.f * 0.2);
};
export function shelfSlots(s) {
  for (const d of s.ds.items) rowFor(s, d);
  const counts = DRAWERS.map((_, d) => s.ds.items.filter((x) => x === d).length), at = DRAWERS.map(() => 0), packs = s.rows.map((_, r) => packOf(s, r, rowCount(s, r)));
  // (the drawers of one row lie one after the other, not mixed)
  for (const row of s.rows) row.drawers.reduce((n, d) => ((at[d] = n), n + counts[d]), 0);
  return s.ds.items.map((dr, k) => { const r = rowFor(s, dr), q = packs[r]; return { k, dr, sp: q.sp, h: q.h, p: slotAt(s, r, at[dr]++, q) }; });
}
// a tab of the row's colour down the case's side, where its name hangs up close
function tag(v, s, r) {
  const { box, level } = rowAt(r), { x, w } = boxOf(s, box), right = (s.f > 0) === (box > 0);
  v.box(right ? x + w + 0.16 : x - 0.2, s.p.y + 0.22 + level * ARCH.ROW, s.f > 0 ? s.p.z + 0.45 : s.p.z - 0.47, 0.04, 0.2, 0.02, s.rows[r].color);
}
const nameAt = (s, r) => { const { box, level } = rowAt(r), { x, w } = boxOf(s, box); return V((s.f > 0) === (box > 0) ? x + w + 0.3 : x - 0.3, s.p.y + 0.42 + level * ARCH.ROW, s.p.z + s.f * 0.35); };
// the scrolls of a shelf, redrawn when one comes or goes (the cases are drawn once, all together)
export function* shelfDrawn(s) {
  const sv = new Vox();
  for (const t of shelfSlots(s)) { posteScroll(sv, t, t.sp * 0.8, s.f, DRAWERS[t.dr][1]); yield; }
  if (s.mesh) dispose(s.mesh);
  s.mesh = s.scrolls = sv.build(false); s.mesh.visible = !s.views.includes(S.st); add(s.mesh);
}
export const drawShelf = (s) => atOnce(shelfDrawn(s));
export const slotOf = (s, dr) => { const r = rowFor(s, dr), n = rowCount(s, r); return slotAt(s, r, n, packOf(s, r, n + 1)); };

export const titleOf = (ds) => (ds.name === "Le Royaume" ? "Dossier du Royaume" : `Dossier de ${ds.name}`);
// the shelves of one floor. at(aisle): the north edge of an aisle; Y: the floor; from: how many shelves there are already (their notes go by number)
export function* buildShelves(b, places, { cx, Y = 0, at: aisleAt, from = 0 }) {
  const { UNIT, AISLE, DEEP } = ARCH, pitch = AISLE + 2 * DEEP, shelves = [], frames = new Vox(), H = 2.7;
  for (const [i, { ds, rows, cases, span, aisle, north, east, j }] of places.entries()) {
    // p: the shelf's left end and the line its scrolls lie on; f: +1 it faces south, -1 north; az: the middle of its aisle
    const W = span * UNIT - 0.4, f = north ? 1 : -1, at = aisleAt(aisle), az = at + pitch / 2;
    const p = V(east ? cx + ARCH.NAVE / 2 + j * UNIT + 0.2 : cx - ARCH.NAVE / 2 - (j + span) * UNIT + 0.2, Y, north ? at + 0.15 : at + pitch - 0.15), mx = p.x + W / 2;
    const zb = (dz, dd) => (f > 0 ? p.z + dz : p.z - dz - dd);
    solid(p.x - 0.18, Y, zb(-0.15, DEEP), W + 0.36, H + 0.1, DEEP);
    const sh_ = { ds, rows, cases, p, f, W, H, az, aisle, north, mesh: null, st: null, views: [] };
    const count = (r) => rowCount(sh_, r);
    // one « poste » for two cases: more side by side don't fit the view of an aisle, so a dossier with many drawers of its own has a second one for them
    for (let k = 0; k < cases; k += VIEW) {
      const first = k * ARCH.LEVELS, seen = () => sh_.rows.slice(first, first + VIEW * ARCH.LEVELS).map((q, r) => [q, first + r]), ends = [k, Math.min(k + VIEW, cases) - 1].map((c) => boxOf(sh_, c)), x0 = Math.min(...ends.map((e) => e.x)), w = Math.max(...ends.map((e) => e.x + e.w)) - x0;
      const st = station(b, titleOf(ds), V(x0 + w / 2, Y + 1.5, p.z + f * 2.9), V(x0 + w / 2, Y + 1.45, p.z), { quiet: true, clearOfThings: cases > 1, log: "sh" + (from + i), line: "", chart: () => seen().map(([q, r]) => [q.name, count(r), q.color]),
        // the drawers' names hang beside the case (the labels below): the view holds the first and the last, and half the widest one each side
        hold: () => seen().flatMap(([, r], n, l) => (n === 0 || n === l.length - 1 || cases > 1 ? [nameAt(sh_, r)] : [])), pad: () => Math.max(0, ...seen().map(([q, r]) => lbWidth(`${q.name} · ${count(r)}`))) / 2 });
      st.shelf = sh_; st.first = first; sh_.views.push(st);
      hot(st, x0 - 0.18, Y, zb(-0.15, 0.7), w + 0.36, H + 0.2, 0.7, { tip: () => fiche(st.name, [ds.items.length > 1 ? "fragments" : "fragment", ds.items.length]) });
    }
    [sh_.st] = sh_.views; shelves.push(sh_);
    // the case: back, sides, top, a board under each drawer, the drawers' colours down one side, a brass plate (red for the Royaume)
    for (let k = 0; k < cases; k++) {
      const { x, w } = boxOf(sh_, k);
      frames.box(x - 0.1, Y + F, zb(-0.15, 0.1), w + 0.2, H, 0.1, "#4a2f18").box(x - 0.18, Y + F, zb(-0.15, 0.6), 0.08, H, 0.6, "#5a3a1e").box(x + w + 0.1, Y + F, zb(-0.15, 0.6), 0.08, H, 0.6, "#5a3a1e").box(x - 0.22, Y + F + H, zb(-0.18, 0.66), w + 0.44, 0.1, 0.66, "#5a3a1e");
      for (let l = 0; l <= ARCH.LEVELS; l++) frames.box(x - 0.1, Y + 0.12 + l * ARCH.ROW, zb(-0.05, 0.5), w + 0.2, 0.05, 0.5, "#6b4527");
      yield;
    }
    rows.forEach((_, r) => tag(frames, sh_, r));
    frames.box(mx - 0.45, Y + F + H + 0.02, zb(0.48, 0.03), 0.9, 0.16, 0.03, from + i ? "#d9b84a" : "#b3202f", !(from + i)); yield;
  }
  add(frames.build());
  return shelves;
}
// up close, the names of the rows (one set of labels, wherever you look). most: how many the fullest shelf has
export function rowLabels(most) {
  for (let k = 0; k < Math.min(most, VIEW * ARCH.LEVELS); k++) label("", V(0, 0, 0), "", () => !!S.st?.shelf && S.st.first + k < S.st.shelf.rows.length, 12).tick = (l) => { const s = S.st.shelf, r = S.st.first + k; l.pos.copy(nameAt(s, r)); l.set(`${s.rows[r].name} · ${rowCount(s, r)}`); };
}
// walking by, the name of the nearest shelf and no other
export function nearLabel(b, shelves) {
  let near = null; const lb = label("", V(0, 0, 0), "", () => { near = null; if (S.room !== b || S.st || S.follow) return false; let bd = 2.6; for (const s of shelves) { const dd = Math.hypot(Math.min(Math.max(player.position.x, s.p.x), s.p.x + s.W) - player.position.x, s.p.z + s.f * 0.45 - player.position.z); if (dd < bd && (player.position.z - s.p.z) * s.f > 0) { bd = dd; near = s; } } return !!near; }, 40);
  lb.tick = (l) => { l.pos.set(near.p.x + near.W / 2, near.p.y + near.H + 0.55, near.p.z + near.f * 0.3); l.set(`${near.st.name} · ${near.ds.items.length}`); };
}
