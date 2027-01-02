import { V } from "../engine/boot.js";
import { S, Vox, add, solid, stone } from "../engine/three-setup.js";
import { label } from "../engine/labels.js";
import { fiche } from "../ui/info-sheet.js";
import { torchAt } from "./flames.js";
import { F, buildings } from "./buildings.js";
import { player } from "../actors/people.js";
import { FOLLOW } from "../camera/views.js";
import { camRoom } from "../camera/camera.js";
import { LUM, LUM0, src } from "./lights.js";
import { SUBS, subById, zoneById } from "./places.js";
import { ARCH, CELLAR, PLAN, cellarAisleAt, cutOut, inCellar } from "./archive-plan.js";
import { buildShelves } from "./archive-shelves.js";

/* ---------- the cellar of the archives: the dossiers that found no place upstairs (archive-plan.js says where everything stands) ----------
   Built like the crypt (chronicles-crypt.js): its stone, its ribs, its torches. The ground is its floor only for who is under its ceiling
   (groundAt, land.js): the courtyard and the workshop go on above it. */
let cellar = null;
const LAMPS = [];
// the index upstairs, along the well's parapet: the fewest rows that fit its length, never drawers narrower than a finger points at
export function indexFit(n) {
  const wide = PLAN.cellar.open - CELLAR.XS;
  for (let ROWS = 4; ; ROWS++) { const CW = Math.min(0.42, wide / Math.ceil(n / ROWS)); if (CW >= 0.26 || ROWS === 10) return { ROWS, CW, CH: Math.min(0.34, 2.2 / ROWS) }; }
}

