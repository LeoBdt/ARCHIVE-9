import { REDUCED, T } from "../engine/boot.js";
import { S, cam, simT } from "../engine/three-setup.js";
import { camTarget, curLook } from "../engine/loop.js";
import { SFX, snd } from "../sound/sound.js";
import { CAM, KEYS } from "./camera.js";
import { FOV_IN } from "./camera-rooms.js";
import { DGL } from "./glide-sweep.js";
import { FOV } from "./views.js";
import { TAKE } from "./take.js";
import { CEIL, PMAX, free, inOpen, open, seek } from "./take-open.js";
import { PASS, ang, clamp, hallAt, inAir, inThing, passEye, passHold, passNew, passOut, passOver, passStart, passTime, roomFlat, passYaw, roomAt, roomEye, viewAt, volumeAt, zoom } from "./take-places.js";
import { places } from "./take-set.js";

/* ---------- the camera being tried ----------
   Each frame asks one question: which view is this (a doorway, a place's own, a room's, the open), and where would it stand. The picture is that place plus what
   is left of the one before (LEFT): a turn, a height, a distance, a focus and an angle of lens that melt together, from the speed they had. So any change of view,
   at any moment, is one movement, always by the shorter way round, and never a cut unless a wall lies between the two.
   THE HAND: it turns and raises the view at once, everywhere; in a view set by hand, within what the view allows.
   THE KEYS: held, they keep their way in the world whatever the camera does; they turn with your hand, and in a stair that winds. Pressed again, they start from
   the picture as it is. */
// the seven things a picture is made of
const N = 7, goal = new Float64Array(N), shown = new Float64Array(N), left = new Float64Array(N), speed = new Float64Array(N), pace = new Float64Array(N);
const [X, Y, Z, YAW, PITCH, DIST, LENS] = [0, 1, 2, 3, 4, 5, 6];
// how fast what is left melts (a critically damped spring: 1.7 s, 1.1 s to be within 2 %): in the open far views slide slowly, in a doorway there is no time
const SLOW = 3.4, EVEN = 5.2;
const M = { id: "", kind: "", last: -9, yaw: 0, pitch: 0.4, dist: 27, hand: 0, up: 0, base: 0, w: EVEN, sYaw: 0, sPitch: 0, room: null, view: null, side: { s: 0 }, feet: null, was: null, vx: 0, vz: 0, ride: null, pull: 1, held: false, cuts: 0, turned: 0, came: null };
let F, C, G; const A = { p: 0, d: 0 };
// what the open adds to your angle (lift), and keeps of your distance (d). cap: what your hand said no to, pulling down. up: what it added over a lift
const L = { lift: 0, v: 0, want: 0, d: 27, near: false, hid: 0, clear: 0, cross: 0, cap: 9, cap0: 9, up: 0, x: 0, z: 0, yaw: 0, turn: 0, side: 0, sv: 0, rise: 0, rv: 0 };

const place = (a, c) => { const r = a[DIST], h = Math.cos(a[PITCH]) * r; return c.set(a[X] + Math.sin(a[YAW]) * h, a[Y] + Math.sin(a[PITCH]) * r, a[Z] + Math.cos(a[YAW]) * h); };
function polar(a, c) { const dx = c.x - a[X], dy = c.y - a[Y], dz = c.z - a[Z], r = Math.max(0.3, Math.hypot(dx, dy, dz)), h = Math.hypot(dx, dz); if (h > 0.05) a[YAW] += ang(Math.atan2(dx, dz) - a[YAW]); a[PITCH] = Math.atan2(dy, h); a[DIST] = r; }

