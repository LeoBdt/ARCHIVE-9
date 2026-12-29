import { DBG, REDUCED, T } from "../engine/boot.js";
import { HASH, S, add, cam, hv } from "../engine/three-setup.js";
import { AC, BUF, BUS, ear, roomAt, snd } from "../sound/sound.js";
import { groundAt } from "../world/land.js";
import { player, visitors } from "../actors/people.js";
import { walkers } from "../actors/villagers.js";
import { cloudMat, dome, skyCur } from "../world/sky.js";
import { SOUND_MS } from "../world/weather.js";
import { mapOpen } from "../camera/views.js";
import { OPT } from "../ui/options.js";
import { AUDIO, MU, ZM_T, gainFor, nowS } from "../sound/audio.js";
import { CINE, CINE_CUT, cineDip, cineEnd, cineStart } from "../ui/announce-queue.js";
import { HOLD } from "../ui/hold-to-skip.js";
import { landAt, locate } from "../world/places.js";
import { FXSKY } from "../world/finale-secrets.js";
import { LPOOL, L_, SRC, haloTex, lampPick } from "../world/lights.js";
import { EMOTES, EMO_WALK, EMW, eEase, eR, emoEnd, emoFree, emoPlay, set_emoPlay } from "./emotes.js";
import { FXF, FXG, FX_EMBER, FX_GOLD, FX_GOLD2, FX_N, FX_WHITE, fxBirds, fxComet, fxCount, fxCutOwn, fxDust, fxPut, fxRing, fxRnd, fxSpark, fxWhere } from "./particles.js";
import { PREM, PREM_LIGHTS, PREM_MODE, T10, pC, pIn, pK, pSq, premDo, premEnd, premTick, set_premEnd, set_premTick } from "./premium.js";
import { MAP_EM } from "./map.js";
import { ZCAM, zwCast, zwLine } from "./zone-camera.js";
import { PH } from "../actors/physics.js";
import { SIT } from "../actors/seats.js";
import { SHOPUI } from "../shop/shop.js";
import { base, clk } from "../engine/loop.js";

/* ---------- zone and map emotes: the wheel's third and fourth pages ---------- */
// A zone emote is a show as big as the region its author stands in (the part of it within ZM_REACH of him); a map emote (85-emotes4-map.js) is one for the
// whole kingdom. Both are SHOWS of the world, not of a figure: the author only makes a gesture, the show lives in ZM.shows with its own clock.
//   zone: once launched it runs to its end; a move key, a « poste », a door end the gesture only and give the camera back (28/12; premEnd below), R frames it again.
//   map: once launched it runs to its end for everyone, one at a time for the whole kingdom; its author gets a short wide shot (the finales' own
//        mechanism, cineStart: any key or click skips it and the show goes on), everyone else watches from where he stands.
// Both are launched outdoors only (zmRefuse says why not, in the bottom line). ONE way out: zmKill gives back the lights, the sky, the sounds, the
// villagers, the camera and every object. The sky's light goes through the premium page's own channels (PREM.deep, PREM.glow: premTick is the only
// one that calls globalLight, and lets go by itself); a map emote's night is the finales' FXSKY.
// Phases: ZM_T, sounds and levels: AUDIO.zm (72-audio.js).
// prod: relayed as { id, at, x, z }: a zone emote to the players of the region and, faint, to the others; a map emote to everyone (report, lot 32).
export let ZM_CAP; // points of the shows alive at once (they share the one cloud of 85-emotes0-fx.js with everything else): the heaviest, the Grand feu's last volley with its giant, is under a third of the cloud (emotetest « bits »)
const ZM_REACH = 90; // m from its author: what a zone emote covers of his region. The castle's half-diagonal is 71 m, the town's about 90
export let ZM;
export const ZS = [0, 0];
let ZM_HALO;
// the walk's camera looks down at you: a zone emote's sky is seen by tilting it up. It does so by itself (85-emotes5-zonecam.js); a drag takes it back and does not stop the emote
export const zmLine = () => (nowS() < ZM.msgTo ? ZM.msg : ZM.map?.cine ? null /* (its button says it) */ : zwLine() ?? (EMW.on.get(player)?.show && !EMW.on.get(player).d.map && !S.follow ? `<kbd>Glisser</kbd> ${ZCAM.k > 0.5 ? "reprendre la caméra" : "tourner"} <kbd>ZQSD</kbd> arrêter` : null));

/* --- the region: the cells (8 m) of the author's zone within reach of him, their middle and how far they go --- */
function zmGrid() { if (ZM.grid) return ZM.grid; const G = [], p = { x: 0, y: 0, z: 0 }; for (let x = -216; x <= 216; x += 8) for (let z = -216; z <= 216; z += 8) { if (Math.hypot(x, z) > 226) continue; p.x = x; p.z = z; p.y = groundAt(x, z); G.push([x, z, landAt(p)]); } return (ZM.grid = G); }
function zmArea(p) {
  const q = p.position, zone = locate(q).zone, cells = [[q.x, q.z, zone]]; let cx = q.x, cz = q.z, r = 0;
  for (const c of zmGrid()) if (c[2] === zone && Math.hypot(c[0] - q.x, c[1] - q.z) < ZM_REACH) { cells.push(c); cx += c[0]; cz += c[1]; }
  cx /= cells.length; cz /= cells.length; for (const c of cells) r = Math.max(r, Math.hypot(c[0] - cx, c[1] - cz));
  return { zone, cells, cx, cz, r: r + 6 };
}
const zmSpot = (s) => { const c = s.area.cells[Math.floor(Math.random() * s.area.cells.length)]; ZS[0] = c[0] + eR(8); ZS[1] = c[1] + eR(8); };
export const zmGy = (x, z) => Math.max(0, groundAt(x, z));
// how much of a show the one who watches gets: all of it inside the region, less and less over 60 m past its edge; under a roof, what the windows let in
export const zmNear = (s, past = 60) => { const k = S.room ? 0.4 : 1; if (!s.area) return k; const o = Math.hypot(ear.x - s.area.cx, ear.z - s.area.cz) - s.area.r; return o <= 0 ? k : k * Math.max(0, 1 - o / past); };
// the sky's light is the zone's own: whole inside it, gone ZM_EDGE past its edge (a map emote's is whole everywhere). The show itself is still seen and heard from further
export const ZM_EDGE = 6; // m: the margin over which a place's own light comes in (PLACE_S, 82-lights.js): no pop at the border, nothing beyond it
const zmSky = (s) => { const k = zmNear(s, ZM_EDGE); PREM.wide = Math.max(PREM.wide, k); return k; };
export const zmDeep = (s, v, tint) => { const k = v * zmSky(s) * (1 - 0.4 * L_.lamp); if (s.area) s.dome = k; if (k >= PREM.deep) { PREM.deep = k; PREM.deepTint = tint; } };
export function zmGlow(s, v, tint, x = null, z = 0, R = 1) { let k = v * zmSky(s); if (x != null) k *= Math.max(0, 1 - Math.hypot(ear.x - x, ear.z - z) / R); if (REDUCED || k < 0.02) return; if (k >= PREM.glow) PREM.tint = tint; PREM.glow = Math.max(PREM.glow, k); }
export const zmShake = (s, v) => { if (!REDUCED && OPT.emoFlash) PREM.shake = Math.max(PREM.shake, v * zmNear(s)); };
// a short flash of the whole picture: for a show's one peak, not for each of its blows
export const zmFlash = (s, v, tint) => { const k = v * zmNear(s); if (REDUCED || !OPT.emoFlash || k < 0.02) return; if (k >= PREM.flash) PREM.tint = tint; PREM.flash = Math.max(PREM.flash, k); };

/* --- what flies: the drawn points of 85-emotes0-fx.js, as light added to the sky (FXF.sky: not seen from under a roof). A texel of a show's point is
   0.3 to 2 m: a star of three texels is 5 to 20 px from the raised camera (150 to 300 m, 1200 px high), and never under 2 px a texel from further --- */
