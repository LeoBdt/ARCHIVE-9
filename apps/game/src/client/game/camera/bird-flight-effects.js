import { REDUCED, T, V } from "../engine/boot.js";
import { UNIT, add } from "../engine/three-setup.js";
import { AC, BUF, BUS, snd } from "../sound/sound.js";
import { cloudMat } from "../world/sky.js";
import { AUDIO, gainFor } from "../sound/audio.js";
import { MAP3 } from "../ui/map-relief.js";
import { VOL } from "./bird-flight.js";
import { VOLB } from "./bird-flight-model.js";

/* ---------- what the bird's journey gained on 28/12 (Léo: « pas épique », « le son manque de choses ») ----------
   To the eye: banks of cloud on both sides of the way, at the camera's own height (never on its way: see vol2Clouds), streaks of air that
   run past, feathers torn off at the catch and at the landing, a wider ring of dust under the wings.
   To the ear (real takes, sons/README.md « Vol, 28/12 »): you whistle, the bird answers; a wing beat on every stroke down that shows; the rush of
   its stoop, timed to end on the catch; the air in your ears, louder and higher with the speed; its stoop again before the landing; your
   landing on the earth; its cry as it leaves. Levels in dB at the ear, like every level of 72-audio.js.
   Everything here is a function of the trip's time (a skip or a replay shows and plays the same). */
export const VOL2 = { g: null, puffs: [], n: { cloud: 0, bits: 0 } };
// dB at the ear. The cues (a land's horn, a seal) play at -17 to -27 and the take-off's gust at -31 (88-zz-vol.js): the journey is yours and in
// front, so its voices sit in the cues' range, the strokes 3 dB under them (there are two a second), the air between the wind bed (-35) and them
const VOL2_DB = { whistle: -27, cry: -24, cryAway: -29, flap: -27, flapFar: -36, dive: -23, rush: -27, land: -23 };
const VOL2_DIVE = 0.6;

