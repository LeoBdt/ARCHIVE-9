// The ambience: five parts of about 3 minutes, each with its own key and five movements, ported from the validated mockup.
// The whole loop is written once from a fixed seed, so it is the same fifteen minutes every time.
import { srand } from "./gfx.ts";
import { audio, bass, bell, busTo, ep, lead, makeBus, PENTA, pluck, routed, seqBass, soundInit, swell, synth, thump, tick, tone, voice, wash, type Bus } from "./sound.ts";

export const PART_LEN = 180;
/** In the order they play, with the keys Admin › Le direct uses to switch them off. */
export const PART_KEYS = ["idle", "circuits", "orbit", "cloud", "back"] as const;

const VO = {
  Dmaj9: { b: 38, p: [50, 57, 61, 64, 66] },
  Bm9: { b: 35, p: [47, 54, 57, 61, 62] },
  Gmaj9: { b: 31, p: [43, 50, 54, 57, 59] },
  Asus: { b: 33, p: [45, 52, 55, 59, 62] },
  Em9: { b: 40, p: [52, 55, 59, 62, 66] },
  Cmaj9: { b: 36, p: [48, 55, 59, 62, 64] },
  Am9: { b: 33, p: [45, 52, 55, 59, 60] },
  Bsus: { b: 35, p: [47, 54, 57, 59, 64] },
  Fsm11: { b: 30, p: [42, 49, 52, 57, 59] },
  Gs11: { b: 31, p: [43, 50, 54, 57, 61] },
  Em11: { b: 40, p: [52, 55, 57, 62, 66] },
  Bm11: { b: 35, p: [47, 52, 54, 57, 62] },
  Dsus2: { b: 38, p: [50, 52, 57, 62, 64] },
  A69: { b: 33, p: [45, 52, 54, 59, 61] },
  Fsm7: { b: 30, p: [42, 49, 52, 57, 61] },
} as const;
type Chord = keyof typeof VO;
type Prog = "A" | "B" | "C";

interface Part {
  len: number;
  scale: readonly number[];
  cut: readonly [number, number];
  progs: Record<Prog, readonly Chord[]>;
  /** Movements: progression, how many chords, layers, intensity 0..1. */
  form: readonly (readonly [Prog, number, string, number])[];
}

/** Each part: chord length, three progressions, and a form of movements. */
const PARTS: readonly Part[] = [
  { len: 7.5, scale: PENTA, cut: [450, 1100], progs: { A: ["Dmaj9", "Bm9", "Gmaj9", "Asus"], B: ["Bm9", "Gmaj9", "Dmaj9", "A69"], C: ["Em9", "Gmaj9", "Dsus2", "Asus"] },
    form: [["A", 4, "pad bass wash bells", 0.1], ["A", 6, "pad bass voice glass bells", 0.35], ["B", 6, "pad bass voice glass slowArp", 0.6], ["C", 4, "pad bass choir swells glass", 0.8], ["A", 4, "pad bass voice wash", 0.2]] },
  { len: 6, scale: [64, 67, 69, 71, 74, 76, 79, 81], cut: [300, 1000], progs: { A: ["Em9", "Cmaj9", "Am9", "Bsus"], B: ["Cmaj9", "Dsus2", "Em9", "Em11"], C: ["Am9", "Bsus", "Cmaj9", "Bsus"] },
    form: [["A", 4, "pad bass bleeps scanner", 0.1], ["A", 8, "pad seq hats bleeps plucks", 0.45], ["B", 8, "pad seq2 hats plucks motif", 0.75], ["C", 6, "pad bass bleeps swells scanner", 0.4], ["A", 4, "pad seq hats plucks", 0.55]] },
  { len: 6, scale: [71, 74, 76, 78, 81, 83, 86], cut: [700, 1900], progs: { A: ["Bm9", "Em9", "Gmaj9", "Fsm11"], B: ["Gmaj9", "A69", "Bm9", "Bm11"], C: ["Em9", "Fsm7", "Gmaj9", "A69"] },
    form: [["A", 4, "pad bass beatSoft hats", 0.15], ["A", 8, "pad bass beat hats synco lead", 0.5], ["B", 8, "pad bass beat hats synco leadBusy arp", 0.85], ["C", 6, "pad bass choir motif swells", 0.4], ["A", 4, "pad bass beat hats lead", 0.5]] },
  { len: 10, scale: [67, 69, 71, 74, 76, 79, 81, 83, 86, 88], cut: [1200, 3200], progs: { A: ["Gs11", "Em11", "Bm11", "Dsus2"], B: ["Cmaj9", "Gs11", "Am9", "Dsus2"], C: ["Em11", "Dsus2", "Cmaj9", "Gs11"] },
    form: [["A", 4, "pad wash rainLight", 0.1], ["A", 4, "pad rain choir swells", 0.4], ["B", 4, "pad rain choir glass bass", 0.6], ["C", 4, "pad rainDense swells choir bass", 0.9], ["A", 2, "pad wash rainLight", 0.2]] },
  { len: 7.5, scale: PENTA, cut: [500, 1200], progs: { A: ["Gmaj9", "A69", "Fsm7", "Bm9"], B: ["Gmaj9", "Em9", "Gmaj9", "Asus"], C: ["Dmaj9", "Bm9", "Em9", "A69"] },
    form: [["A", 4, "pad bass epSparse voice", 0.15], ["A", 6, "pad bass ep voice bells", 0.4], ["C", 6, "pad bass epFull glass motif", 0.7], ["B", 4, "pad bass ep choir", 0.5], ["B", 4, "pad bass epSparse voice", 0.2]] },
];
const MOTIFS = [
  [[0, 81], [2, 78], [4, 76], [6, 74], [10, 76], [12, 81], [13, 83]],
  [[0, 86], [3, 83], [6, 81], [8, 78], [12, 76], [14, 74]],
] as const;

