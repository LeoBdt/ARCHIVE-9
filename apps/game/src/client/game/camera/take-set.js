import { S, cam, nearSolids } from "../engine/three-setup.js";
import { MORE } from "../world/more-hook.js";
import { stairY } from "../world/sewers-plan.js";
import { cellAt } from "../world/worms-plan.js";
import { HOUSES, NAVE, TOWER, WASH, terrace } from "../world/sunken-plan.js";
import { buildings } from "../world/buildings.js";
import { OCC, camRoom } from "./camera.js";
import { roomOf } from "./camera-rooms.js";
import { ROOFS } from "./take-open.js";
import { WATER } from "./take-places.js";
import { VIEWS, view } from "./take-views.js";

/* ---------- the camera being tried: the views of the places that are ----------
   yaw is where the camera is, seen from you: 0 south, π/2 east, π north, -π/2 west. What a line may say is in take-views.js. */
const N = Math.PI, E = Math.PI / 2, W = -Math.PI / 2, FREE = 1e9;
const box = (x0, y0, z0, x1, y1, z1) => (p) => p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1 && p.z > z0 && p.z < z1;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (v, a, b, x, y) => x + (y - x) * clamp((v - a) / (b - a), 0, 1);
// a place on a line of points, by where you are: [[t, x, y, z], …], t rising
function rail(t, l, c) { let i = 1; while (i < l.length - 1 && t > l[i][0]) i++; const a = l[i - 1], b = l[i], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return c.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k); }
// the doorways of a room that its views already go through
const plain = (name, ...sides) => { const r = roomOf((camRoom.under ?? []).find((b) => b.name === name)); if (r) for (const g of r.gates) if (!sides.length || sides.includes(g.s)) g.plain = true; };
const gatesOf = (name) => { const b = (camRoom.under ?? []).find((q) => q.name === name); return b ? (roomOf(b)?.gates ?? []) : []; };
const has = (id) => MORE.lands.some((l) => l.id === id && l.built !== false);

