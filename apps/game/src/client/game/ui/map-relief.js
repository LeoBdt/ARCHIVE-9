import { $, REDUCED, T, V } from "../engine/boot.js";
import { UI2 } from "../ui2/state.js";
import { CH } from "../data/server-data.js";
import { R, S, hv, scene, simT } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { SLOTS } from "../world/town.js";
import { RL } from "../world/relief.js";
import { groundAt, groundPoint, mountAt } from "../world/land.js";
import { kc } from "./info-sheet.js";
import { buildings } from "../world/buildings.js";
import { SECRETS } from "../world/surroundings.js";
import { player, visitors } from "../actors/people.js";
import { salons } from "../data/flows.js";
import { leaveSt, mapOpen, shown, unfollow } from "../camera/views.js";
import { OPT } from "./options.js";
import { PROGRESS, SUBS, ZONES, landAt, locate } from "../world/places.js";
import { BIRD_NO, BIRD_WALK, MAP, PLACES, birdFound, birdKnows, mapLine, mapc, teleport, toggleMap } from "./map.js";
import { mapClean } from "../world/lights.js";
import { VOL } from "../camera/bird-flight.js";
import { add as addHtml, html, put } from "../../ui/html.ts";

/* ---------- the map, proposal A « Maquette en relief » (chosen 27/12): the kingdom as a relief model seen from above, pins as boxes ----------
   Two shots from straight above when it opens (colours, like the old map; then the height of whatever is on top), one mesh, one texture,
   its own small renderer. Rebuilt when the places, what you know of them or the hour change, and after 30 s like the old shot.
   The frame is the game's (#map): the place under the mouse and the lands beside it.
   #mapknow=all: as if every land and place were known (captures; nothing is saved). #maphover=part of a name. */
export let MAP3;

