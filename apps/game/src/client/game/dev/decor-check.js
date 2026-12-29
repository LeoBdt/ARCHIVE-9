import { onceIn } from "../ui/loading-screen.js";
import { T } from "../engine/boot.js";
import { hv, scene, solids } from "../engine/three-setup.js";
import { SEATS } from "../actors/seats-list.js";
import { PLAZA } from "../world/town.js";
import { groundAt } from "../world/land.js";
import { stations } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { enterRoom, enterSt, leaveSt, partsOf, shown, wholeOf } from "../camera/views.js";
import { aidList, hk } from "../ui/pointing.js";
import { KU, KUP } from "../world/keep-rooms.js";
import { pickSettle } from "./pick-check.js";
import { PH, blocked, floorAt } from "../actors/physics.js";
import { benchRoad, seatNear, seatPlaces } from "../actors/seats.js";

/* ---------- decor checks, by number (no picture needed) ----------
   #seatcheck: body[data-seatcheck]: benches and places; `doubles` = two places of different benches nearer than a person is wide; `dans un solide` = a body
   seated there would be in a wall; `sans banc` = no drawn seat under it; `sans place` = a drawn bench nobody registered; `inaccessible` = E does not offer
   it from its front; `place` = the square's benches, those a stroller can walk to.
   #postcheck: body[data-postcheck]: every baluster (a thin post under a handrail): the air under its foot and over its head, both 0 wanted (0.05: a floor is drawn 4 cm over its slab upstairs in the keep).
   #partcheck: body[data-partcheck]: every « poste » opened, its small parts (what still answers the mouse inside) and how many are reached. #partcheck=NAME: the names, for that one. Give the page a real window (1440,900): the panel eats a small one. */
// every box drawn by a Vox, in the world: [x0, y0, z0, x1, y1, z1]
function drawnBoxes() {
  scene.updateMatrixWorld(); const out = [], bb = new T.Box3();
  scene.traverse((g) => { if (g.userData.bx && shown(g)) for (const q of g.userData.bx) { bb.min.set(q[0], q[1], q[2]); bb.max.set(q[3], q[4], q[5]); bb.applyMatrix4(g.matrixWorld); out.push([...bb.min.toArray(), ...bb.max.toArray()]); } });
  return out;
}
export const dcAt = (q) => q.slice(0, 3).map((v) => +v.toFixed(2)).join(",");

