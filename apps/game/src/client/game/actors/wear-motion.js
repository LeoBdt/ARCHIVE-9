import { REDUCED } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { HASH, R, cam, scene, simT } from "../engine/three-setup.js";
import { GRAIN } from "./figures-grain.js";

/* ---------- what moves by itself on a wardrobe figure (a trial set, Léo's ask of 27/12) ----------
   Nineteen pieces, same ids as in the wardrobe; each is drawn in a part of its own, hung from the body or the head at a hinge (c.anim, 32-wear-1-pieces.js):
     back  cape, longcape    the cloth hangs from the yoke: it breathes in the wind and lifts behind who walks
     extra scarf             its end sways on the chest
     back  dragon, fairy, angel   each wing turns on the spine: a slow beat, quicker for the fairy
     extra lantern           its flame wavers in the cage
     head  halo              it floats over the head and turns slowly
     head  helm              its plume trembles
   Each also answers the gesture of who wears it, emotes included (wearAnimMove: the chest's lean, the head's tilt, a jump, a spin).
   and ten more (28/12), some hung from the left arm, with what the hand holds:
     extra torch             its flame wavers (the lantern's)
     extra staff             its orb breathes
     extra scales            they swing from the hand; back hotte: the pot hung on its side does too
     extra crystal           it floats beside the head and turns
     back  banner            the cloth flies from the pole, and trails behind who walks
     back  foxtail           it wags
     head  catears           an ear flicks now and then
     head  bardhat, merchcap the feather, the tassel tremble (the helm's plume)
   Cost: a part that moves is one more mesh on who wears it (one more again for its relief), and one line of arithmetic a frame, only while it
   is on screen (its mesh says so when it is drawn; nothing is searched). The system's « reduce motion »: nothing moves and the
   pieces are drawn in the body's own mesh, as any other. */
