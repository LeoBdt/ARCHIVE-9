import * as T from "three";
import { nearSolids, simT } from "../engine/three-setup.js";
import { seedOf } from "../data/server-data.js";
import { buildings } from "../world/buildings.js";
import { paveAt } from "../world/land.js";
import { movers, player, villagers, visitors } from "./people.js";
import { hitsBody } from "./physics.js";

/* ---------- how a villager walks ----------
   The way there is the one of villagers.js. Here is how it is walked: the feet hold the ground (a step is as long as what the body
   covers), one starts and stops in a stride or two, turns with the shoulders before going, slows in a bend, steps aside for people and things.
   Lengths in metres, times in seconds, angles in radians. */
const LEG = 0.7; // from the hip to the ground (WEAR_PIV)
const SPEED_UP = 3, SLOW_DOWN = 2.4; // m/s²: a stroll of 2 m/s is reached, or left, within its own length of a body
const TURN = 3.6; // rad/s at most: half a turn takes a second
const ABOUT = 1.1; // further round than that, one turns on the spot first
const BEND = 1.3; // a corner is cut that far from its point: the lane is 1.4 from the kerb
const LOOK = 2.6, SIDE = 0.8, ASIDE = 1.1; // how far one looks ahead, the room two people need, how far one leaves one's line
const PATIENCE = 1.5; // held up that long, one goes on: nobody stays stuck
const PAVE_UP = 0.6; // m/s: the 8 cm of the paving are climbed within one step
const SIT = 0.6; // to sit down or to get up

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), ease = (k) => k * k * (3 - 2 * k);
// lookAt writes a turn past the side as two half turns (x and z) and the rest: read as one, or the next walk would be made backwards
const yawOf = (o) => (Math.abs(o.rotation.x) > 1 ? Math.PI - o.rotation.y : o.rotation.y);
const p1 = new T.Vector3(), p2 = new T.Vector3();
const walks = new WeakMap(), still = new Map();

/** A step of the legs, `x`: how far along (0 to 2, a leg each half). Half of it on the ground, going back as fast as the body goes on; half in the air. */
const foot = (x, reach) => { x %= 2; return x < 1 ? reach * (1 - 2 * x) : -reach * Math.cos((x - 1) * Math.PI); };
/* The soles of a figure: how far under the hip, how far before and behind it. A leg set aslant stands on its heel or on its toe, not on the
   middle of the foot: the hips are as high as the lower of the two corners asks, so that no foot goes under the ground. */
const soles = new WeakMap(), rel = new T.Matrix4(), SOLE = 0.12; // (what is that near the lowest point of a leg is its shoe)
function soleOf(o) {
  let s = soles.get(o.userData.limbs[0]); if (s) return s; const leg = o.userData.limbs[0], pts = []; leg.updateWorldMatrix(true, true); rel.copy(leg.matrixWorld).invert();
  leg.traverse((m) => { const p = m.geometry?.attributes.position; if (p) for (let i = 0; i < p.count; i++) { p2.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(rel); pts.push([p2.y, p2.z]); } });
  const low = Math.min(...pts.map((p) => p[0])), z = pts.filter((p) => p[0] < low + SOLE).map((p) => p[1]); s = { leg: -low, back: -Math.min(...z), front: Math.max(...z) }; soles.set(leg, s); return s;
}
// how far under the hip that leg reaches, turned by r (forward: negative)
const reachOf = (s, r) => s.leg * Math.cos(r) + Math.max(0, r > 0 ? s.front * Math.sin(r) : -s.back * Math.sin(r));
/** The limbs at that point of the step; gives back how much lower the hips are, legs apart. */
function pose(o, x, reach, blend = 1) {
  const L = o.userData.limbs; if (!L) return 0;
  const a = foot(x, reach), b = foot(x + 1, reach), to = [-Math.asin(a), -Math.asin(b), Math.asin(a) * 0.75, Math.asin(b) * 0.75];
  for (let i = 0; i < 4; i++) L[i].rotation.x += (to[i] - L[i].rotation.x) * blend;
  return lowOf(o);
}
// how much lower than standing the hips are, as the legs are now
const lowOf = (o) => { const L = o.userData.limbs; if (!L) return 0; const s = soleOf(o); return L[0].position.y - Math.max(reachOf(s, L[0].rotation.x), reachOf(s, L[1].rotation.x)); };
// a bend instead of a corner
function rounded(curve) {
  const P = curve.points, out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i].distanceTo(P[i - 1]), b = P[i].distanceTo(P[i + 1]), k = Math.min(BEND, a * 0.4, b * 0.4);
    if (k < 0.3) { out.push(P[i]); continue; } out.push(P[i].clone().lerp(P[i - 1], k / a), P[i].clone().lerp(P[i + 1], k / b));
  }
  // (measured every 10 cm or so: with the usual 200 points a long street is walked in jerks)
  out.push(P[P.length - 1]); const way = new T.CatmullRomCurve3(out, false, "centripetal"); way.arcLengthDivisions = Math.max(200, Math.ceil(curve.getLength() * 10)); return way;
}
function walkOf(m) {
  let g = walks.get(m); if (g && g.curve === m.curve) return g;
  // (an emote can give a mover another way: it is read again)
  const o = m.o, L = o.userData.limbs, rest = still.get(o); still.delete(o); const curve = rounded(m.curve);
  g = { v: 0, turn: 0, off: 0, want: 0, x: rest?.x ?? Math.random() * 2, held: 0, look: Math.random() * 0.2, t: 0, slow: 1, y: o.position.y, limbs: L?.map((l) => l.rotation.x), own: (seedOf(o.userData.name) % 97) / 97, len: curve.getLength(), path: curve, curve: m.curve };
  o.rotation.set(0, yawOf(o), 0); m.s = 0; walks.set(m, g); return g;
}

