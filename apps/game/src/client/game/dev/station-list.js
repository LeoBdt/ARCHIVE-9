import { onceIn } from "../ui/loading-screen.js";
import { T } from "../engine/boot.js";
import { S, cam, hv } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { outdoor, stations } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { enterRoom, enterSt, leaveSt, partsOf, stLattice, stWhole, wholeOf } from "../camera/views.js";
import { aidList, hitKey, hk, hotBox, olBlocked } from "../ui/pointing.js";
import { KU, KUP } from "../world/keep-rooms.js";
import { PLACES } from "../ui/map.js";
import { pickSettle } from "./pick-check.js";
import { arrivalEnd } from "../camera/arrival.js";



export function init() {
/* ---------- #stlist: every « poste » with the hash that opens it (body[data-stlist]) ----------
   room=K&st=J for one in a room (K: its place among PLACES, J: its rank in that room), ost=J for one in the open (its rank in `outdoor`).
   With #dbg the page title names the « poste » that is open: read it before trusting a screenshot. */
if (hk("stlist")) onceIn(() => {
  const rows = [];
  PLACES.forEach((pl, k) => { const b = pl[2]; (b?.stations ?? []).forEach((st, j) => rows.push(`room=${k}&st=${j} ${b.name} : ${st.name}`)); });
  outdoor.forEach((st, j) => rows.push(`ost=${j} ${st.name}`));
  document.body.dataset.stlist = rows.join(" ;; ");
});
// #stmiss=Name[&stroom=K]: the parts of that « poste » the mouse does not reach from its view (body[data-stmiss]: the view, then title | box of each)
if (hv("stmiss")) onceIn(() => {
  const nm = decodeURIComponent(hv("stmiss")), rb = hv("stroom") ? PLACES[+hv("stroom")][2] : null, st = stations.find((s) => s.name.startsWith(nm) && (!rb || s.b === rb)); if (!st) return (document.body.dataset.stmiss = "no such poste");
  if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
  if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
  pickSettle(3); enterSt(st); pickSettle(40);
  const all = [], where = new Map(), see = (m) => { const it = m.userData.hot?.item; if (it) { all.push(it); if (!where.has(it)) where.set(it, hotBox(m)); } }; st.hots.forEach(see); st.extra?.traverse(see);
  const got = new Set(aidList().map((a) => a.k).filter((k) => k[0] === "i")), rows = [`view y ${S.sy.toFixed(2)} p ${S.sp.toFixed(2)} d ${S.sd.toFixed(1)} fov ${S.fov} cam ${cam.position.toArray().map((n) => n.toFixed(1))} look ${S.sc.toArray().map((n) => n.toFixed(1))}`];
  for (const it of new Set(all)) { if (!it || wholeOf(st, it)) continue; const ps = partsOf(it); for (const part of ps.length ? ps : [null]) if (!got.has(hitKey({ st, item: it, part }))) rows.push(`${Object.values(it).find((v) => typeof v === "string") ?? "?"} | keys ${Object.keys(it).join(",")} | frame ${it.frame} | ${part ? part.box.map((n) => +n.toFixed(2)) : (where.get(it) ?? []).map((n) => +n.toFixed(2))}`); }
  document.body.dataset.stmiss = rows.join(" ;; ");
});
// #stshow=Name[&stroom=K]: that « poste » opened once the gate has let you in (st= and ost= open it before, and the arrival takes the camera back);
// body[data-stshow] says which one is open and where its camera stands: the picture taken after it is of that one
if (hv("stshow")) onceIn(() => {
  const nm = decodeURIComponent(hv("stshow")), rb = hv("stroom") ? PLACES[+hv("stroom")][2] : null, st = stations.find((s) => s.name.startsWith(nm) && (!rb || s.b === rb)); if (!st) return (document.body.dataset.stshow = "no such poste");
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
  if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
  pickSettle(3); enterSt(st); pickSettle(60);
  document.body.dataset.stshow = `${S.st?.name} | ${st.b?.name ?? "dehors"} | view y ${S.sy.toFixed(2)} p ${S.sp.toFixed(2)} d ${S.sd.toFixed(1)} fov ${S.fov} | cam ${cam.position.toArray().map((n) => n.toFixed(1))} | look ${S.sc.toArray().map((n) => n.toFixed(1))}`;
});
// #stclear: every « poste » opened: the share of its own box (of the furniture it names, if it does: stWhole) that something in front hides from its camera, parts reached or not: 25 lines to its
// near face, 5 by 5 across its two longest sides, the edges and the corners too (a thing that stands before one edge hides the middle of no quarter)
// (body[data-stclear]: only those with some of it hidden). &stforce: a « poste » that is closed for now (an empty rack) is opened all the same
if (hk("stclear")) onceIn(() => {
  const rows = [], A = new T.Vector3(); let n = 0;
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  for (const st of stations) {
    if (st.view === "scope") continue;
    if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
    if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
    pickSettle(3); if (!(st.on?.() ?? true) && !hk("stforce")) continue; enterSt(st); pickSettle(40); n++;
    const pts = stLattice(stWhole(st), cam.position, 4); let hid = 0;
    for (const q of pts) if (olBlocked(A.copy(cam.position), q)) hid++;
    if (hid) rows.push(`${st.name} (${st.b?.name ?? "dehors"}) ${hid}/${pts.length}`); leaveSt(false);
  }
  document.body.dataset.stclear = `${n} postes | ${rows.length} avec une part cachée | ${rows.join(" ; ")}`;
});
}
