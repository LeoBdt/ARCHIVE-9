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
  // a breath drawn in, a fifth that swells and stops short; then the blow: a deep drum, a low bell with its fifth and octave, air that settles
  gather: () => made(1.55, (a) => { for (const [f, k] of [[110, 0.5], [165, 0.4], [220.7, 0.3], [330.5, 0.16]]) tone(a, f, k, 1.25, 0.9, 0, -0.06); noise(a, 600, 3.2, 1.2, 0.5); }),
  wake: () => made(4.6, (a) => { tone(a, 48, 1.5, 0.004, 0.5, 0, 0.9); noise(a, 300, 7, 0.003, 0.14); for (const [r, k] of [[1, 0.5], [1.5, 0.34], [2, 0.3], [3, 0.16]]) PARTS.slice(0, 6).forEach(([q, l, d], i) => tone(a, 110 * r * q, k * l * 0.7, 0.006, 2.4 * d, 0.02 + r * 0.03 + i * 0.001)); noise(a, 1100, 0.8, 0.5, 1.2, 0.1); }),
  crown: () => made(4.2, (a) => { [220, 277.2, 329.6, 440, 554.4, 659.3].forEach((f, i) => { PARTS.slice(0, 5).forEach(([q, l, d]) => { tone(a, f * q, l * (0.42 - i * 0.04), 0.004, 1.9 * d, i * 0.11); tone(a, f * q + 0.7, l * (0.3 - i * 0.03), 0.004, 1.9 * d, i * 0.11); }); }); tone(a, 110, 0.5, 0.2, 1.5, 0.3); }),
  wheel: () => made(0.5, (a) => { for (let i = 0; i < 9; i++) { const at = i * 0.05 * (1 + i * 0.03); tone(a, 150 + (i % 3) * 14, 0.5 * (1 - i / 11), 0.004, 0.02, at); noise(a, 700, 1.1 * (1 - i / 11), 0.004, 0.02, at, 5 + i); } }),
  // the cave: a nest that wakes (a breath, a fifth that opens), one that goes back to sleep, all of them together
  glow: () => made(2.2, (a) => { noise(a, 700, 1.1, 0.25, 0.5); for (const [f, k, t] of [[220, 0.5, 0], [330.4, 0.4, 0.09], [440.6, 0.3, 0.18], [660, 0.12, 0.26]]) { tone(a, f, k, 0.12, 0.7, t); tone(a, f + 0.9, k * 0.7, 0.12, 0.7, t); } }),
  drowse: () => made(1.4, (a) => { noise(a, 480, 1, 0.1, 0.4); tone(a, 330, 0.4, 0.06, 0.4); tone(a, 247, 0.45, 0.08, 0.5, 0.2); tone(a, 165, 0.4, 0.1, 0.5, 0.4); }),
  vault: () => made(5.4, (a) => { noise(a, 420, 2.4, 0.9, 1.4); [110, 165, 220, 277.2, 330, 440, 554.4, 660].forEach((f, i) => { const k = 0.5 - i * 0.045; tone(a, f, k, 0.5, 2, i * 0.16); tone(a, f + 0.6 + i * 0.1, k * 0.8, 0.5, 2, i * 0.16); }); }),
  // the cable: a turn of the crank on its ratchet, the cabin that comes home, a lever, the wheel that carries the rope
  crank: () => made(0.7, (a) => { for (let i = 0; i < 6; i++) { const at = i * 0.085; tone(a, 128 + (i % 2) * 22, 0.55, 0.003, 0.03, at, 0.3); noise(a, 950, 1.3, 0.002, 0.016, at, 9 + i); } tone(a, 74, 0.5, 0.05, 0.3); }),
  dock: () => made(1.1, (a) => { tone(a, 62, 1, 0.003, 0.14, 0, 0.6); noise(a, 620, 4, 0.002, 0.05); tone(a, 196, 0.3, 0.003, 0.3, 0.02); tone(a, 293, 0.16, 0.003, 0.22, 0.02); noise(a, 800, 1.4, 0.003, 0.04, 0.16, 23); }),
  lever: () => made(0.34, (a) => { tone(a, 156, 0.8, 0.002, 0.04, 0, 0.5); noise(a, 1100, 1.8, 0.002, 0.02); tone(a, 311, 0.25, 0.002, 0.07, 0.05); noise(a, 700, 1.2, 0.002, 0.03, 0.07, 19); }),
  ride: () => made(2.4, (a) => { noise(a, 260, 3.2, 0.5, 1.2); tone(a, 98, 0.3, 0.5, 1); tone(a, 98.8, 0.3, 0.5, 1); for (let i = 0; i < 6; i++) noise(a, 540, 0.9, 0.01, 0.05, 0.2 + i * 0.32, 41 + i); }),
  // the sunken village: a sluice that gives, the water that goes, its great bell
  sluice: () => made(1.5, (a) => { for (let i = 0; i < 7; i++) tone(a, 92 + (i % 3) * 17, 0.5, 0.02, 0.09, i * 0.13, 0.15); noise(a, 380, 3, 0.03, 0.5); tone(a, 55, 0.7, 0.3, 0.5, 0.7); }),
  drain: () => made(6.4, (a) => { noise(a, 520, 5, 1, 2.2); noise(a, 1300, 0.7, 1.4, 1.8, 0.2, 77); noise(a, 120, 6, 0.8, 2.4, 0, 5); for (let i = 0; i < 9; i++) tone(a, 150 + ((i * 53) % 90), 0.16, 0.03, 0.12, 0.8 + i * 0.45, 0.4); }),
  splash: () => made(0.7, (a) => { noise(a, 560, 3, 0.006, 0.09); noise(a, 420, 3, 0.02, 0.2, 0.04, 13); tone(a, 190, 0.3, 0.01, 0.06, 0.03, 0.5); }),
  toll: () => bell(174.6, 4.2),
};
for (let n = 0; n < 15; n++) MAKE["step" + n] = () => made(1.3, (a) => { tone(a, note(n), 0.7, 0.01, 0.34); tone(a, note(n) * 2, 0.12, 0.01, 0.2); noise(a, 420, 1.2, 0.004, 0.04); });
export const SOUNDS = Object.keys(MAKE), samples = (name) => MAKE[name]();
export { RATE };

export function play(name, at = null, vol = 1, rate = 1) {
  if (!AC) return; const key = "outing-" + name; if (!BUF[key]) { const a = samples(name), b = AC.createBuffer(1, a.length, RATE); b.copyToChannel(a, 0); BUF[key] = b; } snd(key, at, vol, rate);
}
