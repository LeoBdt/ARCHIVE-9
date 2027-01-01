import { SEW, inSewers } from "../world/sewers-hook.js";
import { musicFile } from "./files.js";
import { DBG } from "../engine/boot.js";
import { HASH, S } from "../engine/three-setup.js";
import { AC, BUF, BUS, CUE_WAIT, audioOn, roomAt, snd } from "./sound.js";
import { inWater } from "../world/land.js";
import { fires, pass } from "../world/castle.js";
import { FALL } from "../world/surroundings.js";
import { player } from "../actors/people.js";
import { WXS } from "../world/weather.js";
import { FOLLOW } from "../camera/views.js";
import { OPT } from "../ui/options.js";
import { WXA, wxBeds, wxHush, wxIn, wxMusic } from "./weather-audio.js";
import { landHears } from "../world/more-hook.js";
import { WHERE, locate } from "../world/places.js";

/* ---------- sound design: every level and every rule of the music, the ambience and the cues, in one table ---------- */
// Levels are in dB at the ear. `mean` is each sample's measured mean level (ffmpeg volumedetect): two samples given the same level sound as loud as each other.
// The clocks shared by a look and its sound, in seconds from the start: when a seal lands (a land's, a place's), a secret's beats, the welcome's stamp
const SEAL_T = { zone: 0.62, sub: 0.3 };
export const SECRET_T = { burst: 0.9, count: 2, fly: 6.2, land: 6.9, end: 7.6 };
export const WELCOME_T = { stamp: 0.5, end: 6.4, back: 4.6 }; // back: who comes back has read it before (Léo, 28/12: 1.8 s less)
// the premium emotes (85-emotes2-premium.js): the phases of each, in tenths of a second (their effects are fired ten times a second)
export const PREM_T = {
  bal: { drop: 1.2, beat: 2, end: 9.7, dur: 10.7 }, // sixteen beats at 124: 7.74 s of dance
  geant: { grow: 0.6, big: 2.4, s1: 3.4, s2: 4.6, roar: 5.4, shrink: 8, pop: 8.6, dur: 9.6 }, baleine: { dim: 0.4, come: 1.6, sing: 4.4, gone: 9.6, dur: 11 },
  orgue: { rise: 0.4, chords: [2, 3.4, 4.8, 6.2], fin: 7.6, down: 10, dur: 11 }, temps: { stop: 1.6, snap: 7.8, dur: 9.2 },
  bouquet: { shots: [0.5, 1.1, 1.7], fly: 0.7, go: 2.5, top: 3.3, down: 3.7, land: 4.5, dur: 5.6 },
  trou: { open: 0.5, pull: 1.4, eat: 4.6, gone: 5.2, out: 5.8, land: 6.8, dur: 8 }, nuee: { burst: 1, shape: 3.6, blink: 5.2, back: 6.6, form: 7.6, dur: 8.8 },
};
// the zone and map emotes (85-emotes3-zone.js, 85-emotes4-map.js): the phases of each, in seconds. dur: the whole show; shot: the map emotes' wide shot, from..to
export const ZM_T = {
  feu: { v1: 1.2, v2: 5, v3: 8.8, fin: 12.4, big: 15.4, dur: 21 }, aurore: { rise: 1, full: 4.5, fade: 12, dur: 15 },
  etoiles: { first: 1, last: 10.5, ring: 11.8, dur: 15 }, onde: { go: 0.9, again: 2.5, third: 4.1, run: 4.5, dur: 9 }, // three rings, 1.6 s apart; the last reaches the edge 0.4 s before the end
  eclipse: { bite: 3, total: 10, wave: 11.5, out: 18, light: 24, dur: 28, shot: [2.6, 15.5] },
  colosse: { rise: 3, up: 9, sweep: 11, sweepEnd: 19, melt: 20, rain: 21, end: 27, dur: 30, shot: [3.2, 13.5] },
  dragon: { come: 2, lap: 4.5, fire: [8, 14, 20], away: 26, dur: 31, shot: [4.5, 12.5] },
};
export let AUDIO;
const WHEN = { any: () => true, night: () => S.isNight, pass: () => !!pass.step };
export const gainFor = (name, db) => 10 ** ((db - (AUDIO.mean[name] ?? -20)) / 20), dbGain = (db) => 10 ** (db / 20);
export const nowS = () => performance.now() / 1000, drawIn = ([a, b]) => a + Math.random() * (b - a);