export function init() {
if (hk("seatcheck")) onceIn(() => {
  const BODY = 0.7, places = seatPlaces(), D = drawnBoxes(), id = (s) => `${s.x.toFixed(1)},${s.z.toFixed(1)}`, dbl = [], inside = [], bare = [], far_ = [];
  places.forEach((a, i) => places.slice(i + 1).forEach((b) => { if (a.bench !== b.bench && Math.abs(a.y - b.y) < 1 && Math.hypot(a.x - b.x, a.z - b.z) < BODY) dbl.push(`${id(a)} / ${id(b)}`); }));
  // the chest of whoever sits there (the back rest is behind it, the seat under it)
  for (const q of places) { const x = q.x + Math.sin(q.yaw) * 0.1, z = q.z + Math.cos(q.yaw) * 0.1; if (solids.some((s) => x > s[0] && x < s[3] && z > s[2] && z < s[5] && q.y + 0.5 > s[1] && q.y + 0.1 < s[4])) inside.push(id(q)); }
  for (const s of SEATS) if (!D.some((b) => Math.abs(b[4] - s.y) < 0.06 && s.x > b[0] && s.x < b[3] && s.z > b[2] && s.z < b[5])) bare.push(id(s));
  const was = player.position.clone(), g = PH.ground; PH.ground = true;
  for (const q of places) { player.position.set(q.out.x, floorAt(q.out.x, q.out.z, q.y), q.out.z); if (seatNear()?.bench !== q.bench || blocked(q.out.x, q.out.z, player.position.y)) far_.push(id(q)); }
  player.position.copy(was); PH.ground = g;
  // a drawn bench: a plank 0.5 to 0.8 deep, 1.4 long or more, its top at knee height above the floor
  const lone = D.filter((b) => { const w = b[3] - b[0], d = b[5] - b[2], top = b[4] - floorAt((b[0] + b[3]) / 2, (b[2] + b[5]) / 2, b[1] - 0.3); return b[4] - b[1] < 0.17 && Math.min(w, d) >= 0.5 && Math.min(w, d) <= 0.8 && Math.max(w, d) >= 1.4 && Math.max(w, d) < 4 && !D.some((q) => q !== b && q[1] < b[4] + 0.9 && q[4] > b[4] + 0.02 && q[0] < (b[0] + b[3]) / 2 && q[3] > (b[0] + b[3]) / 2 && q[2] < (b[2] + b[5]) / 2 && q[5] > (b[2] + b[5]) / 2) && b[4] > 0.44 && b[4] < 0.62 && !SEATS.some((s) => s.x > b[0] && s.x < b[3] && s.z > b[2] && s.z < b[5]); });
  const [x0, z0, x1, z1] = PLAZA, sq = SEATS.filter((s) => s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1), roads = sq.filter((s) => places.some((q) => q.bench === SEATS.indexOf(s) && benchRoad(q) !== null));
  const say = (l) => `${l.length}${l.length ? ` (${l.join(" ; ")})` : ""}`;
  document.body.dataset.seatcheck = `${SEATS.length} bancs, ${places.length} places | doubles ${say(dbl)} | dans un solide ${say(inside)} | sans banc ${say(bare)} | sans place ${say(lone.map(dcAt))} | inaccessible ${say(far_)} | place : ${sq.length} bancs, ${roads.length} rejoints par les villageois${sq.length > roads.length ? ` (pas ${sq.filter((s) => !roads.includes(s)).map(id).join(" ; ")})` : ""} | villageois ailleurs : ${new Set(places.filter((q) => benchRoad(q) !== null).map((q) => q.bench)).size - roads.length}`;
});
if (hk("postcheck")) onceIn(() => {
  const D = drawnBoxes(), G = new Map(), key = (x, z) => Math.floor(x / 2) + "," + Math.floor(z / 2), near = (q) => G.get(key((q[0] + q[3]) / 2, (q[2] + q[5]) / 2)) ?? [], bad = []; let n = 0;
  for (const q of D) if ((q[3] - q[0]) * (q[5] - q[2]) < 4000) for (let i = Math.floor((q[0] - 0.3) / 2); i <= Math.floor((q[3] + 0.3) / 2); i++) for (let j = Math.floor((q[2] - 0.3) / 2); j <= Math.floor((q[5] + 0.3) / 2); j++) { const k = i + "," + j; G.has(k) ? G.get(k).push(q) : G.set(k, [q]); }
  const over = (a, b) => Math.min(a[3], b[3]) - Math.max(a[0], b[0]) > 0.02 && Math.min(a[5], b[5]) - Math.max(a[2], b[2]) > 0.02;
  for (const p of D) {
    const w = p[3] - p[0], h = p[4] - p[1], d = p[5] - p[2]; if (Math.max(w, d) > 0.26 || Math.max(w, d) < 0.07 || h < 0.6 || h > 1.4) continue;
    // its handrail: thin, longer than the post, its underside at most 0.4 over the post's head
    const L = near(p), rail = L.filter((q) => q !== p && over(p, q) && q[4] - q[1] <= 0.2 && Math.max(q[3] - q[0], q[5] - q[2]) >= 0.35 && Math.min(q[3] - q[0], q[5] - q[2]) <= 0.35 && q[4] > p[4] - 0.2 && q[1] < p[4] + 0.4); if (!rail.length) continue; n++;
    const up = L.some((q) => q !== p && over(p, q) && q[1] < p[4] + 0.02 && q[4] > p[4] - 0.02) ? 0 : Math.max(0, Math.min(...rail.map((q) => q[1])) - p[4]), x = (p[0] + p[3]) / 2, z = (p[2] + p[5]) / 2;
    const foot = Math.max(groundAt(x, z), ...L.filter((q) => q !== p && over(p, q) && q[1] < p[1] - 0.01 && q[4] <= p[4]).map((q) => Math.min(q[4], p[1]))), down = Math.max(0, p[1] - foot);
    if (up > 0.02 || down > 0.05) bad.push(`${dcAt(p)} pied ${down.toFixed(2)} tête ${up.toFixed(2)}`);
  }
  document.body.dataset.postcheck = `${n} poteaux de rampe | flottants ${bad.length}${bad.length ? " : " + bad.join(" ; ") : ""}`;
});
if (hk("partcheck")) onceIn(() => {
  const only = hv("partcheck"), out = [], none = [];
  for (const st of stations) {
    if (st.view === "scope" || (only && !st.name.includes(only))) continue;
    if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
    if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
    pickSettle(3); if (!(st.on?.() ?? true)) continue; enterSt(st); pickSettle(40);
    const items = [...new Set(st.hots.map((m) => m.userData.hot.item))].filter((it) => it && !wholeOf(st, it)), want = items.reduce((s, it) => s + (it.parts ? partsOf(it).length : 1), 0), got = aidList().filter((a) => a.k[0] === "i");
    if (only) out.push(`${st.name} ${got.length}/${want} : ${got.map((a) => a.name).join(", ")}`); else if (!got.length) none.push(`${st.name} 0/${want}`); else out.push(got.length);
    leaveSt(false);
  }
  document.body.dataset.partcheck = only ? out.join(" ; ") : `${out.length + none.length} postes | ${none.length} sans petit élément : ${none.join(" ; ")}`;
});
}
