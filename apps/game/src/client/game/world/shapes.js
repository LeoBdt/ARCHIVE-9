import { T, rng } from "../engine/boot.js";
import { sh, vnoise } from "../engine/three-setup.js";
import { g4In } from "../engine/grain-named.js";
import { surfAs, surfRoof } from "../engine/surfaces.js";
import { NS_FAM, NS_M, set_NS_M } from "../engine/surfaces-nature.js";
import { RL } from "./relief.js";
import { finish, hall, roofOn, set_roofOn, set_hall, set_finish } from "./buildings.js";

/* ---------- the shapes of the chosen proposals (choix/textures.html): what a material alone cannot draw ----------
   The materials came first (11-tiles.js, 12-surfaces.js, 13-nature-surfaces.js). Each chosen proposal was shapes too; they are built here and in
   47-zz-formes.js (the land, the castle, the houses, the streets) and 84-zz-formes-rooms.js (the rooms' walls):
   - grass in flower: patches of one green cut by the metre (a picture of the land, one texel a metre, read by the grass's material: no triangle),
     flowers, tufts and stones (denser near a way and near water), a path's edge that moves by a quarter of a metre;
   - ramparts and towers: a string course and its corbels under the parapet, a battered foot, quoins up the towers' corners;
   - the keep: a plinth, bands every 4 m, quoins, corbels under the parapet, the windows' surrounds;
   - houses: the storey leans out over the street (a skin of plaster on the upper walls), joist ends, shutters, window boxes;
   - roofs: ridge tiles (tiles, slates), an eave, a ridge roll and crossed spars (thatch), a flue on the chimneys;
   - streets: a gutter of darker setts down the middle;
   - rooms: the rail, the posts and the stone foot stand proud of the wall.
   RULES. Nothing here is solid, nothing hides you (but the quoins, which do: they tell the camera, hides()), nothing is pointed at: the boxes
   are not remembered (fmBuild forgets them), so the camera and the collisions are what they were. No face lies in the plane of another one: every piece is proud of its wall by a texel or more, its back
   face is not drawn. A piece is laid only where nothing else stands (fmFree: every box of the world, read once).
   #formestat: the counts, in body[data-formes]. */
export const FM = { later: [], n: {}, patch: null, lods: [] };
// three.js names every object it makes with Math.random, and the tests replay a kingdom drawn from those dice: the shapes use their own
let FM_RNG;
export const fmQuiet = (fn) => { const keep = Math.random; Math.random = FM_RNG; try { return fn(); } finally { Math.random = keep; } };
// a number between 0 and 1 from a place (and a salt), as on the choice page: two neighbours differ without a random draw
export const fmH = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + 1.3) * 43758.5453; return s - Math.floor(s); };
export const fq16 = (n) => Math.round(n * 16) / 16;
export const fmCount = (k, n = 1) => (FM.n[k] = (FM.n[k] ?? 0) + n);
// built where it is said: the relief's lift is not asked again (24-relief.js), for boxes placed from heights already read
export const fmRaw = (fn) => { RL.raw++; try { return fn(); } finally { RL.raw--; } };
// every box of `fn` in one of nature's families (13-nature-surfaces.js): the grass's or the earth's own tile
export const fmNat = (fam, fn) => { const was = NS_M; set_NS_M({ def: NS_FAM[fam] }); try { return fn(); } finally { set_NS_M(was); } };
// a Vox of shapes, built: its boxes are forgotten, so it is no occluder and nothing to point at (10-three.js, 86-camera.js, 66-point.js)
export const fmBuild = (v) => { v.bx = null; const g = v.build(false); g.userData.fm = true; return g; };

/* --- the grass's patches: one texel a metre over the whole land, a byte of 127.5 = × 1 (the tile's own colour) --- */
export const FM_PN = 448; // far away a patch is under a pixel: its mean
// which of the five greens a metre takes: the land's slow drift (as the 4 m tiles had), then blotches of 5 m and of 2 m, as on the choice page
const fmGreen = (x, z) => Math.max(0, Math.min(4, Math.floor((vnoise(x / 30 + 7, z / 30 + 3) * 0.4 + vnoise(x / 5 + 7, z / 5 + 3) * 0.36 + vnoise(x / 2, z / 2) * 0.24) * 5.6 - 0.3)));
let fmLin;
let fmLin2;
// a tile of the ground (w × w at x, z) laid in the colour pal[k]: each of its metres gets its own green of the same palette
export function fmPatchTile(x, z, w, pal, k) {
  if (!FM.patch) return; const d = FM.patch.image.data; fmLin.set(pal[k]);
  for (let a = 0; a < w; a++) for (let b = 0; b < w; b++) {
    const i = x + a + FM_PN / 2, j = z + b + FM_PN / 2; if (i < 0 || j < 0 || i >= FM_PN || j >= FM_PN) continue;
    fmLin2.set(pal[fmGreen(x + a + 0.5, z + b + 0.5)]); const o = (i + j * FM_PN) * 4;
    d[o] = Math.min(255, Math.round((fmLin2.r / fmLin.r) * 127.5)); d[o + 1] = Math.min(255, Math.round((fmLin2.g / fmLin.g) * 127.5)); d[o + 2] = Math.min(255, Math.round((fmLin2.b / fmLin.b) * 127.5));
  }
  FM.patch.needsUpdate = true;
}