export function places() {
  VIEWS.length = ROOFS.length = 0;
  /* --- the archives: the stair of the cellar, from its top --- */
  // (as steep as the flight, 38°: a step more, and it stays 1.5 m over the stairs)
  view({ id: "archives, stair", in: (p, on) => p.x > -44.6 && p.x < (on ? -31.5 : -32.2) && p.z > -21.9 && p.z < -18.5 && p.y > -9.5 && p.y < 0.5, yaw: W, pitch: 0.68, dist: 6, turn: 0.3, fixed: true, air: (p) => [-45.9, p.x > -38 ? -6.4 : -9, -21, -35.9, 7.8, -19.4] });
  /* --- the crypt: its stair goes down to the north, seen from its top --- */
  view({ id: "crypt, stair", in: box(12.4, -5.2, -33.6, 15.6, 0.4, -18.4), yaw: 0, pitch: 0.6, dist: 6.5, turn: 0.3, fixed: true, eye: (F, c) => { c.x = 14; c.y = Math.max(c.y, mix(c.z, -19.5, -18, -4, 3.5)); } });
  plain("le puits de la crypte");
  /* --- the sewers: the flight down from the meadow, from behind you; the hideout through its wide opening --- */
  const lid = (x) => (x < 71 ? -4.8 : x < 74 ? mix(x, 71, 74, -4.8, -3.2) : mix(x, 74.5, 77, -3.2, 9));
  // (from the open flight he goes under the vault's edge: the camera is below the line from his head to that edge before he is)
  const under = (F, x, y) => (F.x < 73.6 && x > 74.5 ? mix(F.x, 73.6, 71.4, y, Math.min(y, F.y + 0.4 + ((-3.8 - F.y) * (x - F.x)) / (74.5 - F.x))) : y);
  view({ id: "sewers, stair", in: box(69.8, -8.2, 32.4, 83.5, -0.2, 35.8), yaw: [E, W], pitch: 0.78, dist: 5.5, turn: 0.2, fixed: true, eye: (F, c) => { c.y = Math.max(under(F, c.x, Math.min(c.y, lid(c.x))), (c.x < 83.6 ? stairY(Math.max(70.5, c.x)) : 0) + 0.8); c.z = 34.1; } });
  plain("l'escalier des égouts, en bas"); plain("Les égouts", "w");
  for (const g of gatesOf("l'escalier des égouts")) g.fit = (e) => { if (e.x < 83.6) e.y = Math.max(Math.min(e.y, lid(e.x)), stairY(Math.max(70.5, e.x)) + 0.8); };
  // (the gallery and the flight along the south wall: from over the water, clear of the arches that carry them)
  view({ id: "sewers, flight", in: (p, on) => p.y < -5 && p.y > -14.5 && p.x > 62 && p.x < (on ? 92 : 91) && p.z > (on ? 27.6 : 28.2) && p.z < 31.1, yaw: -2.1, pitch: 0.42, dist: 8, turn: 0.6, air: [62.7, -13.2, 12, 101, -2.5, 27.4] });
  view({ id: "sewers, hideout", in: (p) => p.y < -9 && p.y > -15 && p.x > 55 && p.x < 62.6 && p.z > -6.6 && p.z < 4.6, yaw: E, pitch: 0.3, dist: 6.5, turn: 0.5, fixed: true, air: [57, -13.2, -5.9, 72, -10.1, 3.9] });
  /* --- the well: from the court while he falls, then from its room --- */
  const well = (camRoom.under ?? []).find((b) => b.name === "la chambre du puits"), low = well && roomOf(well)?.box[4];
  if (low != null) view({ id: "well, fall", in: (p) => p.y < -1 && p.y > low - 1.2 && Math.hypot(p.x, p.z - 12) < 1.6, yaw: "free", range: [0.5, 1.45], pitch: 0.5, dist: () => S.dist, fixed: true, stone: true, at: (p, F, c) => c.set(0, 1.5, 12) });
  /* --- the cave behind the fall, and its garden --- */
  view({ id: "cave, garden", in: (p) => p.y < 5 && p.x > -196 && p.x < -180 && p.z > -100 && p.z < -87.2, yaw: N / 4, pitch: 0.55, dist: 8, turn: 1.6, air: [-191.4, 1, -95.4, -180.7, 4.4, -84.8] },
    { id: "cave, mouth", in: (p, on) => p.y < 5 && p.x >= (on ? -173 : -172.6) && p.x < (on ? -169.2 : -169.8) && p.z > -88.2 && p.z < (on ? -76 : -76.5), yaw: E, pitch: 0.3, dist: 8, turn: 0.35, air: [-168, 0.8, -87.3, -156, 5, -73] },
    // (through the water right behind you: outside, it would hide you all the way in)
    { id: "cave", in: (p, on) => p.y < 5 && p.x > -188.2 && p.x < (on ? -172.6 : -173) && p.z > -88.2 && p.z < -79.8, yaw: E, pitch: 0.35, dist: 7, turn: 0.35, air: (p) => [-187.3, 0.8, -87.3, Math.max(-172.8, p.x + 3.4), 4.4, -80.7] });
  view({ id: "archives, foot", in: (p, on) => p.y < -6.5 && p.x > (on ? -38 : -37.2) && p.x < (on ? -28.5 : -29.5) && p.z > (on ? -29 : -28) && p.z <= -21.9, yaw: (p) => mix(p.x, -33.5, -36.5, 0, 1.3), pitch: 0.35, dist: 6.5, turn: 0.5, air: [-34, -7.6, -40, -24, -3.4, -19.4] });
  for (const g of gatesOf("l'observatoire")) g.depth = 3.5; // as thick as it is drawn
  for (const g of gatesOf("la cale")) g.fit = (e) => { e.x = Math.min(e.x, -153.4); }; // the post on its right
  for (const e of [...OCC.big, ...[...OCC.grid.values()].flat()]) if (e.q[0] === -172 && e.q[4] === 27 && e.q[3] - e.q[0] < 1) WATER.add(e.q);
  /* --- the keep: the foot of the stair, behind the throne: from in front of it --- */
  if (buildings.some((b) => b.name === "Le donjon")) view({ id: "keep, stair foot", in: (p, on) => p.y > -0.5 && p.y < (on ? 2.4 : 2) && p.x > (on ? 2.8 : 3.3) && p.x < 10.2 && p.z > -39.6 && p.z < (on ? -32.8 : -33.3), yaw: -0.5, pitch: 0.5, dist: 9, turn: 1 },
    { id: "keep, stair", in: (p, on) => p.y > 0.3 && p.y < 7.95 && p.x > 8 && p.x < 10.2 && p.z > -39.6 && p.z < (on ? -28 : -28.3), yaw: W, pitch: 0.3, dist: 8, turn: 0.4, air: [3.6, 1.2, -35, 9, 14, -31.9] });
  if (has("labyrinthe")) maze(); if (has("grand-arbre")) tree(); if (has("epave")) wreck();
  if (has("vers-luisants")) worms(); if (has("telepherique")) cable(); if (has("village-englouti")) village();
}