/* --- which view --- */
// (out of a house backwards: once there is room, it goes round to be behind you again, in two seconds and a half: M.swing)
function pick(feet, dt, cut) {
  const P = PASS; if (cut) P.g = null;
  if (P.g) { const o = passOver(feet, cam.position, M.vx, M.vz, dt); if (o === 2) passStart(P.g, -P.dir, cam.position, feet); else if (o) { M.came = o > 0 ? { yaw: passYaw() } : M.came; if (P.first && o < 0 && !P.stay && P.g.r.b.leaf) { M.swing = true; M.yaw = passYaw() + Math.PI; } P.g = null; } }
  if (!P.g && !S.follow) { const n = passNew(feet, M.vx, M.vz); if (n) passStart(n[0], n[1], cam.position, feet); }
  if (P.g) return ["door", P.g];
  const v = viewAt(feet, M.view); if (v) return ["view", v];
  const r = roomAt(feet); if (r) return ["room", r];
  const o = S.follow ? null : volumeAt(feet); if (o) return ["view", o];
  return ["open", null];
}
const TRIP = 40; // m: a second and a half, at 70 m/s at most; from 50 on it met roofs on its way (measured)
const RUSH = 12; // out before you, from two metres ahead: 0.25 s, while you walk those two metres
const SHORT = 0.8; // walking in, you are past its wall in half of that
const quarter = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
function begin(kind, what) {
  const yaw = shown[YAW]; M.hand = 0; M.up = 0; M.side.s = M.side.v = 0; M.stoned = M.stone; M.stone = kind === "view" && !!what.stone; M.view = kind === "view" ? what : null; M.room = kind === "room" ? what : null;
  if (kind === "room") M.base = what.side ?? M.came?.yaw ?? quarter(yaw);
  if (kind === "open") { Object.assign(L, { lift: 0, v: 0, want: 0, d: shown[DIST], near: shown[DIST] < M.dist * 0.6, hid: 0, clear: 0, cross: 0, cap: 9, up: 0, yaw: M.yaw, turn: 0, side: 0, sv: 0, rise: 0, rv: 0 }); }
  M.came = null; M.short = 0; M.inside = [false, false, false]; M.w = kind === "door" ? (PASS.beyond ? EVEN : PASS.first ? RUSH : clamp(6.6 / passTime(M.feet, M.vx, M.vz), EVEN * 0.75, 8)) : kind === "open" ? (M.swing ? 2.2 : SLOW) : (what.w ?? EVEN); M.swing = false; if (REDUCED) M.w *= 2;
}