export let ZM_F;
// the older call (a cube of `size` metres): a star of that size
// patches of light laid on the ground (a show's own instanced mesh, the lamps' halo as its picture): a ring buffer, the oldest gives way
export function zmDiscs(s, cap) {
  const m = new T.InstancedMesh(ZM_HALO, new T.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }), cap); m.frustumCulled = false; m.raycast = () => {}; m.setColorAt(0, pC("#ffffff")); m.count = 0; s.g.add(m);
  s.D = { m, cap, i: 0, d: new Float32Array(cap * 6), c: new Array(cap).fill(null) };
}
export function zmDisc(s, x, z, r, col, life, y = null) { const D = s.D, i = D.i, j = i * 6; D.i = (i + 1) % D.cap; D.d[j] = x; D.d[j + 1] = (y ?? groundAt(x, z)) + 0.15; D.d[j + 2] = z; D.d[j + 3] = r; D.d[j + 4] = s.t; D.d[j + 5] = life; D.c[i] = col; }
function zmDiscFly(s) {
  const D = s.D, M = D.m.instanceMatrix.array, C = D.m.instanceColor.array; let n = 0;
  for (let i = 0; i < D.cap; i++) {
    const col = D.c[i]; if (!col) continue; const j = i * 6, k = (s.t - D.d[j + 4]) / D.d[j + 5]; if (k >= 1) { D.c[i] = null; continue; }
    const r = D.d[j + 3] * (0.6 + 0.4 * Math.min(1, k * 6)), f = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88, o = n * 16, q = n * 3; M[o] = r; M[o + 5] = 1; M[o + 10] = r; M[o + 12] = D.d[j]; M[o + 13] = D.d[j + 1]; M[o + 14] = D.d[j + 2]; M[o + 15] = 1; C[q] = col.r * f; C[q + 1] = col.g * f; C[q + 2] = col.b * f; n++;
  }
  D.m.count = n; D.m.instanceMatrix.needsUpdate = true; D.m.instanceColor.needsUpdate = true;
}

/* --- real lights, borrowed from the lamps like the premium page's (never more than PREM_LIGHTS away at once), each fading by itself --- */
export function zmLights(s, n) {
  s.lights = []; let out = LPOOL.filter((l) => l.userData.prem).length; const d = (l) => (l.userData.s ? -l.userData.s.p.distanceTo(ear) : -1e9);
  for (const l of LPOOL.slice(1).filter((l) => !l.userData.prem).sort((a, b) => d(a) - d(b))) { if (s.lights.length >= n || out >= PREM_LIGHTS) break; Object.assign(l.userData, { s: null, k: 0, off: false, prem: s }); l.intensity = 0; s.lights.push(l); out++; }
}
export function zmLit(s, j, x, y, z, col, i, d) { const l = s.lights?.[j]; if (!l) return; l.position.set(x, y, z); l.color.copy(col); l.distance = d; s.li[j] = i; }

/* --- sound: at its true pitch, from where it happens. In the region it is whole; past its edge it loses half its level every `fall` metres, is duller,
   and comes late (the thunder's 340 m/s). x = null: the same for everyone (a map emote's own music) --- */
function zmSnd(s, name, db, x = null, z = 0, rate = 1, wait = 0) {
  if (!AC || S.mute || !BUF[name]) return; let g = gainFor(name, db), delay = wait, hz = 20000;
  if (x != null) { const d = Math.hypot(x - ear.x, z - ear.z), A = s.area, out = A ? Math.max(0, Math.hypot(ear.x - A.cx, ear.z - A.cz) - A.r) : d; delay += d / SOUND_MS; g /= 1 + (out / s.fall) ** 2; if (out > 0) hz = Math.max(700, 20000 / (1 + out / 25)); }
  if (S.room || ear.y < -1) { g *= 0.5; hz = Math.min(hz, 900); } if (g < 0.003) return;
  const src = AC.createBufferSource(), f = AC.createBiquadFilter(), gn = AC.createGain(); src.buffer = BUF[name]; src.playbackRate.value = rate; f.type = "lowpass"; f.frequency.value = hz; gn.gain.value = g;
  src.connect(f); f.connect(gn); gn.connect(BUS.world); src.start(AC.currentTime + delay); s.snds.push(src, gn); if (s.snds.length > 120) s.snds.splice(0, 2);
}
export const zs = (s, key, x = null, z = 0, rate = 1, wait = 0) => { const c = AUDIO.zm[s.d.id][key]; zmSnd(s, c[0], c[1], x, z, rate, wait); };
export const ZM_SCALE = [1, 1.122, 1.26, 1.498, 1.682, 2]; // a chime's notes: the major scale without its fourth and seventh, no two of them clash

/* --- the villagers and the other players of the region (of the kingdom, for a map emote), outdoors: they look up, are afraid, cheer --- */
export const ZM_RE = [{ id: "z_voir", re: true, bpm: 60, beat() {}, pose(r, b, t, e) { if (e.zmode === "bravo") EMOTES[5].pose(r, t * 2); else PREM_MODE[e.zmode]?.(r, t); } }];
export function zmReact(s, q, mode, dur) {
  const cur = EMW.on.get(q); if (cur?.d.id === "z_voir") { if (cur.zmode === mode) return false; emoEnd(q); }
  if (q === s.by || !emoFree(q) || roomAt(q.position) || q.position.y < -1) return false; const x = _emoPlay3(q, "z_voir", { answer: true, dur }); if (!x) return false; x.zmode = mode; s.folk.add(q); return true;
}
export const zmIn = (s, q) => !s.area || Math.hypot(q.position.x - s.area.cx, q.position.z - s.area.cz) < s.area.r;
export function zmFolk(s, mode, dur) { let n = 0; for (const q of visitors) if (zmIn(s, q) && zmReact(s, q, mode, dur)) n++; for (const q of walkers.values()) if (zmIn(s, q) && zmReact(s, q, mode, dur)) n++; return n; }

/* --- a map emote's wide shot: the finales' way (S.intro = a show with a `cam`, 74-queue.js); the walk's own camera is never touched and takes over again --- */
export const ZC = { s: null, t0: 0, word: "reprendre la main",
  cam(pos, look) { const s = ZC.s; if (!s || s.t - ZC.t0 < CINE_CUT) return; s.d.shot(s, s.t, pos, look); base.set(look.x, 0, look.z); }, // by the show's own clock: whoever joins it late (the watch key) gets the same picture
  // (by: what was held. A move key: you walk on at once, it is still down)
  skip(by) { const s = ZC.s; if (!s || s.t - ZC.t0 <= 0.4) return; zmCineEnd(s, true); if (by?.[0] === "k" && !SHOPUI.real && EMO_WALK.includes(by.slice(2)) && by !== "k: ") { S.keys.add(by.slice(2)); HOLD.eat = null; } } };
// the wide shot holds to the show's last second and a half (the walk's camera, from the street, sees none of a colossus behind the keep): a click or a key gives the camera back
export function zmCine(s, to = s.d.span - 1.5) { if (REDUCED || HASH.includes("nocine") || CINE.cur || S.intro || S.st || S.tp || S.room || document.hidden || to - s.t < 1) return false; ZC.s = s; ZC.t0 = s.t; s.cine = true; s.cineLen = to - s.t; s.shots = (s.shots ?? 0) + 1; cineStart(ZC); return true; }
export function zmCineEnd(s, glide) { if (!s.cine) return; s.cine = false; ZC.s = null; cineEnd(ZC); if (glide) S.tr = 0.8; }

