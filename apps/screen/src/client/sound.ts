// The sound of le direct, all synthesized in the browser (no audio file), ported from the validated mockup.
// Buses -> a soft compressor -> the speakers; a short echo, a dotted echo for the music, and a long synthetic hall.

export const NOTE = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86];
const MASTER = 0.34;

/** A bus: dry, echo send and hall send, so muting it also mutes its echoes. */
export interface Bus {
  g: GainNode;
  f: GainNode;
  r: GainNode;
  vol: number;
}

interface Engine {
  ctx: AudioContext;
  out: GainNode;
  fx: GainNode;
  fx2: GainNode;
  rev: GainNode;
  noise: AudioBuffer;
  intro: Bus;
  sfx: Bus;
}

let E: Engine | null = null;
/** Where the voices go when they don't name a bus. */
let ROUTE: Bus | null = null;

export const audio = () => E?.ctx ?? null;

function echo(c: AudioContext, out: GainNode, time: number, fbv: number, cut: number): GainNode {
  const inp = c.createGain();
  const dl = c.createDelay(1);
  const fb = c.createGain();
  const lp = c.createBiquadFilter();
  dl.delayTime.value = time;
  fb.gain.value = fbv;
  lp.type = "lowpass";
  lp.frequency.value = cut;
  inp.connect(dl);
  dl.connect(lp);
  lp.connect(fb);
  fb.connect(dl);
  lp.connect(out);
  return inp;
}

/** Builds the engine once. False when the browser has no Web Audio. */
export function soundInit(): boolean {
  if (E) return true;
  const A = window.AudioContext as typeof AudioContext | undefined;
  if (!A) return false;
  const c = new A();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.attack.value = 0.01;
  comp.release.value = 0.3;
  comp.connect(c.destination);
  const out = c.createGain();
  out.gain.value = MASTER;
  out.connect(comp);
  const fx = echo(c, out, 0.19, 0.38, 2600);
  const fx2 = echo(c, out, 0.352, 0.45, 1800);
  const len = Math.floor(c.sampleRate * 3.2);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  const rev = c.createGain();
  const cv = c.createConvolver();
  cv.buffer = ir;
  const rg = c.createGain();
  rg.gain.value = 0.55;
  rev.connect(cv);
  cv.connect(rg);
  rg.connect(out);
  const n = c.sampleRate * 2;
  const noise = c.createBuffer(1, n, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const partial = { ctx: c, out, fx, fx2, rev, noise };
  E = { ...partial, intro: makeBusOn(partial, 1), sfx: makeBusOn(partial, 1) };
  ROUTE = E.sfx;
  return true;
}

/** Browsers start sound suspended until the page is allowed to play it. */
export function resume(): Promise<boolean> {
  const c = E?.ctx;
  if (!c) return Promise.resolve(false);
  if (c.state === "running") return Promise.resolve(true);
  return c.resume().then(
    () => c.state === "running",
    () => false,
  );
}
export const running = () => E?.ctx.state === "running";

/** All the sound of the page, on or off. */
export function setMaster(on: boolean, sec = 0.3): void {
  if (!E) return;
  const now = E.ctx.currentTime;
  E.out.gain.cancelScheduledValues(now);
  E.out.gain.setValueAtTime(E.out.gain.value, now);
  E.out.gain.linearRampToValueAtTime(on ? MASTER : 0, now + sec);
}

function makeBusOn(e: Pick<Engine, "ctx" | "out" | "fx" | "rev">, vol: number, fx?: GainNode): Bus {
  const c = e.ctx;
  const b = { g: c.createGain(), f: c.createGain(), r: c.createGain(), vol };
  for (const n of [b.g, b.f, b.r]) n.gain.value = vol;
  b.g.connect(e.out);
  b.f.connect(fx ?? e.fx);
  b.r.connect(e.rev);
  return b;
}
export function makeBus(vol: number, musicEcho = false): Bus | null {
  if (!E) return null;
  return makeBusOn(E, vol, musicEcho ? E.fx2 : undefined);
}
export function busTo(b: Bus, v: number, sec = 0.15): void {
  if (!E) return;
  const now = E.ctx.currentTime;
  for (const n of [b.g, b.f, b.r]) {
    n.gain.cancelScheduledValues(now);
    n.gain.setValueAtTime(n.gain.value, now);
    n.gain.linearRampToValueAtTime(v, now + sec);
  }
}
export const buses = () => (E ? { intro: E.intro, sfx: E.sfx } : null);

/** Runs `fn` with its voices sent to `bus`. */
export function routed(bus: Bus | null, fn: () => void): void {
  const keep = ROUTE;
  ROUTE = bus;
  try {
    fn();
  } finally {
    ROUTE = keep;
  }
}

interface Opts {
  bus?: Bus | null;
  delay?: number;
  vol?: number;
  wet?: number;
  rev?: number;
}

function wire(gn: GainNode, o: Opts): void {
  const b = o.bus ?? ROUTE;
  if (!E || !b) return;
  gn.connect(b.g);
  if (o.wet) {
    const w = E.ctx.createGain();
    w.gain.value = o.wet;
    gn.connect(w).connect(b.f);
  }
  if (o.rev) {
    const r = E.ctx.createGain();
    r.gain.value = o.rev;
    gn.connect(r).connect(b.r);
  }
}
function env(gn: GainNode, t0: number, dur: number, vol: number, att: number, rel: number): void {
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.linearRampToValueAtTime(vol, t0 + att);
  gn.gain.setValueAtTime(vol, Math.max(t0 + att, t0 + dur - rel));
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}
const at0 = (c: AudioContext, o: Opts) => c.currentTime + Math.max(0, o.delay ?? 0);

/* ---------- voices ---------- */

export function tone(f: number, dur: number, o: Opts & { type?: OscillatorType; to?: number; detune?: number; att?: number } = {}): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), os = c.createOscillator(), gn = c.createGain();
  os.type = o.type ?? "square";
  os.frequency.setValueAtTime(f, t0);
  if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
  if (o.detune) os.detune.value = o.detune;
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.exponentialRampToValueAtTime(o.vol ?? 0.2, t0 + (o.att ?? 0.005));
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  os.connect(gn);
  wire(gn, o);
  os.start(t0);
  os.stop(t0 + dur + 0.05);
}