export function* buildCellar(up) {
  const c = PLAN.cellar, { TOP, FLOOR: Y } = CELLAR, H = TOP - Y, v = new Vox(true), wall = "#5d5d68", rib = "#4d4d58", iron = "#2b2b35", sw = "#6b6b75";
  const { cx, x0, x1, z0, z1, sz0, sz1 } = c, pitch = ARCH.AISLE + 2 * ARCH.DEEP, zm = (sz0 + sz1) / 2;
  const b = cellar = {
    kind: "cellar", inner: true, name: "Le sous-sol des archives", x0, z0, w: x1 - x0, d: z1 - z0, h: TOP, roofH: -1, side: "n", out: V(0, 0, -1), yaw: Math.PI, mid: V(cx, 0, (c.b0 + c.b1) / 2),
    door: V(CELLAR.XS - 0.9, 0, zm), stations: [], floorKind: "stone", litN: 0, get closed() { const p = S.follow ? FOLLOW.pos : player.position; return !(p.y < TOP && inCellar(p.x, p.z)); },
  };
  b.tip = () => fiche(b.name, ["dossiers", c.places.length]); b.role = () => "les dossiers que rien n'a changé depuis longtemps";

  // floor, walls, ceiling (its underside only, and what stops your head)
  for (let x = x0; x < x1; x += 2) for (let z = z0; z < z1; z += 2) v.top(x, Y, z, Math.min(2, x1 - x), Math.min(2, z1 - z), (Math.round((x - x0) / 2) + Math.round((z - z0) / 2)) % 2 ? "#5a5a64" : "#64646e");
  stone(v, x0 - 0.5, Y, z0 - 0.5, x1 - x0 + 1, H, 0.5, wall); stone(v, x0 - 0.5, Y, z1, x1 - x0 + 1, H, 0.5, wall); stone(v, x0 - 0.5, Y, z0, 0.5, H, z1 - z0, wall); stone(v, x1, Y, z0, 0.5, H, z1 - z0, wall);
  for (const [p, q, r, t] of cutOut([x0 - 0.5, z0 - 0.5, x1 + 0.5, z1 + 0.5], c.cut)) { v.box(p, TOP, q, r - p, 0.02, t - q, "#4a4a55", false, 8); solid(p, TOP, q, r - p, -TOP, t - q); }

  // a rib over every double row of shelves, on two pilasters, and a stepped arch over the nave and against the walls; a torch at both ends of every
  // aisle, a lantern over the nave
  const arch = (z) => {
    v.box(x0, TOP - 0.4, z - 0.3, x1 - x0, 0.4, 0.6, rib, false, 8 | 16 | 32);
    for (const x of [x0, x1 - 0.4]) v.box(x, Y, z - 0.3, 0.4, H - 0.4, 0.6, rib);
    for (const [k, w] of [[0, 1.2], [1, 0.8], [2, 0.4]]) {
      v.box(x0 + 0.4, TOP - 0.7 - k * 0.3, z - 0.25, w, 0.3, 0.5, rib).box(x1 - 0.4 - w, TOP - 0.7 - k * 0.3, z - 0.25, w, 0.3, 0.5, rib);
      if (k < 2) for (const s of [-1, 1]) v.box(cx + s * (ARCH.NAVE / 2 + 0.6) - (w + 0.4) / 2, TOP - 0.7 - k * 0.3, z - 0.25, w + 0.4, 0.3, 0.5, rib);
    }
  };
  const hang = (x, z) => { v.box(x - 0.03, TOP - 0.9, z - 0.03, 0.06, 0.9, 0.06, iron).box(x - 0.2, TOP - 1, z - 0.2, 0.4, 0.1, 0.4, iron).box(x - 0.14, TOP - 1.35, z - 0.14, 0.28, 0.35, 0.28, "#ffb45a", true).box(x - 0.2, TOP - 1.43, z - 0.2, 0.4, 0.08, 0.4, iron); LAMPS.push(V(x, TOP - 1.6, z)); };
  const torch = (z) => { for (const [x, o] of [[x0, "+x"], [x1, "-x"]]) { torchAt(v, x, Y + 2.6, z, o); LAMPS.push(V(x + (o === "+x" ? 0.8 : -0.8), Y + 3.1, z)); } };
  const rows = []; for (let k = 0; k < c.aisles; k++) rows.push(cellarAisleAt(k)); // the north edge of every aisle
  for (const z of new Set([c.b0, ...rows.map((z, k) => (k < c.north ? z : z + pitch))])) if (z > z0 + 0.4 && z < z1 - 0.4) arch(z);
  for (const z of rows) { torch(z + pitch / 2); hang(cx, z + pitch / 2); }
  torch(c.b0 + 2.4); for (const x of [cx - 9, cx, cx + 9]) hang(x, c.b0 + 2.4);
  // a runner down the nave, as upstairs
  for (const [z, d] of [[z0 + 0.8, z1 - z0 - 1.6]]) v.top(cx - 1.1, Y + F, z, 2.2, d, "#d9b84a").top(cx - 0.85, Y + F + 0.01, z + 0.25, 1.7, d - 0.5, "#26404f");

  // the stair: a flight along the south wall of the reading room, its well lined where it goes through the foundation, a wall to lean on lower down
  const { XS, RUN, STEPS } = CELLAR, [wx0, , wx1] = c.well, L = 0.3, top = (i) => F + (Y - F) * ((i + 1) / STEPS); // (from the lining's edge, F: a rise more than 0.36 is not climbed)
  for (let i = 0; i < STEPS - 1; i++) {
    v.box(XS + i * RUN, Y, sz0, RUN, top(i) - Y, CELLAR.WIDE, i % 2 ? "#7d7d8c" : "#74747f");
    const h = Math.min(TOP, top(i) + 1) - Y; v.box(XS + i * RUN, Y, sz0 - L, RUN, h, L, sw).box(XS + i * RUN, Y, sz1, RUN, h, L, sw);
    for (const z of [sz0 - L, sz1]) solid(XS + i * RUN, Y, z, RUN, H, L); // up to the ceiling for the body: nobody climbs on it
  }
  stone(v, wx0 - L, Y, sz0 - L, L, H, CELLAR.WIDE + 2 * L, sw);
  for (const [x, z, w, d] of [[wx0 - L, sz0 - L, wx1 - wx0 + 2 * L, L], [wx0 - L, sz1, wx1 - wx0 + 2 * L, L], [wx0 - L, sz0, L, CELLAR.WIDE], [wx1, sz0, L, CELLAR.WIDE]]) stone(v, x, TOP, z, w, F - TOP, d, sw);
  // upstairs, the crypt's parapet on its two open sides: stone to the knee, iron up to 2.2 m (nobody climbs over it)
  for (const [x, z, w, d] of [[wx0, sz0 - L, wx1 - wx0 + L, L], [wx1, sz0, L, sz1 - sz0 + L]]) {
    const X = w > d, n = Math.round((X ? w : d) / 1.5);
    v.box(x, F, z, w, 0.8, d, "#8d8d98").box(x - 0.05, 0.84, z - 0.05, w + 0.1, 0.12, d + 0.1, "#9d9daa"); solid(x, 0, z, w, 2.2, d);
    for (let k = 0; k <= n; k++) v.box(X ? x + (k / n) * (w - 0.12) : x + w / 2 - 0.06, 0.96, X ? z + d / 2 - 0.06 : z + (k / n) * (d - 0.12), 0.12, 1.16, 0.12, iron);
    v.box(X ? x : x + w / 2 - 0.06, 2.1, X ? z + d / 2 - 0.06 : z, X ? w : 0.12, 0.1, X ? 0.12 : d, iron);
  }
  // at the top of the steps, a post with an arrow down, and its name from anywhere in the room above
  { const x = wx0 - L, z = sz0 - L; v.box(x, F, z, 0.18, 3.3, 0.18, "#4a2f18"); solid(x, 0, z, 0.18, 3.3, 0.18);
    // (the board has two faces: one for who comes from the hearth, one for who comes from the door)
    v.box(x + 0.04, 2.35, z + 0.18, 0.1, 0.95, 0.9, "#6b4527");
    for (const fx of [x + 0.01, x + 0.14]) for (const [y, h, w] of [[2.85, 0.33, 0.2], [2.72, 0.13, 0.62], [2.6, 0.12, 0.42], [2.48, 0.12, 0.2]]) v.box(fx, y, z + 0.63 - w / 2, 0.03, h, w, "#d9b84a"); }
  label("Le sous-sol", V(wx0 + 0.6, 3.6, zm), "", () => S.room === up && !S.st && !S.follow, 40);
  torchAt(v, (wx0 + wx1) / 2, 2.4, c.z1 > sz1 + 1 ? sz1 + L : PLAN.zs - 1, "-z"); LAMPS.stair = V((wx0 + wx1) / 2, 2.6, zm);

  // the camera: the well from the reading room's ceiling to the cellar's floor while you are on its steps, then the hall, under its ribs
  const upstairs = [ARCH.X0 + 1.6, 0.6, ARCH.Z0 + 1.6, ARCH.X0 + ARCH.W - 1.6, 7.9, PLAN.zs - 1.6, 0.3];
  camRoom({ name: "l'escalier des archives", get closed() { return player.position.y > -0.2; } }, { box: [XS - 3, Y, sz0, wx1, 8.5, sz1], gates: [], under: true, swing: "archives", open: [upstairs] });
  camRoom(b, { box: [x0, Y, z0, x1, TOP - 0.4, z1], gates: [], under: true, swing: "archives", close: true, far: 7 });

  yield; const shelves = yield* buildShelves(b, c.places, { cx, Y, at: cellarAisleAt, from: up.shelves.length });
  // the units' way to a shelf down there, from the hub upstairs
  const way = [V(cx - 6, 0, sz0 - 2.2), V(XS - 0.9, 0, sz0 - 1.2), V(XS - 0.9, 0, zm), V(XS, 0, zm), V(c.foot, Y, zm), V(cx, Y, c.b0 + 2.4)];
  for (const s of shelves) s.down = () => [...way.map((p) => p.clone()), V(cx, Y, s.az), V(s.p.x + s.W / 2, Y, s.az)];
  add(v.build());
  return shelves;
}

// once everything stands: it joins the buildings first of all, since the archives, the courtyard and the workshop are over it
export function init() {
  if (!cellar) return;
  buildings.unshift(cellar);
  LUM.cellar = { name: cellar.name, col: "#ffc070", dose: 0.45, int: 1.1, warm: 0.1, min: 1.1 };
  LUM0.cellar = { ...LUM.cellar }; // the other places' defaults were copied before this one existed (lights.js)
  for (const p of LAMPS) src(p, "#ffb45a", 26, 13, "cellar", "always", cellar);
  src(LAMPS.stair, "#ff9b3d", 16, 10, "archives", "always", null);
  const s = { id: "cellar", name: cellar.name, b: cellar, zone: zoneById.castle, under: true, shape: (p) => p.y < CELLAR.TOP && inCellar(p.x, p.z) };
  SUBS.unshift(s); s.zone.subs.push(s); subById.cellar = s;
}