/* --- the maze: from above, so that you read it (69 degrees: lower, its hedges hide you twice as long); its court under the hut from the height between the hedges (3.2) and the floor (4.8); the hut from the west --- */
function maze() {
  const over = { yaw: [0, E, N, W], turn: FREE, pitch: 1.2, dist: 17, fov: 50 }, court = (p) => p.x > -66.4 && p.x < -58.4 && p.z > 202 && p.z < 209.6;
  view({ id: "maze, hut", in: (p) => p.y > 4.6 && p.x > -66.5 && p.x < -57.5 && p.z > 201.8 && p.z < 211.9, yaw: W, turn: FREE, pitch: 0.12, dist: 8 },
    { id: "maze, hut stair", in: (p, on) => p.x > -66.4 && p.x < -58 && p.z >= (on ? 209.2 : 209.6) && p.z < 213.6, yaw: W, turn: 0.2, pitch: 0.4, dist: 7, fixed: true, w: 7, eye: (F, c) => { const k = Math.max(clamp((F.x + 64.4) / 1.6, 0, 1), clamp((F.y - 2.2) / 1.6, 0, 1)); c.set(-67.4 - 2.6 * k, Math.max(3.95, F.y + 1.1) + 3 * (1 - k), 211.6); } },
    { id: "maze, court", in: (p) => p.y < 2 && court(p), yaw: W, turn: 0.5, pitch: 0.45, dist: 5, fixed: true, air: (p) => { const k = p.z > 206.9 && p.z < 209.6 ? clamp(-62 - p.x, 0, 2.5) / 2.5 : 0; const up = 2.8 * clamp(2 * k - 1, 0, 1); return [-64.4 - 6 * k, 3.8 + up, 203.7 + 4 * k, -59.6, 3.92 + up, 209.1 - 0.9 * k]; } },
    { id: "maze, porch", in: (p) => p.y < 2 && p.x > -70.2 && p.x <= -66.4 && p.z > 206.2 && p.z < 209.8, yaw: W, turn: 0.5, pitch: 0.5, dist: 6, fixed: true },
    { id: "maze", in: (p, on) => p.y < 2.4 && p.x > -82.5 && p.x < (on ? -41 : -42.5) && p.z > 193.5 && p.z < 222.5, ...over });
}

/* --- the great tree: the stair winds round a void, the camera stands across it and turns as you climb; then the boughs --- */
function tree() {
  const X = 131, Z = 18; plain("le grand arbre", "n"); plain("la cabane");
  for (const g of gatesOf("le grand arbre")) if (!g.plain) g.depth = 5; // with its porch of roots
  view({ id: "tree, top door", in: box(129.3, 20.7, 7.6, 132.8, 26, 15.5), yaw: 0, turn: [0, 0.35], pitch: 0.3, dist: 6, eye: (F, c) => rail(-F.z, [[-15.5, 133.8, 23.1, 18.4], [-13, 133.5, 23.1, 16.6], [-11, 131.6, 23.1, 14.9], [-7.5, 131, 23, 11.4]], c) },
    // (the cabin's wide door shows all of it: from the doorstep, and nearer as you step aside)
    { id: "tree, hut", in: (p, on) => p.y > 20 && p.y < 25 && p.x > 113.3 && p.x < 118.9 && p.z > (on ? 12.2 : 12.7) && p.z < 19.2, yaw: N, turn: 0.25, pitch: 0.15, dist: 4.5, fixed: true, eye: (F, c) => { const x = F.x - 116.4; c.set(116.4 + x * 0.15, 23.15, Math.min(13.1, F.z - Math.sqrt(Math.max(4, 20 - x * x)))); } },
    { id: "tree, stair", in: (p, on) => p.y > (on ? 0.5 : 1.1) && p.y < 21.3 && Math.hypot(p.x - X, p.z - Z) < 5.6, yaw: 0, turn: 0.3, pitch: 0.2, dist: 7, orbit: true, eye: (F, c) => { const a = Math.atan2(F.z - Z, F.x - X) + mix(F.y, 14.5, 18, N - 0.5, 1.9); c.set(X + Math.cos(a) * 4, Math.min(F.y + 1.7, 23.1), Z + Math.sin(a) * 4); } },
    { id: "tree, balcony", in: box(105, 20, 11.5, 113.3, 26, 21), yaw: -2.6, turn: [-0.5, 1.1], pitch: 0.3, dist: 9 },
    { id: "tree, boughs", in: (p) => p.y > 18 && p.x > 108 && p.x < 148 && p.z > -4 && p.z < 12.4, yaw: (p) => (p.x > 131.5 ? 0.2 : p.x > 122 ? mix(p.x, 130.5, 125, 0.25, E) : mix(p.x, 121, 116.5, E, 2.7)), turn: 1, pitch: (p) => mix(p.x, 126, 130, 0.45, 0.12), dist: (p) => mix(p.x, 126, 130, 7, 5), orbit: true });
}

