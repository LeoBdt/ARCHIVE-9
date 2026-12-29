import { T } from "../engine/boot.js";
import { R, UNIT } from "../engine/three-setup.js";
import { MTILE, MTILE_IDX, MTILE_W } from "../engine/tiles.js";
import { G3 } from "../engine/grain-fitted.js";
import { flags } from "./buildings.js";
import { keep } from "./castle.js";
import { sails } from "./surroundings.js";

/* ---------- grain3: the cloths that are not in a Vox (flags on their poles, the record's pennant, the mill's sails, the mood's two banners) ----------
   One mesh each, its own material, whose colour the game changes: the weave, the hem and its stitch are a map over that colour (mean 1), drawn to the
   cloth's own size at 32 points a metre. */
function g3ClothMap(w, h) {
  const W = Math.round(w * 32), H = Math.round(h * 32), key = W + "x" + H, had = g3ClothMap.kept.get(key); if (had) return had;
  const g = new Float32Array(W * H), tl = MTILE.mult, o = MTILE_IDX.cloth3 * MTILE_W * MTILE_W; let sum = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const e = Math.min(x, W - 1 - x, y, H - 1 - y), along = Math.min(x, W - 1 - x) < Math.min(y, H - 1 - y) ? y : x;
    sum += g[y * W + x] = (tl[o + (y % MTILE_W) * MTILE_W + (x % MTILE_W)] / 127.5) * (e < 2 ? 0.7 : e === 2 ? (along % 4 < 2 ? 1.25 : 0.85) : 1);
  }
  const d = new Uint16Array(W * H * 4), half = T.DataUtils.toHalfFloat, one = half(1);
  for (let i = 0; i < W * H; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = half((g[i] * W * H) / sum); d[i * 4 + 3] = one; }
  const t = new T.DataTexture(d, W, H, T.RGBAFormat, T.HalfFloatType); t.magFilter = T.NearestFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
  g3ClothMap.kept.set(key, t); return t;
}
// a thin upright box of one colour is a cloth; anything else on the pole is left alone
const g3Dress = (g) => g.traverse((m) => { if (!m.isMesh || m.geometry !== UNIT || !m.material.isMeshLambertMaterial || m.material.map || m.scale.z > 0.13 || Math.min(m.scale.x, m.scale.y) < 0.4) return; m.material.map = g3ClothMap(m.scale.x, m.scale.y); m.material.needsUpdate = true; G3.n.flag = (G3.n.flag ?? 0) + 1; });

export function init() {
g3ClothMap.kept = new Map();
{
  flags.forEach(g3Dress); const push0 = flags.push; flags.push = function (...a) { a.forEach(g3Dress); return push0.apply(this, a); }; // a house built later has its flag too
  g3Dress(sails); keep.moodFlags.forEach(g3Dress);
}
}
