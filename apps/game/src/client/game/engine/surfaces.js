import { T } from "./boot.js";
import { HASH, R, cam, scene, sh, stone, set_stone } from "./three-setup.js";
import { MTILE, MTILE_DEF, MTILE_GLSL, MTILE_IDX } from "./tiles.js";
import { F, hall, roofOn, set_roofOn, set_hall } from "../world/buildings.js";

/* ---------- surfaces: every material of what is built, as chosen on the choice page (the tiles: 11-tiles.js) ----------
   A tile drawn in code multiplies the box's own colour, its mean is 1 (every wall keeps its colour and brightness), it fades to the flat tone
   far away (no shimmer), and not one triangle more: no UVs either, the shader reads them off the box itself.
   - Every box of a Vox carries one number per vertex (`surf`): its material and the axis its courses or its grain run along. Vox.box asks
     surfOf(); a box says nothing by itself. A material comes from the helper that built the box (stone(), roofOn(), hall(): wrapped below), from
     `v.surf` when a builder sets it ("cloth", "cobble"…; false: never), else from the colour (greys: stone, browns: wood, pale: plaster).
   - The materials, one tile each: stone (ramparts, towers, gatehouse: fine dressed stone, 32 points a metre) · keep (drafted blocks) · flag (the
     yard's flagstones, and any stone slab on the ground) · cobble (setts and ruts) · plaster (it peels) · timber (beams: veined wood) · wood (planks:
     doors, furniture, floors) · roof (flat tiles) · slate (fish scales) · thatch · cloth · room (below).
   - room: the inner faces of a hall's walls. Drawn by the shader on the wall as it stands: a foot of drafted stone 1.125 m high, a wooden rail,
     peeling plaster above, a post every 3 m. The outer faces of the same boxes keep the building's own material.
   - The shader (surfShade, called by MAT's hook in 62-wx-fall.js) takes the two axes of the face in the mesh's own space: U along the courses
     (always level) or along the grain (the box's long side), V across. Nothing is stretched and two boxes side by side continue each other.
   - A wall's foot is worn (darker, its edge ragged): from the height in the mesh's own space, where the ground is 0.
   - Only boxes at least 0.25 m across and, when the colour alone decides, 1 m long: letters, tools, people stay flat. A lone block of stone
     (a merlon, 1 m at most) stays smooth, as on the choice page.
   Hash: surfstat (counts in body[data-surf]). */