export const WANIM = { on: new Set(), frame: 0 };
export function wearAnimAdd(pv, sg, kind, k, owner) {
  const a = { pv, kind, k, owner, seen: -9, ph: (owner.id * 2.399) % 6.283, w: 0, y0: pv.position.y, fall: 0, spin: 0, lean: 0, roll: 0, up: 0, yaw: 0 }, m = sg.children.find((x) => x.isMesh); if (!m) return null;
  m.onBeforeRender = (r, s, camera) => { if (camera === cam) { a.seen = WANIM.frame; WANIM.on.add(a); } };
  return a;
}
function wearAnimTick() {
  const t = simT, fr = ++WANIM.frame;
  for (const a of WANIM.on) {
    if (a.seen < fr - 2) { WANIM.on.delete(a); continue; } // off screen or gone: it stays as it was
    wearAnimMove(a, t);
  }
}
// one piece at time t (the wardrobe's own views call it for the figures they show: 87-garde-1-vues.js)
export function wearAnimMove(a, t) {
  const pv = a.pv, p = a.ph, u = a.owner.userData, L = u.limbs, rg = u.rig, cl = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  /* The gesture (an emote poses the rig's nodes, 85-emotes.js; no rig: he never made one, all is 0): how far the chest leans forward and
     sideways, the head's own tilt on it, and how fast the figure goes up, down and round. Each is followed with a damped lag (a time
     constant of 1/6 s), so a cloth arrives after the body and settles, and a still picture (t does not move) keeps what it had. */
  const lean = rg ? rg.torso.rotation.x + rg.rig.rotation.x : 0, roll = rg ? rg.torso.rotation.z + rg.rig.rotation.z : 0, hx = rg ? rg.head.rotation.x : 0, hz = rg ? rg.head.rotation.z : 0;
  const up = rg ? rg.rig.position.y : 0, yaw = rg ? rg.rig.rotation.y + rg.torso.rotation.y : 0, dt = Math.min(0.1, t - (a.t ?? t)), e = dt > 0 ? 1 - Math.exp(-dt * 6) : 0;
  if (dt > 0) { a.fall += (cl((-(up - a.up) / dt) * 0.25, -0.3, 0.9) - a.fall) * e; a.spin += (Math.min(1, Math.abs(yaw - a.yaw) / dt / 6) - a.spin) * e; }
  a.t = t; a.up = up; a.yaw = yaw; a.lean += (lean - a.lean) * (e || 1); a.roll += (roll - a.roll) * (e || 1);
  // what hangs from the left arm (a torch, the scales) also turns with it
  a.arm ??= pv.parent?.parent === L[2]; const ax = a.arm ? L[2].rotation.x : 0, az = a.arm ? L[2].rotation.z : 0;
  // how wide the legs are apart says he walks (seated, both are forward: it does not lift); eased so the cloth does not pump with each step
  if (a.kind === "cape" || a.kind === "banner") a.w += (Math.min(1, Math.abs(L[0].rotation.x - L[1].rotation.x) / 0.8) - a.w) * 0.08;
  // A cloth on the back hangs down whatever the chest does: it leaves the back of who leans backwards, lifts in a fall and in a spin; it never
  // goes under 0.03 (flat on the back: a bow lays it there, it does not cross the body)
  if (a.kind === "cape") pv.rotation.x = cl(0.05 + 0.04 * Math.sin(t * 1.7 + p) + 0.02 * Math.sin(t * 4.3 + p * 2) + a.w * (0.42 + 0.06 * Math.sin(t * 9 + p)) - a.lean + a.fall * 0.8 + a.spin * 0.7, 0.03, 1.5);
  // the scarf's end, on the chest: the same, mirrored (never past -0.05, flat on the chest)
  else if (a.kind === "scarf") { pv.rotation.x = cl(-0.13 - 0.09 * Math.sin(t * 2.1 + p) - 0.03 * Math.sin(t * 5.2 + p) - a.lean - a.fall * 0.5 - a.spin * 0.5, -1.4, -0.05); pv.rotation.z = 0.08 * Math.sin(t * 1.3 + p * 3) - a.roll * 0.6; }
  // wings open in a fall and fold a little in a spin
  else if (a.kind === "wing") { const fairy = u.wear?.back === "fairy"; pv.rotation.y = a.k * cl((fairy ? 0.25 + 0.3 * Math.sin(t * 14 + p) : 0.2 + 0.28 * Math.sin(t * 2.4 + p)) + a.fall * 0.5 - a.spin * 0.15, -0.1, 1.1); }
  // a flame stays upright on a tilted hand or body, and flickers harder in a spin
  else if (a.kind === "flame") { const f = 0.86 + (0.1 + 0.1 * a.spin) * Math.sin(t * 11 + p) + 0.04 * Math.sin(t * 23 + p * 2); pv.scale.set(0.9 + 0.1 * f, f, 0.9 + 0.1 * f); pv.rotation.x = cl(-(a.lean + ax), -1.3, 1.3); pv.rotation.z = cl(-(a.roll + az), -1.3, 1.3); }
  // the halo stays level over a tilted head, and is late on a jump
  else if (a.kind === "halo") { pv.position.y = 0.8 + 0.035 * Math.sin(t * 1.6 + p) + a.fall * 0.15; pv.rotation.set(cl(-(a.lean + hx), -0.9, 0.9), t * 0.6 + p, cl(-(a.roll + hz), -0.9, 0.9), "YXZ"); }
  else if (a.kind === "pulse") pv.scale.setScalar(1 + 0.11 * Math.sin(t * 2.3 + p) + 0.03 * Math.sin(t * 7.1 + p));
  // what hangs (the scales, a pot) hangs down
  else if (a.kind === "sway") { pv.rotation.z = cl(0.13 * Math.sin(t * 2.6 + p) - (a.roll + az), -1.4, 1.4); pv.rotation.x = cl(0.09 * Math.sin(t * 1.9 + p * 2) - (a.lean + ax), -1.4, 1.4); }
  else if (a.kind === "float") { pv.position.y = a.y0 + 0.05 * Math.sin(t * 1.4 + p) + a.fall * 0.12; pv.rotation.y = t * 0.9 + p; }
  else if (a.kind === "banner") pv.rotation.y = 0.14 * Math.sin(t * 2.2 + p) + 0.06 * Math.sin(t * 5.6 + p * 2) + a.w * (0.75 + 0.07 * Math.sin(t * 8 + p)) + a.spin * 0.8; // + turns it towards the back
  else if (a.kind === "tail") { pv.rotation.z = 0.3 * Math.sin(t * 6.5 + p) - a.roll; pv.rotation.x = cl(0.06 * Math.sin(t * 2.1 + p) - a.lean + a.fall * 0.6, -0.2, 1.3); }
  // an ear: still, then one quick flick outwards every 2.2 s or so (the two ears are half a beat apart)
  else if (a.kind === "ear") { const k = (t * 0.45 + p * 0.16 + (a.k > 0 ? 0.5 : 0)) % 1; pv.rotation.z = k < 0.08 ? -a.k * 0.3 * Math.sin((k / 0.08) * Math.PI) : 0; }
  // a plume, a tassel: late on the head's nod, blown back in a fall
  else if (a.kind === "plume") { pv.rotation.z = 0.05 * Math.sin(t * 17 + p) + 0.03 * Math.sin(t * 3.1 + p) - cl((a.roll + hz) * 0.4, -0.5, 0.5); pv.rotation.x = 0.02 * Math.sin(t * 21 + p * 2) - cl((a.lean + hx) * 0.4, -0.5, 0.5) + a.fall * 0.4; }
}

export function init() {
if (!REDUCED) { const b = scene.onBeforeRender; scene.onBeforeRender = function (rd, sc, camera, ...more) { b.call(this, rd, sc, camera, ...more); if (camera === cam) wearAnimTick(); }; }

/* #wearstat: what a frame costs once every figure on screen has its relief. body[data-wearstat]: draw calls and triangles of one frame, how many
   figures are in the world, and one villager's own triangles (flat, and its relief) */
if (new RegExp("(?:^#|&)wearstat(?:&|$)").test(HASH)) { const wsT = setInterval(() => {
  try { if (GATEKEEP.on) return; } catch { return; } clearInterval(wsT);
  setTimeout(() => {
    const waits = () => [...GRAIN.live].some((f) => f.seen >= 0 && GRAIN.mode() !== "a" && (!f.C || (GRAIN.mode() === "b" && !f.D)) && f.g.visible);
    let n = 0; do { R.render(scene, cam); } while (++n < 400 && waits());
    R.info.autoReset = false; R.info.reset(); R.render(scene, cam); const calls = R.info.render.calls, tris = R.info.render.triangles; R.info.autoReset = true;
    const one = [...GRAIN.live].find((f) => f.D && f.g.userData.name && !f.g.userData.wear?.kind), mine = [...GRAIN.live].filter((f) => f.g.userData.wearParts).length;
    document.body.dataset.wearstat = JSON.stringify({ anim: !REDUCED, mode: GRAIN.mode(), renders: n, calls, tris, figures: GRAIN.live.size, wardrobe: mine, moving: WANIM.on.size, one: one ? { name: one.g.userData.name, flat: one.trisC, relief: one.trisD } : null });
  }, 3000);
}, 200); }
}
