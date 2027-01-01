import { AC, BUF, snd } from "../sound/sound.js";

/* ---------- the sounds of the places made to explore ----------
   Made here, sample by sample, the first time one is asked for: no file. Each is a few sums of fading tones and soft noise, so what it holds can be
   measured (outings-sounds.test.ts): no click at its start, nothing that whistles, a peak with room to spare. */
const RATE = 32000, TAU = Math.PI * 2;
const made = (seconds, fn) => { const a = new Float32Array(Math.round(seconds * RATE)); fn(a); let top = 0; for (const s of a) top = Math.max(top, Math.abs(s)); for (let i = 0; i < a.length; i++) a[i] *= (0.7 / top) * Math.min(1, (a.length - i) / (0.02 * RATE)); return a; };
// one tone: its loudness, how long it takes to come (s), to fall to a third (s)
const tone = (a, f, k, rise, fall, at = 0, bend = 0) => { const from = Math.round(at * RATE); let ph = 0; for (let i = from; i < a.length; i++) { const t = (i - from) / RATE; ph += (TAU * f * (1 + bend * Math.exp(-t * 30))) / RATE; a[i] += k * Math.sin(ph) * (1 - Math.exp(-t / rise)) * Math.exp(-t / fall); } };
// noise, rubbed smooth: everything over `cut` Hz goes, twice
const noise = (a, cut, k, rise, fall, at = 0, seed = 7) => { const from = Math.round(at * RATE), g = 1 - Math.exp((-TAU * cut) / RATE); let n = seed, p = 0, q = 0; for (let i = from; i < a.length; i++) { const t = (i - from) / RATE; n = (n * 1103515245 + 12345) & 0x7fffffff; p += g * ((n / 0x3fffffff) - 1 - p); q += g * (p - q); a[i] += k * q * (1 - Math.exp(-t / rise)) * Math.exp(-t / fall); } };

// A bell as founders tune them: the hum an octave under the note, the minor third, the fifth, the octave, and what rings above; the higher, the sooner
// it dies. Each part is two tones a hair apart: that slow beat is what tells a bell from a beep
const PARTS = [[0.5, 0.55, 1], [1, 0.8, 0.8], [1.2, 0.5, 0.55], [1.5, 0.3, 0.42], [2, 0.6, 0.34], [2.5, 0.16, 0.2], [2.67, 0.14, 0.17], [3, 0.12, 0.13], [4.1, 0.08, 0.08]];
const bell = (note, last) => made(last * 1.9, (a) => { PARTS.forEach(([r, k, d], i) => { tone(a, note * r, k * 0.6, 0.002, last * d); tone(a, note * r + 0.5 + i * 0.13, k * 0.4, 0.002, last * d); }); noise(a, 2400, 0.9, 0.001, 0.02); });

// five notes that go with each other in any order, a low wooden bar for each ledge: a tone and its soft fourth partial, over the thud of two feet on stone
const SCALE = [0, 2, 4, 7, 9], A3 = 220, note = (n) => A3 * 2 ** ((SCALE[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);
const MAKE = {
  bell: () => bell(392, 2.6),
  landing: () => made(0.32, (a) => { tone(a, 82, 0.9, 0.004, 0.05, 0, 0.5); noise(a, 520, 5, 0.003, 0.045); noise(a, 1500, 0.5, 0.002, 0.012, 0.035, 31); }),
  missed: () => made(0.9, (a) => { noise(a, 420, 4, 0.14, 0.2); tone(a, 196, 0.35, 0.05, 0.25, 0.1); tone(a, 147, 0.4, 0.05, 0.3, 0.24); }),
  rung: () => made(0.16, (a) => { tone(a, 190, 0.7, 0.002, 0.022, 0, 0.3); tone(a, 415, 0.25, 0.002, 0.012); noise(a, 900, 1.6, 0.002, 0.018); }),
  leaves: () => made(0.5, (a) => { for (let i = 0; i < 7; i++) noise(a, 1700 + (i % 3) * 500, 2.4 - i * 0.24, 0.006, 0.03 + (i % 2) * 0.02, i * 0.045 + (i % 3) * 0.008, 11 + i * 17); tone(a, 120, 0.4, 0.004, 0.05); }),
  wheel: () => made(0.5, (a) => { for (let i = 0; i < 9; i++) { const at = i * 0.05 * (1 + i * 0.03); tone(a, 150 + (i % 3) * 14, 0.5 * (1 - i / 11), 0.004, 0.02, at); noise(a, 700, 1.1 * (1 - i / 11), 0.004, 0.02, at, 5 + i); } }),
};
for (let n = 0; n < 15; n++) MAKE["step" + n] = () => made(1.3, (a) => { tone(a, note(n), 0.7, 0.01, 0.34); tone(a, note(n) * 2, 0.12, 0.01, 0.2); noise(a, 420, 1.2, 0.004, 0.04); });
export const SOUNDS = Object.keys(MAKE), samples = (name) => MAKE[name]();
export { RATE };

export function play(name, at = null, vol = 1, rate = 1) {
  if (!AC) return; const key = "outing-" + name; if (!BUF[key]) { const a = samples(name), b = AC.createBuffer(1, a.length, RATE); b.copyToChannel(a, 0); BUF[key] = b; } snd(key, at, vol, rate);
}
