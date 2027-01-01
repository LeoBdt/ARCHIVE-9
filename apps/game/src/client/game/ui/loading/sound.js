import bellUrl from "../../sound/files/known_bell.mp3?url";
import choirUrl from "../../sound/files/pm_choir.mp3?url";
import chordUrl from "../../sound/files/arch_chord.mp3?url";
import diveUrl from "../../sound/files/vol_dive.mp3?url";
import gongUrl from "../../sound/files/gate_gong.mp3?url";
import harpUrl from "../../sound/files/lieux_note.mp3?url";
import hornUrl from "../../sound/files/arch_note.mp3?url";
import riseUrl from "../../sound/files/secret_rise.mp3?url";
import shineUrl from "../../sound/files/gem_shine.mp3?url";
import stringsUrl from "../../sound/files/sub_cordes.mp3?url";
import thumpUrl from "../../sound/files/secret_thump.mp3?url";
import timpaniUrl from "../../sound/files/sub_timbales.mp3?url";
import tingUrl from "../../sound/files/gem_ting.mp3?url";
import { Pace } from "./pace.js";
import { SPEAKER, speaker } from "./speaker.js";

/* ---------- the loading screen's sounds: an orchestra that comes in step after step ----------
   The game's own samples, fetched a little before the game asks for them. A step that stands is a chord, higher and fuller than the one before; its strings and its harp
   are held until the next one, however long it takes, and the sixth closes on D. Heard when the step shows, not before.
   The browser decides: coming from the site by a click it plays from the first step, otherwise nothing until the first click or key: the chord of the moment then comes in, and
   what was struck before stays silent. */
const URLS = { strings: stringsUrl, harp: harpUrl, gong: gongUrl, thump: thumpUrl, horn: hornUrl, timpani: timpaniUrl, bell: bellUrl, choir: choirUrl, shine: shineUrl, ting: tingUrl, rise: riseUrl, dive: diveUrl, chord: chordUrl };
const FIRST = new Set(["strings", "harp", "gong"]); // what the first step plays: before the game's own code (76 kB), the others after it
// measured mean levels in dB (ffmpeg volumedetect, as AUDIO.mean, sound/audio.js): two samples asked at the same level sound as loud as each other
const MEAN = { strings: -14.8, harp: -17.9, gong: -13.1, thump: -19.6, horn: -15.5, timpani: -15.7, bell: -18, choir: -18.5, shine: -22.3, ting: -28.3, rise: -20.7, dive: -18.2, chord: -15.1 };
const TRIM = -5.8; // all of it, in dB
const ROOT = [0, 5, 7, 8, 10, 12], TUNE = [7, 9, 11, 12, 14, 16]; // of each step, in semitones over D
const LAST = ROOT.length - 1, APART = 0.38; // seconds between two chords at least
const AHEAD = 20; // seconds set in advance on the audio's own clock: the page's thread builds the world in one piece of 3 to 5 s on a laptop, and a slower machine takes several times that
const up = (n) => 2 ** (n / 12);
// nothing under 0.8, then rounded off below 1: a few instruments at once never crackle
const CEILING = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 4, a = Math.abs(x); return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); });