/* --- a show's life --- */
export function zmRefuse(p, d) {
  const q = p.position;
  if (CINE.cur || S.intro || (FXSKY.k > 0.001 && !ZM.map)) return "Pas pendant une cinématique";
  if (roomAt(q) || q.y < -1 || groundAt(q.x, q.z) > q.y + 1.9) return d.map ? "Une émote de carte se lance dehors" : "Une émote de zone se lance dehors";
  if (d.map && ZM.map) return `${ZM.map.d.name} est en cours, une seule émote de carte à la fois`;
  return null;
}
let _emoPlay3;
function zmStart(d, p) {
  const s = { d, by: p, t: 0, n: -1, at: p.position.clone(), area: d.map ? null : zmArea(p), g: new T.Group(), snds: [], folk: new Set(), lights: null, li: [0, 0, 0, 0], ld: 3, ph: {}, fall: d.map ? 250 : 60, cine: false, D: null };
  ZM.box.add(s.g); ZM.shows.add(s); if (d.map) ZM.map = s; zwCast(s); return s;
}
// THE way out. cut: before its end (the sounds are faded, the bits put out); else what still rings is left to ring
export function zmKill(s, cut = false) {
  if (!ZM.shows.delete(s)) return;
  zmCineEnd(s, cut); s.d.end?.(s);
  s.g.removeFromParent(); s.g.traverse((o) => { o.material?.dispose(); if (o.userData.own) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
  if (s.lights) { for (const l of s.lights) { l.userData.prem = null; l.intensity = 0; } s.lights = null; lampPick(); }
  if (cut && AC) for (let i = 0; i < s.snds.length; i += 2) { s.snds[i + 1].gain.setTargetAtTime(0, AC.currentTime, 0.08); try { s.snds[i].stop(AC.currentTime + 0.6); } catch {} }
  s.snds.length = 0;
  for (const q of s.folk) if (EMW.on.get(q)?.d.id === "z_voir" && (cut || EMW.on.get(q).zmode !== "bravo")) emoEnd(q); s.folk.clear();
  fxCutOwn(s, cut ? 0.3 : 1.5); // over: what still flies (a bird, a shard) has a second and a half left
  if (ZM.map === s) { ZM.map = null; FXSKY.k = 0; }
  const e = EMW.on.get(s.by); if (e?.show === s && !s.d.map) premDo(() => EMW.on.get(s.by) === e && emoEnd(s.by));
}
// 28/12 (Léo: moving must not cancel it): once launched, a zone show runs to its end like a map show. Its author walks, jumps, sits, goes in, opens a
// panel, plays another gesture: only the gesture stops. What ends it early: another show of his (one at a time each), the page hidden, his leaving,
// a finale. #emoend: it goes with the gesture, as before, to compare
let _premEnd3;
let ZM_OLD;
function zmTick(dt) {
  if (!ZM.shows.size) return;
  ZM.box.visible = !S.room && !mapOpen() && cam.position.y > -1; // under a roof or under the ground the sky's shows are not seen
  for (const s of ZM.shows) {
    // another cutscene takes the stage (a finale): the show gives everything back at once; a zone emote's author gone: it goes with him
    if ((s.d.map && CINE.cur && CINE.cur !== ZC) || (!s.d.map && (!s.by.parent || (ZM_OLD && roomAt(s.by.position))))) { zmKill(s, true); continue; }
    if (!s.d.map && roomAt(s.by.position)) { const p = s.by; if (EMW.on.get(p)?.show === s) premDo(() => EMW.on.get(p)?.show === s && emoEnd(p)); } // under a roof the gesture stops
    s.t += dt; s.dt = dt; if (s.t >= s.d.span) { zmKill(s); continue; }
    const n = Math.floor(s.t * 10), T_ = s.d.T;
    for (let i = s.n + 1; i <= n; i++) { s.d.tick(s, i, i / 10, T_); if (!ZM.shows.has(s)) break; for (const k in T_) if (k !== "dur" && typeof T_[k] === "number" && i / 10 >= T_[k]) s.ph[k] = 1; }
    if (!ZM.shows.has(s)) continue; s.n = n; s.d.frame?.(s, s.t, dt, T_); if (s.D) zmDiscFly(s); if (s.waves) zmWaveTick(s);
    if (s.lights) for (let j = 0; j < s.lights.length; j++) { s.lights[j].intensity = s.li[j] * (S.room ? 0 : 1); s.li[j] *= Math.exp(-dt * s.ld); }
    if (s.d.map) {
      if (!s.cined && s.t >= T_.shot[0]) { s.cined = true; if (s.by === player) zmCine(s); }
      if (s.cine) { const tc = s.t - ZC.t0, len = s.cineLen; cineDip(tc, CINE_CUT, len); if (tc >= len) zmCineEnd(s, false); }
    }
    if (!S.mute && zmNear(s) > 0.3) MU.duckUntil = Math.max(MU.duckUntil, nowS() + 0.5);
    if (DBG && n % 5 === 0) document.body.dataset.zm = `${s.d.id} ${s.t.toFixed(1)} ${Object.keys(s.ph).join(",")} bits ${fxCount(s)} folk ${s.folk.size} cine ${s.cine}`;
    if (ZM.freeze != null && s.by === player && s.t >= ZM.freeze) clk.getDelta = () => 0;
  }
}
// A zone show's sparks and veils are light added to the sky: over the day's pale dome they all turn white (seen on a frozen frame at noon). So the dome itself
// and its clouds go dark with the zone's light and take its tint (the haze on the mountains has it too), for those in the zone only (zmSky), and come back with it. ZM_DOME: with a show's own 0.5 the dome keeps 0.3 of its light,
// under a third of a spark's own. A map emote has the finales' night (FXSKY) and does not need it.
const ZM_DOME = 1.2; // with a show's 0.7 the dome keeps 0.16 of its light: a night, for sparks that are light added to it
function zmDome(dt) {
  let to = 0; for (const s of ZM.shows) if (s.area) to = Math.max(to, s.dome ?? 0); if (!to && !ZM.dome) return;
  ZM.dome = (ZM.dome ?? 0) + (to - (ZM.dome ?? 0)) * (1 - Math.exp(-dt * 3)); if (!to && ZM.dome < 0.005) ZM.dome = 0;
  const f = Math.max(0, 1 - ZM_DOME * ZM.dome); if (ZM.dome) dome.material.color.copy(L_.ext.tint).multiplyScalar(f); else dome.material.color.setScalar(1); cloudMat.color.copy((FXSKY.on ? FXSKY.b : skyCur).cloud).multiplyScalar(f);
}
let _premTick3;
// an emote of these pages: a gesture of its author's (pose), and the show it starts (tick ten times a second, frame every frame, shot: the wide shot)
export const zmDef = (id, name, icon, o) => ({ id, name, icon, prem: true, stop: true, bpm: 600, T: ZM_T[id], span: ZM_T[id].dur, dur: o.map ? 3 : ZM_T[id].dur + 0.3, ...o,
  pose(r, b, t, e) { o.pose(r, t, e, ZM_T[id]); },
  beat(p, n, e) { if (!e || e.zm) return; e.zm = true; premDo(() => { if (EMW.on.get(p) === e) e.show = zmStart(this, p); }); } });


/* --- what the shows share to fill the sky and move the world --- */
const ONDE_W = 2.5, ZW_SEG = 128; // a wave's band: 2.5 m wide, 28 px of a 720 px picture from the walk's camera (27 m), still 3 px at 200 m; 128 sides, each under 8 m at a region's far edge (160 m)
export const ZC_ = (hex) => pC(hex);
// stars over a show's darkened sky: small points that blink, on a dome 520 m around its middle (inside the sky's own 760 m, past the mountains' rim)
function zmStars(s, n, life, x = s.area?.cx ?? 0, z = s.area?.cz ?? 0) { for (let j = 0; j < n; j++) { const a = Math.random() * 6.28, el = 0.16 + Math.random() * 1.25, r = 520 * Math.cos(el); fxPut(x + Math.cos(a) * r, s.at.y + Math.sin(el) * 520, z + Math.sin(a) * r, 0, 0, 0, j % 5 ? FX_WHITE : ZC_("#9fd0f0"), null, 0.9, life - 1.5, 0, 0, j % 9 ? FXG.dot : FXG.star, FXF.sky | FXF.hold | FXF.twinkle, 1, Math.random() * 1.5, 1, s); } }
// what a spark leaves along its way: n squares, each born where it passes, smaller and redder (worked out now, 85-emotes0-fx.js)
export function zmTrail(s, x, y, z, vx, vy, vz, fall, drag, life, n, c, c2, tx) { for (let i = 1; i <= n; i++) { const t = (life * i) / (n + 1), q = fxWhere(x, y, z, vx, vy, vz, fall, drag, t); fxPut(q[0], q[1], q[2], 0, -0.6, 0, c, c2, tx, 0.8, 1.2, 0, FXG.dot, FXF.sky | FXF.steps, 1, t, 1, s); } }
// someone hops (the ground moved under him): the premium page's own hop, for whoever stands free outdoors
function zmHop(s, q, amp) { if (!q.userData.limbs || !q.parent || !q.visible || q.userData.seat || roomAt(q.position) || (EMW.on.has(q) && !EMW.on.get(q).d.re)) return; if (q === player && (SIT.q || S.st || S.tp || !PH.ground)) return; PREM.hops.set(q, { t: 0, amp }); }
// a band of light that runs over the ground from a point, laid on the relief. o: speed (m/s), far (where it dies), hop (those it passes hop that high),
// sparks (points raised along its front, a second), hit(R, w): called at each frame with how far it has run
export function zmWave(s, x, z, color, o = {}) {
  const g = new T.BufferGeometry(), ix = []; for (let j = 0; j < ZW_SEG; j++) ix.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 1, j * 2 + 3, j * 2 + 2); g.setAttribute("position", new T.BufferAttribute(new Float32Array((ZW_SEG + 1) * 6), 3)); g.setIndex(ix);
  const m = new T.Mesh(g, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, fog: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); m.visible = false; m.frustumCulled = false; m.userData.own = true; m.raycast = () => {}; s.g.add(m);
  const w = { m, x, z, t0: s.t, col: pC(color), speed: o.speed ?? 40, far: o.far ?? 200, w: o.w ?? ONDE_W, hop: o.hop ?? 0, sparks: o.sparks ?? 0, hit: o.hit ?? null, R: 0, who: null, wp: 0, acc: 0, done: false };
  if (w.hop) w.who = [...visitors, ...walkers.values(), player].filter((q) => q !== s.by).map((q) => ({ q, d: Math.hypot(q.position.x - x, q.position.z - z) })).sort((a, b) => a.d - b.d);
  (s.waves ??= []).push(w); return w;
}
function zmWaveTick(s) {
  for (const w of s.waves) {
    if (w.done) continue; const R = (w.R = (s.t - w.t0) * w.speed), m = w.m; if (R > w.far + 10) { w.done = true; m.visible = false; continue; }
    m.visible = R > 0.5 && R <= w.far;
    if (m.visible) { const P = m.geometry.attributes.position.array, r0 = Math.max(0, R - w.w / 2), r1 = R + w.w / 2;
      for (let j = 0; j <= ZW_SEG; j++) { const a = (j / ZW_SEG) * 6.2832, c = Math.cos(a), n = Math.sin(a), y = zmGy(w.x + c * R, w.z + n * R) + 0.25, o = j * 6; P[o] = w.x + c * r0; P[o + 1] = y; P[o + 2] = w.z + n * r0; P[o + 3] = w.x + c * r1; P[o + 4] = y; P[o + 5] = w.z + n * r1; }
      m.geometry.attributes.position.needsUpdate = true; m.material.opacity = 0.85 * Math.min(1, (w.far - R) / 20); // it thins out over its last 20 m
      // its front: points that stand up from the ground along it
      for (w.acc += w.sparks * s.dt; w.acc >= 1; w.acc--) { const a = Math.random() * 6.28, x = w.x + Math.cos(a) * R, z = w.z + Math.sin(a) * R; fxPut(x, zmGy(x, z) + 0.4, z, 0, 3 + Math.random() * 5, 0, w.col, FX_WHITE, 0.3, 0.6 + Math.random() * 0.4, 0, 0, Math.random() < 0.3 ? FXG.star : FXG.dot, ZM_F, 1, 0, 2, s); }
    }
    if (w.who) for (; w.wp < w.who.length && w.who[w.wp].d <= R; w.wp++) zmHop(s, w.who[w.wp].q, w.hop);
    w.hit?.(R, w);
  }
}
// the windows and the lamps of a list of real lights (SRC, 82-lights.js) show lit for a while: a warm glint on each
function zmGlints(s, list, dur, wait = () => 0) { for (const { q, d } of list) fxPut(q.p.x, q.p.y, q.p.z, 0, 0, 0, q.col, null, 0.4, dur, 0, 0, FXG.gem, FXF.sky | FXF.hold | FXF.twinkle, 1, wait(d), 2, s); }
// the lowest and the highest ground of a region (for the camera's frame, 85-emotes5-zonecam.js)
function zmGround(s) { if (s.gy) return s.gy; let lo = 1e9, hi = -1e9; for (const c of s.area.cells) { const y = zmGy(c[0], c[1]); if (y < lo) lo = y; if (y > hi) hi = y; } return (s.gy = [lo, hi]); }

/* ---------- the four zone emotes: each a short show, a build-up, a peak, an ending ---------- */
const FEU_C = [["#ff4757", "#ffb061"], ["#6fd3ff", "#ffffff"], ["#f5d76e", "#fff1c9"], ["#3ddc84", "#b9ffd0"], ["#c4a0ff", "#ff9bd0"], ["#ffffff", "#f5d76e"]], FEU_FLY = 1.1, FEU_TOP = 78, FEU_R = 56; // the giant: 78 m up, 56 m wide (its sparks' speed over their drag)
// every shell of the Grand feu: [when it bursts, x, z, how high, colours, kind]. kind 0 a ball, 1 a ring with a heart, 2 a gold willow that weeps, 3 a strobe that
// crackles, 4 the giant. A line of balls across the region, a ring of rings over eight fountains, three tiers of willows, twenty-six of all kinds in three seconds,
// then the giant in the middle and a crown of six around it: 56 shells
function feuPlan(s, T_) {
  const A = s.area, q = [], R = A.r * 0.7, a0 = Math.random() * 6.28, c = Math.cos(a0), n = Math.sin(a0);
  for (let i = 0; i < 6; i++) q.push([T_.v1 + i * 0.4, A.cx + c * R * (i / 2.5 - 1), A.cz + n * R * (i / 2.5 - 1), 44 + i * 3, i % 6, 0]);
  for (let i = 0; i < 8; i++) q.push([T_.v2 + i * 0.3, A.cx + Math.cos(a0 + i * 0.785) * R * 0.8, A.cz + Math.sin(a0 + i * 0.785) * R * 0.8, 52, 1 + (i % 2), 1]);
  for (let i = 0; i < 9; i++) { const k = Math.floor(i / 3); q.push([T_.v3 + k + (i % 3) * 0.1, A.cx + Math.cos(a0 + (i % 3) * 2.09 + k) * R * 0.45, A.cz + Math.sin(a0 + (i % 3) * 2.09 + k) * R * 0.45, 38 + k * 15, 2, 2]); }
  for (let i = 0; i < 26; i++) { zmSpot(s); q.push([T_.fin + i * 0.11 + Math.random() * 0.06, ZS[0], ZS[1], 36 + Math.random() * 30, i % 6, [0, 3, 1, 0, 3][i % 5]]); }
  q.push([T_.big, A.cx, A.cz, FEU_TOP, 2, 4]); for (let i = 0; i < 6; i++) q.push([T_.big + 0.45 + i * 0.05, A.cx + Math.cos(a0 + i * 1.047) * R * 0.62, A.cz + Math.sin(a0 + i * 1.047) * R * 0.62, 50, 0, 3]);
  s.gerb = []; for (let i = 0; i < 8; i++) s.gerb.push([A.cx + Math.cos(a0 + i * 0.785) * R * 0.5, A.cz + Math.sin(a0 + i * 0.785) * R * 0.5]);
  return q.sort((a, b) => a[0] - b[0]);
}
function feuBurst(s, [, x, z, h, ci, kind], k) {
  const y = zmGy(x, z) + h, C = FEU_C[ci], c0 = pC(C[0]), c1 = pC(C[1]), giant = kind === 4, big = giant ? 2.4 : 1.5;
  fxPut(x, y, z, 0, 0, 0, FX_WHITE, c0, giant ? 3 : 1.2, 0.16, 0, 0, FXG.cross, FXF.sky | FXF.hold, 1, 0, 2, s);
  if (kind === 0 || giant) {
    const n = giant ? 420 : 96, sp = giant ? 84 : 42; // a shell opens 28 m wide: the raised camera stands some 280 m away, where the old 18 m was a thumbnail
    for (let j = 0; j < n; j++) { const u = 1 - (2 * (j + 0.5)) / n, r = Math.sqrt(1 - u * u), a = j * 2.39996, vx = Math.cos(a) * r * sp, vy = u * sp, vz = Math.sin(a) * r * sp, life = (giant ? 3 : 2) * (0.85 + (j % 3) * 0.1), odd = j % 2;
      fxSpark(x, y, z, vx, vy, vz, odd ? c1 : c0, odd ? c0 : c1, giant ? 1 : 0.8, life, 4, 1.5, FXG.star, ZM_F | (odd ? FXF.twinkle : 0), 1, 2, s, j % 2 === 0);
      if (giant && j % 3 === 0) zmTrail(s, x, y, z, vx, vy, vz, 4, 1.5, life * 0.6, 7, c1, FX_EMBER, 0.6); }
    if (giant) for (let j = 0; j < 90; j++) { const u = 1 - (2 * (j + 0.5)) / 90, r = Math.sqrt(1 - u * u), a = j * 2.39996; fxSpark(x, y, z, Math.cos(a) * r * 34, u * 34, Math.sin(a) * r * 34, ZC_("#ff4757"), ZC_("#ff8a94"), 0.8, 2.6, 3, 1.5, FXG.gem, ZM_F, 1, 2, s, true); } // its heart: ARCHIVE-9's red
  } else if (kind === 1) {
    const a0 = Math.random() * 6.28, tilt = 0.5 + Math.random() * 0.5, ct = Math.cos(tilt), st = Math.sin(tilt), ca = Math.cos(a0), sa = Math.sin(a0);
    for (let j = 0; j < 44; j++) { const a = (j / 44) * 6.2832, px = Math.cos(a) * 26, pz = Math.sin(a) * 26 * ct, py = Math.sin(a) * 26 * st; fxSpark(x, y, z, px * ca - pz * sa, py, px * sa + pz * ca, j % 2 ? c1 : c0, c0, 0.5, 2, 3, 1.5, FXG.star, ZM_F, 1, 2, s, j % 2 === 0); }
    for (let j = 0; j < 18; j++) { const u = 1 - (2 * (j + 0.5)) / 18, r = Math.sqrt(1 - u * u), a = j * 2.4; fxPut(x, y, z, Math.cos(a) * r * 9, u * 9, Math.sin(a) * r * 9, c1, c0, 0.5, 1.6, 3, 1.5, FXG.dot, ZM_F | FXF.twinkle, 1, 0, 2, s); }
  } else if (kind === 2) {
    for (let j = 0; j < 54; j++) { const u = 1 - (2 * (j + 0.5)) / 54, r = Math.sqrt(1 - u * u), a = j * 2.39996, vx = Math.cos(a) * r * 21, vy = u * 21 + 4, vz = Math.sin(a) * r * 21;
      fxSpark(x, y, z, vx, vy, vz, FX_GOLD, FX_GOLD2, 0.5, 3.3, 7, 0.9, FXG.star, ZM_F, 1, 2, s, true); zmTrail(s, x, y, z, vx, vy, vz, 7, 0.9, 3, 9, FX_GOLD, FX_EMBER, 0.45); }
  } else {
    for (let j = 0; j < 60; j++) { const u = 1 - (2 * (j + 0.5)) / 60, r = Math.sqrt(1 - u * u), a = j * 2.39996, k2 = 10 + (j % 4) * 4; fxSpark(x, y, z, Math.cos(a) * r * k2, u * k2, Math.sin(a) * r * k2, j % 3 ? FX_WHITE : c0, c0, 0.5, 1.3 + (j % 5) * 0.2, 2, 2.2, j % 2 ? FXG.glint : FXG.dot, FXF.sky | FXF.twinkle | FXF.hold, 1, 2, s, true); }
  }
  zmDisc(s, x, z, 24 * big, c0, 1.6); zmLit(s, k % 2, x, y, z, c0, 2400 * big, 150); zmGlow(s, 0.22 * big, C[0], x, z, 170);
  zs(s, giant ? "big" : ["boom1", "boom2", "boom3"][k % 3], x, z, giant ? 0.6 : 0.85 + Math.random() * 0.3); if (k % 4 === 0 || kind === 3 || giant) zs(s, "crackle", x, z, 1, 0.25);
  if (giant) { zs(s, "boom3", x, z, 0.6); zs(s, "sub", x, z); zs(s, "tail", x, z, 1, 0.3); zmShake(s, 0.6); zmFlash(s, 0.35, "#fff1c9"); }
}
export let ZONE_EM;
const ETO_C = ["#fff1c9", "#6fd3ff", "#ff9bd0"], ETO_FALL = 1.4, ETO_N = 240, ETO_UP = 95, ETO_DX = 34, ETO_DZ = 18, ETO_BIG = 1.5; // 240 stars in 9.5 s, some forty in the sky at once; a star: its last 1.4 s, from 95 m up its slanted way; the great one: 1.5 s from 300 m
const AUR_C = ["#3dffa8", "#6fd3ff", "#c4a0ff", "#3dffa8", "#b9ffd0"], AUR_H = 30, AUR_TOP = 46 + 18 + 3 + AUR_H * 1.8; // the highest curtain's base, its wave, and its height at the surge
const ONDE_C = ["#6fd3ff", "#f5d76e", "#ff4757"];

export function init() {
/* ---------- zone and map emotes: the wheel's third and fourth pages ---------- */
// A zone emote is a show as big as the region its author stands in (the part of it within ZM_REACH of him); a map emote (85-emotes4-map.js) is one for the
// whole kingdom. Both are SHOWS of the world, not of a figure: the author only makes a gesture, the show lives in ZM.shows with its own clock.
//   zone: once launched it runs to its end; a move key, a « poste », a door end the gesture only and give the camera back (28/12; premEnd below), R frames it again.
//   map: once launched it runs to its end for everyone, one at a time for the whole kingdom; its author gets a short wide shot (the finales' own
//        mechanism, cineStart: any key or click skips it and the show goes on), everyone else watches from where he stands.
// Both are launched outdoors only (zmRefuse says why not, in the bottom line). ONE way out: zmKill gives back the lights, the sky, the sounds, the
// villagers, the camera and every object. The sky's light goes through the premium page's own channels (PREM.deep, PREM.glow: premTick is the only
// one that calls globalLight, and lets go by itself); a map emote's night is the finales' FXSKY.
// Phases: ZM_T, sounds and levels: AUDIO.zm (72-audio.js).
// prod: relayed as { id, at, x, z }: a zone emote to the players of the region and, faint, to the others; a map emote to everyone (report, lot 32).
ZM_CAP = FX_N / 2; // m from its author: what a zone emote covers of his region. The castle's half-diagonal is 71 m, the town's about 90
ZM = { shows: new Set(), box: add(new T.Group()), map: null, msg: "", msgTo: -9, grid: null, freeze: hv("emofreeze") ? +hv("emofreeze") : null };
ZM_HALO = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

/* --- what flies: the drawn points of 85-emotes0-fx.js, as light added to the sky (FXF.sky: not seen from under a roof). A texel of a show's point is
   0.3 to 2 m: a star of three texels is 5 to 20 px from the raised camera (150 to 300 m, 1200 px high), and never under 2 px a texel from further --- */
ZM_F = FXF.sky | FXF.hot | FXF.dot;
for (const d of ZM_RE) AUDIO.emotes[d.id] = [];
_emoPlay3 = emoPlay;
set_emoPlay((p, id, o = {}) => {
  const d = ZONE_EM.find((x) => x.id === id) ?? MAP_EM.find((x) => x.id === id), no = d && zmRefuse(p, d);
  if (no) { if (p === player) { ZM.msg = no; ZM.msgTo = nowS() + 4; snd("known_tick", null, 0.3); } return null; }
  if (d) for (const s of [...ZM.shows]) if (s.by === p && !s.d.map) zmKill(s, true); // his new show takes the place of the one before
  return _emoPlay3(p, id, o);
});
// 28/12 (Léo: moving must not cancel it): once launched, a zone show runs to its end like a map show. Its author walks, jumps, sits, goes in, opens a
// panel, plays another gesture: only the gesture stops. What ends it early: another show of his (one at a time each), the page hidden, his leaving,
// a finale. #emoend: it goes with the gesture, as before, to compare
_premEnd3 = premEnd;
ZM_OLD = HASH.includes("emoend");
set_premEnd((e) => { _premEnd3(e); if (ZM_OLD && e.show && !e.d.map) zmKill(e.show, e.show.t < e.d.span - 0.2); });
document.addEventListener("visibilitychange", () => { if (document.hidden) for (const s of [...ZM.shows]) zmKill(s, true); });
_premTick3 = premTick;
set_premTick((dt) => { zmTick(dt); zmDome(dt); _premTick3(dt); });
ZONE_EM = [
  // a drum roll and the first comets; a line of balls, a ring of rings over eight fountains, three tiers of weeping willows; the barrage; the giant with
  // ARCHIVE-9's red at its heart and its crown; then gold that rains on the whole region while the crowd cheers
  zmDef("feu", "Grand feu", ["..#.....#..", "#...#.#...#", "..#.#.#.#..", "....###....", "#.#######.#", "....###....", "..#.#.#.#..", "#...#.#...#", "..#..#..#..", ".....#.....", ".....#....."], {
    vol(s) { const A = s.area, g = zmGround(s); return { x: A.cx, z: A.cz, r: A.r * 0.7 + 30, y0: g[0], y1: g[1] + FEU_TOP + FEU_R + 4, pitch: 0.1 }; },
    pose(r, t, e, T_) { const k = eEase(t / 0.5) * (1 - eEase(pK(t, T_.dur - 0.8, T_.dur))); let hit = 0; for (const c of [T_.v1, T_.v2, T_.v3, T_.fin, T_.big]) hit = Math.max(hit, Math.exp(-Math.abs(t - c + FEU_FLY) * 3));
      r.lamp.rotation.x = -2.9 * k; r.arm.rotation.z = (-0.5 - 2.1 * hit) * k; r.torso.rotation.x = -0.2 * k; r.head.rotation.x = -0.55 * k; r.rig.position.y = 0.25 * hit * k; r.flare = 0.5 * k + 0.5 * hit; },
    tick(s, i, t, T_) {
      const A = s.area;
      if (i === 0) { s.q = feuPlan(s, T_); s.qi = s.bi = 0; zmDiscs(s, 40); zmLights(s, 2); s.ld = 2.2; zmFolk(s, "ciel", T_.big + 0.5); zs(s, "roll", A.cx, A.cz); zmStars(s, 160, T_.dur); }
      // each shell goes up as a comet, from a flash and a kick of dust on the ground
      for (; s.qi < s.q.length && s.q[s.qi][0] - FEU_FLY <= t; s.qi++) { const [, x, z, h, ci, kind] = s.q[s.qi], y = zmGy(x, z);
        fxComet(x, y + 1, z, x, y + h, z, FEU_FLY, FX_GOLD, kind === 4 ? 0.8 : 0.45, { fl: FXF.sky, add: 1, min: 2, own: s, rate: 20, wide: 1.6 }); fxDust(x, y + 0.3, z, 8, 5, FX_GOLD, FX_EMBER, 0.3, { fl: FXF.sky, add: 1, min: 2, own: s }); zmDisc(s, x, z, 6, FX_GOLD, 0.5, y);
        if (s.qi % 3 === 0 || kind === 4) zs(s, "launch", x, z, kind === 4 ? 0.6 : 0.9 + Math.random() * 0.3); }
      for (; s.bi < s.q.length && s.q[s.bi][0] <= t; s.bi++) { feuBurst(s, s.q[s.bi], s.bi); if (s.bi === 0) fxBirds(A.cx, A.cz, A.r, 40, s); }
      // eight fountains under the ring of rings: gold thrown 20 m up, that blinks as it falls back
      if (t >= T_.v2 - 0.4 && t < T_.v3 - 0.6) for (const [x, z] of s.gerb) { const y = zmGy(x, z); for (let j = 0; j < 9; j++) fxPut(x, y + 0.5, z, fxRnd(3.5), 17 + Math.random() * 6, fxRnd(3.5), j % 3 ? FX_GOLD : FX_WHITE, FX_EMBER, 0.35, 1.5 + Math.random() * 0.5, 13, 0.2, j % 2 ? FXG.dot : FXG.star, ZM_F | FXF.twinkle, 1, 0, 2, s); if (i % 5 === 0) zmDisc(s, x, z, 9, FX_GOLD, 0.7, y); }
      if (i === T10(T_.v2 - 0.4)) zs(s, "crackle", A.cx, A.cz, 0.8);
      if (i === T10(T_.fin)) zs(s, "barrage", A.cx, A.cz);
      if (i === T10(T_.big - 3)) zs(s, "rise", A.cx, A.cz);
      // after the giant: gold rains on the whole region
      if (t >= T_.big + 0.9 && t < T_.dur - 1.6) for (let j = 0; j < 120; j++) { zmSpot(s); fxPut(ZS[0], zmGy(ZS[0], ZS[1]) + 38 + Math.random() * 34, ZS[1], fxRnd(1.5), -7, fxRnd(1.5), j % 4 ? FX_GOLD : FX_WHITE, FX_GOLD2, 0.4, 2.4, 1.5, 0.3, j % 5 ? FXG.dot : FXG.star, FXF.sky | FXF.twinkle, 1, 0, 2, s); }
      if (i === T10(T_.big) + 8) { zs(s, "cheer", A.cx, A.cz); zmFolk(s, "bravo", 2.4); }
    },
    frame(s, t, dt, T_) { zmDeep(s, 0.7 * eEase(t / 1) * (1 - eEase(pK(t, T_.dur - 1.5, T_.dur))), "#1c2452"); } }),
  // the wind, the stars come out; five curtains unroll across the region, their rays running; at the full they surge, pillars of light go up to them from the
  // ground and a ring of green runs over the land; light snows from them; then they lift away
  zmDef("aurore", "Aurore", ["...........", ".#..#..#..#", ".#..#.##.##", "##.##.##.##", "##.##.#####", "#####.#####", "###########", ".####.####.", "..##...##..", "...........", "###########"], {
    vol(s) { const A = s.area, g = zmGround(s); return { x: A.cx, z: A.cz, r: A.r, y0: g[0], y1: s.at.y + AUR_TOP + 4, pitch: 0.1 }; },
    pose(r, t, e, T_) { const k = eEase(pK(t, 0.2, T_.full)) * (1 - eEase(pK(t, T_.fade, T_.dur))), w = Math.sin(t * 0.9); r.arm.rotation.z = (-1.9 + 0.25 * w) * k; r.lamp.rotation.z = (1.9 + 0.25 * w) * k; r.torso.rotation.x = -0.2 * k; r.head.rotation.x = -0.6 * k; r.head.rotation.y = w * 0.3 * k; r.rig.rotation.z = w * 0.05 * k; r.flare = 0.5 * k; },
    tick(s, i, t, T_) {
      const A = s.area;
      if (i === 0) {
        const a = Math.random() * 3.14, SEG = 64; s.ax = Math.cos(a); s.az = Math.sin(a); s.rib = []; zmDiscs(s, 48); zmLights(s, 1); s.ld = 0; zmFolk(s, "ciel", T_.fade); zmStars(s, 320, T_.dur); zs(s, "wind", A.cx, A.cz);
        for (let k = 0; k < 5; k++) {
          const g = new T.PlaneGeometry(1, 1, SEG, 1), f = new Float32Array(SEG + 1); for (let j = 0; j <= SEG; j++) f[j] = Math.random(); g.setAttribute("color", new T.BufferAttribute(new Float32Array((SEG + 1) * 6), 3));
          const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide })); m.frustumCulled = false; m.userData.own = true; m.raycast = () => {}; s.g.add(m);
          s.rib.push({ m, f, c0: pC(AUR_C[k]), c1: pC("#7a3cff"), off: (k - 2) * A.r * 0.34, y: 46 + (k % 3) * 9, h: AUR_H - (k % 3) * 4, ph: k * 2.1, SEG });
        }
      }
      if (i === T10(T_.rise)) zs(s, "choir", A.cx, A.cz);
      // the full: the curtains surge, ten pillars of light go up to them, a ring of green runs over the land and those it passes hop
      if (i === T10(T_.full)) { zs(s, "bells", A.cx, A.cz, 0.75); zs(s, "chord", A.cx, A.cz); zmFlash(s, 0.2, "#3dffa8"); zmWave(s, A.cx, A.cz, "#3dffa8", { speed: 45, far: A.r, hop: 0.25, sparks: 260 });
        for (let p = 0; p < 10; p++) { zmSpot(s); const y = zmGy(ZS[0], ZS[1]); zmDisc(s, ZS[0], ZS[1], 14, pC(AUR_C[p % 3]), 2.4, y); for (let j = 0; j < 44; j++) fxPut(ZS[0] + fxRnd(1.2), y + Math.random() * 4, ZS[1] + fxRnd(1.2), 0, 26 + Math.random() * 14, 0, pC(AUR_C[p % 3]), FX_WHITE, 0.45, 1.5, 0, 0.5, j % 3 ? FXG.bar : FXG.star, ZM_F, 1, Math.random() * 0.7, 2, s); } }
      if (t > T_.rise + 1 && t < T_.fade + 0.5) {
        if (i % 3 === 0) { zmSpot(s); zmDisc(s, ZS[0], ZS[1], 12 + Math.random() * 8, pC(AUR_C[i % 3]), 3.2); }
        if (i % 13 === 0) { zmSpot(s); zs(s, "chime", ZS[0], ZS[1], ZM_SCALE[(i * 7) % 6] * 0.5); }
        // light snows from the curtains over the whole region
        for (let j = 0; j < 34; j++) { zmSpot(s); fxPut(ZS[0], s.at.y + 40 + Math.random() * 14, ZS[1], fxRnd(1), -5.5, fxRnd(1), pC(AUR_C[j % 3]), FX_WHITE, 0.35, 4.2, 0, 0.1, j % 6 ? FXG.dot : FXG.star, FXF.sky | FXF.twinkle | FXF.hold, 1, 0, 2, s); }
      }
      if (i === T10(T_.fade)) { zs(s, "bells", A.cx, A.cz, 0.5); zmFolk(s, "bravo", 2.2); }
    },
    frame(s, t, dt, T_) {
      const A = s.area, on = eEase(pK(t, T_.rise, T_.full)) * (1 - eEase(pK(t, T_.fade, T_.dur - 0.3))), un = eEase(pK(t, T_.rise - 0.5, T_.full + 1)), len = A.r * 2.1, surge = 1 + (t >= T_.full ? 0.8 * Math.exp(-(t - T_.full) * 0.9) : 0), lift = 46 * pIn(pK(t, T_.fade, T_.dur));
      for (const R of s.rib) {
        const P = R.m.geometry.attributes.position.array, C = R.m.geometry.attributes.color.array, N = R.SEG + 1;
        for (let j = 0; j < N; j++) {
          const u = Math.min(j / R.SEG, un), al = (u - 0.5) * len, lat = R.off + Math.sin(u * 5 + t * 0.5 + R.ph) * A.r * 0.14 + Math.sin(u * 13 - t * 0.8 + R.ph) * A.r * 0.04, x = A.cx + s.ax * al - s.az * lat, z = A.cz + s.az * al + s.ax * lat, y = s.at.y + R.y + lift + Math.sin(u * 9 + t * 0.7 + R.ph) * 3, b = (N + j) * 3;
          P[j * 3] = x; P[j * 3 + 1] = y + R.h * surge; P[j * 3 + 2] = z; P[b] = x; P[b + 1] = y; P[b + 2] = z;
          // the rays: each column's light in four steps, running along the curtain; the top row fades into the sky, the bottom row burns
          const ray = (Math.ceil((0.5 + 0.5 * Math.sin(j * 0.7 + t * 1.6 + R.ph)) * (0.55 + 0.45 * R.f[j]) * 4) / 4) * Math.min(1.25, surge), o = j * 3; /* five curtains seen end-on add up: over these the band they share went plain white */
          C[o] = R.c1.r * 0.14 * ray; C[o + 1] = R.c1.g * 0.14 * ray; C[o + 2] = R.c1.b * 0.14 * ray; C[b] = R.c0.r * ray; C[b + 1] = R.c0.g * ray; C[b + 2] = R.c0.b * ray;
        }
        R.m.geometry.attributes.position.needsUpdate = true; R.m.geometry.attributes.color.needsUpdate = true; R.m.material.opacity = 0.55 * on * (0.85 + 0.15 * Math.sin(t * 2.3 + R.ph));
        // where a curtain unrolls, sparks fall from its edge
        if (un > 0.02 && un < 0.98) { const al = (un - 0.5) * len, x = A.cx + s.ax * al - s.az * R.off, z = A.cz + s.az * al + s.ax * R.off; for (let j = 0; j < 2; j++) fxPut(x + fxRnd(3), s.at.y + R.y + Math.random() * R.h, z + fxRnd(3), fxRnd(4), -6, fxRnd(4), R.c0, FX_WHITE, 0.45, 1.2, 4, 0.5, FXG.star, ZM_F | FXF.twinkle, 1, 0, 2, s); }
      }
      zmDeep(s, 0.7 * Math.max(on, eEase(t / 1) * (1 - eEase(pK(t, T_.fade, T_.dur - 0.3)))), "#1f8a6a"); zmLit(s, 0, A.cx, s.at.y + 16, A.cz, pC("#3dffa8"), 420 * on * (0.75 + 0.25 * Math.sin(t * 1.7)) * surge, 90);
    } }),
  // far streaks first; then ninety stars fall on the region, faster and faster, each landing on a note and leaving a shard that glows; then the great one comes
  // down in its middle: a ring of gold runs over the land, a ring of eight lands around its author, and the dust of every star rises back to the sky
  zmDef("etoiles", "Pluie d'étoiles", ["........#..", ".......#...", "..#...#....", ".#...###...", "#...#####..", "....#####..", ".....###..#", "..#......#.", ".#......#..", "#......###.", ".......###."], {
    vol(s) { const A = s.area, g = zmGround(s); return { x: A.cx + 12, z: A.cz + 6, r: A.r + 14, y0: g[0], y1: g[1] + ETO_UP + 4, pitch: 0.14 }; },
    pose(r, t, e, T_) { const k = eEase(t / 0.6) * (1 - eEase(pK(t, T_.dur - 1, T_.dur))), hit = Math.exp(-Math.abs(t - T_.ring) * 4); r.lamp.rotation.x = -3 * k; r.torso.rotation.x = -0.2 * k; r.head.rotation.x = -0.6 * k; r.arm.rotation.z = (-0.6 + 0.2 * Math.sin(t * 1.5) - 1.8 * hit) * k; r.rig.position.y = 0.3 * hit; r.flare = k * (0.6 + 0.3 * Math.sin(t * 5)); },
    tick(s, i, t, T_) {
      const A = s.area;
      if (i === 0) {
        const N = ETO_N, M = 8; s.sn = N + M; s.st = new Float32Array(s.sn * 4); s.si = s.sc = 0; s.note = -9; zmDiscs(s, 64); zmLights(s, 2); s.ld = 1.2; zmFolk(s, "ciel", T_.ring + 0.6); zmStars(s, 260, T_.dur); zs(s, "wind", A.cx, A.cz);
        // ever closer together: the k-th at (k / N) ^ 0.6 of the way
        for (let k = 0; k < N; k++) { zmSpot(s); s.st.set([T_.first + (T_.last - T_.first) * (k / (N - 1)) ** 0.6, ZS[0], ZS[1], k % 3], k * 4); }
        for (let k = 0; k < M; k++) s.st.set([T_.ring + k * 0.03, s.at.x + Math.cos(k * 0.785) * 9, s.at.z + Math.sin(k * 0.785) * 9, k % 3], (N + k) * 4);
      }
      // far over the region, small streaks cross the sky all along
      if (t < T_.ring && i % 2 === 0) { const a = Math.random() * 6.28, r = 180 + Math.random() * 220, x = A.cx + Math.cos(a) * r, z = A.cz + Math.sin(a) * r, y = s.at.y + 130 + Math.random() * 120; fxComet(x + 40, y + 34, z + 21, x, y, z, 0.5, FX_WHITE, 0.9, { fl: FXF.sky, add: 1, min: 1, own: s, rate: 16, tail: 0.3, g: FXG.dot, c2: ZC_("#4aa3ff") }); }
      // each star: let go ETO_FALL before it lands, a head and its trail down its slanted way
      for (; s.sc < s.sn && s.st[s.sc * 4] - ETO_FALL <= t; s.sc++) { const j = s.sc * 4, x = s.st[j + 1], z = s.st[j + 2], y = groundAt(x, z); fxComet(x + ETO_DX, y + ETO_UP, z + ETO_DZ, x, y, z, ETO_FALL, pC(ETO_C[s.st[j + 3]]), 1.1, { fl: FXF.sky, add: 1, min: 2, own: s, rate: 30, tail: 1, g: FXG.gem, c2: ZC_("#4a3a8a") }); }
      for (; s.si < s.sn && s.st[s.si * 4] <= t; s.si++) {
        const j = s.si * 4, x = s.st[j + 1], z = s.st[j + 2], y = groundAt(x, z), c = pC(ETO_C[s.st[j + 3]]), last = s.si >= ETO_N;
        zmDisc(s, x, z, 7, c, last ? 3 : 4, y); fxPut(x, y + 0.8, z, 0, 0.2, 0, c, FX_WHITE, 0.4, last ? 3 : 4.5, 0, 0, FXG.gem, FXF.sky | FXF.hold | FXF.twinkle, 1, 0, 2, s); // the shard it leaves
        fxRing(x, y + 0.4, z, 12, c, FX_WHITE, 9, 0.3, 0.7, { fl: FXF.sky, add: 1, min: 2, own: s, vy: 1.5 }); for (let k = 0; k < 12; k++) fxPut(x, y + 0.4, z, fxRnd(4), 5 + Math.random() * 7, fxRnd(4), c, FX_WHITE, 0.3, 0.9, 13, 0, k % 2 ? FXG.star : FXG.dot, ZM_F, 1, 0, 2, s);
        zmLit(s, s.si % 2, x, y + 2.5, z, c, 110, 32); zmGlow(s, 0.1, ETO_C[s.st[j + 3]], x, z, 30);
        if (s.t - s.note > 0.09) { s.note = s.t; zs(s, "chime", x, z, ZM_SCALE[(s.si * 5) % 6] * (s.si % 2 ? 1 : 0.5)); } // eleven notes a second at most
      }
      // the great one: let go 1.5 s before, from 300 m up, into the region's middle
      if (i === T10(T_.ring - 3)) zs(s, "rise", A.cx, A.cz);
      if (i === T10(T_.ring - ETO_BIG)) { const y = zmGy(A.cx, A.cz); fxComet(A.cx + ETO_DX * 3.2, y + ETO_UP * 3.2, A.cz + ETO_DZ * 3.2, A.cx, y, A.cz, ETO_BIG, FX_WHITE, 2, { fl: FXF.sky, add: 1, min: 2, own: s, rate: 60, tail: 1.1, wide: 1.6, g: FXG.gem, c2: ZC_("#ff9bd0") }); zs(s, "launch", A.cx, A.cz, 0.5); }
      if (i === T10(T_.ring)) {
        const y = zmGy(A.cx, A.cz), gold = pC("#fff1c9"); zs(s, "harp", s.at.x, s.at.z); zs(s, "bells", s.at.x, s.at.z); zs(s, "boom", A.cx, A.cz, 0.7); zs(s, "sub", A.cx, A.cz); zs(s, "tail", A.cx, A.cz, 1, 0.2);
        zmFlash(s, 0.45, "#fff1c9"); zmShake(s, 0.7); zmGlow(s, 0.5, "#fff1c9"); zmDisc(s, A.cx, A.cz, 60, gold, 3, y); zmLit(s, 1, A.cx, y + 14, A.cz, gold, 9000, 220); fxBirds(A.cx, A.cz, A.r, 40, s);
        zmWave(s, A.cx, A.cz, "#fff1c9", { speed: 70, far: A.r + 20, hop: 0.45, sparks: 420 });
        // a crown of light thrown 60 m up from where it lands
        for (let k = 0; k < 280; k++) { const a = Math.random() * 6.28, sp = 8 + Math.random() * 20, c = pC(ETO_C[k % 3]); fxSpark(A.cx, y + 1, A.cz, Math.cos(a) * sp, 26 + Math.random() * 30, Math.sin(a) * sp, c, FX_WHITE, 0.6, 2.2 + Math.random(), 18, 0.3, k % 2 ? FXG.star : FXG.gem, ZM_F | (k % 2 ? FXF.twinkle : 0), 1, 2, s, k % 3 === 0); }
      }
      // the ending: the dust of every star goes back up
      if (t > T_.ring + 0.6 && t < T_.dur - 1.6) for (let k = 0; k < 30; k++) { const j = Math.floor(Math.random() * s.sn) * 4, x = s.st[j + 1], z = s.st[j + 2]; fxPut(x + fxRnd(2), groundAt(x, z) + 0.5, z + fxRnd(2), fxRnd(0.6), 7 + Math.random() * 7, fxRnd(0.6), pC(ETO_C[s.st[j + 3]]), FX_WHITE, 0.35, 2.2, -2, 0.2, k % 4 ? FXG.dot : FXG.star, FXF.sky | FXF.twinkle | FXF.hold, 1, 0, 2, s); }
      if (i === T10(T_.ring) + 8) { zs(s, "cheer", A.cx, A.cz); zmFolk(s, "bravo", 2.2); }
    },
    frame(s, t, dt, T_) { zmDeep(s, 0.72 * eEase(t / 1) * (1 - eEase(pK(t, T_.dur - 2, T_.dur))), "#1a2260"); } }),
  // light is drawn in from all around to its author; he strikes the ground: three rings run over the region, blue, gold, then ARCHIVE-9's red. Each lamp, torch, fire
  // and lit room they cross flares up on a note, each villager hops and cheers; where a ring reaches the region's edge it breaks into a crown; then every lamp answers at once
  zmDef("onde", "Onde", ["...........", "...#####...", "..#.....#..", ".#..###..#.", "#..#...#..#", "#.#..#..#.#", "#..#...#..#", ".#..###..#.", "..#.....#..", "...#####...", "..........."], {
    vol(s) { const g = zmGround(s); return { x: s.at.x, z: s.at.z, r: s.far ?? 90, y0: g[0], y1: g[1] + 30, pitch: 0.55 }; },
    pose(r, t, e, T_) { const up = eEase(pK(t, 0.1, T_.go - 0.15)) * (1 - pK(t, T_.go, T_.go + 0.12)), open = eEase(pK(t, T_.go, T_.go + 0.2)) * (1 - eEase(pK(t, T_.dur - 1, T_.dur))); let b2 = 0; for (const c of [T_.again, T_.third]) b2 = Math.max(b2, Math.exp(-Math.abs(t - c) * 5));
      r.arm.rotation.x = r.lamp.rotation.x = -2.9 * Math.max(up, b2 * 0.9); r.torso.rotation.x = -0.2 * open + 0.5 * b2; r.head.rotation.x = -0.5 * up + 0.3 * b2; r.arm.rotation.z = -1.5 * open * (1 - b2); r.lamp.rotation.z = 1.5 * open * (1 - b2); pSq(r, 1 - 0.2 * (t < T_.go ? up * 0.5 : Math.exp(-(t - T_.go) * 6)) - 0.14 * b2); r.flare = 0.4 * open + up; },
    tick(s, i, t, T_) {
      const A = s.area, at = s.at, y0 = at.y;
      if (i === 0) {
        // the region's real lamps (82-lights.js): what burns outdoors, and the lamp of each room; none at all in an empty meadow, and the rings still run
        s.lamps = SRC.filter((q) => (!q.b || q.room) && q.p.y > -1 && Math.hypot(q.p.x - A.cx, q.p.z - A.cz) < A.r).map((q) => ({ q, d: Math.hypot(q.p.x - at.x, q.p.z - at.z) })).sort((a, b) => a.d - b.d);
        s.who = [...visitors, ...walkers.values()].filter((q) => q !== s.by && zmIn(s, q)).map((q) => ({ q, d: Math.hypot(q.position.x - at.x, q.position.z - at.z) })).sort((a, b) => a.d - b.d);
        s.far = Math.max(30, ...A.cells.map((c) => Math.hypot(c[0] - at.x, c[1] - at.z))) + 8; s.note = -9; s.ph.lamps = s.lamps.length; zmDiscs(s, 96); zmLights(s, 3); s.ld = 2.5; zs(s, "rise", at.x, at.z, 3.4);
      }
      // the build-up: light drawn in to him along the ground, faster and faster
      if (t < T_.go - 0.1) for (let j = 0; j < 14; j++) { const a = Math.random() * 6.28, r = 5 + Math.random() * 9, fly = 0.35 + 0.3 * Math.random(), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r; fxPut(x, zmGy(x, z) + 0.3, z, (-Math.cos(a) * r) / fly, 1.6 / fly, (-Math.sin(a) * r) / fly, pC(ONDE_C[j % 3]), FX_WHITE, 0.22, fly, 0, 0, j % 3 ? FXG.dot : FXG.star, ZM_F, 1, 0, 2, s); }
      [T_.go, T_.again, T_.third].forEach((c, k) => {
        if (i !== T10(c)) return; const C = ONDE_C[k], col = pC(C), lp = [0], wp = [0];
        zs(s, "go", at.x, at.z, [0.8, 1, 1.25][k]); if (k) zs(s, "swell", at.x, at.z); if (k === 2) { zs(s, "sub", at.x, at.z); zs(s, "chord", at.x, at.z); zmFlash(s, 0.3, C); }
        zmShake(s, 0.5 + 0.15 * k); zmGlow(s, 0.3, C, at.x, at.z, 40); fxDust(at.x, y0 + 0.2, at.z, 30, 9, col, FX_WHITE, 0.25, { fl: FXF.sky, add: 1, min: 2, own: s }); if (!k) fxBirds(at.x, at.z, 60, 30, s);
        // a pillar where he stands
        for (let j = 0; j < 40 + 30 * k; j++) fxPut(at.x + fxRnd(0.8), y0 + Math.random() * 2, at.z + fxRnd(0.8), 0, 14 + Math.random() * 16, 0, col, FX_WHITE, 0.3, 1.1, 6, 0.6, j % 3 ? FXG.bar : FXG.star, ZM_F, 1, Math.random() * 0.2, 2, s);
        zmWave(s, at.x, at.z, C, { speed: s.far / T_.run, far: s.far, w: 4 + 1.5 * k, hop: 0.3 + 0.1 * k, sparks: 500 + 250 * k, hit(R, w) {
          for (; lp[0] < s.lamps.length && s.lamps[lp[0]].d <= R; lp[0]++) {
            const n = lp[0], q = s.lamps[n].q, p = q.p; zmDisc(s, p.x, p.z, 9, k ? col : q.col, 1.8); fxPut(p.x, p.y, p.z, 0, 0, 0, q.col, FX_WHITE, 0.5, 0.9, 0, 0, FXG.cross, FXF.sky | FXF.hot, 1, 0, 2, s);
            for (let j = 0; j < 10; j++) fxPut(p.x, p.y, p.z, fxRnd(3), 4 + Math.random() * 5, fxRnd(3), j % 2 ? col : q.col, FX_WHITE, 0.25, 1, 8, 0, j % 2 ? FXG.star : FXG.dot, ZM_F, 1, 0, 2, s);
            zmLit(s, n % 3, p.x, p.y, p.z, q.col, q.i * 5, q.d * 1.6);
            if (s.t - s.note > 0.1) { s.note = s.t; zs(s, "chime", p.x, p.z, ZM_SCALE[n % 6] * [0.75, 1, 1.5][k]); } // ten notes a second at most: a street's lamps are a run of notes, not a cluster
          }
          for (; wp[0] < s.who.length && s.who[wp[0]].d <= R; wp[0]++) { const q = s.who[wp[0]].q; if (zmReact(s, q, "bravo", 1.3)) zmDisc(s, q.position.x, q.position.z, 4, col, 1.2, q.position.y); }
          if (Math.abs(Math.hypot(ear.x - at.x, ear.z - at.z) - R) < 4) zmGlow(s, 0.3, C);
          // at the region's edge it breaks: a crown thrown up all along it
          if (R >= s.far - 1 && !w.broke) { w.broke = true; for (let j = 0; j < 220; j++) { const a = (j / 220) * 6.2832, x = at.x + Math.cos(a) * s.far, z = at.z + Math.sin(a) * s.far; fxSpark(x, zmGy(x, z) + 0.5, z, Math.cos(a) * 3, 12 + Math.random() * 14, Math.sin(a) * 3, col, FX_WHITE, 0.4, 1.4 + Math.random() * 0.6, 12, 0.3, j % 2 ? FXG.star : FXG.dot, ZM_F | (j % 2 ? 0 : FXF.twinkle), 1, 2, s, j % 4 === 0); } }
        } });
      });
      if (i === T10(T_.go + T_.run * 0.45)) zs(s, "cheer", A.cx, A.cz);
      // the ending: every lamp of the region answers at once
      if (i === T10(T_.third + T_.run + 0.3)) { zs(s, "bell", at.x, at.z); zmGlints(s, s.lamps, 1.6); for (const { q } of s.lamps) zmDisc(s, q.p.x, q.p.z, 8, q.col, 1.6); }
    },
    frame(s, t, dt, T_) { zmDeep(s, 0.5 * eEase(pK(t, 0.2, T_.go)) * (1 - eEase(pK(t, T_.dur - 2, T_.dur))), "#22305c"); } }),
];
for (const d of ZONE_EM) AUDIO.emotes[d.id] = [];
}