export function sus(f: number, dur: number, o: Opts & { type?: OscillatorType; att?: number; rel?: number } = {}): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), os = c.createOscillator(), gn = c.createGain();
  os.type = o.type ?? "sine";
  os.frequency.value = f;
  env(gn, t0, dur, o.vol ?? 0.1, o.att ?? 0.5, o.rel ?? 0.8);
  os.connect(gn);
  wire(gn, o);
  os.start(t0);
  os.stop(t0 + dur + 0.05);
}

export function hiss(dur: number, o: Opts & { type?: BiquadFilterType; f?: number; to?: number; q?: number; swell?: boolean } = {}): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), src = c.createBufferSource(), fl = c.createBiquadFilter(), gn = c.createGain();
  src.buffer = E.noise;
  src.loop = true;
  fl.type = o.type ?? "lowpass";
  fl.frequency.setValueAtTime(o.f ?? 1200, t0);
  if (o.to) fl.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
  fl.Q.value = o.q ?? 1;
  if (o.swell) {
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t0 + dur);
    gn.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.02);
  } else {
    gn.gain.setValueAtTime(o.vol ?? 0.3, t0);
    gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }
  src.connect(fl).connect(gn);
  wire(gn, o);
  src.start(t0);
  src.stop(t0 + dur + 0.1);
}

/** Wind: noise in a slowly moving band. */
export function wash(dur: number, o: Opts & { q?: number; from?: number; to?: number; open?: number; lfo?: number; att?: number; rel?: number } = {}): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), src = c.createBufferSource(), fl = c.createBiquadFilter(), gn = c.createGain(), lfo = c.createOscillator(), ld = c.createGain();
  src.buffer = E.noise;
  src.loop = true;
  fl.type = "bandpass";
  fl.Q.value = o.q ?? 1.4;
  const a = o.from ?? 300, b = o.to ?? 1400;
  fl.frequency.setValueAtTime(a, t0);
  fl.frequency.exponentialRampToValueAtTime(b, t0 + dur * (o.open ?? 0.5));
  fl.frequency.exponentialRampToValueAtTime(a, t0 + dur);
  lfo.frequency.value = o.lfo ?? 0.2;
  ld.gain.value = a * 0.4;
  lfo.connect(ld).connect(fl.frequency);
  lfo.start(t0);
  lfo.stop(t0 + dur + 0.1);
  env(gn, t0, dur, o.vol ?? 0.04, o.att ?? dur * 0.3, o.rel ?? dur * 0.4);
  src.connect(fl).connect(gn);
  wire(gn, o);
  src.start(t0);
  src.stop(t0 + dur + 0.1);
}

