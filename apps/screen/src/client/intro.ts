// The intro of le direct, ported from the validated mockup. The hub's click is its first moment;
// the page starts at the power-on: the screen lights up like an old TV, boots, gathers its head pixel
// by pixel, everything collapses, the logo lands, and the live screen arrives.
import { dashRing, fade, glitchRows, hud, otext, rays, scan, stars, tileClip } from "./fx.ts";
import { addShake, burst, C, clean, clearParticles, eio, eo, g, H, lerp, panel, pick, rect, ring, rnd, seg, spawn, T, TAU, text, textW, typed, W } from "./gfx.ts";
import { drawHead, headPixels, type Face } from "./heads.ts";
import { drawScreen, MOODS } from "./screens.ts";
import { bass, bell, hiss, jingle, NOTE, PENTA, seqBass, synth, thump, tone, voice } from "./sound.ts";
import { state } from "./state.ts";

/** The timeline, in seconds; the page joins at `power`, the hub's click being the moment before. */
export const LT = { power: 1.5, boot: 1.85, assemble: 4.55, collapse: 7.45, logo: 7.85, arrive: 10.65, end: 13.85 } as const;
/** The live screen is fully there and the greeting gone: the intro hands over. */
export const INTRO_END = LT.arrive + 2.9;

const head = (x: number, y: number, s: number, face: Face) => {
  drawHead(x, y, s, "base", face, false);
};

const HEAD_PX = (() => {
  const r = (() => {
    let v = 9 >>> 0;
    return () => (v = (v * 1664525 + 1013904223) >>> 0) / 4294967296;
  })();
  return headPixels("neutral").map(({ x, y, c }) => {
    const a = r() * TAU, dist = 90 + r() * 80;
    return { x, y, c, sx: 128 + Math.cos(a) * dist, sy: 52 + Math.sin(a) * dist, d: r() * 1.1 };
  });
})();
const STEPS = ["JE RASSEMBLE MES SOUVENIRS", "J'OUVRE LES YEUX", "JE CHERCHE MON HUMEUR", "J'ARRIVE"];
const num = (n: number | undefined) => (n === undefined ? "…" : n.toLocaleString("fr-FR").replace(/\s/g, " "));

/** What the boot lists, read from the live numbers. */
function bootLines(): [string, string][] {
  const s = state.snap;
  return [
    ["NOYAU", s?.versions.core ? clean(s.versions.core, 12) : "…"],
    ["FRAGMENTS", num(s?.counts.fragments)],
    ["RELATIONS", num(s?.counts.relations)],
    ["SKILLS", num(s?.counts.skills)],
    ["HUMEUR", MOODS[state.mood] ?? "NEUTRE"],
    ["LIAISON EN DIRECT", state.online ? "OK" : "…"],
  ];
}

export interface IntroState {
  prevT: number | null;
  boom: boolean;
  pulse: number;
  lastN: number;
}
export const newIntro = (): IntroState => ({ prevT: null, boom: false, pulse: 0, lastN: -1 });

function powerOn(u: number): void {
  rect(0, 0, W, H, "#000");
  const k1 = eo(seg(u, 0, 0.14)), k2 = eio(seg(u, 0.14, 0.35)), w = Math.max(2, Math.round(W * k1)), h = Math.max(1, Math.round(lerp(1, H, k2)));
  rect(128 - w / 2, 75 - h / 2, w, h, u > 0.3 ? "#2a0a10" : "#ffffff");
  if (k2 > 0 && u < 0.3) {
    rect(128 - w / 2, 75 - h / 2, w, 1, C.redSoft);
    rect(128 - w / 2, 75 + h / 2 - 1, w, 1, C.redSoft);
  }
  rect(126, 73, 4, 4, "#ffffff");
}

function boot(u: number): void {
  rect(0, 0, W, H, "#050507");
  scan();
  head(8, 6, 1, "focus");
  text("ARCHIVE-9", 28, 8, C.red, 2);
  text("DÉMARRAGE", 248, 10, C.dim, 1, "r");
  rect(8, 25, 240, 1, C.redDim);
  bootLines().forEach(([l, v], i) => {
    const t0 = 0.15 + i * 0.38;
    if (u < t0) return;
    const y = 34 + i * 13, shown = typed(l, (u - t0) * 45);
    text(">", 8, y, C.red);
    text(shown, 16, y, C.soft);
    const lw = textW(l) + 20, fill = seg(u, t0 + 0.12, t0 + 0.28);
    for (let x = lw; x < 200; x += 4) if ((x - lw) / (200 - lw) < fill) rect(x, y + 4, 1, 1, C.edge);
    if (u > t0 + 0.28) text(v, 248, y, v === "OK" ? C.green : C.text, 1, "r");
    else if (Math.sin(T * 30) > 0) rect(16 + textW(shown) + 2, y, 4, 5, C.red);
  });
  text(`MÉMOIRE ${Math.min(48000, Math.floor(u * 20000)).toLocaleString("fr-FR").replace(/\s/g, " ")} K`, 8, 128, C.dim);
  const p = seg(u, 0.1, 2.5);
  rect(8, 138, 240, 3, "#16161c");
  rect(8, 138, Math.round(240 * p), 3, C.redDim);
  if (Math.random() < 0.15) glitchRows(1, 4);
}

