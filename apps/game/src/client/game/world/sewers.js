import * as T from "three";
import { V } from "../engine/boot.js";
import { S, add } from "../engine/three-setup.js";
import { DEC } from "../data/server-data.js";
import { SEATS } from "../actors/seats-list.js";
import { player } from "../actors/people.js";
import { FOLLOW } from "../camera/views.js";
import { camRoom } from "../camera/camera.js";
import { fiche } from "../ui/info-sheet.js";
import { buildings, outdoor, station } from "./buildings.js";
import { OUT_ST } from "./castle.js";
import { critters, tipBox } from "./surroundings.js";
import { RL } from "./relief.js";
import { SEW } from "./sewers-hook.js";
import { BAL, CEIL, FL, HEAP, HOLE, ROOMS, STAIR, WL, stairAt, stairY } from "./sewers-plan.js";
import { board, buildHall, buildRooms, buildSquare, buildWell, heapSize, sewerSolids } from "./sewers-build.js";
import { beam, beamTick, falls, sewerLights, water, waterTick, waters } from "./sewers-light.js";
import { LINE, RACK, dataTick, drawHeap2, heapTip, startData, startHeap } from "./sewers-data.js";
import { lifeTick, startLife } from "./sewers-life.js";

/* ---------- the new sewers (a trial: trial/trials/egouts.ts): what is built when, and what shows when ----------
   Built last, on a finished world, so that nothing of the kingdom moves. From the town there are only the square, the stair and what the grate lets
   you see. The rest is MADE as you come near (one part a picture, under 80 m), is DRAWN only from the grate or from down there, and its lamps are never
   among the town's (sewers-light.js). */
SEW.on = true;
const NEAR_BUILD = 80, NEAR_WELL = 70, NEAR_GRATE = 30, root = new T.Group();
let hall, rooms, well, sheet, town = null;
export let sewers; const st = {};
const at = () => (S.st?.b === sewers ? S.st.look : S.follow ? FOLLOW.pos : player.position);

const PARTS = [
  () => { well = buildWell(); root.add(well); },
  () => { hall = buildHall(); hall.visible = false; root.add(hall); },
  () => { hall.add((sheet = water()), falls(), beam()); startHeap(hall); },
  () => { rooms = buildRooms(); rooms.visible = false; root.add(rooms); },
  () => { startData(rooms, st); signs(rooms); },
  () => startLife(rooms),
];
function build(all) { RL.scope = 0; try { do PARTS.shift()(); while (all && PARTS.length); } finally { RL.scope = null; } SEW.made?.(root); }
// the names over the doors, and the way out, said wherever one may look for it
function signs(g) {
  const sign = (t, x, y, z, turn, w = 3) => { const b = board(w, 0.5); b.say([t]); b.position.set(x, y, z); b.rotation.y = turn; g.add(b); };
  sign("SORTIE ↑", 68.5, -4.05, 30.78, Math.PI, 2); sign("SORTIE ↑", 92.1, -10.2, 30.98, Math.PI, 2); sign("LES BALLOTS", 101.7, -9.35, 11, -Math.PI / 2); sign("LA PART IGNORÉE", 90, -8.3, -8.72, 0, 4);
  sign("SORTIE", 90, -8.45, -10.42, Math.PI, 2); sign("SORTIE", 103.62, -9.35, 11, Math.PI / 2, 2); sign("SORTIE", 90, -8.75, -34.24, Math.PI, 2);
}