/* --- where it stands there --- */
function aim(kind, what, dt) {
  M.side.dt = dt; goal[X] = F.x; goal[Y] = F.y; goal[Z] = F.z; goal[LENS] = kind === "open" ? FOV : FOV_IN;
  if (kind === "door") { const e = passEye(F, M.feet, dt); G.set(e.x, e.y, e.z); goal[YAW] = passYaw(); polar(goal, G); return; }
  if (kind === "open") { goal[YAW] = M.yaw; goal[PITCH] = M.pitch; goal[DIST] = M.dist; return; }
  const z = zoom();
  if (kind === "room") {
    // (too near its wall for a while: it goes to another side, once, behind you if it can)
    const wish = (what.dist ?? clamp(what.reach, 5.5, 11)) * z * 0.8, room = (y) => roomFlat(what, F, y) / wish;
    M.short = !M.hand && room(M.base) < 0.45 ? M.short + dt : 0;
    if (M.short > SHORT) { const h = Math.hypot(M.vx, M.vz) > 2 ? Math.atan2(-M.vx, -M.vz) : M.base; let best = M.base, c = 1e9; for (let i = -1; i < 3; i++) { const y = M.base + (i * Math.PI) / 2, k = 2 * (1 - Math.min(1, room(y))) + 0.5 * Math.abs(ang(y - h)) + 0.25 * Math.abs(ang(y - M.base)); if (k < c - 0.01) { c = k; best = y; } } M.short = 0; if (best !== M.base) { M.base = best; M.again = true; } }
    goal[YAW] = M.base + M.hand; const e = roomEye(what, F, goal[YAW], clamp((what.look ?? 0.55) + M.up, 0.08, 1.4), (what.dist ?? clamp(what.reach, 5.5, 11)) * z, M.side, G); G.set(e.x, e.y, e.z); polar(goal, G); return; }
  const v = what, y = typeof v.yaw === "function" ? v.yaw(M.feet, M.base) : v.yaw;
  if (y === "free") M.base = M.yaw; else if (Array.isArray(y)) { if (M.fresh) M.base = y.reduce((a, b) => (Math.abs(ang(b - shown[YAW])) < Math.abs(ang(a - shown[YAW])) ? b : a)); } else M.base += ang(y - M.base);
  const pitch = v.range ? clamp(M.pitch, v.range[0], v.range[1]) : typeof v.pitch === "function" ? v.pitch(M.feet) : v.pitch;
  goal[YAW] = M.base + (y === "free" ? 0 : M.hand); goal[PITCH] = clamp(pitch + M.up, Math.min(pitch, 0.06), 1.45); goal[DIST] = (typeof v.dist === "function" ? v.dist(M.feet) : v.dist) * (v.fixed ? 1 : z); if (v.fov) goal[LENS] = v.fov;
  if (v.at) { v.at(M.feet, F, G); goal[X] = G.x; goal[Y] = G.y; goal[Z] = G.z; }
  if (v.air || v.eye) { place(goal, G); if (v.eye) { v.eye(F, G, goal); if (M.hand || M.up) { const c = Math.cos(M.hand), s = Math.sin(M.hand), x = G.x - goal[X], z = G.z - goal[Z]; G.x = goal[X] + x * c + z * s; G.z = goal[Z] + z * c - x * s; G.y += Math.sin(M.up) * 1.5; } } M.air = v.air ? (typeof v.air === "function" ? v.air(M.feet, F) : v.air) : null; if (M.air) boxed(M.air, G); polar(goal, G); } else M.air = null;
}
// the picture on its way too: once it is between two of the box's walls, it stays there
function within(q, c) { let hit = false; for (let i = 0; i < 3; i++) { const v = c.getComponent(i), lo = q[i], hi = q[i + 3]; if (M.inside[i]) { const w = clamp(v, lo, hi); if (w !== v) { c.setComponent(i, w); hit = true; } } else if (v >= lo && v <= hi) M.inside[i] = true; } return hit; }
/* --- through a doorway: a body that walls can only stop ---
   In the world and no longer round you: what is left of the way to its place behind (or before) you melts, and a wall met on the way takes the speed
   that goes into it. It waits there until the hole is in front of it. */
const off = { x: 0, y: 0, z: 0 }, run = { x: 0, y: 0, z: 0 }, AXES = ["x", "y", "z"];
const FAST = 40; // m/s: what it keeps of its speed when it comes from a turn of your hand, zoomed out
function doorStep(dt) {
  if (M.fresh) { const k = Math.min(1, FAST / Math.max(1, M.cv.length())); C.copy(M.out ?? C); for (const i of AXES) { off[i] = C[i] - G[i]; run[i] = M.cut ? 0 : M.cv[i] * k; } if (M.cut) C.copy(G); if (M.cut) off.x = off.y = off.z = 0; }
  // (it comes down faster than it comes near: under the lintel before it is at the wall)
  for (const i of AXES) { const w = M.w * (i === "y" ? 1.35 : 1), e = Math.exp(-w * dt), b = run[i] + w * off[i]; off[i] = (off[i] + b * dt) * e; run[i] = (run[i] - w * b * dt) * e; C[i] = G[i] + off[i]; }
  if (passOut(C) && C.y > 0.5 && inOpen(C.x, C.y, C.z) && !roomAt(C)) { polar(shown, C); const n = open(F, shown[YAW], shown[PITCH], shown[DIST], A); shown[PITCH] = n.p; shown[DIST] = Math.max(1.2, n.d); place(shown, C); }
  passHold(C, F);
  // (never through you)
  { const x = C.x - F.x, y = C.y - F.y, z = C.z - F.z, h = Math.hypot(x, z), least = Math.sqrt(Math.max(0, ARM * ARM - y * y)); if (h < least) { const k = least / Math.max(0.05, h); C.x = F.x + x * k; C.z = F.z + z * k; passHold(C, F); } }
  for (const i of AXES) { const o = C[i] - G[i], d = o - off[i]; if (Math.abs(d) > 1e-4) { if (d * run[i] < 0) run[i] = 0; off[i] = o; } }
}
const ARM = 1.8; // the near plane, half your width, and a little air
const boxed = (q, c) => c.set(clamp(c.x, q[0], q[3]), clamp(c.y, q[1], q[4]), clamp(c.z, q[2], q[5]));

