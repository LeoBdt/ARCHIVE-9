import { h2, sh, vnoise } from "../engine/three-setup.js";
import { NS_FAM, NS_HEX, natModes, natOff, natOn, set_NS_HEX } from "../engine/surfaces-nature.js";
import { onStreet } from "./town.js";
import { RELIEF_ON, RL, RL_N, RL_O, RL_S, RL_TOP, reliefAt, reliefGround, reliefLay, set_reliefLay, set_reliefGround } from "./relief.js";
import { EARTH, onTrail } from "./land.js";

/* ---------- relief, the slopes (Léo, 26/12: « rayures pas belles ; relief trop symétrique ») ----------
   WHAT IT WAS (24-relief.js): benches at whole metres, 8 m wide, ending in banks of four steps of 0.25 m. Each
   step showed a brown riser and a darker tread: four parallel lines per bank, drawn at the same distance all around each landform (the offset
   of a rectangle): contour lines, the same on every side.
   WHAT IT IS
   - the shape (RL.shape): no bench any more. The height is a field cut every 0.25 m, so a step comes where the land asks for it. A landform
     does not fall the same way on every side (rl2Run: 6 to 14 m of ground per metre of height, by the side you stand on), its edge wanders
     at two scales, and low hillocks stand in the open land. Everything is drawn from the place alone (vnoise, h2): the same land at every load.
     Nothing built moves: the flat ground, the pads and their heights are 24-relief.js's own, read as before (the dovecote stays at 0).
   - the look of a slope (« Talus d'herbe »): steps of 0.25 m, risers of grass a little darker than their tread, one green that pales slowly with
     the height (1 % a step: the map still reads the relief), bare rock showing through in patches on the foothills.
   - the mountains: their strata were level rings of one colour all around the kingdom (a band every 4 m of height). They dip now (rl2Dip):
     the same colours, shifted by the place. Their shape and the pass are not touched.
   body[data-terrain].relief.pente says what was laid (98-terraincheck.js). */
// the step of ground you climb without jumping (85-physics.js): 0.36
export const RL_CLIMB = 0.36;
// strata: how many bands (4 m each) the beds are shifted at (x, z). They dip to the north-east by a band every 25 m or so, and wander by three
export const rl2Dip = (x, z) => (!RELIEF_ON ? 0 : 600 + Math.floor(x * 0.031 - z * 0.022 + vnoise(x / 57 + 2.4, z / 57 + 4.9) * 3));