function assemble(u: number): void {
  rect(0, 0, W, H, C.bg);
  rays(128, 52, 16, "#120a0e", T * 0.25);
  scan("#0c0c10");
  hud(4, 4, 248, 142, C.redDim, 8);
  text("SYNCHRO", 10, 9, C.redDim);
  text(String(Math.floor(T * 100) % 10000).padStart(4, "0"), 246, 9, C.redDim, 1, "r");
  const p = eio(seg(u, 0.1, 2.7)), pct = Math.floor(p * 100);
  dashRing(128, 52, 44, C.redDim, T * 2, 5);
  dashRing(128, 52, 49, "#3a1520", -T * 1.4, 3);
  ring(128, 52, 40 + Math.round(Math.sin(T * 3) * 1), "#1e0e12");
  for (let i = 0; i < 4; i++) {
    const a = T * 1.6 + (i * TAU) / 4;
    rect(128 + Math.cos(a) * 49 - 1, 52 + Math.sin(a) * 49 - 1, 3, 3, C.red);
  }
  const ox = 96, oy = 20;
  let landed = 0;
  for (const px of HEAD_PX) {
    const k = eo(seg(u, px.d, px.d + 0.9));
    if (k >= 1) {
      rect(ox + px.x * 4, oy + px.y * 4, 4, 4, px.c);
      landed++;
      continue;
    }
    const x = lerp(px.sx, ox + px.x * 4, k), y = lerp(px.sy, oy + px.y * 4, k);
    rect(x, y, 2, 2, (px.x + px.y) % 2 ? C.red : C.redSoft);
    if (k > 0.1) rect(lerp(px.sx, ox + px.x * 4, k * 0.8), lerp(px.sy, oy + px.y * 4, k * 0.8), 1, 1, C.redDim);
  }
  if (landed > 20 && Math.random() < 0.5) {
    const px = pick(HEAD_PX);
    spawn({ x: ox + px.x * 4 + 2, y: oy + px.y * 4 + 2, vx: rnd(-20, 20), vy: rnd(-40, -10), drag: 2, life: 0.5, c: pick([C.redSoft, C.text]) });
  }
  if (u > 1.2) {
    const sy = 20 + ((u - 1.2) * 70) % 64;
    rect(ox, sy, 64, 1, "#ffffff");
    rect(ox, sy - 1, 64, 1, C.redSoft);
  }
  text(STEPS[Math.min(3, Math.floor(p * 4))] ?? "", 128, 101, C.soft, 1, "c");
  panel(46, 110, 164, 9, "#0e0e12", C.line);
  const n = Math.floor(p * 27);
  for (let i = 0; i < n; i++) rect(48 + i * 6, 112, 5, 5, i === n - 1 ? "#ffffff" : C.red);
  text(`${String(pct)} %`, 128, 125, C.text, 2, "c");
  if (Math.random() < 0.08) glitchRows(2, 6);
}

function collapse(u: number, s: IntroState): void {
  rect(0, 0, W, H, C.bg);
  rays(128, 52, 16, "#120a0e", T * 0.25);
  const k = eio(seg(u, 0, 0.25)), sc = 4 * (1 - k);
  if (sc > 0.15) {
    drawHead(Math.round(128 - 8 * sc), Math.round(52 - 8 * sc), Math.max(1 / 16, Math.round(16 * sc) / 16), "base", "wide", false);
    dashRing(128, 52, 44 * (1 - k) + 2, C.red, T * 6, 3);
  } else rect(126, 50, 4, 4, "#ffffff");
  if (u >= 0.25 && !s.boom) {
    s.boom = true;
    addShake(0.45);
    burst(128, 52, 90, [C.red, C.redSoft, C.text, C.yellow], [50, 170]);
  }
  if (u >= 0.25) {
    const v = seg(u, 0.25, 0.4);
    ring(128, 52, v * 60, C.text);
    fade(1 - v, "#ffffff");
  }
}

