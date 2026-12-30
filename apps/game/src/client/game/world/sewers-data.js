import * as T from "three";
import { fr } from "../engine/boot.js";
import { DEC } from "../data/server-data.js";
import { Vox, dispose, simT } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { g4In } from "../engine/grain-named.js";
import { fiche } from "../ui/info-sheet.js";
import { lgCase } from "../ui/day-ledger.js";
import { PIN, pinItem } from "../ui/pointing.js";
import { hot } from "./buildings.js";
import { smallFit, smallIgnored, smallNone, smallTip } from "./stations-small-parts.js";
import { STORE, board, buildHeap } from "./sewers-build.js";
import { FL } from "./sewers-plan.js";

/* ---------- what one learns in the sewers, and where it comes from ----------
   Ignored: he read the message (or its rule) and did not answer. It is no waste: what is written in a channel he listens to stays in his archives.
   - the heap, the level: today's decisions, counted by the site (DEC: GET /api/jeu/monde, then each decision as it comes, data/live.js)
   - the bales and the line: the rows « triage » of the day's Journal (GET /api/journal). A row says the channel, the hour and what he decided; WHY is in
     the affair, so it is read by opening it, never on the sheet. The site does not keep the text of an ignored message beside its decision: no sheet shows one. */
const total = () => DEC.ignored + DEC.silent + DEC.replied + DEC.reacted + (DEC.offline ?? 0), share = () => DEC.ignored / Math.max(1, total());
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
export function drawHeap2() { if (!heapIn) return; piled = pile(); dispose(heap); heapIn.add((heap = buildHeap(DEC.ignored))); }
export function startHeap(root) { heapIn = root; drawHeap2(); }
export const heapTip = () => fiche("Le tas du jour", ["messages ignorés depuis minuit", fr(DEC.ignored)], "Une boule pour trois ou quatre messages.");
export const LINE = { x: 64.2, z: 29.7, y: -11.5, n: 14, pitch: 1.02 };