export function init() {
/* ---------- the map, proposal A « Maquette en relief » (chosen 27/12): the kingdom as a relief model seen from above, pins as boxes ----------
   Two shots from straight above when it opens (colours, like the old map; then the height of whatever is on top), one mesh, one texture,
   its own small renderer. Rebuilt when the places, what you know of them or the hour change, and after 30 s like the old shot.
   The frame is the game's (#map): the place under the mouse and the lands beside it.
   #mapknow=all: as if every land and place were known (captures; nothing is saved). #maphover=part of a name. */
MAP3 = { pretend: hv("mapknow"), builds: 0 };
{
  const WN = 440, WO = -220, MS = 640; // the world's side in metres and its corner; the map's side in the frame (px of a 1440 × 900 game)
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const h2 = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  const fr = (v, d = 1) => v.toFixed(d).replace(".", ",");
  const wk = (x, z) => clamp(Math.floor(x) - WO, 0, WN - 1) + clamp(Math.floor(z) - WO, 0, WN - 1) * WN;

  /* --- the world as grids of 1 m cells: ground, top, colour, which building, rock; the land of each 2 m cell --- */
  const W = { n: 0, at: -99, key: "", gKey: null, g: new Float32Array(WN * WN), t: new Float32Array(WN * WN), col: new Uint8ClampedArray(WN * WN * 4), wall: new Uint16Array(WN * WN), rock: new Uint8Array(WN * WN), zone: null, rt: null, buf: null, ms: 0 };
  // a material that writes the height of what it draws (and 1 where something was drawn)
  const HM = new T.ShaderMaterial({ vertexShader: "varying float vY;\n#include <common>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\nvec4 wp=vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nwp=modelMatrix*wp;vY=wp.y;}", fragmentShader: "varying float vY;void main(){gl_FragColor=vec4(vY,1.0,0.0,1.0);}", side: T.DoubleSide });
  const zoneAt = (k) => W.zone[((k % WN) >> 1) + (((k / WN) | 0) >> 1) * (WN / 2)];
  function world(maxAge = 30) {
    const key = [S.phase, buildings.length, buildings.filter((b) => b.c?.site).length].join("/");
    if (W.n && key === W.key && simT - W.at <= maxAge) return W;
    const t0 = performance.now();
    // the lands never move: once
    if (!W.zone) { const n = WN / 2; W.zone = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) W.zone[i + j * n] = ZONES.indexOf(locate(groundPoint(i * 2 + WO + 1, j * 2 + WO + 1)).zone); }
    // the ground: again when the relief is switched (Options)
    if (W.gKey !== !!RL.g) { W.gKey = !!RL.g; for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) { const x = i + WO + 0.5, z = j + WO + 0.5, k = i + j * WN; W.g[k] = groundAt(x, z); W.rock[k] = mountAt(x, z) > 0 ? 1 : 0; } }
    // the two shots, the map's own way (mapClean, 82-lights.js)
    const rt = (W.rt ??= new T.WebGLRenderTarget(WN, WN, { type: T.HalfFloatType })), buf = (W.buf ??= new Uint16Array(WN * WN * 4)), back = mapClean(), F = T.DataUtils.fromHalfFloat;
    R.setRenderTarget(rt); R.render(scene, MAP.cam); R.readRenderTargetPixels(rt, 0, 0, WN, WN, buf);
    for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) { const s = ((WN - 1 - j) * WN + i) * 4, d = (j * WN + i) * 4; for (let c = 0; c < 3; c++) W.col[d + c] = 255 * Math.min(1, Math.max(0, F(buf[s + c]))) ** (1 / 2.2); }
    scene.overrideMaterial = HM; R.render(scene, MAP.cam); R.readRenderTargetPixels(rt, 0, 0, WN, WN, buf); scene.overrideMaterial = null; R.setRenderTarget(null); back();
    for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) { const s = ((WN - 1 - j) * WN + i) * 4, k = j * WN + i; W.t[k] = Math.max(W.g[k], F(buf[s + 1]) > 0.5 ? F(buf[s]) : -99); }
    // which building stands on a cell (its number + 1): its walls get their own colour on the model
    W.wall.fill(0);
    buildings.forEach((b, bi) => { if ((b.roofH ?? 0) < 0) return; for (let z = Math.floor(b.z0); z < b.z0 + b.d; z++) for (let x = Math.floor(b.x0); x < b.x0 + b.w; x++) { const i = x - WO, j = z - WO; if (i >= 0 && j >= 0 && i < WN && j < WN) W.wall[i + j * WN] = bi + 1; } });
    W.key = key; W.at = simT; W.n++; W.ms = performance.now() - t0;
    return W;
  }
  MAP3.world = world; MAP3.topAt = (x, z) => W.t[wk(x, z)];

  /* --- the kingdom as one mesh: a column per cell, its top coloured by the shot. One geometry, one texture, no light (the shading is in the vertex colours) --- */
  const TEX_W = 448; // 440 texels of the shot + a white column for the faces that have their own colour (walls, the model's edge)
  const U_WHITE = 444.5 / TEX_W;
  const SHADE = { top: 1, e: 0.74, w: 0.6, s: 0.84, n: 0.55 };
  const LIN = new Uint8Array(256).map((_, v) => Math.round(255 * (v / 255) ** 2.2)), lin = (v) => LIN[clamp(Math.round(v), 0, 255)];
  const WALLS = { salon: "#e6dfcc", private: "#7d5a36", keep: "#8d8d98", def: "#9a9aa6" };
  // tops merged by runs of equal height along x; a side wherever the neighbour is lower, cut in two where a wall ends and its roof begins
  function fieldGeo({ n, cell, H, wallTop, wallCol, base = null, edgeCol = [90, 70, 50] }) {
    const pos = [], uv = [], col = [], idx = [];
    const quad = (a, b, c, d, ua, ub, uc, ud, c0, c1) => {
      const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); uv.push(...ua, ...ub, ...uc, ...ud);
      col.push(c0[0], c0[1], c0[2], c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], c1[0], c1[1], c1[2]); idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    const X = (i) => WO + i * cell, tu = (i) => (i * cell) / TEX_W, tv = (j) => 1 - (j * cell) / WN, at = (i, j) => (i < 0 || j < 0 || i >= n || j >= n ? -Infinity : H[i + j * n]);
    const W1 = [255, 255, 255];
    for (let j = 0; j < n; j++) for (let i = 0, from = 0; i < n; i++) {
      const h = H[i + j * n];
      if (i === n - 1 || H[i + 1 + j * n] !== h) { if (h > -1e9) quad([X(from), h, X(j)], [X(from), h, X(j + 1)], [X(i + 1), h, X(j + 1)], [X(i + 1), h, X(j)], [tu(from), tv(j)], [tu(from), tv(j + 1)], [tu(i + 1), tv(j + 1)], [tu(i + 1), tv(j)], W1, W1); from = i + 1; }
    }
    // sides: dir 0 +x (east), 1 -x, 2 +z (south), 3 -z
    for (let dir = 0; dir < 4; dir++) {
      const dx = dir === 0 ? 1 : dir === 1 ? -1 : 0, dz = dir === 2 ? 1 : dir === 3 ? -1 : 0, sh = [SHADE.e, SHADE.w, SHADE.s, SHADE.n][dir];
      for (let a = 0; a < n; a++) for (let b = 0, from = 0; b < n; b++) {
        const ci = (t) => (dx ? a : t), cj = (t) => (dx ? t : a), i = ci(from), j = cj(from), h = at(i, j), k = i + j * n;
        let hn = at(i + dx, j + dz); const edge = hn === -Infinity;
        const same = b < n - 1 && at(ci(b + 1), cj(b + 1)) === h && at(ci(b + 1) + dx, cj(b + 1) + dz) === hn && wallTop[ci(b + 1) + cj(b + 1) * n] === wallTop[k] && wallCol[ci(b + 1) + cj(b + 1) * n] === wallCol[k];
        if (same) continue;
        const to = b + 1;
        if (h > -1e9 && (edge ? base !== null : hn < h)) {
          if (edge) hn = base;
          // the face's line in x,z, and the texels of the cells it belongs to
          const p0 = dx ? [X(i + (dx > 0 ? 1 : 0)), X(from)] : [X(from), X(j + (dz > 0 ? 1 : 0))], p1 = dx ? [p0[0], X(to)] : [X(to), p0[1]];
          const u0 = dx ? [tu(i + 0.5), tv(from)] : [tu(from), tv(j + 0.5)], u1 = dx ? [u0[0], tv(to)] : [tu(to), u0[1]];
          const band = (y0, y1, own) => {
            if (y1 <= y0) return; const c1 = own ? own.map((v) => v * sh) : [255 * sh, 255 * sh, 255 * sh], c0 = c1.map((v) => v * 0.8), w = [U_WHITE, 0.5];
            quad([p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], own ? w : u0, own ? w : u1, own ? w : u1, own ? w : u0, c0, c1);
          };
          if (edge) { band(hn, Math.min(h, hn + 3), edgeCol.map((v) => v * 0.6)); band(hn + 3, h, edgeCol); }
          else { const wt = Math.min(h, wallTop[k]); if (wt > hn) { band(hn, wt, wallCol[k]); band(wt, h, null); } else band(hn, h, null); }
        }
        from = to;
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("uv", new T.BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute("color", new T.BufferAttribute(new Uint8Array(col.map(lin)), 3, true)); g.setIndex(new T.BufferAttribute(new Uint32Array(idx), 1));
    return g;
  }
  // the texture: the shot, lifted a little (the model has no light of its own); where the land is not known, slate
  function worldTexture(known) {
    const c = document.createElement("canvas"); c.width = TEX_W; c.height = WN; const x = c.getContext("2d"), im = x.createImageData(TEX_W, WN), s = W.col, d = im.data;
    const L = new Uint8Array(256); for (let v = 0; v < 256; v++) L[v] = Math.min(255, 255 * (v / 255) ** 0.8 * 1.06);
    for (let j = 0; j < WN; j++) for (let i = 0; i < TEX_W; i++) {
      const o = (j * TEX_W + i) * 4; d[o + 3] = 255;
      if (i >= WN) { d[o] = d[o + 1] = d[o + 2] = 255; continue; }
      const k = j * WN + i;
      if (!known[zoneAt(k)]) { const v = ((i >> 2) + (j >> 2)) & 1 ? 0 : 5, r = W.rock[k] ? 8 : 0; d[o] = 38 + v + r; d[o + 1] = 38 + v + r; d[o + 2] = 50 + v + r; continue; }
      d[o] = L[s[k * 4]]; d[o + 1] = L[s[k * 4 + 1]]; d[o + 2] = L[s[k * 4 + 2]];
    }
    x.putImageData(im, 0, 0);
    const t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipmapLinearFilter; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  // heights of a miniature: the benches of the countryside are raised (3 m of relief on 440 m would not read), the mountains are held down (84 m would hide the land behind them)
  const miniG = (g) => (g <= 0 ? g * 1.5 : g <= 4 ? g * 2.4 : 9.6 + (g - 4) * 0.34);
  function miniField(cell, known) {
    const n = WN / cell, H = new Float32Array(n * n), wallTop = new Float32Array(n * n), wallCol = new Array(n * n).fill(null);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let h = -Infinity, wb = 0, zk = 0;
      for (let b = 0; b < cell; b++) for (let a = 0; a < cell; a++) {
        const k = i * cell + a + (j * cell + b) * WN, g = W.g[k], kn = known[zoneAt(k)];
        const v = kn ? miniG(g) + Math.max(0, W.t[k] - g) * 0.9 : Math.min(miniG(Math.max(0, g)), 5);
        if (v > h) { h = v; zk = kn; } if (kn && W.wall[k]) wb = W.wall[k];
      }
      const o = i + j * n;
      H[o] = Math.round(h * 4) / 4;
      if (wb && zk) { const b = buildings[wb - 1], rh = b.roofH ?? 0; wallTop[o] = b.h * 0.9; wallCol[o] = hex(WALLS[b.kind === "salon" || b.kind === "private" ? b.kind : b.kind === "keep" ? "keep" : "def"]); if (b.kind === "salon" && rh < 1) { wallCol[o] = null; wallTop[o] = 0; } }
    }
    return { n, cell, H, wallTop, wallCol };
  }
  // the height of the miniature at a point (where a pin stands)
  const miniTop = (F, x, z) => { const i = clamp(Math.floor((x - WO) / F.cell), 0, F.n - 1), j = clamp(Math.floor((z - WO) / F.cell), 0, F.n - 1), h = F.H[i + j * F.n]; return h > -1e9 ? h : 0; };
  // a bunch of boxes as one geometry: [x, y, z, w, h, d, "#hex"] with x, z the middle and y the foot
  function boxesGeo(list) {
    const pos = [], col = [], idx = [];
    for (const [x, y, z, w, h, d, c] of list) {
      const [r, g, b] = hex(c), x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
      const F = [[[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], 1], [[x1, y, z0], [x1, y1, z0], [x1, y1, z1], [x1, y, z1], SHADE.e], [[x0, y, z1], [x0, y1, z1], [x0, y1, z0], [x0, y, z0], SHADE.w], [[x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], SHADE.s], [[x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], SHADE.n], [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], 0.5]];
      for (const [a, b2, c2, d2, s] of F) { const o = pos.length / 3; pos.push(...a, ...b2, ...c2, ...d2); for (let k = 0; k < 4; k++) col.push(r * s, g * s, b * s); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("color", new T.BufferAttribute(new Uint8Array(col.map(lin)), 3, true)); g.setIndex(idx);
    return g;
  }
  const BOXMAT = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
  const boxes = (list) => new T.Mesh(boxesGeo(list), BOXMAT);
  // clouds over the lands nobody has walked yet: flat slabs, two boxes each. None right over a pin: every place of the map stays in sight
  // (the frame names it, and says why the bird does not go there yet)
  function fogClouds(known, y0, pins) {
    const list = [];
    for (let z = WO + 12; z < -WO; z += 24) for (let x = WO + 12; x < -WO; x += 24) {
      const jx = x + (h2(x, z) - 0.5) * 12, jz = z + (h2(z, x + 7) - 0.5) * 12;
      if ([[0, 0], [9, 0], [-9, 0], [0, 7], [0, -7]].some(([a, b]) => known[zoneAt(wk(jx + a, jz + b))])) continue;
      const w = 16 + h2(x + 3, z) * 12, d = 11 + h2(x, z + 3) * 7, y = y0 + h2(x + 1, z + 1) * 5, c = ["#9a9cb6", "#8a8ca8", "#a8aac2"][Math.floor(h2(x + 5, z + 9) * 3)];
      if (pins.some((p) => Math.abs(p.pin[0] - jx) < w / 2 + 4 && Math.abs(p.pin[1] - jz) < d / 2 + 6)) continue;
      list.push([jx, y, jz, w, 2.5, d, c], [jx + (h2(x, z + 5) - 0.5) * 6, y + 2.5, jz, w * 0.55, 2, d * 0.6, "#c6c8da"]);
    }
    return list.length ? boxes(list) : new T.Group();
  }

  /* --- what the player knows (PROGRESS, 75-places.js) and the places of the map (PLACES, 80-map.js) --- */
  const all = () => MAP3.pretend === "all";
  const zoneKnown = (z) => all() || !!PROGRESS.zones[z.id];
  const placeKnown = (p) => all() || (p.sub ? !!PROGRESS.subs[p.sub.id] : zoneKnown(p.zone));
  const placeName = (p) => (placeKnown(p) ? p.name : "Lieu inconnu");
  const zoneName = (z) => (zoneKnown(z) ? z.name : "? ? ?");
  // read again each time: houses are built, renamed, shut while the game runs (89-town-life.js)
  const places = () => PLACES.map((pl, i) => { const b = pl[2], s = SUBS.find((x) => (b && x.b === b) || x.name === pl[0]) ?? null, q = b?.mid ?? pl[1]; return { i, pl, name: pl[0], to: pl[1], pin: [q.x, q.z], sub: s, zone: s ? s.zone : landAt(groundPoint(pl[1].x, pl[1].z)), salon: b?.kind === "salon" }; });
  const sigOf = (P) => P.map((p) => `${p.name}|${p.pin}|${+placeKnown(p)}`).join(";") + "/" + ZONES.map((z) => +zoneKnown(z)).join("") + "/" + SECRETS.filter((s) => s.found).length + "/" + CH.length + "/" + W.n;
  const tripLen = (p) => Math.hypot(p.to.x - player.position.x, p.to.z - player.position.z);

  /* --- the frame's map box: the model's canvas, and a sheet above it for the names (crisp text) --- */
  const box = document.createElement("div"); box.id = "map3box"; put(box, html`<canvas id="map3gl"></canvas><canvas id="map3ov"></canvas>`); mapc.before(box);
  const glc = box.firstChild, ov = box.lastChild; ov.width = ov.height = MS * 2; const oc = ov.getContext("2d"); oc.scale(2, 2);
  /* Packed pins (Léo, 28/12: « une règle quand c'est serré »). A head is 8 px on the page at least: a castle head's own size in the map as it opens.
     Two heads closer than 16 px (less than one head between them) become one box with their number; a click on it brings the model nearer until the
     closest two stand 24 px apart (WCAG 2.5.8, the smallest target), and the pins are themselves again. Measured in px of the page, at the turn
     and tilt you look from: as the map opens the closest two are 17 px apart (0, 17, 40 or 80 channels), so nothing is grouped then; tilted, 60 houses fall to 8 */
  const HEAD_PX = 8, PACK_PX = 16, CLEAR_PX = 24, NEAR_MAX = 8;
  // px of the 640 sheet for a metre at the middle of the map as it opens, and px of the page for one of the sheet
  const PPM = MS / (2 * Math.tan((13 * Math.PI) / 180) * 1075), onPage = () => (box.clientWidth || MS) / MS;
  // the model A of the choice page: its camera, its turn, its pins
  const A = {
    base: -9, edge: [74, 60, 48], fov: 26, dist: 1075, at: [0, 4, 16], orbit: { yaw: 0.7, pitch: [0.6, 1.25], start: 1.0 }, youTag: 16,
    label: { fg: "#fff", halo: "#0a0a0d", px: 10 }, labelUnknown: { fg: "#0a0a0d", halo: "#e9e9ee", px: 10 },
    // what you know stands tall and coloured, what you never entered is a grey stud
    pin(list, x, y, z, p, known) {
      if (!known) { list.push([x, y, z, 2.4, 2.4, 2.4, "#8d8d98"]); return [x, y + 2.4, z]; }
      const s = Math.max(p.salon ? 3.4 : 5.6, HEAD_PX / (PPM * onPage())), st = p.salon ? 4 : 8; list.push([x, y, z, 1.2, st, 1.2, "#16161c"], [x, y + st, z, s, s, s, p.salon ? "#f3f0e7" : "#f5d76e"]); return [x, y + st + s, z];
    },
    visitor(list, x, y, z) { list.push([x, y, z, 0.9, 6, 0.9, "#16161c"], [x, y + 6, z, 3, 3, 3, "#4aa3ff"]); },
    // you: a pole and an arrow lying flat, pointing +z, then turned the way you look
    you: () => [[0, 0, 0, 0.9, 9, 0.9, "#16161c"], ...[[0, 9, -2, 2.6, 1.6, 6], [0, 9, 2, 7, 1.6, 2], [0, 9, 4, 5, 1.6, 2], [0, 9, 6, 3, 1.6, 2], [0, 9, 7.6, 1.2, 1.6, 1.2]].map((b) => [...b, "#ff4757"])],
    hi: () => [[0, 0, 0, 7, 7, 7, "#ff4757"]],
  };
  UI2.map?.(A); // [ui2]
  const Z3 = { k: 1, to: 1, at: [0, 0], groups: [], hover: null }; // how near (1: the whole map), towards which point, the boxes of packed pins
  const M3 = { r: null, scene: null, cam: null, yaw: 0, pitch: A.orbit.start, F: null, P: [], heads: [], scr: [], hi: null, route: null, spin: [], vis: null, sig: "", hover: null, drag: null, run: false, ms: 0, tris: 0 };
  function init() {
    if (M3.r) return;
    M3.r = new T.WebGLRenderer({ canvas: glc, antialias: false, alpha: true }); M3.r.setPixelRatio(Math.min(2, devicePixelRatio)); M3.r.setSize(MS, MS, false);
    M3.cam = new T.PerspectiveCamera(A.fov, 1, 50, 4000);
  }
  const proj = (x, y, z) => { const v = V(x, y, z).project(M3.cam); return v.z > 1 ? null : [(v.x * 0.5 + 0.5) * MS, (-v.y * 0.5 + 0.5) * MS]; };
  function build(P) {
    const t0 = performance.now(); init();
    M3.scene?.traverse((m) => m.geometry?.dispose()); M3.tex?.dispose();
    const scene = (M3.scene = new T.Scene()), known = ZONES.map(zoneKnown), F = (M3.F = miniField(2, known)), top = (x, z) => miniTop(F, x, z);
    M3.tex = worldTexture(known);
    scene.add(new T.Mesh(fieldGeo({ ...F, base: A.base, edgeCol: A.edge }), new T.MeshBasicMaterial({ map: M3.tex, vertexColors: true, side: T.DoubleSide })));
    M3.clouds = fogClouds(known, 8, P); scene.add(M3.clouds);
    // the pins: one per place of the map, whatever their number
    M3.P = P; M3.heads = []; M3.spin = []; M3.pins = [];
    for (const p of P) { const [x, z] = p.pin, list = []; M3.heads[p.i] = A.pin(list, x, top(x, z), z, p, placeKnown(p)); scene.add((M3.pins[p.i] = boxes(list))); }
    for (const s of SECRETS) if (s.found) { const m = boxes([[0, 0, 0, 3.4, 3.4, 3.4, "#e0a81c"]]); m.position.set(s.at.x, top(s.at.x, s.at.z) + 7, s.at.z); m.userData.y = m.position.y; scene.add(m); M3.spin.push(m); }
    // the other visitors and you move: placed every frame
    M3.visitor = () => { const l = []; A.visitor(l, 0, 0, 0); const m = boxes(l); scene.add(m); return m; }; M3.vis = visitors.map(M3.visitor);
    M3.you = boxes(A.you()); scene.add(M3.you);
    M3.hi = boxes(A.hi()); M3.hi.visible = false; scene.add(M3.hi);
    M3.route = new T.InstancedMesh(new T.BoxGeometry(2, 2, 2), new T.MeshBasicMaterial({ color: 0x5ef1ff }), 22); M3.route.frustumCulled = false; scene.add(M3.route);
    M3.yaw = clamp(M3.yaw, -A.orbit.yaw, A.orbit.yaw);
    if (M3.hover) M3.hover = P.find((p) => p.pl === M3.hover.pl) ?? null;
    M3.ms = performance.now() - t0; MAP3.builds++;
  }

  /* --- drawing helpers of the sheet (640 × 640) --- */
  function tag(text, x, y, { fg = "#e9e9ee", bg = "#0d0d12", bd = "#e9e9ee", px = 10, up = 22 } = {}) {
    if (UI2.mapTag) return UI2.mapTag(oc, text, x, y, { fg, bg, bd, px, up, MS }); // [ui2]
    oc.font = `${px}px "Silkscreen",monospace`; const t = text.toUpperCase(), w = Math.ceil(oc.measureText(t).width) + 12, h = px + 8;
    const u = Math.round(clamp(x - w / 2, 4, MS - 4 - w)), v = Math.round(y - up - h < 4 ? y + up - 6 : y - up - h);
    oc.fillStyle = bg; oc.fillRect(u, v, w, h); oc.strokeStyle = bd; oc.lineWidth = 2; oc.strokeRect(u + 1, v + 1, w - 2, h - 2); oc.fillStyle = fg; oc.textAlign = "left"; oc.textBaseline = "middle"; oc.fillText(t, u + 6, v + h / 2 + 1);
  }
  function inkText(text, x, y, { fg = "#fff", halo = "#0a0a0d", px = 10, bold = true, ls = 1 } = {}) {
    if (UI2.mapInk) return UI2.mapInk(oc, text, x, y, { fg, halo, px }); // [ui2]
    oc.font = `${bold ? 700 : 400} ${px}px "Silkscreen",monospace`; oc.textAlign = "center"; oc.textBaseline = "middle"; if ("letterSpacing" in oc) oc.letterSpacing = ls + "px";
    const t = text.toUpperCase(); oc.lineJoin = "miter"; oc.lineWidth = 4; oc.strokeStyle = halo; oc.strokeText(t, Math.round(x), Math.round(y)); oc.fillStyle = fg; oc.fillText(t, Math.round(x), Math.round(y)); if ("letterSpacing" in oc) oc.letterSpacing = "0px";
  }
  // which pins are packed right now: each joins the first box less than PACK_PX away, else starts its own. The box stands on its first pin, so two are never closer
  function packPins() {
    const min = PACK_PX / onPage(), G = [];
    for (const p of M3.P) { const s = M3.scr[p.i]; if (!s) continue; const g = G.find((o) => Math.hypot(o.s[0] - s[0], o.s[1] - s[1]) < min); if (g) g.l.push(p); else G.push({ s, l: [p] }); }
    for (const g of G) for (const p of g.l) M3.pins[p.i].visible = g.l.length < 2;
    Z3.groups = G; if (Z3.hover) Z3.hover = G.find((g) => g.l.length > 1 && g.l[0] === Z3.hover.l[0]) ?? null;
  }
  // nearer to a box, until its closest two are CLEAR_PX apart
  function nearTo(g) {
    let d = 1e9; for (const a of g.l) for (const b of g.l) if (a !== b) d = Math.min(d, Math.hypot(M3.scr[a.i][0] - M3.scr[b.i][0], M3.scr[a.i][1] - M3.scr[b.i][1]));
    const mid = (k) => g.l.reduce((t, p) => t + p.pin[k], 0) / g.l.length; Z3.at = [mid(0), mid(1)]; Z3.to = clamp((Z3.to * CLEAR_PX * 1.05) / onPage() / Math.max(d, 1), 1, NEAR_MAX); Z3.hover = null; setHover(null); panel();
  }
  const wholeMap = () => { Z3.to = 1; panel(); };
  const M4 = new T.Matrix4();
  function frame3(t) {
    const cam = M3.cam, tg = M3.hover, F = M3.F, top = (x, z) => miniTop(F, x, z);
    // a square turned shows its corners: step back by what the turn adds to its width
    const dist = A.dist * (Math.abs(Math.cos(M3.yaw)) + Math.abs(Math.sin(M3.yaw))) ** 0.85;
    Z3.k += (Z3.to - Z3.k) * (REDUCED ? 1 : 0.16); if (Math.abs(Z3.to - Z3.k) < 0.01) Z3.k = Z3.to;
    if (Z3.k > 1) { const w = 1 - 1 / Z3.k, D = dist / Z3.k, n = Z3.to > 1 ? w / (1 - 1 / Z3.to) : w, x = lerp(A.at[0], Z3.at[0], Math.min(1, n)), z = lerp(A.at[2], Z3.at[1], Math.min(1, n)); cam.position.set(x + D * Math.sin(M3.yaw) * Math.cos(M3.pitch), A.at[1] + D * Math.sin(M3.pitch), z + D * Math.cos(M3.yaw) * Math.cos(M3.pitch)); cam.lookAt(x, A.at[1], z); cam.updateMatrixWorld(); }
    else cam.position.set(A.at[0] + dist * Math.sin(M3.yaw) * Math.cos(M3.pitch), A.at[1] + dist * Math.sin(M3.pitch), A.at[2] + dist * Math.cos(M3.yaw) * Math.cos(M3.pitch)); if (Z3.k <= 1) { cam.lookAt(A.at[0], A.at[1], A.at[2]); cam.updateMatrixWorld(); }
    for (const p of M3.P) { const q = M3.heads[p.i]; M3.scr[p.i] = q ? proj(q[0], q[1], q[2]) : null; }
    packPins();
    for (const m of M3.spin) { m.rotation.y = t * 1.5; m.position.y = m.userData.y + Math.sin(t * 3 + m.position.x) * 0.6; }
    M3.clouds.position.x = Math.sin(t * 0.25) * 2.5;
    const me = player.position, you = M3.you; you.position.set(me.x, top(me.x, me.z), me.z); you.rotation.y = player.rotation.y;
    visitors.forEach((v, i) => { const m = (M3.vis[i] ??= M3.visitor()); m.visible = true; m.position.set(v.position.x, top(v.position.x, v.position.z), v.position.z); }); for (let i = visitors.length; i < M3.vis.length; i++) M3.vis[i].visible = false; // (players come and go)
    const h = tg && M3.heads[tg.i]; M3.hi.visible = !!h; if (h) M3.hi.position.set(h[0], h[1] + 1.5 + Math.abs(Math.sin(t * 4)) * 2.5, h[2]);
    // the way the bird would take: a line of dots from you to the place under the mouse
    const fly = !!h && birdFound() && birdKnows(tg.zone, tg.sub, tg.pl.walk); M3.route.visible = fly;
    if (fly) { const a = you.position, n = M3.route.count, H = clamp(tripLen(tg) * 0.28, 13, 38); for (let i = 0; i < n; i++) { const u = (i + ((t * 0.8) % 1)) / n; M4.makeTranslation(lerp(a.x, h[0], u), lerp(a.y + 8, h[1], u) + Math.sin(Math.PI * u) * H, lerp(a.z, h[2], u)); M3.route.setMatrixAt(i, M4); } M3.route.instanceMatrix.needsUpdate = true; }
    M3.r.render(M3.scene, cam); M3.tris = M3.r.info.render.triangles;
    // the sheet: the lands' names, the other visitors, you, the place under the mouse
    oc.clearRect(0, 0, MS, MS);
    for (const g of Z3.groups) if (g.l.length > 1) { const on = g === Z3.hover, e = 1 / onPage(); tag(String(g.l.length), g.s[0], g.s[1], { fg: on ? "#fff" : "#0a0a0d", bg: on ? "#b3202f" : "#f3f0e7", bd: "#0a0a0d", px: 10 * e, up: -9 * e }); }
    for (const z of ZONES) { const ok = zoneKnown(z), s = proj(z.at[0], top(z.at[0], z.at[1]) + (ok ? 20 : 16), z.at[1]); if (s) inkText(ok ? z.name : "? ? ?", s[0], s[1], ok ? A.label : A.labelUnknown); }
    for (const v of visitors) { const s = proj(v.position.x, top(v.position.x, v.position.z) + 13, v.position.z); if (s && v.userData?.name) inkText(v.userData.name, s[0], s[1], { fg: "#7cc0ff", px: 8, bold: false }); }
    const s = proj(you.position.x, you.position.y + A.youTag, you.position.z); if (s) tag("Vous", s[0], s[1], { fg: "#0a0a0d", bg: "#ff4757", bd: "#0a0a0d", px: 8, up: 0 });
    if (tg && M3.scr[tg.i]) tag(placeName(tg), M3.scr[tg.i][0], M3.scr[tg.i][1], { up: 16 });
  }
  function loop() { if (!mapOpen() || !shown()) { M3.run = false; return; } frame3(performance.now() / 1000); requestAnimationFrame(loop); }

  /* --- beside the map: the place under the mouse, what a click does, then the lands and what you know of each --- */
  function panel(knock = false) {
    const p = M3.hover, g = Z3.hover, hvEl = $("#maphv"), bird = birdFound(), goes = bird && (!p || birdKnows(p.zone, p.sub, p.pl.walk));
    if (g) put(hvEl, html`<small>${g.l.length} lieux</small><span>${g.l.map((x) => placeName(x)).join(", ")}</span><div class="do">${kc("Clic", "dk")}s'approcher</div>`);
    else if (!p) put(hvEl, bird ? html`<span>${mapLine(null)}</span>` : html`<p class="no">${mapLine(null)}</p>`);
    else {
      const d = tripLen(p);
      put(hvEl, html`${[html`<small>Lieu</small><b>${placeName(p)}</b><span>${zoneName(p.zone)}</span><span>${Math.round(d)} m${goes ? ` · ${fr(VOL.dur(d).total)} s de vol` : ""}</span>`,
        goes ? html`<div class="do">${kc("Clic", "dk")}y voler</div>` : bird ? html`<p class="no">${p.pl.walk ? BIRD_WALK : BIRD_NO}</p>` : html`<p class="no">Il manque l'oiseau pour y voler${knock ? ". Il est caché quelque part dans le Royaume" : ""}</p>`]}`);
    }
    if (Z3.to > 1) { addHtml(hvEl, html`<button id="mapall">Voir toute la carte</button>`); $("#mapall").onclick = wholeMap; }
    if (OPT.devFly) addHtml(hvEl, html`<p class="no">Voyage de dev activé dans les options : l'oiseau va partout</p>`);
    put($("#maplg"), html`${[html`<h4>Contrées</h4>${ZONES.map((z) => { const got = z.subs.filter((s) => all() || PROGRESS.subs[s.id]).length, ok = zoneKnown(z); return html`<div class="${p && p.zone === z ? "on" : ""}"><i data-css="background:${ok ? z.color : "#0a0a0d"}"></i>${ok ? z.name : "? ? ?"}<b>${got}/${z.subs.length}</b></div>`; })}`,
      CH.length > SLOTS.length ? html`<div class="more"><i data-css="background:#5a3a1e"></i>Salons au panneau<b>${CH.length - SLOTS.length}</b></div>` : ""]}`);
  }
  // the box of packed pins, or the pin alone, under the mouse: the nearest within 16 px
  function boxAt(x, y) { let best = null, bd = 16 / onPage(); for (const g of Z3.groups) { const d = Math.hypot(g.s[0] - x, g.s[1] - y); if (d < bd) { bd = d; best = g; } } return best; }
  const pickAt = (x, y) => { const g = boxAt(x, y); return g?.l.length === 1 ? g.l[0] : null; };
  const mpos = (e) => { const r = box.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * MS, ((e.clientY - r.top) / r.height) * MS]; };
  const setHover = (p, knock = false) => { if (p !== M3.hover || knock) { M3.hover = p; panel(knock); } };
  box.onpointerdown = (e) => { const [x, y] = mpos(e); M3.drag = { x, y, moved: 0, yaw: M3.yaw, pitch: M3.pitch }; try { box.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } };
  box.onpointermove = (e) => {
    const [x, y] = mpos(e), d = M3.drag;
    // a drag turns the model
    if (d) { d.moved = Math.max(d.moved, Math.hypot(x - d.x, y - d.y)); if (d.moved > 4) { M3.yaw = clamp(d.yaw - (x - d.x) * 0.006, -A.orbit.yaw, A.orbit.yaw); M3.pitch = clamp(d.pitch + (y - d.y) * 0.005, A.orbit.pitch[0], A.orbit.pitch[1]); return; } }
    const g = boxAt(x, y), many = g?.l.length > 1 ? g : null; if (many?.l[0] !== Z3.hover?.l[0]) { Z3.hover = many; M3.hover = null; panel(); }
    if (!many) setHover(pickAt(x, y));
  };
  box.onpointerup = (e) => {
    const d = M3.drag; M3.drag = null; if (!d || d.moved > 4) return;
    const [x, y] = mpos(e), g = boxAt(x, y); if (g?.l.length > 1) { snd("metalClick", null, 0.4); return nearTo(g); }
    const p = pickAt(x, y); if (!p) return;
    // a click on a pin: the bird takes you there, as on the old map (a place you know; else, or without the bird, the frame says what is missing)
    if (!birdFound() || !birdKnows(p.zone, p.sub, p.pl.walk)) { setHover(p, true); return snd("metalLatch", null, 0.5, 0.7); }
    if (S.st) leaveSt(); unfollow(); teleport(p.to); if (mapOpen()) toggleMap();
  };
  box.onpointerleave = () => { if (!M3.drag) { Z3.hover = null; M3.hover = null; panel(); } };

  /* --- called by drawMap (80-map.js): when the map opens, twice a second while it is open, when the progress is reset --- */
  MAP3.draw = () => {
    $("#map").classList.add("m3");
    const P = places(); world(); const sig = sigOf(P) + "/" + Math.round(onPage() * 20);
    if (sig !== M3.sig) { build(P); M3.sig = sig; panel(); }
    if (!M3.run && mapOpen()) { M3.run = true; M3.pitch = A.orbit.start; Z3.k = Z3.to = 1; Z3.hover = null; panel(); requestAnimationFrame(loop); }
    return true;
  };
  // Ready before you ask: the first opening compiled every material again for the shot (up to 3 s of frozen game). Now under the loading screen
  // (90-loop.js): the shaders are sent to the card before the first frame, then the map is made once, closed
  MAP3.warm = {
    send() { if (!shown()) return; W.rt ??= new T.WebGLRenderTarget(WN, WN, { type: T.HalfFloatType }); const back = mapClean(); R.setRenderTarget(W.rt); R.compile(scene, MAP.cam); R.setRenderTarget(null); back(); },
    make() { if (MAP3.draw() && M3.sig) { M3.pitch = A.orbit.start; frame3(0); } },
  };
  // test hooks. hover: the place whose name holds this text is under the mouse. check: what is drawn, measured (97-zz-mapcheck.js)
  MAP3.hover = (name) => { setHover(M3.P.find((p) => p.name.toLowerCase().includes(name.toLowerCase())) ?? null); };
  MAP3.check = () => {
    MAP3.draw(); const out = { salons: CH.length, housed: salons().length, places: M3.P.length, pins: 0, known: 0, studs: 0, builds: MAP3.builds, shots: W.n, tris: 0, shotMs: Math.round(W.ms), buildMs: Math.round(M3.ms) };
    for (const p of M3.P) if (M3.heads[p.i]) { out.pins++; if (placeKnown(p)) out.known++; else out.studs++; }
    // the smallest distance between two pin heads, in px of the 640 px map: as it opens, then turned and tilted as far as it goes
    const near = (yaw, pitch) => { M3.yaw = yaw; M3.pitch = pitch; frame3(0); let bd = 1e9, pair = ""; const P = M3.P.filter((p) => M3.scr[p.i]); for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = M3.scr[P[i].i], b = M3.scr[P[j].i], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < bd) { bd = d; pair = `${P[i].name} / ${P[j].name}`; } } return [+bd.toFixed(1), pair]; };
    [out.minPxTilted, out.pairTilted] = near(A.orbit.yaw, A.orbit.pitch[0]); [out.minPx, out.pair] = near(0, A.orbit.start);
    // as it is drawn: the boxes, how many pins they hold, the closest two of what is left, the smallest head (px of the page), at both ends of the turn
    const packed = (yaw, pitch) => { M3.yaw = yaw; M3.pitch = pitch; frame3(0); const G = Z3.groups, q = onPage(); let d = 1e9; G.forEach((a, i) => G.forEach((b, j) => { if (i < j) d = Math.min(d, Math.hypot(a.s[0] - b.s[0], a.s[1] - b.s[1]) * q); })); return { alone: G.filter((g) => g.l.length < 2).length, boxes: G.filter((g) => g.l.length > 1).map((g) => g.l.length), pins: G.reduce((t, g) => t + g.l.length, 0), closest: +d.toFixed(1), page: Math.round(q * MS) }; };
    out.tilted = packed(A.orbit.yaw, A.orbit.pitch[0]);
    { const g = Z3.groups.find((x) => x.l.length > 1); if (g) { const L = g.l; nearTo(g); Z3.k = Z3.to; frame3(0); out.near = { k: +Z3.k.toFixed(2), of: L.length, alone: L.filter((p) => Z3.groups.some((x) => x.l.length === 1 && x.l[0] === p)).length, inside: L.filter((p) => { const s = M3.scr[p.i]; return s && s[0] > 0 && s[1] > 0 && s[0] < MS && s[1] < MS; }).length }; Z3.k = Z3.to = 1; panel(); } }
    out.open = packed(0, A.orbit.start);
    out.tris = M3.tris; out.offMap = M3.P.filter((p) => { const s = M3.scr[p.i]; return !s || s[0] < 0 || s[1] < 0 || s[0] > MS || s[1] > MS; }).length;
    return out;
  };
  // (where a pin's head is on the page, for a test that moves the mouse there)
  MAP3.pinAt = (name) => { const p = M3.P.find((q) => q.name.toLowerCase().includes(name.toLowerCase())), s = p && M3.scr[p.i], r = box.getBoundingClientRect(); return s ? [r.left + (s[0] / MS) * r.width, r.top + (s[1] / MS) * r.height] : null; };
  MAP3.boxOnPage = () => { const g = [...Z3.groups].sort((a, b) => b.l.length - a.l.length)[0], r = box.getBoundingClientRect(); return g?.l.length > 1 ? [r.left + (g.s[0] / MS) * r.width, r.top + (g.s[1] / MS) * r.height] : null; };
  MAP3.hovered = () => M3.hover?.name ?? null;
  if (hv("maphover")) setTimeout(() => MAP3.hover(hv("maphover")), 400);
}
}
