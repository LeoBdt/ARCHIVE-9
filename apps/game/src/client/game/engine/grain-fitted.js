import { T } from "./boot.js";
import { FACES, HASH, LAMPS, R, Vox, scene } from "./three-setup.js";
import { MTILE, MTILE_DEF, MTILE_IDX } from "./tiles.js";
import { SURF, SURF_FAMS, SURF_STAT, SURF_TILE, surfAs, surfGuess, surfOf, surfRoof, surfShade, set_surfOf, set_surfShade } from "./surfaces.js";
import { NS_M } from "./surfaces-nature.js";
import { deco } from "../world/land.js";
import { bench, fountain, set_bench, set_fountain } from "../world/square-paving.js";

/* ---------- grain3: a material on what was still flat colour (pennants, tents' canvas, benches, lamps' glass, the fountain's water, thin wood, roofs, rugs) ----------
   Two ways, neither adds a triangle:
   - a tile laid as 12-surfaces.js lays the others (in the mesh's own space), on boxes its rules left flat: g3Rule() below says which;
   - a drawing fitted to one box (g3Fit), for what must know its own edges: a hem, the seams of a canvas, the planks of a seat and their end grain, the
     leading of a lamp. Each vertex carries where it is on its face and the face's size (attribute `g3`: u, v, width, height in 1/512 m), and `surf`
     carries 41 + (drawing × 16 + edges hemmed) × 6, past the numbers of the tiles and of the rooms.
   All drawn at 32 points a metre, in the cloth3, water3, tim3 and cloth2 tiles (11-tiles.js).
   Hash: grain3stat (what is still flat, by the line that builds it: tools/grain3.sh). */
export const G3 = { fit: null, n: {} };
// pennon (a pennant and its tip) · canvas (a wall of a tent) · ceiling (the underside of its roof) · bench
// build fn's boxes with a drawing fitted to each. kind null: as they were
export function g3Fit(kind, fn) { if ((!kind)) return fn(); const was = G3.fit; G3.fit = kind; try { return fn(); } finally { G3.fit = was; } }
// a fence, a landing stage: built, though laid with the land (where no box takes a material by its colour)
export function g3Built(fn) { const was = SURF.auto; if (NS_M) return fn(); SURF.auto = true; try { return fn(); } finally { SURF.auto = was; } }
export const g3Cloth = (v, fn) => (surfAs(v, "cloth", fn));

