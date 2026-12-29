import { T, V } from "../engine/boot.js";
import { HASH, nearSolids, solids } from "../engine/three-setup.js";
import { labels } from "../engine/labels.js";
import { PITCH, SETBACK, SLOTS } from "../world/town.js";
import { CX, CZ, MZ, groundAt, groundPoint, inCastle, lanterns } from "../world/land.js";
import { units } from "../actors/units.js";
import { buildings, flags, outdoor, stations } from "../world/buildings.js";
import { fires, signs, torches } from "../world/castle.js";
import { movers, player, visitors } from "../actors/people.js";
import { salons } from "../data/flows.js";
import { FOV } from "../camera/views.js";
import { ZN, locate } from "../world/places.js";
import { PLACES } from "../ui/map.js";

/* ---------- readability, measured: the layout and what competes for the eye (the « Affichage : épuré » option is gone: everything always shows) ---------- */
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const zoneOf = (p) => locate(groundPoint(p.x, p.z)).zone;

export function init() {
/* --- test hooks: the layout and what competes for the eye, measured in the running game (read them with tools/attr.sh) --- */
// lay: every building's footprint, its zone, and per zone the share of ground that is built, cluttered (something stops you) or free
if (HASH.includes("lay")) {
  const r1 = (n) => +n.toFixed(1), B = buildings.map((b) => ({ n: b.name, k: b.kind, x0: r1(b.x0), z0: r1(b.z0), w: r1(b.w), d: r1(b.d), side: b.side, zone: zoneOf(b.mid).id }));
  const inB = (x, z) => buildings.some((b) => x > b.x0 && x < b.x0 + b.w && z > b.z0 && z < b.z0 + b.d);
  // what stops a walker standing on the ground there: any collision box between the ankles (0.36, the step you climb) and the head (1.9)
  const stops = (x, z) => nearSolids(x, z).some((q) => x > q[0] && x < q[3] && z > q[2] && z < q[5] && q[1] < 1.9 && q[4] > 0.36);
  const big = (x, z) => nearSolids(x, z).some((q) => x > q[0] && x < q[3] && z > q[2] && z < q[5] && q[4] - q[1] >= 2.5 && (q[3] - q[0]) * (q[5] - q[2]) >= 6);
  const Z = {}, grid = {};
  for (let x = -219.5; x < 220; x++) for (let z = -219.5; z < 220; z++) {
    const g = groundAt(x, z); if (g > 0.5) continue; // the mountains' rock is no ground to walk
    const zn = locate({ x, y: g, z }).zone.id, o = (Z[zn] ??= { area: 0, built: 0, clutter: 0 }), court = inCastle(x, z) && !(x < -CX + 2 || x > CX - 2 || z < -CZ + 2 || z > CZ - 2);
    o.area++; const k = inB(x, z) || big(x, z) ? "built" : stops(x, z) ? "clutter" : "free"; if (k !== "free") o[k]++;
    if (court) { const c = (grid.court ??= { area: 0, built: 0, clutter: 0 }); c.area++; if (k !== "free") c[k]++; }
  }
  for (const o of [...Object.values(Z), ...Object.values(grid)]) o.free = +(100 * (1 - (o.built + o.clutter) / o.area)).toFixed(1);
  // two masks, one character per square metre ('#' stops you, '.' free, ' ' water or rock): the courtyard, and the bourg from the moat to past the second road
  const mask = (x0, z0, x1, z1) => { const out = []; for (let z = z0 + 0.5; z < z1; z++) { let s = ""; for (let x = x0 + 0.5; x < x1; x++) s += groundAt(x, z) !== 0 ? " " : inB(x, z) || big(x, z) || stops(x, z) ? "#" : "."; out.push(s); } return out; };
  document.body.dataset.lay = JSON.stringify({ buildings: B, zones: Z, court: grid.court, slots: SLOTS.length, salons: salons().length, setback: SETBACK, pitch: PITCH, masks: { court: [-CX + 2, -CZ + 2, mask(-CX + 2, -CZ + 2, CX - 2, CZ - 2)], town: [-92, MZ + 1, mask(-92, MZ + 1, 92, 140)] } });
}
// audit: from every place of the map, the default camera (27 m behind, pitch 0.4, looking north): what is in view, rule by rule
if (HASH.includes("audit")) {
  const C = new T.PerspectiveCamera(FOV, 1440 / 900, 0.5, 900), fr_ = new T.Frustum(), M = new T.Matrix4(), bb = new T.Box3(), w = new T.Vector3();
  const spots = [...PLACES.map(([n, p]) => [n, p]), ["Cour, centre", V(0, 0, 0)], ["Carrefour du bourg", V(0, 0, 86)], ["Bourg, entre les routes", V(-40, 0, 102)], ["Bourg, est", V(40, 0, 86)]];
  const keep = player.position.clone(), zWas = ZN.zone;
  const rows = spots.map(([name, p]) => {
    player.position.set(p.x, Math.max(0, groundAt(p.x, p.z)), p.z); ZN.zone = locate(player.position).zone;
    C.position.set(p.x, player.position.y + 1.5 + Math.sin(0.4) * 27, p.z + Math.cos(0.4) * 27); C.lookAt(p.x, player.position.y + 1.5, p.z); C.updateMatrixWorld();
    fr_.setFromProjectionMatrix(M.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse));
    const see = (v, max = 90) => v.distanceTo(C.position) < max && fr_.containsPoint(v), ind = (v) => buildings.some((b) => v.x > b.x0 && v.x < b.x0 + b.w && v.z > b.z0 && v.z < b.z0 + b.d);
    const o = { name, zone: ZN.zone.id };
    o.buildings = buildings.filter((b) => b.mid.distanceTo(C.position) < 120 && fr_.intersectsBox(bb.set(V(b.x0, 0, b.z0), V(b.x0 + b.w, b.h, b.z0 + b.d)))).length;
    o.diamonds = outdoor.filter((st) => (st.on?.() ?? true) && flat(st.marker.position, player.position) < 70 && see(st.marker.position)).length;
    o.sign = buildings.some((b) => flat(b.door, player.position) < 26) ? 1 : 0;
    o.names = visitors.filter((v) => see(w.copy(v.position).setY(2.5), 45)).length;
    // event labels come and go: count where one can pop (a salon's door: the 👍) in view
    o.eventSpots = salons().filter((b) => see(b.door.clone().setY(5))).length;
    o.boards = signs.filter((s) => see(s.getWorldPosition(w))).length + salons().filter((b) => see(b.door.clone().setY(4.5))).length;
    o.flags = flags.filter((f) => see(f.getWorldPosition(w))).length;
    o.lights = [...lanterns, ...torches].filter((v) => see(v)).length + fires.filter((f) => see(f.position)).length;
    o.moving = [...movers].filter((m) => m.o && see(m.o.getWorldPosition(w))).length + units.filter((u) => see(u.getWorldPosition(w))).length + visitors.filter((v) => see(v.position)).length;
    // decor: every small collision box outdoors (a barrel, a lantern's post, a bush, a stone), within 60 m
    o.decor = solids.filter((q) => q[1] < 2 && q[4] - q[1] <= 4 && (q[3] - q[0]) * (q[5] - q[2]) <= 6 && !ind(w.set((q[0] + q[3]) / 2, 0, (q[2] + q[5]) / 2)) && see(w.setY((q[1] + q[4]) / 2), 60)).length;
    return o;
  });
  player.position.copy(keep); ZN.zone = zWas;
  // per zone, whole: what stands in it
  const per = {}; const zp = (p) => (per[zoneOf(p).id] ??= { buildings: 0, diamonds: 0, boards: 0, flags: 0, lights: 0 });
  buildings.forEach((b) => zp(b.mid).buildings++); outdoor.forEach((st) => zp(st.marker.position).diamonds++); signs.forEach((s) => zp(s.getWorldPosition(w)).boards++); salons().forEach((b) => zp(b.door).boards++);
  flags.forEach((f) => zp(f.getWorldPosition(w)).flags++); [...lanterns, ...torches].forEach((v) => zp(v).lights++); fires.forEach((f) => zp(f.position).lights++);
  // small collision boxes outdoors (the decor), per zone and per 1000 m² of its ground; the diamonds of each room (quiet shelves apart)
  const inAnyB = (x, z) => buildings.some((b) => x > b.x0 && x < b.x0 + b.w && z > b.z0 && z < b.z0 + b.d);
  for (const q of solids) { if (!(q[1] < 2 && q[4] - q[1] <= 4 && (q[3] - q[0]) * (q[5] - q[2]) <= 6)) continue; const x = (q[0] + q[3]) / 2, z = (q[2] + q[5]) / 2; if (inAnyB(x, z)) continue; const o = zp(V(x, 0, z)); o.decor = (o.decor ?? 0) + 1; }
  const rooms = Object.fromEntries(buildings.filter((b) => b.stations?.length && b.kind !== "salon").map((b) => [b.name, b.stations.filter((s) => s.marker.scale.x > 0).length]));
  document.body.dataset.audit = JSON.stringify({ rows, per, rooms, salonDiamonds: salons()[0]?.stations.length, stations: stations.length, outdoor: outdoor.length, labels: labels.size });
}
}