export const SURF_TILE = { stone: "wall3", keep: "keep3", flag: "flag2", cobble: "cob3", plaster: "plas3", timber: "tim3", wood: "wood3", roof: "rtile2", slate: "slate3", thatch: "thatch3", cloth: "cloth2" };
export let SURF_FAMS;
const SURF_MIN = [1, 0.25];
const SURF_ROOM = 32; // SURF_ROOM: the first number that is not a tile (a room's wall, then a pale one)
// auto: what a box with nothing said becomes. false: nothing (the land, the rock, the trees: 25-land.js) · true: its colour decides (from
// 35-buildings.js on) · a material: that one (a stretch of code that lays cobbles, an awning)
// stone: what stone() and a grey box are while a builder says so ("keep") · run: the axis the cobbles' ruts follow (0 x, 2 z) · hall: the hall being built
// tint: set by surfOf() or a v.surf() rule: the box takes that colour (one colour under a tile that draws its own stones)
export const SURF = { stat: {}, n: {}, auto: false, stone: null, run: null, hall: null, tint: null };
// the mean of a few colours (the cobbles had four tones per metre: the tile gives each sett its own now)
export const surfMeans = new Map(), surfMean = (list) => { let m = surfMeans.get(list); if (!m) { const c = new T.Color(0, 0, 0), k = new T.Color(); for (const h of list) c.add(k.set(h)); surfMeans.set(list, (m = "#" + c.multiplyScalar(1 / list.length).getHexString())); } return m; };
// a colour's family, when nothing else says it. Greys and stone-like beiges: stone (not the near-blacks: iron). Browns: wood. Pale: plaster.
const surfHue = new Map(), surfHsl = { h: 0, s: 0, l: 0 };
export function surfGuess(hex) {
  let f = surfHue.get(hex);
  if (f === undefined) {
    const { h, s, l } = new T.Color(hex).getHSL(surfHsl, T.SRGBColorSpace), deg = h * 360;
    f = l >= 0.75 && l < 0.99 && s <= 0.6 ? "plaster" : s <= 0.2 && l >= 0.3 && l < 0.75 ? "stone" : deg >= 15 && deg <= 48 && s > 0.2 && l >= 0.12 && l <= 0.5 ? "wood" : null;
    surfHue.set(hex, f);
  }
  return f;
}
// a roof's colour says what it is made of: straw-yellow is thatch, reds and browns are tiles, anything else slates
export const surfRoof = (hex) => { const { h, s, l } = new T.Color(hex).getHSL(surfHsl, T.SRGBColorSpace), deg = h * 360; return deg >= 30 && deg <= 55 && s > 0.45 && l > 0.4 ? "thatch" : deg < 50 || deg > 330 ? "roof" : "slate"; };
// the number a box's vertices carry: 0 none, else 1 + material × 6 + axis (0 x, 1 y, 2 z: where U runs; + 3: U runs up and down the slope).
// A hall's wall answers six numbers, one per face: the room inside, the building's material outside
export function surfOf(v, hex, w, h, d, x = 0, y = 0, z = 0) {
  SURF.tint = null;
  if ((v.surf === false)) return 0;
  const big = Math.max(w, h, d), mid = w + h + d - big - Math.min(w, h, d);
  if (mid < SURF_MIN[1]) return 0;
  let name = (typeof v.surf === "function" ? v.surf(hex) : v.surf) ?? (SURF.auto === true ? null : SURF.auto), guessed = false;
  if (name === false) return 0;
  // a guess from the colour is for big pieces only, and never for a standing square post under 0.75 m: a trunk is not a board (the trees
  // belong to the land), a stall's post is too thin to show one
  if (!name) { if (big < SURF_MIN[0] || (big === h && w === d && w < 0.75)) return 0; name = surfGuess(hex); guessed = true; }
  const H = SURF.hall, inH = H && x >= H.x0 - 0.01 && z >= H.z0 - 0.01 && x + w <= H.x1 + 0.01 && z + d <= H.z1 + 0.01;
  let ax = null, room = 0;
  if (inH && h === 0 && y === F && x >= H.x0 + 0.99 && z >= H.z0 + 0.99 && x + w <= H.x1 - 0.99 && z + d <= H.z1 - 0.99) {
    // the hall's floor: boards along its long side, or flagstones; one colour (the tile draws the boards)
    name = H.floor; SURF.tint = name === "wood" ? "#7a5a3a" : "#85858f"; ax = H.x1 - H.x0 >= H.z1 - H.z0 ? 0 : 2;
  } else if (name === "stone") {
    if (h <= 0.2) name = "flag"; // a slab on the ground is paving, not a wall laid flat
    else if (guessed && big <= 1) return 0; // a lone block is one stone
    else name = SURF.stone ?? name;
  } else if (name === "cobble" && h > 0) { name = "flag"; ax = 0; SURF.tint = "#65656f"; } // kerbs are long stones. Two cross at every street corner, in one plane: one colour, one direction, the same pixels
  else if (name === "wood" && mid <= 0.5) name = "timber";
  if (inH && H.room && h > 0 && hex === H.wall && Math.min(w, d) <= 1.01) room = H.room;
  const fam = SURF_FAMS.indexOf(name);
  if (fam < 0) return 0;
  const run = MTILE_DEF[MTILE_IDX[SURF_TILE[name]]].run;
  // wood runs along the box's long side; courses and rows are level, along the longer of the two level sides; thatch is laid across the ridge
  ax ??= run === "grain" ? (big === h ? 1 : big === w ? 0 : 2) : name === "cobble" && SURF.run !== null ? SURF.run : (w >= d) === (run !== "slope") ? 0 : 2;
  SURF.n[name] = (SURF.n[name] ?? 0) + 1;
  if (SURF_STAT) { const at = (new Error().stack.split("\n").slice(2, 10).map((s) => /:(\d+):\d+\)?$/.exec(s)?.[1]).filter(Boolean)).join(">"); SURF_STAT.set(name + " " + at, (SURF_STAT.get(name + " " + at) ?? 0) + 1); }
  const code = 1 + MTILE_IDX[SURF_TILE[name]] * 6 + ax + (run === "slope" ? 3 : 0);
  if (!room) return code;
  // a face of the wall looks into the room when its plane lies inside the hall's outline
  SURF.n.room = (SURF.n.room ?? 0) + 1;
  const rc = 1 + room * 6, inX = (px) => px > H.x0 + 0.5 && px < H.x1 - 0.5, inZ = (pz) => pz > H.z0 + 0.5 && pz < H.z1 - 0.5;
  return [inX(x + w) ? rc : code, inX(x) ? rc : code, code, code, inZ(z + d) ? rc : code, inZ(z) ? rc : code];
}
export let SURF_STAT;
// build `fn` with every box of `v` in one material (or what `as(hex)` answers; undefined: the colour decides)
export function surfAs(v, as, fn) { const was = v.surf; v.surf = as; try { return fn(); } finally { v.surf = was; } }
// the voxels' material reads its tile. The mesh's own space: a door that swings, a bridge that lifts keep their grain
export function tileShade(s) { if (s.fragmentShader.includes("uTlId")) return; Object.assign(s.uniforms, MTILE.u); s.fragmentShader = MTILE_GLSL + "\n" + s.fragmentShader; }
export function surfShade(s) {
   // the shader as it was: what to compare with
  tileShade(s);
  const lin = (hex) => { const c = new T.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }, L = (n) => MTILE_IDX[n];
  // vSurfQ: the height above the ground for a wall's worn foot (-99 on a floor or a roof), and the face's own shade (FACES, 10-three.js) for
  // the parts of a room's wall that take a colour of their own
  s.vertexShader = "attribute float surf; varying vec3 vSurf; varying vec2 vSurfQ;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
    { float k = surf - 1.0, kind = floor(k / 6.0 + 0.01), a6 = k - kind * 6.0; bool up = a6 > 2.5; float ax = up ? a6 - 3.0 : a6; up = up || (ax > 0.5 && ax < 1.5);
      vec3 an = abs(normal); vec2 uv;
      if (an.y > 0.5) uv = ax > 1.5 ? position.zx : position.xz; else if (an.x > 0.5) uv = up ? position.yz : position.zy; else uv = up ? position.yx : position.xy;
      vSurf = vec3(uv, surf < 0.5 ? -1.0 : kind);
      vSurfQ = vec2(an.y > 0.5 ? -99.0 : position.y, normal.x > 0.5 ? 0.8 : normal.x < -0.5 ? 0.7 : normal.z > 0.5 ? 0.9 : 0.62); }`);
  s.fragmentShader = "varying vec3 vSurf; varying vec2 vSurfQ;\n" + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
    if (vSurf.z > -0.5) { int l = int(vSurf.z + 0.5); vec2 p = vSurf.xy, gx = dFdx(p), gy = dFdy(p); float hgt = vSurfQ.x;
      if (l >= ${SURF_ROOM}) { // a room's wall, as on the choice page: a post every 3 m, a stone foot, a rail, plaster. A stone hall keeps its own grey
        // for the foot and takes the plaster's cream above; a plastered one keeps its own colour above and takes a grey foot
        bool pale = l > ${SURF_ROOM}; vec3 c = diffuseColor.rgb;
        if (mod(p.x + 0.4, 3.0) < 0.3125) { l = ${L("tim3")}; c = ${lin("#4a2f18")} * vSurfQ.y; p = p.yx; gx = gx.yx; gy = gy.yx; }
        else if (hgt < 1.125) { l = ${L("keep3")}; if (pale) c = ${lin("#93939c")} * vSurfQ.y; }
        else if (hgt < 1.25) { l = ${L("tim3")}; c = ${lin("#5a3a1e")} * vSurfQ.y; }
        else { l = ${L("plas3")}; if (!pale) c = ${lin("#e4dccb")} * vSurfQ.y; }
        diffuseColor.rgb = c; }
      float m = tile(l, p, gx, gy); vec4 A = uTlA[l], B = uTlB[l];
      // the worn foot: two steps of shade, their height drawn per column of four texels
      if (A.w > 0.0 && hgt > -0.01) { float q = B.z, e = floor(B.x * (0.45 + 1.1 * tlHash(vec3(floor(p.x / (q * 4.0)), 7.0, 3.0))) / q) * q; m *= 1.0 - (step(hgt, e) + step(hgt, e * 0.4)) * 0.5 * A.w; }
      diffuseColor.rgb *= m; }`);
}

