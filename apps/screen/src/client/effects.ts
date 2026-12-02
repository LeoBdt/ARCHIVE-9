// One sound per event, all in D major like the music, ported from the validated mockup.
// The keys are the ones of Admin › Le direct's animation table.
import { srand } from "./gfx.ts";
import { bass, bell, buses, hiss, jingle, NOTE, PENTA, pluck, routed, seqBass, soundInit, sus, swell, synth, thump, tick, tone, voice, wash } from "./sound.ts";

/** Metal on metal. */
function clank(delay = 0): void {
  tone(NOTE(84), 0.25, { type: "square", vol: 0.025, delay });
  tone(NOTE(84) * 2.76, 0.18, { type: "sine", vol: 0.03, rev: 0.3, delay });
  hiss(0.04, { type: "bandpass", f: 2500, q: 3, vol: 0.1, delay });
  thump({ vol: 0.12, delay });
}
const penta = (j: number) => (PENTA[j % 11] ?? 62) + 12 * Math.floor(j / 11);
/** When the bubbles' count, eased in from 0.2 s to 2.4 s, reaches `share` of its end. */
function bubbleTime(share: number): number {
  const u = share < 0.5 ? Math.cbrt(share / 4) : 1 - Math.cbrt(2 * (1 - share)) / 2;
  return 0.2 + 2.2 * u;
}

