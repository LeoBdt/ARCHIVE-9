import { AC, BUF, snd } from "../sound/sound.js";

/* ---------- the sounds of the places made to explore ----------
   Recordings, all given to the public domain (CC0 1.0), cut, levelled and filtered for the game (sound/places/):
     stone-1..6, wood-1..6   footsteps in boots, on stone and on planks   freesound.org/s/521590, /s/521589   Fission9
     landing                 two feet on hard ground                      freesound.org/s/464489              elynch0901
     missed                  a fall into cloth                            freesound.org/s/496188              JonasTisell
     bell                    a ship's bell, one ring                      freesound.org/s/353233              Sojan
     maze-bell               a church bell                                freesound.org/s/378799              kgeshev
     bowl                    a singing bowl                               freesound.org/s/202003              ryancacophony
     harp-1..8, gather, wake, crown   harp, cymbal, gong, timpani, bells  github.com/sgossner/VSCO-2-CE       Versilian Studios
   They are fetched when one comes near a place that has some (warm), never by the game itself. */
const FILES = Object.fromEntries(Object.entries(import.meta.glob("../sound/places/*.mp3", { query: "?url", import: "default", eager: true })).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1, -4), url]));
const several = (name, n) => Array.from({ length: n }, (_, i) => `${name}-${i + 1}`);
// what has several takes, and what the game's own recordings already say
const TAKES = { stone: several("stone", 6), wood: several("wood", 6), rung: several("wood", 6), leaves: ["leaf_1", "leaf_2", "leaf_3", "leaf_4"], wheel: ["creak1", "creak2", "creak3"] };
export const RECORDED = [...Object.keys(FILES), ...Object.keys(TAKES)];
let warmed = false; const lastTake = {}, key = (name) => (FILES[name] ? "outing-" + name : name);
/** Fetches them all, once there is something to hear them with. */
export function warm() {
  if (!AC || warmed) return; warmed = true; for (const [name, url] of Object.entries(FILES)) { fetch(url).then((r) => r.arrayBuffer()).then((b) => AC.decodeAudioData(b)).then((b) => (BUF[key(name)] = b), () => { /* it stays silent */ }); }
}
// one of its takes, never the same twice in a row
function take(name) { const all = TAKES[name]; if (!all) return name; let n = Math.floor(Math.random() * (all.length - 1)); if (n >= (lastTake[name] ?? all.length)) n++; lastTake[name] = n; return all[n]; }

/* --- made here, sample by sample, until a recording takes their place (the cave, the cable car, the sunken village) ---
   Each is a few sums of fading tones and soft noise, so what it holds can be measured (outings-sounds.test.ts): no click at its start, nothing that
   whistles, a peak with room to spare. */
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

const MAKE = {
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
export const SOUNDS = Object.keys(MAKE), samples = (name) => MAKE[name]();
export { RATE };

export function play(name, at = null, vol = 1, rate = 1) {
  if (!AC) return; const one = take(name); if (!MAKE[one]) { warm(); snd(key(one), at, vol, rate); return; }
  const id = "outing-" + one; if (!BUF[id]) { const a = samples(one), b = AC.createBuffer(1, a.length, RATE); b.copyToChannel(a, 0); BUF[id] = b; } snd(id, at, vol, rate);
}