export function init() {
{
  for (const [name, t] of [["weave", "cloth3"], ["water", "water3"], ["earth", "earth3"]]) { SURF_TILE[name] = t; SURF_FAMS.push(name); SURF.stat[name] = { tile: t, ...MTILE.stat[t] }; }
  /* --- the boxes the rules of 12-surfaces.js leave flat and that have an obvious tile. By colour and shape, for what is built only --- */
  // brown but not wood: books, copper, skin, hair (P_NOTWOOD, 32-zz-poste.js, which comes later)
  const NOTWOOD = new Set(["#7a5400", "#b87333", "#5c3a24", "#2b1d14", "#a8642b", "#8d5a3b", "#b8862e", "#c68863", "#4a3520", "#d9b84a"]);
  const RUGS = new Set(["#d9b84a", "#8a1f2b", "#26404f", "#3d2a4f", "#5a2a2a", "#1f4a40"]), PATHS = new Set(["#b59c6c", "#a98f60", "#bfa779", "#b8a274", "#ad976a", "#c0ab7e"]), ROOFS = new Set(["#8a2a33", "#75232b", "#1d4f7a", "#19446a", "#26404f", "#233b49", "#3d2a4f", "#342443"]);
  let lastRoof = null, thin = -1; // thin: the axis of the timber just laid by the rule
  const g3Rule = (v, hex, w, h, d) => {
    const big = Math.max(w, h, d), lo = Math.min(w, h, d), mid = w + h + d - big - lo;
    if (h === 0) return mid < 0.5 ? null : RUGS.has(hex) ? "weave" : PATHS.has(hex) ? "earth" : null;
    // a roof laid by hand, layer by layer (the ones roofOn() lays have theirs)
    // its narrow top layers follow the wide ones under them
    if (ROOFS.has(hex) && h >= 0.2 && h < 2 && ((Math.min(w, d) >= 0.8 && big >= 2) || (v === lastRoof && Math.min(w, d) >= 0.25))) { lastRoof = v; return surfRoof(hex); }
    lastRoof = null;
    if (hex === "#8a2a33" && h >= 4 && mid > 4) return "wood"; // the barn's boards
    // wood under 0.25 m: posts, rails, a door's boards. Two points of the grain at least (0.125 m), half a metre long
    if (mid >= 0.12 && big >= 0.5 && surfGuess(hex) === "wood" && !NOTWOOD.has(hex)) return "timber";
    return null;
  };
  const surfOf0 = surfOf;
  set_surfOf(function (v, hex, w, h, d, x, y, z) {
    if (G3.fit) return 0; // fitted below
    const s = surfOf0(v, hex, w, h, d, x, y, z);
    if (s || v.surf === false || SURF.auto !== true || NS_M) return s;
    const f = g3Rule(v, hex, w, h, d); if (!f) return s;
    const run = MTILE_DEF[MTILE_IDX[SURF_TILE[f]]].run, big = Math.max(w, h, d);
    const ax = run === "grain" ? (f === "wood" ? 1 : big === h ? 1 : big === w ? 0 : 2) : w >= d ? 0 : 2;
    if (f === "timber") thin = ax;
    G3.n[f] = (G3.n[f] ?? 0) + 1; if (SURF_STAT) SURF.n[f] = (SURF.n[f] ?? 0) + 1;
    return 1 + MTILE_IDX[SURF_TILE[f]] * 6 + ax;
  });
  /* --- the fitted ones --- */
  const box0 = Vox.prototype.box, build0 = Vox.prototype.build;
  Vox.prototype.box = function (x, y, z, w, h, d, hex, glow = false, faces = 63) {
    const lamp = glow === "lamp" || glow === "hand", kind = !glow && G3.fit;
    if (!lamp && !kind) {
      thin = -1; const n0 = this.q.a?.[0].length ?? 0; box0.call(this, x, y, z, w, h, d, hex, glow, faces);
      // two pieces of one colour that cross in one plane gave the same pixels while they were flat; their grains differ now and would fight. The sides
      // along the grain go in by 1, 2 or 3 mm (runs along x, y, z), the ends stay: no plane is shared, no gap opens at a joint
      if (thin >= 0) { const p = this.q.a[0], lo = [x, y, z], s = [w, h, d], e = 0.001 * (thin + 1); for (let i = n0; i < p.length; i++) { const k = (i - n0) % 3; if (k !== thin) p[i] += p[i] > lo[k] + s[k] / 2 ? -e : e; } }
      return this;
    }
    const key = lamp ? glow : "a", from = (this.q[key]?.[0].length ?? 0) / 3; box0.call(this, x, y, z, w, h, d, hex, glow, faces);
    const u = this.q[key][3], out = [], s = [w, h, d], long = w >= d ? 0 : 2; let i = from;
    for (let f = 0; f < 6; f++) {
      if (!(faces & (1 << f))) continue;
      const n = f >> 1, q = FACES[f][1]; // the face's axis: 0 x, 1 y, 2 z
      // across and up; planks run along the seat, so on a seat's top and sides U is the long side
      let a = n === 0 ? 2 : 0, b = n === 1 ? 2 : 1; if (kind === "bench" && n === 1 && long === 2) { a = 2; b = 0; }
      if (kind === "bench" && h > Math.max(w, d) && n !== 1) { a = 1; b = n === 0 ? 2 : 0; } // a leg: its grain stands
      let code = 0;
      if (kind === "pennon") code = 40 + (w >= 0.38 || d >= 0.38 ? 11 : 7); // the cloth: both sides, and its foot where the tip does not hang (8); the tip: sides and foot
      else if (kind === "canvas") code = 40 + 16 + 15; else if (kind === "ceiling") code = f === 3 ? 40 + 16 + 15 : -1; // only what is seen from inside; the rest keeps the awning's tile
      else if (kind === "bench") code = 40 + (h > Math.max(w, d) ? n === 1 : n === long) * 16 + 32;
      else if (kind === "book") code = 40 + 4 * 16; else if (kind === "rind") code = 40 + 5 * 16 + (n === 1); // grain4
      for (const k of [0, 1, 2, 0, 2, 3]) { const c = q[k]; out.push(Math.round(c[a] * s[a] * 512), Math.round(c[b] * s[b] * 512), Math.round(s[a] * 512), Math.round(s[b] * 512)); if (!lamp) u[i] = code < 0 ? 1 + MTILE_IDX.cloth2 * 6 + long : 1 + code * 6; i++; }
    }
    (this.g3 ??= []).push([key, from, out]); G3.n[kind || "glass"] = (G3.n[kind || "glass"] ?? 0) + 1;
    return this;
  };
  Vox.prototype.build = function (shadow) {
    const g = build0.call(this, shadow); if (!this.g3) return g;
    for (const m of g.children) {
      const key = m.userData.key; if (!this.g3.some((e) => e[0] === key)) continue;
      const a = new Int16Array(m.geometry.attributes.position.count * 4); for (const [k, from, data] of this.g3) if (k === key) a.set(data, from * 4);
      m.geometry.setAttribute("g3", new T.BufferAttribute(a, 4)); G3.bytes = (G3.bytes ?? 0) + a.byteLength;
    }
    return g;
  };
  const PARS = "varying vec4 vG3;\n", VERT = "\n vG3 = g3 / 512.0;", L = (n) => MTILE_IDX[n];
  const lin = (hex) => { const c = new T.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
  const surfShade0 = surfShade;
  set_surfShade(function (s) {
    surfShade0(s);
    s.vertexShader = "attribute vec4 g3; " + PARS + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>" + VERT);
    // t: the texel from the left and the foot, e: from the right and the top. near: a detail of two texels, faded like a tile's (11-tiles.js)
    s.fragmentShader = PARS + s.fragmentShader.replace("if (vSurf.z > -0.5) {", `if (vSurf.z > 39.5) {
      int c = int(vSurf.z + 0.5) - 40, kk = c / 16, mk = c - kk * 16; vec2 p = vG3.xy, sz = vG3.zw, gx = dFdx(p), gy = dFdy(p), t = floor(p * 32.0), e = floor((sz - p) * 32.0);
      float la = length(gx), lb = length(gy), near = smoothstep(0.75, 1.5, 0.0625 / max(max(min(la, lb), max(la, lb) * 0.25), 1e-6)), m = 1.0, k = 1.0;
      if (kk < 2) { // cloth. Hem: two texels, the fold's shade above it, a stitch one texel in two
        m = tile(kk == 0 ? ${L("cloth3")} : ${L("cloth2")}, p, gx, gy);
        bool joined = mk == 11 && abs(p.x - sz.x * 0.5) < sz.x * 0.25; // the tip hangs from the middle half of the cloth
        float dx = min(t.x, e.x), dy = joined ? 99.0 : min(t.y, mk == 15 ? e.y : 99.0), h = min(dx, dy);
        k = h < 1.0 ? 0.68 : h < 2.0 ? 0.82 : h < 3.0 ? (mod(dx < dy ? t.y : t.x, 3.0) < 1.5 ? 1.16 : 0.92) : 1.0;
        if (mk == 11 && e.y < 1.0) k = 0.72; // the turn over the rope
        // a canvas is sewn from widths of about a metre: the overlap (three texels), a stitch on each side
        if (kk == 1) { float n = max(1.0, floor(sz.x / 1.04 + 0.5)), a = fract(p.x / sz.x * n) * sz.x / n, q = floor(min(a, sz.x / n - a) * 32.0); if (min(p.x, sz.x - p.x) > 0.3 && q < 3.0) k *= q < 1.0 ? 0.78 : q < 2.0 ? 0.9 : mod(t.y, 4.0) < 2.0 ? 1.14 : 0.94; }
      } else { // a bench: planks of about 0.19 m (the wood tile's), each its own grain; their end grain on the ends
        float cut = kk == 2 ? sz.y : sz.x, v = kk == 2 ? p.y : p.x, n = max(1.0, floor(cut / 0.19 + 0.5)), w = cut / n, b = min(floor(v / w), n - 1.0), a = floor((v - b * w) * 32.0), z = floor(((b + 1.0) * w - v) * 32.0);
        if (kk == 2) { m = tile(${L("tim3")}, p + vec2(b * 1.71875, b * 0.90625 + 0.5), gx, gy) * (1.0 + (mod(b, 3.0) - 1.0) * 0.05);
          if (n > 1.5) k = b > 0.5 && a < 1.0 ? 0.6 : a < 2.0 && b > 0.5 ? 1.08 : z < 1.0 && b < n - 1.5 ? 0.9 : 1.0;
          if (sz.x > 1.0 && w > 0.15 && abs(a - z) < 1.5 && min(t.x, e.x) >= 5.0 && min(t.x, e.x) < 7.0) k = 0.6; } // a peg at each end
        else { vec2 q = vec2(p.x - (b + 0.5) * w, p.y + 0.06) * 32.0; k = (n > 1.5 && b > 0.5 && a < 1.0) ? 0.6 : mod(floor(length(floor(q) + 0.5)), 3.0) < 1.0 ? 0.8 : 1.1; } }
      diffuseColor.rgb *= m * mix(1.0, k, near);
    } else if (vSurf.z > -0.5) {`);
  });
  /* --- the lamps' glass: a frame of lead, one lead upright (the iron bar across is a box: four panes), each pane bevelled, paler round the flame. Still
     the lamps' own material: nothing lights it, the hour does (82-lights.js), and the glass's mean stays its colour --- */
  LAMPS.onBeforeCompile = (s) => {
    s.vertexShader = "attribute vec4 g3; " + PARS + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>" + VERT);
    s.fragmentShader = PARS + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      if (vG3.z > 0.3 && vG3.w > 0.3) { // smaller lanterns (6 cm) hold no lead
        vec2 p = vG3.xy, sz = vG3.zw, t = floor(p * 32.0), e = floor((sz - p) * 32.0), gx = dFdx(p), gy = dFdy(p); float near = smoothstep(0.75, 1.5, 0.0625 / max(max(min(length(gx), length(gy)), max(length(gx), length(gy)) * 0.25), 1e-6));
        float mid = floor(abs(p.x - sz.x * 0.5) * 32.0), side = min(t.x, e.x), foot = min(t.y, e.y), bar = floor(abs(p.y - sz.y * 0.483) * 32.0);
        vec2 c = (floor(p * 32.0) + 0.5) / 32.0 - vec2(sz.x * 0.5, sz.y * 0.42); float r = length(c * vec2(1.0, 0.72)) / sz.x, k = r < 0.17 ? 1.5 : r < 0.27 ? 1.2 : r < 0.38 ? 1.0 : 0.8; // the flame, seen through
        if (mid == 1.0 || bar == 1.0) k *= p.y > sz.y * 0.483 ? 1.12 : 0.9; // the bevel along the lead
        if (side == 2.0 || foot == 1.0) k *= 0.86;
        diffuseColor.rgb *= mix(1.0, k, near);
        if (mid < 1.0 || side < 2.0 || foot < 1.0) diffuseColor.rgb = mix(diffuseColor.rgb, ${lin("#2b2b35")} * 0.9, near);
      }`);
  };
  /* --- what is built by a function of its own file --- */
  const bench0 = bench, fountain0 = fountain;
  set_bench(function (...a) { return g3Fit("bench", () => bench0(...a)); });
  // the basin and the bowl; the column is stone like the rim (a standing post under 0.75 m is left flat by the colour's guess)
  set_fountain(function (...a) { return surfAs(deco, (hex) => (hex === "#3f86b8" || hex === "#9fd0f0" ? "water" : hex === "#8d8d98" ? "stone" : undefined), () => fountain0(...a)); });
}
// #grain3stat: every box built, by who builds it: with a material, or flat (body[data-g3]). tools/grain3.sh prints it
if (HASH.includes("grain3stat")) {
  Error.stackTraceLimit = 40; const N = new Map(), box0 = Vox.prototype.box, at = () => new Error().stack.split("\n").slice(2).map((s) => +/:(\d+):\d+\)?$/.exec(s)?.[1]).filter(Boolean);
  Vox.prototype.box = function (x, y, z, w, h, d, hex, glow = false, faces = 63) {
    const n0 = (this.q.a?.[3].length) ?? 0; box0.call(this, x, y, z, w, h, d, hex, glow, faces);
    const u = this.q.a?.[3], tiled = !glow && u && u.length > n0 && u[n0] > 0, nat = !glow && NS_M !== null, key = at().slice(0, 9).join(">") + "|" + (glow || "a"), a = 2 * (w * h + h * d + w * d), mid = w + h + d - Math.max(w, h, d) - Math.min(w, h, d);
    let r = N.get(key); if (!r) N.set(key, (r = { n: 0, flat: 0, tiny: 0, area: 0, off: 0, cols: {}, ex: null, big: 0 }));
    r.n++; if (this.surf === false) r.off++;
    if (!tiled && !nat) { if (mid < 0.125) r.tiny++; else { r.flat++; r.area += a; r.cols[hex] = (r.cols[hex] ?? 0) + 1; if (a > r.big) { r.big = a; r.ex = [x, y, z, w, h, d].map((q) => +q.toFixed(2)); } } }
    return this;
  };
  setTimeout(() => { let still = 0, people = 0; scene.traverse((m) => { if (!m.isMesh || !m.geometry.attributes.position) return; let who = m; while (who && !who.userData.name) who = who.parent; const t = (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); m.parent?.userData.vox && !who ? (still += t) : (people += t); });
    document.body.dataset.g3sum = JSON.stringify({ still, others: people, laid: G3.n, bytes: G3.bytes ?? 0, drawn: R.info.render.triangles }); document.body.dataset.g3 = JSON.stringify([...N].filter(([, r]) => r.flat).map(([k, r]) => [k, r])); }, 5000);
}
}
