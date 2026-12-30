import { $, DBG, REDUCED, T, V } from "../engine/boot.js";
import { S, UNIT, add, cam, dispose, simT } from "../engine/three-setup.js";
import { AC, BUF, BUS, cueHush, snd } from "../sound/sound.js";
import { player, stride } from "../actors/people.js";
import { burst } from "../data/flows.js";
import { exitRoom } from "./views.js";
import { OPT } from "../ui/options.js";
import { gainFor } from "../sound/audio.js";
import { CINE, cineEnd, cineStart } from "../ui/announce-queue.js";
import { ZN, locate, pumpBanners, settle } from "../world/places.js";
import { PLACES, TP } from "../ui/map.js";
import { MAP3 } from "../ui/map-relief.js";
import { PH, stepSnd, surfaceAt } from "../actors/physics.js";
import { VOLB, volBird, volBirdAt, volBirdPose } from "./bird-flight-model.js";
import { VOL2 } from "./bird-flight-effects.js";
import { base } from "../engine/loop.js";

/* ---------- the bird's journey, flight 1 « La prise » (chosen 27/12): chase camera, close to the ground of the kingdom ----------
   Departure: the bird spirals in behind you, the camera comes down to the ground and watches it dive; arms up, it tears you off in a ring of dust.
   Flight: the camera chases you, the field widens with the speed, the way sways and the bird banks, wisps of cloud pass on each side.
   Arrival: it rears up, the camera passes you and turns round the landing point; your feet touch the ground, dust; then the game's own banner names the place (75-places.js).
   Every pose is a function of the trip's own time (pose): it can be skipped and replayed without drawing (#voltest, 97-zz-voltest.js).
   A cutscene like the finales (74-queue.js): S.intro = VOL gives it the camera and freezes the keys; a click or a key skips it.
   The way is planned on the map's height shot (80-zz-map3d.js): you and the camera pass over what stands there, never through. */
export const VOL = { t: 0, trip: null, D: null, o: null, wind: null };