interface Step {
  key: Chord;
  mv: number;
  k: number;
  layers: Set<string>;
  int: number;
}
/** Every part flattened into its chords, with the movement each chord belongs to. */
const SEQ: Step[][] = PARTS.map((part) => {
  const seq: Step[] = [];
  part.form.forEach(([prog, n, layers, int], mv) => {
    for (let k = 0; k < n; k++) seq.push({ key: part.progs[prog][k % 4] ?? "Dmaj9", mv, k, layers: new Set(layers.split(" ")), int });
  });
  return seq;
});

/** When a chord starts, from a position in the full 15 minutes. */
function chordStart(pos: number): number {
  const p = Math.min(4, Math.floor(pos / PART_LEN));
  const part = PARTS[p];
  if (!part) return 0;
  const n = SEQ[p]?.length ?? 1;
  const i = Math.min(n - 1, Math.floor((pos - p * PART_LEN) / part.len));
  return p * PART_LEN + i * part.len;
}

type Ev = readonly [number, (d: number) => void];

function buildAmbient(): Ev[] {
  const r = srand(2026);
  const ev: [number, (d: number) => void][] = [];
  const add = (t: number, f: (d: number) => void) => ev.push([t, f]);
  const pick1 = <T>(a: readonly T[]): T => a[Math.floor(r() * a.length)] as T;
  let deg = 2;
  PARTS.forEach((part, p) => {
    const T0 = p * PART_LEN, L = part.len, sc = part.scale;
    (SEQ[p] ?? []).forEach(({ key, mv, k, layers: has, int }, i) => {
      const ch = VO[key], t = T0 + i * L, up = ch.p.map((m) => m + 12);
      const at = (j: number) => up[j] ?? up[0] ?? 62;
      if (has.has("pad")) {
        const pad = p === 3 ? up : ch.p, to = part.cut[0] + (part.cut[1] - part.cut[0]) * (0.4 + 0.6 * int);
        add(t, (d) => {
          synth(pad, L + 2.6, { delay: d, from: part.cut[0], to, close: part.cut[0], open: 0.55, vol: (p === 3 ? 0.04 : p === 1 ? 0.035 : 0.05) * (0.8 + 0.4 * int), att: p === 1 ? 1.2 : 2.4, rel: 2.8, lfo: p === 3 ? 0.08 : 0.11, q: p === 1 ? 10 : 7, rev: 1 });
        });
      }
      if (has.has("bass")) add(t, (d) => {
        bass(ch.b, L + 0.8, { delay: d, vol: ([0.16, 0.1, 0.2, 0.1, 0.16][p] ?? 0.1) * (0.8 + 0.3 * int), att: 1, rel: 1.2 });
      });
      if (has.has("wash") && (p === 3 || i % 2)) add(t + 1, (d) => {
        wash(p === 3 ? L + 2 : 12, { delay: d, from: p === 3 ? 250 : 300, to: p === 3 ? 1100 : 1400, vol: 0.035, rev: 0.9 });
      });
      if (has.has("bells")) for (let s = 0; s < 16; s++) if (r() < 0.05) {
        const m = pick1(sc) + 12;
        add(t + (s * L) / 16, (d) => {
          bell(m, { delay: d, vol: 0.03, dur: 2.4 });
        });
      }
      if (has.has("voice") && k % 2 === 0) add(t + 0.5, (d) => {
        voice(ch.p.slice(2).map((m) => m + 12), L * 1.6, { delay: d, vol: 0.07, att: 3, rel: 4, open: 0.5, span: p === 4 ? 0.3 : 1 });
      });
      if (has.has("choir") && k % 2 === 0) add(t + 0.3, (d) => {
        voice(ch.p.slice(1, 4).map((m) => m + 12), L * 1.4, { delay: d, vol: 0.09, att: 3, rel: 4, open: 0.5 });
      });
      if (has.has("glass") && k % 2 === 1) {
        const ms = [pick1(sc), pick1(sc), pick1(sc)].map((m) => m + 12).sort((a, b) => (mv % 2 ? a - b : b - a));
        ms.forEach((m, j) => {
          add(t + 0.8 + (j * L) / 5, (d) => {
            bell(m, { delay: d, vol: 0.04, dur: 3 });
          });
        });
      }
      if (has.has("slowArp")) [0, 2, 4, 3, 1, 2, 4, 3].forEach((j, s) => {
        if (r() < 0.8) add(t + (s * L) / 8, (d) => {
          pluck(at(j), { delay: d, vol: 0.03, wet: 0.6, rev: 0.5 });
        });
      });
      if (has.has("swells") && k % 2 === 1) {
        const m = pick1(sc);
        add(t + L - 2.5, (d) => {
          swell(m, 2.5, { delay: d, vol: 0.05 });
        });
      }
      if (has.has("scanner") && k % 2 === 0) add(t + 2, (d) => {
        tone(1800, 1.6, { type: "sine", to: 2700, vol: 0.008, att: 0.5, rev: 0.9, delay: d });
      });
      const steps = Math.round(L / 0.25);
      if (has.has("bleeps")) for (let s = 0; s < steps; s++) if (r() < 0.06) {
        const base = 1800 + r() * 2200;
        add(t + s * 0.25, (d) => {
          for (let j = 0; j < 3; j++) tone(base * (1 + j * 0.25), 0.03, { type: "sine", vol: 0.012, delay: d + j * 0.07, rev: 0.5 });
        });
      }
      if (has.has("seq") || has.has("seq2")) {
        const pat = has.has("seq2") ? [0, 7, 12, 7, 14, 7, 12, 19] : [0, 12, 7, 12, 0, 12, 7, 14];
        for (let s = 0; s < steps; s++) {
          const ts = t + s * 0.25, peak = 500 + 1300 * int * (0.5 + 0.5 * Math.sin(ts * 0.35)) + 200;
          add(ts, (d) => {
            seqBass(ch.b + (pat[s % 8] ?? 0), { delay: d, peak, vol: s % 4 === 0 ? 0.075 : 0.055 });
          });
        }
      }
      if (has.has("hats")) {
        const beat = p === 2 ? 0.75 : 0.5;
        for (let b = 0; b * beat < L - 0.01; b++) add(t + b * beat + beat / 2, (d) => {
          tick({ delay: d, vol: b % 2 ? 0.02 : 0.012 });
        });
      }
      if (has.has("plucks")) for (let s = 0; s < steps; s++) if (r() < 0.16) {
        const m = pick1(sc);
        add(t + s * 0.25, (d) => {
          pluck(m, { delay: d, vol: 0.035, wet: 0.6, rev: 0.4 });
        });
      }
      if (has.has("motif")) for (const [s, m] of MOTIFS[(i + mv) % 2] ?? []) add(t + (s * L) / 16, (d) => {
        bell(m, { delay: d, vol: 0.045, dur: 2 });
      });
      if (has.has("beat") || has.has("beatSoft")) for (let b = 0; b < L / 0.75 - 0.01; b++) {
        const tb = t + b * 0.75;
        if (has.has("beat") && b % 2 === 0) {
          add(tb, (d) => {
            thump({ delay: d, vol: 0.24 });
          });
          add(tb + 0.2, (d) => {
            thump({ delay: d, vol: 0.1 });
          });
        }
        if (has.has("beatSoft") && b % 4 === 0) add(tb, (d) => {
          thump({ delay: d, vol: 0.14 });
        });
      }
      if (has.has("synco")) for (const b of [1.5, 5.5]) add(t + b * 0.75, (d) => {
        seqBass(ch.b + 12, { delay: d, peak: 900, dur: 0.5, vol: 0.05 });
      });
      if (has.has("lead") || has.has("leadBusy")) {
        const lens = has.has("leadBusy") ? [0.5, 0.5, 1, 1, 1.5] : [1, 1, 1.5, 2];
        const notes: [number, number, number][] = [];
        let b = 0;
        while (b < 7.5) {
          deg = Math.max(0, Math.min(sc.length - 1, deg + pick1([-2, -1, -1, 1, 1, 2, 0])));
          const len = pick1(lens);
          notes.push([b * 0.75, sc[deg] ?? 74, Math.min(len, 8 - b) * 0.75]);
          b += len;
        }
        add(t, (d) => {
          lead(notes, { delay: d, vol: 0.042, cut: has.has("leadBusy") ? 2200 : 1700 });
        });
      }
      if (has.has("arp")) [0, 2, 4, 2, 1, 3, 4, 3, 0, 2, 4, 2, 1, 3, 4, 3].forEach((j, s) => {
        add(t + (s * L) / 16, (d) => {
          pluck(at(j), { delay: d, vol: 0.028, wet: 0.5, rev: 0.3 });
        });
      });
      for (const [name, n] of [["rainLight", 10], ["rain", 24], ["rainDense", 40]] as const) if (has.has(name)) for (let j = 0; j < n; j++) {
        const ts = t + r() * L, m = pick1(sc), v = 0.015 + r() * 0.02;
        add(ts, (d) => {
          pluck(m, { delay: d, vol: v, wet: 0.7, rev: 0.8 });
        });
      }
      for (const [name, skip] of [["epSparse", 0.5], ["ep", 0.15], ["epFull", 0]] as const) if (has.has(name)) {
        [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 4, 2].forEach((j, s) => {
          if (s > 0 && r() < skip) return;
          add(t + (s * L) / 12, (d) => {
            ep(at(j), { delay: d, vol: s === 0 ? 0.065 : 0.045 });
          });
        });
        if (name === "epFull") add(t, (d) => {
          ep(ch.p[0], { delay: d, vol: 0.05, dur: 3 });
        });
      }
    });
    // A soft, tonal rise into the next part.
    add(T0 + PART_LEN - 3, (d) => {
      for (const m of [74, 81, 86]) swell(m, 3, { delay: d, vol: 0.025 });
      wash(3.2, { delay: d, from: 500, to: 2500, open: 0.95, vol: 0.03, att: 2.6, rel: 0.5 });
    });
  });
  return ev.sort((a, b) => a[0] - b[0]);
}

