import { $, T, V } from "../engine/boot.js";
import { UI2 } from "../ui2/state.js";
import { HASH, HIT, R, S, UNIT, VIGNETTE, add, cam, cv, hv, scene } from "../engine/three-setup.js";
import { tmp } from "../engine/labels.js";
import { SHOW_KEY, onRelease } from "../engine/keys.js";
import { snd } from "../sound/sound.js";
import { Fiche, bubbleHtml, fiche } from "./info-sheet.js";
import { MARK, buildings, stations } from "../world/buildings.js";
import { gateCheck } from "../world/square.js";
import { after, player } from "../actors/people.js";
import { FOLLOW, HALO, PANEL, drawPanel, enterSt, flowTip, follow, leaveSt, ndc, partsOf, pickList, pickRay, ray, shown, tipEl, wholeOf, set_panelHtml } from "../camera/views.js";
import { hitT } from "../actors/physics.js";
import { put } from "../../ui/html.ts";

/* ---------- what can be clicked, and how it says so: one outline, one cursor, one tip with its verb ---------- */
// One rule everywhere (the kingdom, a room, a « poste »): what answers a click lights up under the mouse with a crisp pixel outline in ONE
// colour kept for that (OL_COL, used for nothing else), the cursor becomes a hand, and a small tip names it with what a click does
// (« Clic Ouvrir »). Decor never reacts. Hold F (SHOW_KEY): everything that can be clicked in view lights up at once, with its name.
// The outline comes from the object's real boxes: the voxels of the Vox meshes that lie in its hot box (most of each voxel inside it), or its
// own meshes for what moves and for buildings. They are drawn flat into a mask at the scene's own resolution, then one pass rings the mask:
// 1 px of colour, 1 px of dark around it, a faint tint inside. At ×2 or ×3 that is a pixel-crisp line, and it costs one small draw.
const OL_COL = "#5ef1ff", OL_DARK = "#0a0a0d", OL_CELL = 8;
// a flag hook, whole word only (aid is not raid, icheck is not stcheck)
export const hk = (k) => new RegExp("(?:^#|&)" + k + "(?:[=&]|$)").test(HASH);
export const OL = { hover: null, cache: new Map(), purge: 0 };
export const PIN = { item: null, part: null, hit: null };
// the index of every voxel of the decor (Vox groups keep their boxes in userData.bx), by 8 m cell, and of the other still meshes
export const OLX = { recs: new Map(), cells: new Map(), big: [], direct: [], at: -1e9, live: 0, dead: 0 };
let OL_I;
let OL_BB;
let OL_V;
let OL_V2;
let OL_C;
function olAdd(g) {
  const rec = { g, dead: false, n: 0, at: g.matrixWorld.elements.slice(12, 15) }, id = g.matrixWorld.equals(OL_I);
  for (const q of g.userData.bx) {
    let w = q;
    if (!id) { OL_BB.min.set(q[0], q[1], q[2]); OL_BB.max.set(q[3], q[4], q[5]); OL_BB.applyMatrix4(g.matrixWorld); w = [OL_BB.min.x, OL_BB.min.y, OL_BB.min.z, OL_BB.max.x, OL_BB.max.y, OL_BB.max.z]; }
    // a box longer than 30 m (ground, rampart) is never the thing a hot box is about: kept apart, it only hides things (olBlocked)
    if (w[3] - w[0] > 30 || w[5] - w[2] > 30) { OLX.big.push([rec, q, w]); continue; }
    for (let cx = Math.floor(w[0] / OL_CELL); cx <= Math.floor(w[3] / OL_CELL); cx++) for (let cz = Math.floor(w[2] / OL_CELL); cz <= Math.floor(w[5] / OL_CELL); cz++) {
      const k = cx * 4096 + cz; let c = OLX.cells.get(k); if (!c) OLX.cells.set(k, (c = [])); c.push([rec, q, w]);
    }
    rec.n++;
  }
  OLX.recs.set(g, rec); OLX.live += rec.n;
}
// turned by quarter turns only: its bounding box is the box itself
const olStraight = (e) => [0, 4, 8].every((c) => { const v = [e[c], e[c + 1], e[c + 2]].map(Math.abs), m = Math.max(...v); return v.reduce((a, b) => a + b) - m < 0.02 * m; });
// once a second at most: new Vox groups come in (a pile redrawn), the ones gone are dropped
function olIndex() {
  const now = performance.now(); if (now - OLX.at < 1000) return; OLX.at = now;
  scene.updateMatrixWorld(); // a hook's frames are not drawn: matrices may not be set yet
  const roots = new Set([player, HALO]); scene.traverse((o) => { const t = o.userData.thing; if (t && t !== o) roots.add(t); });
  const seen = new Set(); OLX.direct = [];
  const moved = (r) => { const e = r.g.matrixWorld.elements; return Math.abs(e[12] - r.at[0]) + Math.abs(e[13] - r.at[1]) + Math.abs(e[14] - r.at[2]) > 0.5; };
  const walk = (o) => {
    if (roots.has(o) || o.isLight) return;
    if (o.userData.bx) { seen.add(o); const r = OLX.recs.get(o); if (r && moved(r)) { r.dead = true; OLX.live -= r.n; OLX.dead += r.n; OLX.recs.delete(o); } if (!OLX.recs.has(o)) olAdd(o); }
    else if (o.isMesh && !o.userData.key && !o.isInstancedMesh && o.material !== HIT && o.material !== MARK && !o.userData.hot) { if (o.geometry.boundingBox == null) o.geometry.computeBoundingBox(); OL_BB.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); OLX.direct.push({ m: o, w: [OL_BB.min.x, OL_BB.min.y, OL_BB.min.z, OL_BB.max.x, OL_BB.max.y, OL_BB.max.z], straight: o.geometry === UNIT || o.geometry.type === "BoxGeometry" ? olStraight(o.matrixWorld.elements) : false }); }
    for (const c of o.children) walk(c);
  };
  walk(scene);
  for (const [g, r] of OLX.recs) if (!seen.has(g)) { r.dead = true; OLX.recs.delete(g); OLX.live -= r.n; OLX.dead += r.n; }
  if (OLX.dead > OLX.live * 0.3) { OLX.cells.clear(); OLX.big = []; const recs = [...OLX.recs.keys()]; OLX.recs.clear(); OLX.live = OLX.dead = 0; recs.forEach(olAdd); }
}
// how much of box w lies in box B (0..1); a flat tile counts as 2 cm thick
const olIn = (w, B) => { let f = 1; for (let a = 0; a < 3; a++) { let lo = w[a], hi = w[a + 3]; if (hi - lo < 0.02) { const m = (lo + hi) / 2; lo = m - 0.01; hi = m + 0.01; } f *= Math.max(0, Math.min(hi, B[a + 3] + 0.03) - Math.max(lo, B[a] - 0.03)) / (hi - lo); if (!f) return 0; } return f; };
function olSelect(boxes) {
  olIndex(); const by = new Map(), meshes = new Set();
  for (const B of boxes) {
    for (let cx = Math.floor(B[0] / OL_CELL); cx <= Math.floor(B[3] / OL_CELL); cx++) for (let cz = Math.floor(B[2] / OL_CELL); cz <= Math.floor(B[5] / OL_CELL); cz++)
      for (const [rec, q, w] of OLX.cells.get(cx * 4096 + cz) ?? []) { if (rec.dead || olIn(w, B) < 0.5) continue; let s = by.get(rec); if (!s) by.set(rec, (s = new Set())); s.add(q); }
    for (const d of OLX.direct) if (olIn(d.w, B) >= 0.5) meshes.add(d.m);
  }
  return { by, meshes };
}
// the flat white the mask is drawn with; every proxy shares it
let OL_MAT;
const OL_FACE = [[0, 1, 2, 0, 2, 3], [4, 6, 5, 4, 7, 6], [0, 4, 5, 0, 5, 1], [3, 2, 6, 3, 6, 7], [0, 3, 7, 0, 7, 4], [1, 5, 6, 1, 6, 2]];
function olCubes(qs) {
  const p = new Float32Array(qs.length * 108); let i = 0;
  for (const [x0, y0, z0, x1, y1, z1] of qs) { const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]; for (const f of OL_FACE) for (const k of f) { p[i++] = c[k][0]; p[i++] = c[k][1]; p[i++] = c[k][2]; } }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(p, 3)); return g;
}
const olProxy = (geo) => { const m = new T.Mesh(geo, OL_MAT); m.matrixAutoUpdate = false; m.frustumCulled = false; return m; };
// a target: { parts: [{ g: its Vox group or null, m: proxy, own }], meshes: [[source, proxy]] }
function olFromBoxes(boxes) {
  const { by, meshes } = olSelect(boxes), t = { parts: [], meshes: [] };
  for (const [rec, qs] of by) t.parts.push({ g: rec.g, m: olProxy(olCubes([...qs])), own: true });
  for (const m of meshes) t.meshes.push([m, olProxy(m.geometry)]);
  // nothing of its own in there (a sign painted on a wall): the hot box itself
  if (!t.parts.length && !t.meshes.length) { t.parts.push({ g: null, m: olProxy(olCubes(boxes)), own: true }); t.box = true; }
  return t;
}
function olFromRoot(root, t = { parts: [], meshes: [] }) { root.traverse((m) => { if (m.isMesh && m.material !== HIT && !m.isInstancedMesh) t.meshes.push([m, olProxy(m.geometry)]); }); return t; }
export const hotBox = (m) => [m.position.x - m.scale.x / 2, m.position.y - m.scale.y / 2, m.position.z - m.scale.z / 2, m.position.x + m.scale.x / 2, m.position.y + m.scale.y / 2, m.position.z + m.scale.z / 2];
export const partBox = ([x, y, z, w, h, d]) => [x, y, z, x + w, y + h, z + d];
// cached by key; rebuilt after a second (piles and gauges are redrawn), or at once when a Vox group it drew is gone
function olGet(key, make) {
  const now = performance.now(); let t = OL.cache.get(key);
  if (t && (now - t.at > 1000 || t.parts.some((p) => p.g && !p.g.parent))) { olFree(t); t = null; }
  if (!t) { t = make(); t.key = key; t.at = now; OL.cache.set(key, t); }
  t.used = now; return t;
}
function olFree(t) { for (const p of t.parts) if (p.own) p.m.geometry.dispose(); OL.cache.delete(t.key); }
const OL_IDS = new WeakMap(); let OL_N = 0;
const olId = (o) => OL_IDS.get(o) ?? (OL_IDS.set(o, ++OL_N), OL_N);
// what lights up for a hover (the result of hitAt): null for decor
export function targetOf(h) {
  if (!h) return null;
  if (h.thing) { const o = h.thing; return olGet("t" + o.id, () => { const t = olFromRoot(o); if (t.meshes.length) return t; const boxes = []; o.traverse((m) => m.material === HIT && (m.updateWorldMatrix(true, false), OL_BB.setFromObject(m), boxes.push([OL_BB.min.x, OL_BB.min.y, OL_BB.min.z, OL_BB.max.x, OL_BB.max.y, OL_BB.max.z]))); return boxes.length ? olFromBoxes(boxes) : null; }); }
  if (h.door) return olGet("d" + olId(h.door), () => olFromBoxes([hotBox(h.door.knock)]));
  const st = h.st; if (!st) return null;
  if (UI2.on && S.st && !h.item) return olGet("m" + olId(st), () => ({ parts: [], meshes: [] })); // [ui2] the gem wears its own outline
  if (S.st && !h.item) return olGet("m" + olId(st), () => ({ parts: [], meshes: [[st.marker, olProxy(st.marker.geometry)]] })); // a neighbour's diamond, alone
  if (h.item && S.st === st) {
    const it = h.item; if (wholeOf(st, it)) return null;
    if (it.root) return olGet("r" + olId(it), () => olFromRoot(it.root));
    if (h.part) return olGet("p" + olId(it) + ":" + h.part.box.join(","), () => olFromBoxes([partBox(h.part.box)]));
    return olGet("i" + olId(it), () => olFromBoxes(st.hots.filter((m) => m.userData.hot.item === it).map(hotBox)));
  }
  if (h.part) return olGet("p" + olId(h.item) + ":" + h.part.box.join(","), () => olFromBoxes([partBox(h.part.box)]));
  // a « poste » seen from outside: all it holds, and its diamond
  return olGet("s" + olId(st), () => { const t = st.hots.length ? olFromBoxes(st.hots.flatMap((m) => { const it = m.userData.hot.item; return it?.tight ? partsOf(it).map((q) => partBox(q.box)) : [hotBox(m)]; })) : { parts: [], meshes: [] }; if (!UI2.on) t.meshes.push([st.marker, olProxy(st.marker.geometry)]); return t; });
}
// is the line from o to p cut by the decor (its solid voxels and its panes, from the same index)?
// What stands behind a wall, a window or a cupboard does not answer the mouse and is not named by F, indoors as outdoors
let OL_D;
export function olBlocked(o, p) {
  olIndex(); const d = OL_D.subVectors(p, o), len = d.length(); if (len < 1.5) return false; d.divideScalar(len);
  const max = len - 0.6, cells = new Set();
  for (let s = 0; s <= len; s += 0.5) cells.add(Math.floor((o.x + d.x * s) / OL_CELL) * 4096 + Math.floor((o.z + d.z * s) / OL_CELL));
  for (const [rec, q, w] of [...[...cells].flatMap((k) => OLX.cells.get(k) ?? []), ...OLX.big]) {
    if (rec.dead || q[6] === "spill") continue; // light on the ground stops nothing
    const m = rec.g.children[0]?.material; if (m?.transparent && m.opacity < 0.5) continue;
    const t = hitT(o, d.x, d.y, d.z, w, max); // nearer than the near plane it is not drawn: a shelf the camera has its back against
    if (t >= cam.near && t < max && (q[9] === 63 || olFaceHit(o, d, w, q[9], max)) && shown(rec.g)) return true;
  }
  // the meshes that are not voxels (a machine's arm, a crystal that turns): a box set straight is its bounding box, any other is asked its triangles
  for (const { m, w, straight } of OLX.direct) { const t = hitT(o, d.x, d.y, d.z, w, max); if (t < max && (!straight || t >= cam.near) && shown(m) && !(m.material.transparent && (m.material.opacity < 0.5 || m.material.blending === T.AdditiveBlending)) && (straight || olMeshHit(m, o, d, max))) return true; }
  return false;
}
let OL_RAY;
const olMeshHit = (m, o, d, max) => { OL_RAY.set(o, d); OL_RAY.near = cam.near; OL_RAY.far = max; return OL_RAY.intersectObject(m, false).length > 0; };
// a box drawn without all its faces (the beams around a hall are four strips, not a floor): only a face that is there stops the ray
function olFaceHit(o, d, w, faces, max) {
  const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(D[a]) < 1e-6) continue; const plus = D[a] < 0; if (!(faces & (1 << (a * 2 + (plus ? 0 : 1))))) continue; // faces come + then -, x y z (FACES)
    const t = (w[plus ? a + 3 : a] - O[a]) / D[a]; if (t < cam.near || t >= max) continue;
    if ([0, 1, 2].every((b) => b === a || (O[b] + D[b] * t >= w[b] && O[b] + D[b] * t <= w[b + 3]))) return true;
  }
  return false;
}
/* --- the verb a click has, and the tip that says it --- */
export const nameOf = (x) => { const d = document.createElement("div"), f = x instanceof Fiche; put(d, f ? x.t : x); return ((!f && d.querySelector("b")) || d).textContent.trim(); };
function verbOf(h) {
  if (!h) return "";
  if (h.thing) { const u = h.thing.userData; return u.verb ?? (u.tr || u.card || u.name ? "Suivre" : "Lire"); }
  if (h.door) return "Lire";
  if (h.item && S.st === h.st) { const it = h.item; if (it.click || it.root) { const v = typeof it.verb === "function" ? it.verb(h) : it.verb; return v ?? (it.root ? "Lire" : "Ouvrir"); } return PIN.item === it ? "Détacher" : "Épingler"; }
  return h.st ? "Ouvrir" : "";
}
export function tipFor(h) {
  if (!h) return "";
  if (h.thing) return bubbleHtml(flowTip(h.thing), verbOf(h));
  if (h.door) return bubbleHtml(h.door.tip(), verbOf(h));
  if (!h.st) return "";
  if (!h.item || S.st !== h.st) return bubbleHtml(h.part?.sheet ? h.part.tip() : fiche(h.st.name), "Ouvrir");
  // in a « poste »: an object with its line in the panel only says its name here (the line lights up and tells the rest)
  const full = h.part?.tip() ?? h.item.tip(h);
  return bubbleHtml(PANEL.rows.has(h.item) ? fiche(nameOf(full)) : full, verbOf(h));
}
export function readDoor(b) { const g = (b.reader ??= add(new T.Group())); g.position.copy(b.door).setY(2); g.userData = { tip: b.tip, cap: () => nameOf(b.tip()), card: b.tip }; follow(g); }
// an object with no click of its own: a click pins what it says (its line stays lit in the panel, with the exact value); again, or Échap, unpins
export function pinItem(h) {
  if (!h?.item || PIN.item === h.item) { PIN.item = PIN.part = PIN.hit = null; PIN.t = null; }
  else { PIN.item = h.item; PIN.part = h.part ?? null; PIN.hit = h.point ? h : null; PIN.t = targetOf(h); snd("metalClick", null, 0.3); }
  set_panelHtml(""); drawPanel();
}
export const pinText = () => (!PIN.item ? "" : PIN.part ? PIN.part.tip() : PIN.hit ? PIN.item.tip(PIN.hit) : PIN.item.tip());
/* --- hold F: everything clickable in view, outlined and named --- */
let AID;
const aidOn = () => (AID.key || AID.force) && !S.tp && !VIGNETTE;
// exactly what a click would reach from here: each candidate is tried with the mouse's own ray (pickRay, 65-views.js) at a few points of it
export const hitKey = (h) => (h.thing ? "t" + h.thing.id : h.door ? "d" + h.door.x0 + "," + h.door.z0 : !h.st ? "" : !S.st || !h.item ? "s" + olId(h.st) : "i" + olId(h.item) + (h.part ? ":" + h.part.box.join(",") : ""));
// the points tried on a box: its middle, then the middles of its eight eighths
export let AID_AT;
// half hidden: what shows of it is looked for all over its place on the screen, every 12 px (24 tries a side at most)
function* aidSweep(boxes, list, k) {
  let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
  for (const b of boxes) for (let c = 0; c < 8; c++) { tmp.set(b[c & 1 ? 3 : 0], b[c & 2 ? 4 : 1], b[c & 4 ? 5 : 2]).project(cam); if (tmp.z > 1) continue; x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x); y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y); }
  x0 = Math.max(x0, -1); x1 = Math.min(x1, 1); y0 = Math.max(y0, -1); y1 = Math.min(y1, 1); if (x1 <= x0 || y1 <= y0) return false;
  const n = (a, px) => Math.min(24, Math.max(3, Math.ceil((a * px) / 24))), nx = n(x1 - x0, innerWidth), ny = n(y1 - y0, innerHeight);
  for (let i = 0; i < nx; i++, yield) for (let j = 0; j < ny; j++) { ndc.set(x0 + ((i + 0.5) / nx) * (x1 - x0), y0 + ((j + 0.5) / ny) * (y1 - y0)); ray.setFromCamera(ndc, cam); if (hitKey(pickRay(list)) === k) return true; }
  return false;
}
function* aidScan(out = []) {
  const list = pickList(), cand = new Map();
  const offer = (h, box, name, p) => { const k = hitKey(h), c = cand.get(k); if (c) c.boxes.push(box); else cand.set(k, { h, name, p, boxes: [box] }); };
  const top = (b) => V((b[0] + b[3]) / 2, b[4], (b[2] + b[5]) / 2);
  for (const o of list) {
    const u = o.userData;
    if (u.hot) {
      const { st, item } = u.hot, b = hotBox(o);
      if (!S.st || !item) { offer({ st }, b, st.name, st.marker.scale.x ? st.marker.position.clone().setY(st.marker.position.y + 0.6) : top(b)); continue; }
      if (item.root) { OL_BB.setFromObject(o); offer({ st, item }, [...OL_BB.min.toArray(), ...OL_BB.max.toArray()], nameOf(item.tip?.()), item.root.getWorldPosition(new T.Vector3()).add(V(0, 0.2, 0))); continue; }
      const parts = partsOf(item);
      if (parts.length) for (const part of parts) { const q = partBox(part.box); offer({ st, item, part }, q, nameOf(part.tip()), top(q)); } else offer({ st, item }, b, nameOf(item.tip?.()), top(b));
    } else if (u.door) offer({ door: u.door }, hotBox(o), nameOf(u.door.tip()), V(o.position.x, 3, o.position.z));
    else { const t = u.thing; OL_BB.setFromObject(o); offer({ thing: t }, [...OL_BB.min.toArray(), ...OL_BB.max.toArray()], nameOf(t.userData.tip?.() ?? t.userData.name ?? ""), t.getWorldPosition(new T.Vector3()).add(V(0, 2.2, 0))); }
  }
  for (const [k, c] of [...cand].sort((a, b) => a[1].p.distanceToSquared(cam.position) - b[1].p.distanceToSquared(cam.position))) {
    yield; const seen = c.boxes.some((b) => AID_AT.some(([x, y, z]) => {
      tmp.set(b[0] + (b[3] - b[0]) * x, b[1] + (b[4] - b[1]) * y, b[2] + (b[5] - b[2]) * z).project(cam); if (tmp.z > 1 || Math.abs(tmp.x) > 1 || Math.abs(tmp.y) > 1) return false;
      ndc.set(tmp.x, tmp.y); ray.setFromCamera(ndc, cam); return hitKey(pickRay(list)) === k;
    }));
    if (!seen && !(yield* aidSweep(c.boxes, list, k))) continue; const t = targetOf(c.h); if (t) out.push({ k, t, p: c.p, name: c.name, d: c.p.distanceTo(cam.position) });
  }
  return out;
}
// all at once (the checks), or a slice of each frame while F is held: AID_MS of a 16 ms frame. The first round shows as it is found, nearest first
const AID_MS = 5;
export function aidList() { const it = aidScan(); let r; do r = it.next(); while (!r.done); return r.value; }
function aidTick() {
  const t0 = performance.now(), at = S.st ?? S.room; if (at !== AID.where) { AID.where = at; AID.list = []; AID.scan = null; AID.at = -1e9; }
  if (!AID.scan) { if (t0 - AID.at < 250) return; const out = []; AID.scan = aidScan(out); if (!AID.list.length) AID.list = out; }
  while (performance.now() - t0 < AID_MS) { const r = AID.scan.next(); if (r.done) { AID.list = r.value; AID.scan = null; AID.at = performance.now(); return; } }
}
// the names: nearest first, one that would cover a name already placed is left out (its outline still shows)
function aidLabels() {
  if (!AID.el) { AID.el = document.createElement("div"); AID.el.id = "aidl"; document.body.append(AID.el); }
  const on = aidOn() && AID.list.length; AID.el.classList.toggle("on", !!on); if (!on) return;
  const placed = [...document.querySelectorAll(".hud, #tip")].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => [r.left, r.top, r.right, r.bottom]);
  AID.list.forEach((a, i) => {
    let s = AID.spans[i]; if (!s) { s = AID.spans[i] = document.createElement("span"); AID.el.append(s); }
    if (s.textContent !== a.name) s.textContent = a.name;
    tmp.copy(a.p).project(cam); const x = ((tmp.x + 1) / 2) * innerWidth, y = ((1 - tmp.y) / 2) * innerHeight, w = s.offsetWidth || a.name.length * 7 + 14, hgt = s.offsetHeight || 18;
    const r = [x - w / 2, y - hgt, x + w / 2, y], free = tmp.z <= 1 && !placed.some((q) => r[0] < q[2] + 4 && r[2] > q[0] - 4 && r[1] < q[3] + 2 && r[3] > q[1] - 2);
    s.style.display = free ? "" : "none"; if (!free) return; placed.push(r); s.style.transform = `translate(${Math.round(r[0])}px,${Math.round(r[1])}px)`;
  });
  for (let i = AID.list.length; i < AID.spans.length; i++) AID.spans[i].style.display = "none";
}
/* --- the draw: after the scene (placeLabels calls it), into a mask, then one ring pass over the canvas --- */
let OL_SCENE;
let OL_RT;
const olRGB = (h) => { const c = new T.Color(h); return new T.Vector3(...[c.r, c.g, c.b].map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))); };
let OL_PASS;let OL_PS;let OL_PC;
const olHidden = (m) => !shown(m) || (m.material?.transparent && m.material.opacity < 0.35);
export function olDraw() {
  if (aidOn()) aidTick(); else if (AID.list.length || AID.scan) { AID.list = []; AID.scan = null; }
  aidLabels();
  const list = [OL.hover, PIN.item && S.st ? PIN.t : null, ...AID.list.map((a) => a.t)].filter(Boolean);
  if (performance.now() - OL.purge > 2000) { OL.purge = performance.now(); for (const t of [...OL.cache.values()]) if (performance.now() - t.used > 3000 && t !== OL.hover && t !== PIN.t) olFree(t); }
  if (!list.length) return;
  for (const t of new Set(list)) {
    t.used = performance.now();
    for (const p of t.parts) { if (p.g) { if (olHidden(p.g) || olHidden(p.g.children[0] ?? p.g)) continue; p.m.matrixWorld.copy(p.g.matrixWorld); } OL_SCENE.add(p.m); }
    for (const [src, m] of t.meshes) { if (olHidden(src)) continue; m.matrixWorld.copy(src.matrixWorld); OL_SCENE.add(m); }
  }
  if (!OL_SCENE.children.length) return;
  R.getDrawingBufferSize(OL_V2); if (OL_RT.width !== OL_V2.x || OL_RT.height !== OL_V2.y) OL_RT.setSize(OL_V2.x, OL_V2.y);
  R.getClearColor(OL_C); const ca = R.getClearAlpha(), ac = R.autoClear, ar = R.info.autoReset; R.info.autoReset = false; // its triangles add to the scene's count
  R.setRenderTarget(OL_RT); R.setClearColor(0x000000, 0); R.clear(true, false, false); R.autoClear = false; R.render(OL_SCENE, cam);
  R.setRenderTarget(null); OL_PASS.material.uniforms.uPx.value.set(1 / OL_V2.x, 1 / OL_V2.y);
  // where on the canvas: it can be finer than the game's picture (look/post.js, dense), and the ring must fall on the thing all the same
  OL_PASS.material.uniforms.uAt.value.set(1 / R.domElement.width, 1 / R.domElement.height); R.render(OL_PS, OL_PC);
  R.autoClear = ac; R.info.autoReset = ar; R.setClearColor(OL_C, ca); OL_SCENE.clear();
}
/* --- panels that fit: a « poste » panel taller than the window shows its object lines a page at a time (the button gives the next ones);
   one with no lines to page (a long text), and the follow panel, go to two columns. Paging first: a wider panel would leave less room
   to frame the « poste » (stView). Never a scroll inside, never a line cut. --- */
