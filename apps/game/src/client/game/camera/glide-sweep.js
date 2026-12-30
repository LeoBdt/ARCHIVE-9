import { T } from "../engine/boot.js";
import { HASH, S, cam, simT } from "../engine/three-setup.js";
import { SFX, snd } from "../sound/sound.js";
import { player } from "../actors/people.js";
import { hk } from "../ui/pointing.js";
import { CAM, CAM_GAP, CAM_MIN, CAM_ZOOM, GHOSTS } from "./camera.js";
import { CAM_THRESH, gateU, roomOf } from "./camera-rooms.js";
import { CAM_GLIDE, GLIDE, GLIDE_FAST, GLIDE_GAP, GLIDE_STEP, camGliding, glideAt, glideFree, set_camGliding, straightGlide } from "./glide.js";
import { camTarget, curLook } from "../engine/loop.js";

/* ---------- a door's glide from anywhere (rule 4 of 86-camera.js): round the building or over its roof, then through the doorway; and the way out ----------
   straightGlide (glide.js) goes straight: from the side of a door or from behind its building that way is not free air, and the camera cut
   (36 entries of 60). It now SWEEPS: it turns round the doorway to its axis, coming closer, rises over what is in the way (a roof, the houses across
   the street), comes down before the door and goes in under the lintel behind you. Every point of the way is checked before it leaves (glideFree:
   the same free air as the straight glide); the shortest free one of SW_WAYS is taken; none: the cut, with its heading.
   - Pace: that of the straight glide you know, the whole 27 m of the street's camera in CAM_GLIDE (SW_PACE); never shorter than CAM_GLIDE.
   - A long way starts before the threshold, so that it ends CAM_GLIDE after it like the short one; not before you stand in the doorway
     itself (u < its depth): walking past a door, or up to it, moves nothing. You step back out: it goes back along the same way.
   - It never passes through you: while you stand in the doorway it waits SW_KEEP behind.
   THE WAY OUT: the room's camera, behind you (rule 10), follows you through the doorway to the street's, which stands behind you on the door's
   axis, before the wall you left (camCut, CAM.out): you look where you walk. It backs off as you leave the wall.
   E « entrer » and Échap « sortir » take the same ways (doorKey), the door opens for the camera.
   #camnosweep: the straight glide or the cut, #camoutold: the way out as it was, both to compare.
   #glidelog: body[data-glidelog] = every threshold: [building, in | out, straight | sweep | cut, s, m, ° off the axis] */