/* --- what the open asks: your angle, a little higher, or closer --- */
const HIDE = 1.2; // s: a house walked past (10 m) hides you that long; more, and it comes closer
const NEAR = 3.4; // m: closer, you would fill the picture (the same as in rooms)
const SOON = [0.15, 0.3, 0.45, 0.6]; // s: how far ahead it looks, where you go and where you turn
const COME = 1.7; // of your distance, each second: 46 m/s at 27 m, and it is in front of the wall when the wall is there
const V = { x: 0, y: 0, z: 0 }, R = { p: 0, d: 0, stone: false }, mix = (v, a, b, p, q) => p + (q - p) * clamp((v - a) / (b - a), 0, 1);
/** Your hand, up or down: it moves the picture at once. Down, it first takes back what the camera added, and the camera adds no more until you have left. */
function handUp(dp) {
  const held = L.lift > 0.02 || L.want > 0.02; let r = Math.abs(dp);
  if (dp < 0) {
    const u = Math.min(L.up, r); L.up -= u; r -= u;
    if (r > 0 && held) { if (L.cap > 8) L.cap = L.cap0 = M.askPitch + L.lift; L.x = F.x; L.z = F.z; const c = Math.min(r, Math.max(0, L.cap - M.askPitch)); L.cap -= c; r -= c; if (L.lift > L.cap - M.askPitch) { L.lift = L.cap - M.askPitch; L.v = 0; } }
    M.askPitch = clamp(M.askPitch - r, 0.1, 1.45); if (L.cap < 8) L.cap = Math.max(M.askPitch, L.cap - r);
  } else if (dp > 0) {
    if (L.cap < 8) { const c = Math.min(r, L.cap0 - L.cap); L.cap += c; L.lift += c; r -= c; if (L.cap >= L.cap0 - 1e-6) L.cap = 9; }
    if (L.lift > 0.02) L.up = Math.min(L.up + r, 1.45 - M.askPitch - L.lift); else M.askPitch = clamp(M.askPitch + r, 0.1, 1.45);
  }
}
function over(dt, first) {
  const base = shown[PITCH], full = Math.max(1, shown[DIST]), yaw = shown[YAW], ease = (w) => 1 - Math.exp(-dt * w);
  if (dt > 0) L.turn += (clamp(ang(yaw - L.yaw) / dt, -4, 4) - L.turn) * ease(12); L.yaw = yaw;
  // the angle: this heading, then where he will be; what is further off asks for less today
  const cap = Math.max(base, Math.min(CEIL, L.cap)), ceil = Math.max(base, CEIL); let p = seek(F, yaw, base, ceil, full, A).p, d = full, stone = false;
  const go = Math.hypot(M.vx, M.vz) > 1, sweep = Math.abs(L.turn) > 0.15; V.y = F.y;
  const at = Math.min(base + L.lift + L.up, 1.45); free(F, yaw, at, full, R); const now = R.d, hit = now < full - 0.1; stone = R.stone;
  if (go || sweep) for (const t of SOON) { V.x = F.x + M.vx * t; V.z = F.z + M.vz * t; const q = seek(V, yaw + L.turn * t, base, ceil, full, R, at); p = Math.max(p, q.p - 1.1 * t); if (q.stone || L.near) d = Math.min(d, q.d + COME * full * t); }
  L.want = Math.max(0, p - base); p = Math.min(p, cap);
  // in the way: hidden for a moment if it stands clear of it, or else in front of it
  L.hid = hit ? L.hid + dt : 0; L.clear = hit || L.want > 0.02 ? 0 : L.clear + dt;
  if (stone || L.hid > HIDE) { if (!L.near && L.d > now + 1) L.cross = 0.35; L.near = true; } else if (!hit && L.near && L.hid === 0 && L.d > full * 0.97) L.near = false;
  if (L.near) d = Math.min(d, now);
  if (L.cap < 8 && L.clear > 1 && Math.hypot(F.x - L.x, F.z - L.z) > 5) L.cap = 9;
  // (close to a wall the height is no help: back to your own angle)
  if (L.near) { const flat = now * Math.cos(at); p = Math.min(p, Math.max(base, mix(flat, 2.3, 5.4, base, p))); }
  const need = Math.max(0, p - base);
  if (first) { L.lift = need; L.v = 0; L.d = L.near || stone ? d : full; }
  else { const w = need > L.lift ? 8 : 4.5; L.v += (w * w * (need - L.lift) - 2 * w * L.v) * dt; L.lift = Math.max(0, L.lift + L.v * dt); }
  if (L.up > 0 && L.lift < 0.02 && need < 0.02) { M.askPitch += L.up; L.up = 0; }
  // closer quickly, back out in a second
  L.cross = Math.max(0, L.cross - dt);
  if (!first) { if (d < L.d) L.d += (d - L.d) * ease(d < full * 0.999 || L.near ? 12 : 30); else L.d = Math.min(d, L.d + Math.max(1.5, (d - L.d) * 3.2) * dt); }
  let q = Math.min(base + L.lift + L.up, 1.45), r = Math.min(L.d, full), y = yaw;
  // your back to the wall: on the circle of NEAR round you, the free place nearest to where you look from
  let side = 0, rise = 0; if (L.near && now < NEAR) [side, rise] = aside(yaw, q); else L.s = 0;
  { const w = 9; L.sv += (w * w * (side - L.side) - 2 * w * L.sv) * dt; L.side += L.sv * dt; L.rv += (w * w * (rise - L.rise) - 2 * w * L.rv) * dt; L.rise += L.rv * dt; if (first) { L.side = side; L.rise = rise; L.sv = L.rv = 0; } }
  if (Math.abs(L.side) > 0.002 || L.rise > 0.002) { y += L.side; q = Math.min(1.45, q + L.rise); const f = free(F, y, q, full, R); if (now < NEAR) r = L.d = Math.max(r, Math.min(NEAR, f)); }
  // never in the stone, but for the third of a second it takes to pass from behind a thing to in front of it
  if (L.cross <= 0) { free(F, y, q, r, R); if (R.stone) { r = R.d; L.d = r; L.near = true; } }
  shown[YAW] = y; shown[PITCH] = q; shown[DIST] = Math.max(1.2, r); L.p = q;
}
const TURNS = [0, 0.26, -0.26, 0.52, -0.52, 0.79, -0.79, 1.05, -1.05, 1.31, -1.31], RISES = [0, 0.2, 0.4, 0.6, 0.8, 1];
function aside(yaw, p) {
  let best = 1e9, s = 0, u = 0; const cos = Math.cos(p);
  for (const a of TURNS) for (const b of RISES) { if (p + b > PMAX) break; const c = Math.hypot(a * cos, b * 1.4) + (L.s && a * L.s < 0 ? 0.35 : 0); if (c >= best) break; if (free(F, yaw + a, p + b, NEAR, R) < NEAR - 0.05) continue; best = c; s = a; u = b; break; }
  if (best > 1e8) return [0, Math.max(0, PMAX - p)];
  // (as little of it as will do)
  let lo = 0, hi = 1; for (let i = 0; i < 4; i++) { const k = (lo + hi) / 2; if (free(F, yaw + s * k, p + u * k, NEAR, R) < NEAR - 0.05) lo = k; else hi = k; }
  L.s = Math.sign(s); return [s * hi, u * hi];
}

