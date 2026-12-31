import { SEW } from "../world/sewers-hook.js";
import * as T from "three";
import { REDUCED } from "../engine/boot.js";
import { GLOW, HANDS, LAMPS, R, S, cam, scene, simT } from "../engine/three-setup.js";
import { L_, LPOOL, haloTex } from "../world/lights.js";
import { WXS } from "../world/weather.js";
import { grassMat } from "../world/land.js";
import { LOOK } from "./hook.js";
import { ST, TIERS, U, any, full, initUniforms, on, setTier } from "./state.js";
import { glowOf, installWear, wearAll } from "./wear.js";
import { initLight, lightFrame } from "./light.js";
import { initSky } from "./sky.js";
import { dense, drawFull, initPost } from "./post.js";
import { bakeVolume, deepVolume, shoreFrame, volumeStat } from "./volume.js";
import { initWater } from "./water.js";
import { initPalette, paletteStat } from "./palette.js";
import { initTextures } from "./textures.js";
import { tilesStat } from "./tiles.js";
import { aboveFrame, staleAbove } from "./above.js";
import { grassFrame, grassMesh, grassStat, initGrass } from "./grass.js";
import { initWind } from "./wind.js";
import { initLife, lifeFrame } from "./life.js";
import { cameraUniforms } from "./view.js";
import { initMirror, mirrorHide } from "./mirror.js";
import { deepFrame, initDeep } from "./deep.js";
import { deepHere, roomFrame } from "./rooms.js";
import { initSkills, skillsFrame } from "./skills.js";
import { initPools } from "./pools.js";
import { initShopLight } from "./shop-light.js";

/* ---------- the new look of the game, over the old one ----------
   install("leger" | "complet" | "avant"), once, on a finished world and before its first frame; then setTier (state.js) at any time. No box is added to
   the world, nothing is drawn from its seeds, and with every family off the game's own text and colours are back. One file per family. */
const FLAME = 1.75;
// three.js names every material, geometry and texture with Math.random, which the game seeds: what the look makes must not draw from it, or people would change
function aside(fn) { const own = Math.random; let s = 90210; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; try { return fn(); } finally { Math.random = own; } }
export const install = (tier) => aside(() => start(tier));
export const measures = { volume: volumeStat, palette: paletteStat, tiles: tilesStat, grass: grassStat }; // what each part took to prepare
function start(tier) {
  initUniforms(); initLight(); initSky(); initWater(); initPost();
  glowOf(GLOW, 1.75); glowOf(LAMPS, 4.2); glowOf(HANDS, 3.2); scene.traverse((o) => { if (o.isInstancedMesh && o.userData.flame) glowOf(o.material, FLAME); });
  initTextures(); initWind(); if (SEW.on) initDeep(); initGrass(); initLife(); initSkills(); initPools(); initShopLight(); installWear(); bakeVolume(); initPalette(grassMat); initMirror(); halo(); mirrorHide.push(grassMesh()); ST.listen.push(staleAbove);
  LOOK.draw = draw; setTier(tier in TIERS ? tier : "complet");
}
// the glow round a lamp is a picture of four hard rings on 16 squares: in a picture that has haze it reads as steps. Here it falls off smoothly
function halo() {
  const own = haloTex.image, near = haloTex.magFilter, N = 64, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), d = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const r = Math.hypot((i % N) - 31.5, Math.floor(i / N) - 31.5) / 32, k = Math.max(0, 1 - r); d.data.set([255, 255, 255, 255 * k * k * (0.5 + 0.2 * k)], i * 4); } g.putImageData(d, 0, 0);
  ST.listen.push(() => { const img = on("air") ? c : own; if (haloTex.image === img) return; haloTex.dispose(); haloTex.image = img; haloTex.magFilter = img === c ? T.LinearFilter : near; haloTex.needsUpdate = true; });
}
const V2 = new T.Vector2(); let scan = 0;
function frame() {
  cam.updateMatrixWorld(); R.getDrawingBufferSize(V2); cameraUniforms(cam, V2.x, V2.y); U.lkT.value = REDUCED ? 0 : simT; U.lkWet.value = WXS.wet; U.lkOut.value = S.room ? 0 : 1; U.lkLit.value = LPOOL.some((l) => l.intensity > 0) ? 1 : 0; U.lkWind.value = REDUCED ? 0 : 1 + 2.2 * (WXS.cur.wind + WXS.gust * 0.8); U.lkLampK.value = Math.max(L_.lamp, deepHere() ? 1 : 0, Math.min(0.7, (1 - WXS.cur.dk) * 1.6)) * 0.46;
  if (SEW.live) { deepVolume(SEW.below); deepFrame(); }
  lightFrame(); roomFrame(); shoreFrame(); aboveFrame(); grassFrame(); lifeFrame(); skillsFrame(); if (simT - scan > 4 || simT < scan) { scan = simT; wearAll(); }
}
let odd = false;
function paint() {
  R.shadowMap.autoUpdate = false; if ((odd = !odd)) R.shadowMap.needsUpdate = true; // the shadows are redrawn one picture in two in the light tier: what moves is 5 cm late at most, and it pays for a good part of the rest. The full tier does it only while a mirror needs the other one
  frame(); if (full()) drawFull(odd); else R.render(scene, cam);
}
// all off: the game's own line, its random draws included
function draw() { dense(); if (any()) return aside(paint); R.shadowMap.autoUpdate = true; grassFrame(); lifeFrame(); R.render(scene, cam); }