export const overflows = (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
function pageRows(el) {
  const its = el.querySelector(".its"), rows = its ? [...its.children] : []; if (rows.length < 2) return;
  const from = Math.min(PANEL.from, rows.length - 1); rows.slice(0, from).forEach((r) => r.remove());
  const btn = document.createElement("button"); btn.className = "more"; btn.textContent = "Afficher les 000 suivants"; its.after(btn);
  const left = rows.slice(from); while (left.length > 1 && overflows(el)) left.pop().remove();
  const next = from + left.length;
  if (!from && next >= rows.length) return btn.remove();
  btn.dataset.more = next >= rows.length ? 0 : next; btn.textContent = next >= rows.length ? "Revenir aux premiers" : `Afficher les ${rows.length - next} suivants`;
}
export function fitPanel(el) {
  el.classList.remove("wide"); if (!overflows(el)) return;
  if (el.id === "panel" && el.querySelectorAll(".its > .it").length > 1) { pageRows(el); if (!overflows(el)) return; }
  el.classList.add("wide");
}
// what hides the followed thing from the camera, outdoors: a building it is in, or one between (its box is enough to name it)
export function behindOf(p) {
  const o = cam.position, d = OL_V.subVectors(p, o), len = d.length(); if (len < 1) return null; d.divideScalar(len);
  let best = null, bt = len - 0.6;
  for (const b of buildings) {
    if (!b.group || !shown(b.group)) continue;
    const e = b.ext, q = e ? [e[0], 0, e[1], e[2], e[4], e[3]] : [b.x0, 0, b.z0, b.x0 + b.w, (b.h ?? 6) + (b.roofH ?? 2), b.z0 + b.d];
    if (p.x > q[0] && p.x < q[3] && p.z > q[2] && p.z < q[5] && p.y < q[4]) return { b, inside: true };
    const t = hitT(o, d.x, d.y, d.z, q, bt); if (t < bt) { bt = t; best = b; }
  }
  return best ? { b: best, inside: false } : null;
}

export function init() {
OL_I = new T.Matrix4();
OL_BB = new T.Box3();
OL_V = new T.Vector3();
OL_V2 = new T.Vector2();
OL_C = new T.Color();
// the flat white the mask is drawn with; every proxy shares it
OL_MAT = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, depthTest: false, depthWrite: false });
// is the line from o to p cut by the decor (its solid voxels and its panes, from the same index)?
// What stands behind a wall, a window or a cupboard does not answer the mouse and is not named by F, indoors as outdoors
OL_D = new T.Vector3();
OL_RAY = new T.Raycaster();
// a private salon's door stays shut: it says what the salon is
for (const b of buildings) if (b.closed) { const [x, z] = [b.x0 - 0.25, b.z0 + b.d / 2]; const m = new T.Mesh(UNIT, HIT); m.scale.set(0.45, 2.7, 2.5); m.position.set(x, 1.35, z); m.userData.door = b; b.knock = add(m); }
/* --- hold F: everything clickable in view, outlined and named --- */
AID = { key: false, force: hk("aid"), list: [], scan: null, where: null, at: -1e9, el: null, spans: [] };
addEventListener("keydown", (e) => { if (e.key.toLowerCase() === SHOW_KEY && !e.repeat) { AID.key = true; AID.at = -1e9; } });
addEventListener("keyup", (e) => { if (e.key.toLowerCase() === SHOW_KEY) AID.key = false; });
onRelease(() => (AID.key = false));
// the points tried on a box: its middle, then the middles of its eight eighths
AID_AT = [[0.5, 0.5, 0.5], ...[0.25, 0.75].flatMap((x) => [0.75, 0.25].flatMap((y) => [0.25, 0.75].map((z) => [x, y, z])))];
/* --- the draw: after the scene (placeLabels calls it), into a mask, then one ring pass over the canvas --- */
OL_SCENE = new T.Scene(); OL_SCENE.matrixWorldAutoUpdate = false;
OL_RT = new T.WebGLRenderTarget(1, 1, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: false });
OL_PASS = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
  uniforms: { uM: { value: OL_RT.texture }, uPx: { value: new T.Vector2() }, uAt: { value: new T.Vector2() }, uA: { value: olRGB(OL_COL) }, uD: { value: olRGB(OL_DARK) }, uT: { value: 0.14 } },
  vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }",
  // inside: a faint tint; 1 px around (8 neighbours): the colour; 2 px: dark, so the line reads on snow as on stone
  fragmentShader: `uniform sampler2D uM; uniform vec2 uPx, uAt; uniform vec3 uA, uD; uniform float uT;
    void main(){ vec2 uv = gl_FragCoord.xy * uAt; if (texture2D(uM, uv).r > 0.5) { gl_FragColor = vec4(uA, uT); return; }
      float n1 = 0.0, n2 = 0.0;
      for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { float m = texture2D(uM, uv + vec2(float(i), float(j)) * uPx).r; if (abs(i) <= 1 && abs(j) <= 1) n1 = max(n1, m); else n2 = max(n2, m); }
      if (n1 > 0.5) gl_FragColor = vec4(uA, 1.0); else if (n2 > 0.5) gl_FragColor = vec4(uD, 1.0); else discard; }`,
  transparent: true, depthTest: false, depthWrite: false,
}));
OL_PASS.frustumCulled = false; OL_PS = new T.Scene(); OL_PS.add(OL_PASS); OL_PC = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
/* --- test hooks: #hoverat=x,y (the mouse rests there), #aid (as if F were held), #icheck (body[data-icheck]: what can be clicked without
   saying so, what says something without a click) --- */
{ const at = hv("hoverat"); if (at) { const [x, y] = at.split(",").map(Number); setInterval(() => { cv.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true })); document.body.dataset.hover = tipEl.textContent; }, 200); } }
if (hk("icheck")) after(0.5, () => {
  const bad = { noVerb: [], noTip: [], box: [], tipNoClick: [] }, whole = []; let n = 0;
  const was = S.st;
  for (const st of stations) {
    if (!st.name) bad.noTip.push("poste sans nom");
    S.st = st; // the verbs and the outlines of a « poste » are the ones you get inside it
    for (const it of new Set(st.hots.map((m) => m.userData.hot.item).filter(Boolean))) {
      n++; const part = partsOf(it)[0], h = { st, item: it, part }, t = targetOf(h); if (wholeOf(st, it)) { whole.push(st.name); continue; }
      if (!verbOf(h)) bad.noVerb.push(st.name); if (!t || (!t.parts.length && !t.meshes.length)) bad.noVerb.push(st.name + " (rien à éclairer)"); else if (t.box) bad.box.push(`${st.name} : ${nameOf(it.tip?.()) || "?"}`);
    }
  }
  S.st = was;
  const things = new Set(); scene.traverse((o) => { const t = o.userData.thing; if (t && t !== o) things.add(t); });
  for (const o of things) { n++; if (!(o.userData.tip ?? o.userData.card)) bad.noTip.push(`chose ${o.userData.kind ?? o.userData.name ?? o.id}`); if (!verbOf({ thing: o })) bad.noVerb.push(`chose ${o.userData.name ?? o.id}`); }
  for (const b of buildings) if (b.closed) { n++; if (!b.tip) bad.noTip.push(b.name); }
  // a tip on something the mouse cannot reach (no hit box that names it)
  scene.traverse((o) => { if (typeof o.userData.tip === "function" && !things.has(o) && !buildings.some((b) => b.reader === o) && !o.userData.tr) bad.tipNoClick.push(`${o.userData.kind || o.name || o.type} ${nameOf(o.userData.tip())} (${o.position.toArray().map(Math.round)})`); });
  document.body.dataset.icheck = `${n} objets cliquables | sans verbe ${bad.noVerb.length}${bad.noVerb.length ? " : " + bad.noVerb.join(", ") : ""} | sans bulle ${bad.noTip.length}${bad.noTip.length ? " : " + bad.noTip.join(", ") : ""} | bulle sans clic ${bad.tipNoClick.length}${bad.tipNoClick.length ? " : " + [...new Set(bad.tipNoClick)].join(", ") : ""} | le poste entier, muet une fois dedans ${whole.length} | éclairés par leur boîte ${bad.box.length}${bad.box.length ? " : " + bad.box.join(" ; ") : ""}`;
});
if (hk("gcheck")) after(0.3, () => { const g = hv("gcheck")?.split(",").map(Number); gateCheck(g ? V(g[0], 0, g[1]) : null); }); // gcheck=x,z: the same at another spot
// #fitcheck: every « poste » opened in turn, its panel measured (body[data-fitcheck]: how many fit as they are, in two columns, paged, still too tall)
if (hk("fitcheck")) after(0.6, () => {
  const r = { ok: 0, wide: [], paged: [], over: [] };
  for (const st of stations) {
    if (!(st.on?.() ?? true)) continue; enterSt(st); const el = $("#panel");
    if (overflows(el)) r.over.push(st.name); else if (el.querySelector(".more")) r.paged.push(st.name); else if (el.classList.contains("wide")) r.wide.push(st.name); else r.ok++;
  }
  leaveSt(false);
  document.body.dataset.fitcheck = `${innerWidth}×${innerHeight} | ${r.ok} tiennent | deux colonnes ${r.wide.length}${r.wide.length ? " : " + r.wide.join(", ") : ""} | par pages ${r.paged.length}${r.paged.length ? " : " + r.paged.join(", ") : ""} | trop hauts ${r.over.length}${r.over.length ? " : " + r.over.join(", ") : ""}`;
});
// #behind: body[data-behind] = what hides the followed thing (checks the follow panel's « Caché par / dans » line)
if (hk("behind")) setInterval(() => (document.body.dataset.behind = `${S.follow ? S.follow.getWorldPosition(new T.Vector3()).toArray().map(Math.round) : "-"} ${FOLLOW.behind ? (FOLLOW.behind.inside ? "dans " : "par ") + FOLLOW.behind.b.name : "visible"}`), 250);
// #clickat=x,y: one click there after the load (body[data-click]: what it opened)
{ const at = hv("clickat"); if (at) { const [x, y] = at.split(",").map(Number); setTimeout(() => { for (const t of ["pointermove", "pointerdown", "pointerup"]) cv.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, pointerId: 1 })); setTimeout(() => (document.body.dataset.click = `st ${S.st?.name ?? "-"} | suivi ${S.follow ? nameOf(S.follow.userData.tip?.() ?? "") || "oui" : "-"} | vol ${S.tp ? "oui" : "-"} | carte ${$("#veil").style.display === "flex" ? $("#veil h2")?.textContent : "-"} | épinglé ${PIN.item ? nameOf(pinText()) : "-"}`), 400); }, 1500); } }
}
