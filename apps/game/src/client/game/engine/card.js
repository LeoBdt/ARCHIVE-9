import { R, scene } from "./three-setup.js";

/* ---------- waiting for the graphics card without holding the page ----------
   A shader used before the card has finished it, or a picture read back before it is drawn, stops the page until it is. Asked ahead, and the page comes back later. */
export const drawn = (o) => o.isMesh || o.isPoints || o.isLine || o.isSprite;
/** Resolves once the card has done what it was asked. */
export function cardDone() {
  const gl = R.getContext(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); const t0 = performance.now();
  return new Promise((r) => { const ask = () => { const s = gl.clientWaitSync(sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 5000) return void setTimeout(ask, 2); gl.deleteSync(sync); r(); }; ask(); });
}
/** Every shader the scene needs for `target`, asked one after the other: the browser writes them beside the page. over: the one material everything is drawn with (scene.overrideMaterial). */
export function* shaders(target, camera, over = null) {
  const one = []; { const seen = new Set(); scene.traverse((o) => { if (!drawn(o) || !o.material) return; for (const m of over ? [over] : [o.material].flat()) { const k = [m.uuid, o.type, !!o.isInstancedMesh, !!o.instanceColor, o.receiveShadow, Object.keys(o.geometry.attributes)].join(); if (!seen.has(k)) { seen.add(k); one.push(o); } } }); }
  const only = { traverse: (f) => f(only.o), traverseVisible() { /* its lamps are the scene's */ } };
  for (const o of one) {
    only.o = o; const was = R.getRenderTarget(), own = o.material; if (over) o.material = over; R.setRenderTarget(target);
    try { R.compile(only, camera, scene); } finally { R.setRenderTarget(was); o.material = own; } yield;
  }
}
/** Once they are all written. The first question to each costs a wait of its own. */
export function* written() {
  yield (async () => { const t0 = performance.now(); while (performance.now() - t0 < 10000 && !R.info.programs.every((p) => p.isReady())) await new Promise((r) => setTimeout(r, 5)); })();
  for (const p of R.info.programs) { p.getUniforms(); yield; }
}
/** A picture read back into `buf`, once it is drawn. */
export function* readBack(rt, w, h, buf) { yield cardDone(); yield R.readRenderTargetPixelsAsync(rt, 0, 0, w, h, buf); }
