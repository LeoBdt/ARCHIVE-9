import { T } from "../engine/boot.js";
import { SHOPW } from "./shop-building.js";

/* ---------- a pool of light, on a wall or on the floor of the shop ----------
   What it adds is counted on screen values, so light that falls straight to nothing keeps most of its strength up to its rim, and shows as a disc
   or a square. Here it is rings that die out smoothly. */
const RINGS = 6, SIDES = 24;
const fall = (r) => { const k = 1 - r; return k * k * (3 - 2 * k); };
/** Adds one to `out` ({ p: points, c: colours }). (cx, cy, cz): its middle · rim(a): its edge at that angle · c: the colour of the middle, linear. */
export function pool(out, [cx, cy, cz], rim, c) {
  const C = new T.Color().setRGB(c[0], c[1], c[2]).convertLinearToSRGB(), own = [C.r, C.g, C.b], tone = (r) => { const k = fall(r); C.setRGB(own[0] * k, own[1] * k, own[2] * k).convertSRGBToLinear(); return [C.r, C.g, C.b]; };
  const at = (r, i) => { const p = rim((i / SIDES) * Math.PI * 2); out.p.push(cx + (p[0] - cx) * r, cy + (p[1] - cy) * r, cz + (p[2] - cz) * r); out.c.push(...tone(r)); };
  for (let k = 0; k < RINGS; k++) for (let i = 0; i < SIDES; i++) { const a = k / RINGS, b = (k + 1) / RINGS; at(a, i); at(b, i); at(b, i + 1); if (k) { at(a, i); at(b, i + 1); at(a, i + 1); } }
}
export const poolGeometry = ({ p, c }) => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); return g; };
// the building's own squares of light, under its lamps; the ones before its windows, outside, are lower and stay as they are
function rounded(g) {
  const P = g.attributes.position.array, K = g.attributes.color.array, out = { p: [], c: [] }; let n = 0;
  for (let i = 0; i < P.length; i += 18) {
    if (P[i + 1] < 0.25) { out.p.push(...P.slice(i, i + 18)); out.c.push(...K.slice(i, i + 18)); continue; }
    const xs = [0, 3, 6, 9, 12, 15].map((k) => P[i + k]), zs = [0, 3, 6, 9, 12, 15].map((k) => P[i + k + 2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), rx = (x1 - x0) * 0.58, rz = (z1 - z0) * 0.58, y = P[i + 1]; n++;
    pool(out, [(x0 + x1) / 2, y, (z0 + z1) / 2], (a) => [(x0 + x1) / 2 + Math.cos(a) * rx, y, (z0 + z1) / 2 - Math.sin(a) * rz], [K[i], K[i + 1], K[i + 2]]);
  }
  return n ? poolGeometry(out) : null;
}
export function roundFloorPools() {
  SHOPW.shop.g.traverse((o) => { if (!o.isMesh || o.material.blending !== T.CustomBlending) return; const g = rounded(o.geometry); if (g) { o.geometry.dispose(); o.geometry = g; } });
}
