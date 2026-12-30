import { SEW } from "./sewers-hook.js";
import { T, fr, hash } from "../engine/boot.js";
import { SKILLS, STEPS, TIDY } from "../data/server-data.js";
import { S, Vox, add, dispose, simT, solid } from "../engine/three-setup.js";
import { fiche } from "../ui/info-sheet.js";
import { F, hot } from "./buildings.js";
import { OUT_ST, PASS_EVERY, archives, keep, mmss, pass, printery, spells, tri, waiting } from "./castle.js";
import { critters } from "./surroundings.js";
import { PIN, pinItem } from "../ui/pointing.js";
import { talkHm } from "../data/replies.js";
import { HG, LECT, SKILL_LIMITS, TILE, mySkills, permanentSkills } from "./waiting-room-spell-tower.js";
import { LG, LG_AT, LG_PX, lgCase, lgCosts, lgS, lgWhole } from "../ui/day-ledger.js";

/* ---------- the small things of the « postes » that had none: each one is a row the site already has ----------
   Outside, a « poste » answers as a whole; once open, only its small parts do (wholeOf, 65-views.js). Ten had none. Their rows come from the day's
   Journal (LG.all: GET /api/journal), the skills' limits and the pass's clock. 0 rows: the empty holder says so. More rows than places: the newest,
   and the last place says how many more. A click opens the affair, as in the day's ledger. */
const SMALL = [];
// rows(): the data; draw(v, rows): draws them in v and gives back the parts { box, tip, a? (its affair) }; key(rows): redrawn when it changes
function smallParts(st, rows, draw, key = (l) => l.map((r) => r.a?.key ?? r.n).join()) {
  const o = { ps: [], mesh: null, k: null }, item = { quiet: true, parts: () => o.ps, tip: () => st.name, verb: (h) => (h.part?.a ? "Ouvrir" : PIN.item === item ? "Détacher" : "Épingler"), click: (h) => (h.part?.a ? lgCase(h.part.a) : pinItem(h)) };
  const m = hot(st, 0, 0, 0, 1, 1, 1, item), bb = new T.Box3(), a = new T.Vector3();
  o.sync = () => {
    const l = rows(), k = key(l); if (k === o.k) return; o.k = k; dispose(o.mesh); const v = new Vox(); o.ps = draw(v, l); o.mesh = v.bx ? add(v.build()) : null;
    bb.makeEmpty(); for (const { box: [x, y, z, w, h, d] } of o.ps) { bb.expandByPoint(a.set(x, y, z)); bb.expandByPoint(a.set(x + w, y + h, z + d)); }
    bb.getCenter(m.position); bb.getSize(m.scale);
  };
  o.sync(); SMALL.push(o); return o;
}
// n places: all the rows, or the newest and one place for the others
export const smallFit = (l, n) => (l.length <= n ? l : [...l.slice(0, n - 1), { n: l.length - n + 1, more: true }]);
export const smallTip = (r) => () => (r.more ? fiche(`Et ${fr(r.n)} autre${lgS(r.n)}`) : fiche(r.t ?? r.a.what, [r.t ? r.a.what : r.a.source, "", talkHm(r.a.at)], r.why ? r.why : "", r.cost ? lgCosts(r.a).map((c) => ["", c]) : ""));
const smallKind = (k) => () => LG.all.filter((a) => a.kind === k).map((a) => ({ a }));
const PAPER = ["#f3f0e7", "#e9e4d6", "#e0d9c6"];

/* --- the hatch: the last letters thrown away, on its bars. The sewers: the day's, tied in one bale per salon --- */
export const smallIgnored = () => LG.all.filter((a) => a.kind === "triage");