export const EFFECTS = {
  info() {
    pluck(81, { vol: 0.09, wet: 0.4, rev: 0.3 });
    pluck(86, { vol: 0.09, wet: 0.4, rev: 0.3, delay: 0.09 });
    bell(93, { vol: 0.03, dur: 1, delay: 0.18 });
    tick({ vol: 0.03 });
  },
  burst() {
    PENTA.slice(0, 9).forEach((m, i) => {
      pluck(m, { vol: 0.07, wet: 0.3, rev: 0.3, delay: i * 0.055 });
    });
    [86, 90, 93].forEach((m, i) => {
      bell(m, { vol: 0.05, dur: 1.4, delay: 0.55 + i * 0.03 });
    });
    thump({ vol: 0.25, delay: 0.55 });
  },
  firstFact() {
    hiss(0.4, { type: "bandpass", f: 500, to: 3000, q: 1.5, vol: 0.12, swell: true });
    for (let i = 0; i < 3; i++) hiss(0.05, { type: "highpass", f: 3000, vol: 0.08, delay: 0.45 + i * 0.08 });
    thump({ vol: 0.5, delay: 0.95 });
    hiss(0.15, { f: 600, vol: 0.25, delay: 0.95 });
    bell(81, { vol: 0.06, dur: 1.4, delay: 1.1 });
    bell(86, { vol: 0.06, dur: 1.8, delay: 1.2 });
  },
  relationUp() {
    [74, 78, 81].forEach((m, i) => {
      pluck(m, { vol: 0.09, delay: i * 0.09, wet: 0.3, rev: 0.3 });
    });
    bell(86, { vol: 0.09, dur: 1.6, delay: 0.27 });
    bell(93, { vol: 0.035, dur: 1.2, delay: 0.36 });
    synth([62, 66, 69], 1.4, { delay: 0.27, from: 800, to: 3000, close: 900, open: 0.3, vol: 0.04, att: 0.03, rel: 1, rev: 0.6 });
  },
  relationDown() {
    [74, 69, 65, 62].forEach((m, i) => {
      tone(NOTE(m), 0.4, { type: "triangle", to: NOTE(m) * 0.94, vol: 0.1, delay: i * 0.16, att: 0.006, rev: 0.3 });
    });
    thump({ vol: 0.3, delay: 0.64 });
    synth([50, 53, 57], 1.6, { delay: 0.64, from: 700, to: 250, open: 1, vol: 0.04, att: 0.02, rel: 1.1, rev: 0.6 });
  },
  skill() {
    tone(NOTE(50), 0.55, { type: "sawtooth", to: NOTE(86), vol: 0.03 });
    hiss(0.55, { type: "bandpass", f: 400, to: 6000, q: 3, vol: 0.08, swell: true });
    [74, 78, 81, 86, 90].forEach((m, i) => {
      pluck(m, { vol: 0.07, delay: 0.5 + i * 0.06, wet: 0.4, rev: 0.3 });
    });
    synth([62, 66, 69, 74], 2, { delay: 0.55, from: 600, to: 3500, close: 800, open: 0.3, vol: 0.05, att: 0.05, rel: 1.4, rev: 0.8 });
    bell(98, { vol: 0.05, dur: 1.6, delay: 0.85 });
  },
  midday() {
    voice([62, 66, 69], 3.4, { vol: 0.2, att: 0.6, rel: 1.6, open: 0.45 });
    bell(81, { vol: 0.045, dur: 2, delay: 0.6 });
    bell(86, { vol: 0.045, dur: 2.4, delay: 1.1 });
    sus(NOTE(38), 3, { vol: 0.1, att: 0.8, rel: 1.5 });
  },
  evening() {
    synth([26, 38], 3, { from: 120, to: 1400, close: 150, open: 0.25, q: 5, vol: 0.07, att: 0.05, rel: 2, sub: 26, rev: 0.9 });
    voice([57, 62, 66], 5, { vol: 0.2, att: 1, rel: 2.4, open: 0.5, delay: 0.3 });
    bell(74, { vol: 0.05, dur: 3, delay: 0.8 });
    bell(81, { vol: 0.04, dur: 3, delay: 1.4 });
    wash(5, { from: 300, to: 1500, vol: 0.05, rev: 0.8 });
  },
  tidy() {
    for (let i = 0; i < 3; i++) wash(0.32, { delay: i * 0.26, from: i % 2 ? 1600 : 700, to: i % 2 ? 700 : 1800, open: 0.9, q: 1, vol: 0.09, att: 0.06, rel: 0.2, lfo: 0.1 });
    [74, 76, 78, 81].forEach((m, i) => {
      pluck(m, { vol: 0.06, delay: 0.9 + i * 0.11 });
      tone(260, 0.05, { type: "sine", to: 140, vol: 0.1, delay: 0.95 + i * 0.11 });
    });
    thump({ vol: 0.28, delay: 1.4 });
    for (let i = 0; i < 9; i++) bell(86 + (PENTA[i % 5] ?? 62) - 62 + (i > 4 ? 12 : 0), { vol: 0.03, dur: 0.5, delay: 1.55 + i * 0.035 });
    bell(98, { vol: 0.06, dur: 2, delay: 1.9 });
    bell(105, { vol: 0.025, dur: 1.5, delay: 1.95 });
  },
  milestone() {
    [62, 66, 69, 74].forEach((m, i) => {
      pluck(m, { vol: 0.1, delay: i * 0.11, wet: 0.4 });
    });
    thump({ vol: 0.4, delay: 0.45 });
    synth([50, 57, 62, 66, 69, 74], 2.8, { delay: 0.45, from: 700, to: 4000, close: 900, open: 0.25, vol: 0.07, att: 0.03, rel: 1.8, sub: 38, rev: 0.9 });
    [86, 93, 98, 102].forEach((m, i) => {
      bell(m, { vol: 0.05, dur: 1.8, delay: 0.5 + i * 0.12 });
    });
  },
  // The milestones, each timed on its own animation.
  puzzle() {
    for (let i = 0; i < 49; i += 2) {
      const d = 0.68 + i * 0.062;
      pluck(penta(i / 2), { vol: 0.04, wet: 0.25, delay: d });
      tick({ vol: 0.012, delay: d });
    }
    swell(81, 0.4, { vol: 0.05, delay: 3.6 });
    thump({ vol: 0.5, delay: 4 });
    bass(38, 2.4, { vol: 0.26, att: 0.01, rel: 1.4, delay: 4 });
    clank(4);
    synth([50, 57, 62, 66, 69, 74], 2.8, { delay: 4, from: 600, to: 3800, close: 900, open: 0.3, vol: 0.06, att: 0.03, rel: 1.8, rev: 0.9 });
    voice([62, 66, 69], 2.6, { vol: 0.14, att: 0.3, rel: 1.4, delay: 4 });
    [93, 98, 102].forEach((m, i) => {
      bell(m, { vol: 0.04, dur: 1.2, delay: 4.1 + i * 0.08 });
    });
    bell(88, { vol: 0.06, dur: 1.4, delay: 4.55 });
    pluck(74, { vol: 0.08, delay: 4.55 });
  },
  tower() {
    [62, 64, 66, 67, 69, 71, 73, 74, 76, 78].forEach((m, f) => {
      const d = 0.53 + f * 0.3;
      thump({ vol: 0.22, delay: d });
      pluck(m, { vol: 0.07, wet: 0.3, delay: d });
      tick({ vol: 0.015, delay: d });
    });
    tone(200, 0.5, { type: "sawtooth", to: 800, vol: 0.018, delay: 3.4 });
    swell(86, 0.5, { vol: 0.04, delay: 3.4 });
    thump({ vol: 0.55, delay: 3.9 });
    bass(38, 3.4, { vol: 0.28, att: 0.01, rel: 2, delay: 3.9 });
    synth([50, 57, 62, 66, 69, 73, 76], 3.6, { delay: 3.9, from: 500, to: 4000, close: 1000, open: 0.3, vol: 0.06, att: 0.05, rel: 2.2, sub: 38 });
    wash(1.2, { from: 600, to: 3000, vol: 0.05, att: 0.1, rel: 0.8, delay: 3.9 });
    [90, 93, 98].forEach((m, i) => {
      bell(m, { vol: 0.045, dur: 1.6, delay: 4.05 + i * 0.1 });
    });
    tone(120, 0.5, { type: "square", vol: 0.012, delay: 4.3 });
    bell(88, { vol: 0.05, dur: 1.2, delay: 4.65 });
  },
  constellation() {
    tone(1200, 1.2, { type: "sine", to: 200, vol: 0.05 });
    hiss(1.2, { type: "bandpass", f: 2200, to: 300, q: 1.5, vol: 0.08 });
    for (let k = 0; k < 12; k++) bell((PENTA[k % 11] ?? 62) + 12, { vol: 0.028, dur: 0.6, delay: 1.2 + k * 0.1 });
    swell(86, 0.3, { vol: 0.06, delay: 2.1 });
    hiss(0.3, { type: "bandpass", f: 400, to: 6000, q: 2, vol: 0.08, swell: true, delay: 2.1 });
    thump({ vol: 0.6, delay: 2.4 });
    tone(NOTE(26), 1.5, { type: "sine", to: 24, vol: 0.7, delay: 2.4 });
    hiss(1.2, { f: 1200, to: 100, vol: 0.25, rev: 0.6, delay: 2.4 });
    synth([50, 57, 62, 66, 69, 73, 76], 3.6, { delay: 2.4, from: 600, to: 4200, close: 1000, open: 0.25, vol: 0.065, att: 0.03, rel: 2.2, sub: 38 });
    voice([62, 66, 69], 3.6, { vol: 0.18, att: 0.3, rel: 2, delay: 2.4 });
    [98, 102, 105].forEach((m, i) => {
      bell(m, { vol: 0.04, dur: 1.6, delay: 2.5 + i * 0.1 });
    });
    for (let k = 0; k < 10; k++) {
      const d = 3 + k * 0.35;
      thump({ vol: 0.12, delay: d });
      hiss(0.2, { type: "highpass", f: 3500, vol: 0.03, delay: d });
      bell((PENTA[(k * 3) % 11] ?? 62) + 24, { vol: 0.03, dur: 0.7, delay: d + 0.05 });
    }
    [98, 95, 93, 90, 86, 83].forEach((m, i) => {
      bell(m, { vol: 0.03, dur: 0.6, delay: 6.6 + i * 0.06 });
    });
  },
  workbench() {
    tone(NOTE(62), 1, { type: "triangle", to: NOTE(74), vol: 0.03, delay: 0.8 });
    hiss(1, { type: "bandpass", f: 800, to: 2400, q: 2, vol: 0.05, swell: true, delay: 0.8 });
    clank(1.9);
    thump({ vol: 0.35, delay: 1.9 });
    bell(86, { vol: 0.05, dur: 1, delay: 1.9 });
    tone(3000, 0.015, { type: "square", vol: 0.03, delay: 2.2 });
    sus(110, 4.6, { type: "sawtooth", vol: 0.006, att: 0.1, rel: 0.4, delay: 2.2 });
    for (let i = 0; i < 9; i++) tone(2300 + (i % 4) * 180, 0.015, { type: "square", vol: 0.01, delay: 2.4 + i * 0.05 });
    thump({ vol: 0.45, delay: 2.85 });
    tone(180, 0.2, { type: "triangle", to: 120, vol: 0.08, delay: 2.85 });
    [62, 66, 69, 74].forEach((m, i) => {
      pluck(m, { vol: 0.08, delay: 2.9 + i * 0.06, wet: 0.3 });
    });
    bell(90, { vol: 0.05, dur: 1.4, delay: 3.15 });
  },
  bubbles() {
    // A bloop every five bubbles, climbing, then one big pop.
    for (let j = 1; j < 20; j++) {
      const m = penta(j);
      tone(NOTE(m), 0.07, { type: "sine", to: NOTE(m) * 1.5, vol: 0.03, rev: 0.2, delay: bubbleTime(j / 20) });
    }
    tone(300, 0.7, { type: "sine", to: 1200, vol: 0.05, delay: 2.6 });
    hiss(0.7, { type: "bandpass", f: 500, to: 3000, q: 2, vol: 0.05, swell: true, delay: 2.6 });
    thump({ vol: 0.35, delay: 3.3 });
    tone(NOTE(74), 0.15, { type: "sine", to: NOTE(86), vol: 0.12, delay: 3.3 });
    synth([50, 57, 62, 66, 69, 74], 2.6, { delay: 3.3, from: 700, to: 3500, close: 900, open: 0.3, vol: 0.05, att: 0.03, rel: 1.6 });
    voice([62, 66, 69], 2.4, { vol: 0.14, att: 0.2, rel: 1.4, open: 0.4, delay: 3.3 });
    bell(93, { vol: 0.04, dur: 1.4, delay: 3.5 });
  },
  medal() {
    sus(NOTE(33), 0.7, { type: "sawtooth", vol: 0.02, att: 0.1, rel: 0.1, delay: 0.4 });
    hiss(0.7, { f: 400, vol: 0.06, swell: true, delay: 0.4 });
    thump({ vol: 0.7, delay: 1.1 });
    tone(NOTE(26), 1, { type: "sine", to: 24, vol: 0.6, delay: 1.1 });
    tone(NOTE(84), 2, { type: "sine", vol: 0.05, rev: 0.6, delay: 1.1 });
    tone(NOTE(84) * 2.76, 1.4, { type: "sine", vol: 0.03, rev: 0.6, delay: 1.1 });
    tone(NOTE(84) * 5.4, 0.8, { type: "sine", vol: 0.015, delay: 1.1 });
    hiss(0.08, { type: "highpass", f: 3000, vol: 0.2, delay: 1.1 });
    for (let k = 0; k < 6; k++) tone(2000 + k * 150, 0.02, { type: "square", vol: 0.012, delay: 1.3 + k * 0.13 });
    synth([50, 57, 62, 66, 69], 2.6, { delay: 1.8, from: 500, to: 3000, close: 700, open: 0.3, vol: 0.045, att: 0.2, rel: 1.6 });
    voice([62, 66], 2.4, { vol: 0.1, att: 0.3, rel: 1.2, delay: 1.8 });
    for (let k = 0; k < 4; k++) bell(98 + (k % 2) * 4, { vol: 0.04, dur: 0.8, delay: 2.775 + k * 0.75 });
    bell(86, { vol: 0.05, dur: 1.2, delay: 3.2 });
    pluck(74, { vol: 0.07, delay: 3.2 });
  },
  newMember() {
    bell(81, { vol: 0.08, dur: 1.4 });
    bell(74, { vol: 0.08, dur: 1.8, delay: 0.35 });
    bell(78, { vol: 0.06, dur: 1.6, delay: 0.9 });
    bell(86, { vol: 0.06, dur: 2, delay: 1.1 });
    voice([62, 69], 2.6, { vol: 0.12, att: 0.5, rel: 1.4, delay: 0.3 });
  },
  budget() {
    for (let i = 0; i < 2; i++) {
      tone(NOTE(81), 0.12, { type: "triangle", vol: 0.1, delay: i * 0.4, rev: 0.2 });
      tone(NOTE(76), 0.16, { type: "triangle", vol: 0.1, delay: i * 0.4 + 0.14, rev: 0.2 });
    }
  },
  budgetFull() {
    [74, 70, 66].forEach((m, i) => {
      tone(NOTE(m), 0.22, { type: "sawtooth", vol: 0.04, delay: i * 0.2 });
    });
    tone(NOTE(62), 1, { type: "sine", to: NOTE(38), vol: 0.14, delay: 0.6 });
    voice([50, 57], 2, { vol: 0.1, att: 0.3, rel: 1.2, delay: 0.9, open: 0.2 });
  },
  version() {
    jingle();
  },
  fallback() {
    const r = srand(Date.now() & 0xffff);
    for (let i = 0; i < 18; i++) tone(200 + r() * 3000, 0.025, { type: "square", vol: 0.04, delay: i * 0.035 + (r() < 0.3 ? 0.02 : 0) });
    tone(55, 0.9, { type: "sawtooth", vol: 0.05, delay: 0.1 });
    for (let i = 0; i < 4; i++) hiss(0.04, { type: "highpass", f: 2000, vol: 0.1, delay: 0.2 + i * 0.15 });
    tone(NOTE(62), 0.4, { type: "sine", vol: 0.08, delay: 0.8, rev: 0.5 });
  },
  replies() {
    tone(NOTE(86), 0.05, { type: "sine", vol: 0.06, rev: 0.2 });
    tone(NOTE(93), 0.08, { type: "sine", vol: 0.05, delay: 0.06, rev: 0.3 });
  },
  screen() {
    // Just the sweep up: a bell after it sounds like a notification.
    tone(NOTE(74), 0.55, { type: "sine", to: NOTE(86), vol: 0.05, att: 0.09, rev: 0.6 });
    tone(NOTE(81), 0.55, { type: "sine", to: NOTE(93), vol: 0.028, att: 0.12, delay: 0.05, rev: 0.6 });
  },
  sunrise() {
    synth([50, 57, 62, 66, 69], 4.5, { from: 150, to: 3000, open: 0.8, vol: 0.06, att: 1.5, rel: 1.6, sub: 38, rev: 1 });
    [62, 66, 69, 74, 78, 81].forEach((m, i) => {
      pluck(m, { vol: 0.05, delay: 0.8 + i * 0.35, wet: 0.5, rev: 0.5 });
    });
    bell(93, { vol: 0.04, dur: 2.5, delay: 3 });
  },
  sunset() {
    synth([47, 54, 57, 62], 4.5, { from: 2600, to: 150, open: 1, vol: 0.06, att: 0.4, rel: 2, sub: 35, lfo: 0.2, rev: 1 });
    [81, 78, 74, 69, 66, 62].forEach((m, i) => {
      pluck(m, { vol: 0.05, delay: 0.3 + i * 0.4, wet: 0.5, rev: 0.5 });
    });
    voice([62, 66], 4, { vol: 0.1, att: 0.8, rel: 2, open: 0.2, span: 0.3 });
  },
} as const;

