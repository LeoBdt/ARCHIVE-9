import { REDUCED, V } from "../engine/boot.js";
import { UNIT, add, simT } from "../engine/three-setup.js";
import { figThing } from "../actors/figures.js";
import { player } from "../actors/people.js";
import { FX_GOLD, FX_SMOKE, FX_TX, fxDust, fxPut, fxRnd } from "../emotes/particles.js";

/* ---------- your letter: over your head on the road, then in the air. Only you see it ---------- */
export const LET = { g: null, how: null, from: null, to: null, t: 0, dur: 1, h: 0, done: null, big: 1.35 };
function make(kind) {
  const old = LET.g; if (old) { old.removeFromParent(); old.traverse((m) => m.geometry && m.geometry !== UNIT && m.geometry.dispose()); }
  LET.g = kind ? add(figThing(kind)) : null; if (LET.g) LET.g.traverse((m) => (m.raycast = () => { /* the pointer goes through */ }));
}
const over = (out) => out.copy(player.position).setY(player.position.y + 2.75 + (REDUCED ? 0 : Math.sin(simT * 2.6) * 0.09));
export function letterCarry() { make("letter"); LET.how = "carry"; LET.born = simT; over(LET.g.position); fxDust(LET.g.position.x, LET.g.position.y, LET.g.position.z, 8, 1.2, FX_GOLD, FX_SMOKE, FX_TX); }
export function letterFly(kind, from, to, dur, h, done) { make(kind); Object.assign(LET, { how: "fly", from: from.clone(), to: to.clone(), t: 0, dur: REDUCED ? 0.01 : dur, h, done }); LET.g.position.copy(from); }
export function letterGone() { make(null); LET.how = null; }
export const letterAt = () => LET.g?.position ?? null;
export function letterTick(dt) {
  const g = LET.g; if (!g) return;
  g.scale.setScalar(LET.big * (LET.how === "carry" && !REDUCED ? 0.5 + 0.5 * Math.min(1, (simT - LET.born) / 0.5) : 1)); // it comes to your hands the size it had on the paper
  if (LET.how === "carry") {
    g.visible = player.visible; over(LET.g.position);
    // shown by its face, tipped to the camera behind you; it leans as you turn
    const turn = Math.atan2(Math.sin(player.rotation.y + Math.PI - g.rotation.y), Math.cos(player.rotation.y + Math.PI - g.rotation.y)); g.rotation.y += turn * (1 - Math.exp(-dt * 6)); g.rotation.x = 0.95; g.rotation.z = Math.max(-0.3, Math.min(0.3, turn * 0.4));
  } else {
    LET.t += dt; const u = Math.min(1, LET.t / LET.dur), e = u * u * (3 - 2 * u);
    g.position.lerpVectors(LET.from, LET.to, e); g.position.y += Math.sin(e * Math.PI) * LET.h; g.rotation.set(0.9, simT * 7, 0);
    if (!REDUCED) fxPut(g.position.x + fxRnd(0.2), g.position.y, g.position.z + fxRnd(0.2), fxRnd(0.3), -0.3, fxRnd(0.3), FX_GOLD, FX_SMOKE, FX_TX * 1.5, 0.7);
    if (u >= 1) { const fn = LET.done; letterGone(); fn?.(); }
  }
}
/** Where it leaves you from. */
export const letterHand = () => player.position.clone().add(V(0, 2.7, 0));
