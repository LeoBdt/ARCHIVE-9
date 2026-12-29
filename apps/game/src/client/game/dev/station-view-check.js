import { onceIn } from "../ui/loading-screen.js";
import { $, T } from "../engine/boot.js";
import { S, cam, hv } from "../engine/three-setup.js";
import { labels, placeLabels, tmp } from "../engine/labels.js";
import { groundAt } from "../world/land.js";
import { stations } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { enterRoom, enterSt, leaveSt, ndc, partsOf, pickList, pickRay, ray, stLattice, stWhole, wholeOf } from "../camera/views.js";
import { AID_AT, aidList, hitKey, hk, hotBox, nameOf, olBlocked, partBox } from "../ui/pointing.js";
import { KU, KUP } from "../world/keep-rooms.js";
import { PLACES } from "../ui/map.js";
import { drawnBefore, pickSettle } from "./pick-check.js";
import { arrivalEnd } from "../camera/arrival.js";



export function init() {
/* ---------- #stocc=Name[&stroom=K]: what stands before a « poste » seen from its camera, measured two ways ----------
   13 by 13 lines to the near face of its box, edges and corners included (stLattice): `index` = cut by the decor as the view chooser and a click see it (olBlocked),
   `drawn` = cut by a triangle that is really drawn (drawnBefore, 83-pickcheck.js). The two must agree; what only `drawn` finds is named.
   body[data-stocc]: the « poste », its view, the two counts of 144, then what was drawn in front and not in the index. */
if (hv("stocc")) onceIn(() => {
  const nm = decodeURIComponent(hv("stocc")), rb = hv("stroom") ? PLACES[+hv("stroom")][2] : null, st = stations.find((s) => s.name.startsWith(nm) && (!rb || s.b === rb)); if (!st) return (document.body.dataset.stocc = "no such poste");
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
  if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
  pickSettle(3); if (!(st.on?.() ?? true) && !hk("stforce")) return (document.body.dataset.stocc = `${st.name} | fermé`); enterSt(st); pickSettle(60);
  if (hv("stv")) { const [dy, sp, fov, k] = hv("stv").split(",").map(Number); Object.assign(S, { sy: S.sy + dy, sp, fov: fov || S.fov, sd: S.sd * (k || 1) }); pickSettle(60); } // another view, to compare: turn, pitch, field, × distance
  const W = stWhole(st), pts = stLattice(W, cam.position, 12), p = cam.position, A = new T.Vector3(), only = new Map(), who = new Map(); let ix = 0, dr = 0;
  for (const B of pts) {
    const a = olBlocked(A.copy(p), B), b = drawnBefore(B, null); if (a) ix++; if (b) { dr++; const k = `${b.object.userData.key ?? b.object.type} near ${b.point.toArray().map((n) => n.toFixed(0))}`; who.set(k, (who.get(k) ?? 0) + 1); }
    if (b && !a) { const k = `${b.object.userData.key ?? b.object.type}`, e = only.get(k) ?? { n: 0, at: b.point.toArray().map((n) => n.toFixed(1)) }; e.n++; only.set(k, e); }
  }
  const lo = W.min.toArray(), sz = W.getSize(new T.Vector3()).toArray(), N2 = pts.length;
  document.body.dataset.stocc = `${st.name} | view y ${S.sy.toFixed(2)} p ${S.sp.toFixed(2)} d ${S.sd.toFixed(1)} fov ${S.fov} cam ${p.toArray().map((n) => n.toFixed(1))} box ${lo.map((n) => n.toFixed(1))} + ${sz.map((n) => n.toFixed(1))} | index ${ix}/${N2} | drawn ${dr}/${N2} (${[...who].map(([k, n]) => `${k} ×${n}`).join(", ")}) | drawn only: ${[...only].map(([k, e]) => `${k} ×${e.n} near ${e.at}`).join(" ; ")}`;
});
/* #stwhy=Name[&stroom=K]: for each part of that « poste » the mouse does not reach from its view, why (body[data-stwhy]):
   at the 9 points Alt tries on it: `out` = off the screen, `decor` = the decor stands before it, else the name of what answers there instead. */
if (hv("stwhy")) onceIn(() => {
  const nm = decodeURIComponent(hv("stwhy")), rb = hv("stroom") ? PLACES[+hv("stroom")][2] : null, st = stations.find((s) => s.name.startsWith(nm) && (!rb || s.b === rb)); if (!st) return (document.body.dataset.stwhy = "no such poste");
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
  if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
  pickSettle(3); enterSt(st); pickSettle(60);
  if (hv("stv")) { const [dy, sp, fov, k] = hv("stv").split(",").map(Number); Object.assign(S, { sy: S.sy + dy, sp, fov: fov || S.fov, sd: S.sd * (k || 1) }); pickSettle(60); }
  const items = new Set(); st.hots.forEach((m) => items.add(m.userData.hot.item)); st.extra?.traverse((m) => m.userData.hot?.item && items.add(m.userData.hot.item));
  const got = new Set(aidList().map((a) => a.k).filter((k) => k[0] === "i")), list = pickList(), rows = [`view y ${S.sy.toFixed(2)} p ${S.sp.toFixed(2)} d ${S.sd.toFixed(1)} fov ${S.fov} cam ${cam.position.toArray().map((n) => n.toFixed(1))}`];
  const boxOf = new Map(); st.hots.forEach((m) => boxOf.has(m.userData.hot.item) || boxOf.set(m.userData.hot.item, hotBox(m)));
  for (const it of items) { if (!it || wholeOf(st, it)) continue; const ps = partsOf(it);
    for (const part of ps.length ? ps : [null]) { const k = hitKey({ st, item: it, part }); if (got.has(k)) continue; const b = part ? partBox(part.box) : boxOf.get(it); if (!b) { rows.push(`${nameOf((part ?? it).tip?.() ?? "?")} | no box`); continue; }
      const why = AID_AT.map(([x, y, z]) => { tmp.set(b[0] + (b[3] - b[0]) * x, b[1] + (b[4] - b[1]) * y, b[2] + (b[5] - b[2]) * z).project(cam); if (tmp.z > 1 || Math.abs(tmp.x) > 1 || Math.abs(tmp.y) > 1) return `out ${tmp.x.toFixed(2)},${tmp.y.toFixed(2)}`; ndc.set(tmp.x, tmp.y); ray.setFromCamera(ndc, cam); const h = pickRay(list); if (h.item) return nameOf((h.part ?? h.item).tip?.() ?? "?").slice(0, 24) + (h.item === it ? " (same item)" : ""); const f = ray.intersectObjects(list, false)[0]; return f ? (olBlocked(ray.ray.origin, f.point) ? "decor" : "other " + (f.object.userData.hot?.item ? "no part" : "marker")) : "nothing"; });
      const cnt = {}; why.forEach((w) => (cnt[w] = (cnt[w] ?? 0) + 1)); rows.push(`${nameOf((part ?? it).tip?.() ?? "?").slice(0, 30)} | frame ${it.frame} | ${b.map((n) => +n.toFixed(2))} | ${Object.entries(cnt).map(([w, n]) => `${w} ×${n}`).join(", ")}`); } }
  document.body.dataset.stwhy = rows.join(" ;; ");
});
/* #stall: every « poste » opened, the view it takes and where its camera ends (body[data-stall]), to compare two builds line by line */
if (hk("stall")) onceIn(() => {
  const rows = []; if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  for (const st of stations) {
    if (st.view === "scope") continue;
    if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
    if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
    pickSettle(3); if (!(st.on?.() ?? true) && !hk("stforce")) continue; enterSt(st); pickSettle(40);
    rows.push(`${st.b?.name ?? "dehors"} : ${st.name} | y ${S.sy.toFixed(2)} p ${S.sp.toFixed(2)} d ${S.sd.toFixed(1)} fov ${S.fov} | cam ${cam.position.toArray().map((n) => n.toFixed(1))} | real ${cam.position.distanceTo(S.sc).toFixed(1)} m`); leaveSt(false);
  }
  document.body.dataset.stall = rows.join(" ;; ");
});
/* #stlb (with stshow=): the labels on screen once that « poste » is open: how many, and those cut by an edge of the window or under the panel
   (body[data-stlb]: shown | cut: text left..right) */
if (hk("stlb")) onceIn(() => setTimeout(() => {
  pickSettle(4); placeLabels(); const pr = $("#panel").getBoundingClientRect(), cut = []; let n = 0;
  for (const l of labels) { if (l.el.style.display === "none" || !l.el.textContent) continue; const r = l.el.getBoundingClientRect(); if (!r.width) continue; n++;
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || (pr.width && r.right > pr.left && r.left < pr.right && r.bottom > pr.top && r.top < pr.bottom)) cut.push(`${l.el.textContent} ${r.left.toFixed(0)}..${r.right.toFixed(0)} y ${r.top.toFixed(0)}`); }
  document.body.dataset.stlb = `${S.st?.name} | ${n} labels | cut ${cut.length}${cut.length ? ": " + cut.join(" ; ") : ""} | all: ${[...labels].filter((l) => l.el.style.display !== "none" && l.el.textContent).map((l) => { const r = l.el.getBoundingClientRect(); return `${l.el.textContent} ${r.left.toFixed(0)}..${r.right.toFixed(0)}`; }).join(" ; ")}`;
}, 300));
}