/* --- roofs: what runs along the ridge. The roof's own courses are read back from what roofOn() built: the highest one is the ridge --- */
// crossed spars over a thatched ridge: two sticks in four steps each, side by side (never in one plane)
function fmSpars(v, ax, a, mid, top) {
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
    const u = a + (s > 0 ? 0 : 0.0625), t = mid + s * (-0.4375 + i * 0.21875) - 0.0625, y = top - 0.125 + i * 0.1875;
    ax ? v.box(u, y, t, 0.0625, 0.25, 0.125, "#5a3a1e") : v.box(t, y, u, 0.125, 0.25, 0.0625, "#5a3a1e");
  }
  fmCount("spars");
}
function fmRoof(v, n0, kind, roof) {
  const B = (v.bx ?? []).slice(n0).filter((q) => q[6] === "a"); if (!B.length) return;
  const fam = surfRoof(roof), top = B.reduce((m, q) => (q[4] > m[4] ? q : m)), eave = B.reduce((m, q) => (q[1] < m[1] ? q : m));
  const ax = top[3] - top[0] >= top[5] - top[2], s = ax ? top[5] - top[2] : top[3] - top[0], len = ax ? top[3] - top[0] : top[5] - top[2], a0 = ax ? top[0] : top[2], mid = ax ? (top[2] + top[5]) / 2 : (top[0] + top[3]) / 2, y = top[4];
  if (s > 2.2 || len < 1) return; // a terrace, not a ridge (a gable's last course is 0.3 to 2.1 m across)
  const along = (u, t, yy, lu, lt, hh, c, f = 55) => (ax ? v.box(u, yy, t, lu, hh, lt, c, false, f) : v.box(t, yy, u, lt, hh, lu, c, false, f));
  const n1 = v.bx.length, wide = (want) => (Math.abs(s - want) < 0.03 ? want + 0.125 : want); // never as wide as the course it lies on: their sides would share a plane
  fmRaw(() => {
    if (fam === "thatch") {
      // a ridge roll of darker straw, an eave that hangs lower and darker, spars every 1.5 m (the choice page's own step)
      surfAs(v, "thatch", () => { { const rw = wide(0.5); along(a0 - 0.0625, mid - rw / 2, y, len + 0.125, rw, 0.25, sh(roof, 0.8)); } if (kind === "gable") { const e = eave, es = ax ? e[5] - e[2] : e[3] - e[0], el = ax ? e[3] - e[0] : e[5] - e[2], ea = ax ? e[0] : e[2]; along(ea, mid - es / 2 - 0.125, e[1] - 0.1875, el, es + 0.25, 0.1875, sh(roof, 0.72), 63); } });
      surfAs(v, false, () => { for (let a = 0.4; a < len - 0.2; a += 1.5) fmSpars(v, ax, a0 + a, mid, y + 0.25); });
      fmCount("thatch ridges");
    } else { const rw = wide(0.375); g4In("faitages", () => (fam === "slate" ? "slate3" : "rtile2"), () => surfAs(v, false, () => along(a0 - 0.0625, mid - rw / 2, y, len + 0.125, rw, 0.1875, sh(roof, fam === "slate" ? 0.7 : 1.18)))); fmCount("ridge tiles"); }
  });
  v.bx.length = n1; // forgotten: a ridge hides nobody
}

export function init() {
// three.js names every object it makes with Math.random, and the tests replay a kingdom drawn from those dice: the shapes use their own
FM_RNG = rng(32); // 2 × WORLD (25-land.js)
FM.patch = fmQuiet(() => new T.DataTexture(new Uint8Array(FM_PN * FM_PN * 4).fill(127), FM_PN, FM_PN, T.RGBAFormat));
  FM.patch.magFilter = T.NearestFilter; FM.patch.minFilter = T.LinearMipmapLinearFilter; FM.patch.generateMipmaps = true;
fmLin = new T.Color();
fmLin2 = new T.Color();
{
  const roofOn1 = roofOn;
  set_roofOn(function (v, kind, x0, z0, w, d, h, roof, ...a) {
    const n0 = v.bx?.length ?? 0, rh = roofOn1(v, kind, x0, z0, w, d, h, roof, ...a);
    if (kind === "gable" || kind === "gambrel" || kind === "hip") fmRoof(v, n0, kind, roof);
    return rh;
  });
}
// what hall() was asked, kept on the building it became (finish()): the rooms' walls are dressed from it (84-zz-formes-rooms.js)
{
  const hall1 = hall, finish1 = finish;
  set_hall(function (o) { FM.hall = { x0: o.x0, z0: o.z0, w: o.w, wall: o.wall, door: o.door === undefined ? "s" : o.door, DW: o.DW ?? 3, DH: o.DH ?? 2.6 }; return hall1(o); });
  set_finish(function (b, base, top) { const r = finish1(b, base, top); b.fmHall = FM.hall && FM.hall.x0 === b.x0 && FM.hall.z0 === b.z0 && FM.hall.w === b.w ? FM.hall : null; FM.hall = null; return r; });
}
}