const inside = (p) => buildings.some((b) => p.x > b.x0 - 0.5 && p.x < b.x0 + b.w + 0.5 && p.z > b.z0 - 0.5 && p.z < b.z0 + b.d + 0.5);
const free = (x, z) => !nearSolids(x, z).some((q) => hitsBody(q, x, z, 0));
/** Who and what stands on the way: how far to the side to pass, and whether to slow down. */
function lookAhead(m, g, fx, fz) {
  const o = m.o, p = o.position; g.want = 0; g.slow = 1; if (inside(p)) return;
  const rx = fz, rz = -fx, base = [p.x - rx * g.off, p.z - rz * g.off]; let near = LOOK;
  for (const q of [player, ...visitors, ...villagers]) {
    if (q === o || !q.visible || q.userData.seat || q.userData.inside) continue; const dx = q.position.x - p.x, dz = q.position.z - p.z, on = dx * fx + dz * fz;
    if (on < 0.1 || on > near) continue; const side = dx * rx + dz * rz; if (Math.abs(side) > SIDE) continue;
    near = on; const lat = side + g.off, way = Math.abs(side) < 0.2 ? -1 : -Math.sign(side); // face to face: each to the same hand
    g.want = clamp(lat + way * SIDE, -ASIDE, ASIDE); if (on < 1) g.slow = on < 0.6 ? 0 : 0.5;
  }
  // a lamp post, a stall, a barrel: the smallest step aside that is clear for the next metre and a half
  const clear = (off) => [0.5, 1, 1.5].every((d) => free(base[0] + fx * d + rx * off, base[1] + fz * d + rz * off));
  if (!clear(g.want)) { const at = [0.4, -0.4, 0.8, -0.8, ASIDE, -ASIDE].map((d) => clamp(g.want + d, -1.5, 1.5)).find(clear); if (at !== undefined) g.want = at; }
}

