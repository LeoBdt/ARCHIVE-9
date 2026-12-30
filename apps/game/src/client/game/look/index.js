import { REDUCED, T } from "../engine/boot.js";
import { GLOW, HANDS, LAMPS, R, S, cam, scene, simT } from "../engine/three-setup.js";
import { L_, LPOOL } from "../world/lights.js";
import { WXS } from "../world/weather.js";
import { grassMat } from "../world/land.js";
import { LOOK } from "./hook.js";
import { ST, TIERS, U, any, full, initUniforms, setFamilies, setTier } from "./state.js";
import { glowOf, installWear, wearAll } from "./wear.js";
import { initLight, lightFrame } from "./light.js";
import { initSky } from "./sky.js";
import { drawFull, initPost } from "./post.js";
import { bakeVolume, shoreFrame, volumeStat } from "./volume.js";
import { initWater } from "./water.js";
import { initPalette, paletteStat } from "./palette.js";
import { initTextures } from "./textures.js";
import { tilesStat } from "./tiles.js";
import { aboveFrame, staleAbove } from "./above.js";
import { grassFrame, grassStat, initGrass } from "./grass.js";
import { initWind } from "./wind.js";
import { initLife, lifeFrame } from "./life.js";
import { initPanel, panelFrame } from "./panel.js";

/* ---------- the new look of the game: a mockup to judge, off unless the address asks for it ----------
   ?beau=1 the full tier, ?beau=leger the light one, ?beau=avant everything off (the panel still switches). It is put on a finished world: no box
   added to it, nothing drawn from its seeds. One file per family; state.js says which are on. */
const FLAME = 1.75;
// three.js names every material, geometry and texture with Math.random, which the game seeds: what the look makes must not draw from it, or people would change
function aside(fn) { const own = Math.random; let s = 90210; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; try { return fn(); } finally { Math.random = own; } }
export async function install(tier) { aside(() => start(tier)); }
function start(tier) {
  initUniforms(); initLight(); initSky(); initWater(); initPost();
  glowOf(GLOW, 1.75); glowOf(LAMPS, 4.2); glowOf(HANDS, 3.2); scene.traverse((o) => { if (o.isInstancedMesh && o.userData.flame) glowOf(o.material, FLAME); });
  initTextures(); initWind(); initGrass(); initLife(); installWear(); bakeVolume(); initPalette(grassMat); ST.listen.push(staleAbove); initPanel();
  LOOK.draw = draw; setTier(tier in TIERS ? tier : "complet"); globalThis.__look = { ST, U, setFamilies, setTier, volumeStat, paletteStat, tilesStat, grassStat };
}
const X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), V2 = new T.Vector2(); let scan = 0;
function frame() {
  const t = Math.tan((cam.fov * Math.PI) / 360); cam.matrixWorld.extractBasis(X, Y, Z); U.lkO.value.setFromMatrixPosition(cam.matrixWorld); U.lkX.value.copy(X).multiplyScalar(t * cam.aspect); U.lkY.value.copy(Y).multiplyScalar(t); U.lkZ.value.copy(Z).negate();
  R.getDrawingBufferSize(V2); U.lkRes.value.copy(V2); U.lkT.value = REDUCED ? 0 : simT; U.lkWet.value = WXS.wet; U.lkOut.value = S.room ? 0 : 1; U.lkLit.value = LPOOL.some((l) => l.intensity > 0) ? 1 : 0; U.lkWind.value = REDUCED ? 0 : 1 + 2.2 * (WXS.cur.wind + WXS.gust * 0.8); U.lkLampK.value = Math.max(L_.lamp, Math.min(0.7, (1 - WXS.cur.dk) * 1.6)) * 0.46;
  lightFrame(); shoreFrame(); aboveFrame(); grassFrame(); lifeFrame(); if (simT - scan > 4 || simT < scan) { scan = simT; wearAll(); }
}
const draw = () => aside(paint);
let odd = false;
function paint() { panelFrame(); if (!any()) { R.shadowMap.autoUpdate = true; grassFrame(); lifeFrame(); return R.render(scene, cam); }
  R.shadowMap.autoUpdate = false; if ((odd = !odd)) R.shadowMap.needsUpdate = true; // the shadows are redrawn one picture in two: what moves is 5 cm late at most, and it pays for a good part of the rest
  frame(); if (full()) drawFull(); else R.render(scene, cam); }