export function init() {
// the takes' mean levels (tools/loud.sh)
Object.assign(AUDIO.mean, { vol_whistle: -14.4, vol_cry1: -25.7, vol_cry2: -26.7, vol_flap1: -20.9, vol_flap2: -21.3, vol_flap3: -18.9, vol_dive: -18.2, vol_land: -23.6, vol_rush: -13.3 }); // the stoop's take is loudest 0.6 s after its start (tools/vol2/env.py): started that long before the catch
{
  const st = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const NB = 62, FE = [0, 22], DU = [22, 46], SK = [46, 62], dummy = new T.Object3D(), ZERO = new T.Matrix4().makeScale(0, 0, 0), col = new T.Color();
  function build() {
    if (VOL2.g) return; const g = (VOL2.g = new T.Group());
    VOL2.cloud = new T.InstancedMesh(UNIT, cloudMat, 64); VOL2.bits = new T.InstancedMesh(UNIT, new T.MeshLambertMaterial({ transparent: true, opacity: 1 }), NB);
    for (const m of [VOL2.cloud, VOL2.bits]) { m.frustumCulled = false; m.raycast = () => { /* the pointer goes through */ }; g.add(m); }
    for (let i = 0; i < NB; i++) VOL2.bits.setColorAt(i, col.set(i < FE[1] ? (i % 3 ? "#e9e9ee" : "#bdbdc8") : i < DU[1] ? (i % 2 ? "#d8d0ba" : "#c4b99c") : "#ffffff"));
    g.visible = false; add(g);
  }
  /* --- banks of cloud beside the way: 14 at most, of 4 blocks each, between 12 and 30 m to the side of where you fly, a little under to well over you.
     One is kept only if no point of the camera's own path (read 30 times a second, as the plan does) comes within 3 m of its blocks and if it
     hangs clear of the land (3 m over whatever stands under it, and its middle 5 m over all that stands within 20 m): the camera never goes through one --- */
  function vol2Clouds(tr, D) {
    const M = VOL2.cloud, cams = []; let n = 0; VOL2.puffs.length = 0;
    for (let i = 0; i <= D.total * 30; i++) cams.push(VOL.pose(i / 30, tr, D).cam);
    for (let i = 0; i < 14 && tr.d > 40; i++) {
      const u = 0.14 + 0.72 * rnd(i, 21), p = tr.path(u), sd = i % 2 ? 1 : -1, off = sd * (12 + 18 * rnd(i, 23)), c = V(p.x + tr.side.x * off, p.y - 3 + 11 * rnd(i, 25), p.z + tr.side.z * off), boxes = [];
      let top = -1e9; for (let gx = -20; gx <= 20; gx += 10) for (let gz = -20; gz <= 20; gz += 10) top = Math.max(top, MAP3.topAt(c.x + gx, c.z + gz)); c.y = Math.max(c.y, top + 5); // over every roof and tree within 20 m (its own half-width and as much again): a bank between two houses read as a white slab
      for (let k = 0; k < 4; k++) { const w = 5 + 7 * rnd(i * 4 + k, 27), h = 1.5 + 1.5 * rnd(i * 4 + k, 29), d = 4 + 5 * rnd(i * 4 + k, 31); boxes.push([c.x + (rnd(i * 4 + k, 33) - 0.5) * 7, c.y + rnd(i * 4 + k, 35) * 2, c.z + (rnd(i * 4 + k, 37) - 0.5) * 7, w, h, d]); }
      const near = (q) => boxes.some(([x, y, z, w, h, d]) => Math.max(Math.abs(q.x - x) - w / 2, Math.abs(q.y - y) - h / 2, Math.abs(q.z - z) - d / 2) < 3);
      if (cams.some(near) || boxes.some(([x, y, z, , h]) => y - h / 2 < MAP3.topAt(x, z) + 3)) continue;
      for (const [x, y, z, w, h, d] of boxes) { dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(w, h, d); dummy.updateMatrix(); M.setMatrixAt(n++, dummy.matrix); VOL2.puffs.push([x, y, z, w, h, d]); }
    }
    M.count = n; M.instanceMatrix.needsUpdate = true; VOL2.n.cloud = n / 4;
  }
  VOL2.start = (tr, D) => { build(); VOL2.g.visible = true; vol2Clouds(tr, D); VOL2.rush = null; if (AC && BUF.vol_rush) { const src = AC.createBufferSource(), g = AC.createGain(); src.buffer = BUF.vol_rush; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(BUS.world); src.start(); VOL2.rush = [src, g]; } };
  VOL2.end = () => { if (VOL2.g) VOL2.g.visible = false; if (VOL2.rush) { const [src, g] = VOL2.rush; VOL2.rush = null; g.gain.setTargetAtTime(0, AC.currentTime, 0.12); src.stop(AC.currentTime + 0.7); } };
  // the small things, each at its place for the time t
  VOL2.frame = (o, t, tr, D) => {
    const M = VOL2.bits; let live = 0;
    const put = (i, x, y, z, rx, ry, rz, sx, sy, sz) => { dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); M.setMatrixAt(i, dummy.matrix); live++; };
    // feathers: 14 at the catch, 8 when it brakes over the landing; they fly out, then turn and sink, 2 s
    for (let i = FE[0]; i < FE[1]; i++) {
      const land = i >= 14, tau = t - (land ? D.tl - 0.25 : D.tg), c = land ? tr.b : tr.a; if (tau < 0 || tau > 2) { M.setMatrixAt(i, ZERO); continue; }
      const an = rnd(i, 3) * 6.283, sp = 1.5 + 3 * rnd(i, 5), out = sp * (1 - Math.exp(-2.2 * tau)), k = 1 - st(1.5, 2, tau);
      put(i, c.x + Math.cos(an) * out, c.y + 2.6 + (1.2 + rnd(i, 7)) * (1 - Math.exp(-3 * tau)) - 0.55 * tau * tau * 0.5 - 0.35 * tau, c.z + Math.sin(an) * out, tau * (2 + 3 * rnd(i, 9)), an + tau * 2, Math.sin(tau * 5 + i) * 0.9, 0.34 * k, 0.03, 0.11 * k);
    }
    // dust: a ring that runs out from under the wings at the catch and at the landing, 1.1 s
    for (let i = DU[0]; i < DU[1]; i++) {
      const tau = t >= D.tl ? t - D.tl : t - D.tg, c = t >= D.tl ? tr.b : tr.a; if (tau < 0 || tau > 1.1) { M.setMatrixAt(i, ZERO); continue; }
      const j = i - DU[0], an = (j / 24) * 6.283 + rnd(i, 11), r = 0.8 + (4.5 + 2.5 * rnd(i, 13)) * (1 - Math.exp(-4 * tau)), s = (0.35 + 0.3 * rnd(i, 15)) * (1 - tau / 1.1);
      put(i, c.x + Math.cos(an) * r, c.y + 0.2 + tau * (0.5 + rnd(i, 17)), c.z + Math.sin(an) * r, 0, an, 0, s, s, s);
    }
    // streaks of air: thin lines that run past you from ahead, 4 to 9 m to the side of your way and from 2 m under you to 5 m over (the camera
    // follows your way within 3 m: none crosses it), as long and as many as you are fast
    for (let i = SK[0]; i < SK[1]; i++) {
      if (o.speed < 0.1 || REDUCED) { M.setMatrixAt(i, ZERO); continue; }
      const ph = (t * (1.1 + 0.5 * rnd(i, 19)) + rnd(i, 21)) % 1, sd = i % 2 ? 1 : -1, off = sd * (4 + 5 * rnd(i, 23)), ahead = 46 - 80 * ph, yaw = o.bYaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
      put(i, o.hero.x + fx * ahead + fz * off, o.hero.y - 2 + 7 * rnd(i, 25), o.hero.z + fz * ahead - fx * off, 0, yaw, 0, 0.05, 0.05, (3 + 6 * rnd(i, 27)) * o.speed);
    }
    M.instanceMatrix.needsUpdate = true; VOL2.n.bits = live;
  };

  /* --- the sounds. ev: what was already played on this trip (S.tp.ev). log: 88-zz-vol.js's own (#dbg, body[data-volsnd]) --- */
  const FLAPS = ["vol_flap1", "vol_flap2", "vol_flap3"];
  VOL2.snd = (t, dt, o, P, tp, D, log) => {
    const once = (k, fn) => { if (!tp.ev[k]) { tp.ev[k] = 1; fn(); } }, say = (what, name, db, rate = 1) => { snd(name, null, gainFor(name, db), rate, "world"); log(t, `${what}:${name}@${db}`); };
    once("whistle", () => say("whistle", "vol_whistle", VOL2_DB.whistle));
    if (t >= 0.3) once("cry", () => say("cry", "vol_cry1", VOL2_DB.cry));
    if (t >= D.tg - VOL2_DIVE) once("dive", () => say("dive", "vol_dive", VOL2_DB.dive));
    if (t >= D.tl - 0.45 - VOL2_DIVE && D.cruise > 2) once("dive2", () => say("dive", "vol_dive", VOL2_DB.dive - 3, 0.85));
    // a stroke down that shows (it beats at more than half its width): one take of the three, in turn. Before the catch it is still far: quieter
    const n = Math.floor((P.ph - Math.PI / 2) / (2 * Math.PI)), was = Math.floor(((t - dt) * VOLB.beat - Math.PI / 2) / (2 * Math.PI));
    if (n !== was && P.amp > 0.5 && t < D.total - 0.2) { const far = t < D.tg ? st(D.tg - 0.5, D.tg, t) : t > D.tl ? 1 - st(D.tl, D.total, t) : 1; say("flap", FLAPS[((n % 3) + 3) % 3], VOL2_DB.flapFar + (VOL2_DB.flap - VOL2_DB.flapFar) * far + 3 * (P.amp - 1), 0.95); }
    if (t >= D.tl) once("thud", () => say("land", "vol_land", VOL2_DB.land));
    if (t >= D.tl + 0.45) once("away", () => say("cry", "vol_cry2", VOL2_DB.cryAway));
    // the air in your ears: with the speed, and a third higher at full speed
    if (VOL2.rush) { const k = t < D.tl ? o.speed : 0; VOL2.rush[1].gain.setTargetAtTime(gainFor("vol_rush", VOL2_DB.rush) * k * k, AC.currentTime, 0.1); VOL2.rush[0].playbackRate.setTargetAtTime(0.8 + 0.45 * k, AC.currentTime, 0.15); }
  };
}
}