/** The "mmmh": stacked detuned saws through a resonant lowpass that slowly opens and breathes. */
export function synth(
  ms: readonly number[],
  dur: number,
  o: Opts & { q?: number; from?: number; to?: number; open?: number; close?: number; lfo?: number; sub?: number; att?: number; rel?: number } = {},
): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), fl = c.createBiquadFilter(), gn = c.createGain();
  fl.type = "lowpass";
  fl.Q.value = o.q ?? 7;
  fl.frequency.setValueAtTime(o.from ?? 300, t0);
  fl.frequency.exponentialRampToValueAtTime(o.to ?? 2400, t0 + dur * (o.open ?? 0.6));
  if (o.close) fl.frequency.exponentialRampToValueAtTime(o.close, t0 + dur);
  const lfo = c.createOscillator(), ld = c.createGain();
  lfo.frequency.value = o.lfo ?? 0.35;
  ld.gain.value = Math.min(o.from ?? 300, o.to ?? 2400) * 0.5;
  lfo.connect(ld).connect(fl.frequency);
  lfo.start(t0);
  lfo.stop(t0 + dur + 0.1);
  for (const m of ms)
    for (const dt of [-14, -5, 5, 14]) {
      const os = c.createOscillator();
      os.type = "sawtooth";
      os.frequency.value = NOTE(m);
      os.detune.value = dt;
      os.connect(fl);
      os.start(t0);
      os.stop(t0 + dur + 0.1);
    }
  if (o.sub) {
    const so = c.createOscillator();
    so.type = "sine";
    so.frequency.value = NOTE(o.sub);
    const sg = c.createGain();
    sg.gain.value = 2.2;
    so.connect(sg).connect(fl);
    so.start(t0);
    so.stop(t0 + dur + 0.1);
  }
  env(gn, t0, dur, (o.vol ?? 0.03) / Math.sqrt(ms.length), o.att ?? 0.8, o.rel ?? 1.2);
  fl.connect(gn);
  wire(gn, { bus: o.bus, rev: o.rev ?? 0.9, wet: o.wet ?? 0 });
}

/** A hummed voice that opens from "mmm" towards "aah" (moving formants on a saw, with vibrato). */
export function voice(ms: readonly number[], dur: number, o: Opts & { span?: number; open?: number; att?: number; rel?: number } = {}): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), gn = c.createGain(), mix = c.createGain(), span = o.span ?? 1;
  const vib = c.createOscillator(), vd = c.createGain();
  vib.frequency.value = 5.2;
  vd.gain.value = 9;
  vib.connect(vd);
  vib.start(t0);
  vib.stop(t0 + dur + 0.1);
  for (const m of ms) {
    const os = c.createOscillator();
    os.type = "sawtooth";
    os.frequency.value = NOTE(m);
    vd.connect(os.detune);
    os.connect(mix);
    os.start(t0);
    os.stop(t0 + dur + 0.1);
  }
  for (const [a, b, q, lv] of [[280, 750, 9, 1], [900, 1200, 11, 0.6], [2400, 2600, 14, 0.25]] as const) {
    const bp = c.createBiquadFilter(), lg = c.createGain();
    bp.type = "bandpass";
    bp.Q.value = q;
    bp.frequency.setValueAtTime(a, t0);
    bp.frequency.exponentialRampToValueAtTime(a + (b - a) * span, t0 + dur * (o.open ?? 0.45));
    bp.frequency.exponentialRampToValueAtTime(a * 1.1, t0 + dur);
    lg.gain.value = lv;
    mix.connect(bp).connect(lg).connect(gn);
  }
  env(gn, t0, dur, o.vol ?? 0.25, o.att ?? 0.6, o.rel ?? 1.5);
  wire(gn, { bus: o.bus, rev: 1, wet: 0.3 });
}