/* --- the archives: what the evening's tidying did (the ops of its affairs): three piles on the Concierge's desk, a slip on the mantel per fragment burnt --- */
// the ops are in the affairs themselves: read once you are in the archives, one after the other (the site goes through its day for each)
function smallTidied() {
  const out = []; let asked = false;
  for (const a of LG.all) {
    if (a.source !== "Rangement" || !a.steps.some((s) => s.what === "Ce que j'ai fait")) continue;
    const route = lgWhole(a); let c = route.peek(); if (!c && !asked && S.room === archives) { const held = route.read(); c = held.data; asked = held.state === "loading"; }
    for (const s of c?.steps ?? []) if (s.what === "Ce que j'ai fait") for (const t of s.sections[0]?.items ?? []) out.push({ a, t });
  }
  return out;
}
const smallOps = (re) => smallTidied().filter((o) => re.test(o.t));
// nothing to show: because there was none, or because the day isn't read yet
export const smallNone = (t) => () => fiche(LG.word || t);
const smallZ = (z) => z + archives.home.z + 28.2; // the reading room follows the south wall (Z, 40-castle.js)
const SMALL_OPS = [["move", "déplacé", / déplacé/, "#4aa3ff"], ["merge", "fusionné", / fusionné/, "#f5d76e"], ["delete", "retiré", / retiré/, "#b3202f"]];

