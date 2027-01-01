import * as T from "three";
import { fr } from "../engine/boot.js";
import { DEC } from "../data/server-data.js";
import { Vox, dispose, simT } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { fiche } from "../ui/info-sheet.js";
import { KEEPER_AT } from "../ui/portraits.js";
import { talkHm } from "../data/replies.js";
import { lgCase } from "../ui/day-ledger.js";
import { PIN, pinItem } from "../ui/pointing.js";
import { hot } from "./buildings.js";
import { OUT_ST } from "./castle.js";
import { PIXFONT, paintedPlane } from "./square.js";
import { smallFit, smallIgnored, smallNone, smallTip } from "./stations-small-parts.js";
import { STORE, board, buildHeap, fitHeap, heapSize } from "./sewers-build.js";
import { FL } from "./sewers-plan.js";

/* ---------- what one learns in the sewers, and where it comes from ----------
   Ignored: he read the message (or its rule) and did not answer. It is no waste: what is written in a channel he listens to stays in his archives.
   - the heap, the rack: today's decisions, counted by the site (DEC: GET /api/jeu/monde, then each decision as it comes, data/live.js)
   - the bales and the board: the rows « triage » of the day's Journal (GET /api/journal). A row says the channel, the hour and what he decided; WHY is in
     the affair, so it is read by opening it, never on the sheet. The site does not keep the text of an ignored message beside its decision: no sheet shows one. */
const total = () => Object.values(DEC).reduce((s, n) => s + n, 0), share = () => DEC.ignored / Math.max(1, total());
const byChannel = () => { const by = new Map(); for (const a of smallIgnored()) { const k = a.source.split(" · ")[0]; by.set(k, (by.get(k) ?? 0) + 1); } return [...by].sort((p, q) => q[1] - p[1]); };
const PAPER = ["#efe9d8", "#e2dac4", "#d6cdb4"], s_ = (n) => (n > 1 ? "s" : "");

// a set of small parts, drawn again when its rows change; the whole answers the mouse as in the other « postes »
const SETS = [];
function set(st, root, rows, draw, key) {
  const o = { ps: [], mesh: null, k: null }, item = { quiet: true, parts: () => o.ps, tip: () => st.name, verb: (h) => (h.part?.a ? "Ouvrir" : PIN.item === item ? "Détacher" : "Épingler"), click: (h) => (h.part?.a ? lgCase(h.part.a) : pinItem(h)) }, m = hot(st, 0, 0, 0, 1, 1, 1, item), bb = new T.Box3(), a = new T.Vector3();
  o.sync = () => { const l = rows(), k = key(l); if (k === o.k) return; o.k = k; dispose(o.mesh); const g = new T.Group(), v = new Vox(); o.ps = draw(v, l, g); g.add(v.build()); o.mesh = g; root.add(g);
    bb.makeEmpty(); for (const { box: [x, y, z, w, h, d] } of o.ps) { bb.expandByPoint(a.set(x, y, z)); bb.expandByPoint(a.set(x + w, y + h, z + d)); } bb.getCenter(m.position); bb.getSize(m.scale); };
  SETS.push(o); return o;
}
let at = -9;
export function dataTick() { if (simT - at < 0.5 && simT >= at) return; at = simT; if (piled !== pile()) drawHeap2(); for (const o of SETS) o.sync(); }