function place() {
  const [hx0, hz0, hx1, hz1] = ROOMS.hall, inAny = (r, x, y, z) => x > r[0] && x < r[2] && z > r[1] && z < r[3] && y > r[4] && y < r[5];
  sewers = { kind: "sewers", name: "Les égouts", deep: true, x0: 55, z0: -46.5, w: 60, d: 83, h: 1, roofH: -1, side: "e", out: V(1, 0, 0), yaw: Math.PI / 2, door: V(STAIR.x1 + 1.6, 0, (STAIR.z0 + STAIR.z1) / 2), mid: V(STAIR.x1, 0, (STAIR.z0 + STAIR.z1) / 2), foot: [68.5, BAL, 34, Math.PI],
    stations: [], floorKind: "stone", litN: 0, dyn: [], lamps: [], blink: [], get closed() { return !SEW.has(at()); }, role: () => "ce que je laisse passer, sous le pré", tip: () => fiche("Les égouts", "Un escalier, à droite du château") };
  buildings.push(sewers);
  // the « postes »: the heap is the old one, moved down
  const o = { fit: false, line: "" }, hp = OUT_ST.sewer; outdoor.splice(outdoor.indexOf(hp), 1); sewers.stations.push(hp);
  Object.assign(hp, { b: sewers, cam: V(80.5, -9.4, 29.4), look: V(HEAP[0], -13, HEAP[1]), fit: false }); hp.marker.position.set(HEAP[0], -10.4, HEAP[1]); hp.marker.scale.setScalar(0.4); hp.my = -10.4;
  { const m = hp.hots[0], q = 2 * heapSize(DEC.ignored); m.scale.set(q, 2.6, q); m.position.set(HEAP[0], FL + 1.3, HEAP[1]); m.userData.hot.item.tip = heapTip; }
  st.store = station(sewers, "Les ballots par salon", V(105.4, -10.9, 11), V(114, -12.6, 11), { ...o, mark: V(113, -10.6, 11) });
  st.line = station(sewers, "Les derniers ignorés", V(66.4, -11.5, 22.6), V(66.65, -11.9, LINE.z), { ...o, mark: V(66.65, -9.5, LINE.z - 0.6), log: "tri" });
  st.level = station(sewers, "La part ignorée", V(95.3, -11.1, -36.8), V(95.1, -11.2, RACK.z), { ...o, mark: V(95.15, -7.5, -45) });
  SEATS.push({ x: 56.4, y: FL + 0.56, z: -1.2, yaw: Math.PI / 2, w: 3.6 }, { x: 75.95, y: 0.54, z: 20.2, yaw: 0, w: 3 }, { x: 75.95, y: 0.54, z: 28.9, yaw: Math.PI, w: 3 });
  tipBox(64.2, 0, 25.8, 3.6, 3.9, 4.4, () => fiche("Le tuyau du Tri", "Ce qu'il ignore descend par ici."));
  tipBox(HOLE[0], -0.2, HOLE[1], 5, 0.3, 5, () => fiche("La grille", "En dessous, le tas du jour.", "L'escalier est de l'autre côté du bord."));
  tipBox(101.2, FL + 1.3, 8.6, 0.8, 3.2, 0.7, () => fiche("Ignorer", "C'est ne pas répondre. Ce qui s'écrit dans un salon que j'écoute reste dans mes archives."));
  // the camera: one room of air per place (camera-rooms.js). The cistern first, it owns its four doorways
  const vault = [ROOMS.gallery[0] + 0.4, FL, ROOMS.gallery[1], ROOMS.gallery[2] - 0.4, -9.7, ROOMS.gallery[3]]; // the gallery under its ribs
  const gate = (s, r, along, depth, yard) => ({ s, a0: r[along], a1: r[along + 2], y1: r[5], depth, yard }), air = (r) => [r[0], r[4], r[1], r[2], r[5], r[3]], landing = [ROOMS.landing[0], BAL, STAIR.z0, STAIR.sky, -2.6, STAIR.z1], open = [STAIR.sky, BAL, STAIR.z0, STAIR.x1, 40, STAIR.z1];
  camRoom(sewers, { box: [hx0, FL, hz0, hx1, CEIL - 1.3, hz1], gates: [gate("s", ROOMS.pass, 0, 1.6, landing), gate("w", ROOMS.hideDoor, 1, 1, air(ROOMS.hide)), gate("e", ROOMS.storeDoor, 1, 1.4, air(ROOMS.store)), gate("n", ROOMS.galleryDoor, 0, 1.4, vault)], under: true, swing: "sewers", far: 12 });
  sewers.slabs = [[62, BAL - 0.6, 27, 80, BAL, 31]];
  const part = (name, box, gates = [], slabs = [], over = []) => camRoom({ name, slabs }, { box, gates, under: true, swing: "sewers", open: over });
  part("l'escalier des égouts, en bas", landing, [{ s: "e", a0: STAIR.z0, a1: STAIR.z1, y1: -2.4, depth: 0.3, yard: open }], [[66.4, -4.2, 32.6, 71, -2, 35.6], [71, -3.4, 32.6, 72.6, -2, 35.6]]);
  part("l'escalier des égouts", open, [{ s: "e", a0: STAIR.z0, a1: STAIR.z1, y1: 3.2, depth: 0.8 }], [], [[40, 1, 0, 140, 60, 80]]);
  part("la cachette", air(ROOMS.hide)); part("les ballots", air(ROOMS.store)); part("la galerie", vault, [gate("n", ROOMS.sluiceDoor, 0, 1.2, air(ROOMS.sluice))]); part("la vanne", air(ROOMS.sluice));
  SEW.veil = [62.3, WL, -3.75, 63.25, -4.6, 1.75]; // (the great fall, falls() in sewers-light.js)
  // for the look: where the stone is, and what lies on the water
  SEW.box = { x: 53, y: -17, z: -48, w: 64, h: 18, d: 86 }; SEW.mist = [[0.050, 0.046, 0.028], 0.5, WL]; SEW.root = root;
  SEW.sky = [(HOLE[0] + HOLE[2]) / 2, (HOLE[1] + HOLE[3]) / 2, (HOLE[2] - HOLE[0]) / 2, 0.9]; const airs = ["hall", "hide", "store", "gallery", "sluice", "landing"].map((k) => { const r = ROOMS[k]; return [[r[0], r[4], r[1]], [r[2], r[5], r[3]]]; });
  SEW.air = (p) => airs.find(([a, b]) => p.x > a[0] && p.x < b[0] && p.z > a[2] && p.z < b[2]) ?? airs[0];
  SEW.solid = (x, y, z) => y < 0 && !(stairAt(x, z) && y > stairY(x)) && !(x > HOLE[0] && x < HOLE[2] && z > HOLE[1] && z < HOLE[3] && y > CEIL) && !Object.values(ROOMS).some((r) => inAny(r, x, y, z));
}

export function init() {
  RL.scope = 0; try { sewerSolids(DEC.ignored); town = buildSquare(); add(town); place(); } finally { RL.scope = null; }
  sewerLights(sewers); root.add(waters()); add(root); SEW.live = true; SEW.land = () => V(66.5 + Math.random() * 5, WL, 21 + Math.random() * 3); SEW.heap = drawHeap2;
  critters.push({ tick });
}
function tick(dt) {
  const p = at(), below = SEW.has(p), d = Math.hypot(p.x - 77, p.z - 30); SEW.below = below;
  if (PARTS.length) { if (below) build(true); else if (d < NEAR_BUILD) return build(false); else return; }
  well.visible = below || d < NEAR_WELL; hall.visible = below || Math.hypot(p.x - HEAP[0], p.z - HEAP[1]) < NEAR_GRATE; rooms.visible = below;
  if (hall.visible) { beamTick(); waterTick(sheet); } if (below) { dataTick(); lifeTick(dt); }
}