/* --- the wreck: the hold from its south-west corner, the stair from behind, the whole deck from the south: the sail is then never in between --- */
function wreck() {
  const x = (u) => -163 + u, Z = -21.5; plain("la cabine");
  view({ id: "wreck, cabin", in: (p, on) => p.y > 3.5 && p.y < 6.5 && p.x > x(0) && (p.x < x(5.9) || (p.x < x(on ? 7.8 : 7.4) && Math.abs(p.z - Z) < (on ? 1.4 : 1.1))) && Math.abs(p.z - Z) < 3, yaw: E, turn: [-0.06, 0.12], pitch: 0.15, dist: 4.5, fixed: true, eye: (F, c) => rail(F.x, [[x(3), x(7.3), 6, Z + clamp((F.z - Z) * 0.2, -0.4, 0.4)], [x(5), x(8), 6.1, Z + 0.5], [x(6.8), x(11), 6.6, Z + 1.3]], c) },
    { id: "wreck, hold stair", in: (p) => p.y > 0.55 && p.y < 4.3 && p.x > x(11) && p.x < x(17) && Math.abs(p.z - Z) < 0.85, yaw: W, turn: 0.2, pitch: 0.4, dist: 4, fixed: true, eye: (F, c) => rail(F.x, [[x(11.2), x(8.2), 2.9, Z + 0.6], [x(13), x(9.4), 3, Z], [x(14.7), x(11.4), 3.35, Z], [x(16), x(13.4), 4.7, Z], [x(17), x(13.8), 6.2, Z]], c) },
    { id: "wreck, hold", in: box(x(6.2), -0.5, Z - 3.1, x(19.8), 3, Z + 3.1), yaw: W, turn: 0.25, pitch: 0.3, dist: 6, fixed: true, eye: (F, c) => c.set(x(6.95), 3, Z + 2.3) },
    { id: "wreck, mast", in: (p) => p.y > 9.5 && Math.abs(p.x - x(9.2)) < 3 && Math.abs(p.z - Z) < 3, yaw: 0, turn: FREE, pitch: 0.35, dist: 13 },
    { id: "wreck, deck", in: (p) => p.y > 2.9 && p.y < 9.6 && p.x > x(-0.5) && p.x < x(21) && Math.abs(p.z - Z) < 5.2, yaw: 0, turn: 0.9, pitch: 0.5, dist: 11 });
}

// a room that its place did not declare: a box of air, its doorways
const room = (name, box, gates = [], more = {}) => camRoom({ name }, { box, gates, under: true, ...more });
/* a bent passage: the camera keeps to its middle line, `back` metres from you on it, on the side it was when you came in. Its line goes on into the rooms at both
   ends, so that it has somewhere to stand. inside(p, now): as a view's `in`. At 7 m the corner of a passage 4 m wide never hides you on its middle line, and it
   turns by 130 degrees a second there, at a walk; nearer it turns faster, further the rock comes in between */
function trail(id, pts, inside, back = 7) {
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // how far along it: each length counts by how near it is, so that a corner is turned without a step
  const along = (x, z) => { let s = 0, n = 0; for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], l = at[i] - at[i - 1], dx = (pts[i][0] - a) / l, dz = (pts[i][1] - b) / l, t = clamp((x - a) * dx + (z - b) * dz, 0, l), w = 1 / (0.05 + Math.hypot(a + dx * t - x, b + dz * t - z)) ** 4; s += w * (at[i - 1] + t); n += w; } return s / n; };
  const line = pts.map(([x, z], i) => [at[i], x, 0, z]); let way = 1, last = null;
  view({ id, yaw: 0, turn: 0.2, pitch: 0.2, dist: back, fixed: true,
    in: (p, on) => { if (!inside(p, on)) { last = null; return false; } const s = along(p.x, p.z); if (!on) { const c = s - along(cam.position.x, cam.position.z); way = Math.abs(c) > 1.5 ? Math.sign(c) : s < (last ?? s) ? -1 : 1; } last = s; return true; },
    eye: (F, c) => { rail(along(F.x, F.z) - way * back, line, c); c.y = F.y + 1.3; } });
}