// (the world read again, midnight: the count moves without a message falling)
let heap = null, heapIn = null, piled = 0; const pile = () => Math.round(DEC.ignored / 3.5);
export function drawHeap2() { if (!heapIn) return; piled = pile(); dispose(heap); heapIn.add((heap = buildHeap(DEC.ignored))); fitHeap(DEC.ignored); sizeHeapHot(OUT_ST.sewer.hots[0]); }
export const sizeHeapHot = (m) => { const q = 2 * heapSize(DEC.ignored); m.scale.set(q, 2.6, q); };
export function startHeap(root) { heapIn = root; drawHeap2(); }
export const heapTip = () => fiche("Le tas du jour", ["messages ignorés depuis minuit", fr(DEC.ignored)], "Une boule pour trois ou quatre messages.");
export const LINE = { x: 63.1, z: 30.8, y: -11, n: 10, pitch: 1.42, row: 1.24 };
export const RACK = { x: 93.45, y: FL + 0.8, z: -45.95, cell: 0.34 };
const ROOM_KEEPER = 1; // the sorter's messages: his panels (ui/portraits.js)
// what a « poste » is for, in its panel: a sentence, then its figures in big
const about = (st, [x, y, z, w, h, d], tip) => { KEEPER_AT[st.name] = ROOM_KEEPER; hot(st, x, y, z, w, h, d, { tip: () => { const f = tip(); f.n = ROOM_KEEPER; return f; } }); };
// a sheet of paper with its lines written in the signs' letters, and the stamp
function sheet(w, h) {
  const { m, g, cvs, tex } = paintedPlane(Math.round(w * 64), Math.round(h * 64), w, h), W = cvs.width, H = cvs.height; m.raycast = () => { /* the pointer goes through */ };
  const text = (t, y, px, bold) => { g.font = PIXFONT(px, bold); const wide = g.measureText(t).width; g.save(); g.translate(W / 2, y); g.scale(Math.min(1, (W - 8) / wide), 1); g.fillText(t, 0, 0); g.restore(); };
  m.show = (lines, stamp) => { m.said = [lines, stamp]; g.fillStyle = "#e9e1cb"; g.fillRect(0, 0, W, H); g.fillStyle = "#cfc5a8"; g.fillRect(0, H - 2, W, 2); g.fillRect(W - 2, 0, 2, H); g.fillStyle = "#26221d"; g.textAlign = "center"; g.textBaseline = "middle"; lines.forEach((t, i) => t && text(t.toUpperCase(), 15 + i * 18, 16, i === 0));
    if (stamp) { g.fillStyle = "#8a1f2b"; g.fillRect(12, H - 21, W - 24, 14); g.fillStyle = "#e9e1cb"; g.fillRect(13, H - 20, W - 26, 12); g.fillStyle = "#8a1f2b"; text("IGNORÉ", H - 14, 8, true); } tex.needsUpdate = true; };
  document.fonts?.load?.(PIXFONT(16, true)).then(() => m.said && m.show(...m.said), () => { /* the fallback font stays */ }); return m;
}

