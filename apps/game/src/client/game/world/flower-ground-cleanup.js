import { scene } from "../engine/three-setup.js";
import { FLEURS, fleurDur } from "./flower-ground.js";
import { flora } from "./land.js";



export function init() {
/* ---------- the patches' flowers (45-around.js), asked once the world stands (10-zz-fleurs.js) ----------
   What stands on hard ground is taken out of the plants' mesh: its corners are folded onto one point (the mesh keeps its size and its order). */
{
  const F = FLEURS, L = F.late, a = scene.children.find((o) => o.userData.bx && o.userData.bx === flora.bx)?.children.find((m) => m.userData.key === "a")?.geometry.attributes.position;
  if (!a || a.count * 3 !== flora.q.a[0].length) F.err = "the plants' mesh is not the scatter's any more";
  else for (let i = 0; i < L.length; i += 4) {
    if (F.off || !fleurDur(L[i], L[i + 1])) { F.at.push(L[i], L[i + 1]); continue; }
    const k0 = L[i + 2] / 3; for (let k = k0; k < L[i + 3] / 3; k++) a.setXYZ(k, a.getX(k0), a.getY(k0), a.getZ(k0));
    F.cut++; F.folded = (F.folded ?? 0) + 1; a.needsUpdate = true;
  }
}
}