/* --- where you are, for the sound --- */
// the ear: where the camera's subject is. Following something, you hear its place (its beds, its accents, its music rule), not the one you left your body in
export function earAt() { return S.follow ? FOLLOW.pos : player.position; }
// the land and the place of the ear: yours are settled by zoneTick (WHERE); a followed thing's are read where it is
const EARW = { at: 0, x: 1e9, z: 0, r: null };
function earWhere() {
  if (!S.follow) return WHERE;
  // a thing moves: read again every 0.4 s (the ambience ticks every 0.5 s) or once it went 2 m
  const p = FOLLOW.pos, t = nowS(); if (!EARW.r || t - EARW.at > 0.4 || Math.hypot(p.x - EARW.x, p.z - EARW.z) > 2) { EARW.r = locate(p); EARW.at = t; EARW.x = p.x; EARW.z = p.z; }
  return EARW.r;
}
// what your position says, small places first (kept as a net under WHERE: an id nobody listed still gets its ambience)
function placeGuess(p) {
  const g = [];
  if (inSewers(p)) g.push("sewers");
  if (p.y < 4 && p.x > -188 && p.x < -173 && p.z > -88 && p.z < -80) g.push("cave");
  if (p.y > 10 && p.x > -13 && p.x < 16 && p.z < -185) g.push("belvedere");
  if (p.x > 100 && p.x < 136 && p.z > -124 && p.z < -92) g.push("graveyard");
  if (Math.hypot(p.x + 166, p.z + 78) < 20) g.push("waterfall");
  if (((p.x + 122.5) / 34) ** 2 + ((p.z + 18.5) / 27) ** 2 < 1) g.push("lake");
  return g;
}
export function placeKeys() { const p = earAt(), b = roomAt(p), w = earWhere(); return [landHears(p), w.sub?.id, b && (AUDIO.kinds[b.kind] ?? b.kind), ...placeGuess(p), w.zone?.id].filter(Boolean); }
function placeAmb(keys = placeKeys()) { for (const k of keys) if (AUDIO.places[k]) return AUDIO.places[k]; return roomAt(earAt()) ? AUDIO.places.room : AUDIO.places.outdoors; }

/* --- music: not all the time. A piece, a long silence, another piece; some places hush it and it picks up where it stopped --- */
export let MUS;
export const MU = { state: "off", at: 0, t0: 0, k: 0, rise: 4, held: false, duckUntil: 0, cur: null, bag: [], heard: false };
export function musicStart() { if (!AC || !OPT.music) return; MU.t0 = nowS(); MU.state = "wait"; MU.at = MU.t0 + AUDIO.music.session * drawIn(AUDIO.music.first); }
function musicStop() { MUS.pause(); MU.state = "off"; MU.k = 0; MU.held = false; }
// the choice changed: silence, or a piece right away (to hear what was chosen)
export function musicChosen() { if (!AC) return; musicStop(); if (OPT.music) { MU.state = "wait"; MU.at = 0; } }
const FITS = { rain: () => WXS.cur.rain > 0.2, night: () => S.isNight && WXS.cur.rain <= 0.2, day: () => !S.isNight && WXS.cur.rain <= 0.2, any: () => false }; // any: no hour of its own, it fills in
function nextTrack() {
  const T_ = AUDIO.music.tracks; if (OPT.music !== "*") return T_.find((t) => t[0] === OPT.music) ?? T_[0];
  // all of them before one comes back, and never the same twice in a row; among those left, one that fits the hour or the rain goes first
  if (!MU.bag.length) { MU.bag = T_.filter((t) => t !== MU.cur).sort(() => Math.random() - 0.5); if (MU.cur) MU.bag.splice(1 + Math.floor(Math.random() * MU.bag.length), 0, MU.cur); }
  const i = MU.bag.findIndex((t) => FITS[t[3]]?.()); return MU.bag.splice(Math.max(0, i), 1)[0];
}
function musicPlay() {
  MU.cur = nextTrack(); MU.state = "play"; MU.k = 0; MU.rise = AUDIO.music.fade.in; MU.held = false; MU.heard = true;
  MUS.loop = false; MUS.volume = 0; MUS.muted = S.mute; MUS.src = musicFile(MU.cur[0]); MUS.play().catch(() => { /* the browser may refuse to play */ });
}
function musicRest(len) { MU.state = "wait"; MU.k = 0; MU.at = nowS() + len * drawIn(AUDIO.music.gap[OPT.musicRate] ?? AUDIO.music.gap.normal); }
// a cue is playing for `len` seconds: the music bows under it; a first piece still to come enters right after
export function musicDuck(len) { const t = nowS(), M = AUDIO.music; MU.duckUntil = t + len; if (MU.state === "wait" && !MU.heard && t + len > MU.t0 + M.session * M.first[0]) MU.at = Math.min(MU.at, t + len); }
function musicTick(dt) {
  if (MU.state === "off") return; if (!OPT.music) return musicStop();
  const M = AUDIO.music, t = nowS(), mode = placeAmb().music ?? "play";
  if (MU.state === "wait") { if (t >= MU.at && t >= MU.duckUntil && mode !== "pause") musicPlay(); return; }
  const hold = mode === "pause";
  if (hold !== MU.held) { MU.held = hold; if (!hold) { MU.rise = M.fade.back; MUS.play().catch(() => { /* the browser may refuse to play */ }); } }
  const to = hold ? 0 : (mode === "low" ? dbGain(M.low) : 1) * (t < MU.duckUntil ? dbGain(M.duck) : 1) * wxMusic();
  const step = dt / (to > MU.k ? MU.rise : hold ? M.fade.hush : M.fade.move); MU.k += Math.max(-step, Math.min(step, to - MU.k));
  if (MU.k >= 1) MU.rise = M.fade.move;
  if (hold && MU.k <= 0 && !MUS.paused) MUS.pause(); // paused where it was: it resumes from there
  MUS.volume = Math.max(0, Math.min(1, MU.k * dbGain(M.level - MU.cur[2]) * OPT.mix.music * OPT.mix.main));
}

