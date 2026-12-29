import { T } from "../engine/boot.js";
import { onceIn } from "../ui/loading-screen.js";
import { HIT, S, SPILL, cam, scene } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { MARK, buildings, stations } from "../world/buildings.js";
import { player } from "../actors/people.js";
import { sparks } from "../data/flows.js";
import { HALO, enterRoom, enterSt, inPlace, leaveSt, ndc, partsOf, pickList, pickRay, ray, roomKey, shown, wholeOf } from "../camera/views.js";
import { OLX, aidList, hitKey, hk, nameOf } from "../ui/pointing.js";
import { KU, KUP } from "../world/keep-rooms.js";
import { clk, frame, puffs } from "../engine/loop.js";

/* ---------- test hooks: what the mouse reaches (rules above canReach, 65-views.js) ----------
   #pickcheck: from the middle of every room, both floors of the keep and a few spots outdoors, four ways round, a grid of clicks. body[data-pickcheck]:
   targets reached, `ailleurs` = those in another place than you, `à travers` = those with a drawn wall or pane before them (a real ray on the
   scene's triangles, not the index olBlocked reads), `Alt en trop` / `Alt oublie` = what Alt shows and a click does not reach, and the reverse.
   #stpick: every « poste » opened, how many of its parts can be reached from its own camera (body[data-stpick]). */
const PICK_GRID = 24; // px between two tries: under the 28 px a villager's head takes at the default distance
export function pickSettle(n = 6) { const real = clk.getDelta, was = frame.noDraw; clk.getDelta = () => 0.05; frame.noDraw = true; for (let i = 0; i < n; i++) frame(); clk.getDelta = real; frame.noDraw = was; scene.updateMatrixWorld(); OLX.at = -1e9; }
// what is drawn along the ray before the target
export function drawnBefore(point, own) {
  const o = cam.position.clone(), d = point.clone().sub(o), len = d.length(), rc = new T.Raycaster(o, d.normalize(), 0.5, len - 0.6), list = [];
  scene.traverse((m) => { if (!m.isMesh || m.isInstancedMesh || !shown(m) || m.material === HIT || m.material === MARK || m.material === SPILL || m.material.blending === T.AdditiveBlending || puffs.has(m) || sparks.has(m)) return; for (let q = m; q; q = q.parent) if (q === own || q === player || q === HALO) return; list.push(m); });
  return rc.intersectObjects(list, false)[0] ?? null;
}
function pickLook(where, r) {
  const list = pickList(), got = new Map();
  for (let x = PICK_GRID / 2; x < innerWidth; x += PICK_GRID) for (let y = PICK_GRID / 2; y < innerHeight; y += PICK_GRID) {
    ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2); ray.setFromCamera(ndc, cam); const h = pickRay(list), k = hitKey(h); if (!k || got.has(k)) continue;
    got.set(k, h); r.n++; const name = h.thing ? nameOf(h.thing.userData.tip?.() ?? "") : h.st?.name ?? h.door?.name;
    const first = ray.intersectObjects(list, false)[0], at = first.point;
    if (h.thing && inPlace(h.thing.getWorldPosition(new T.Vector3())) !== roomKey(S.room)) r.away.push(`${where} : ${name}`);
    const b = drawnBefore(at, h.thing ?? null); if (b) r.through.push(`${where} : ${name} à ${at.distanceTo(cam.position).toFixed(1)} m, ${b.object.userData.key ?? (b.object.parent?.userData.name ?? b.object.parent?.userData.kind ?? "mesh en " + b.object.getWorldPosition(new T.Vector3()).toArray().map((v) => v.toFixed(1)))} à ${b.distance.toFixed(1)}`);
  }
  const t0 = performance.now(), found = aidList(); r.ms = Math.max(r.ms, performance.now() - t0);
  const alt = new Map(found.map((a) => [a.k, a.name])); r.alt += alt.size;
  for (const [k, h] of got) if (!alt.has(k)) r.miss.push(`${where} : ${h.st?.name ?? nameOf(h.thing?.userData.tip?.() ?? "")}`);
}

