import { pixTex } from "../engine/three-setup.js";
import { LOOKS, mixLook, mkLook } from "../world/sky.js";
import { FXSKY } from "../world/finale-secrets.js";
import { eEase } from "./emotes.js";
import { pK } from "./premium.js";
import { MAP_EM, mapSky } from "./map.js";

/* ---------- the Eclipse's totality, redone (Léo, 28/12: « totalité pâle ») ----------
   What it was, measured on the wide shot at 12 s (tools/vol2/emo.mjs): a blue-grey sky (mean 55, 61, 75 of 255, 0.6 % of the picture under 32),
   and around the black disc the lamps' halo stretched to 280 m: four grey steps as wide as a third of the sky.
   Now:
   - its own sky (LOOKS.totality): black at the top, indigo, and a band of copper all round the horizon, as under a real one; the land keeps a
     third of the night's light, so the lamps' wave that follows reads from the mountains;
   - the day holds until the disc is nearly eaten, then falls in the last 0.7 s (it eased down from the first bite before);
   - a corona drawn for it: a thin white ring against the disc's edge, two long streamers and shorter ones between, in steps of 2 m of sky
     (4 points of the wide shot), pearl white. It breathes by 3 %.
   The beads, the diamond, the streamers of sparks, the shooting stars and the lamps' wave are unchanged (85-emotes4-map.js). */
const ECL2 = { size: 192, px: 96, half: 23.5 };

export function init() {
 // half: half the moon's side (47 m)
{
  const L = (LOOKS.totality = mkLook()); mixLook(L, LOOKS.night, LOOKS.night, 1);
  ["#020308", "#070916", "#7a3a1a"].forEach((c, i) => L.sky[i].set(c)); L.fog.set("#080a16"); L.cloud.set("#10142a");
  L.hemiC.set("#8a98d8"); L.hemiG.set("#161b2c"); L.hemiI = LOOKS.night.hemiI / 3; L.sunI = LOOKS.night.sunI / 5; L.shadow = 0.2;
  ECL2.tex = pixTex(ECL2.px, ECL2.px, (c, w) => {
    const m = ECL2.size / w, mid = (w - 1) / 2, img = c.createImageData(w, w), hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const x = (i - mid) * m, y = (j - mid) * m, r = Math.hypot(x, y), ds = Math.hypot(Math.max(0, Math.abs(x) - ECL2.half), Math.max(0, Math.abs(y) - ECL2.half)), an = Math.atan2(y, x);
      const long = Math.abs(Math.cos(an - 0.4)) ** 6, rays = Math.min(1, long + 0.5 * Math.abs(Math.cos(an * 2 + 1.1)) ** 8 + 0.25 * Math.abs(Math.cos(an * 5)) ** 4);
      let v = Math.exp(-ds / 3.5) + 0.75 * Math.exp(-ds / (10 + 30 * long)) * (0.35 + 0.65 * rays);
      v = Math.round((v * Math.max(0, Math.min(1, (ECL2.size / 2 - 4 - r) / 20)) + (hash(i, j) - 0.5) * 0.06) * 10) / 10;
      const o = (j * w + i) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = Math.max(0, Math.min(1, v)) * 255;
    }
    c.putImageData(img, 0, 0);
  });
  const d = MAP_EM.find((e) => e.id === "eclipse"), frame0 = d.frame;
  d.frame = (s, t, dt, T_) => {
    frame0(s, t, dt, T_);
    const k = eEase(pK(t, T_.bite, T_.total)), out = eEase(pK(t, T_.out, T_.light)), dark = k * (1 - out), tot = eEase(pK(t, T_.total - 0.7, T_.total)) * (1 - eEase(pK(t, T_.out, T_.out + 1)));
    mapSky(Math.min(1, 0.55 * dark * dark + 0.45 * tot), "totality"); ECL2.k = FXSKY.k;
    if (s.cor.material.map !== ECL2.tex) { s.cor.material.map = ECL2.tex; s.cor.material.needsUpdate = true; }
    s.cor.scale.setScalar(ECL2.size * (1 + 0.03 * Math.sin(t * 2.2))); s.cor.material.color.setRGB(1.5, 1.45, 1.35); s.cor.material.opacity = tot;
  };
}
}