/* --- ambience: beds that follow where you are and the hour, each place with its own --- */
export const AMB = { beds: null, next: {}, want: {}, until: 0, cap: 0 };
// a discovery is heard whole: while it plays, no bed is louder than CLEAR_DB under its quietest layer. By the waterfall (-22 dB) the harp, the
// stamp and the coins of a secret (-26 to -28) were drowned; the beds that are already quieter do not move
const CLEAR_DB = 10, CLEAR_FADE = 0.12;
const ambSet = (k, fade) => AMB.beds[k].gain.setTargetAtTime(nowS() < AMB.until ? Math.min(AMB.want[k] ?? 0, gainFor(k, AMB.cap)) : AMB.want[k] ?? 0, AC.currentTime, fade);
function ambClear(len, quietest) { if (!AMB.beds) return; const on = nowS() < AMB.until, cap = quietest - CLEAR_DB; AMB.cap = on ? Math.min(AMB.cap, cap) : cap; AMB.until = Math.max(on ? AMB.until : 0, nowS() + len); for (const k in AMB.beds) ambSet(k, CLEAR_FADE); }
export function ambTick() {
  if (!AC) return;
  const A = AUDIO, names = [...Object.keys(A.beds), ...Object.keys(A.weather.beds)];
  if (!AMB.beds && names.every((k) => BUF[k])) {
    AMB.beds = {}; for (const k of names) { const src = AC.createBufferSource(), g = AC.createGain(); src.buffer = BUF[k]; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(A.weather.beds[k] ? wxIn(k) : BUS.amb); src.start(); AMB.beds[k] = g; }
  }
  const p = earAt(), keys = placeKeys(), pl = placeAmb(keys), open = pl.open ?? 1, want = Object.fromEntries(names.map((k) => [k, 0]));
  const put = (k, db, f = 1) => { if (db != null) want[k] += gainFor(k, db) * f; };
  for (const [k, db] of Object.entries(A.phase[S.phase] ?? A.phase[S.isNight ? "night" : "noon"])) put(k, db, open * wxHush());
  for (const [k, v] of Object.entries(pl.beds ?? {})) put(k, Array.isArray(v) ? v[S.isNight ? 1 : 0] : v, k === "amb_crowd" ? wxHush() : 1);
  let fire = 1e9; for (const f of fires) fire = Math.min(fire, Math.hypot(f.position.x - p.x, f.position.y - p.y, f.position.z - p.z));
  const water = inWater(p.x, p.z) && p.y < 0.5 ? 0 : SEW.below ? Math.hypot(p.x - 63, p.z + 1) : Math.hypot(p.x - FALL.x, p.z - FALL.z); // SOUND: (down there, the fall behind which the hideout is)
  for (const [d, [k, db, half]] of [[fire, A.near.fire], [water, A.near.water]]) put(k, db, 1 / (1 + (d / half) ** 2));
  { const W = A.wind, [y0, y1, top] = W.high; put("amb_wind", W.base, open); if (Math.hypot(p.x, p.z) > W.rim[0]) put("amb_wind", W.rim[1], open); put("amb_wind", top, open * Math.min(1, Math.max(0, p.y - y0) / (y1 - y0))); }
  wxBeds(put, keys, open);
  if (AMB.beds) for (const k of names) { AMB.want[k] = want[k] * (OPT.amb ? 1 : 0) * (OPT.beds[k] ?? 1); ambSet(k, A.bedFade); }
  // the one-shots of the place: the first comes after a full wait, so walking through does not set them all off
  const t = nowS();
  for (const a of A.accents) {
    const on = OPT.amb && WHEN[a.when]() && a.where.some((w) => keys.includes(w));
    if (!on) { AMB.next[a.name] = null; continue; }
    if (AMB.next[a.name] == null) AMB.next[a.name] = t + drawIn(a.gap);
    else if (t >= AMB.next[a.name]) { snd(a.name, null, gainFor(a.name, a.db), 1, "amb"); AMB.next[a.name] = t + drawIn(a.gap); }
  }
  if (DBG) document.body.dataset.audio = JSON.stringify({ keys, ear: [p.x, p.y, p.z].map(Math.round), music: [MU.state, MU.cur?.[0] ?? "", +MU.k.toFixed(2), Math.round(MU.at - t), pl.music ?? "play", Math.round(t - MU.t0), +MUS.volume.toFixed(3), MUS.paused], wx: WXA.log.slice(-6), beds: Object.fromEntries(names.filter((k) => want[k] > 0).map((k) => [k, +want[k].toFixed(3)])) });
}

/* --- cues: the sound of a moment (a land or a place reached, a secret found). One name per moment; Options says which sample --- */
// kinds: the keys of AUDIO.cues. rate: played higher or lower (the finale's beams climb a scale). db: more or less than its level (a far firework)
const CUE_LOG = [];
export function cue(kind, rate = 1, db = 0) {
  const c = AUDIO.cues[kind], id = c && (c.id ?? OPT[c.opt]); if (!id) return;
  let len = 0, low = 0;
  for (const [name, off, wait = 0] of [...(AUDIO.sounds[id] ?? [[id, 0]]), ...(c.plus ?? [])]) {
    const play = () => snd(name, null, gainFor(name, c.db + off + db), rate, "cues");
    if (wait) { const w = setTimeout(() => { CUE_WAIT.delete(w); play(); }, wait * 1000); CUE_WAIT.add(w); } else play();
    len = Math.max(len, wait + (BUF[name]?.duration ?? 0)); low = Math.min(low, off);
  }
  if (c.duck && len) musicDuck(len);
  if ((c.duck || c.clear) && len) ambClear(len, c.db + low + db);
  if (DBG) { CUE_LOG.push(`${kind}:${id}`); document.body.dataset.cues = CUE_LOG.slice(-12).join(" "); }
}
// 20 times a second: the fades of the music
let audioAt = 0;
export function audioTick() { const t = nowS(), dt = Math.min(0.5, t - (audioAt || t)); audioAt = t; musicTick(dt); }