/* --- a door's key: you are on the other side at once, the camera walks it --- */
function rideStart(from, to, b) {
  const g = b.cam?.gates?.[0]; if (!g) return null; const mid = (g.a0 + g.a1) / 2, at = (u) => { const w = g.in + u * g.sg; return new T.Vector3(g.ax ? mid : w, to.y, g.ax ? w : mid); }, inw = hallAt(to) === b;
  const pts = [from.clone(), at(inw ? g.depth + 1 : -1), at(inw ? -1 : g.depth + 1), to.clone()], len = []; let n = 0; for (let i = 1; i < pts.length; i++) len.push((n += pts[i].distanceTo(pts[i - 1]))); if (n > 24) return null;
  const k = b.leaf; if (k && !k.open) { k.open = true; k.k = Math.max(k.k, 0.06); k.way = inw ? -1 : 1; k.at.thru = true; snd(SFX.open, k.at, 0.7); }
  return { pts, len, s: 0, v: REDUCED ? 22 : 13 };
}
function rideAt(R, out) { let i = 0; while (i < R.len.length - 1 && R.len[i] < R.s) i++; const a = i ? R.len[i - 1] : 0; return out.copy(R.pts[i]).lerp(R.pts[i + 1], Math.min(1, (R.s - a) / Math.max(1e-6, R.len[i] - a))); }

