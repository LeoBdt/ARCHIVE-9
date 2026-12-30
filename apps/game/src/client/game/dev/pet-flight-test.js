import { T } from "../engine/boot.js";
import { S, cam, hv } from "../engine/three-setup.js";
import { player } from "../actors/people.js";
import { hk } from "../ui/pointing.js";
import { PLACES } from "../ui/map.js";
import { arrivalEnd } from "../camera/arrival.js";
import { VOL } from "../camera/bird-flight.js";
import { PETS, ROY, SHOP_FAM, petFollow, petMode, petTall } from "../shop/shop.js";
import { clk, frame } from "../engine/loop.js";

/* ---------- every pet through the bird's journey: #petvol (body[data-petvol], tools/petvol.sh) ----------
   Per pet: mode (wing, back, foot) · you: the nearest its middle came to your body's axis, in metres · bird: to the bird's middle (not told for
   the one that rides it) · view: the nearest its middle came to the camera's line to your chest while it was nearer the camera than you ·
   step: the most it moved in a frame, you taken out (a pop is a big one) · hid: frames not drawn · end: metres from you when the journey ends */
async function petVolTest() {
  const DT = 1 / 60, real = clk.getDelta, out = {}, P = player.position; if (typeof arrivalEnd === "function" && S.intro) arrivalEnd(); frame.noDraw = true; clk.getDelta = () => DT;
  const seg = (p, a, b) => { const ab = b.clone().sub(a), k = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / ab.lengthSq())); return [p.distanceTo(a.clone().addScaledVector(ab, k)), k]; };
  for (const d of SHOP_FAM) {
    if (hv("petvol") && !hv("petvol").split(",").includes(d.id)) continue;
    S.tp = null; P.set(0, 0, 150); if (!ROY.owns("pet", d.id)) ROY.st.own.pet.push(d.id); petFollow(d.id); for (let i = 0; i < 90; i++) frame();
    const m = PETS.mate, tall = petTall(d), r = { mode: petMode(d), you: 9, bird: 9, view: 9, step: 0, hid: 0 }, last = new T.Vector3(), c = new T.Vector3(); let first = true, n = 0;
    VOL.start(PLACES[29][1].clone());
    for (; S.tp && n < 3600; n++) { frame(); if (!S.tp) break; c.set(m.x, m.y + tall / 2, m.z);
      r.you = Math.min(r.you, seg(c, P.clone(), P.clone().setY(P.y + 1.9))[0]); if (r.mode !== "back") r.bird = Math.min(r.bird, c.distanceTo(S.tp.o.position.clone().setY(S.tp.o.position.y + 0.5)));
      const chest = P.clone().setY(P.y + 1.2), [dv, k] = seg(c, cam.position, chest); if (k > 0.02 && k < 0.98) r.view = Math.min(r.view, dv);
      const rel = c.clone().sub(P); if (!first) r.step = Math.max(r.step, rel.distanceTo(last)); last.copy(rel); first = false; if (!m.o.root.visible) r.hid++; }
    for (let i = 0; i < 30; i++) frame(); r.s = +(n * DT).toFixed(1); r.end = +Math.hypot(m.x - P.x, m.z - P.z).toFixed(2);
    for (const k of ["you", "bird", "view", "step"]) r[k] = +r[k].toFixed(2); out[d.id] = r;
  }
  petFollow(null); clk.getDelta = real; frame.noDraw = false; document.body.dataset.petvol = JSON.stringify(out);
}

export async function init() {
if (hk("petvol")) await petVolTest();
}
