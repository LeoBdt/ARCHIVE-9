import { SEW } from "./sewers-hook.js";
import { T, V, fr, pick, rng, usd } from "../engine/boot.js";
import { onLawn } from "./court.js";
import { CH, DEC, DOSSIERS, PRIVATE, SERVER } from "../data/server-data.js";
import { GRID, HIT, S, UNIT, Vox, add, h2, mesh, nearSolids, sh, simT, solid, solids, stone, vnoise } from "../engine/three-setup.js";
import { caller } from "../sound/animals.js";
import { bloom, planted, sunflower, waterLily } from "./flowers.js";
import { fleurLaid, fleurMark } from "./flower-ground.js";
import { g4In } from "../engine/grain-named.js";
import { SEATS } from "../actors/seats-list.js";
import { SURF } from "../engine/surfaces.js";
import { g4BarnRoof, g4Crystal, g4Pumpkin, g4Sheep } from "./built-details.js";
import { natArrival, natOff, natOn } from "../engine/surfaces-nature.js";
import { lavField } from "./lavender.js";
import { feed } from "../engine/labels.js";
import { ROADS, ROAD_X, inTownClear } from "./town.js";
import { plainAt, RL, reliefLift } from "./relief.js";
import { APPLE, AUTUMN, BLOSSOM, BROOK, DARKPINE, KEEP, MX, MZ, POND, WILLOW, banner, barrel, biome, birch, bush, crate, dead, deco, fence, flora, inWater, nearSewer, oak, onBrook, onTrail, pine } from "./land.js";
import { Fiche, fiche, partLine } from "../ui/info-sheet.js";
import { SPR } from "../actors/units.js";
import { brazierAt, flameAt, torchAt } from "./flames.js";
import { buildings, flag, hot, station } from "./buildings.js";
import { OUT_ST, fireAt, fires, torches } from "./castle.js";
import { removed } from "./graveyard.js";
import { player } from "../actors/people.js";
import { PROGRESS, saveProgress, secretId, zoneSettled } from "./places.js";
import { secretShow } from "../ui/banners.js";
import { surfaceAt } from "../actors/physics.js";
import { landSays } from "./more-hook.js";
import { html } from "../../ui/html.ts";

/* ---------- the land around: the south pass, the belvedere, the waterfall and its cave, the graveyard, the mill, the farm, the standing stones ---------- */
// far: what you never bump into (too high or too thin); nightOnly: what only shows at night; critters: the small lives, one tick each
export let far;
export const nightOnly = [];
// what hangs in the air (ropes, cabins): the map makes a column of all it sees from above, so it leaves these out
export const aloft = [];
export const critters = [];
const tipCap = (f) => (f instanceof Fiche ? html`<span class=k>${f.t}</span>${f.body.map((x, i) => [i ? " · " : " : ", partLine(x)])}` : f);
// a thing outdoors that answers the mouse: a line when you point at it, the same line at the bottom when you click it
export function tipBox(x, y, z, w, h, d, tip) { if (RL.g) y += reliefLift(x + w / 2, y, z + d / 2, w, d); const g = new T.Group(); g.position.set(x + w / 2, y + h / 2, z + d / 2); const m = new T.Mesh(UNIT, HIT); m.scale.set(w, h, d); m.userData.thing = g; g.add(m); g.userData = { tip, cap: () => tipCap(tip()) }; return add(g); }
// the south pass: the road leaves the kingdom through a gate in the mountains, new members come in by its wicket
// GATE: the opening between the two towers (its wooden leaves are in 88-arrival.js: they open when you arrive), zero = the zero stone's z
export const GATE = { x: -5, z: 206.6, w: 10, h: 5.6, d: 0.3, zero: 195.4 };
// PASS: the gatehouse and what stands outside it. tower, lintel, wall: heights; cx, px, plinth, z0: the stone heads (their middle, a pixel, their
// foot, their back); braz: where the braziers of the way stand (z); port: the portcullis's z
export const PASS = { tower: 20, lintel: 12, wall: 17, cx: 15.25, px: 0.75, plinth: 6, z0: 213.2, braz: [226, 238, 250, 262, 274], port: 211.4 };
// the waterfall in the west: a pond at its foot, a brook down to the lake, a cave behind the falling water (the path slips in by the south end of the curtain)
export let FALL;
// the windmill by the wheat, lavender in rows
export let sails;
// the lake: an islet with a willow and a bottle washed ashore, a boat at the jetty, three ducks
export let boat;
// things to find (one more in 46-dovecote.js): each one tells a line of the server's own history. What you found stays found on this browser
export let SECRETS;
export let carnet = null;
// a secret is not found by walking over it: standing on one, the bottom line offers a key, and the key reveals it (decided 25/12; keyboard only
// for now). Same conditions as before: you are yourself, on foot, somewhere settled, and no cutscene holds the screen
export const secretNear = () => (S.tp || S.st || S.follow || S.intro || !zoneSettled() ? null : SECRETS.find((s) => !s.found && player.position.distanceTo(s.at) < s.r) ?? null);
export function found(s) {
  s.found = true;
  const n = SECRETS.filter((x) => x.found).length;
  PROGRESS.secrets[secretId(s)] ??= new Date().toISOString(); saveProgress();
  secretShow(s, n); // 76-banners.js: its announcement takes its turn (74-queue.js: its sound with it), then the finale after the last one
  feed(`Secret trouvé : ${s.name}`);
}
/* a tuft of reeds, no higher than your chest or so: narrow blades that bend at the tip and, on a shore, two or three cattails. Everything in it
   comes from its place, so that it draws nothing from scatter()'s own numbers */