export function init() {
if (hk("pickcheck")) onceIn(() => {
  const r = { n: 0, alt: 0, ms: 0, away: [], through: [], miss: [] }, spots = buildings.filter((b) => !b.closed).map((b) => [b.name, () => enterRoom(b)]);
  spots.push(["La chambre", () => player.position.set(9.2, KU.y, -25.6)], ...[[0, 30], [-20, 28], [0, 78], [60, 86], [90, 30], [-105, 0], [94, 86]].map(([x, z]) => [`dehors ${x},${z}`, () => player.position.set(x, groundAt(x, z), z)]));
  const keep_ = { p: player.position.clone(), yaw: S.yaw };
  for (const [name, go] of spots) { go(); for (let k = 0; k < 4; k++) { S.yaw = S.cy = (k * Math.PI) / 2; pickSettle(); pickLook(name, r); } }
  player.position.copy(keep_.p); S.yaw = keep_.yaw;
  const say = (l) => `${l.length}${l.length ? " (" + [...new Set(l)].slice(0, 12).join(" ; ") + ")" : ""}`;
  document.body.dataset.pickcheck = `${spots.length} lieux | ${r.n} cibles | ailleurs ${say(r.away)} | à travers ${say(r.through)} | Alt ${r.alt} (${r.ms.toFixed(0)} ms au pire) | Alt oublie ${say(r.miss)}`;
});
if (hk("stpick")) onceIn(() => {
  const out = [], alone = [], off = []; let n = 0, ok = 0, sideN = 0, sideOk = 0;
  for (const st of stations) {
    if (st.view === "scope") continue;
    if (st.b && !st.b.closed) enterRoom(st.b); else player.position.set(st.cam.x, groundAt(st.cam.x, st.cam.z), st.cam.z);
    if (KUP.list.includes(st)) player.position.set(9.2, KU.y, -25.6);
    pickSettle(3); if (!(st.on?.() ?? true)) continue; enterSt(st); pickSettle(40);
    const pulled = []; st.extra?.traverse((m) => m.userData.hot?.item && pulled.push(m.userData.hot.item));
    // a thing that is not there today (the cake of the column, out on his fête only) is no part to reach: named apart
    for (const m of st.hots) if (m.userData.hot.item && !shown(m)) off.push(`${st.name} : ${nameOf(m.userData.hot.item.tip?.() ?? "") || "sans nom"}`);
    const items = [...st.hots.filter(shown).map((m) => m.userData.hot.item), ...pulled].filter((it) => it && !wholeOf(st, it)), keys = (l) => new Set(l.flatMap((it) => (partsOf(it).length ? partsOf(it).map((part) => hitKey({ st, item: it, part })) : [hitKey({ st, item: it })])));
    // `frame: false`: a thing the « poste » names and its view does not have to hold (it stands beside the camera): counted apart, not as missed
    const want = keys(items.filter((it) => it.frame !== false)), side = keys(items.filter((it) => it.frame === false));
    const got = new Set(aidList().map((a) => a.k).filter((k) => k[0] === "i")), miss = [...want].filter((k) => !got.has(k)).length; n += want.size; ok += want.size - miss;
    sideN += side.size; sideOk += [...side].filter((k) => got.has(k)).length;
    if (!want.size) alone.push(st.name); else if (!got.size) out.push(`${st.name} : rien`); else if (miss > 0) out.push(`${st.name} : ${want.size - miss}/${want.size}`); leaveSt(false);
  }
  document.body.dataset.stpick = `${ok} parties sur ${n} | ${out.join(" ; ")} | sans partie : ${alone.join(" ; ")} | hors cadre (frame: false) : ${sideOk} atteintes sur ${sideN} | absentes aujourd'hui : ${off.length}${off.length ? " (" + off.join(" ; ") + ")" : ""}`;
});
}
