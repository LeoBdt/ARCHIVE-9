// One sound per event, all in D major like the music, ported from the validated mockup.
// The keys are the ones of Admin › Le direct's animation table.
import { srand } from "./gfx.ts";
import { bell, buses, hiss, jingle, NOTE, PENTA, pluck, routed, soundInit, sus, synth, thump, tick, tone, voice, wash } from "./sound.ts";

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
    tone(NOTE(74), 0.55, { type: "sine", to: NOTE(86), vol: 0.05, att: 0.09, rev: 0.6 });
    tone(NOTE(81), 0.55, { type: "sine", to: NOTE(93), vol: 0.028, att: 0.12, delay: 0.05, rev: 0.6 });
    bell(90, { vol: 0.025, dur: 1, delay: 0.32 });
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