let SW_PACE;
const SW_KEEP = 2.2;
const SW_N = 48;
const SW_RG = 2.6;
export let SW_OUTOLD;
// [how late it comes closer (a power), how far it rises on the way (m)]; and, inside, how it leaves the door's axis: all the way to its place, or at once
const SW_WAYS = [];
export let DGL;
const swSs = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
function swLog(h, inw, how, a = null) { const L = DGL.log; L.push([h.name, inw ? "in" : "out", how, +(DGL.T || CAM_GLIDE).toFixed(2), +(DGL.w?.len ?? 0).toFixed(1), a === null ? 0 : Math.round((a * 180) / Math.PI)]); if (L.length > 200) L.shift(); if (HASH.includes("glidelog")) document.body.dataset.glidelog = JSON.stringify(L); }
// the way's point at s (0: outside, O; 1: inside, I)
function swAt(g, O, I, w, s, out) {
  const mid = (g.a0 + g.a1) / 2, uO = ((g.ax ? O.z : O.x) - g.in) * g.sg - g.depth, vO = (g.ax ? O.x : O.z) - mid, uI = ((g.ax ? I.z : I.x) - g.in) * g.sg - g.depth, vI = (g.ax ? I.x : I.z) - mid;
  const r0 = Math.hypot(uO, vO), a0 = Math.atan2(vO, uO) + w.side * Math.PI * 2, rg = Math.min(SW_RG, r0 * 0.6), r = r0 + (uI - r0) * s ** w.p, yg = Math.min(g.y1 - GLIDE_GAP - 0.05, Math.max(O.y, 1.6)); let u, v, y;
  if (r > rg) { const x = ((r0 - r) / (r0 - rg)) ** (1 / w.p), a = a0 * (1 - swSs(x)); u = r * Math.cos(a); v = r * Math.sin(a); y = O.y + (yg - O.y) * swSs(x) + w.up * Math.sin(Math.PI * x) ** 2; }
  else { u = r; const e0 = -g.depth - GLIDE_GAP, k = w.wide ? swSs((r - e0) / Math.min(-0.01, uI - e0)) : swSs((e0 - r) / (CAM_GAP - GLIDE_GAP)); v = vI * k; y = yg + (I.y - yg) * k; }
  u = g.in + (u + g.depth) * g.sg; v += mid; return out.set(g.ax ? v : u, y, g.ax ? u : v);
}
// the leaf counts as it will stand, open (it is on its way when the camera leaves, open when it comes)
function swFree(h, g, P, keep = 0) { const L = h.leaf; GLIDE.leaf = L.rot + L.sgn * (L.k > 0.05 ? L.way : DGL.inw ? -1 : 1) * 1.45; const ok = glideFree(h, g, P.x, P.y, P.z, keep); GLIDE.leaf = null; return ok; }
// the shortest free way from O to I through that door, its length measured, or null
function swPlan(h, O, I, inw) {
  if (DGL.off) return null; const g = roomOf(h).gates[0], mid = (g.a0 + g.a1) / 2, a0 = Math.atan2((g.ax ? O.x : O.z) - mid, ((g.ax ? O.z : O.x) - g.in) * g.sg - g.depth); let best = null; DGL.inw = inw;
  // (either end may stand nearer to a thing than the way asks: the 2 m around it are where the camera is already allowed)
  const near = [swFree(h, g, O) ? 0 : 2, swFree(h, g, I) ? 0 : 2];
  for (const side of Math.abs(a0) > 2 ? [0, -Math.sign(a0)] : [0]) for (const [p, up] of SW_WAYS) for (const wide of [true, false]) {
    const w = { side, p, up, wide, len: 0, at: [0] }; DGL.Q.copy(O); let ok = true;
    for (let i = 1; i <= SW_N && ok; i++) { swAt(g, O, I, w, i / SW_N, DGL.P); w.len += DGL.P.distanceTo(DGL.Q); w.at.push(w.len); DGL.Q.copy(DGL.P); ok = (best === null || w.len < best.len) && (i === SW_N || DGL.P.distanceTo(O) < near[0] || DGL.P.distanceTo(I) < near[1] || swFree(h, g, DGL.P)); }
    if (ok) { best = w; w.a = a0; break; } else if (DGL.why) (DGL.why[w.at.length - 1] ??= []).push(`${DGL.P.x.toFixed(1)},${DGL.P.y.toFixed(1)},${DGL.P.z.toFixed(1)}`);
  }
  return best;
}
// from the share of the way gone to s: even in metres
function swS(w, k) { const d = k * w.len, A = w.at; let i = 1; while (i < SW_N && A[i] < d) i++; return (i - 1 + Math.min(1, (d - A[i - 1]) / Math.max(1e-6, A[i] - A[i - 1]))) / SW_N; }
// is the straight glide free between these two places (straightGlide's own check, asked before the threshold)
function swStraight(h, O, I) {
  const g = roomOf(h).gates[0], N = Math.round(CAM_GLIDE * 60), most = Math.max(GLIDE_STEP, (GLIDE_FAST * O.distanceTo(I)) / N), was = GLIDE.wide; let ok = false;
  for (const wide of [true, false]) { GLIDE.wide = wide; DGL.Q.copy(O); ok = true; for (let i = 1; i < N && ok; i++) { glideAt(g, O, I, swSs(i / N), DGL.P); ok = swFree(h, g, DGL.P) && DGL.P.distanceTo(DGL.Q) <= most; DGL.Q.copy(DGL.P); } if (ok) break; }
  GLIDE.wide = was; return ok;
}
// where the room's camera will stand when you are at the threshold: behind you on the axis, CAM_MIN away, its pitch
function swInside(h, out) { const g = roomOf(h).gates[0], n = g.in - CAM_GAP * g.sg, mid = (g.a0 + g.a1) / 2, r = h.cam, p = Math.min(r.pitch[1], Math.max(r.pitch[0], S.pitch)); return out.set(g.ax ? mid : n, g.r.box[1] + 1.5 + CAM_MIN * Math.sin(p), g.ax ? n : mid); }
function swGo(h, w, inw, crossed) { Object.assign(DGL, { on: true, h, w, inw, crossed, t: 0, T: Math.max(CAM_GLIDE, w.len / SW_PACE), t0: simT }); DGL.err.set(0, 0, 0); DGL.last.copy(cam.position); DGL.look.copy(curLook); DGL.fov = cam.fov; }
// E and Échap: you are on the other side at once, the camera takes the door's way, its leaf opens for it
export function doorKey(b, inw) { if (!b?.leaf || S.tp || S.intro || S.st || !simT) return; DGL.key = { b, inw, at: simT }; DGL.on = false; }
// a way that closes on the camera (you turned, a leaf came back): the next free one from where it stands, twice at most, then the cut
function swAgain(h, inw, from, pos) {
  const w = (DGL.again = (DGL.again ?? 0) + 1) <= 2 ? swPlan(h, inw ? from : pos, inw ? pos : from, inw) : null; if (!w) { swLog(h, inw, "cut"); DGL.cut++; return false; }
  const A = from.clone(); (inw ? DGL.O : DGL.I).copy(A); swGo(h, w, inw, true); DGL.last.copy(A); swAt(roomOf(h).gates[0], inw ? A : pos, inw ? pos : A, w, inw ? 0 : 1, DGL.P); DGL.err.copy(A).sub(DGL.P); DGL.T = Math.max(w.len / SW_PACE, CAM_GLIDE / 2); swLog(h, inw, "sweep, again", w.a); return true;
}
const swBusy = () => S.st || S.tp || S.follow || S.intro;
let _camGliding8;