function logo(v: number): void {
  rect(0, 0, W, H, C.bg);
  rays(128, 58, 18, "#14080b", T * 0.25);
  stars(H, C.faint, C.edge, 4);
  if (v < 0.9) {
    ring(128, 52, 60 + v * 220, C.redDim);
    ring(128, 52, 30 + v * 180, "#3a1520");
  }
  const face: Face = v < 0.55 ? "closed" : v > 1.7 && v < 1.82 ? "closed" : v > 2 ? "amused" : "neutral";
  const hy = Math.round(lerp(20, 10, eo(seg(v, 0, 0.4)))) + Math.round(Math.sin(T * 2) * 1.5);
  head(104, hy, 3, face);
  const k = eo(seg(v, 0.15, 0.7)), d = Math.round(12 * (1 - k));
  if (d > 0) {
    text("ARCHIVE-9", 128 - d, 68, C.red, 4, "c");
    text("ARCHIVE-9", 128 + d, 68 + (d >> 2), C.blue, 4, "c");
    if (v > 0.15) text("ARCHIVE-9", 128, 68, "#ffffff", 4, "c");
  } else {
    otext("ARCHIVE-9", 128, 68, C.red, "#2a0a10", 4, "c");
    const gx = (((v - 0.7) * 160) % 260) - 40;
    g.save();
    g.beginPath();
    g.rect(gx, 60, 10, 40);
    g.clip();
    text("ARCHIVE-9", 128, 68, "#ffffff", 4, "c");
    g.restore();
  }
  if (v > 0.8) text(typed("L'ÉCRAN DE MON SERVEUR, EN DIRECT", (v - 0.8) * 45), 128, 104, C.soft, 1, "c");
  if (v > 1.5) {
    const blink = Math.sin(T * 6) > 0;
    const w = textW("EN DIRECT") + 18;
    panel(128 - w / 2, 117, w, 12, C.redDeep, C.red);
    rect(128 - w / 2 + 5, 121, 4, 4, blink ? C.red : C.redDim);
    text("EN DIRECT", 128 - w / 2 + 13, 120, C.redInk);
  }
  if (v > 0.2 && Math.random() < 0.5) spawn({ x: rnd(40, 216), y: rnd(70, 96), vx: rnd(-6, 6), vy: rnd(-24, -8), drag: 0.5, life: rnd(0.6, 1.2), c: pick([C.red, C.redSoft, C.yellow, C.text]) });
}

/** The live screen comes in tile by tile, and it says hello. */
function arrive(w: number, s: IntroState & { cleared?: boolean }): void {
  logo(2.8 + w);
  if (w > 0.6 && !s.cleared) {
    s.cleared = true;
    clearParticles();
  }
  g.save();
  tileClip(seg(w, 0, 0.55) * 1.001, -1);
  // The screens don't fill all their background: the logo would show through.
  rect(0, 0, W, H, C.bg);
  drawScreen();
  g.restore();
  if (w > 0.9 && w < 2.9) {
    const k = eo(seg(w, 0.9, 1.25)) - eo(seg(w, 2.55, 2.9)), y = Math.round(150 - 24 * k);
    panel(50, y, 156, 18, C.redDeep, C.red);
    head(54, y + 1, 1, "amused");
    text(typed("TU REGARDES MON ÉCRAN. SALUT !", (w - 1) * 40), 74, y + 7, C.redInk);
  }
}

/** Draws the intro at `tt` seconds of its timeline. */
export function drawIntro(tt: number, s: IntroState): void {
  if (tt < LT.boot) powerOn(tt - LT.power);
  else if (tt < LT.assemble) boot(tt - LT.boot);
  else if (tt < LT.collapse) assemble(tt - LT.assemble);
  else if (tt < LT.logo) collapse(tt - LT.collapse, s);
  else if (tt < LT.arrive) logo(tt - LT.logo);
  else arrive(tt - LT.arrive, s);
}

