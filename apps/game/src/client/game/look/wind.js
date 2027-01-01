import * as T from "three";
import { scene } from "../engine/three-setup.js";
import { inGarden } from "../world/court.js";
import { BEDS, PLANTED } from "../world/court-borders.js";
import { flora, groundAt } from "../world/land.js";
import { U, later } from "./state.js";
import { wearVoxel } from "./wear.js";

/* ---------- wind: crowns that breathe, flowers and reeds that nod ----------
   The card moves the corners: nothing is redrawn on our side. The sway changes slowly from one place to the next, so two boxes that touch move together and no gap opens; a gust crosses the land
   as a wave. A plant needs to know how far each of its corners is from the ground: written once in the attribute that already says what a box is
   (nsFam, from 14 up: the game's own shader does nothing of these numbers). From COURT up, the same in the castle's garden: your legs also push these aside,
   by the rule of the tall grass (grass.js), a flower there being PLANT high. A flower leans whole, as a blade does: lkFoot is how far its foot is from each corner,
   in FOOT-ths of a metre (one byte: two metres either way). */
const COURT = 40, PLANT = 0.55, FOOT = 64;
function plants() {
  const V = new T.Vector3(), beds = new Map([[flora.bx, PLANTED], ...BEDS]);
  scene.traverse((o) => { const grown = o.userData.bx && beds.get(o.userData.bx); if (!grown) return; for (const m of o.children) { const g = m.geometry, p = g?.attributes.position; if (!p) continue; m.updateWorldMatrix(true, false); const f = g.attributes.nsFam ?? new T.BufferAttribute(new Uint8Array(p.count), 1);
    for (let i = 0, k = 0; i < p.count; i++) { if (f.getX(i)) continue; V.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (grown !== PLANTED) while (i >= (grown[k]?.[1] ?? Infinity)) k++; const own = grown !== PLANTED && grown[k], h = V.y - (own ? own[4] : groundAt(V.x, V.z)); if (h > 0.12 && h < 4) f.setX(i, (own || inGarden(V.x, V.z) ? COURT : 14) + Math.min(20, Math.round((h / 1.4) * 20))); } g.setAttribute("nsFam", f); f.needsUpdate = true;
    if (m.userData.key !== "a") continue;
    const foot = new Int8Array(p.count * 2), step = (v) => Math.max(-127, Math.min(127, Math.round(v * FOOT)));
    for (const [from, to, x, z] of grown) for (let i = from; i < to; i++) { foot[2 * i] = step(x - p.getX(i)); foot[2 * i + 1] = step(z - p.getZ(i)); }
    g.setAttribute("lkFoot", new T.BufferAttribute(foot, 2)); } });
}
export function initWind() {
  later(plants);
  wearVoxel((s) => { Object.assign(s.uniforms, { lkT: U.lkT, lkWind: U.lkWind, lkMe: U.lkMe });
    s.vertexShader = "attribute vec2 lkFoot; uniform float lkT, lkWind; uniform vec3 lkMe;\n" + s.vertexShader.replace("vNsF = nsFam;", `vNsF = nsFam; float lkSway = nsFam > 13.5 ? (nsFam - (nsFam > ${COURT - 0.5} ? ${COURT}.0 : 14.0)) / 20.0 * 1.4 : (nsFam > 10.5 && nsFam < 12.5) || (nsFam > 3.5 && nsFam < 5.5) ? 0.42 : 0.0;
      if (lkSway > 0.0) { vec3 w = (modelMatrix * vec4(transformed, 1.0)).xyz; if (distance(w, cameraPosition) < 85.0) { // farther a sway is under a pixel
        float g = 0.5 + 0.5 * sin(lkT * 0.9 - dot(w.xz, vec2(0.11, 0.04))), a = (0.35 + 0.65 * g * g) * lkWind * lkSway;
        transformed.xz += vec2(0.94, 0.34) * a * (0.05 + 0.06 * sin(lkT * 2.1 - dot(w.xz, vec2(0.42, 0.18)) + w.y * 0.35)) + vec2(-0.34, 0.94) * a * 0.035 * sin(lkT * 3.3 + w.x * 0.5 + w.y * 0.4); if (nsFam < 13.5) transformed.y += a * 0.025 * sin(lkT * 2.7 + w.x * 0.45 + w.z * 0.5);
        if (nsFam > ${COURT - 0.5}) { vec2 off = w.xz + lkFoot / ${FOOT}.0 - lkMe.xz; float r = length(off), tip = min(1.0, lkSway / ${PLANT}), k = 0.75 * (1.0 - smoothstep(0.25, 0.95, r)) * step(abs(lkMe.y), 1.5); // (as high as you are: not from the cellar)
          transformed.xz += off / max(r, 0.2) * k * tip * tip * ${(PLANT * 1.5).toFixed(3)}; transformed.y *= 1.0 - 0.45 * k * k * tip; } } }`); });
}
