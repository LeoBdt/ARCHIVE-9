import * as T from "three";
import { SHOP_LAMP } from "../shop/shop-lamps.js";
import { SHOPW } from "../shop/shop-building.js";
import { ST, any } from "./state.js";

/* ---------- the shop's pools of light, on its walls and its floor ----------
   The game lays a fan of light behind each wall lantern and flat squares under each lamp. What they add is counted on screen values, so a fan that
   falls straight to nothing keeps most of its strength up to its rim, and shows as a disc. Here each one is rings that die out smoothly: same places,
   same colours, same number of drawings. */
const RINGS = 6, SIDES = 24, C = new T.Color();
const fall = (r) => { const k = 1 - r; return k * k * (3 - 2 * k); };
export const POOLS = new Set(); // their materials: the full tier brings them to its own light (wear.js)
// (cx, cy, cz): the middle · rim(a): its edge at that angle · c: the colour of the middle
function pool(out, [cx, cy, cz], rim, c) {
  C.setRGB(c[0], c[1], c[2]).convertLinearToSRGB(); const own = [C.r, C.g, C.b], tone = (r) => { const k = fall(r); C.setRGB(own[0] * k, own[1] * k, own[2] * k).convertSRGBToLinear(); return [C.r, C.g, C.b]; };
  const at = (r, i) => { const p = rim((i / SIDES) * Math.PI * 2); out.p.push(cx + (p[0] - cx) * r, cy + (p[1] - cy) * r, cz + (p[2] - cz) * r); out.c.push(...tone(r)); };
  for (let k = 0; k < RINGS; k++) for (let i = 0; i < SIDES; i++) { const a = k / RINGS, b = (k + 1) / RINGS; at(a, i); at(b, i); at(b, i + 1); if (k) { at(a, i); at(b, i + 1); at(a, i + 1); } }
}
const geometry = ({ p, c }) => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); return g; };
// the ten fans: twenty triangles each, the middle first
function walls(g) {
  const P = g.attributes.position.array, K = g.attributes.color.array, out = { p: [], c: [] };
  for (let i = 0; i < P.length; i += 180) { const m = [P[i], P[i + 1], P[i + 2]], at = (k) => [P[i + k * 9 + 3], P[i + k * 9 + 4], P[i + k * 9 + 5]]; // the rim is read off the fan's own points
    pool(out, m, (a) => { const t = (a / (2 * Math.PI)) * 20, j = Math.floor(t) % 20, f = t - Math.floor(t), u = at(j), v = at((j + 1) % 20); return u.map((x, q) => x + (v[q] - x) * f); }, [K[i], K[i + 1], K[i + 2]]); }
  return geometry(out);
}
// the squares on the floor; the ones before its windows, outside, are lower and stay as they are
function floor(g) {
  const P = g.attributes.position.array, K = g.attributes.color.array, out = { p: [], c: [] }; let n = 0;
  for (let i = 0; i < P.length; i += 18) {
    if (P[i + 1] < 0.25) { out.p.push(...P.slice(i, i + 18)); out.c.push(...K.slice(i, i + 18)); continue; }
    const xs = [0, 3, 6, 9, 12, 15].map((k) => P[i + k]), zs = [0, 3, 6, 9, 12, 15].map((k) => P[i + k + 2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), rx = (x1 - x0) * 0.58, rz = (z1 - z0) * 0.58, y = P[i + 1]; n++;
    pool(out, [(x0 + x1) / 2, y, (z0 + z1) / 2], (a) => [(x0 + x1) / 2 + Math.cos(a) * rx, y, (z0 + z1) / 2 - Math.sin(a) * rz], [K[i], K[i + 1], K[i + 2]]);
  }
  return n ? geometry(out) : g;
}
export function initPools() {
  const list = [[SHOP_LAMP.pool, SHOP_LAMP.pool.geometry, walls(SHOP_LAMP.pool.geometry)]]; POOLS.add(SHOP_LAMP.mat);
  SHOPW.shop.g.traverse((o) => { if (!o.isMesh || o.material.blending !== T.CustomBlending) return; list.push([o, o.geometry, floor(o.geometry)]); POOLS.add(o.material); });
  ST.listen.push(() => { for (const [o, own, soft] of list) o.geometry = any() ? soft : own; });
}