/** The intro's sounds, fired when the timeline crosses each moment. Voices go to the intro bus. */
export function introSounds(tt: number, s: IntroState): void {
  const prev = s.prevT === null || tt < s.prevT ? -1 : s.prevT;
  s.prevT = tt;
  const at = (x: number) => prev < x && tt >= x;
  if (at(LT.power)) {
    tone(70, 0.5, { type: "sine", to: 35, vol: 0.7 });
    // The boot hum lasts until the assembly pad has faded in, so it never stops dead.
    synth([26, 38], 4.6, { from: 90, to: 420, open: 0.7, vol: 0.05, att: 1, rel: 2, q: 10, lfo: 2.5, rev: 0.6 });
    voice([50, 57], 4.4, { delay: 0.3, vol: 0.09, att: 1.4, rel: 1.8, open: 0.8, span: 0.35 });
    bass(38, 4.6, { vol: 0.22, att: 0.9, rel: 2 });
  }
  for (let i = 0; i < 6; i++) {
    const t0 = LT.boot + 0.15 + i * 0.38;
    if (at(t0)) tone(NOTE(74 + ([0, 2, 4, 7, 9, 12][i] ?? 0)), 0.03, { vol: 0.06 });
    if (at(t0 + 0.28)) {
      if (i === 5) {
        tone(NOTE(81), 0.08, { vol: 0.12, rev: 0.4 });
        tone(NOTE(86), 0.14, { vol: 0.12, delay: 0.07, rev: 0.4 });
      } else tone(NOTE(86 + ([0, 2, 4, 7, 9][i] ?? 0)), 0.05, { vol: 0.08, rev: 0.3 });
    }
  }
  if (at(LT.assemble)) {
    s.pulse = LT.assemble + 0.3;
    bass(33, 2.95, { vol: 0.22, att: 1.2, rel: 0.2 });
    synth([33, 45, 52, 57, 62, 64], 3.15, { from: 180, to: 3800, open: 1, vol: 0.055, att: 2, rel: 0.25, q: 9, sub: 33, lfo: 1.2 });
    voice([57, 64], 3.15, { vol: 0.12, att: 2.2, rel: 0.25, open: 1 });
    hiss(2.9, { type: "bandpass", f: 250, to: 7000, q: 3, vol: 0.16, swell: true, rev: 0.4 });
    tone(NOTE(45), 2.9, { type: "sawtooth", to: NOTE(69), vol: 0.03, att: 2 });
  }
  if (tt >= LT.assemble && tt < LT.collapse) {
    const n = Math.floor(eio(seg(tt - LT.assemble, 0.1, 2.7)) * 27);
    if (n !== s.lastN) {
      s.lastN = n;
      if (n > 0) tone(NOTE(PENTA[Math.min(10, Math.floor((n * 11) / 27))] ?? 62), 0.09, { type: "triangle", vol: 0.06, wet: 0.3, rev: 0.3 });
    }
  } else s.lastN = -1;
  // A heartbeat that speeds up while the head assembles.
  if (s.pulse && tt >= s.pulse && tt >= LT.assemble && tt < LT.collapse - 0.05) {
    const k = seg(tt, LT.assemble, LT.collapse);
    thump({ vol: 0.3 + 0.2 * k });
    seqBass(45, { peak: 400 + 1400 * k, dur: 0.2, vol: 0.06 });
    s.pulse = tt + lerp(0.55, 0.13, k);
  }
  if (at(LT.collapse)) {
    hiss(0.25, { type: "highpass", f: 800, to: 9000, vol: 0.3, swell: true, rev: 0.3 });
    tone(NOTE(81), 0.25, { type: "sawtooth", to: NOTE(33), vol: 0.06 });
  }
  if (at(LT.collapse + 0.25)) {
    tone(NOTE(26), 1.4, { type: "sine", to: 25, vol: 0.8 });
    hiss(1.1, { f: 900, to: 80, vol: 0.3, rev: 0.6 });
    jingle();
  }
  if (at(LT.logo + 1.5)) {
    bell(81, { vol: 0.05, dur: 0.9 });
    bell(86, { vol: 0.05, dur: 1.1, delay: 0.1 });
  }
  if (at(LT.arrive)) {
    hiss(0.6, { type: "highpass", f: 2500, to: 9000, vol: 0.1, rev: 0.8 });
    [86, 83, 81, 78, 76, 74].forEach((m, i) => {
      bell(m, { vol: 0.03, dur: 0.7, delay: i * 0.06 });
    });
    synth([38, 50, 57, 64], 3.1, { from: 400, to: 900, close: 300, open: 0.4, vol: 0.035, att: 0.8, rel: 1, lfo: 0.2, rev: 1 });
    bass(38, 3.1, { vol: 0.2, att: 0.5, rel: 1.2 });
    voice([57], 3, { vol: 0.07, att: 1, rel: 1.2, open: 0.5 });
  }
  if (at(LT.arrive + 0.9)) {
    tone(NOTE(74), 0.12, { type: "sine", to: NOTE(86), vol: 0.14, wet: 0.3, rev: 0.4 });
    bell(90, { vol: 0.035, dur: 0.6, delay: 0.1 });
  }
}
