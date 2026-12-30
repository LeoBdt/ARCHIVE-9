import * as T from "three";
import { MAT, scene } from "../engine/three-setup.js";
import { repaint } from "./palette-rule.js";
import { ST, on } from "./state.js";

/* ---------- the palette: the same world, painted with other colours ----------
   Measured before: two thirds of what is built and of what rises around it is a blue grey under 8 % of colour. Here the kingdom is of blond stone
   on a plum foot, its roofs are red, teal and violet, its wood is warm and its grass is green all the way. Colours are rewritten where they are kept
   (one per corner, in memory), so it costs nothing to draw; the old ones are kept beside, so it can be switched back.
   What each becomes: palette-rule.js. */
const C = new T.Color(), done = new WeakMap(), SHADE = [0.8, 0.7, 1, 0.5, 0.9, 0.62], cache = new Map();
function geometry(g, under) {
  if (done.has(g)) return done.get(g); const c = g.attributes.color, n = g.attributes.normal, f = g.attributes.nsFam; if (!c || !n || c.isInterleavedBufferAttribute) return null; const out = new Float32Array(c.array.length), a = c.array;
  for (let i = 0; i < c.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i), s = SHADE[x > 0.5 ? 0 : x < -0.5 ? 1 : y > 0.5 ? 2 : y < -0.5 ? 3 : z > 0.5 ? 4 : 5], r = a[i * 3] / s, q = a[i * 3 + 1] / s, b = a[i * 3 + 2] / s, fam = f ? f.getX(i) : 0;
    const key = (Math.round(r * 2047) * 4194304 + Math.round(q * 2047) * 2048 + Math.round(b * 2047)) * 32 + fam * 2 + (under ? 1 : 0); let v = cache.get(key);
    if (!v) { const c = repaint(C.setRGB(Math.min(1, r), Math.min(1, q), Math.min(1, b)), fam, under); cache.set(key, (v = [c.r, c.g, c.b])); }
    out[i * 3] = v[0] * s; out[i * 3 + 1] = v[1] * s; out[i * 3 + 2] = v[2] * s;
  }
  const e = { old: a, mine: out }; done.set(g, e); return e;
}
export const paletteStat = { ms: 0, colours: 0 };
const isPerson = (o) => { for (let p = o; p; p = p.parent) if (p.userData.limbs || p.userData.name) return true; return false; };
export function repaintAll(ground, root = scene) {
  const t0 = performance.now(), want = on("palette");
  root.traverse((o) => { if (!o.isMesh || (o.material !== MAT && o.material !== ground) || !o.geometry.attributes.color || isPerson(o)) return;
    o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, e = geometry(o.geometry, o.parent !== scene && b.max.y + o.matrixWorld.elements[13] < 0.5 && b.min.y + o.matrixWorld.elements[13] < -3); if (!e) return;
    const c = o.geometry.attributes.color, a = want ? e.mine : e.old; if (c.array !== a) { c.array = a; c.needsUpdate = true; } });
  paletteStat.ms = Math.round(performance.now() - t0); paletteStat.colours = cache.size;
}
export const initPalette = (ground) => ST.listen.push(() => repaintAll(ground));