// Assigned from other files.
export const set_surfOf = (v) => (surfOf = v);
export const set_surfShade = (v) => (surfShade = v);


export function init() {
SURF_FAMS = [...Object.keys(SURF_TILE), "room"];
for (const f in SURF_TILE) SURF.stat[f] = { tile: SURF_TILE[f], ...MTILE.stat[SURF_TILE[f]] };
SURF_STAT = HASH.includes("surfstat") ? new Map() : null;
// the helpers that know what they build say so here, so that their callers need not
{
  // stone(): the same boxes (a course a metre: collisions and what hides you are unchanged), one colour: the tile draws the stones, each its tone.
  // The stones that stood proud of the wall are gone with the two-tone courses (they were the « brick »)
  set_stone(function (v, x, y, z, w, h, d, hex) { return surfAs(v, "stone", () => { for (let k = 0; k < h; k++) { const last = h - k <= 1.25; v.box(x, y + k, z, w, last ? h - k : 1, d, hex); if (last) break; } }); });
  // roofOn() lays tiles, slates or thatch (its crenels and its lantern's walls stay what their colour says). Thatch keeps its two tints, one
  // per layer; tiles and slates are one colour, each tile its tone
  const roofOn0 = roofOn; set_roofOn(function (v, kind, x0, z0, w, d, h, roof, ...a) { const fam = surfRoof(roof), r2 = sh(roof, 0.85); return surfAs(v, (hex) => { if (kind === "crenels" || (hex !== roof && hex !== r2)) return undefined; if (fam !== "thatch" && hex === r2) SURF.tint = roof; return fam; }, () => roofOn0(v, kind, x0, z0, w, d, h, roof, ...a)); });
  // hall(): its walls are a room inside (not a shed's planks), its floor boards, or flagstones where it was bare stone
  const hall0 = hall; set_hall(function (o) {
    const g = surfGuess(o.wall);
    SURF.hall = { x0: o.x0, z0: o.z0, x1: o.x0 + o.w, z1: o.z0 + o.d, wall: o.wall, floor: o.floor === "stone" ? "flag" : "wood", room: g === "wood" || o.door === null ? 0 : g === "plaster" ? SURF_ROOM + 1 : SURF_ROOM };
    // (a tiled floor is boards now: it sounds like boards under the feet, b.floorKind)
    try { const r = hall0(o); if (o.floor === "tiles") hall.floor = "wood"; return r; } finally { SURF.hall = null; }
  });
}
// surfstat: how many boxes each material took, what the tiles measure, and what a frame costs (draw calls, triangles, the time of 5 renders)
if (SURF_STAT) setTimeout(() => {
  const gl = R.getContext(), t0 = performance.now(); let calls = 0, tris = 0;
  for (let i = 0; i < 5; i++) { R.render(scene, cam); calls = R.info.render.calls; tris = R.info.render.triangles; gl.finish(); }
  document.body.dataset.surf = JSON.stringify({ boxes: SURF.n, calls, tris, ms5: Math.round(performance.now() - t0), programs: R.info.programs.length, stat: SURF.stat, from: [...SURF_STAT].sort((a, b) => b[1] - a[1]).slice(0, 400) });
}, 5000);
}