export function init() {
AUDIO = {
  mean: {
    amb_birds: -30.8, amb_crickets: -33.8, amb_fire: -29.2, amb_river: -15.6, amb_wind: -30.3, amb_grave: -24.4, amb_sewer: -23.8, amb_drip: -27, amb_dungeon: -27.5, amb_clock: -24.5, amb_crowd: -14.7, amb_steam: -13.6,
    acc_anvil: -19.6, acc_nightbird: -4.4, acc_frog: -12.2, creak1: -25.8,
    discover_horn: -14.4, secret_heal: -19.9, secret_chimes: -28.6, bell_3: -22.6, bell_4: -32.3, magic_3: -19, chop: -18.5, handleCoins: -28.8,
    // made by the page (shop/roy-count.js)
    roy_paid: -20.7, roy_spent: -17.6,
    // recorded instruments (sons/README.md): a place found, a secret's rise and stroke, the welcome, the finale, the graveyard
    sub_flute: -10.9, known_marimba: -13.2,
    secret_rise: -20.7, secret_thump: -19.6, welcome_horn: -14.2, finale_orchestra: -17.4, amb_gwhisper: -17.6, amb_gtonal: -16,
    // a place you know (four candidates), the fireworks, the finale of the places, the nine ARCHIVE, the gate of the arrival
    known_tick: -22.8, known_bell: -18,
    fw_boom1: -25.8, fw_boom2: -27.4, fw_boom3: -18.1, fw_crackle: -21.9, fw_launch: -32.4,
    lieux_open: -18.5, lieux_note: -17.9, lieux_close: -14.2, arch_note: -15.5, arch_chord: -15.1, gate_winch: -23.3, gate_gong: -13.1,
    // an update's six steps
    upd_arrive: -22.3, upd_leave: -18.5, upd_heart: -20.5, upd_wake: -18.5, upd_done: -18.4, upd_failed: -18.4,
    amb_rain: -28.4, amb_rainheavy: -25.1, amb_rainroof: -24.1, gust_1: -23.9, gust_2: -21.4, gust_3: -18.4,
    thunder_far1: -26.4, thunder_far2: -19.6, thunder_far3: -22.7, thunder_near1: -19.1, thunder_near2: -19, thunder_near3: -20.2,
    emo_jig: -14.8, emo_sway: -18.2, emo_spin: -12.2, emo_stiff: -18.4, sub_cordes: -14.8, sub_harp: -16.7, cloth1: -24.6, sub_timbales: -15.7,
    // the zone and map emotes' own samples (sons/README.md)
    zn_choir: -15, zn_chime: -26, zn_cheer: -24.6, zn_barrage: -13.1, mp_horn: -8.2, mp_hit: -19.1, mp_drone: -16.4, mp_sub: -17.4, mp_roar: -14.5, mp_fire: -18.4, mp_wing: -24.1, mp_bell: -21.4, mp_choir: -20.1, mp_data: -14.8, mp_beam: -15.5,
    // the premium emotes' own samples (sons/README.md)
    pm_beat: -11.4, pm_bells: -26.3, pm_celesta: -23.7, pm_charge: -28, pm_choir: -18.5, pm_cork: -15.6, pm_drop: -4.5, pm_flyaway: -30.1, pm_glass: -11.6, pm_laugh: -13.5, pm_orgfin: -15.8, pm_org1: -15.1, pm_org2: -13.9, pm_org3: -15.4, pm_org4: -15.3, pm_orgped: -14.4, pm_pop: -23.7,
    pm_powerdown: -17.4, pm_revcrash: -30.9, pm_scratch: -13.1, pm_sub: -6.7, pm_swell: -11.9, pm_taiko1: -17.6, pm_taiko2: -15.3, pm_tick: -37.5, pm_warp: -17.5, pm_whale: -31.3, pm_whalelow: -25.9, pm_wings: -35.5,
  },
  // the emotes (85-emotes.js): [sample, dB, seconds after the start, rate]. A dance has one sample, looped; heard from where its dancer is
  emotes: {
    gigue: [["emo_jig", -26]], balancier: [["emo_sway", -27]], toupie: [["emo_spin", -26]], protocole: [["emo_stiff", -26]],
    salut: [["known_bell", -28], ["known_bell", -28, 0.3, 1.33]], hourra: [["welcome_horn", -25], ["fw_crackle", -30, 0.3]],
    reverence: [["sub_cordes", -27], ["cloth1", -34, 0.3]], lanterne: [["sub_harp", -27], ["magic_3", -28, 0.5]],
    // premium: something that announces, a blow, a tail, all samples of their own (pm_*). Played by premSnd (85-emotes2-premium.js) at their true pitch
    // and stopped with the show. A sparse sample (ticks, wings, a far whale) has a low mean: its level is kept under what would clip its peaks
    bal: [["pm_scratch", -24, 0.1], ["pm_drop", -20, PREM_T.bal.drop], ["pm_beat", -22, PREM_T.bal.beat], ["pm_scratch", -25, PREM_T.bal.end, 0.8]],
    geant: [["pm_charge", -24, PREM_T.geant.grow - 0.1, 0.9], ["pm_taiko2", -26, PREM_T.geant.grow, 1.2], ["pm_taiko2", -26, PREM_T.geant.grow + 0.6, 1.1], ["pm_taiko2", -25, PREM_T.geant.grow + 1.2],
      ["pm_taiko1", -19, PREM_T.geant.s1, 0.6], ["pm_taiko2", -22, PREM_T.geant.s1, 0.45], ["pm_taiko1", -19, PREM_T.geant.s2, 0.55], ["pm_taiko2", -22, PREM_T.geant.s2, 0.42], ["pm_laugh", -20, PREM_T.geant.roar, 0.8], ["pm_cork", -20, PREM_T.geant.pop]],
    baleine: [["pm_whalelow", -22, PREM_T.baleine.dim + 0.2], ["pm_choir", -25, PREM_T.baleine.sing - 0.4, 0.75], ["pm_whale", -20, PREM_T.baleine.sing], ["pm_choir", -27, PREM_T.baleine.sing + 3.2, 0.56]],
    // a real pipe organ (single recorded notes layered into chords, sons/README.md): D minor, B flat, F, A, then D major with every stop out, over a low D on the pedals
    orgue: [["pm_taiko1", -27, PREM_T.orgue.rise, 0.6], ["pm_orgped", -27, PREM_T.orgue.rise + 0.5], ["pm_org1", -21, PREM_T.orgue.chords[0]], ["pm_org2", -21, PREM_T.orgue.chords[1]], ["pm_org3", -21, PREM_T.orgue.chords[2]], ["pm_org4", -21, PREM_T.orgue.chords[3]], ["pm_orgfin", -19, PREM_T.orgue.fin]],
    // three ticks, ever closer to the stop (the sample ticks once a second: 1.4 times faster); the reversed cymbal is 3 s long and ends on the snap
    temps: [["pm_tick", -27, 0, 1.4], ["pm_powerdown", -21, PREM_T.temps.stop - 0.1], ["pm_glass", -27, PREM_T.temps.stop + 0.3, 0.5], ["pm_revcrash", -23, PREM_T.temps.snap - 3], ["pm_taiko2", -22, PREM_T.temps.snap, 1.3], ["pm_warp", -24, PREM_T.temps.snap, 1.6]],
    bouquet: [["fw_launch", -27, PREM_T.bouquet.shots[0]], ["fw_launch", -27, PREM_T.bouquet.shots[1], 1.12], ["fw_launch", -27, PREM_T.bouquet.shots[2], 1.26], ["fw_boom1", -24, PREM_T.bouquet.shots[0] + PREM_T.bouquet.fly], ["fw_boom2", -24, PREM_T.bouquet.shots[1] + PREM_T.bouquet.fly], ["fw_boom1", -24, PREM_T.bouquet.shots[2] + PREM_T.bouquet.fly, 1.2],
      ["fw_launch", -24, PREM_T.bouquet.go, 0.7], ["fw_boom3", -20, PREM_T.bouquet.top, 0.8], ["secret_thump", -22, PREM_T.bouquet.top, 0.7], ["fw_crackle", -25, PREM_T.bouquet.top + 0.1], ["chop", -28, PREM_T.bouquet.land]],
    // the swell is 3.8 s long and peaks as he is swallowed
    trou: [["pm_sub", -21, PREM_T.trou.open, 0.8], ["pm_swell", -23, PREM_T.trou.gone - 3.8], ["pm_pop", -18, PREM_T.trou.out], ["pm_warp", -22, PREM_T.trou.out], ["pm_taiko1", -24, PREM_T.trou.land, 0.8]],
    nuee: [["pm_flyaway", -30, PREM_T.nuee.burst], ["pm_wings", -30, PREM_T.nuee.burst + 0.3], ["pm_celesta", -24, PREM_T.nuee.shape - 0.3], ["pm_celesta", -26, PREM_T.nuee.blink, 1.5], ["pm_bells", -23, PREM_T.nuee.form]],
  },
  // the zone emotes: heard whole in their region, fainter and later past its edge (zmSnd). The map emotes: the same for everyone, the dragon's own from where it flies.
  // Every level is a little under the premium page's blows (-19 to -25): these last longer and stack (a volley is eight booms)
  zm: {
    // Each show's sound is staged in layers: something that rises (the reversed cymbal pm_revcrash, 3 s, let go 3 s before a peak; the timpani; the wind),
    // the blow (a drum, an explosion, the orchestra), a tail that rings after it (a far thunder, a bell, a chord)
    feu: { roll: ["sub_timbales", -24], launch: ["fw_launch", -31], boom1: ["fw_boom1", -24], boom2: ["fw_boom2", -24], boom3: ["fw_boom3", -23], crackle: ["fw_crackle", -27], barrage: ["zn_barrage", -24], rise: ["pm_revcrash", -24], big: ["pm_taiko1", -20], sub: ["mp_sub", -23], tail: ["thunder_far2", -27], cheer: ["zn_cheer", -27] },
    aurore: { wind: ["gust_2", -30], choir: ["zn_choir", -22], bells: ["pm_bells", -29], chord: ["arch_chord", -26], chime: ["zn_chime", -32] },
    etoiles: { wind: ["gust_2", -31], chime: ["zn_chime", -28], rise: ["pm_revcrash", -24], launch: ["fw_launch", -28], boom: ["fw_boom3", -21], sub: ["mp_sub", -22], tail: ["thunder_far2", -27], harp: ["sub_harp", -29], bells: ["pm_bells", -27], cheer: ["zn_cheer", -29] },
    onde: { rise: ["pm_revcrash", -24], go: ["pm_taiko2", -23], chime: ["zn_chime", -30], cheer: ["zn_cheer", -26], swell: ["pm_swell", -27], sub: ["mp_sub", -24], chord: ["arch_chord", -26], bell: ["mp_bell", -25] },
    eclipse: { horn: ["mp_horn", -22], wind: ["gust_3", -27], drone: ["mp_drone", -22], rise: ["pm_revcrash", -23], sub: ["mp_sub", -20], tail: ["thunder_far2", -26], bell: ["mp_bell", -23], go: ["pm_taiko1", -22], choir: ["mp_choir", -22], hit: ["mp_hit", -21], fin: ["finale_orchestra", -23], chime: ["zn_chime", -33] },
    colosse: { horn: ["mp_horn", -22], quake: ["thunder_far2", -22], sub: ["mp_sub", -20], rise: ["pm_revcrash", -23], thunder: ["thunder_near1", -21], thunder2: ["thunder_near2", -24], hit: ["mp_hit", -20], choir: ["mp_choir", -23], beam: ["mp_beam", -26], data: ["mp_data", -27], bell: ["mp_bell", -24], chord: ["arch_chord", -24], drone: ["mp_drone", -25] },
    dragon: { horn: ["mp_horn", -22], wind: ["gust_3", -28], roar: ["mp_roar", -19], fire: ["mp_fire", -20], wing: ["mp_wing", -24], hit: ["mp_hit", -21], choir: ["mp_choir", -24], rise: ["pm_revcrash", -23], sub: ["mp_sub", -20], boom: ["fw_boom3", -20], thunder: ["thunder_near2", -22], bell: ["mp_bell", -24], fin: ["finale_orchestra", -24], cheer: ["zn_cheer", -28] },
  },
  // a premium emote cut short: the feet coming back down. The wheel's page turned
  premium: { land: ["chop", -30], page: ["bookFlip1", -30] },
  music: {
    // id, seconds, mean dB, when it fits best (FITS below): the CC0 pieces of musique/. Sorted from what their authors say of them (musique/README.md)
    tracks: [["town-theme", 97.5, -15.6, "day"], ["the-old-tower-inn", 105.5, -20.3, "night"], ["minstrel-dance", 138.6, -15.2, "day"], ["the-bards-tale", 158.6, -21, "night"],
      ["exploration", 236.2, -24.7, "any"], ["harvest-season", 214.2, -13.6, "day"], ["market-day", 139.6, -11.1, "day"], ["rejoicing", 102.8, -15.7, "day"], ["kings-feast", 130.1, -16.2, "night"],
      ["lament-for-a-warriors-soul", 163.4, -19.5, "rain"], ["rising-moon", 224.7, -16.6, "night"], ["a-new-town", 62.3, -18.3, "rain"]],
    level: -30, // under the ambience of a loud place, over the birds
    // the shortest visit the music is planned for, in seconds. The first piece starts drawIn 20 % and 60 % of it, so even that visit hears music;
    // a first land discovered inside that window brings the piece in right after its fanfare
    session: 75, first: [0.2, 0.6],
    // the silence after a piece, in lengths of the piece just heard: at « normal » the music plays drawIn a quarter and half of the time
    gap: { rare: [2, 5], normal: [1, 3], often: [0.5, 1.5] },
    // seconds: a piece comes in, a place hushes it (then it is paused where it was), it comes back when you leave, any other move of level
    fade: { in: 4, hush: 2.5, back: 6, move: 1.5 },
    low: -8, // dB less in a place that keeps the music « low »
    duck: -12, // dB less while a discovery cue plays
  },
  // the moments: which sample plays (opt: a choice of Options, id: decided), and how loud. A land is announced loud, a place inside it quietly, a place you know almost not.
  // plus: samples added whatever the choice, [name, dB offset, seconds after the start] (the seal landing on its paper)
  cues: {
    "zone-first": { id: "discover_horn", db: -14.0, duck: true, plus: [["secret_thump", -3, SEAL_T.zone]] },
    // a place: the flute, in the horn's key (D: the horn climbs A D E and holds F sharp, the flute plays A D E and holds D), its small sibling
    "sub-first": { id: "sub_flute", db: -27, clear: true, plus: [["chop", -7, SEAL_T.sub]] },
    // an ARCHIVE unit met: one horn note, played one step higher up the scale of D for each unit met (78-archives.js)
    meet: { id: "arch_note", db: -27, clear: true, plus: [["chop", -7, SEAL_T.sub]] },
    // a place you know: the small bell, the only one (decided 25/12)
    zone: { id: "known_bell", db: -34 },
    sub: { id: "known_bell", db: -40 },
    secret: { opt: "secret", db: -23, duck: true },
    // every secret found: louder than a land, it closes the game's longest quest
    finale: { id: "finale_orchestra", db: -15, duck: true },
    // the finale's own small sounds: a beam leaving a secret's place (played higher for each one), the bells over the fireworks, the big seal landing
    "finale-beam": { id: "known_marimba", db: -24 },
    "finale-bell": { id: "bell_3", db: -27 },
    "finale-lock": { id: "lock", db: -17 },
    // the fireworks: three recorded bursts with their low end and their echo, a crackle, a mortar's thump. A burst is mostly silence: its mean level is
    // far under its peak, so -27 plays boom1 at -1 dB of its recording (peak about -2 dB full scale); the salvo's are asked 2 dB under, a far one up to 8 dB under
    "finale-boom1": { id: "fw_boom1", db: -27 }, "finale-boom2": { id: "fw_boom2", db: -28 }, "finale-boom3": { id: "fw_boom3", db: -22 },
    "finale-crackle": { id: "fw_crackle", db: -31 }, "finale-launch": { id: "fw_launch", db: -40 },
    // every place discovered: the map unrolls (harp run in D), one harp note and a stamp per land, the cadence G A D with the place's flute on top
    "lieux-open": { id: "lieux_open", db: -20, duck: true }, "lieux-seal": { id: "lieux_seal", db: -22 }, "lieux-note": { id: "lieux_note", db: -25 }, "lieux-close": { id: "lieux_close", db: -15, duck: true },
    // the nine ARCHIVE: one horn note each up the scale of D, then the chord of D by horns and trumpets on a timpani roll
    "arch-note": { id: "arch_note", db: -23 }, "arch-chord": { id: "arch_chord", db: -15, duck: true },
    // an update, in D, by recorded instruments (harp, strings, horn, bassoon, timpani, cymbal): it arrives, he leaves (nine notes down, one per ARCHIVE), a
    // heart on the bass drum every four seconds, far under the rest, he is back (the nine notes up), everything answers, or not this time
    "upd-arrive": { id: "upd_arrive", db: -23, duck: true }, "upd-leave": { id: "upd_leave", db: -22, duck: true }, "upd-heart": { id: "upd_heart", db: -32 },
    "upd-wake": { id: "upd_wake", db: -22, duck: true }, "upd-done": { id: "upd_done", db: -20, duck: true }, "upd-failed": { id: "upd_failed", db: -22, duck: true },
    // the south gate: the winch of its portcullis
    "gate-winch": { id: "gate_winch", db: -27 },
    welcome: { id: "welcome", db: -21, duck: true },
  },
  // a choice = one or more samples, each [name, offset in dB, seconds after the start] (one name alone when the choice is the sample).
  // A secret is layered on the look's own clock (SECRET_T): the rise before, the chime and a low stroke on the burst, the stamp of the count, the gem dropped in the notebook
  sounds: {
    secret_heal: [["secret_rise", -3, 0], ["secret_thump", 2, SECRET_T.burst], ["secret_heal", 0, SECRET_T.burst], ["magic_3", -4, SECRET_T.burst], ["chop", -5, SECRET_T.count], ["handleCoins", -4, SECRET_T.land]],
    secret_chimes: [["secret_rise", -3, 0], ["secret_thump", 2, SECRET_T.burst], ["secret_chimes", 0, SECRET_T.burst], ["magic_3", -4, SECRET_T.burst], ["chop", -5, SECRET_T.count], ["handleCoins", -4, SECRET_T.land]],
    lock: [["secret_thump", 0, 0], ["chop", -2, 0], ["bell_4", -4, 0.05]],
    lieux_seal: [["secret_thump", 0, 0], ["chop", -3, 0]],
    welcome: [["welcome_horn", 0, 0], ["secret_thump", -2, WELCOME_T.stamp], ["chop", -4, WELCOME_T.stamp]],
  },
  // the beds (looped) and their name on the mixing desk
  beds: { amb_birds: "Oiseaux", amb_crickets: "Grillons", amb_wind: "Vent", amb_river: "Eau vive", amb_fire: "Feu", amb_grave: "Souffle du cercle de pierres", amb_sewer: "Égouts", amb_drip: "Gouttes", amb_dungeon: "Salle du trône", amb_clock: "Horloge", amb_steam: "Chaudière", amb_crowd: "Foule", amb_gwhisper: "Cimetière : murmures", amb_gtonal: "Cimetière : sifflement" },
  // the weather (73-wx-audio.js), on its own bus. rain: the level of the light rain, of the downpour, and of the drops on the roof over your head
  // (in light rain, in a downpour). thunder: near (a bolt you saw), far. wind: added to the bed of wind in a full storm. gust: one-shot
  weather: {
    beds: { amb_rain: "Pluie fine", amb_rainheavy: "Grosse pluie", amb_rainroof: "Pluie sur le toit" }, shots: { thunder: "Tonnerre", gust: "Rafales" },
    rain: { light: -40, heavy: -31, roof: [-46, -37] }, thunder: { near: -20, far: -30 }, wind: -44, gust: -36,
    // what covers you: how much of the outside is left, the low-pass it goes through (Hz; 900 = the wall of snd), how much of the roof you hear.
    // Looked up like the places; a room of no other kind is « room », an awning « airy »
    cover: { open: [1, 20000, 0], airy: [1, 20000, 1], room: [0.5, 900, 1], keep: [0.35, 600, 0.4], cave: [0.3, 600, 0], sewers: [0.8, 6000, 0], crypt: [0.08, 300, 0] },
    // birds, crickets and the crowd keep quiet: what is left of them in light rain, in a storm
    hush: [0.4, 0.05],
    // the music steps back: dB less in light rain, in a downpour, and while a near thunder rolls (seconds)
    duck: { light: -2, heavy: -5, thunder: -6, s: 4 },
  },
  bedFade: 0.7, // seconds (time constant) for a bed to follow you
  // outdoors, by time of day (S.phase): the dawn chorus, the quiet of noon, crickets taking over at dusk
  phase: {
    dawn: { amb_birds: -43, amb_crickets: -60 }, morning: { amb_birds: -46 }, noon: { amb_birds: -49 }, afternoon: { amb_birds: -48 },
    golden: { amb_birds: -50, amb_crickets: -58 }, dusk: { amb_birds: -58, amb_crickets: -52 }, night: { amb_crickets: -51 },
  },
  // what sounds louder as you come close: level at the source, and the distance where it has lost half
  near: { fire: ["amb_fire", -35, 5], water: ["amb_river", -22, 14] },
  // the wind: a breath everywhere, more at the foot of the mountains (beyond `rim` from the middle), full once you stand `top` above the plain
  wind: { base: -61, rim: [160, -53], high: [2, 12, -41] },
  // a place = { open: how much of the outdoors comes through (1 = all), beds: { bed: dB or [by day, by night] }, music: "play" | "low" | "pause" }
  // looked up by: the place inside the land (WHERE.sub), the kind of room, what your position says, then the land (WHERE.zone); the first that is listed wins
  places: {
    outdoors: { open: 1 }, room: { open: 0.25 },
    // the graveyard: a whistling wind and whispers under it, nothing of the outdoors, no music
    graveyard: { open: 0.1, beds: { amb_gtonal: -39, amb_gwhisper: -45 }, music: "pause" },
    sewers: { open: 0, beds: { amb_sewer: -33, amb_drip: -36 }, music: "pause" },
    cave: { open: 0, beds: { amb_drip: -32 }, music: "pause" },
    crypt: { open: 0, beds: { amb_drip: -40, amb_dungeon: -42 }, music: "low" },
    waterfall: { open: 0.6, music: "low" },
    belvedere: { open: 0.4, beds: { amb_wind: -35 } },
    foothills: { open: 0.7, beds: { amb_wind: -44 } },
    "south-pass": { open: 0.7, beds: { amb_wind: -42 } },
    watchtower: { open: 0.6, beds: { amb_wind: -42 } },
    lake: { open: 1, beds: { amb_river: -42 } }, islet: { open: 0.8, beds: { amb_river: -38 } },
    stones: { open: 0.6, beds: { amb_grave: [null, -42], amb_wind: -48 } },
    "woods-pine": { open: 0.6, beds: { amb_wind: -46 } },
    mill: { open: 1, beds: { amb_wind: -46 } },
    // the town's murmur by day: at the level of the other beds a place owns outdoors (the wind of the pass, the lake's water: -42), 7 dB over
    // the birds of noon (-49). It was at -50, under the birds: nobody heard it. Still hushed by the rain (wxHush), silent at night
    town: { open: 1, beds: { amb_crowd: [-42, null] } },
    keep: { open: 0.08, beds: { amb_dungeon: -38 }, music: "low" },
    machines: { open: 0.08, beds: { amb_steam: -37 } },
    waiting: { open: 0.12, beds: { amb_clock: -40 } },
    archives: { open: 0.05 },
    atelier: { open: 0.2 },
  },
  kinds: { treasury: "machines" }, // a room's kind, when its place is listed under another name
  // one-shots thrown in now and then: where, when (WHEN below), seconds drawIn two (drawn at random in the range), level
  accents: [
    { name: "acc_anvil", where: ["atelier"], when: "pass", gap: [3, 8], db: -31 },
    { name: "acc_nightbird", where: ["woods-red", "woods-pine", "woods-cherry", "orchards", "meadows", "stones"], when: "night", gap: [14, 40], db: -40 },
    { name: "acc_frog", where: ["lake", "islet"], when: "night", gap: [2, 9], db: -38 },
    { name: "creak1", where: ["mill"], when: "any", gap: [5, 11], db: -38 },
  ],
};

/* --- music: not all the time. A piece, a long silence, another piece; some places hush it and it picks up where it stopped --- */
MUS = new Audio(); MUS.preload = "none";
MUS.addEventListener("ended", () => { if (MU.state === "play") musicRest(MU.cur[1]); });
// a piece that cannot be read: try the next one after a tenth of its silence
MUS.addEventListener("error", () => { if (MU.state === "play") musicRest(MU.cur[1] / 10); });
// test hook: #snd starts the sound without a click
if (HASH.includes("snd")) audioOn();
}
