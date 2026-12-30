import bellUrl from "../../sound/files/known_bell.mp3?url";
import chopUrl from "../../sound/files/chop.ogg?url";
import clangUrl from "../../sound/files/arr_clang.mp3?url";
import clickUrl from "../../sound/files/metalClick.ogg?url";
import diveUrl from "../../sound/files/vol_dive.mp3?url";
import drawerUrl from "../../sound/files/bookPlace1.ogg?url";
import latchUrl from "../../sound/files/metalLatch.ogg?url";
import noteUrl from "../../sound/files/arch_note.mp3?url";
import stoneUrl from "../../sound/files/footstep_concrete_002.ogg?url";
import thumpUrl from "../../sound/files/secret_thump.mp3?url";
import { Pace } from "./pace.js";
import { SPEAKER, speaker } from "./speaker.js";

/* ---------- the loading screen's sounds ----------
   The game's own samples, fetched a little before the game asks for them. A step over: the horn note of the ARCHIVE units, one step higher up the scale of D
   each time (as when you meet them, world/finale-archives.js), under the sound of what has just been laid. Heard when it shows, not before.
   The browser decides: coming from the site by a click it plays from the first step, otherwise nothing until the first click or key, and what is over by then stays silent. */
const URLS = { note: noteUrl, latch: latchUrl, thump: thumpUrl, stone: stoneUrl, clang: clangUrl, chop: chopUrl, bell: bellUrl, drawer: drawerUrl, click: clickUrl, dive: diveUrl };
// measured mean levels in dB (as AUDIO.mean, sound/audio.js): two samples asked at the same level sound as loud as each other
const MEAN = { note: -15.5, latch: -20.5, thump: -19.6, stone: -22.7, clang: -21.8, chop: -18.5, bell: -18, drawer: -18, click: -34.3, dive: -18.2 };
const SCALE = [0, 2, 4, 7, 9, 12]; // D E F# A B D: six steps, the last one closes the octave
const NOTE_DB = -27; // the level of the same note when you meet a unit
// [sample, dB, seconds from the moment the step stands, rate]
const STEP = {
  engine: [["latch", -33, 0, 0.9]], // the visor opens
  land: [["thump", -28, 0, 0.85]], // the ground is down
  castle: [["stone", -35, -0.4, 0.9], ["stone", -34, -0.26, 1], ["stone", -33, -0.12, 0.86], ["clang", -33, 0, 0.9]], // three courses, the portcullis
  around: [["chop", -36, -0.34, 1.2], ["chop", -35, -0.18, 1.05], ["chop", -34, 0, 0.92]], // the houses' timber
  image: [["bell", -33, 0.05, 1]], // the light comes
  sounds: [["drawer", -34, 0, 1], ["drawer", -36, 0.09, 1.12]], // the last drawers
};
const MOMENT = {
  heard: [["click", -40, 0, 1]], // the first click or key: the game's own click
  ready: [["chop", -31, 0, 0.8]], // the button is stamped
  enter: [["dive", -26, 0, 1.15], ["thump", -26, 0.42, 1]], // through the visor, then the world opens
  fail: [["note", -28, 0, 0.75], ["note", -29, 0.3, 0.5]], // two notes down
};