export function bell(m: number, o: Opts & { dur?: number } = {}): void {
  const b = o.bus, d = o.dur ?? 1.2, v = o.vol ?? 0.1;
  tone(NOTE(m), d, { type: "sine", vol: v, wet: 0.5, rev: 0.6, delay: o.delay, att: 0.004, bus: b });
  tone(NOTE(m) * 3, d * 0.3, { type: "sine", vol: v * 0.25, wet: 0.5, rev: 0.6, delay: o.delay, att: 0.004, bus: b });
  tone(NOTE(m) * 2, d * 1.4, { type: "sine", vol: v * 0.3, rev: 1.2, delay: (o.delay ?? 0) + 0.03, att: 0.2, bus: b });
}
export function pluck(m: number, o: Opts & { dur?: number } = {}): void {
  const v = o.vol ?? 0.06;
  tone(NOTE(m), o.dur ?? 0.45, { type: "triangle", vol: v, wet: o.wet, rev: o.rev, delay: o.delay, att: 0.004, bus: o.bus });
  tone(NOTE(m) * 2, 0.15, { type: "sine", vol: v * 0.35, rev: o.rev, delay: o.delay, bus: o.bus });
}
export function thump(o: Opts = {}): void {
  tone(110, 0.3, { type: "sine", to: 38, vol: o.vol ?? 0.3, delay: o.delay, att: 0.003, bus: o.bus });
}
/** Bass that small speakers can hear: a sine plus a lowpassed saw an octave up. */
export function bass(m: number, dur: number, o: Opts & { att?: number; rel?: number; cut?: number } = {}): void {
  const v = o.vol ?? 0.2;
  sus(NOTE(m), dur, { vol: v, att: o.att ?? 0.05, rel: o.rel ?? 0.6, delay: o.delay, bus: o.bus });
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), os = c.createOscillator(), fl = c.createBiquadFilter(), gn = c.createGain();
  os.type = "sawtooth";
  os.frequency.value = NOTE(m) * 2;
  fl.type = "lowpass";
  fl.frequency.value = o.cut ?? 260;
  fl.Q.value = 2;
  env(gn, t0, dur, v * 0.35, o.att ?? 0.05, o.rel ?? 0.6);
  os.connect(fl).connect(gn);
  wire(gn, { bus: o.bus });
  os.start(t0);
  os.stop(t0 + dur + 0.05);
}
/** A sequencer note: two saws, the filter snaps shut. */
export function seqBass(m: number, o: Opts & { dur?: number; peak?: number } = {}): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), d = o.dur ?? 0.22, fl = c.createBiquadFilter(), gn = c.createGain();
  fl.type = "lowpass";
  fl.Q.value = 8;
  fl.frequency.setValueAtTime(o.peak ?? 1600, t0);
  fl.frequency.exponentialRampToValueAtTime(160, t0 + d);
  for (const dt of [-6, 6]) {
    const os = c.createOscillator();
    os.type = "sawtooth";
    os.frequency.value = NOTE(m);
    os.detune.value = dt;
    os.connect(fl);
    os.start(t0);
    os.stop(t0 + d + 0.05);
  }
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.linearRampToValueAtTime(o.vol ?? 0.08, t0 + 0.005);
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  fl.connect(gn);
  wire(gn, { bus: o.bus, wet: o.wet ?? 0 });
}
/** One singing voice that glides from note to note: [start, note, length]. */
export function lead(notes: readonly (readonly [number, number, number])[], o: Opts & { cut?: number } = {}): void {
  const first = notes[0];
  if (!E || !first) return;
  const c = E.ctx, t0 = at0(c, o), end = notes.reduce((a, n) => Math.max(a, n[0] + n[2]), 0);
  const fl = c.createBiquadFilter(), gn = c.createGain(), vib = c.createOscillator(), vd = c.createGain();
  fl.type = "lowpass";
  fl.frequency.value = o.cut ?? 1600;
  fl.Q.value = 3;
  vib.frequency.value = 5;
  vd.gain.value = 12;
  vib.connect(vd);
  const oscs = ([["sawtooth", -7], ["triangle", 7]] as const).map(([type, dt]) => {
    const os = c.createOscillator();
    os.type = type;
    os.detune.value = dt;
    vd.connect(os.detune);
    os.frequency.setValueAtTime(NOTE(first[1]), t0);
    os.connect(fl);
    return os;
  });
  gn.gain.setValueAtTime(0.0001, t0);
  for (const [off, m, len] of notes) {
    const ts = t0 + off;
    for (const os of oscs) os.frequency.setTargetAtTime(NOTE(m), ts, 0.045);
    gn.gain.setTargetAtTime(o.vol ?? 0.05, ts, 0.03);
    gn.gain.setTargetAtTime(0.0001, ts + len * 0.85, 0.12);
  }
  fl.connect(gn);
  wire(gn, { bus: o.bus, wet: 0.5, rev: 0.7 });
  for (const os of [...oscs, vib]) {
    os.start(t0);
    os.stop(t0 + end + 1);
  }
}
/** Electric piano: a sine with a quick bright overtone. */
export function ep(m: number, o: Opts & { dur?: number } = {}): void {
  const v = o.vol ?? 0.06, d = o.dur ?? 2.2;
  tone(NOTE(m), d, { type: "sine", vol: v, att: 0.004, delay: o.delay, rev: 0.5, bus: o.bus });
  tone(NOTE(m) * 2, d * 0.45, { type: "sine", vol: v * 0.35, att: 0.004, delay: o.delay, rev: 0.4, bus: o.bus });
  tone(NOTE(m) * 4, 0.12, { type: "sine", vol: v * 0.12, att: 0.002, delay: o.delay, bus: o.bus });
}
/** A note played backwards: it grows and stops. */
export function swell(m: number, dur: number, o: Opts = {}): void {
  if (!E) return;
  const c = E.ctx, t0 = at0(c, o), os = c.createOscillator(), gn = c.createGain();
  os.type = "triangle";
  os.frequency.value = NOTE(m);
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.exponentialRampToValueAtTime(o.vol ?? 0.05, t0 + dur);
  gn.gain.linearRampToValueAtTime(0.0001, t0 + dur + 0.04);
  os.connect(gn);
  wire(gn, { bus: o.bus, rev: 1, wet: 0.3 });
  os.start(t0);
  os.stop(t0 + dur + 0.1);
}
export function tick(o: Opts = {}): void {
  hiss(0.03, { type: "highpass", f: 7000, vol: o.vol ?? 0.03, delay: o.delay, bus: o.bus });
}