/* --- the glow-worms: a gallery seen along its length, two bent passages from behind you, three rooms from the side you came in by --- */
function worms() {
  const north = [cellAt(-218, 26) ? -220 : -216, 0, 16, -204, 5.6, 28], south = [-216, 0, 52, -204, 5.6, 64]; // (5.6: under what hangs from their roofs; the nook of the lamp, once it is dug)
  const air = (x, y, z, m) => [[-m, -m], [m, -m], [-m, m], [m, m]].every(([a, b]) => cellAt(x + a, z + b)); // what is dug, and no more than its box
  room("vers luisants, entrée", [-200, 0, 32, -184, 5, 48], [{ s: "e", a0: 36.6, a1: 43.6, y1: 4.9, depth: 1.6 }], { air });
  // (11 m: the camera stays at the wall, and sees all of them)
  room("vers luisants, nord", north, [], { dist: 11, air, side: E }); room("vers luisants, sud", south, [], { dist: 11, side: E });
  room("vers luisants, grande salle", [-224, 0, 32, -204, 7.5, 48], [{ s: "n", a0: -212, a1: -208, y1: 5, depth: 4, yard: north }, { s: "s", a0: -216, a1: -212, y1: 5, depth: 4, yard: south }]);
  const bend = (lo, hi, side) => (p, on) => { const z = side > 0 ? p.z : 80 - p.z; if (p.y > 5 || p.x > -191.8 || z < 19.5) return false; if (p.x > -200.1) return z < (on ? 44.2 : 36); return z < 28.3 && (p.x > -204 || (z > 23.5 && p.x > (on ? lo : hi))); }; // (the south is the north turned over at z 40)
  trail("worms, north bend", [[-198, 46], [-198, 26], [-214, 26]], bend(-209.5, -206, 1)); trail("worms, south bend", [[-198, 34], [-198, 54], [-214, 54]], bend(-209.5, -206, -1));
  // (the miner's nook: his lamp over your shoulder, under the beam's side)
  if (north[0] === -220) view({ id: "worms, nook", in: (p, on) => p.y < 5 && p.x > -220 && p.x < (on ? -213.7 : -214.2) && p.z > (on ? 24.4 : 24.8) && p.z < 28.2, yaw: E, turn: 0.25, pitch: 0.45, dist: 5, fixed: true, at: (p, F, c) => c.set((F.x - 218.3) / 2, 1.3, (F.z + 26.5) / 2), eye: (F, c) => c.set(-212.4, 4.2, 26.8) });
  view({ id: "worms, gallery", in: (p, on) => p.y < 5 && p.x > -200 && p.x < (on ? -183.6 : -184.4) && p.z > 35.9 && p.z < 44.1, yaw: [E, W], turn: 0.5, pitch: 0.3, dist: 10, air: [-199.2, 1, 36.9, -184.8, 4.2, 43.1] });
}

/* --- the cable car: the wheel's hall from its stairs, under the beam; the levers from over your shoulder; the terrace at the top from over the void --- */
function cable() {
  ROOFS.push([112.7, 0, 163.7, 119, 8.4, 172.3]);
  view({ id: "cable, hall", in: (p, on) => p.y > (on ? 0.2 : 0.5) && p.y < 6.6 && p.x > 112.6 && p.x < 121.3 && p.z > (on ? 158.6 : 159.4) && p.z < 172.3, yaw: N, turn: 0.7, pitch: (p) => mix(p.z, 160, 165, 0.42, 0.16), dist: 9 },
    // (27 degrees: over your head the lamps are still under the edge of their roof. To one side, for the lever; less at the last one, where a lantern stands)
    { id: "cable, levers", in: (p, on) => p.y > 21.5 && p.y < 25 && p.x > 188 && p.x < 196 && p.z > 163.8 && p.z < (on ? 168.6 : 167.4), yaw: (p) => mix(p.x, 192.3, 193.5, 0.4, -0.05), turn: 0.35, pitch: 0.46, dist: 6.8, fixed: true },
    { id: "cable, terrace", in: (p, on) => p.y > 29 && p.y < 33.5 && p.x > (on ? 220 : 221) && p.x < 236 && p.z > 156 && p.z < 180, yaw: W, turn: 1.1, pitch: 0.42, dist: 15, air: [196, 31.2, 157, 235.2, 46, 179] });
}