/**
 * The update's sounds, cue by cue, in E major: a step above the music, so it lands like a level up.
 * Its acts last as long as the real deployment, so le direct plays them as it gets there.
 */
export const UPDATE_SOUNDS = {
  /** The yellow band comes down, the beam, the crate lands, the download ticks up. */
  arrive: () => {
    [[71, 0], [76, 0.14], [71, 0.28], [76, 0.42]].forEach(([m = 71, d = 0]) => {
      tone(NOTE(m), 0.12, { type: "triangle", vol: 0.1, delay: d + 0.05, rev: 0.3 });
    });
    sus(NOTE(52), 1.6, { type: "triangle", vol: 0.05, att: 0.4, rel: 0.6, delay: 1.2 });
    tone(NOTE(64), 1.5, { type: "sine", to: NOTE(76), vol: 0.04, att: 0.6, rev: 0.8, delay: 1.2 });
    wash(1.5, { from: 800, to: 3000, vol: 0.04, att: 0.5, rel: 0.6, delay: 1.2 });
    thump({ vol: 0.45, delay: 2.6 });
    bass(40, 0.7, { vol: 0.22, att: 0.01, rel: 0.5, delay: 2.6 });
    bell(88, { vol: 0.05, dur: 1, delay: 2.6 });
    [64, 66, 68, 71, 73, 76, 78, 80, 83, 85, 88, 90, 92, 95].forEach((m, i) => {
      tone(NOTE(m), 0.06, { type: "triangle", vol: 0.05, rev: 0.2, delay: 2.7 + i * 0.1 });
    });
  },
  /** The workshop opens: the drop, a drone, and the old name breaking off. */
  work: () => {
    tone(NOTE(64), 0.8, { type: "sine", to: NOTE(28), vol: 0.2 });
    synth([40, 47], 4.8, { from: 200, to: 900, open: 0.9, vol: 0.04, att: 1, rel: 0.3, q: 9, lfo: 4, rev: 0.5 });
    for (let i = 0; i < 3; i++) {
      tone(NOTE(52 - i * 3), 0.3, { type: "triangle", to: NOTE(40 - i * 3), vol: 0.1, delay: 0.8 + i * 0.4 });
      hiss(0.2, { f: 1500, to: 300, vol: 0.12, delay: 0.8 + i * 0.4 });
    }
  },
  /** The drone again, while it waits for the real deployment. */
  drone: () => {
    synth([40, 47], 4.8, { from: 200, to: 900, open: 0.9, vol: 0.04, att: 1, rel: 0.3, q: 9, lfo: 4, rev: 0.5 });
  },
  /** One step of the workshop's sequencer, every quarter of a second. */
  step: (k: number) => {
    seqBass(40 + ([0, 12, 7, 12, 0, 12, 7, 14][k % 8] ?? 0), { peak: 500 + (k % 32) * 45, vol: 0.06 });
    if (k % 4 === 2) clank();
    if (k % 2 === 1) tick({ vol: 0.02 });
    if (k % 3 === 0) hiss(0.1, { type: "highpass", f: 6000, vol: 0.018 });
  },
  /** The lights go out before it wakes. */
  dark: () => {
    hiss(0.9, { type: "bandpass", f: 400, to: 8000, q: 2, vol: 0.1, swell: true });
    swell(76, 0.9, { vol: 0.06 });
    swell(83, 0.9, { vol: 0.04 });
  },
  /** It wakes: the boom, three syllables slam in, the chord, the lines, the goodbye. */
  wake: () => {
    tone(NOTE(28), 1.2, { type: "sine", to: 24, vol: 0.7 });
    bass(40, 6.5, { vol: 0.3, att: 0.02, rel: 3, cut: 320 });
    for (let i = 0; i < 3; i++) {
      const d = 0.72 + i * 0.4;
      thump({ vol: 0.5, delay: d });
      bass([40, 44, 47][i] ?? 40, 0.6, { vol: 0.25, att: 0.01, rel: 0.4, delay: d });
      pluck([76, 80, 83][i] ?? 76, { vol: 0.12, wet: 0.3, rev: 0.4, delay: d });
      bell([88, 92, 95][i] ?? 88, { vol: 0.06, dur: 1.6, delay: d });
    }
    synth([52, 59, 64, 68, 71, 75, 78], 5.5, { from: 400, to: 4000, close: 900, open: 0.3, vol: 0.065, att: 0.05, rel: 2.6, sub: 40, rev: 1, delay: 1.7 });
    voice([64, 68, 71], 5, { vol: 0.22, att: 0.4, rel: 2.2, open: 0.35, delay: 1.7 });
    [[95, 0], [100, 0.12], [99, 0.24], [104, 0.4]].forEach(([m = 95, d = 0]) => {
      bell(m, { vol: 0.05, dur: 1.8, delay: 1.7 + d });
    });
    for (let i = 0; i < 3; i++) tone(NOTE([88, 90, 92][i] ?? 88), 0.05, { type: "sine", vol: 0.06, delay: 3.4 + i * 0.9 });
    [95, 92, 88, 83].forEach((m, i) => {
      bell(m, { vol: 0.025, dur: 0.7, delay: 6.3 + i * 0.06 });
    });
  },
  /** It stays on the old version. */
  failed: () => {
    [64, 59, 55].forEach((m, i) => {
      tone(NOTE(m), 0.35, { type: "triangle", to: NOTE(m) * 0.94, vol: 0.1, delay: i * 0.2, rev: 0.3 });
    });
  },
};

export type EffectName = keyof typeof EFFECTS;
export const isEffect = (s: string): s is EffectName => s in EFFECTS;

/** Plays an effect on the effects bus. `beforePlay` lets the music step back. */
export function playEffect(name: EffectName, beforePlay?: () => void): boolean {
  if (!soundInit()) return false;
  beforePlay?.();
  routed(buses()?.sfx ?? null, () => {
    EFFECTS[name]();
  });
  return true;
}
