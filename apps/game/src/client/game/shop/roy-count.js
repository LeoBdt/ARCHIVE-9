/* ---------- the purse's own counter and its two sounds: ROY that come in, ROY that go ----------
   Both sounds are made here, sample by sample: short taps on metal (a coin's partials are not whole multiples), higher and higher when you are
   paid, two low ones going down when you pay. */
export const COUNT_S = 0.9; // seconds: as long as the sound of being paid
/** What the purse shows `s` seconds after it began to move: fast at first, then it settles. */
export const countAt = (from, to, s) => { const k = Math.min(1, Math.max(0, s / COUNT_S)); return Math.round(from + (to - from) * (1 - (1 - k) ** 3)); };

// [Hz, seconds after the start, level]
const PAID = [[1175, 0, 0.55], [1480, 0.11, 0.65], [1760, 0.22, 0.75], [2349, 0.36, 1]];
const SPENT = [[988, 0, 1], [740, 0.1, 0.8]];
const PARTIALS = [[1, 1, 0.16], [2.76, 0.32, 0.07], [5.4, 0.12, 0.03]]; // [multiple, level, seconds to fall to a third]
const render = (notes, tail, peak) => (rate) => {
  const out = new Float32Array(Math.ceil((notes.at(-1)[1] + tail) * rate));
  for (const [hz, at, level] of notes) for (const [times, part, fall] of PARTIALS) {
    const from = Math.round(at * rate), w = (2 * Math.PI * hz * times) / rate; if (hz * times > rate / 2) continue;
    for (let i = from; i < out.length; i++) { const t = (i - from) / rate; out[i] += Math.sin(w * (i - from)) * level * part * Math.min(1, t / 0.002) * Math.exp(-t / fall); }
  }
  // the last 30 ms go down to nothing: no click where it is cut
  const end = Math.round(0.03 * rate); for (let i = 1; i <= end; i++) out[out.length - i] *= (i - 1) / end;
  const top = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0); return out.map((v) => (v * peak) / top);
};
/** By the names they have among the game's samples (BUF). */
export const PURSE_SOUNDS = { roy_paid: render(PAID, 0.55, 0.5), roy_spent: render(SPENT, 0.35, 0.5) };