/** Launch and new version: a big filtered "braam", the hummed choir opening up, a rising arpeggio and bells, then a long glowing pad. */
export function jingle(): void {
  bass(38, 5.2, { vol: 0.34, att: 0.02, rel: 2.6, cut: 320 });
  thump({ vol: 0.5 });
  synth([26, 38], 2.2, { from: 120, to: 2600, close: 200, open: 0.15, q: 4, vol: 0.09, att: 0.02, rel: 1.6, sub: 26, rev: 0.8 });
  [62, 66, 69, 74, 78, 81, 86].forEach((m, i) => {
    tone(NOTE(m), 0.6, { type: "triangle", vol: 0.11, wet: 0.45, rev: 0.5, delay: 0.12 + i * 0.07 });
    tone(NOTE(m) * 2, 0.25, { type: "sine", vol: 0.03, rev: 0.4, delay: 0.12 + i * 0.07 });
  });
  const d = 0.55;
  synth([50, 57, 62, 66, 69, 73, 76], 5.4, { delay: d, from: 350, to: 3200, close: 900, open: 0.35, vol: 0.06, att: 0.5, rel: 2.4, sub: 38, lfo: 0.25 });
  voice([62, 66, 69], 5, { delay: d, vol: 0.22, att: 0.7, rel: 2, open: 0.4 });
  for (const [m, t] of [[86, 0], [93, 0.14], [90, 0.28], [98, 0.46], [102, 0.7]] as const) bell(m, { delay: d + t, vol: 0.06, dur: 1.8 });
}