const AMB = {
  on: false,
  bus: null as Bus | null,
  /** The loop's start, in audio time. */
  t0: 0,
  idx: 0,
  loop: 0,
  timer: 0,
  full: null as Ev[] | null,
  /** The enabled parts, back to back. */
  ev: [] as Ev[],
  parts: [0, 1, 2, 3, 4] as number[],
  vol: 0.85,
};
const loopLen = () => AMB.parts.length * PART_LEN;

/** Keeps only the parts switched on, played back to back. */
function arrange(parts: number[]): void {
  AMB.full ??= buildAmbient();
  AMB.parts = parts.length ? parts : [0];
  AMB.ev = [];
  AMB.parts.forEach((p, i) => {
    for (const [t, f] of AMB.full ?? []) if (t >= p * PART_LEN && t < (p + 1) * PART_LEN) AMB.ev.push([t - p * PART_LEN + i * PART_LEN, f]);
  });
}

/** Where the music is in its loop, in seconds. */
export function ambPos(): number {
  const c = audio();
  if (!AMB.on || !c) return 0;
  const len = loopLen();
  return (((c.currentTime - AMB.t0) % len) + len) % len;
}
/** The part playing, by its Admin key. */
export function ambPart(): string | null {
  if (!AMB.on) return null;
  return PART_KEYS[AMB.parts[Math.floor(ambPos() / PART_LEN)] ?? 0] ?? null;
}

