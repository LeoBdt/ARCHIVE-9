import * as T from "three";
import { drawSlices } from "../look/index.js";
import { wet } from "../look/mirror.js";
import { shoreAhead } from "../look/volume.js";
import { cardDone, drawn, shaders, written } from "./card.js";
import { MAP3 } from "../ui/map-relief.js";
import { fallAhead } from "../world/weather-fall.js";
import { R, SMOOTH, cam, scene, sun } from "./three-setup.js";
import { drawing } from "./slices.js";

/* ---------- the first picture, little by little ----------
   Drawn in one go it writes every shader, sends every shape and every drawing to the graphics card, and waits for it: seconds during which nothing on the page moves.
   So each of these is done ahead, a few at a time, under the loading screen; the picture itself then costs what any other does. */
const ASIDE = 30; // a layer of three.js nothing else uses: what it holds is drawn alone
const CORNERS = 120000, THINGS = 40; // sent to the card at once: about 5 MB, and as many calls
const own = Math.random;
/** Every shape, its shadow and its drawings, a few at a time, into a picture of a few points nobody sees. */
function* shapes(target) {
  const all = [], lights = [], batches = []; scene.traverseVisible((o) => { if (o.isLight) lights.push(o); else if (drawn(o) && o.layers.mask && o.geometry) all.push(o); });
  for (let i = 0; i < all.length;) { const b = []; let n = 0; while (i < all.length && b.length < THINGS && (!b.length || n + (all[i].geometry.attributes.position?.count ?? 0) <= CORNERS)) { n += all[i].geometry.attributes.position?.count ?? 0; b.push(all[i++]); } batches.push(b); }
  const eye = cam.clone(), auto = R.shadowMap.autoUpdate; eye.layers.set(ASIDE); eye.updateMatrixWorld(); R.shadowMap.autoUpdate = false; for (const l of lights) l.layers.enable(ASIDE);
  for (const b of batches) {
    const cull = b.map((o) => o.frustumCulled); for (const o of b) { o.layers.enable(ASIDE); o.frustumCulled = false; }
    R.shadowMap.needsUpdate = true; const was = R.getRenderTarget(); R.setRenderTarget(target); R.render(scene, eye); R.setRenderTarget(was);
    b.forEach((o, i) => { o.layers.disable(ASIDE); o.frustumCulled = cull[i]; }); yield cardDone();
  }
  for (const l of lights) l.layers.disable(ASIDE); R.shadowMap.autoUpdate = auto; R.shadowMap.needsUpdate = true;
}
/** How far each shape reaches (what is out of sight is not drawn): three.js measures it at a shape's first picture, corner by corner, a whole region in one go. */
export function* reaches() {
  const all = new Set(), c = new T.Vector3(), box = new T.Box3(); scene.traverse((o) => { if (o.isInstancedMesh) { if (!o.boundingSphere) all.add(o); } else if (drawn(o) && !o.isSprite && o.geometry?.attributes.position) all.add(o.geometry); });
  for (const g of all) {
    if (g.boundingSphere) continue; const p = g.attributes?.position; if (!p || p.count < 20000 || g.morphAttributes.position) { g.computeBoundingSphere(); yield; continue; }
    box.makeEmpty(); for (let i = 0; i < p.count; i++) { if (!(i & 8191)) yield; box.expandByPoint(c.fromBufferAttribute(p, i)); }
    const s = new T.Sphere(); box.getCenter(s.center); let far = 0; for (let i = 0; i < p.count; i++) { if (!(i & 8191)) yield; far = Math.max(far, s.center.distanceToSquared(c.fromBufferAttribute(p, i))); } s.radius = Math.sqrt(far); g.boundingSphere = s;
  }
}
/** All of it. map: the map's own shaders too. */
export const pictureAhead = (map) => drawing(own, (function* () {
  const target = new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, samples: SMOOTH ? 4 : 0 }); // (as the picture's own, look/post.js: a shader is finished for the kind of picture it draws in)
  if (sun.parent) scene.updateMatrixWorld(); yield;
  yield* shaders(target, cam); if (map) yield* MAP3.warm.send(shaders); yield* written();
  yield* shapes(target); target.dispose();
  yield* fallAhead(); yield* shoreAhead(); yield* wet(); yield cardDone();
})());
/** The picture, then the map's model. */
export const pictureSlices = () => drawing(own, drawSlices());
export const mapAhead = () => drawing(own, MAP3.warm.make());