// called by the loop once the camera's place is known (pos, look): a door's way in or out, straight when that is free air, else the sweep
export function camGlide(pos, look, dt) {
  const Z = DGL, P = player.position, key = Z.key; Z.key = null;
  if (swBusy()) { Z.on = false; Z.plan = null; Z.u = null; return straightGlide(pos, look, dt); }
  if (key && simT - key.at < 0.3) {
    // (a key's hop is a cut for the camera of the walk; from where it stood, the way through the door)
    const h = key.b, L = h.leaf, A = cam.position, w = key.inw === (CAM.b === h) ? swPlan(h, key.inw ? A : pos, key.inw ? pos : A, key.inw) : null; GLIDE.on = false;
    if (w) { if (!L.open) { L.open = true; L.k = Math.max(L.k, 0.06); L.way = key.inw ? -1 : 1; L.at.thru = true; snd(SFX.open, L.at, 0.7); } (key.inw ? Z.O : Z.I).copy(A); swGo(h, w, key.inw, true); Z.swept++; swLog(h, key.inw, "sweep, key", w.a); }
    else { Z.cut++; swLog(h, key.inw, "cut, key"); }
  }
  if (!Z.on) {
    // in the doorway, on your way in, the street's camera outside: is it a door the straight glide cannot take?
    const h = S.room, g = !CAM.b && h?.leaf && CAM.door ? CAM.door : null, u = g ? gateU(g, P) : null, v = g && Z.u !== null && dt > 0 ? (Z.u - u) / dt : 0; Z.u = u;
    if (!g) Z.plan = null;
    else if (v > 1) {
      if (!Z.plan || Z.plan.h !== h) { swInside(h, Z.I); Z.inw = true; Z.plan = { h, w: swStraight(h, cam.position, Z.I) ? null : swPlan(h, cam.position, Z.I, true) }; }
      const w = Z.plan.w; if (w && ((u + CAM_THRESH) / v <= Math.max(CAM_GLIDE, w.len / SW_PACE) - CAM_GLIDE + dt || pos.distanceTo(cam.position) > 2 * GLIDE_STEP /* (the street's camera jumps there, in front of a house: the way begins before that) */)) { Z.O.copy(cam.position); Z.again = 0; swGo(h, w, true, false); Z.swept++; swLog(h, true, "sweep", w.a); }
    }
  }
  const G = GLIDE, n0 = G.n, was = G.on && G.fresh, gone = [G.b, G.inw];
  if (!Z.on) {
    const broke = G.broke; straightGlide(pos, look, dt);
    // the threshold itself: the straight glide has just been asked for; refused, the sweep from here
    if (was && G.n === n0 && !G.on) { const [h, inw] = gone, w = swPlan(h, inw ? G.A : pos, inw ? pos : G.A, inw); if (w) { (inw ? Z.O : Z.I).copy(G.A); swGo(h, w, inw, true); G.cuts--; Z.again = 0; Z.swept++; swLog(h, inw, "sweep, late", w.a); } else { Z.cut++; swLog(h, inw, "cut"); } }
    else if (was && G.n > n0) { Z.T = 0; Z.w = null; Z.again = 0; swLog(gone[0], gone[1], "straight"); }
    // (the straight way closed under it: another one from where it is)
    if (G.broke > broke) swAgain(gone[0], gone[1], G.last, pos);
    if (!Z.on) return;
  }
  const g = roomOf(Z.h).gates[0]; G.on = false;
  // which of its two ends moves with you: the street's camera until you are past the threshold, then the room's
  if (Z.inw && !Z.crossed) {
    if (CAM.b === Z.h) { Z.crossed = true; swAt(g, Z.O, pos, Z.w, swS(Z.w, swSs(Z.t)), Z.P); Z.err.copy(Z.last).sub(Z.P); Z.since = simT; }
    else { if (pos.distanceTo(Z.O) < GLIDE_STEP) Z.O.copy(pos); /* (it jumps by itself, a house across the street: not with it) */ if (gateU(g, P) > g.depth + 0.3 || !CAM.door) Z.back = true; }
  }
  if (Z.back && Z.crossed) Z.back = false;
  const O = Z.inw ? Z.O : pos, I = Z.inw ? (Z.crossed ? pos : Z.I) : Z.I, at = (t) => { const k = swS(Z.w, swSs(t)); return swAt(g, O, I, Z.w, Z.inw ? k : 1 - k, Z.P); };
  let t = Math.min(1, Math.max(0, Z.t + ((Z.back ? -dt : dt) / Z.T))); at(t);
  // you stand in its way: it waits there
  { const d = Math.hypot(Z.P.x - camTarget.x, Z.P.y - camTarget.y, Z.P.z - camTarget.z), d0 = Z.last.distanceTo(camTarget); if (d < Math.min(SW_KEEP, I.distanceTo(camTarget), O.distanceTo(camTarget)) - 0.05 && d < d0 && t < 1) { t = Z.t; at(t); Z.wait = (Z.wait ?? 0) + dt; } else Z.wait = 0; }
  Z.t = t; Z.err.multiplyScalar(Math.exp(-dt * 10)); if (Z.err.lengthSq() > 1e-6) { Z.Q.copy(Z.P).add(Z.err); if (swFree(Z.h, g, Z.Q)) Z.P.copy(Z.Q); }
  const over = Z.back ? t <= 0 : t >= 1;
  if (over || (t < 1 && t > 0 && !swFree(Z.h, g, Z.P) && Z.P.distanceTo(O) > 2 && Z.P.distanceTo(I) > 2) || Z.wait > 1) { if (!over) { Z.broke++; swLog(Z.h, Z.inw, "broke at " + t.toFixed(2)); } const go = !over && (Z.crossed || !Z.inw) && Z.wait <= 1; Z.on = false; Z.back = false; Z.plan = null; Z.wait = 0; if (go && swAgain(Z.h, Z.inw, Z.last, pos)) { pos.copy(Z.last); look.copy(Z.look); } return; }
  pos.copy(Z.P); Z.last.copy(Z.P); Z.look.lerp(look, 1 - Math.exp(-dt * 12)); look.copy(Z.look);
  if (simT - (Z.since ?? -9) < CAM_GLIDE) GHOSTS.since = simT; // (as for the straight glide: no silhouette for the half second the wall is in between)
}

