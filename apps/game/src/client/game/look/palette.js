import { T } from "../engine/boot.js";
import { MAT, scene } from "../engine/three-setup.js";
import { ST, on } from "./state.js";

/* ---------- the palette: the same world, painted with other colours ----------
   Measured before: two thirds of what is built and of what rises around it is a blue grey under 8 % of colour. Here the kingdom is of blond stone
   on a plum foot, its roofs are red, teal and violet, its wood is warm and its grass is green all the way. Colours are rewritten where they are kept
   (one per corner, in memory), so it costs nothing to draw; the old ones are kept beside, so it can be switched back.
   A rule, not a list: what a colour becomes depends on its hue, its strength and its lightness, and on what the box is (rock, leaves, grass…). */
const HSL = { h: 0, s: 0, l: 0 }, C = new T.Color(), mixc = new T.Color();
const FAMN = ["", "rock", "snow", "bark", "leaf", "needle", "grass", "earth", "farland", "crystal", "bark", "leaf", "needle", "bark"];
const to = (hex, k = 1) => ({ c: new T.Color(hex), k });
// greys: by lightness, from the dark foot to the pale trim. Each keeps the lightness it had, a little more
const STONE = [[0.0, new T.Color("#2a2338")], [0.3, new T.Color("#54465c")], [0.42, new T.Color("#8a7470")], [0.5, new T.Color("#b89c86")], [0.58, new T.Color("#d8c0a0")], [0.72, new T.Color("#f0dec0")], [1, new T.Color("#fff8ea")]];
const ROCK = [[0.0, new T.Color("#28223e")], [0.22, new T.Color("#4a4258")], [0.32, new T.Color("#756878")], [0.41, new T.Color("#9a8886")], [0.52, new T.Color("#c0aa9c")], [1, new T.Color("#ffeedc")]];
const ramp = (L, l, out) => { let i = 0; while (i < L.length - 2 && l > L[i + 1][0]) i++; return out.lerpColors(L[i][1], L[i + 1][1], Math.min(1, Math.max(0, (l - L[i][0]) / (L[i + 1][0] - L[i][0])))); };
const cool = to("#5a6a9c").c;
function repaint(c, fam, under) {
  c.getHSL(HSL, T.SRGBColorSpace); const { h, s, l } = HSL, deg = h * 360, f = FAMN[fam] ?? "";
  if (f === "rock") return ramp(ROCK, l, mixc);
  if (f === "snow") return mixc.copy(c).lerp(cool.clone().set("#fff4ea"), 0.35);
  if (f === "leaf" || f === "grass" || f === "farland" || f === "needle") {
    if (deg > 62 && deg < 175) { const dark = f === "needle"; return mixc.setHSL((dark ? deg + 6 : deg - 13 + (l < 0.3 ? 12 : 0)) / 360, Math.min(f === "leaf" || dark ? 0.72 : 0.6, s * 1.1 + 0.04), l * (dark ? 1.12 : f === "leaf" ? 1.1 : 0.96) + 0.01, T.SRGBColorSpace); }
    return mixc.setHSL(h, Math.min(0.92, s * 1.2 + 0.05), l * 1.05, T.SRGBColorSpace); // blossom, maples
  }
  if (f === "earth") return mixc.setHSL(h, Math.min(0.7, s * 1.2 + 0.04), l * 1.06, T.SRGBColorSpace);
  if (s < 0.17 && l > 0.17) { if (under) return mixc.copy(c).lerp(cool, 0.25); if (l > 0.86) return mixc.setHSL(0.11, 0.55, Math.min(0.95, l), T.SRGBColorSpace); return ramp(STONE, l, mixc); } // (underground it stays cold)
  if (s < 0.2 && l <= 0.17) return mixc.setHSL(0.72, Math.max(s, 0.16), l * 1.05, T.SRGBColorSpace); // iron: ink, not grey
  if (deg >= 24 && deg <= 52 && s < 0.36 && l > 0.45) return mixc.setHSL(0.085, Math.min(0.5, s * 1.3 + 0.04), Math.min(0.93, l * 1.04), T.SRGBColorSpace); // cobbles, flagstones, plaster: from putty to cream and honey
  if (deg >= 12 && deg <= 48 && l < 0.45) return mixc.setHSL((deg * 0.8 + 3.5) / 360, Math.min(0.72, s * 1.18 + 0.05), l * 1.12, T.SRGBColorSpace); // wood
  if (deg > 330 || deg < 12) return mixc.setHSL(((deg > 180 ? deg - 360 : deg) * 0.6 + 358) % 360 / 360, Math.min(0.88, s * 1.3), l * 1.12, T.SRGBColorSpace); // the reds, the brand's
  if (deg >= 170 && deg <= 235 && s > 0.2 && l < 0.45) return mixc.setHSL((deg - 8) / 360, Math.min(0.78, s * 1.35), l * 1.28, T.SRGBColorSpace); // slate and blue roofs: teal
  if (deg > 235 && deg <= 330 && l < 0.45) return mixc.setHSL(h, Math.min(0.66, s * 1.4), l * 1.35, T.SRGBColorSpace); // violet roofs
  if (deg > 62 && deg < 175) return mixc.setHSL(h, Math.min(0.75, s * 1.2 + 0.04), l * 1.06, T.SRGBColorSpace);
  return mixc.setHSL(h, Math.min(0.95, s * 1.12), l, T.SRGBColorSpace);
}
const done = new WeakMap(), SHADE = [0.8, 0.7, 1, 0.5, 0.9, 0.62], cache = new Map();
function geometry(g, under) {
  if (done.has(g)) return done.get(g); const c = g.attributes.color, n = g.attributes.normal, f = g.attributes.nsFam; if (!c || !n || c.isInterleavedBufferAttribute) return null; const out = new Float32Array(c.array.length), a = c.array;
  for (let i = 0; i < c.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i), s = SHADE[x > 0.5 ? 0 : x < -0.5 ? 1 : y > 0.5 ? 2 : y < -0.5 ? 3 : z > 0.5 ? 4 : 5], r = a[i * 3] / s, q = a[i * 3 + 1] / s, b = a[i * 3 + 2] / s, fam = f ? f.getX(i) : 0;
    const key = (Math.round(r * 2047) * 4194304 + Math.round(q * 2047) * 2048 + Math.round(b * 2047)) * 32 + fam * 2 + (under ? 1 : 0); let v = cache.get(key);
    if (!v) { repaint(C.setRGB(Math.min(1, r), Math.min(1, q), Math.min(1, b)), fam, under); cache.set(key, (v = [mixc.r, mixc.g, mixc.b])); }
    out[i * 3] = v[0] * s; out[i * 3 + 1] = v[1] * s; out[i * 3 + 2] = v[2] * s;
  }
  const e = { old: a, mine: out }; done.set(g, e); return e;
}
export const paletteStat = { ms: 0, colours: 0 };
const isPerson = (o) => { for (let p = o; p; p = p.parent) if (p.userData.limbs || p.userData.name) return true; return false; };
export function repaintAll(ground) {
  const t0 = performance.now(), want = on("palette");
  scene.traverse((o) => { if (!o.isMesh || (o.material !== MAT && o.material !== ground) || !o.geometry.attributes.color || isPerson(o)) return;
    o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, e = geometry(o.geometry, o.parent !== scene && b.max.y + o.matrixWorld.elements[13] < 0.5 && b.min.y + o.matrixWorld.elements[13] < -3); if (!e) return;
    const c = o.geometry.attributes.color, a = want ? e.mine : e.old; if (c.array !== a) { c.array = a; c.needsUpdate = true; } });
  paletteStat.ms = Math.round(performance.now() - t0); paletteStat.colours = cache.size;
}
export const initPalette = (ground) => ST.listen.push(() => repaintAll(ground));