function reeds(v, x, z, h, tails) {
  const q = (i, k) => h2(x * 7.3 + i * 3.1, z * 5.9 + k * 1.7), greens = ["#6f8a3a", "#5d7a33", "#86a04a"];
  for (let i = 0; i < 6; i++) { // a blade: up, up, over
    const a = i * 1.05 + q(i, 1) * 0.8, r0 = 0.04 + q(i, 2) * 0.1, H = h * (0.55 + q(i, 3) * 0.35), lean = 0.05 + q(i, 4) * 0.07, c = Math.cos(a), s = Math.sin(a), g = greens[i % 3];
    for (const [t, y0, y1, w] of [[0, 0, 0.45, 0.055], [0.3, 0.43, 0.76, 0.045], [0.62, 0.74, 0.92, 0.04], [0.92, 0.9, 1, 0.035]]) v.box(x + c * (r0 + lean * t) - w / 2, H * y0, z + s * (r0 + lean * t) - w / 2, w, H * (y1 - y0), w, y0 ? g : sh(g, 0.8), false, 55);
  }
  for (let i = 0; i < tails; i++) { // a cattail: the stalk, the brown head in two tones, its dry point
    const a = i * 2.3 + q(i, 7) * 1.2, r = 0.05 + q(i, 8) * 0.12, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, H = h * (0.82 + q(i, 9) * 0.18), d = 0.085, e = 0.24 + q(i, 5) * 0.06;
    v.box(px - 0.02, 0, pz - 0.02, 0.04, H, 0.04, "#7d9440", false, 51).box(px - d / 2, H, pz - d / 2, d, e * 0.4, d, "#4a2f18").box(px - d / 2, H + e * 0.4, pz - d / 2, d, e * 0.6, d, "#6b4527").box(px - 0.014, H + e, pz - 0.014, 0.028, 0.1, 0.028, "#b39a5c", false, 55);
  }
}
// nature goes in last, where nothing else stands: on grass, off the roads, the trails and the water, clear of every collision box
export function* scatter() {
  SURF.auto = false; // nature: no built surface (12-surfaces.js)
  const r = rng(11), FL = ["red", "gold", "white", "violet"];
  natOn("scatter");
  // where an outing stands (outings.js) the dice are thrown all the same, so that nothing else moves, and what they give is thrown away
  const waste = new Vox(true), gone = []; waste.waste = true; waste.box = function (...a) { const n = solids.length; Vox.prototype.box.apply(this, a); gone.push(...solids.slice(n)); return this; };
  const D = (x, z) => (landSays("felled", x, z) ? waste : deco), L = (x, z) => (landSays("felled", x, z) ? waste : flora);
  const clearOf = (x, z, m) => { for (const [dx, dz] of [[0, 0], [-m, -m], [m, -m], [-m, m], [m, m]]) for (const q of nearSolids(x + dx, z + dz)) if (q[1] < 2 && x + m > q[0] && x - m < q[3] && z + m > q[2] && z - m < q[5]) return false; return true; };
  // (the castle's lawns have their own grass, below: drawn from here, it would move everything else)
  const wild = (x, z, m) => !landSays("taken", x, z) && plainAt(x, z) && !onLawn(x, z) && surfaceAt({ x, y: 0, z }) === "grass" && !buildings.some((b) => x > b.x0 - m && x < b.x0 + b.w + m && z > b.z0 - m && z < b.z0 + b.d + m) && !onTrail(x, z, m) && !onBrook(x, z, m) && !KEEP.some(([a, b, c, d]) => x > a - m && x < c + m && z > b - m && z < d + m) && clearOf(x, z, m);
  const treeOk = (x, z) => wild(x, z, 2.4) && !(Math.abs(x) < MX + 6 && Math.abs(z) < MZ + 6) && !(Math.abs(x) < 9 && z > 50) && !ROADS.some((rz) => Math.abs(z - rz) < 20 && x > ROAD_X[rz][0] - 8 && x < ROAD_X[rz][1] + 4) && !inTownClear(x, z) && !nearSewer(x, z);
  // willows by the water, then what the land grows: oaks and pines, maples in the east, dark pines in the north-east, blossom and birches in the west, apple trees in the south
  // under a crown the ground is darker, with what the tree drops: three flat patches, two triangles each
  const shade = (x, z) => { const c = ["#2f5a2a", "#6b5a26", "#1f3f28", "#3a6e3a", "#3f6a2e"][biome(x, z)]; for (let k = 0; k < 3; k++) { const w = 2 + r() * 1.8, d = 2 + r() * 1.8, a = x - w / 2 + (r() - 0.5) * 1.6, b = z - d / 2 + (r() - 0.5) * 1.6; L(x, z).top(a, 0.012 + k * 0.004, b, w, d, sh(c, 0.94 + k * 0.06)); } };
  const tree = (x, z) => { shade(x, z); const b = biome(x, z), n = vnoise(x / 40, z / 40); if ([[5, 0], [-5, 0], [0, 5], [0, -5]].some(([a, c]) => inWater(x + a, z + c))) oak(x, z, r, D(x, z), WILLOW); else if (b === 1) oak(x, z, r, D(x, z), pick(AUTUMN, r)); else if (b === 2) (r() < 0.12 ? dead : pine)(x, z, r, D(x, z), DARKPINE); else if (b === 3) { if (n > 0.5) oak(x, z, r, D(x, z), BLOSSOM); else birch(x, z, r, D(x, z)); } else if (b === 4) oak(x, z, r, D(x, z), APPLE); else (n > 0.5 ? pine : oak)(x, z, r, D(x, z)); };
  // woods and clearings: trees gather where a slow noise says so
  for (let i = 0; i < 1500; i++, yield) { const x = (r() - 0.5) * 420, z = (r() - 0.5) * 420; if (vnoise(x / 55 + 3, z / 55 + 8) > 0.4 && treeOk(x, z) && (biome(x, z) !== 4 || r() < 0.5)) tree(x, z); }
  for (let i = 0; i < 260; i++, yield) { const x = 20 + r() * 190, z = -70 - r() * 140; if (biome(x, z) === 2 && treeOk(x, z)) tree(x, z); }
  for (let i = 0; i < 420; i++, yield) {
    const x = (r() - 0.5) * 400, z = (r() - 0.5) * 400; if (!wild(x, z, 1.3)) continue; const b = biome(x, z);
    if (r() < 0.55) bush(x, z, 0.7 + r() * 0.6, D(x, z), b === 1 ? pick(["#c8622a", "#b3402a", "#d9a53a"], r) : b === 3 && r() < 0.5 ? "#e58fb1" : b === 2 ? "#23502c" : "#2f6b34");
    else { const w = 0.9 + r(), hh = 0.5 + r() * 0.5, dd = 0.8 + r(); D(x, z).box(x, 0, z, w, hh, dd, r() < 0.5 ? "#7d7d8c" : "#6b6b75"); if (b === 2 || r() < 0.3) L(x, z).top(x + 0.1, hh + 0.01, z + 0.1, w * 0.5, dd * 0.6, "#4a7f3e"); }
  }
  // flowers in patches: what grows depends on where you are (fallen leaves in the east, mushrooms under the dark pines, blossom in the west, sunflowers in the south)
  for (let i = 0; i < 300; i++, yield) {
    const cx = (r() - 0.5) * 380, cz = (r() - 0.5) * 380; if (!wild(cx, cz, 0.3)) continue; const b = biome(cx, cz), c = pick(FL, r);
    for (let k = 0; k < 7; k++) {
      const x = cx + (r() - 0.5) * 5, z = cz + (r() - 0.5) * 5; if (!wild(x, z, 0.3)) continue;
      const f = L(x, z); if (f === flora) fleurMark(x + 0.05, z + 0.05, flora); // laid as ever; taken away afterwards if it stands on hard ground (10-zz-fleurs.js)
      if (b === 1) f.top(x, 0.03, z, 0.34, 0.3, pick(["#e0913a", "#d9652f", "#edd05a", "#b3402a"], r));
      else if (b === 2) f.box(x, 0, z, 0.12, 0.22, 0.12, "#e9e4d6", false, 55).box(x - 0.12, 0.22, z - 0.12, 0.36, 0.16, 0.36, "#b3202f").box(x - 0.02, 0.38, z - 0.02, 0.1, 0.03, 0.1, "#f3f0e7", false, 55);
      else if (b === 4 && k < 3) sunflower(f, x + 0.05, z + 0.05);
      else bloom(f, x + 0.05, z + 0.05, b === 3 ? pick(["pink", "pink", "white"], r) : c);
      if (f === flora) fleurLaid(flora);
    }
  }
  for (let i = 0; i < 1100; i++, yield) { const x = (r() - 0.5) * 340, z = (r() - 0.5) * 340; if (!wild(x, z, 0.2)) continue; const b = biome(x, z); L(x, z).box(x, 0, z, b === 2 ? 0.3 : 0.14, 0.3 + r() * 0.3, 0.14, b === 1 ? "#a89a3c" : b === 2 ? "#3d6e3a" : b === 3 ? "#6fb35a" : "#5b9a4c", false, 55); }
  // tufts by the handful: thicker grass where a slow noise says so, so a meadow has clearings and rough patches
  for (let i = 0; i < 520; i++, yield) {
    const cx = (r() - 0.5) * 360, cz = (r() - 0.5) * 360; if (vnoise(cx / 24 + 2, cz / 24 + 6) < 0.5 || !wild(cx, cz, 0.3)) continue; const b = biome(cx, cz), c = ["#4f8f45", "#93883a", "#376a3a", "#62a653", "#6b9a42"][b];
    for (let k = 0; k < 5; k++) { const x = cx + (r() - 0.5) * 3.4, z = cz + (r() - 0.5) * 3.4; if (wild(x, z, 0.2)) L(x, z).box(x, 0, z, 0.12, 0.2 + r() * 0.26, 0.12, r() < 0.5 ? c : sh(c, 1.12), false, 55); }
  }
  // reeds on the shores, lily pads on the water, reeds and pebbles along the brook
  for (const [cx, cz, rx, rz, n] of [[-122, -18, 24, 17, 70], [POND[0], POND[1], POND[2], POND[3], 34]]) {
    for (let i = 0; i < n; i++, yield) { const a = r() * 6.283, x = cx + Math.cos(a) * (rx + 1.2), z = cz + Math.sin(a) * (rz + 1.2); if (!wild(x, z, 0.2)) continue; const h = 0.85 + r() * 0.35 + r() * 0.15; reeds(L(x, z), x, z, h, 1 + Math.floor(h2(z, x) * 3)); }
    for (let i = 0; i < n / 3; i++, yield) { const a = r() * 6.283, d = 0.3 + r() * 0.55, x = cx + Math.cos(a) * rx * d, z = cz + Math.sin(a) * rz * d; if (Math.hypot(x + 126, z + 18) < 5 || (x > -112 && z > -20 && z < -12)) continue; flora.top(x, -0.47, z, 0.9, 0.8, "#3f8a4a"); if (r() < 0.35) waterLily(flora, x + 0.45, -0.47, z + 0.4); }
  }
  for (let i = 0; i < 46; i++, yield) { const t = r() * (BROOK.length - 1) * 0.999, k = Math.floor(t), f = t - k, s = r() < 0.5 ? -1 : 1, x = BROOK[k][0] + (BROOK[k + 1][0] - BROOK[k][0]) * f + s * 2.6, z = BROOK[k][1] + (BROOK[k + 1][1] - BROOK[k][1]) * f; if (!plainAt(x, z) || !clearOf(x, z, 0.2)) continue; if (r() < 0.6) reeds(L(x, z), x, z, 0.6 + r() * 0.35, 0); else L(x, z).box(x, 0, z, 0.5, 0.16, 0.4, "#8d8d98"); }
  // the lawns of the castle: a tuft here and there, more where it gathers
  { const q = rng(23), tuft = (x, z, h) => { if (onLawn(x, z) && clearOf(x, z, 0.2)) planted(flora, x + 0.065, z + 0.065, () => flora.box(x, 0, z, 0.13, 0.2 + q() * h, 0.13, q() < 0.5 ? "#4f8f45" : "#5b9a4c", false, 55)); };
    for (let i = 0; i < 90; i++, yield) { const x = (q() - 0.5) * 100, z = -12 + q() * 56.5; tuft(x, z, 0.3); if (vnoise(x / 9 + 2, z / 9 + 6) > 0.55) for (let k = 0; k < 4; k++) tuft(x + (q() - 0.5) * 3, z + (q() - 0.5) * 3, 0.22); } }
  if (gone.length) { const out = new Set(gone), keep = (a) => { let n = 0; for (const q of a) if (!out.has(q)) a[n++] = q; a.length = n; }; keep(solids); for (const a of GRID.values()) keep(a); }
  natOff();
  SURF.auto = true;
}
// what the Tri ignored piles up in the sewers (sewers-data.js)
export const drawHeap = () => SEW.heap?.();