// does stone lie between these two places of the camera
function walled(a, b) { const d = a.distanceTo(b), n = Math.ceil(d / 0.8); let hit = 0; for (let i = 1; i < n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t; if (y > 0.3 ? inOpen(x, y, z, 0) && !roomAt({ x, y, z }) : inThing(x, y, z, 0)) hit++; } return hit > 0; }

const NOHAND = 0.8; // rad: 130 pixels of a drag in one frame
function frame(tgt, dt, pos, look) {
  const back = simT - M.last > dt + 1e-6, cut0 = CAM.cutAt === simT; M.last = simT; TAKE.on = true;
  // the hand: what moved your angles since the last frame, and was not this camera (nor a cut of the other one)
  if (CAM.pitch0 !== null) { S.pitch = CAM.pitch0; CAM.pitch0 = null; }
  let dy = back || cut0 ? 0 : S.yaw - M.sYaw, dp = back || cut0 ? 0 : S.pitch - M.sPitch; if (back && !M.held) { M.askYaw = S.yaw; M.askPitch = S.pitch; M.held = true; }
  // (more in one frame than a hand can: the game turned you, a race that starts. It goes round as for a change of view)
  if (M.kind === "open" && Math.abs(dy) > NOHAND) { dy = ang(dy); M.yaw += dy; left[YAW] -= dy; dy = 0; }
  M.handYaw = (M.handYaw ?? 0) + dy; M.handUp = (M.handUp ?? 0) + dp; const e = 1 - Math.exp(-dt * 14); dy = M.handYaw * e; dp = M.handUp * e; M.handYaw -= dy; M.handUp -= dp;
  // your feet, as the camera follows them
  const foot = CAM.foot ?? tgt.y;
  if (cut0 && !back && !M.ride) { const b = hallAt(tgt), a = hallAt(M.was), h = a !== b ? (b ?? a) : null; if (h?.leaf && M.was.distanceTo(tgt) < 24 && !S.follow) M.ride = rideStart(M.was, tgt, h); }
  DGL.key = null;
  if (M.ride) { const R = M.ride; R.s += R.v * dt; rideAt(R, M.feet); F.copy(M.feet); F.y += 1.5; if (R.s >= R.len[R.len.length - 1]) { M.ride = null; } } else { M.feet.set(tgt.x, foot, tgt.z); F.copy(camTarget); }
  M.at ??= new T.Vector3().copy(F);
  // (someone followed, or left again, not too far: it travels there. Further, or through stone, or anything else that moves you at once: a cut)
  const leap = !back && M.feet.distanceTo(M.was) > 4, other = S.follow !== M.followed; M.followed = S.follow; const jump = leap && !(other && M.feet.distanceTo(M.was) < TRIP && !walled(C.copy(M.out), G.copy(M.out).add(M.feet).sub(M.was)));
  // (what it looks at comes after him as today, 12 a second; after a leap it is there, and what is left of the way is the picture's)
  if (M.ride || back || leap) { if (!M.ride) { F.x = tgt.x; F.z = tgt.z; if (leap) F.y = foot + 1.5; } } else { const q = 1 - Math.exp(-dt * 12); F.x = M.at.x + (tgt.x - M.at.x) * q; F.z = M.at.z + (tgt.z - M.at.z) * q; } M.at.copy(F);
  const k = dt > 0 && !leap && !back ? 1 - Math.exp(-dt * 12) : 1;
  M.vx += ((dt > 0 && !leap && !back ? (M.feet.x - M.was.x) / dt : 0) - M.vx) * k; M.vz += ((dt > 0 && !leap && !back ? (M.feet.z - M.was.z) / dt : 0) - M.vz) * k; M.was.copy(M.feet);
  // back from a « poste », a flight, a show: from where the camera really is
  if (back) { shown[X] = curLook.x; shown[Y] = curLook.y; shown[Z] = curLook.z; C.copy(cam.position); shown[YAW] = S.cy; if (C.distanceTo(curLook) < 0.5) C.z += 1; polar(shown, C); shown[LENS] = cam.fov; pace.fill(0); M.cv.set(0, 0, 0); M.out.copy(C); M.id = ""; M.was.copy(M.feet); }

  const [kind, what] = pick(M.feet, dt, jump), id = kind === "door" ? what : (what ?? "open"); const n = kind === "door" ? PASS.n : 0; M.fresh = id !== M.id || M.kind !== kind || n !== M.n || leap; M.n = n;
  if (M.fresh) { const was = M.kind; begin(kind, what); M.id = id; M.kind = kind; M.from = was; }
  // the hand, where it goes
  if (kind === "open") { M.yaw += dy; handUp(dp); }
  else if (what?.yaw === "free") { M.yaw += dy; M.askPitch = clamp(M.askPitch + dp, 0.1, 1.45); M.up = clamp(M.up + dp, -0.6, 0.6); }
  else if (kind !== "door") { const m = kind === "room" ? 1e9 : (what.turn ?? 0.6), [lo, hi] = Array.isArray(m) ? m : [-m, m]; M.hand = clamp(M.hand + dy, lo, hi); M.up = clamp(M.up + dp, -0.5, 0.8); }
  M.pitch = M.askPitch; M.dist = M.fresh && back ? S.dist : M.dist + (S.dist - M.dist) * (1 - Math.exp(-dt * 6));
  aim(kind, what, dt); M.turned = dy; if (M.again) { M.again = false; M.fresh = true; M.w = SLOW; }
  if (kind === "open" && M.fresh && jump) M.yaw = S.yaw;
  if (kind !== "open" && what?.yaw !== "free") M.yaw = goal[YAW];
  // a change of view: what is left is where it was less where it goes
  if (M.fresh) {
    if (kind === "open") { goal[YAW] = M.yaw; }
    let cut = jump; place(goal, G); if (!cut && ((back && walled(cam.position, G)) || (M.stone && M.from === "room") || (kind === "room" && M.stoned))) cut = true;
    if (cut) { left.fill(0); speed.fill(0); M.cuts++; }
    else for (let i = 0; i < N; i++) { left[i] = i === YAW ? ang(shown[i] - goal[i]) : shown[i] - goal[i]; speed[i] = i < 3 ? 0 : clamp(pace[i], -3, 3); }
    M.cut = cut;
  }
  { const w = M.w; for (let i = 0; i < N; i++) { const a = left[i], b = speed[i] + w * a, x = Math.exp(-w * dt); left[i] = (a + b * dt) * x; speed[i] = (speed[i] - w * b * dt) * x; } }
  const was = M.prev ??= new Float64Array(N); was.set(shown); for (let i = 0; i < N; i++) shown[i] = goal[i] + left[i];
  // what the place asks of the picture itself, on its way too
  if (kind === "open") over(dt, M.cut && M.fresh);
  else {
    place(shown, C);
    if (kind === "door") {
      doorStep(dt); polar(shown, C);
    } else { if (kind === "room") { const q = what.box; if ((M.inside[0] ||= C.x > q[0] && C.x < q[3] && C.z > q[2] && C.z < q[5])) { inAir(what, F, C); polar(shown, C); } } else if (M.air && within(M.air, C)) polar(shown, C); }
  }
  place(shown, C);
  // and in no case in a thing: along the line to you, to the first free air; it goes back out slowly
  if (kind === "open" && L.cross > 0) M.pull = 1;
  else { let t = M.cut && M.fresh ? 1 : Math.min(1, M.pull + dt * 1.2); const r = shown[DIST], from = t; while (t > 0.1 && inThing(F.x + (C.x - F.x) * t, F.y + (C.y - F.y) * t, F.z + (C.z - F.z) * t)) t -= Math.min(0.1, 0.2 / r);
    if (t < from) M.why = inThing.what; M.pull = t; if (t < 1) C.set(F.x + (C.x - F.x) * t, F.y + (C.y - F.y) * t, F.z + (C.z - F.z) * t); }
  if (dt > 0 && !M.fresh) for (let i = 0; i < N; i++) pace[i] = (i === YAW ? ang(shown[i] - was[i]) : shown[i] - was[i]) / dt;
  if (dt > 0) M.cv.copy(C).sub(M.out).divideScalar(dt); M.out.copy(C); pos.copy(C); look.set(shown[X], shown[Y], shown[Z]); if (Math.abs(cam.fov - shown[LENS]) > 0.01) { cam.fov = shown[LENS]; cam.updateProjectionMatrix(); }
  // what the rest of the game reads: your angles, the room the camera is in (the doors wait for it)
  S.yaw = kind === "open" ? M.yaw + M.handYaw : goal[YAW] + M.handYaw; S.pitch = M.askPitch + M.handUp; M.sYaw = S.yaw; M.sPitch = S.pitch; S.cy = shown[YAW]; S.cp = shown[PITCH]; S.cd = shown[DIST];
  CAM.b = hallAt(C); CAM.vol = CAM.door = CAM.out = CAM.pass = null; CAM.cap = null; CAM.turn = CAM.lift = 0;
}