export class Chimes {
  constructor(still) { this.pace = new Pace(still); this.buf = {}; this.wait = []; this.live = new Set(); this.marks = []; this.rank = 0; this.lastNote = 0; this.ac = null; this.asked = false; this.askedAt = -1e9; this.over = false; this.asked = SPEAKER.allowed; if (SPEAKER.allowed) this.adopt(SPEAKER.ac); this.load(); }
  // decoded without a context that plays: it needs no permission. The first step's two come before the game's own code (18 kB), the others after it
  load() {
    const O = globalThis.OfflineAudioContext; if (!O) return; const c = new O(1, 1, 48000);
    for (const [k, url] of Object.entries(URLS)) fetch(url, { priority: k === "note" || k === "latch" ? "high" : "low" }).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => { this.buf[k] = b; const w = this.wait.filter((x) => x.k === k); this.wait = this.wait.filter((x) => x.k !== k); for (const x of w) this.emit(x); }).catch(() => { /* this one stays silent */ });
  }
  make() { if (!this.ac && speaker()) this.adopt(SPEAKER.ac); }
  adopt(ac) {
    let mix = {}; try { mix = JSON.parse(localStorage.getItem("a9-opts") ?? "{}").mix ?? {}; } catch { /* the default mix */ }
    this.ac = ac; this.out = ac.createGain(); this.out.gain.value = 0.8 * (mix.main ?? 1) * (mix.cues ?? 1); this.out.connect(ac.destination); // sound/sound.js: the same faders
  }
  get on() { return !this.over && !!this.ac && this.asked; }
  // a click or a key: the browser may let us play now. quiet: it is the button's own press, which has its sound
  // (its clock tells whether it plays: its state is only told once the page's thread is free)
  wake(quiet) {
    if (this.over || SPEAKER.allowed || (this.asked && this.ac?.currentTime > 0) || performance.now() - this.askedAt < 1000 || (navigator.userActivation && !navigator.userActivation.isActive)) return false;
    this.hush(); this.make(); if (!this.ac) return false; this.asked = true; this.askedAt = performance.now(); this.ac.resume().catch(() => { this.asked = false; this.hush(); });
    if (!quiet) this.play(MOMENT.heard); this.late(); return true;
  }
  // what was laid before the sound was allowed and does not show yet
  late() { const now = performance.now(); for (const m of this.marks) if (!m.played && m.at > now + 60) this.step(m); }
  // the loudspeaker is there: the audio's clock stood still while it came, so what is still ahead is set again
  again() { if (!this.on) return; const now = performance.now(); this.hush(); for (const m of this.marks) if (m.at > now) this.step(m); }
  play(list, at = performance.now(), rate = 1) { if (this.on && !document.hidden) for (const [k, db, off, r] of list) this.emit({ k, db, at: at + off * 1000, rate: r * rate }); }
  // set on the audio's own clock: it comes out on time even if the page's thread is busy by then
  emit(x) {
    const b = this.buf[x.k], { ac } = this, lead = (x.at - performance.now()) / 1000; if (!b) { this.wait.push(x); return; } if (lead < -0.15 || !this.on) return;
    const src = ac.createBufferSource(), g = ac.createGain(); src.buffer = b; src.playbackRate.value = x.rate; g.gain.value = 10 ** ((x.db - MEAN[x.k]) / 20); src.connect(g); g.connect(this.out); src.start(ac.currentTime + Math.max(0, lead)); this.live.add(src); src.onended = () => this.live.delete(src);
  }
  hush() { this.wait = []; for (const s of this.live) try { s.stop(); } catch { /* it had not started */ } this.live.clear(); }
  step(m) { if (!this.on) return; m.played = true; this.play(STEP[m.id], m.at); this.play([["note", NOTE_DB, 0, 1]], m.at, 2 ** (SCALE[m.rank] / 12)); }
  // a step's code has run up to v: once it is over, its sound is set for the moment the picture has caught up
  at(id, v) {
    const now = performance.now(); this.pace.mark(id, v, now); if (v < 1 || this.marks.some((m) => m.id === id)) return;
    const lead = -Math.min(...STEP[id].map((x) => x[2])) * 1000, at = Math.max(this.pace.shows(id, now), this.lastNote + 260, now + lead); // the taps before it have to fit
    this.lastNote = at; const m = { id, at, rank: Math.min(this.rank++, SCALE.length - 1), played: false }; this.marks.push(m); this.step(m);
  }
  // the context is there before the press, so that the press is heard at once
  ready() { this.play(MOMENT.ready); setTimeout(() => { if (!this.over) this.make(); }, 400); }
  fail() { this.hush(); this.play(MOMENT.fail); }
  enter() { this.hush(); this.play(MOMENT.enter); this.over = true; setTimeout(() => this.ac?.close().catch(() => { /* already closed */ }), 3000); }
}