export function startData(root, st) {
  // the store: a bale per channel, as high as its share of the day; the last niche says how many channels are left
  const plates = STORE.map(([x, z, k]) => { const b = board(1.7, 0.4); b.position.set(k === 0 ? 114.38 : x, FL + 3.05, k === 0 ? z : k === 1 ? 4.03 : 17.97); b.rotation.y = k === 0 ? -Math.PI / 2 : k === 1 ? 0 : Math.PI; root.add(b); return b; });
  about(st.store, [103.7, FL, 10.9, 0.1, 0.1, 0.1], () => fiche(st.store.name, "Un ballot par salon. Plus il est haut, plus on y a ignoré de messages aujourd'hui.", ["salons", fr(byChannel().length)]));
  set(st.store, root, byChannel, (v, l) => {
    const fit = l.length <= STORE.length ? l.map((r) => ({ r })) : [...l.slice(0, STORE.length - 1).map((r) => ({ r })), { rest: l.slice(STORE.length - 1) }], top = l[0]?.[1] ?? 1;
    plates.forEach((p, i) => { const q = fit[i]; p.visible = !!q; if (q) p.say([(q.rest ? `ET ${q.rest.length} AUTRES` : q.r[0].replace(/^[^\p{L}\p{N}]+/u, "")).toUpperCase()]); });
    if (!l.length) return [{ box: [106.3, FL + 0.9, 9.9, 3.4, 0.6, 2.2], tip: smallNone("Aucun message ignoré aujourd'hui") }];
    return fit.map((q, i) => { const [x, z, k] = STORE[i], n = q.rest ? q.rest.reduce((s, r) => s + r[1], 0) : q.r[1], h = q.rest ? 0.9 : 0.25 + 1.95 * (n / top), W = k === 0 ? 0.8 : 1.5, D = k === 0 ? 1.5 : 0.8, y = FL + 0.18, X = x - W / 2, Z = z - D / 2, N = Math.max(1, Math.round(h / 0.13));
      surfAs(v, "cloth", () => { for (let j = 0; j < N; j++) v.box(X + (j % 3) * 0.025, y + (j * h) / N, Z + ((j * 2) % 3) * 0.025, W - 0.06, h / N - 0.018, D - 0.06, PAPER[(j + i) % 3]); if (k === 0) v.box(X - 0.02, y, z - 0.05, W + 0.02, h + 0.02, 0.1, "#b3202f"); else v.box(x - 0.05, y, Z - 0.02, 0.1, h + 0.02, D + 0.04, "#b3202f"); v.box(X - 0.02, y + h * 0.5, Z - 0.02, W + 0.04, 0.08, D + 0.04, "#8a2a33"); });
      return { box: [X - 0.05, y, Z - 0.05, W + 0.1, h + 0.1, D + 0.1], tip: () => (q.rest ? fiche(`Et ${q.rest.length} autres salons`, [`ignoré${s_(n)} aujourd'hui`, fr(n)]) : fiche(q.r[0], [`ignoré${s_(n)} aujourd'hui`, fr(n)])) }; });
  }, (l) => l.join());
  // the board under the balcony: the last ones, the newest by the stair. A sheet says when and where, and opens its affair
  // (two rows, to the right of the piers: nothing stands before it)
  const L = LINE, per = L.n / 2, W = per * L.pitch, mid = L.x + W / 2, head = board(W + 0.5, 0.62), place = (i) => [L.x + (per - (i % per) - 0.5) * L.pitch, L.y - Math.floor(i / per) * L.row]; head.say(["LES DERNIERS MESSAGES IGNORÉS"]); head.position.set(mid, L.y + 0.62, L.z - 0.16); head.rotation.y = Math.PI; root.add(head);
  about(st.line, [mid - W / 2 - 0.25, L.y + 0.3, L.z - 0.2, W + 0.5, 0.64, 0.2], () => fiche(st.line.name, "Les derniers messages laissés sans réponse, le plus récent en haut à gauche. Clique une feuille pour savoir pourquoi.", [`message${s_(DEC.ignored)} ignoré${s_(DEC.ignored)} aujourd'hui`, fr(DEC.ignored)]));
  const sheets = Array.from({ length: L.n }, (_, i) => { const m = sheet(1.24, 1.12); const [x, y] = place(i); m.position.set(x, y - 0.6, L.z - 0.1); m.rotation.y = Math.PI; root.add(m); return m; });
  set(st.line, root, () => smallIgnored().map((a) => ({ a })), (v, l) => {
    const low = L.y - 2 * L.row, H = 2 * L.row; surfAs(v, "wood", () => { v.box(L.x - 0.15, low, L.z, W + 0.3, H + 0.2, 0.12, "#4a3018"); for (const y of [low - 0.08, L.y + 0.16]) v.box(L.x - 0.25, y, L.z - 0.08, W + 0.5, 0.12, 0.22, "#6b4527"); for (const x of [L.x - 0.25, L.x + W + 0.1]) v.box(x, low - 0.08, L.z - 0.08, 0.15, H + 0.36, 0.22, "#6b4527"); });
    const fit = l.length ? smallFit(l, L.n) : []; sheets.forEach((m, i) => { const r = fit[i]; m.visible = !!r; if (r) m.show(r.more ? ["", `ET ${fr(r.n)}`, "AUTRES"] : [talkHm(r.a.at), r.a.source.split(" · ")[0].replace(/^[^\p{L}\p{N}]+/u, "")], !r.more); });
    if (!l.length) return [{ box: [L.x, low, L.z - 0.1, W, H, 0.2], tip: smallNone("Aucun message ignoré aujourd'hui") }];
    return fit.map((r, i) => { const [x, y] = place(i); v.box(x - 0.05, y - 0.1, L.z - 0.17, 0.1, 0.1, 0.08, "#b3202f"); return { box: [x - 0.62, y - 1.16, L.z - 0.18, 1.24, 1.14, 0.2], a: r.a, tip: smallTip(r) }; });
  }, (l) => l.length + (l[0]?.a.key ?? ""));
  // the share of the day: a rack of a hundred pigeonholes for a hundred messages. A crumpled ball: ignored; a sealed letter: the others
  const G = RACK, C = G.cell, lvl = board(10 * C + 0.5, 1.1); lvl.position.set(G.x + 5 * C, G.y + 10 * C + 0.85, G.z + 0.3); root.add(lvl);
  about(st.level, [G.x - 0.25, G.y + 10 * C + 0.3, G.z, 10 * C + 0.5, 1.1, 0.35], () => fiche(st.level.name, "Chaque case vaut un message sur cent, depuis minuit. Boule froissée : ignoré. Lettre au cachet rouge : tous les autres, réponses, réactions et silences choisis.", ["messages ignorés sur 100", total() ? Math.round(share() * 100) : 0], [`message${s_(total())} vu${s_(total())} aujourd'hui`, fr(total())]));
  set(st.level, root, () => [total() ? Math.round(share() * 100) : -1], (v, [p]) => {
    lvl.say(p < 0 ? ["AUCUN MESSAGE", "AUJOURD'HUI"] : [`${p} SUR 100`, "IGNORÉS AUJOURD'HUI"]); const S10 = 10 * C;
    surfAs(v, "wood", () => { v.box(G.x, G.y, G.z, S10, S10, 0.06, "#2a1c10"); for (let k = 0; k <= 10; k++) v.box(G.x + k * C - 0.025, G.y, G.z, 0.05, S10, 0.34, "#5a3a1e").box(G.x, G.y + k * C - 0.025, G.z, S10, 0.05, 0.34, "#5a3a1e"); for (const x of [G.x - 0.16, G.x + S10 + 0.02]) v.box(x, FL, G.z, 0.14, G.y - FL + S10 + 0.1, 0.4, "#6b4527"); });
    surfAs(v, "cloth", () => { for (let i = 0; i < 100 && p >= 0; i++) { const x = G.x + (i % 10) * C, y = G.y + Math.floor(i / 10) * C + 0.025, c = PAPER[(i * 7) % 3];
      if (i < p) { const j = ((i * 5) % 3) * 0.015; const X = x + 0.05 + j; v.box(X, y + 0.05, G.z + 0.1, 0.22, 0.13, 0.18, "#b5ad97").box(X + 0.04, y, G.z + 0.1, 0.14, 0.23, 0.18, "#a8a08a").box(X + 0.05, y + 0.06, G.z + 0.28, 0.12, 0.11, 0.03, "#cbc3ac").box(X + 0.05 + j, y + 0.11, G.z + 0.31, 0.09, 0.015, 0.005, "#6f6855"); }
      else v.box(x + 0.05, y + 0.02, G.z + 0.2, C - 0.1, 0.24, 0.05, "#fbf6e6").box(x + 0.05, y + 0.2, G.z + 0.25, C - 0.1, 0.02, 0.01, c).box(x + C / 2 - 0.045, y + 0.1, G.z + 0.25, 0.09, 0.09, 0.02, "#ff4757"); } });
    return [{ box: [G.x - 0.16, G.y, G.z, S10 + 0.32, S10, 0.4], tip: () => fiche("La part ignorée", ["messages ignorés", fr(DEC.ignored)], ["messages vus depuis minuit", fr(total())]) }];
  }, (l) => l.join());
}