/** One frame of a villager on their way (stepMovers, data/flows.js). */
export function walkOn(m, dt) {
  const o = m.o, g = walkOf(m); g.t += dt;
  // held where they are (an emote plays): not a step
  if (!m.speed) { g.v = 0; return; }
  const left = g.len - m.s, u = Math.min(1, (m.s + 0.35) / g.len);
  g.path.getTangentAt(u, p2); const fx = p2.x, fz = p2.z, n = Math.hypot(fx, fz) || 1;
  if ((g.look -= dt) <= 0) { g.look = 0.2; lookAhead(m, g, fx / n, fz / n); }
  // the shoulders first, then the way
  const d = wrap(Math.atan2(fx, fz) + Math.atan2(clamp(g.want - g.off, -0.6, 0.6), 1.6) * (left > 1 ? 1 : 0) - o.rotation.y), rate = clamp(d * 5, -TURN, TURN);
  g.turn += clamp(rate - g.turn, -18 * dt, 18 * dt); o.rotation.y = wrap(o.rotation.y + g.turn * dt);
  g.held = g.slow < 1 ? g.held + dt : Math.max(0, g.held - dt * 0.5); const slow = g.held > PATIENCE ? 1 : g.slow;
  const pace = m.speed * (0.94 + 0.12 * g.own + 0.06 * Math.sin(simT * 0.37 + g.own * 40));
  const aim = Math.abs(d) > ABOUT ? 0 : Math.min(pace * Math.max(0.45, Math.cos(d)) * slow, Math.sqrt(2 * SLOW_DOWN * left) + 0.12);
  g.v += clamp(aim - g.v, -SLOW_DOWN * 1.5 * dt, SPEED_UP * dt); const ds = Math.min(left, g.v * dt); m.s += ds;
  const wantOff = g.want * Math.min(1, left / 1.5), side = clamp(wantOff - g.off, -0.9 * dt, 0.9 * dt) * Math.min(1, g.v); g.off += side;
  // where one is: the way, and the step aside
  const at = Math.min(1, m.s / g.len); g.path.getPointAt(at, p1); g.path.getTangentAt(at, p2); const l = Math.hypot(p2.x, p2.z) || 1;
  const up = g.t < SIT ? ease(g.t / SIT) : 1;
  p1.x += (p2.z / l) * g.off; p1.z -= (p2.x / l) * g.off; if (up < 1) p1.y += (g.y - p1.y) * (1 - up);
  // the feet: longer steps when quicker; turning on the spot, small ones
  const reach = clamp(0.3 + 0.16 * g.v + 0.06 * (g.own - 0.5), 0.12, 0.62) * Math.min(1, (g.v + Math.abs(g.turn) * 0.12) * 2.5);
  const went = Math.hypot(ds, side) + Math.abs(g.turn) * 0.1 * dt; if (reach > 0.01) g.x = (g.x + went / (2 * LEG * Math.max(0.12, reach))) % 2;
  pose(o, g.x, reach); g.reach = reach;
  if (up < 1 && g.limbs) o.userData.limbs.forEach((q, i) => { q.rotation.x = g.limbs[i] + (q.rotation.x - g.limbs[i]) * up; });
  const pave = Math.max(0, paveAt(p1.x, p1.z) - p1.y); g.lift = g.lift === undefined ? pave : g.lift + clamp(pave - g.lift, -PAVE_UP * dt, PAVE_UP * dt);
  const low = lowOf(o) * up; o.position.set(p1.x, p1.y + g.lift - low, p1.z);
  if (m.s >= g.len - 0.01) arrive(m, g, low);
}
// there: the last step ends, and where one then looks, or sits, is reached by moving
function arrive(m, g, low) {
  const o = m.o, L = o.userData.limbs; movers.delete(m); walks.delete(m); o.rotation.z = 0; o.position.y += low;
  const from = { p: o.position.clone(), yaw: o.rotation.y, limbs: L?.map((l) => l.rotation.x) };
  m.done?.(); if (o.userData.gone || !o.parent) return;
  const r = { t: 0, x: g.x, from, to: { p: o.position.clone(), yaw: yawOf(o), limbs: o.userData.seat ? L?.map((l) => l.rotation.x) : L?.map(() => 0) } };
  r.long = Math.max(o.userData.seat ? SIT : 0.25, Math.abs(wrap(r.to.yaw - from.yaw)) / (TURN * 0.6)); r.seat = o.userData.seat ?? null;
  still.set(o, r); settle(o, r, 0);
}
function settle(o, r, dt) {
  // off again, seated by someone else, or taken away: no longer ours
  if (!o.parent || o.userData.gone || (o.userData.seat ?? null) !== r.seat) { still.delete(o); return; }
  r.t += dt; const k = ease(Math.min(1, r.t / r.long)), L = o.userData.limbs;
  o.rotation.set(0, r.from.yaw + wrap(r.to.yaw - r.from.yaw) * k, 0); o.position.lerpVectors(r.from.p, r.to.p, k);
  L?.forEach((l, i) => { l.rotation.x = r.from.limbs[i] + (r.to.limbs[i] - r.from.limbs[i]) * k; });
  if (!r.seat) o.position.y -= lowOf(o); if (k >= 1) still.delete(o);
}

/** Those who arrived end their last move. (A mover that began this frame takes its villager back: walkOf) */
export function settleAll(dt) { if (!still.size) return; const off = new Set([...movers].map((m) => m.o)); for (const [o, r] of still) if (!off.has(o)) settle(o, r, dt); }
// nobody walks exactly in another's line: from 1.1 to 2.1 of the middle, on their side
export const laneOf = (name) => { const s = seedOf(name); return (s % 2 ? 1 : -1) * (1.1 + ((s >> 3) % 11) / 11); };