export function init() {
{
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const smoother = (q) => q * q * q * (q * (q * 6 - 15) + 10), bell = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
  const h2 = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const UP = V(0, 1, 0), turnTo = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
  // durations: the cruise is the distance at 60 m/s, held between a floor (the gesture must be seen) and a ceiling (it is used often).
  // tg: the bird takes you. tl: your feet touch the ground
  // 28/12 (VOL2, 88-zz-vol2-fx.js): 70 m/s, a ceiling of 4.6 s, and 0.2 s more before the catch (the whistle, its cry, its stoop): 5.3 to 8.4 s in all, where it was 5 to 8.6
  const dur = (d) => { const dep = 1.9, cruise = clamp(d / 70, 1.5, 4.6), arr = 1.9; return { dep, cruise, arr, total: dep + cruise + arr, tg: 1.2, tl: dep + cruise + 1.0 }; };
  VOL.dur = (d) => (dur(d));
  const HERO_GAP = 2, END_R = 2.5; // you fly 2 m over whatever stands within 1.5 m of your way, but for the last 2.5 m by each end (the take-off, the landing)
  const CAM_GAP = 0.8; // the camera stays 0.8 m over whatever stands within 1 m of it: more than its near plane (0.5 m)
  const WIND_DB = -35; // the wind at full speed: as loud as the loudest wind bed of the table (the belvedere's, AUDIO.places)
  const GUST_DB = -31; // the take-off's gust: the level of the arrival's (arr-gust, 88-arrival.js)

  /* --- the land under the way: the map's height shot, 1 m cells --- */
  const topAt = (x, z) => MAP3.topAt(x, z);
  const topR = (x, z, r) => { let m = -99; for (let dz = -r; dz <= r; dz += 1) for (let dx = -r; dx <= r; dx += 1) m = Math.max(m, topAt(x + dx, z + dz)); return m; };
  // is the line from a point to another free air
  const freeLine = (p, q) => { for (let i = 0; i <= 8; i++) { const u = i / 8; if (topAt(lerp(p.x, q.x, u), lerp(p.z, q.z, u)) > lerp(p.y, q.y, u) - 0.3) return false; } return true; };
  const ring = (c, an, r, h) => V(c.x + Math.sin(an) * r, c.y + h, c.z + Math.cos(an) * r);
  // the arrival's turn round the landing point: 2.1 rad that end at an angle, one way or the other. The one whose whole arc is free air, nearest to the wanted end
  const SWEEP = 2.1, sweepAt = (c, an, sg, w) => ring(c, an - sg * SWEEP * (1 - w), lerp(13, 8, w), lerp(5.5, 2, w));
  function freeSweep(c, want) {
    let best = null;
    for (let i = 0; i < 13; i++) for (const sg of [1, -1]) {
      const an = want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.48; let free = 0;
      for (let k = 0; k <= 6; k++) if (freeLine(sweepAt(c, an, sg, k / 6), V(c.x, c.y + 1.5, c.z))) free++;
      const score = free * 100 - i - (sg < 0 ? 0.5 : 0); if (!best || score > best[0]) best = [score, an, sg];
    }
    return best;
  }
  // the departure's two stands (high behind you, then low by your side): the pair nearest to the wanted ones with free air to you and all the way from one to the other
  function freeStart(c, w0, w1) {
    const turn = (i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.48, eye = V(c.x, c.y + 1.5, c.z); let best = null;
    for (let n = 0; n < 25 && !(best && best[0] < n); n++) for (let i = 0; i <= Math.min(n, 12); i++) {
      const j = n - i; if (j > 12) continue;
      const a0 = w0 + turn(i), a1 = w1 + turn(j), p0 = ring(c, a0, 12, 6.5), p1 = ring(c, a1, 7, 0.9); let bad = (freeLine(p0, eye) ? 0 : 1) + (freeLine(p1, eye) ? 0 : 1);
      for (let k = 0; k <= 5; k++) { const p = p0.clone().lerp(p1, k / 5); bad += Math.max(0, topR(p.x, p.z, 1) + CAM_GAP - p.y); }
      const score = bad * 100 + n; if (!best || score < best[0]) best = [score, a0, a1];
    }
    return best;
  }
  // what a path must rise by, made smooth: never under what is asked (the widest ask within k samples, then their mean)
  function smoothMax(need, k) {
    const n = need.length, wide = new Float32Array(n), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) m = Math.max(m, need[j]); wide[i] = m; }
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) { s += wide[j]; c++; } out[i] = s / c; }
    return out;
  }
  const readAt = (arr, u) => { const f = clamp(u, 0, arr.length - 1), i = Math.min(arr.length - 2, Math.floor(f)); return lerp(arr[i], arr[i + 1], f - i); };

  /* --- a trip: from where you stand to a place of the map --- */
  function plan(from, to, pl) {
    MAP3.world();
    const a = from.clone(), b = to.clone(), d = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z)), dir = V(b.x - a.x, 0, b.z - a.z); if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1); dir.normalize();
    const side = V(dir.z, 0, -dir.x), yaw = Math.atan2(dir.x, dir.z), D = dur(d);
    // what the bird must clear on the way (roofs, trees): the highest thing under the line, 8 m from each end
    let clear = 0; for (let s = 8; s < d - 8; s += 2) clear = Math.max(clear, topAt(a.x + dir.x * s, a.z + dir.z * s));
    const base = Math.max(a.y, b.y), H1 = Math.max(clamp(d * 0.22, 13, 34), clear - base + 7), amp0 = Math.min(14, d * 0.07); // (VOL2: a fifth lower, the land goes by nearer)
    // (VOL2: the top of the arc comes at 0.45 of the way: a steeper pull up, a longer glide down)
    const hump = (q) => (1 - Math.cos(2 * Math.PI * ((q < 0.45 ? q / 0.9 : 0.5 + (q - 0.45) / 1.1)))) / 2;
    // the way sways to the sides and comes down steep: raised wherever something stands under it. The sway keeps its side while that rise stays
    // under a quarter of the arc's own height (the arc keeps its shape); else the other side, else whichever asks least, straight included
    // (a house beside the take-off is not climbed over)
    const N = 200; let best = null, kept = false;
    for (const amp of [amp0, -amp0, 0]) {
      const raw = (q) => { const h = smoother(q), s = Math.sin(2 * Math.PI * q) * amp; return V(lerp(a.x, b.x, h) + side.x * s, lerp(a.y, b.y, h) + H1 * hump(q), lerp(a.z, b.z, h) + side.z * s); };
      const need = new Float32Array(N + 1), ends = new Float32Array(N + 1);
      for (let i = 0; i <= N; i++) { const p = raw(i / N), e = (ends[i] = Math.min(Math.hypot(p.x - a.x, p.z - a.z), Math.hypot(p.x - b.x, p.z - b.z))); need[i] = e < END_R ? 0 : Math.max(0, topR(p.x, p.z, 1.5) + HERO_GAP - p.y); }
      const lift = smoothMax(need, 4); for (let i = 0; i <= N; i++) lift[i] *= clamp(ends[i] / END_R);
      const max = Math.max(...lift); if (!kept && (!best || max < best.max)) best = { amp, raw, lift, max }; if (amp && max <= H1 / 4) kept = true;
    }
    const { amp, raw, lift } = best, path = (q) => { const p = raw(q); p.y += readAt(lift, q * N); return p; };
    // where you look once landed: the door of the place, or the way you came
    const bd = pl?.[2], face = bd ? Math.atan2(-bd.out.x, -bd.out.z) : yaw, land = locate(b);
    const tr = (VOL.trip = { a, b, d, dir, side, yaw, H1, amp, path, face: turnTo(yaw, face), name: pl?.[0] ?? land.sub?.name ?? land.zone.name, zone: pl || land.sub ? land.zone.name : "", lift: null, liftMax: best.max, liftQ: lift.indexOf(best.max) / N });
    [, tr.a0, tr.a1] = freeStart(a, yaw + Math.PI, yaw + 1.15); [, tr.b1, tr.sg] = freeSweep(b, yaw + Math.PI + 2.4);
    // the camera's own way, read 30 times a second, raised the same way
    const M = Math.ceil(D.total * 30), needC = new Float32Array(M + 1);
    for (let i = 0; i <= M; i++) { const c = pose(i / 30, tr, D).cam; needC[i] = Math.max(0, topR(c.x, c.z, 1) + CAM_GAP - c.y); }
    tr.lift = smoothMax(needC, 6); tr.camLiftMax = Math.max(...tr.lift);
    VOL.D = D; return tr;
  }

  /* --- where everything is at time t --- */
  function pose(t, tr = VOL.trip, D = VOL.D) {
    const { a, b, d, dir, amp } = tr, tg = D.tg, tl = D.tl, q = clamp((t - tg) / (tl - tg)), head = V(0, 1.5, 0);
    const o = { hero: a.clone(), hYaw: tr.yaw, carried: t >= tg && t < tl, arms: 0, crouch: 0, bird: V(0, 0, 0), bYaw: tr.yaw, bPitch: 0, bRoll: 0, cam: V(0, 0, 0), look: V(0, 0, 0), fov: 55, speed: 0, q };
    const off = (p, f, s, u) => p.clone().addScaledVector(dir, f).addScaledVector(tr.side, s).addScaledVector(UP, u);
    if (t < tg) {
      // the bird spirals down behind you; your arms go up, a short squat before it takes you
      const k = (1 - t / tg) ** 2; o.bird = off(a, -30 * k, Math.sin(k * 3.4) * 13 * k, 2.5 + 36 * k * k); o.bPitch = 0.75 * k - (0.4 * sstep(tg - 0.35, tg - 0.1, t)); o.bYaw = tr.yaw + Math.cos(k * 3.4) * k * 1.2;
      o.arms = sstep(tg - 0.45, tg - 0.1, t); o.crouch = bell(t, tg - 0.12, 0.1) * 0.25;
      // (over whatever stands on its way down)
      if (k > 0.02) o.bird.y = Math.max(o.bird.y, topAt(o.bird.x, o.bird.z) + 1);
    } else if (t < tl) {
      // carried along the way; the bird looks where it goes, banks in the bends, rears up before it lets go. You turn to the place at the end
      o.hero = tr.path(q); const nx = tr.path(Math.min(1, q + 0.01)); o.bird = o.hero.clone().add(V(0, 2.5, 0));
      o.bYaw = q < 0.99 ? Math.atan2(nx.x - o.hero.x, nx.z - o.hero.z) : tr.yaw;
      if ((q < 0.99)) { const dy = Math.atan2(Math.sin(o.bYaw - tr.yaw), Math.cos(o.bYaw - tr.yaw)); o.bYaw = tr.yaw + dy * sstep(0, 0.12, q) * (1 - sstep(0.88, 0.99, q)); } // it left and came in a quarter turn off in one frame (the way starts straight up: its heading there is the sway's); turned over the first and last eighth of the way
      o.bPitch = -clamp((nx.y - o.hero.y) / Math.max(0.3, Math.hypot(nx.x - o.hero.x, nx.z - o.hero.z)), -0.9, 0.9) * 0.7 - sstep(0.86, 1, q) * 0.5 - (0.4 * (1 - sstep(tg, tg + 0.35, t)));
      o.bRoll = -Math.cos(2 * Math.PI * q) * 0.35 * (amp / 14) * Math.sin(Math.PI * q); o.arms = 1; o.hYaw = lerp(tr.yaw, tr.face, sstep(0.8, 1, q));
    } else {
      // you are down (a short squat), the bird climbs away
      const away = (t - tl) / (D.total - tl); o.hero = b.clone(); o.hYaw = tr.face; o.crouch = bell(t, tl + 0.08, 0.12) * 0.3;
      o.bird = off(b, 16 * away, 9 * away, 2.5 + 28 * away * away); o.bYaw = tr.yaw + 0.5; o.bPitch = -0.5 * away;
    }
    const sp = clamp(d / 130, 0.4, 1) * sstep(0.06, 0.3, q) * (1 - sstep(0.72, 0.94, q));
    // the camera: high behind you, down to the ground to watch the dive, then the chase 12 m behind, then round the landing point
    const c0 = ring(a, tr.a0, 12, 6.5), c1 = ring(a, tr.a1, 7, 0.9), wA = sstep(0.05, 0.75, t), wB = sstep(tg + 0.1, tg + 1, t), wC = sstep(tl - 1.15, tl - 0.25, t), w2 = sstep(tl - 1.15, D.total, t);
    // (VOL2: at full speed the chase is 3.5 m nearer and 2 m lower, it slides 3 m to the outside of the bend and leans with the bird; a jolt at the catch and at the landing)
    const N = (!REDUCED), bend = N ? Math.sin(2 * Math.PI * q) * (amp / 14) : 0;
    const cB = N ? off(o.hero, -12 + 3.5 * sp, -3 * bend * sp, 5.5 - 2 * sp) : off(o.hero, -12, 0, 5.5), cC = sweepAt(b, tr.b1, tr.sg, w2);
    o.cam = c0.lerp(c1, wA).lerp(cB, wB).lerp(cC, wC); if (tr.lift) o.cam.y += readAt(tr.lift, t * 30);
    o.look = a.clone().add(head).lerp(o.bird.clone().lerp(o.hero.clone().add(head), 0.35), wA).lerp(off(o.hero, 16, 0, -2), wB).lerp(o.hero.clone().add(V(0, 1.2, 0)), wC);
    o.fov = 55 + (30) * sp; o.speed = sp; o.lean = N ? -0.45 * o.bRoll * wB * (1 - wC) : 0;
    if (N) { const j = bell(t, tg + 0.07, 0.12) + bell(t, tl + 0.06, 0.1); if (j > 0.01) { o.cam.x += Math.sin(t * 61) * 0.1 * j; o.cam.y += Math.sin(t * 83) * 0.14 * j; } }
    return o;
  }
  VOL.pose = pose;

  /* --- what the flight adds to the world: a shadow under the bird, dust, feathers, wisps of cloud; and on the screen: lines of speed --- */
  const FX = { g: null };
  function fxBuild() {
    if (FX.g) return; const g = (FX.g = new T.Group()), lam = (c) => new T.MeshLambertMaterial({ color: c });
    FX.shadow = new T.Mesh(UNIT, new T.MeshBasicMaterial({ color: 0x0a0a0d, transparent: true, opacity: 0.35, depthWrite: false })); g.add(FX.shadow);
    const dm = lam("#d8d0ba"), fm = lam("#f3f3f8");
    FX.dust = Array.from({ length: 12 }, () => { const m = new T.Mesh(UNIT, dm); g.add(m); return m; });
    FX.feathers = Array.from({ length: 6 }, () => { const m = new T.Mesh(UNIT, fm); m.scale.set(0.5, 0.05, 0.16); g.add(m); return m; });
    FX.wisps = Array.from({ length: 12 }, () => { const m = new T.Mesh(UNIT, fm); g.add(m); return m; });
    g.visible = false; add(g);
    FX.cv = document.createElement("canvas"); FX.cv.id = "volfx"; FX.white = document.createElement("div"); FX.white.id = "volwhite";
    document.body.append(FX.cv, FX.white);
  }
  function fxStart(tr) {
    fxBuild(); FX.g.visible = true; FX.cv.width = innerWidth; FX.cv.height = innerHeight; FX.drawn = false;
    // the wisps: on both sides of the arc, at its height
    const base = Math.max(tr.a.y, tr.b.y);
    FX.wisps.forEach((m, i) => { const u = 0.2 + 0.6 * h2(i, 21), s = (i % 2 ? 1 : -1) * (26 + h2(i, 23) * 40), y = base + tr.H1 * (0.7 + h2(i, 25) * 0.7), w = 9 + h2(i, 27) * 9; m.scale.set(w, 3, w * 0.6); m.position.set(lerp(tr.a.x, tr.b.x, u) + tr.side.x * s, y + 1.5, lerp(tr.a.z, tr.b.z, u) + tr.side.z * s); });
  }
  function fxFrame(o, t) {
    const tr = VOL.trip, D = VOL.D;
    // the bird's shadow on whatever is under it
    const sy = topAt(o.bird.x, o.bird.z), sh = clamp(1 - (o.bird.y - sy) / 90, 0.25, 1); FX.shadow.position.set(o.bird.x, sy + 0.15, o.bird.z); FX.shadow.scale.set(5 * sh, 0.05, 3 * sh);
    // dust at the take-off and at the landing, feathers at the catch
    const ev = t >= D.tl ? [tr.b, t - D.tl] : [tr.a, t - D.tg];
    FX.dust.forEach((m, i) => { const tau = ev[1], on = false, an = (i / 12) * 6.283, r = 0.5 + 3.2 * (1 - Math.exp(-5 * tau)); m.visible = on; if (on) { m.position.set(ev[0].x + Math.cos(an) * r, ev[0].y + 0.3 + tau * 0.9 + h2(i, 4) * 0.3, ev[0].z + Math.sin(an) * r); m.scale.setScalar((1 - tau / 0.7) * 0.6); } });
    FX.feathers.forEach((m, i) => { const tau = t - D.tg, on = false, an = i * 1.1; m.visible = on; if (on) { m.position.set(tr.a.x + Math.cos(an) * tau * 1.6, tr.a.y + 3.2 + tau * 0.6 - tau * tau * 1.4, tr.a.z + Math.sin(an) * tau * 1.6); m.rotation.set(tau * 5 + i, tau * 3, i); } });
    // the screen: lines of speed from the edges (sizes of a 900 px high screen), the white of a skip
    const fc = FX.cv.getContext("2d"), cw = FX.cv.width, ch = FX.cv.height, k = ch / 900, wide = (cw / ch / 1.6) * 1.5;
    if (o.speed > 0.02 && !REDUCED) {
      fc.clearRect(0, 0, cw, ch); fc.strokeStyle = "#fff"; FX.drawn = true;
      for (let i = 0; i < 54; i++) { const an = h2(i, 1) * 6.283, ph = (t * 2.4 + h2(i, 2)) % 1, r0 = ch * 0.34 + ph * ch * 0.62, len = (50 + 150 * h2(i, 3)) * k; fc.globalAlpha = o.speed * (0.25 + 0.6 * h2(i, 4)) * (1 - ph * 0.5); fc.lineWidth = (2 + Math.floor(h2(i, 5) * 2) * 2) * k; fc.beginPath(); fc.moveTo(cw / 2 + Math.cos(an) * r0 * wide, ch / 2 + Math.sin(an) * r0); fc.lineTo(cw / 2 + Math.cos(an) * (r0 + len) * wide, ch / 2 + Math.sin(an) * (r0 + len)); fc.stroke(); }
      fc.globalAlpha = 1;
    } else if (FX.drawn) { fc.clearRect(0, 0, cw, ch); FX.drawn = false; }
    FX.white.style.opacity = VOL.flash != null ? clamp(1 - (performance.now() - VOL.flash) / 250) : 0;
    VOL2.frame(o, t, tr, D);
  }
  function fxEnd() {
    FX.g.visible = false; FX.cv.getContext("2d").clearRect(0, 0, FX.cv.width, FX.cv.height); FX.white.style.opacity = 0; VOL2.end();
  }

  /* --- its sounds: real takes already in sons/ (README.md). Two of the choice page's list have no take yet: the call whistle, the dive --- */
  function windOn() { if (!AC || !BUF.amb_wind) return; const src = AC.createBufferSource(), g = AC.createGain(); src.buffer = BUF.amb_wind; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(BUS.amb); src.start(); VOL.wind = [src, g]; }
  function windSet(k) { if (VOL.wind) VOL.wind[1].gain.setTargetAtTime(gainFor("amb_wind", WIND_DB) * k * (OPT.amb ? 1 : 0), AC.currentTime, 0.08); }
  function windOff() { if (!VOL.wind) return; const [src, g] = VOL.wind; VOL.wind = null; g.gain.setTargetAtTime(0, AC.currentTime, 0.1); src.stop(AC.currentTime + 0.6); }
  const LOG = []; // (#dbg: what was played, body[data-volsnd])
  const log = (t, what) => { if (DBG) { LOG.push(`${t.toFixed(2)} ${what}`); document.body.dataset.volsnd = LOG.slice(-24).join(" ; "); } };
  const play = (what, ...a) => { snd(...a); log(VOL.t, `${what}:${a[0]}`); };

  /* --- start, every frame, skip, end --- */
  VOL.start = (to, pl = null) => {
    if (S.tp || CINE.cur || S.intro) return;
    // from inside a building: you are at its door first, as when you walk out (the map hid the screen)
    if (S.room) exitRoom();
    pl ??= PLACES.find((p) => p[1].distanceTo(to) < 0.01) ?? null;
    const from = player.position.clone(), tr = plan(from, to, pl), D = VOL.D;
    const tp = (S.tp = { vol: true, from, to: to.clone(), t: 0, dist: tr.d, dur: D.total, ev: {}, o: volBird(), fov: 55 }); tp.o.scale.setScalar(3.2); add(tp.o);
    cineStart(VOL); S.tr = 0; VOL.t = 0; VOL.flash = null; fxStart(tr); VOL2.start(tr, D); windOn(); TP.dk = TP.dp = 0;
    // reduced motion: no journey, you are set down at once
    if (REDUCED) { VOL.t = D.tl - 0.12; Object.assign(tp.ev, SKIPPED); }
    VOL.tick(0);
  };
  const once = (tp, k, fn) => { if (!tp.ev[k]) { tp.ev[k] = 1; fn(); } };
  const SKIPPED = { grab: 1, gust: 1, whistle: 1, cry: 1, dive: 1, dive2: 1 }; // what a skipped trip does not play
  VOL.tick = (dt) => {
    const tp = S.tp, tr = VOL.trip, D = VOL.D, P = player, L = P.userData.limbs, t = (VOL.t = VOL.freeze ?? Math.min(D.total, VOL.t + dt)), o = (VOL.o = pose(t)), flap = Math.sin(t * 16), carried = o.carried, bird = tp.o;
    P.position.copy(o.hero); P.rotation.set(0, o.hYaw, carried ? flap * 0.06 : 0); P.scale.y = 1 - o.crouch;
    if (L) { L[0].rotation.x = carried ? 0.35 + flap * 0.25 : 0; L[1].rotation.x = carried ? 0.2 - flap * 0.25 : 0; L[2].rotation.x = L[3].rotation.x = -3 * o.arms * (carried ? 1 : 0.92); L[2].rotation.z = 0.12 * o.arms; L[3].rotation.z = -0.12 * o.arms; }
    bird.position.copy(o.bird); if (carried) bird.position.y += flap * 0.25; bird.rotation.set(o.bPitch, o.bYaw, o.bRoll, "YXZ");
    // the redrawn bird holds itself by the trip's time (88-zz-vol2-bird.js): it rises on each stroke down, as much as it beats
    const W = bird.userData.vol2 ? volBirdAt(t, D, o) : null; if (W) { volBirdPose(bird, W); if (carried) { const beat = 6.283 / VOLB.beat, kb = Math.max(0, Math.min(1, (t - D.tg) / beat, (D.tl - t) / beat)); bird.position.y -= (flap * 0.25 + Math.cos(W.ph) * 0.3 * W.amp) * kb * kb * (3 - 2 * kb); } } // the beat's bob comes in over one beat after the catch and goes over one before the landing: it lifted you 0.3 m in one frame else flapWings(bird, flap * 0.9);
    if (carried) P.position.y = bird.position.y - 2.5;
    TP.focus.copy(P.position).y += 1.5; fxFrame(o, t);
    // wing beats that come nearer (heard from where the bird is), then over your head
    if (W) { if (VOL.freeze == null) VOL2.snd(t, dt, o, W, tp, D, log); }
    else if (t < D.tl && Math.floor(t / 0.3) !== Math.floor((t - dt) / 0.3)) { if (t < D.tg) play("wings", "cloth2", bird.position, 1, 1.25); else play("wings", "cloth2", null, 0.4, 1.25); }
    if (t >= D.tg) once(tp, "grab", () => { play("talons", "clothBelt", null, 0.8); burst(tr.a.clone().setY(tr.a.y + 2.4), "#e9e9ee", 6, 2); });
    if (t >= D.tg) once(tp, "gust", () => play("gust", "gust_3", null, gainFor("gust_3", GUST_DB), 1, "cues"));
    windSet(t < D.tl ? o.speed : 0);
    if (t >= D.tl) once(tp, "land", () => {
      stride(P, 0, 0); stepSnd(tr.b, null, 0.5, 0.75); log(t, "feet:footstep_" + surfaceAt(tr.b)); PH.vy = 0; PH.ground = true;
      $("#cine").classList.remove("on");
    });
    if (t >= D.total) end();
  };
  VOL.cam = (pos, look) => {
    const o = VOL.o; if (!o || !S.tp) return;
    pos.copy(o.cam); pos.y = Math.max(pos.y, topAt(pos.x, pos.z) + CAM_GAP); look.copy(o.look); base.set(look.x, 0, look.z);
    cam.up.set(Math.cos(VOL.trip.yaw) * Math.sin(o.lean ?? 0), Math.cos(o.lean ?? 0), -Math.sin(VOL.trip.yaw) * Math.sin(o.lean ?? 0));
    if (Math.abs(cam.fov - o.fov) > 0.01) { cam.fov = o.fov; cam.updateProjectionMatrix(); } S.tp.fov = o.fov;
  };
  // a click or a key: straight to the last moment (your feet touch the ground), through a short white
  VOL.skip = () => { const D = VOL.D, tp = S.tp; if (!tp || VOL.t > D.tl - 0.6 || VOL.t < 0.2) return; VOL.t = D.tl - 0.12; VOL.flash = performance.now(); Object.assign(tp.ev, SKIPPED); cueHush(); };
  function end() {
    const tp = S.tp, tr = VOL.trip, P = player, L = P.userData.limbs;
    P.position.copy(tp.to); P.rotation.set(0, tr.face, 0); P.scale.y = 1; stride(P, 0, 0); if (L) L[2].rotation.z = L[3].rotation.z = 0;
    dispose(tp.o); S.tp = null; VOL.o = null; windOff(); fxEnd(); cam.up.set(0, 1, 0);
    // the walk's camera takes over from where this one ends: same side of you, then it glides back to your distance
    S.yaw = turnTo(S.yaw, tr.b1); S.cy = S.yaw; S.cd = Math.min(S.cd, 8.5); S.tr = 0.8; cineEnd(VOL);
    // where you land is settled at once (zoneTick was off during the flight): the game's own banner and its sound, by its usual rules
    const r = locate(P.position); Object.assign(ZN, { candZ: r.zone, sinceZ: simT, candS: r.sub, sinceS: simT, last: null });
    if (r.zone !== ZN.zone) { if (ZN.sub) settle("sub", null); settle("zone", r.zone); }
    if (r.sub && r.sub !== ZN.sub) settle("sub", r.sub);
    pumpBanners();
  }
}
}