/** Schedules what falls in the next 1.2 s. */
function ambTick(): void {
  const c = audio();
  if (!AMB.on || !c || !AMB.ev.length) return;
  const now = c.currentTime;
  routed(AMB.bus, () => {
    for (;;) {
      const e = AMB.ev[AMB.idx];
      if (!e) break;
      const when = AMB.t0 + AMB.loop * loopLen() + e[0];
      if (when > now + 1.2) break;
      if (when >= now - 0.05) e[1](when - now);
      if (++AMB.idx >= AMB.ev.length) {
        AMB.idx = 0;
        AMB.loop++;
      }
    }
  });
}

/** Starts the music, from a chord so the pad is always there. `vol` is 0..1. */
export function ambStart(vol: number, parts: readonly string[] = PART_KEYS, from = 0): boolean {
  if (!soundInit()) return false;
  const c = audio();
  if (!c) return false;
  ambStop();
  arrange(PART_KEYS.flatMap((k, i) => (parts.includes(k) ? [i] : [])));
  const len = loopLen();
  const pos = ((from % len) + len) % len;
  const i = Math.floor(pos / PART_LEN);
  const p = AMB.parts[i] ?? 0;
  const start = chordStart(p * PART_LEN + (pos - i * PART_LEN)) - p * PART_LEN + i * PART_LEN;
  AMB.vol = 0.85 * vol;
  AMB.bus = makeBus(0, true);
  if (!AMB.bus) return false;
  busTo(AMB.bus, AMB.vol, 1.2);
  AMB.t0 = c.currentTime - start;
  AMB.loop = 0;
  AMB.idx = Math.max(0, AMB.ev.findIndex((e) => e[0] >= start));
  AMB.on = true;
  ambTick();
  AMB.timer = window.setInterval(ambTick, 200);
  return true;
}

export function ambStop(): void {
  const b = AMB.bus;
  if (!b) return;
  AMB.on = false;
  window.clearInterval(AMB.timer);
  AMB.bus = null;
  busTo(b, 0, 0.8);
  window.setTimeout(() => {
    for (const n of [b.g, b.f, b.r]) n.disconnect();
  }, 1500);
}
export const ambOn = () => AMB.on;

export function ambVolume(vol: number): void {
  AMB.vol = 0.85 * vol;
  if (AMB.bus) busTo(AMB.bus, AMB.vol, 0.5);
}

/** The music steps back while an event sound plays. */
export function duck(): void {
  const b = AMB.bus;
  const c = audio();
  if (!AMB.on || !b || !c) return;
  const now = c.currentTime;
  for (const n of [b.g, b.f, b.r]) {
    n.gain.cancelScheduledValues(now);
    n.gain.setValueAtTime(n.gain.value, now);
    n.gain.linearRampToValueAtTime(AMB.vol * 0.4, now + 0.08);
    n.gain.setValueAtTime(AMB.vol * 0.4, now + 1.4);
    n.gain.linearRampToValueAtTime(AMB.vol, now + 3.2);
  }
}
