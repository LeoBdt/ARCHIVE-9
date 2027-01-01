import { AC, BUF, snd } from "../sound/sound.js";
import { musicDuck } from "../sound/audio.js";

/* ---------- the sounds of an update, drawn by the page itself: no file ----------
   Written once into the game's own samples (BUF), then played by snd() on the discoveries' bus: the faders, the mute and a show that hushes the
   others hold for them too. In D, like the loading screen.
   mean: the level each is brought to, in dB. The game's cues lie between -17 and -27 (sound/audio.js); the heart comes back every four seconds, far under. */
const D = 146.83, up = (n) => D * 2 ** (n / 12);
export const SOUNDS = {
  // it comes down: two bells, and a shimmer that settles
  upd_arrive: { s: 3.4, mean: -23, play: (k) => { [24, 31, 28, 19].forEach((n, i) => k.bell(up(n), 0.1 + i * 0.16, 2.2, 0.5 - i * 0.07)); k.pad([0, 7, 12], 0, 3.2, 0.16, 900, 1600); k.bell(up(12), 1.1, 2.2, 0.6); } },
  // he leaves: nine lights go out one by one, everything slides down and closes
  upd_leave: { s: 4.8, mean: -22, play: (k) => { for (let i = 0; i < 9; i++) k.bell(up(26 - [0, 2, 3, 5, 7, 9, 10, 12, 14][i]), 0.3 + i * 0.35, 0.9, 0.34); k.slide(up(12), up(-12), 0, 4.2, 0.3); k.slide(up(19), up(-5), 0, 4.2, 0.18); k.wind(0, 4, 2400, 160, 0.26); k.thump(3.9, 0.9); } },
  // while he is away: a heart, low
  upd_heart: { s: 1.5, mean: -32, play: (k) => { k.thump(0.02, 0.8); k.thump(0.34, 0.5); } },
  // he is back: the nine lights, the other way round
  upd_wake: { s: 3.2, mean: -22, play: (k) => { [12, 14, 16, 19, 21, 24, 26, 28, 31].forEach((n, i) => k.bell(up(n), 0.05 + i * 0.11, 1.5, 0.34)); k.pad([0, 7, 16], 0.2, 2.8, 0.2, 500, 2200); } },
  // everything answers: a wave, then the full chord
  upd_done: { s: 5.6, mean: -20, play: (k) => { k.wind(0, 3.4, 220, 3200, 0.32); k.pad([0, 7, 12, 16, 19, 24], 0.15, 5.2, 0.17, 500, 3400); [24, 28, 31, 36].forEach((n, i) => k.bell(up(n), 0.5 + i * 0.13, 3, 0.42)); k.thump(0.45, 1); k.bell(up(40), 1.4, 2.6, 0.2); } },
  // it didn't work, and nothing is broken: two notes down, then a soft chord
  upd_failed: { s: 4.4, mean: -22, play: (k) => { k.reed(up(9), 0, 0.55, 0.3); k.reed(up(3), 0.5, 1.1, 0.34); k.thump(0.5, 0.8); k.pad([-2, 5, 10], 1.5, 2.8, 0.18, 400, 1000); k.bell(up(17), 1.7, 2.2, 0.28); } },
};
function kit(c) {
  const out = c.createGain(); out.connect(c.destination);
  const env = (t, a, dur, g) => { const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0008, t + dur); e.gain.linearRampToValueAtTime(0, t + dur + 0.02); e.connect(out); return e; };
  const osc = (type, f, t, dur, to, detune = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune; o.connect(to); o.start(t); o.stop(t + dur + 0.05); return o; };
  const low = (from, to, t, dur, into) => { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur); f.connect(into); return f; };
  return {
    bell(f, t, dur, g) { for (const [m, v, d] of [[1, 1, 1], [2.76, 0.28, 0.45], [5.4, 0.1, 0.2]]) osc("sine", f * m, t, dur * d, env(t, 0.004, dur * d, g * v)); },
    reed(f, t, dur, g) { const e = low(1400, 500, t, dur, env(t, 0.03, dur, g)); osc("triangle", f, t, dur, e); osc("sawtooth", f, t, dur, e, 6); },
    // the swell of a few voices, its brightness gliding
    pad(notes, t, dur, g, from, to) { const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + dur * 0.3); e.gain.setValueAtTime(g, t + dur * 0.5); e.gain.linearRampToValueAtTime(0, t + dur); e.connect(out); const f = low(from, to, t, dur * 0.5, e); for (const n of notes) for (const d of [-5, 5]) osc("sawtooth", up(n), t, dur, f, d); },
    slide(from, to, t, dur, g) { const e = low(2200, 220, t, dur, env(t, 0.25, dur, g)); for (const d of [-7, 7]) osc("sawtooth", from, t, dur, e, d).frequency.exponentialRampToValueAtTime(to, t + dur); },
    thump(t, g) { osc("sine", 92, t, 0.5, env(t, 0.005, 0.5, g)).frequency.exponentialRampToValueAtTime(41, t + 0.22); },
    wind(t, dur, from, to, g) {
      const b = c.createBuffer(1, Math.ceil(dur * c.sampleRate), c.sampleRate), d = b.getChannelData(0); let s = 4711; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823 - 1; }
      const src = c.createBufferSource(), f = c.createBiquadFilter(), e = c.createGain(); src.buffer = b; f.type = "bandpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + dur * 0.55); e.gain.linearRampToValueAtTime(0, t + dur); src.connect(f); f.connect(e); e.connect(out); src.start(t);
    },
  };
}
// brought to its level, then held under the ceiling: 0.89 is -1 dB
const PEAK = 0.89;
export async function render(name, rate) {
  const { s, mean, play } = SOUNDS[name], c = new OfflineAudioContext(1, Math.ceil(s * rate), rate); play(kit(c));
  const b = await c.startRendering(), d = b.getChannelData(0); let sum = 0, top = 0; for (const v of d) { sum += v * v; top = Math.max(top, Math.abs(v)); }
  const g = Math.min(10 ** (mean / 20) / Math.sqrt(sum / d.length), PEAK / top), tail = Math.min(d.length, Math.ceil(rate * 0.02)); for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, (d.length - 1 - i) / tail);
  return b;
}
let made = null;
// once the page may sound: a few ms each, on the audio's own thread, one after the other
export function soundsReady() { if (made || !AC || !globalThis.OfflineAudioContext) return; made = (async () => { for (const k in SOUNDS) BUF[k] ??= await render(k, AC.sampleRate); })().catch((e) => console.warn("update's sounds:", e)); }
export function say(name, vol = 1) { if (name !== "upd_heart") musicDuck(SOUNDS[name].s); snd(name, null, vol, 1, "cues"); }