export function init() {
// the ledger grows by one affair at a time: nothing to look at again before it does (the others follow their own numbers)
{ let at = -1; critters.push({ tick: () => { if (simT - at < 0.5 && simT >= at) return; at = simT; for (const o of SMALL) o.sync(); } }); }

/* --- the Crieur: a card on the balcony's rail for each welcome in voice --- */
smallParts(OUT_ST.crier, smallKind("voice"), (v, l) => {
  const n = Math.floor(7.2 / 0.78), y = 5.6; // the rail is 7.2 long, a card 0.62 wide
  if (!l.length) return [{ box: [-3.6, 6.28, 51.66, 7.2, 0.18, 0.26], tip: smallNone("Personne accueilli en vocal aujourd'hui") }];
  return smallFit(l, n).map((r, i, s) => { const x = (i - s.length / 2) * 0.78 + 0.08; v.box(x, y, 51.91, 0.62, 0.72, 0.03, r.more ? PAPER[2] : PAPER[0]).box(x, y + 0.56, 51.94, 0.62, 0.16, 0.01, "#f5c04a").box(x + 0.1, y + 0.34, 51.94, 0.42, 0.05, 0.01, "#33333b").box(x + 0.1, y + 0.2, 51.94, 0.28, 0.05, 0.01, "#33333b"); return { box: [x, y, 51.88, 0.62, 0.74, 0.1], a: r.a, tip: smallTip(r) }; });
});

/* --- the Éclaireur: a rack of rolled letters, one per search on the web (a search belongs to the answer it was made for) --- */
{
  const X = 53.3, Y = 12.6, Z = 46.7, cols = 6, lines = 3, cw = 0.32, ch = 0.36, W = cols * cw + 0.08, wood = "#4a2f18", v0 = new Vox();
  v0.box(X, Y, Z, 0.08, 1.96, 0.34, wood).box(X + W - 0.08, Y, Z, 0.08, 1.96, 0.34, wood).box(X + 0.08, Y + 0.8, Z, W - 0.16, 1.16, 0.04, "#5a3a1e"); for (let j = 0; j <= lines; j++) v0.box(X + 0.08, Y + 0.8 + j * ch, Z + 0.04, W - 0.16, 0.05, 0.29, "#6b4527");
  add(v0.build()); solid(X, Y, Z, W, 1.96, 0.34);
  const rows = () => LG.all.filter((a) => a.kind === "reply" && !a.private).flatMap((a) => a.steps.filter((s) => s.kind === "search").map((s) => ({ a, t: s.what })));
  smallParts(OUT_ST.scout, rows, (v, l) => (!l.length ? [{ box: [X, Y + 0.8, Z, W, 1.16, 0.36], tip: smallNone("Aucune recherche sur le web aujourd'hui") }]
    : smallFit(l, cols * lines).map((r, i) => { const x = X + 0.08 + (i % cols) * cw, y = Y + 0.85 + (lines - 1 - Math.floor(i / cols)) * ch; v.box(x + 0.03, y, Z + 0.05, 0.2, 0.2, 0.33, r.more ? PAPER[2] : PAPER[0]).box(x + 0.02, y - 0.01, Z + 0.22, 0.22, 0.22, 0.06, "#7cc4ff"); return { box: [x, y - 0.02, Z + 0.02, cw - 0.04, ch - 0.06, 0.38], a: r.a, tip: smallTip(r) }; })), (l) => l.length + (l[0]?.a.key ?? ""));
}
smallParts(tri.stations.find((s) => s.name === "La trappe des égouts"), () => smallIgnored().map((a) => ({ a })), (v, l) => {
  const N = 4, p = 0.5, y = F + 0.26; // the bars are 0.5 apart
  if (!l.length) return [{ box: [42.5, F, 32.5, 2, 0.32, 2], tip: smallNone("Aucun message ignoré aujourd'hui") }];
  return smallFit(l, N * N).map((r, i) => { const x = 42.45 + (i % N) * p, z = 32.55 + Math.floor(i / N) * p, h = r.more ? 0.14 : 0.03; v.box(x, y, z, 0.42, h, 0.34, PAPER[i % 3]).box(x + 0.06, y + h, z + 0.08, 0.26, 0.005, 0.03, "#8d8d98").box(x + 0.06, y + h, z + 0.18, 0.18, 0.005, 0.03, "#8d8d98"); return { box: [x, y - 0.02, z, 0.42, h + 0.05, 0.34], a: r.a, tip: smallTip(r) }; });
}, (l) => l.length + (l[0]?.a.key ?? ""));
if (!SEW.on) smallParts(OUT_ST.sewer, () => { const by = new Map(); for (const a of smallIgnored()) { const k = a.source.split(" · ")[0]; by.set(k, (by.get(k) ?? 0) + 1); } return [...by].sort((p, q) => q[1] - p[1]); }, (v, l) => {
  // on the north ledge (17 m clear of the corners), as high as the salon's share: the biggest is as tall as you
  const x0 = 65.5, W = 17, p = Math.min(1.2, W / Math.max(1, l.length)), y = -2, z = 21.3, top = l[0]?.[1] ?? 1;
  if (!l.length) return [{ box: [64, -2.8, 23, 14, 0.4, 10], tip: smallNone("Aucun message ignoré aujourd'hui") }];
  return l.map(([name, n], i) => { const x = x0 + i * p, w = p * 0.8, h = 0.16 + 1.5 * (n / top); for (let k = 0, s = Math.max(1, Math.round(h / 0.16)); k < s; k++) v.box(x + (k % 2) * 0.03, y + (k * h) / s, z + (k % 3) * 0.02, w, h / s - 0.02, 0.6, ["#d8d0ba", "#c2baa4", "#b3ab96"][k % 3]); v.box(x + w / 2 - 0.02, y, z - 0.02, 0.07, h + 0.01, 0.68, "#8a2a33"); return { box: [x, y, z - 0.02, w + 0.03, h + 0.02, 0.7], tip: () => fiche(name, [`message${lgS(n)} ignoré${lgS(n)} aujourd'hui`, fr(n)]) }; });
}, (l) => l.join());
if (!SEW.on) solid(65.5, -2, 21.3, 17, 1.7, 0.66);
smallParts(archives.desk, () => SMALL_OPS.map(([k, w, re, c]) => ({ n: TIDY[k], w, c, l: smallOps(re) })), (v, l) => {
  const max = Math.max(1, ...l.map((o) => o.n)), y = F + 0.9, z = smallZ(-26.36);
  return l.map((o, i) => { const x = -28.52 + i * 0.6, s = Math.ceil((o.n / max) * 8); v.box(x, y, z, 0.48, 0.04, 0.34, "#4a2f18"); for (let k = 0; k < s; k++) v.box(x + 0.03 + (k % 2) * 0.02, y + 0.04 + k * 0.05, z + 0.03, 0.4, 0.045, 0.27, PAPER[k % 3]); v.box(x + 0.14, y, z - 0.02, 0.2, 0.05 + s * 0.05, 0.03, o.c);
    return { box: [x, y, z - 0.03, 0.48, 0.1 + s * 0.05, 0.38], tip: () => fiche(`${fr(o.n)} ${o.w}${lgS(o.n)} aujourd'hui`, ...o.l.slice(0, TILE).map((r) => r.t), o.l.length > TILE ? `et ${o.l.length - TILE} autre${lgS(o.l.length - TILE)}` : "") }; });
}, (l) => l.map((o) => o.n + "/" + o.l.length).join());
smallParts(archives.fire, () => smallOps(/ retiré/).map((r) => { const [t, ...w] = r.t.split(" : "); return { a: r.a, t, why: w.join(" : ") }; }), (v, l) => {
  const n = 12, y = F + 2.66, z0 = smallZ(-31.5); // the mantel is 6.2 long, a slip every 0.5
  if (!l.length) return [{ box: [-45.3, F + 2.6, smallZ(-31.6), 0.1, 0.5, 6.2], tip: smallNone("Aucun fragment retiré aujourd'hui") }];
  return smallFit(l, n).map((r, i, s) => { const z = z0 + 3 + (i - s.length / 2) * 0.5; v.box(-45.25, y, z + 0.04, 0.03, 0.4, 0.42, PAPER[i % 2]).box(-45.22, y, z + 0.04, 0.01, 0.07, 0.42, "#3a2a18").box(-45.22, y + 0.28, z + 0.1, 0.01, 0.04, 0.3, "#33333b").box(-45.22, y + 0.18, z + 0.18, 0.01, 0.04, 0.22, "#33333b"); return { box: [-45.27, y, z + 0.04, 0.1, 0.4, 0.42], a: r.a, tip: smallTip(r) }; });
}, (l) => l.length + (l[0]?.a.key ?? ""));

/* --- the magnifier: a print on the table for each picture he looked at --- */
smallParts(printery.stations.find((s) => s.name === "La loupe"), () => LG.all.filter((a) => a.kind === "vision").map((a) => ({ a, cost: true })), (v, l) => {
  const y = F + 0.9, at = []; for (const z of [-16.38, -16.14]) for (let x = 42.68; x < 45.9; x += 0.34) if (z < -16.3 || x + 0.3 < 44.08 || x > 44.24) at.push([x, z]); // two lines before the picture, round the glass's foot
  if (!l.length) return [{ box: [42.65, y - 0.02, -16.4, 3.5, 0.06, 0.48], tip: smallNone("Aucune image regardée aujourd'hui") }];
  return smallFit(l, at.length).map((r, i) => { const [x, z] = at[i], c = hash(r.a?.key ?? "+"), P = ["#4aa3ff", "#3ddc84", "#f5d76e", "#c4a0ff", "#ff9b3d"]; v.box(x, y, z, 0.3, 0.03, 0.21, "#f3f0e7"); if (!r.more) v.box(x + 0.03, y + 0.03, z + 0.03, 0.24, 0.005, 0.08, P[c % 5]).box(x + 0.03, y + 0.03, z + 0.11, 0.24, 0.005, 0.07, P[(c >> 3) % 5]); return { box: [x, y - 0.01, z, 0.3, 0.07, 0.21], a: r.a, tip: smallTip(r) }; });
});

/* --- the hourglass: one number, the pass's clock, read from its two bulbs (what is left, what has run) --- */
smallParts(waiting.stations.find((s) => s.name === "Le sablier de la passe"), () => [], () => [
  { box: [HG.x - 0.45, HG.neck, HG.z - 0.45, 0.9, HG.H, 0.9], tip: () => (pass.step ? fiche("Le haut est vide", "La passe est en cours") : fiche("Prochaine passe", ["Dans", mmss(pass.next - simT)])) },
  { box: [HG.x - 0.45, HG.y0, HG.z - 0.45, 0.9, HG.H, 0.9], tip: () => (pass.step ? fiche("Passe en cours", [`Étape ${STEPS.indexOf(pass.step) + 1} sur ${STEPS.length}`, pass.step], pass.packet ? ["paquet", `${pass.packet[0]} sur ${pass.packet[1]}`] : null) : fiche("Temps écoulé", [`sur ${mmss(PASS_EVERY)}`, mmss(PASS_EVERY - Math.min(PASS_EVERY, pass.next - simT))])) },
]);

/* --- the apprentice's lectern: the four limits a request is checked against, a gauge each on its front --- */
{
  const x0 = -41.9, y = F + 0.5, z = 26.2, v0 = new Vox(); v0.box(x0, y, z, 1, 0.48, 0.05, "#5a3a1e"); add(v0.build());
  smallParts(spells.lectern, () => { return [["Tes skills", mySkills(), SKILL_LIMITS.perMember, "#c4a0ff"], ["Les skills du serveur", SKILLS.n, SKILL_LIMITS.total, "#7cc4ff"], ["Les skills toujours actives", permanentSkills(), SKILL_LIMITS.permanent, "#f5d76e"], ["Tes demandes aujourd'hui", LECT.sentToday, SKILL_LIMITS.requestsPerDay, "#3ddc84"]]; },
    (v, l) => l.map(([name, n, of, c], i) => { const x = x0 + 0.06 + i * 0.23, h = 0.38 * Math.min(1, n / of); v.box(x, y + 0.05, z + 0.05, 0.18, 0.38, 0.03, "#16161c"); if (h) v.box(x + 0.02, y + 0.05, z + 0.06, 0.14, h, 0.03, c, true); return { box: [x - 0.02, y + 0.02, z + 0.03, 0.22, 0.44, 0.08], tip: () => fiche(name, [`sur ${fr(of)}`, n === null ? "inconnu" : fr(n)]) }; }), (l) => l.map((r) => r[1]).join());
}

/* --- the day's ledger: its left page (the count) and the five lines of the right one, as lgPaint writes them --- */
{
  const g = new T.Object3D(), page = new T.Object3D(); g.add(page); page.rotation.set(-Math.PI / 2, 0, Math.PI); page.position.set(0, 0.168, -0.01); g.position.set(LG_AT.x, LG_AT.y, LG_AT.z); g.rotation.order = "YXZ"; g.rotation.set(-LG_AT.tilt, Math.PI, 0); g.updateMatrixWorld(true);
  // a rectangle of the page's picture, as a box of the world
  const rect = (x0, y0, x1, y1) => { const b = new T.Box3(); for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) b.expandByPoint(page.localToWorld(new T.Vector3((x / LG_PX.W - 0.5) * 2.08, (0.5 - y / LG_PX.H) * 1.26, 0))); const s = b.getSize(new T.Vector3()); return [...b.min.toArray(), ...s.toArray()]; };
  smallParts(keep.ledger, () => LG.view.slice(0, 5).map((a) => ({ a })), (v, l) => [
    { box: rect(6, 6, LG_PX.W / 2 - 6, LG_PX.H - 6), tip: () => (LG.view.length ? fiche(`${fr(LG.view.length)} affaire${lgS(LG.view.length)} aujourd'hui`) : fiche(LG.word || "Rien aujourd'hui")) },
    ...l.map((r, i) => ({ box: rect(LG_PX.W / 2 + 6, 5 + i * 23, LG_PX.W - 6, 27 + i * 23), a: r.a, tip: smallTip({ a: r.a, cost: true }) })),
  ]);
}
}
