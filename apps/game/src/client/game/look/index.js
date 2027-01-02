import { SEW } from "../world/sewers-hook.js";
import * as T from "three";
import { atOnce, drawing } from "../engine/slices.js";
import { REDUCED } from "../engine/boot.js";
import { GLOW, HANDS, LAMPS, R, S, cam, scene, simT } from "../engine/three-setup.js";
import { L_, LPOOL, haloTex } from "../world/lights.js";
import { WXS } from "../world/weather.js";
import { grassMat } from "../world/land.js";
import { U, initUniforms, later, settle } from "./state.js";
import { glowOf, installWear, wearAll } from "./wear.js";
import { initLight, lightFrame } from "./light.js";
import { initSky } from "./sky.js";
import { dense, drawFull, initPost } from "./post.js";
import { bakeVolume, deepVolume, shoreFrame } from "./volume.js";
import { initWater } from "./water.js";
import { initPalette } from "./palette.js";
import { initTextures } from "./textures.js";
import { aboveFrame, staleAbove } from "./above.js";
import { grassFrame, grassMesh, initGrass } from "./grass.js";
import { initWind } from "./wind.js";
import { initLife, lifeFrame } from "./life.js";
import { cameraUniforms } from "./view.js";
import { initMirror, mirrorHide } from "./mirror.js";
import { deepFrame, initDeep } from "./deep.js";
import { deepHere, roomFrame } from "./rooms.js";
import { initPools } from "./pools.js";
import { SHOP_LAMP } from "../shop/shop-lamps.js";
import { initShopLight, shopLit } from "./shop-light.js";

/* ---------- the look of the game, over the world as it is built ----------
   install(), once, on a finished world and before its first frame. No box is added to the world and nothing is drawn from its seeds. One file per kind of effect. */
const FLAME = 1.75;
// three.js names every material, geometry and texture with Math.random, which the game seeds: what the look makes must not draw from it, or people would change
const apart = (work) => { let s = 90210; return drawing(() => { s = (s * 16807) % 2147483647; return s / 2147483647; }, work); };
export const install = () => apart(start());
function* start() {
  initUniforms(); initLight(); initSky(); initWater(); initPost(); yield;
  glowOf(GLOW, 1.75); glowOf(LAMPS, 4.2); glowOf(HANDS, 3.2); scene.traverse((o) => { if (o.isInstancedMesh && o.userData.flame) glowOf(o.material, FLAME); });
  for (const part of [initTextures, initWind, initDeep, initGrass, initLife, initPools, initShopLight, installWear]) { yield; part(); } yield* bakeVolume(); initPalette(grassMat); initMirror(); halo(); mirrorHide.push(grassMesh()); later(staleAbove);
  yield* settle();
}
// the glow round a lamp is a picture of four hard rings on 16 squares: in a picture that has haze it reads as steps. Here it falls off smoothly
function halo() {
  const N = 64, c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), d = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const r = Math.hypot((i % N) - 31.5, Math.floor(i / N) - 31.5) / 32, k = Math.max(0, 1 - r); d.data.set([255, 255, 255, 255 * k * k * (0.5 + 0.2 * k)], i * 4); } g.putImageData(d, 0, 0);
  later(() => { haloTex.dispose(); haloTex.image = c; haloTex.magFilter = T.LinearFilter; haloTex.needsUpdate = true; });
}
const V2 = new T.Vector2(); let scan = 0;
function* frame() {
  cam.updateMatrixWorld(); R.getDrawingBufferSize(V2); cameraUniforms(cam, V2.x, V2.y); U.lkT.value = REDUCED ? 0 : simT; U.lkWet.value = WXS.wet; U.lkOut.value = S.room ? 0 : 1; U.lkLit.value = LPOOL.some((l) => l.intensity > 0) ? 1 : 0; U.lkWind.value = REDUCED ? 0 : 1 + 2.2 * (WXS.cur.wind + WXS.gust * 0.8); U.lkLampK.value = Math.max(L_.lamp, deepHere() ? 1 : 0, shopLit() ? SHOP_LAMP.day : 0, Math.min(0.7, (1 - WXS.cur.dk) * 1.6)) * 0.46;
  deepVolume(SEW.below); deepFrame();
  yield; lightFrame(); roomFrame(); shoreFrame(); yield; aboveFrame(); yield; grassFrame(); lifeFrame(); if (simT - scan > 4 || simT < scan) { scan = simT; wearAll(); }
}
let odd = false;
function* paint() {
  R.shadowMap.autoUpdate = false; odd = !odd; yield* frame(); yield; yield* drawFull(odd); // (the shadows are redrawn one picture in two while a mirror needs the other one: what moves is 5 cm late at most)
}
// one picture of the game, on the canvas; the very first one is made in slices, under the loading screen (engine/first-picture.js)
export const draw = () => atOnce(drawSlices());
export function* drawSlices() { dense(); yield* apart(paint()); }
