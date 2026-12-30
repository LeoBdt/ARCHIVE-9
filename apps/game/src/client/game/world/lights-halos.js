import { T } from "../engine/boot.js";
import { GLOW, LAMPS, scene } from "../engine/three-setup.js";
import { tmp2 } from "../engine/labels.js";
import { fires } from "./castle.js";
import { haloSrc, halos } from "./lights.js";
// halocheck: every halo against what burns under it. Each halo is a point; the nearest lamp glass (a box of the lamps' material), flame box (the
// glowing material) or fire is looked for, and the distance between the two given in metres. body[data-halo] = per kind (post, torch, fire):
// how many, the median and the largest distance, how many are over 0.3 m (a halo is 3.4 m wide: past that it reads as beside its lamp)
export function boxCentres(mat) {
  const out = []; scene.updateMatrixWorld(true);
  scene.traverse((m) => { if (!m.isMesh || m.material !== mat || !m.visible) return; const p = m.geometry.attributes.position; for (let i = 0; i + 36 <= p.count; i += 36) { const c = new T.Vector3(); for (let k = 0; k < 36; k++) c.add(tmp2.fromBufferAttribute(p, i + k)); out.push(c.multiplyScalar(1 / 36).applyMatrix4(m.matrixWorld)); } });
  return out;
}

export function init() {
/* ---------- a halo sits on what burns ----------
   A halo was drawn at its light's point, and that point is not always the flame: a wall torch's light stands 1.1 m out from the wall (so that it
   lights the wall), a brazier's 0.9 m over its base (above the flames' tip), the two graveyard lamps got the relief twice (2 m too high), and the
   light of the pass hangs between the two braziers with nothing under it. Measured by #halocheck (78-zz-checks.js), before: posts 2 of 93 off
   (2 m), torches 3 of 3 (1.1 to 6.4 m), fires 8 of 8 (0.9 m). Here each halo goes to the middle of its own glass or flame, read off the meshes
   as they stand (so the relief is in), and a light with nothing burning under it has no halo. A lamp post's light itself moves with its glass. */
{
  const glass = boxCentres(LAMPS), glow = boxCentres(GLOW), box = new T.Box3();
  const near = (list, p, max) => { let best = max, to = null; for (const c of list) { const d = c.distanceTo(p); if (d < best) { best = d; to = c; } } return to; };
  haloSrc.forEach((s, i) => {
    let to = null;
    if (s.post) { to = near(glass, s.p, 2.5); if (to) s.p.copy(to); } // 2.5 m: more than the worst miss (2 m), less than the gap between two posts
    else if (s.fl) { const f = fires.find((x) => Math.hypot(x.position.x - s.p.x, x.position.z - s.p.z) < 0.1); if (f) to = box.setFromObject(f).getCenter(new T.Vector3()); }
    else to = near(glow, s.p, 2); // a torch's flame is within 2 m of its light, or there is none
    if (to) halos.a.setXYZ(i, to.x, to.y, to.z); else halos.a.setY(i, -999);
  });
  halos.a.needsUpdate = true;
}
}