export class Chimes {
  constructor(still) {
    Object.assign(this, { pace: new Pace(still), buf: {}, voices: new Set(), marks: [], chord: null, last: null, half: null, off: null, timer: 0, ac: null, askedAt: -1e9, over: false, asked: SPEAKER.allowed });
    if (SPEAKER.allowed) this.adopt(SPEAKER.ac); this.load();
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.drop("", this.now); else this.replay(); });
  }
  // decoded without a context that plays: it needs no permission
  load() {
    const O = globalThis.OfflineAudioContext; if (!O) return; const c = new O(1, 1, 48000);
    for (const [k, url] of Object.entries(URLS)) fetch(url, { priority: FIRST.has(k) ? "high" : "low" }).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => { this.buf[k] = b; for (const v of [...this.voices]) if (v.k === k && !v.src) this.sound(v); }).catch(() => { /* this one stays silent */ });
  }
  make() { if (!this.ac && speaker()) this.adopt(SPEAKER.ac); }
  adopt(ac) {
    let mix = {}; try { mix = JSON.parse(localStorage.getItem("a9-opts") ?? "{}").mix ?? {}; } catch { /* the default mix */ }
    this.ac = ac; this.out = ac.createGain(); this.out.gain.value = (mix.main ?? 1) * (mix.cues ?? 1) / 4; // sound/sound.js: the same faders
    const top = ac.createWaveShaper(); top.curve = CEILING; this.out.connect(top); top.connect(ac.destination);
  }
  get on() { return !!this.ac && this.asked; }
  get now() { return performance.now() / 1000; }
  // a click or a key: the browser may let us play now
  // (its clock tells whether it plays: its state is only told once the page's thread is free)
  wake() {
    if (this.over || SPEAKER.allowed || (this.asked && this.ac?.currentTime > 0) || performance.now() - this.askedAt < 1000 || (navigator.userActivation && !navigator.userActivation.isActive)) return false;
    this.make(); if (!this.ac) return false; this.asked = true; this.askedAt = performance.now(); this.ac.resume().catch(() => { this.asked = false; this.hush(); });
    this.replay(); return true;
  }
  // the loudspeaker is there: the audio's clock stood still while it came, so what is set is set again
  again() { this.replay(); }

  /* --- one note --- */
  // where a moment of the page is on the audio's clock; the two drift apart when the loudspeaker stalls
  clock(t) { const d = this.ac.currentTime - this.now; if (this.off === null || Math.abs(d - this.off) > 0.04) this.off = d; return Math.max(this.ac.currentTime, t + this.off); }
  // sample, when (s), dB, rate. from, dur: the part of it that plays; fin, fout: its fades; tag: what drop() takes away together
  play(k, t, db, rate = 1, { pan = 0, from = 0, dur = Infinity, fin = 0, fout = 0.03, tag = "" } = {}) {
    if (!this.on || document.hidden || (this.over && tag !== "enter")) return;
    const v = { k, t: Math.max(t, this.now), db, rate, pan, from, dur, fin, fout, tag, cut: null, src: null }; this.voices.add(v); if (this.buf[k]) this.sound(v);
  }
  sound(v) {
    const { ac } = this, b = this.buf[v.k], late = this.now - v.t;
    // its file came too late: a note is lost, a held one comes in now
    if (late > 0.15 && (!v.fin || late > v.dur - 0.5)) { this.voices.delete(v); return; } if (late > 0.15) { v.t += late; v.dur -= late; }
    const at = this.clock(v.t), long = Math.min(v.dur, (b.duration - v.from) / v.rate), src = ac.createBufferSource(), env = ac.createGain(), rel = ac.createGain(), fout = Math.min(v.fout, long * 0.8);
    const level = 0.8 * 10 ** ((v.db + TRIM - MEAN[v.k]) / 20) * (v.pan && b.numberOfChannels === 1 ? Math.SQRT2 : 1);
    src.buffer = b; src.playbackRate.value = v.rate;
    if (v.fin) { env.gain.setValueAtTime(0, at); env.gain.linearRampToValueAtTime(level, at + v.fin); } else env.gain.setValueAtTime(level, at);
    env.gain.setValueAtTime(level, Math.max(at + v.fin, at + long - fout)); env.gain.linearRampToValueAtTime(0, at + long);
    src.connect(env); env.connect(rel); if (v.pan) { const p = ac.createStereoPanner(); p.pan.value = v.pan; rel.connect(p); p.connect(this.out); } else rel.connect(this.out);
    src.start(at, v.from); src.stop(at + long + 0.01); v.src = src; v.rel = rel; src.onended = () => this.voices.delete(v); if (v.cut) this.release(v);
  }
  // what bears this tag (all of it: "") goes quiet from t on; what had not begun by then never does
  drop(tag, t, fade = 0.2) {
    for (const v of [...this.voices]) { if (tag && v.tag !== tag) continue;
      if (v.t >= t - 1e-4) { this.voices.delete(v); if (v.src) { v.src.stop(); v.src.disconnect(); } } else { v.cut = [t, fade]; if (v.src) this.release(v); } }
  }
  release(v) { const [t, fade] = v.cut, at = this.clock(t); v.rel.gain.setValueAtTime(1, at); v.rel.gain.linearRampToValueAtTime(0, at + fade); try { v.src.stop(at + fade + 0.02); } catch { /* it is over */ } }
  hush() { this.drop("", -1); this.chord = null; }

  /* --- the piece --- */
  // the chord of step n, held from `from` on: the strings a long note after the other, the harp every second and a half
  hold(n, from, harp) { this.chord = { n, r: up(n === LAST ? -5 : ROOT[n] - 5), g: n * 0.9, k: 0, h: 0, next: from, harp, last: n === LAST }; }
  fill(end) {
    const c = this.chord; if (!c || c.last) return; const long = 2.2 / c.r, tag = "held";
    for (; c.next < end; c.next += long - 0.5, c.k++) this.play("strings", c.next, -27 + c.g - (c.k ? 1.5 : 0), c.r, { pan: -0.15, from: 0.12, dur: long, fin: c.k ? 0.45 : 0.09, fout: 0.5, tag });
    const low = ROOT[c.n] - (ROOT[c.n] > 6 ? 12 : 0);
    for (; c.harp < end; c.harp += 1.5, c.h++) (c.h % 2 ? [16, 7, 7, 0] : [0, 7, 12, 16]).forEach((s, i) => this.play("harp", c.harp + 0.17 * i, -35 + c.g, up(low + s), { pan: 0.4 - 0.2 * i, tag }));
  }
  // halfway through a step: the drums stir under the chord
  midway() { const c = this.chord; if (c && this.now > c.a + 0.5) this.play("timpani", this.now + 0.03, -36 + c.g, up(ROOT[c.n] - 15), { from: 0.1, dur: 1.2, fin: 0.5, fout: 0.5, tag: "held" }); }
  stands(n, t) {
    const r = this.last === null ? t : Math.max(t, this.last + APART), i = Math.max(this.now, r - 0.12), end = n === LAST, g = n * 0.9, play = (...a) => this.play(...a);
    this.last = r; this.drop("held", i + 0.06, 0.22); this.hold(n, i, r + 1.2); this.chord.a = r;
    if (end) { play("strings", i, -27 + g, this.chord.r, { pan: -0.15, from: 0.12, dur: 2, fin: 0.09, fout: 1.1 }); play("strings", i, -26, this.chord.r * 2, { pan: 0.2, from: 0.12, dur: 1.1, fin: 0.09, fout: 0.6 }); }
    play("harp", r, -28 + g * 0.6, up(TUNE[n]), { pan: 0.25 });
    if (!n) play("gong", r, -33);
    if (n) { play("thump", r, -27 + g * 0.6, 0.72); play("horn", r, -28 + g * 0.7, up(ROOT[n] - 12), { pan: -0.25 }); }
    if (n >= 2) play("timpani", i, -33 + g * 0.6, up(end ? -3 : ROOT[n] - 15), { from: 0.1, dur: 1.2, fin: 0.05, fout: 0.3, tag: end ? "" : "held" });
    if (n >= 3) [0, 4, 7, 12].forEach((s, k) => play("harp", r + 0.075 * k, -33, up(ROOT[n] - (end ? 12 : 0) + s), { pan: 0.45 - 0.2 * k }));
    if (n >= 4) play("bell", r, -31, up(TUNE[n] - 7.08), { pan: 0.35 });
    if (end) { play("choir", i, -29, up(-7), { from: 0.2, dur: 1.8, fin: 0.2, fout: 1.1 }); play("shine", r, -34, 1, { pan: 0.3 }); play("horn", r, -27, 1, { pan: 0.2 }); play("horn", r, -28, up(7), { pan: -0.3 }); }
  }
  // set again from here: the chord of the moment, and the steps that do not show yet
  replay() {
    if (!this.on || this.over) return; this.hush(); this.last = null; const { now } = this;
    for (const { n, t } of this.marks) if (t > now - 0.06) this.stands(n, t); else { this.last = t; this.hold(n, now, now + 1.2); this.chord.a = t; }
    this.ahead();
  }
  ahead() { this.fill(this.now + AHEAD); clearTimeout(this.timer); if (!this.over && this.marks.length <= LAST) this.timer = setTimeout(() => this.ahead(), 1000); }
  // a step's code has run up to v: once it is over, its chord is set for the moment the picture has caught up
  at(id, v) {
    const ms = performance.now(); this.pace.mark(id, v, ms); if (this.over || this.marks.some((m) => m.id === id)) return;
    if (v >= 1) { const m = { id, n: Math.min(this.marks.length, LAST), t: this.pace.shows(id, ms) / 1000 }; this.marks.push(m); this.stands(m.n, m.t); } else if (v >= 0.5 && this.half !== id) { this.half = id; this.midway(); }
    this.ahead();
  }
  // the button is there. The context too, before the press, so that the press is heard at once
  ready() { this.play("ting", this.now, -32, up(2), { pan: 0.2 }); setTimeout(() => { if (!this.over) this.make(); }, 400); }
  fail() { this.drop("", this.now, 0.3); this.chord = null; this.over = true; clearTimeout(this.timer); }
  // through the visor, then the world opens on the full chord
  enter() {
    const t = this.now, o = { tag: "enter" }; clearTimeout(this.timer); this.drop("", t, 0.25); this.over = true;
    this.play("rise", t, -24, 1, o); this.play("dive", t, -31, 1, o); this.play("chord", t + 0.8, -19, 1, { ...o, from: 0.9, dur: 3, fin: 0.01, fout: 1.6 }); this.play("thump", t + 0.8, -20, 0.8, o); this.play("shine", t + 0.82, -31, 1, o);
    setTimeout(() => this.ac?.close().catch(() => { /* already closed */ }), 5000);
  }
}
