import { T } from "../engine/boot.js";
import { scene } from "../engine/three-setup.js";
import { flora, groundAt } from "../world/land.js";
import { ST, U, on } from "./state.js";
import { wearVoxel } from "./wear.js";

/* ---------- wind: crowns that breathe, flowers and reeds that nod ----------
   The card moves the corners: nothing is redrawn on our side. The sway changes slowly from one place to the next, so two boxes that touch move together and no gap opens; a gust crosses the land
   as a wave. A plant needs to know how far each of its corners is from the ground: written once in the attribute that already says what a box is
   (nsFam, from 14 up: the game's own shader does nothing of these numbers). */
let done = false;
function plants() {
  if (done) return; done = true; const V = new T.Vector3();
  scene.traverse((o) => { if (!o.userData.bx || o.userData.bx !== flora.bx) return; for (const m of o.children) { const g = m.geometry, p = g?.attributes.position; if (!p) continue; m.updateWorldMatrix(true, false); const f = g.attributes.nsFam ?? new T.BufferAttribute(new Uint8Array(p.count), 1);
    for (let i = 0; i < p.count; i++) { if (f.getX(i)) continue; V.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const h = V.y - groundAt(V.x, V.z); if (h > 0.12 && h < 4) f.setX(i, 14 + Math.min(20, Math.round((h / 1.4) * 20))); } g.setAttribute("nsFam", f); f.needsUpdate = true; } });
}
export function initWind() {
  ST.listen.push(() => { if (on("vent")) plants(); });
  wearVoxel((s) => { if (!on("vent")) return; Object.assign(s.uniforms, { lkT: U.lkT, lkWind: U.lkWind });
    s.vertexShader = "uniform float lkT, lkWind;\n" + s.vertexShader.replace("vNsF = nsFam;", `vNsF = nsFam; float lkSway = nsFam > 13.5 ? (nsFam - 14.0) / 20.0 * 1.4 : (nsFam > 10.5 && nsFam < 12.5) || (nsFam > 3.5 && nsFam < 5.5) ? 0.42 : 0.0;
      if (lkSway > 0.0) { vec3 w = (modelMatrix * vec4(transformed, 1.0)).xyz; if (distance(w, cameraPosition) < 85.0) { // farther a sway is under a pixel
        float g = 0.5 + 0.5 * sin(lkT * 0.9 - dot(w.xz, vec2(0.11, 0.04))), a = (0.35 + 0.65 * g * g) * lkWind * lkSway;
        transformed.xz += vec2(0.94, 0.34) * a * (0.05 + 0.06 * sin(lkT * 2.1 - dot(w.xz, vec2(0.42, 0.18)) + w.y * 0.35)) + vec2(-0.34, 0.94) * a * 0.035 * sin(lkT * 3.3 + w.x * 0.5 + w.y * 0.4); if (nsFam < 13.5) transformed.y += a * 0.025 * sin(lkT * 2.7 + w.x * 0.45 + w.z * 0.5); } }`); });
}