export function init() {
/* ---------- a door's glide from anywhere (rule 4 of 86-camera.js): round the building or over its roof, then through the doorway; and the way out ----------
   straightGlide (glide.js) goes straight: from the side of a door or from behind its building that way is not free air, and the camera cut
   (36 entries of 60). It now SWEEPS: it turns round the doorway to its axis, coming closer, rises over what is in the way (a roof, the houses across
   the street), comes down before the door and goes in under the lintel behind you. Every point of the way is checked before it leaves (glideFree:
   the same free air as the straight glide); the shortest free one of SW_WAYS is taken; none: the cut, with its heading.
   - Pace: that of the straight glide you know, the whole 27 m of the street's camera in CAM_GLIDE (SW_PACE); never shorter than CAM_GLIDE.
   - A long way starts before the threshold, so that it ends CAM_GLIDE after it like the short one; not before you stand in the doorway
     itself (u < its depth): walking past a door, or up to it, moves nothing. You step back out: it goes back along the same way.
   - It never passes through you: while you stand in the doorway it waits SW_KEEP behind.
   THE WAY OUT: the room's camera, behind you (rule 10), follows you through the doorway to the street's, which stands behind you on the door's
   axis, before the wall you left (camCut, CAM.out): you look where you walk. It backs off as you leave the wall.
   E « entrer » and Échap « sortir » take the same ways (doorKey), the door opens for the camera.
   #camnosweep: the straight glide or the cut, #camoutold: the way out as it was, both to compare.
   #glidelog: body[data-glidelog] = every threshold: [building, in | out, straight | sweep | cut, s, m, ° off the axis] */
SW_PACE = CAM_ZOOM / CAM_GLIDE;
SW_OUTOLD = hk("camoutold"); for (const up of [0, 3, 6, 10, 15]) for (const p of [1, 1.6, 2.4]) SW_WAYS.push([p, up]);
DGL = { on: false, off: hk("camnosweep"), h: null, inw: true, t: 0, T: 0, w: null, O: new T.Vector3(), I: new T.Vector3(), P: new T.Vector3(), Q: new T.Vector3(), last: new T.Vector3(), err: new T.Vector3(), look: new T.Vector3(), crossed: false, plan: null, key: null, u: null, log: [], swept: 0, cut: 0, broke: 0 };
_camGliding8 = camGliding; set_camGliding(() => DGL.on || _camGliding8());
}