// Assigned from other files.
export const set_carnet = (v) => (carnet = v);


export function* init() {
/* ---------- the land around: the south pass, the belvedere, the waterfall and its cave, the graveyard, the mill, the farm, the standing stones ---------- */
// far: what you never bump into (too high or too thin); nightOnly: what only shows at night; critters: the small lives, one tick each
far = new Vox();
{
  const st = "#7d7d8c", lt = "#8d8d98", dk = "#6b6b75";
  // the gatehouse: two towers either side of the opening, the lintel between them (the portcullis lifts into it), merlons; a banner on each tower, kingdom's side
  for (const x of [-10.5, 5]) {
    stone(deco, x, 0, 203.5, 5.5, PASS.tower, 10, st, x + 30); far.box(x - 0.3, PASS.tower, 203.2, 6.1, 0.6, 10.6, lt); solid(x, 0, 203.5, 5.5, PASS.tower + 1.6, 10);
    for (const [a, b] of [[0, 0], [4.9, 0], [0, 4.7], [4.9, 4.7], [0, 9.4], [4.9, 9.4], [2.45, 0], [2.45, 9.4]]) far.box(x - 0.3 + a, PASS.tower + 0.6, 203.2 + b, 1.2, 1, 1.2, st);
    far.box(x + 1.75, PASS.tower + 0.6, 207.5, 2, 0.5, 2, "#2b2b35"); banner(x < 0 ? -7.2 : 5.8, 13, 203.36, "x", "#b3202f", far, 6);
  }
  stone(far, -5, GATE.h, 204.5, 10, PASS.lintel - GATE.h, 8.5, st, 7); solid(-5, GATE.h, 204.5, 10, PASS.lintel - GATE.h, 8.5);
  for (let x = -5; x < 5; x += 2) far.box(x + 0.4, PASS.lintel, 204.5, 1.2, 1, 0.8, st).box(x + 0.4, PASS.lintel, 212.2, 1.2, 1, 0.8, st);
  // the plate my eye opens on, over the opening, outside
  far.box(-3.2, 7.3, 213, 6.4, 2.8, 0.2, "#1d1d24").box(-3.5, 7, 212.95, 7, 0.3, 0.3, lt).box(-3.5, 10.1, 212.95, 7, 0.3, 0.3, lt);
  for (const x of [-6.8, 6.1]) { fires.push(fireAt(x + 0.35, brazierAt(deco, x + 0.35, 0, 201.55), 201.55, 1.15)); }
  // a torch on each tower, kingdom's side: the pass's light burns on them
  for (const x of [-6.6, 6.6]) { torchAt(deco, x, 5, 203.5, "-z"); torches.push(V(x, 5.6, 202.9)); }
  // outside: the wall's rock faced with stone, merlons, and against it two heads of ARCHIVE-9 in stone on their plinths (the sprite's rows 1 to 11,
  // PASS.px a pixel: 9 m wide, the size of the opening they guard). Their eyes are lit by the arrival
  for (const s of [-1, 1]) {
    yield; const x0 = s < 0 ? -20 : 10.5, cx = s * PASS.cx;
    stone(far, x0, 0, 212, 9.5, PASS.wall + 0.6, 0.8, st, 3 + s); for (let x = x0; x < x0 + 9.5; x += 1.9) far.box(x + 0.2, PASS.wall + 0.6, 212, 1.2, 1, 0.8, st);
    stone(far, cx - 5, 0, 212.8, 10, PASS.plinth, 5.4, dk, 11 + s); far.box(cx - 5.3, PASS.plinth - 0.5, 212.8, 10.6, 0.5, 5.7, lt);
    SURF.auto = "stone"; // the heads are one stone, whatever the size of a pixel
    SPR[9].forEach((row, r) => {
      if (r < 1 || r > 11) return;
      for (let c = 0; c < 16;) {
        const ch = row[c]; let e = c; while (e < 16 && row[e] === ch) e++;
        const x = cx + (c - 8) * PASS.px, w = (e - c) * PASS.px, y = PASS.plinth + (11 - r) * PASS.px, deep = "VEg".includes(ch) ? 0.5 : 0; c = e;
        if (ch !== ".") far.box(x, y, PASS.z0, w, PASS.px, (ch === "r" ? 2 : 5.6) * PASS.px - deep, { w: lt, k: st, V: "#4a4a56", E: "#2b2b35", g: dk, r: dk }[ch] ?? st);
      }
    });
  }
  SURF.auto = "cobble"; yield;
  // the way: cobbles from the gate out through the gorge, flagstones on the forecourt, a brazier either side every 12 m (the arrival lights them as you pass)
  // (one colour each: the tiles draw the setts, with their ruts along the way, and the flagstones)
  SURF.run = 2; for (let z = 208; z < 304; z++) far.top(-3, 0.04, z, 6, 1, "#717179"); SURF.run = null;
  SURF.auto = "flag";
  for (let x = -20; x < 20; x += 4) for (let z = 212; z < 244; z += 4) if (x < -4 || x >= 4) far.top(x, 0.03, z, 4, 4, "#62626c");
  SURF.auto = true;
  // the fires of the way and of the two towers are made here (the lamps are shared out in 82-lights.js); the arrival puts them out and lights them
  PASS.fires = PASS.braz.flatMap((z) => [-6.1, 6.1].map((x) => fireAt(x, brazierAt(far, x, 0, z + 0.5), z + 0.5, 1.15))); PASS.tops = [-7.75, 7.75].map((x) => flameAt(x, PASS.tower + 1.1, 208.5, 2.4, 10)); fires.push(...PASS.fires, ...PASS.tops);
  natArrival();
  // the zero stone
  stone(deco, 6.6, 0, 195.4, 1.6, 2.2, 0.7, "#8d8d98", 9); deco.box(6.4, 0, 195.2, 2, 0.25, 1.1, "#6b6b75"); far.box(6.5, 2.2, 195.3, 1.8, 0.25, 0.9, "#b3202f", true);
  tipBox(6.4, 0, 195.2, 2, 2.6, 1.1, () => fiche("La borne zéro", `Le Royaume compte ${SERVER.members} membres.`, ["Dernier arrivé", SERVER.last[0], SERVER.last[1]]));
}
yield;
// the belvedere: forty steps up the north cliff, a paved ledge, a spyglass
{
  for (let i = 0; i < 40; i++) { const x = 40 - (i + 1) * 0.7, top = 0.3 * (i + 1); deco.box(x, 0, -188, 0.7, top, 3, i % 2 ? "#7d7d8c" : "#6b6b75"); far.box(x, top + 1, -185.22, 0.7, 0.1, 0.12, "#6b4527"); /* a baluster under every piece of the stepped handrail, a post every fifth, all of them on the step (it ends at -185) */ if (i % 5 === 4) far.box(x + 0.25, top, -185.26, 0.2, 1.1, 0.2, "#4a2f18"); else far.box(x + 0.31, top, -185.2, 0.08, 1, 0.08, "#4a2f18"); }
  solid(12, 0, -185.2, 28, 13.3, 0.2); solid(11.8, 0, -188, 0.2, 13.3, 3); far.box(12, 12, -185.26, 0.2, 1.1, 0.2, "#4a2f18").box(12.04, 13, -188.3, 0.12, 0.1, 3.1, "#6b4527");
  for (let x = -12; x < 16; x += 2) for (let z = -204; z < -188; z += 2) far.top(x, 12.03, z, 2, 2, h2(x, z) < 0.5 ? "#8d8d98" : "#7d7d8c");
  for (let x = -12; x <= 12; x += 3) far.box(x - 0.1, 12, -188.4, 0.2, 1.1, 0.2, "#4a2f18"); far.box(-12, 13, -188.35, 24, 0.14, 0.12, "#6b4527").box(-12, 12.5, -188.35, 24, 0.1, 0.1, "#6b4527"); solid(-12, 12, -188.4, 23.9, 1.2, 0.3);
  // the spyglass, the bench and all that dresses the ledge: 47-zzzz-corniche.js
  solid(5, 12, -192, 3, 0.5, 0.9); SEATS.push({ x: 6.5, y: 12.5, z: -191.55, yaw: 0, w: 3 }); solid(-0.6, 12, -191, 1.2, 1.6, 2.2);
  flag(-10, 14.2, -200, "#b3202f");
  OUT_ST.view = station(null, "La longue-vue", V(0, 16.5, -194), V(0, 5, -120), { view: "scope", eye: V(0, 13.6, -188.7), cone: [1.2, 0.2, 0.45], mark: V(0, 15.2, -190), line: "" });
  hot(OUT_ST.view, -0.6, 12, -191, 1.2, 1.8, 2.2, { tip: () => fiche("Le Royaume", ["messages", fr(CH.reduce((s, c) => s + c.n, 0))], ["fragments", fr(DOSSIERS.reduce((s, x) => s + x.items.length, 0))], ["dossiers", DOSSIERS.length], ["salons", CH.length + PRIVATE], ["membres", SERVER.members]) });
}
yield;
// the waterfall in the west: a pond at its foot, a brook down to the lake, a cave behind the falling water (the path slips in by the south end of the curtain)
FALL = V(-171, 0, -84); // the falling water itself: 45-zz-cascade.js
{
  g4In("eau", () => "water3", () => far.box(-176, 26, -88, 4, 0.3, 8, "#4f96c8").box(-188, 26, -87, 12, 0.2, 6, "#4f96c8"));
  natOn("wild");
  for (const [x, z, s] of [[-171.4, -89.6, 1.6], [-170.2, -78.6, 1.1], [-169.6, -90.6, 1]]) deco.box(x, -0.2, z, s, s * 0.8, s, "#5d6470");
  // the way into the cave: the trail stops at the water, a flat wet stone leads behind the curtain (its small neighbour leads nowhere)
  for (const [x, z, w, d, y] of [[-171.95, -81.7, 1.75, 1.6, -0.1], [-169.7, -81.3, 0.8, 0.9, -0.2]]) { deco.box(x, -0.95, z, w, y + 0.95, d, "#5d6470"); solid(x, -0.95, z, w, y + 0.95, d); }
  for (const [x, z, h, c] of [[-186.6, -87.4, 1.8, "#7fe0ff"], [-185.6, -86.9, 1.1, "#c4a0ff"], [-186.9, -81.4, 1.4, "#7fe0ff"], [-180.2, -87.6, 0.9, "#c4a0ff"], [-175.2, -87.4, 1.2, "#7fe0ff"]]) { yield; deco.box(x - 0.15, 0, z - 0.15, 0.9, 0.3, 0.9, "#454a55"); g4Crystal(far, x, 0.3, z, 0.6, h + 0.4, 0.6, c); solid(x, 0, z, 0.6, h + 0.6, 0.6); }
  natOff();
  stone(deco, -186.4, 0, -84.9, 1.2, 0.9, 1.8, "#6b6b75", 4); deco.box(-186.2, 0.9, -84.6, 0.8, 0.5, 1.2, "#6b4527").box(-186.24, 1.4, -84.64, 0.88, 0.16, 1.28, "#5a3a1e"); far.box(-185.38, 1.05, -84.1, 0.06, 0.2, 0.2, "#f5d76e", true);
  tipBox(-186.4, 0, -85, 1.3, 1.7, 2, () => fiche("Le coffret de la grotte", ["Le premier message gardé en mémoire", "", SERVER.first]));
  // a footbridge where the trail crosses the brook
  for (let k = 0; k < 6; k++) far.box(-147 + k * 0.94, -0.05, -72.1, 0.9, 0.16, 2.4, k % 2 ? "#5a3a1e" : "#6b4527");
  for (const z of [-72.1, -69.9]) { far.box(-147, 0, z, 0.2, 1, 0.2, "#4a2f18").box(-141.56, 0, z, 0.2, 1, 0.2, "#4a2f18").box(-147, 0.82, z + 0.04, 5.64, 0.12, 0.12, "#6b4527"); solid(-147, 0, z, 5.64, 1, 0.2); }
  solid(-147, -0.6, -72.1, 5.64, 0.71, 2.4);
}
yield;
// the graveyard of fragments: 46-graveyard.js
// the standing stones, in a glade of the south-west: their marks glow at night
{
  const cx = -134, cz = 126;
  natOn("stone");
  for (let k = 0; k < 8; k++) { yield; const a = (k / 8) * 6.283, x = cx + Math.cos(a) * 6.5, z = cz + Math.sin(a) * 6.5, h = 2.4 + h2(k, 3) * 1.4; stone(deco, x - 0.6, 0, z - 0.45, 1.2, h, 0.9, k % 2 ? "#6b6b75" : "#7d7d8c", k + 2); solid(x - 0.6, 0, z - 0.45, 1.2, h, 0.9); const m = mesh(0.34, 0.7, 0.34, "#7fe0ff", true); m.position.set(x - Math.cos(a) * 0.52, 1.5, z - Math.sin(a) * 0.42); add(m); nightOnly.push(m); }
  natOff();
  deco.box(cx - 1.1, 0, cz - 0.8, 2.2, 0.5, 1.6, "#7d7d8c").box(cx - 0.9, 0.5, cz - 0.6, 1.8, 0.12, 1.2, "#8d8d98"); KEEP.push([cx - 9, cz - 9, cx + 9, cz + 9]);
  tipBox(cx - 1.1, 0, cz - 0.8, 2.2, 1, 1.6, () => fiche("Le cercle de pierres", ["La journée la plus bavarde", `${fr(SERVER.busiest[1])} messages`, SERVER.busiest[0]]));
}
yield;
{
  const x = -112, z = 56;
  stone(deco, x - 3, 0, z - 3, 6, 4, 6, "#8d8d98", 5); solid(x - 3, 0, z - 3, 6, 13, 6);
  far.box(x - 2.6, 4, z - 2.6, 5.2, 5, 5.2, "#f3f0e7").box(x - 2.2, 9, z - 2.2, 4.4, 2.4, 4.4, "#e9e4d6").box(x - 0.5, 5.4, z + 2.6, 1, 1.3, 0.1, "#26404f").box(x - 0.3, 9.3, z + 2.2, 0.6, 0.6, 1.2, "#4a2f18");
  for (let i = 0; i < 3; i++) far.box(x - 2.8 + i * 0.9, 11.4 + i * 0.9, z - 2.8 + i * 0.9, 5.6 - i * 1.8, 0.9, 5.6 - i * 1.8, i % 2 ? "#8a2a33" : "#75232b");
  deco.box(x - 0.8, 0, z + 3, 1.6, 2.4, 0.14, "#4a2f18").box(x - 1.5, 0, z + 3, 3, 0.14, 1, "#7d7d8c");
  sails = new T.Group(); for (let k = 0; k < 4; k++) { const pv = new T.Group(), arm = mesh(0.3, 6.4, 0.16, "#5a3a1e"), cloth = mesh(1.5, 4.4, 0.08, "#e9e4d6"); pv.rotation.z = (k * Math.PI) / 2; arm.position.y = 3.2; cloth.position.set(0.9, 3.9, 0); pv.add(arm, cloth); sails.add(pv); } sails.position.set(x, 9.6, z + 3.5); add(sails);
  lavField();
  KEEP.push([x - 22, z - 6, x + 5.5, z + 8]); barrel(x + 3.4, z + 1.6); crate(x + 3.3, z - 1, 0.9);
}
yield;
// the farm: a red barn, sheep in their pen, pumpkins, bales
{
  deco.box(76, 0, 146, 12, 5, 10, "#8a2a33"); for (let x = 76; x < 88; x += 1.5) far.box(x, 0, 145.9, 0.12, 5, 0.1, "#75232b");
  far.box(75.8, 4.7, 145.8, 12.4, 0.3, 10.4, "#f3f0e7").box(81.4, 3.9, 145.84, 1.2, 0.9, 0.1, "#16161c"); g4BarnRoof(far);
  far.box(80.4, 0, 145.84, 3.2, 3.4, 0.16, "#f3f0e7").box(80.6, 0, 145.78, 2.8, 3.2, 0.12, "#5a2a2a").box(81.9, 0, 145.74, 0.2, 3.2, 0.1, "#f3f0e7");
  for (const [x, z] of [[89, 147], [90.2, 148.6], [89.2, 150.2]]) g4In("paille", () => "thatch3", () => deco.box(x, 0, z, 1.5, 1, 1.1, "#d9b84a")).box(x - 0.02, 0.3, z - 0.02, 1.54, 0.1, 1.14, "#b8862e");
  for (const [x, z, s] of [[73.6, 144.2, 0.7], [74.8, 145, 0.5], [73.2, 145.6, 0.55], [75, 143.6, 0.45]]) { g4Pumpkin(deco, x, z, s); continue;  }
  fence(70, 128, 82, 128); fence(70, 140, 82, 140); fence(70, 128, 70, 140); fence(82, 128, 82, 140);
  deco.box(71, 0, 129, 2.4, 0.5, 0.9, "#6b4527"); far.box(71.15, 0.3, 129.1, 2.1, 0.22, 0.7, "#2a6a9c"); KEEP.push([68, 126, 92.5, 158]);
  for (let k = 0; k < 5; k++) {
    const v = new Vox(); g4Sheep(v);
    const g = add(v.build()), r = rng(60 + k); caller("sheep", g.position); g.position.set(73 + r() * 7.5, 0, 131 + r() * 7.5); g.rotation.y = r() * 6; let to = g.position.clone(), wait = r() * 6;
    critters.push({ tick: (dt) => { if ((wait -= dt) > 0) return; const dx = to.x - g.position.x, dz = to.z - g.position.z, l = Math.hypot(dx, dz); if (l < 0.15) { to = V(72.5 + Math.random() * 8, 0, 131 + Math.random() * 7.8); wait = 2 + Math.random() * 7; g.position.y = 0; return; } const s = Math.min(1, (dt * 1.1) / l); g.position.x += dx * s; g.position.z += dz * s; g.rotation.y = Math.atan2(dx, dz); g.position.y = Math.abs(Math.sin(simT * 7 + k)) * 0.06; } });
  }
}
yield;
{
  natOn("wild");
  deco.box(-128.6, -1.4, -20.6, 5.2, 1.44, 5.2, "#5a4a32"); far.box(-128.6, 0.04, -20.6, 5.2, 0.06, 5.2, "#4a7f3e");
  natOff();
  for (let k = 0; k < 3; k++) deco.box(-123.4 + k * 0.9, -1.4, -19.2, 0.9, 1.4 - k * 0.3, 2.4, "#7d7d8c");
  oak(-126.4, -18.2, rng(3), deco, WILLOW); for (let k = 0; k < 9; k++) flora.box(-128.2 + (k % 3) * 1.6 + h2(k, 1), 1.1 + h2(k, 2) * 0.6, -19.8 + Math.floor(k / 3) * 1.5, 0.12, 1.2, 0.12, "#8fbf4a");
  far.box(-127.8, 0.1, -16.4, 0.22, 0.22, 0.5, "#7fe0c0", true).box(-127.75, 0.15, -15.95, 0.12, 0.12, 0.14, "#6b4527");
  tipBox(-128.2, 0.1, -16.8, 1, 0.8, 1.4, () => fiche("La bouteille à la mer", ["Le plus vieux fragment encore rangé", `#${SERVER.oldest[0]}`, SERVER.oldest[1]]));
  const v = new Vox(); v.box(-0.7, 0, -1.6, 1.4, 0.5, 3.2, "#6b4527").box(-0.5, 0.3, -1.4, 1, 0.22, 2.8, "#4a2f18").box(-0.7, 0.5, -1.6, 0.12, 0.12, 3.2, "#8a6a3a").box(0.58, 0.5, -1.6, 0.12, 0.12, 3.2, "#8a6a3a").box(-0.6, 0.4, -0.2, 1.2, 0.1, 0.4, "#8a6a3a").box(0.5, 0.56, -0.6, 1.5, 0.08, 0.14, "#c9a66b");
  boat = add(v.build()); boat.position.set(-105.5, -0.6, -14.9); solid(-106.2, -1, -16.5, 1.4, 1, 3.2);
  for (let k = 0; k < 3; k++) { const d = new Vox(); d.box(-0.25, 0, -0.4, 0.5, 0.35, 0.8, k ? "#8a6a3a" : "#e9e9ee").box(-0.15, 0.3, 0.25, 0.3, 0.35, 0.3, k ? "#1f6a45" : "#e9e9ee").box(-0.08, 0.42, 0.55, 0.16, 0.08, 0.18, "#ff9b3d"); const g = add(d.build(false)), swim = () => { const a = simT * 0.16 + k * 0.5, rx = 7 - k, rz = 4.5 - k * 0.5; g.position.set(-116 + Math.cos(a) * rx, -0.52 + Math.sin(simT * 2 + k) * 0.02, -24 + Math.sin(a) * rz); g.rotation.y = Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz); }; swim(); critters.push({ tick: swim }); caller("duck", g.position); }
}
yield;
// an old watchtower on its rock in the east: its fire never goes out. And by the drawbridge's east side, something half out of the water
{ stone(far, 173, 8, -23, 6, 7, 6, "#6b6b75", 12); far.box(173, 15, -23, 2, 2.2, 6, "#6b6b75").box(177, 15, -23, 2, 1.2, 2, "#7d7d8c").box(175, 15, -19, 2, 0.8, 2, "#6b6b75").box(175.4, 15, -21, 1.2, 0.5, 1.2, "#2b2b35"); fires.push(fireAt(176, 15.5, -20.4, 1.3)); }
deco.box(5.2, -1.5, 52.8, 2.4, 0.7, 2.2, "#8a7a5a").box(5.6, -0.8, 53.4, 1.4, 0.62, 0.9, "#6b4527").box(5.56, -0.18, 53.36, 1.48, 0.24, 0.98, "#5a3a1e"); far.box(6.2, -0.34, 54.3, 0.22, 0.26, 0.05, "#f5d76e", true).box(5.9, -0.78, 54.32, 0.4, 0.12, 0.3, "#f5d76e", true);
tipBox(5.5, -0.9, 53.3, 1.6, 1.1, 1.1, () => fiche("Le coffre englouti", ["Dépensé depuis le premier jour", usd(SERVER.spentAll)]));
// things to find (one more in 46-dovecote.js): each one tells a line of the server's own history. What you found stays found on this browser
SECRETS = [
  ["La grotte", V(-182, 0, -84), 6, "Derrière l'eau qui tombe, à l'ouest", () => `Le premier message gardé en mémoire date du ${SERVER.first}.`],
  ["Le cimetière des fragments", V(118, 0, -108), 8, "Dans les bois sombres du nord-est", () => `${removed()} fragments retirés par le rangement depuis le début.`],
  ["Le belvédère", V(2, 12, -195), 9, "Tout en haut de l'escalier du nord", () => `${fr(CH.reduce((s, c) => s + c.n, 0))} messages et ${fr(DOSSIERS.reduce((s, x) => s + x.items.length, 0))} fragments dans le Royaume.`],
  ["La bouteille à la mer", V(-126, 0, -18), 3.2, "Sur l'îlot du lac", () => `Le plus vieux fragment encore rangé : #${SERVER.oldest[0]}, du ${SERVER.oldest[1]}.`],
  ["Le cercle de pierres", V(-134, 0, 126), 5, "Dans une clairière du sud-ouest, plus beau de nuit", () => `La journée la plus bavarde : le ${SERVER.busiest[0]}, ${fr(SERVER.busiest[1])} messages.`],
  ["La borne zéro", V(7.4, 0, 196), 4, "Au col du Sud, là où la route s'en va", () => `Le Royaume compte ${SERVER.members} membres. Dernier arrivé : ${SERVER.last[0]}, le ${SERVER.last[1]}.`],
  ["Le coffre englouti", V(6.3, -1.1, 53.8), 2.2, "Dans les douves, tout près du pont", () => `Dépensé depuis le premier jour : ${usd(SERVER.spentAll)}.`],
].map(([name, at, r, hint, text]) => ({ name, at, r, hint, text, found: false }));
OUT_ST.sewer = station(null, "Les égouts", V(84, 4.5, 41), V(72, -2, 28), { mark: V(74, 2.4, 28), line: "" });
hot(OUT_ST.sewer, 64, -3.2, 20, 20, 3.4, 16, { tip: () => fiche("Les égouts", ["messages ignorés aujourd'hui", fr(DEC.ignored)]) });
}