/* --- the drowned village: in the open as elsewhere, over its roofs and the pines of its rim; the dam's flights and its tunnel, the clockmaker's, the foot of the tower --- */
function village() {
  // a roof in two steps, its ridge along x or z
  const roof = ([x0, z0, x1, z1], y, h, rise, x) => { const s = (x ? z1 - z0 : x1 - x0) / 4; ROOFS.push([x0, y, z0, x1, h + rise / 2, z1], x ? [x0, y, z0 + s, x1, h + rise, z1 - s] : [x0 + s, y, z0, x1 - s, h + rise, z1]); };
  for (const h of HOUSES) { const y = terrace(h[0]); roof(h, y, y + h[4], h[5], h[6] === "x"); } roof(NAVE, 0, 4.6, 2.3, false); roof(WASH, 4.7, 4.8, 1.5, true); ROOFS.push([TOWER.x - TOWER.r, 0, TOWER.z - TOWER.r, TOWER.x + TOWER.r, TOWER.top + 1, TOWER.z + TOWER.r]);
  // the pines over the upper terrace, by squares of 4 m: what stands on the rim, 10 m high
  { const rim = new Map(), seen = new Set([...OCC.big, ...[...OCC.grid.values()].flat()].map((e) => e.q)); for (const q of seen) { const x = (q[0] + q[3]) / 2, z = (q[2] + q[5]) / 2; if (x < 220.5 || x > 234 || z < 34 || z > 94 || q[4] < 12 || q[3] - q[0] > 8 || q[5] - q[2] > 8) continue; const k = Math.floor(x / 4) * 1000 + Math.floor(z / 4), r = rim.get(k); if (!r) rim.set(k, [q[0], 0, q[2], q[3], q[4], q[5]]); else for (let i = 0; i < 3; i++) { if (i !== 1) r[i] = Math.min(r[i], q[i]); r[i + 3] = Math.max(r[i + 3], q[i + 3]); } } ROOFS.push(...rim.values()); }
  // the way through the dam: a doorway between two places in the open
  // (a door that is shut is no doorway: what bars it is there, from its sill)
  const barred = (x, y, z) => () => nearSolids(x, z).some((q) => q[1] === y && q[0] < x && q[3] > x && q[2] < z && q[5] > z && q[4] > y + 2 && q[3] - q[0] < 2 && q[5] - q[2] < 3);
  room("le barrage", [180, 0, 77.4, 198, 9, 83.3], [{ s: "w", a0: 80.6, a1: 82.4, y1: 3, depth: 4, shut: barred(176.5, 0, 81.5) }], { holds: () => false });
  room("l'horloger", [198.85, 2.16, 71.3, 204.15, 4.95, 76.7], [{ s: "n", a0: 200.3, a1: 201.8, y1: 4.3, depth: 0.3, beside: true, shut: barred(201, 2, 71.1) }]);
  view({ id: "dam, inner flight", in: (p, on) => p.y > 0.4 && p.y < 8.5 && p.x > (on ? 179.9 : 180.1) && p.x < 182.3 && p.z > 56.2 && p.z < 74.3, yaw: [E, 0], turn: 1, pitch: (p) => mix(p.y, 1.5, 5, 0.55, 0.35), dist: 13, w: 3.4 }, // (at its foot, over the house across; from in front or from its foot, the nearer: never half a turn)
    { id: "dam, outer flight", in: (p, on) => p.y > 0.4 && p.y < 8.5 && p.x > 173.7 && p.x < (on ? 176.1 : 175.9) && p.z > 56.2 && p.z < 74.3, yaw: [W, 0], turn: 1, pitch: 0.35, dist: 13, w: 3.4 },
    // (one place, on its west wall, clear of the open leaf and of the lantern: all of the room, and the box. It looks between you and the middle)
    { id: "clockmaker", in: box(198.7, 1.9, 71.2, 204.3, 5, 76.8), yaw: W, turn: 0.15, pitch: 0.4, dist: 4, fov: 66, fixed: true, at: (p, F, c) => c.set((F.x + 201.2) / 2, 3.2, (F.z + 74.6) / 2), eye: (F, c) => c.set(199.2, 4.65, 73.1) },
    // (between the dam and the church: along that lane)
    { id: "bell tower, foot", in: (p, on) => p.y < 4.5 && p.x > 180 && p.x < 185.9 && p.z > 40 && p.z < (on ? 56 : 55), yaw: 0, turn: 0.4, pitch: 0.5, dist: 11, air: [182.5, 1, 41, 184.6, 14, 66] });
}