export function startData(root, st) {
  // the store: a bale per channel, as high as its share of the day; the last niche says how many channels are left
  const plates = STORE.map(([x, z, k]) => { const b = board(1.7, 0.4); b.position.set(k === 0 ? 114.38 : x, FL + 3.05, k === 0 ? z : k === 1 ? 4.03 : 17.97); b.rotation.y = k === 0 ? -Math.PI / 2 : k === 1 ? 0 : Math.PI; root.add(b); return b; });
  set(st.store, root, byChannel, (v, l) => {
    const fit = l.length <= STORE.length ? l.map((r) => ({ r })) : [...l.slice(0, STORE.length - 1).map((r) => ({ r })), { rest: l.slice(STORE.length - 1) }], top = l[0]?.[1] ?? 1;
    plates.forEach((p, i) => { const q = fit[i]; p.visible = !!q; if (q) p.say([(q.rest ? `ET ${q.rest.length} AUTRES` : q.r[0].replace(/^[^\p{L}\p{N}]+/u, "")).toUpperCase()]); });
    if (!l.length) return [{ box: [106.3, FL + 0.9, 9.9, 3.4, 0.6, 2.2], tip: smallNone("Aucun message ignoré aujourd'hui") }];
    return fit.map((q, i) => { const [x, z, k] = STORE[i], n = q.rest ? q.rest.reduce((s, r) => s + r[1], 0) : q.r[1], h = q.rest ? 0.9 : 0.25 + 1.95 * (n / top), W = k === 0 ? 0.8 : 1.5, D = k === 0 ? 1.5 : 0.8, y = FL + 0.18, X = x - W / 2, Z = z - D / 2, N = Math.max(1, Math.round(h / 0.13));
      surfAs(v, "cloth", () => { for (let j = 0; j < N; j++) v.box(X + (j % 3) * 0.025, y + (j * h) / N, Z + ((j * 2) % 3) * 0.025, W - 0.06, h / N - 0.018, D - 0.06, PAPER[(j + i) % 3]); if (k === 0) v.box(X - 0.02, y, z - 0.05, W + 0.02, h + 0.02, 0.1, "#b3202f"); else v.box(x - 0.05, y, Z - 0.02, 0.1, h + 0.02, D + 0.04, "#b3202f"); v.box(X - 0.02, y + h * 0.5, Z - 0.02, W + 0.04, 0.08, D + 0.04, "#8a2a33"); });
      return { box: [X - 0.05, y, Z - 0.05, W + 0.1, h + 0.1, D + 0.1], tip: () => (q.rest ? fiche(`Et ${q.rest.length} autres salons`, [`ignoré${s_(n)} aujourd'hui`, fr(n)]) : fiche(q.r[0], [`ignoré${s_(n)} aujourd'hui`, fr(n)])) }; });
  }, (l) => l.join());
  // the line under the balcony: the last ones, the newest by the stair. A sheet opens its affair
  const L = LINE; set(st.line, root, () => smallIgnored().map((a) => ({ a })), (v, l) => {
    g4In("egouts", () => "wood3", () => { for (const x of [L.x - 0.3, L.x + L.n * L.pitch]) v.box(x, FL, L.z - 0.08, 0.16, 3.1, 0.16, "#6b4527"); }); v.box(L.x - 0.2, L.y + 0.02, L.z - 0.02, L.n * L.pitch + 0.3, 0.035, 0.035, "#c9b98a");
    if (!l.length) return [{ box: [L.x, L.y - 0.2, L.z - 0.1, L.n * L.pitch, 0.4, 0.2], tip: smallNone("Aucun message ignoré aujourd'hui") }];
    return smallFit(l, L.n).map((r, i) => { const x = L.x + i * L.pitch, dy = ((i * 5) % 3) * 0.04, h = 1.02 + ((i * 7) % 4) * 0.05, z = L.z - 0.03 + ((i % 3) - 1) * 0.03, y = L.y - h - dy + 0.05; surfAs(v, "cloth", () => { v.box(x, y, z, 0.8, h, 0.03, PAPER[i % 3]); if (r.more) v.box(x + 0.05, y - 0.05, z + 0.03, 0.8, h, 0.03, PAPER[1]); });
      for (const e of [0.12, 0.58]) v.box(x + e, L.y - 0.07, z - 0.03, 0.09, 0.2, 0.09, "#b3202f"); for (let k = 0; k < 3; k++) v.box(x + 0.12, y + h - 0.34 - k * 0.16, z - 0.012, 0.56 - ((i + k) % 3) * 0.12, 0.05, 0.01, "#8f8873"); v.box(x + 0.52, y + 0.12, z - 0.014, 0.18, 0.18, 0.012, "#8d8d98"); // the grey stamp « ignoré »
      return { box: [x, y - 0.05, z - 0.08, 0.84, h + 0.15, 0.2], a: r.a, tip: smallTip(r) }; });
  }, (l) => l.length + (l[0]?.a.key ?? ""));
  // the level of the day: how much of what he saw he let pass. The glass is 5 m, a mark every tenth
  const lvl = board(4.6, 0.5); lvl.position.set(90, FL + 2.95 + 0.6, -45.4); root.add(lvl);
  set(st.level, root, () => [Math.round(share() * 100)], (v, [p]) => {
    lvl.say([`IGNORÉS : ${p} SUR 100`]); const x = 95, z = -45.4, y = FL + 0.6, H = 5, h = (H * p) / 100;
    g4In("egouts", () => "iron3", () => { v.box(x - 0.7, FL, z - 0.45, 1.4, 0.6, 0.9, "#4a4a55").box(x - 0.6, y + H, z - 0.4, 1.2, 0.35, 0.8, "#4a4a55"); for (const [a, b] of [[-0.55, -0.35], [0.43, -0.35], [-0.55, 0.23], [0.43, 0.23]]) v.box(x + a, y, z + b, 0.12, H, 0.12, "#2b2b35"); });
    v.box(x - 0.4, y, z - 0.22, 0.8, h, 0.44, "#70734f").box(x - 0.42, y + h, z - 0.24, 0.84, 0.1, 0.48, "#d9cda4"); for (let k = 0; k <= 10; k++) v.box(x - 0.62, y + (H * k) / 10 - 0.02, z + 0.36, k % 5 ? 0.3 : 0.55, 0.05, 0.04, "#e9e4d6"); v.box(x + 0.45, y + h - 0.08, z + 0.3, 0.45, 0.16, 0.12, "#b3202f");
    return [{ box: [x - 0.7, FL, z - 0.5, 1.6, H + 1, 1], tip: () => fiche("Le niveau du jour", ["messages ignorés", fr(DEC.ignored)], [`messages vus depuis minuit`, fr(total())]) }];
  }, (l) => l.join());
}