function walk(held, sig) {
  const K = KEYS, e = cam.matrixWorld.elements;
  if (!held || sig !== K.sig || S.st) { const h = Math.hypot(e[8], e[10]) > 0.05 ? Math.atan2(e[8], e[10]) : Math.atan2(-e[4], -e[6]); K.head = h; }
  else { K.head += M.turned; if (M.view?.orbit) K.head += pace[YAW] * (M.step ?? 0); }
  K.sig = sig; return K.head;
}

/** What it is doing, for the bench and for a test. */
const say = () => (M.kind === "door" ? `door ${PASS.g?.r?.b?.name ?? ""}` : M.kind === "room" ? `room ${M.room?.b?.name ?? ""}` : M.kind === "view" ? `view ${M.view.id}` : "open") + (M.pull < 1 ? ` pull ${M.pull.toFixed(2)} ${M.why}` : "");
export function init(stay = false) {
  PASS.stay = stay;
  F = new T.Vector3(); C = new T.Vector3(); G = new T.Vector3(); M.feet = new T.Vector3(); M.was = new T.Vector3(); M.out = new T.Vector3(); M.cv = new T.Vector3(); places(); Object.assign(TAKE, { frame, walk: (h, s, dt) => (CAM.steer != null ? CAM.steer : ((M.step = dt), walk(h, s))), say, reset: () => { M.last = -9; M.held = false; M.ride = null; M.pull = 1; PASS.g = null; M.handYaw = M.handUp = 0; M.yaw = S.yaw; } , M });
}