export function init() {
if (RELIEF_ON) {
  // vnoise with rounded joints (its straight seams drew straight edges on the slopes)
  const sn = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z), u = x - ix, v = z - iz, fx = u * u * (3 - 2 * u), fz = v * v * (3 - 2 * v), a = h2(ix, iz), b = h2(ix + 1, iz), c = h2(ix, iz + 1), d = h2(ix + 1, iz + 1); return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz; };
  const boxD = (x, z, q) => Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - z, 0, z - q[3]));
  // metres of ground per metre of height on the side of (cx, cz) you stand on. 4 is the steepest the steps allow (one step a cell)
  const rl2Run = (x, z, cx, cz, lo, hi) => { const a = Math.atan2(z - cz, x - cx); return lo + (hi - lo) * sn(Math.cos(a) * 1.4 + cx * 0.137 + 3.3, Math.sin(a) * 1.4 + cz * 0.171 + 8.1); };
  const DOVE = [144, 28, 158, 40], GYARD = [98, -126, 138, -90]; // the dovecote's pad (it takes the land's own height: 0) and the graveyard's
  RL.shape = (x, z, MILL, WHEAT, EAST, KNOLL) => {
    // w: an edge wanders 3 m either way over 19 m (as before) and 0.8 m over 7 m · foot: where the ring's rock begins (the line of 25-land.js).
    // The slopes are kept under a step a cell (6 m of ground a metre at the steepest, and what w adds): above it the steps would be forced
    // into straight diagonals
    const w = (sn(x / 19 + 1, z / 19 + 5) - 0.5) * 6 + (sn(x / 7 + 9, z / 7 + 2) - 0.5) * 1.6;
    const a = Math.atan2(z, x), foot = 186 + 12 * (vnoise(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 9) * 2 - 1);
    const form = (q, top) => Math.min(top, top + 0.24 - Math.max(0, boxD(x, z, q) - 2 + w) / rl2Run(x, z, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2, 6, 14));
    const knoll = Math.min(2, 2.24 - Math.max(0, Math.hypot(x - KNOLL[0], (z - KNOLL[1]) * 1.25) - 8 + w) / rl2Run(x, z, KNOLL[0], KNOLL[1], 6, 13));
    // hillocks: two scales of noise, only its crests (a third of the land), 1.75 m at most (under the benches of the named places)
    const b = sn(x / 43 + 31.7, z / 43 + 17.3) * 0.62 + sn(x / 15 + 3.1, z / 15 + 29.9) * 0.38, bump = Math.min(1.75, Math.max(0, b - 0.56) * 5);
    const hills = Math.max(form(MILL, RL_TOP), form(WHEAT, 2), form(EAST, 2), form(GYARD, 2), knoll, bump);
    // les contreforts: 20 to 40 m of slope before the rock, by the side of the kingdom
    const hill = Math.min(RL_TOP, RL_TOP + 0.24 - Math.max(0, foot - Math.hypot(x, z) + w) / rl2Run(x, z, 0, 0, 6, 12));
    let t = Math.max(0, hills, hill, 0);
    t = Math.min(t, boxD(x, z, DOVE) / 5);
    return [t, hill >= hills && hill > 0];
  };
  const lay0 = reliefLay;
  set_reliefLay(function () {
    lay0(); const g = RL.g; if (!g) return;
    const N = RL_N, O = RL_O, kind = RL.kind, pad = new Uint8Array(N * N);
    for (const p of RL.pads) for (let j = Math.max(0, Math.floor(p.box[1]) - O); j < Math.min(N, Math.ceil(p.box[3]) - O); j++) for (let i = Math.max(0, Math.floor(p.box[0]) - O); i < Math.min(N, Math.ceil(p.box[2]) - O); i++) pad[i + j * N] = 1;
    for (const p of RL.pads) p.y = reliefAt((p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2);
    // measured: the highest step between two cells, the cells that rose, the walls (edges of 0.75 m and more), flat cells that are not at 0 and pads that are not level (0 wanted)
    let top = 0, up = 0, walls = 0, flat = 0, uneven = 0, max = 0;
    for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) { const k = i + j * N; if (kind[k] === 1) continue; if (g[k]) up++; max = Math.max(max, g[k]); if (kind[k] === 2 && g[k]) flat++; for (const n of [k - 1, k - N]) if (kind[n] !== 1) { const d = Math.abs(g[k] - g[n]); top = Math.max(top, d); if (d >= 3) walls++; } }
    for (const p of RL.pads) for (let j = Math.max(0, Math.floor(p.box[1]) - O); j < Math.min(N, Math.ceil(p.box[3]) - O); j++) for (let i = Math.max(0, Math.floor(p.box[0]) - O); i < Math.min(N, Math.ceil(p.box[2]) - O); i++) if (kind[i + j * N] !== 1 && g[i + j * N] * RL_S !== p.y) uneven++;
    Object.assign(RL.stat, { max: max * RL_S, raised: up, pads: Object.fromEntries(RL.pads.map((p) => [p.name, p.y])), pente: { climb: RL_CLIMB, step: top * RL_S, walls, flatRaised: flat, padUneven: uneven } });
  });
  // the ground of a tile, as reliefGround() did it: a top per run of cells at one height, a side wherever the neighbour is lower
  const ROCKS = ["#8d8d98", "#7d7d8c"], ROCKTOP = ["#7a7f8a", "#6f7480"];
  // a face of a box is drawn darker by the side it looks to (FACES, 10-three.js: 0.8 east, 0.7 west, 0.9 south, 0.62 north): on a riser of
  // grass that was a dark line on every slope that looks north or west. A riser keeps a third of that shade (the slope still reads), or
  // nearly none of it (« talus fondu »)
  // And a riser of grass is lit as the ground is (its normal points up, grassUp): the sun at noon left every upright face in the dark.
  // The tile is then read along the ground: on the riser it runs down in blades, 16 to the metre
  const grassUp = (v) => { const n = v.q.a[1]; for (let i = n.length - 18; i < n.length; i += 3) { n[i] = 0; n[i + 1] = 1; n[i + 2] = 0; } };
  const SHADE = { 1: 0.8, 2: 0.7, 16: 0.9, 32: 0.62 }, riser = (hex, bit) => sh(hex, +((1 - (1 - SHADE[bit]) * 0.35) / SHADE[bit]).toFixed(3));
  const nat = (m) => { set_NS_HEX(NS_HEX ?? (natModes())); NS_HEX.sward ??= { def: NS_FAM.grass }; natOn(m); };
  // a metre of trail (25-land.js lays its earth on top): its step is of the same earth, up to the trail's own tiles (0.03), or a line of grass crosses the way
  const way = (a, b) => onTrail(a + 0.5, b + 0.5) && !onStreet(a + 0.5, b + 0.5);
  set_reliefGround(function (gr, v, x, z, w, c) {
    if (!RL.g) return gr.top(x, 0, z, w, w, c);
    RL.raw++;
    const N = RL_N, O = RL_O, g = RL.g, at = (a, b) => { const i = a - O, j = b - O; return i < 0 || j < 0 || i >= N || j >= N ? 0 : RL.kind[i + j * N] === 1 ? 99 : g[i + j * N]; };
    // bare rock through the grass (default look): patches of 3 to 6 m on the foothills' slopes, a quarter of them
    const rock = (a, b) => RELIEF_ON && RL.rocky[a - O + (b - O) * N] === 1 && vnoise(a / 4.7 + 3.3, b / 4.7 + 8.8) > 0.66;
    const key = (a, b) => { const s = at(a, b); return s > 0 && s < 99 && rock(a, b) ? s + 1000 : s; };
    // one green: 1 % paler a step up (4 % a metre, what the benches had), no darker tread
    const tone = (s) => (s ? sh(c, 1 + 0.01 * s) : c);
    const top = (px, pz, pw, pd, k) => { if (k >= 1000) { nat("stone"); v.top(px, (k - 1000) * RL_S, pz, pw, pd, ROCKTOP[h2(px, pz) < 0.5 ? 0 : 1]); natOff(); } else gr.top(px, k * RL_S, pz, pw, pd, tone(k)); };
    let even = true; const k0 = key(x, z); for (let a = 0; a < w && even; a++) for (let b = 0; b < w; b++) if (key(x + a, z + b) !== k0) { even = false; break; }
    if (even) top(x, z, w, w, k0);
    else {
      const runs = (along) => { const out = []; for (let a = 0; a < w; a++) for (let b = 0, from = 0; b < w; b++) { const h = along ? key(x + from, z + a) : key(x + a, z + from); if (b === w - 1 || (along ? key(x + b + 1, z + a) : key(x + a, z + b + 1)) !== h) { out.push(along ? [x + from, z + a, b + 1 - from, 1, h] : [x + a, z + from, 1, b + 1 - from, h]); from = b + 1; } } return out; };
      const A = runs(false), B = runs(true); for (const [px, pz, pw, pd, s] of A.length <= B.length ? A : B) top(px, pz, pw, pd, s);
    }
    for (const [dx, dz, bit] of [[1, 0, 1], [-1, 0, 2], [0, 1, 16], [0, -1, 32]]) for (let a = 0; a < w; a++) for (let b = 0, from = 0; b < w; b++) {
      const cx = (t) => (dx ? x + a : x + t), cz = (t) => (dx ? z + t : z + a), hk = key(cx(from), cz(from)), n = at(cx(from) + dx, cz(from) + dz), wy = n < hk % 1000 && way(cx(from), cz(from));
      if (b < w - 1 && !wy && !(n < hk % 1000 && way(cx(b + 1), cz(b + 1))) && key(cx(b + 1), cz(b + 1)) === hk && at(cx(b + 1) + dx, cz(b + 1) + dz) === n) continue;
      const h = hk % 1000;
      if (n < h) {
        const bx = cx(from), bz = cz(from), len = b + 1 - from, W = dx ? 1 : len, D = dx ? len : 1, y0 = n * RL_S, H = (h - n) * RL_S, k = h2(bx, bz) < 0.5 ? 0 : 1;
        if (wy) { nat("earth"); v.box(bx, y0, bz, W, H + 0.03, D, riser(EARTH.path[Math.floor(h2(bz, bx) * 3)], bit), false, bit); grassUp(v); natOff(); }
        else if (hk >= 1000) { nat("stone"); v.box(bx, y0, bz, W, H, D, ROCKS[k], false, bit); natOff(); }
        else { nat("sward"); v.box(bx, y0, bz, W, H, D, riser(tone(h), bit), false, bit); grassUp(v); natOff(); }
      }
      from = b + 1;
    }
    RL.raw--;
  });
}
}
