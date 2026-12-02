// The screens of the validated mockup that take turns with the others: the weather of its mood,
// the map of its links, today's top, the countdown to its next reflection and its birthday.
import { avatar } from "./animations.ts";
import { MONTHS, MOODS } from "./archiveRoom.ts";
import { bunting, cone, dashRing, disc, glitchRows, stars } from "./fx.ts";
import { C, clean, eo, g, H, lerp, line, mapCanvas, marquee, panel, pick, rect, ring, rnd, seg, spawn, T, TAU, text, textW, W, wrap } from "./gfx.ts";
import { plainHead, type Face } from "./heads.ts";
import { monthlyBirthday, nextReflection } from "../shared/calendar.ts";
import { ageTitle as fetedToday } from "../shared/milestones.ts";
import type { Scene } from "./animations.ts";
import { cake } from "./milestones.ts";
import { state, thinking } from "./state.ts";

const two = (n: number) => String(n).padStart(2, "0");
const signed = (v: number) => `${v > 0 ? "+" : ""}${String(Math.round(v * 10) / 10).replace(".", ",")}`;

/** True once every `gap` seconds per key: particles at the same rate whatever the frame rate. */
const timers = new Map<string, number>();
function every(key: string, gap: number): boolean {
  if (T < (timers.get(key) ?? 0)) return false;
  timers.set(key, T + gap);
  return true;
}

const CONFETTI = [C.red, C.yellow, C.green, C.blue, C.purple];

/* ---------- the weather of its mood ---------- */
type Weather = "rain" | "aurora" | "sun" | "storm" | "calm" | "static";
const WEATHER: Partial<Record<Face, Weather>> = { tired: "rain", curious: "aurora", amused: "sun", annoyed: "storm", angry: "storm", glitch: "static" };
const SKIES: Record<Weather, string[]> = {
  rain: ["#0b1020", "#0d1326", "#10172c", "#121b32", "#151f38", "#18233e"],
  aurora: ["#04040c", "#06061a", "#080824", "#0a0a2e", "#0d0c34", "#110f3a"],
  sun: ["#2a5a92", "#3a6ea8", "#4a82bc", "#5c96cc", "#78aad8", "#9cc0e0"],
  storm: ["#100809", "#14090b", "#180b0e", "#1c0d11", "#200f14", "#241118"],
  calm: ["#0a0d1a", "#0d1120", "#111628", "#161b30", "#1c2038", "#232540"],
  static: ["#0a0a0d", "#0c0b10", "#0e0c14", "#100d18", "#120e1c", "#140f20"],
};
/** Far hills, near hills, ground. */
const LAND: Record<Weather, [string, string, string]> = {
  rain: ["#141a2a", "#0e1220", "#05070c"],
  aurora: ["#0c0a1c", "#080714", "#04040a"],
  sun: ["#3f7a4a", "#2f6a3a", "#24552e"],
  storm: ["#1e1013", "#160b0e", "#0c0607"],
  calm: ["#1c1a30", "#141226", "#0a0a14"],
  static: ["#16141e", "#100e16", "#08080c"],
};

/** A puffy cloud, lit along its top edge. */
function cloud(x: number, y: number, w: number, body: string, top: string): void {
  const r = Math.round(w / 5);
  for (const [c, dy] of [[top, -1], [body, 0]] as const) {
    disc(Math.round(x + r), y + dy, r, c);
    disc(Math.round(x + w / 2), Math.round(y - r / 2) + dy, Math.round(r * 1.4), c);
    disc(Math.round(x + w - r), y + dy, r, c);
  }
  rect(x + r, y, w - 2 * r, r + 1, body);
}

function land(w: Weather): void {
  const [far, near, ground] = LAND[w];
  for (let x = 0; x < W; x++) {
    const h1 = 18 + Math.round(Math.sin(x * 0.035 + 1) * 7 + Math.sin(x * 0.11) * 3);
    rect(x, 104 - h1, 1, h1, far);
    const h2 = 8 + Math.round(Math.sin(x * 0.06 + 2) * 4);
    rect(x, 110 - h2, 1, h2, near);
  }
  rect(0, 110, W, H - 110, ground);
}

function rain(): void {
  for (let i = 0; i < 90; i++) {
    const x = (((i * 37 - T * 24) % (W + 20)) + W + 20) % (W + 20) - 10;
    const y = (i * 53 + T * 160) % 124;
    line(x, y, x - 1, y + 3, i % 3 ? "#2a4a6a" : "#4a7aa5");
  }
  // Puddles on the ground, and the drops falling in them.
  for (let i = 0; i < 3; i++) {
    const px = 40 + i * 88;
    rect(px - 14, 126, 28, 3, "#0d1626");
    ring(px, 127, (T * 10 + i * 4) % 12, "#1a3a55", 0.25);
  }
}

function weather(t: number): void {
  const face = state.mood;
  const w = WEATHER[face] ?? "calm";
  const sky = SKIES[w];
  for (let i = 0; i < 6; i++) rect(0, i * 18, W, 18, sky[i] ?? C.bg);
  const day = new Date().getHours();
  const sunUp = day >= 8 && day < 19;

  if (w === "aurora" || (w === "calm" && !sunUp)) stars(96, C.text, "#22223a");
  if (w === "aurora") {
    for (let b = 0; b < 3; b++) {
      g.globalAlpha = 0.3;
      for (let x = 0; x < W; x += 2) {
        const top = 22 + b * 10 + Math.sin(x * 0.03 + T * (1 + b * 0.3) + b) * 10;
        const len = 12 + b * 3 + Math.round(Math.sin(x * 0.2 + T * 2 + b) * 4);
        rect(x, top, 2, len, [C.green, "#3fbf9a", C.purple][b] ?? C.green);
      }
    }
    g.globalAlpha = 1;
    if (every("shoot", 2.6)) for (let k = 0; k < 6; k++) spawn({ x: rnd(140, 240) + k * 4, y: rnd(4, 20) - k * 1.5, vx: -140, vy: 50, life: 0.7, age: -k * 0.02, c: k ? C.faint : C.text });
  }
  if (w === "sun") {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + T * 0.3;
      line(212 + Math.cos(a) * 17, 28 + Math.sin(a) * 17, 212 + Math.cos(a) * 23, 28 + Math.sin(a) * 23, "#fde7a0");
    }
    disc(212, 28, 14, "#f5a04a");
    disc(212, 28, 11, C.yellow);
    for (let i = 0; i < 3; i++) cloud(((i * 96 + T * (5 + i)) % (W + 70)) - 50, 22 + i * 14, 34 + i * 6, "#e9eef6", "#ffffff");
  }
  if (w === "calm") {
    if (sunUp) {
      disc(206, 26, 10, "#f5c04a");
      disc(206, 26, 7, "#fde7a0");
    } else {
      disc(206, 26, 9, "#d4d4dc");
      rect(202, 23, 3, 3, "#a6a6b2");
      rect(208, 28, 2, 2, "#a6a6b2");
    }
    for (let i = 0; i < 4; i++) cloud(((i * 74 + T * (3 + i)) % (W + 70)) - 50, 16 + i * 12, 28 + i * 5, sunUp ? "#3a3f5c" : "#1e1d33", sunUp ? "#4a4f6c" : "#28273f");
    // Two birds crossing.
    for (let i = 0; i < 2; i++) {
      const bx = ((T * 12 + i * 120) % (W + 40)) - 20, by = 44 + i * 9 + Math.round(Math.sin(T * 2 + i) * 2), up = Math.floor(T * 4 + i) % 2;
      rect(bx - 2, by - up, 2, 1, C.faint);
      rect(bx, by, 1, 1, C.faint);
      rect(bx + 1, by - up, 2, 1, C.faint);
    }
  }
  if (w === "rain") {
    for (let i = 0; i < 5; i++) cloud(((i * 62 + T * 6) % (W + 70)) - 50, 8 + (i % 2) * 6, 44, "#1a1d2a", "#262a3a");
  }
  land(w);
  if (w === "rain") {
    rain();
    const fl = t % 4.5;
    if (fl > 2.2 && fl < 2.32) {
      g.globalAlpha = 0.35;
      rect(0, 0, W, H, "#ffffff");
      g.globalAlpha = 1;
      let x = 200, y = 14;
      const R = Math.floor(t / 4.5);
      for (let k = 0; k < 8; k++) {
        const nx = x + (((R * 7 + k * 13) % 17) - 8);
        line(x, y, nx, y + 12, C.yellow);
        x = nx;
        y += 12;
      }
    }
  }
  if (w === "sun") {
    // Flowers in the grass, balloons going up, confetti.
    for (let i = 0; i < 14; i++) rect(8 + i * 18, 114 + (i % 3) * 4, 2, 2, CONFETTI[i % 5] ?? C.red);
    for (let i = 0; i < 4; i++) {
      const bx = 20 + i * 62 + Math.sin(T * 1.5 + i) * 6, by = H + 30 - ((T * 14 + i * 40) % (H + 50));
      line(bx, by + 6, bx + Math.sin(T * 3 + i) * 3, by + 22, C.faint);
      disc(Math.round(bx), Math.round(by), 6, [C.red, C.yellow, C.blue, C.green][i] ?? C.red);
      rect(bx - 2, by - 3, 2, 2, "#ffffff");
    }
    if (every("confetti", 0.03)) spawn({ x: rnd(0, W), y: -2, vx: rnd(-12, 12), vy: rnd(18, 40), life: 4.5, c: pick(CONFETTI), s: 2 });
  }
  if (w === "storm" || w === "static") {
    for (let i = 0; i < 30; i++) rect(rnd(0, W), rnd(0, H), Math.floor(rnd(2, 10)), 1, pick(w === "storm" ? ["#1c0d10", "#2a0c12", "#26262e"] : ["#1a1a24", "#26262e", C.redDim, C.blueDim]));
  }
  if (w === "storm") {
    cloud(100, 22, 56, "#2a2a34", "#3a3a46");
    if (every("drop", 0.04)) spawn({ x: rnd(104, 152), y: 27, vy: 90, life: 0.3, c: "#4a6a8a" });
    if (Math.floor(T * 5) % 7 === 0) {
      let x = 128 + rnd(-20, 20), y = 27;
      for (let k = 0; k < 3; k++) {
        const nx = x + rnd(-5, 5);
        line(x, y, nx, y + 6, C.yellow);
        x = nx;
        y += 6;
      }
    }
    if (every("steam", 0.1)) spawn({ x: pick([92, 164]), y: 58, vx: pick([-10, 10]), vy: -20, life: 1, c: C.faint, s: 2 });
  }

  const jump = w === "sun" ? Math.round(Math.abs(Math.sin(T * 5)) * 6) : 0;
  // His shadow on the ground.
  rect(104 + jump, 110, 48 - jump * 2, 2, "rgba(0,0,0,.35)");
  plainHead(96, 44 - jump, 4, face);
  if (w === "static") glitchRows(3, 5);

  const word = MOODS[face] ?? "NEUTRE";
  const pw = Math.max(88, textW(word, 2) + 16);
  panel(128 - pw / 2, 116, pw, 14, C.bg, C.purpleDim);
  // Its plate is 14 high and the letters 10: one pixel above and below.
  text(word, 128, 118, C.purple, 2, "c");
  const mood = state.snap?.self?.mood;
  if (mood) {
    // Centred, on two lines when it needs them; longer still, the second one slides.
    const said = wrap(clean(mood, 240), 240);
    const y0 = said.length > 1 ? 135 : 140;
    rect(0, y0 - 4, W, H - y0 + 4, "rgba(10,10,13,.7)");
    text(said[0] ?? "", 128, y0, C.soft, 1, "c");
    const rest = said.slice(1).join(" ");
    if (rest && textW(rest) <= 240) text(rest, 128, y0 + 8, C.soft, 1, "c");
    else if (rest) marquee(rest, 8, y0 + 8, 240, C.soft);
  }
}

/* ---------- the map of its links ---------- */
function links(): void {
  rect(0, 0, W, H, "#07070d");
  stars(H, C.faint, "#1c1c26", 2);
  text("MES LIENS", 8, 6, C.text, 2);
  const L = state.snap?.links;
  const cx = 100, cy = 82;
  for (let r = 0; r < 3; r++) dashRing(cx, cy, 24 + r * 22, "#1d2a3a", T * (r % 2 ? 0.6 : -0.6), 5, 0.62);
  for (let k = 0; k < 10; k++) {
    const a = T * 1.2 - k * 0.05;
    g.globalAlpha = (10 - k) / 30;
    line(cx, cy, cx + Math.cos(a) * 82, cy + Math.sin(a) * 52, C.green);
  }
  g.globalAlpha = 1;
  const others = L?.others ?? [];
  others.forEach((aff, i) => {
    const a = (i / others.length) * TAU + T * 0.03;
    rect(cx + Math.cos(a) * 80, cy + Math.sin(a) * 50, 1, 1, aff < 0 ? C.redDim : aff > 30 ? C.green : C.dim);
  });
  const people = L?.people ?? [];
  const lastAt = L?.last ? people.findIndex((p) => p.member === L.last?.member) : -1;
  // The last one it changed with stays lit; without one, the light goes round.
  const hot = lastAt >= 0 ? lastAt : people.length ? Math.floor(T / 2.5) % people.length : -1;
  people.forEach((p, i) => {
    const r = lerp(62, 22, (p.affinity + 50) / 100), ang = (i / people.length) * TAU + T * 0.05;
    const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r * 0.62;
    const tense = p.affinity < 0;
    line(cx, cy, x, y, tense ? "#3d0e16" : "#123326", tense ? 3 : 2);
    const pk = (T * 0.9 + i * 0.3) % 1;
    rect(lerp(cx, x, pk), lerp(cy, y, pk), 1, 1, tense ? C.red : C.green);
    if (i === hot) {
      line(cx, cy, x, y, Math.floor(T * 6) % 2 ? C.text : C.green);
      ring(x, y, 7 + ((T * 8) % 6), C.green);
      if (lastAt >= 0 && L?.last) text(signed(L.last.delta), x + 6, y - 12, L.last.delta < 0 ? C.red : C.green);
    }
    g.drawImage(avatar(p.member), Math.round(x - 4), Math.round(y - 4), 8, 8);
    text(clean(p.member, 8), x, y + 6, i === hot ? C.text : C.dim, 1, "c");
  });
  for (let r = 0; r < 2; r++) ring(cx, cy, 11 + r * 3 + ((T * 4) % 3), "#5c1420");
  plainHead(cx - 8, cy - 8, 1, "neutral");
  if (!people.length) text("PAS ENCORE DE LIENS", cx, 132, C.faint, 1, "c");
  const more = (L ? L.close + L.neutral + L.tense : 0) - people.length;
  if (more > 0) text(`+${String(more)} ${more > 1 ? "AUTRES" : "AUTRE"}`, 8, 138, C.dim);

  panel(184, 22, 66, 46, C.panel, C.line);
  ([["PROCHES", L?.close ?? 0, C.green], ["NEUTRES", L?.neutral ?? 0, C.faint], ["TENDUS", L?.tense ?? 0, C.red]] as const).forEach(([label, n, c], i) => {
    rect(189, 29 + i * 12, 3, 3, c);
    text(label, 195, 28 + i * 12, C.soft);
    text(String(n), 245, 28 + i * 12, c, 1, "r");
  });
  panel(184, 76, 66, 40, C.panel, C.line);
  text("DERNIER", 189, 81, C.faint);
  if (L?.last) {
    g.drawImage(avatar(L.last.member), 189, 92, 16, 16);
    marquee(clean(L.last.member, 24), 209, 93, 38, C.text);
    text(signed(L.last.delta), 209, 102, L.last.delta < 0 ? C.red : C.green);
  } else text("RIEN", 189, 93, C.dim);
}

/* ---------- today's top ---------- */
const CROWN = mapCanvas(["y..y..y", "yy.y.yy", "yyyyyyy", "yRyRyRy"], { ".": null, y: C.yellow, R: C.red });
/** Second, first, third, left to right. */
const PODIUM = [
  { rank: 1, x: 36, h: 44, c: C.faint },
  { rank: 0, x: 76, h: 62, c: C.yellow },
  { rank: 2, x: 116, h: 32, c: "#d08a4e" },
];
const CHANNEL_COLS = [C.blue, C.green, C.purple];

function top(t: number): void {
  rect(0, 0, W, H, "#0b0a10");
  for (let i = 0; i < 3; i++) {
    const x = [56, 96, 136][i] ?? 96;
    const sx = x + Math.sin(T * 1.3 + i) * 6;
    cone(sx - 4, sx + 4, 0, sx - 26, sx + 26, 132, "rgba(255,240,200,.06)");
  }
  text("TOP DU JOUR", 8, 4, C.text, 2);
  rect(0, 132, 160, 18, "#141220");
  const T3 = state.snap?.top;
  const talkers = T3?.talkers ?? [];
  if (!talkers.length) text("PERSONNE N'A PARLÉ", 80, 100, C.faint, 1, "c");
  PODIUM.forEach((p, i) => {
    const who = talkers[p.rank];
    if (!who) return;
    const k = eo(seg(t, 0.2 + (2 - p.rank) * 0.3, 0.8 + (2 - p.rank) * 0.3)), hh = Math.round(p.h * k);
    rect(p.x, 132 - hh, 40, hh, p.c);
    rect(p.x, 132 - hh, 40, 1, C.text);
    if (k <= 0.95) return;
    const j = Math.round(Math.abs(Math.sin(T * 5 + i)) * 3), head = 132 - hh - 18 - j;
    text(String(p.rank + 1), p.x + 20, 132 - hh + 5, C.bg, 3, "c");
    g.drawImage(avatar(who.member), p.x + 12, head, 16, 16);
    text(`${String(who.count)} MSG`, p.x + 20, 132 - hh + 24, C.bg, 1, "c");
    if (p.rank === 0) {
      g.drawImage(CROWN, p.x + 13, head - 10, 14, 8);
      text(clean(who.member, 9), p.x + 20, head - 18, C.text, 1, "c");
    } else text(clean(who.member, 9), p.x + 20, head - 8, C.text, 1, "c");
  });
  if (talkers.length && every("topConfetti", 0.055)) spawn({ x: rnd(20, 160), y: -2, vx: rnd(-8, 8), vy: rnd(18, 30), life: 4, c: pick([C.yellow, C.red, C.blue, C.green]) });

  panel(166, 22, 84, 52, C.panel, C.line);
  text("SALONS", 171, 27, C.faint);
  const channels = T3?.channels ?? [];
  const most = Math.max(1, ...channels.map((c) => c.count));
  channels.forEach((c, i) => {
    const k = eo(seg(t, 0.5 + i * 0.2, 1.2 + i * 0.2));
    text(`#${clean(c.name, 13)}`, 171, 37 + i * 12, C.soft);
    rect(171, 43 + i * 12, Math.round(74 * (c.count / most) * k), 2, CHANNEL_COLS[i] ?? C.blue);
  });
  if (!channels.length) text("CALMES", 171, 37, C.dim);

  panel(166, 82, 84, 50, C.panel, C.line);
  text("JE RÉPONDS", 171, 87, C.faint);
  text("SURTOUT À", 171, 95, C.faint);
  const to = T3?.repliedTo;
  if (to) {
    g.drawImage(avatar(to.member), 171, 106, 16, 16);
    marquee(clean(to.member, 24), 192, 108, 54, C.text, 2);
    text(`${String(to.count)} FOIS`, 192, 121, C.faint);
  } else text("PERSONNE", 171, 108, C.dim);
}

/* ---------- the countdown to its next reflection ---------- */
function countdown(t: number): void {
  rect(0, 0, W, H, "#09080f");
  stars(H, "#4a4458", "#1c1a26");
  const now = new Date();
  const busy = thinking(now);
  const next = nextReflection(now, state.reflections);
  text("PROCHAINE RÉFLEXION", 8, 6, C.faint);
  const left = busy ? 0 : Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  const clock = (s: number) => `${String(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  const str = clock(left), was = clock(left + 1);
  const fr = now.getMilliseconds() / 1000;
  // Two digits of hours: narrower cards, to stay clear of the clock.
  const step = left >= 36_000 ? 20 : 23;
  let x = 8;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i] ?? "";
    if (ch === ":") {
      text(":", x, 26, C.purple, 4);
      x += 10;
      continue;
    }
    const cw = step - 3, old = was.length === str.length ? (was[i] ?? ch) : ch;
    panel(x, 18, cw, 32, "#16141f", "#2a2640");
    text(ch, x + cw / 2, 24, C.text, 4, "c");
    // A flip card: the top flap folds down to the hinge, then the bottom one comes over the old digit.
    if (!busy && old !== ch && fr < 0.3) {
      if (fr < 0.15) {
        g.save();
        g.beginPath();
        g.rect(x + 1, 35, cw - 2, 14);
        g.clip();
        rect(x + 1, 35, cw - 2, 14, "#16141f");
        text(old, x + cw / 2, 24, C.text, 4, "c");
        g.restore();
        const h = Math.round(16 * (1 - fr / 0.15));
        rect(x, 34 - h, cw, h, "#24212f");
        rect(x, 34 - h, cw, 1, C.purple);
      } else {
        const h = Math.round(15 * (1 - (fr - 0.15) / 0.15));
        rect(x, 35, cw, h, "#24212f");
        rect(x, 35 + h - 1, cw, 1, C.purple);
      }
    }
    rect(x, 34, cw, 1, "#09080f");
    x += step;
  }
  const hx = 20, hy = 84, k = (t % 6) / 6;
  for (let y = 0; y < 26; y++) {
    const w = Math.round(Math.abs(y - 13) * 0.9) + 2;
    rect(hx - w, hy + y, 1, 1, C.edge);
    rect(hx + w, hy + y, 1, 1, C.edge);
  }
  rect(hx - 12, hy - 1, 25, 1, C.edge);
  rect(hx - 12, hy + 26, 25, 1, C.edge);
  const topSand = Math.round(11 * (1 - k)), bot = Math.round(11 * k);
  for (let i = 0; i < topSand; i++) {
    const y = 12 - i, w = Math.round(Math.abs(y - 13) * 0.9);
    rect(hx - w + 1, hy + y, Math.max(1, 2 * w - 1), 1, C.yellow);
  }
  for (let i = 0; i < bot; i++) {
    const y = 25 - i, w = Math.round(Math.abs(y - 13) * 0.9);
    rect(hx - w + 1, hy + y, Math.max(1, 2 * w - 1), 1, C.yellow);
  }
  if (k < 0.98) rect(hx, hy + 13, 1, 12 - bot, C.yellow);
  if (busy) {
    const dots = ".".repeat(Math.floor(T * 2) % 4);
    text(`JE RÉFLÉCHIS${dots}`, 40, 88, C.purple, 2);
    text("ÇA PREND UNE MINUTE OU DEUX.", 40, 104, C.faint);
  } else {
    text("JE REPENSE À MA JOURNÉE", 40, 88, C.soft);
    text("ET JE CHANGE UN PEU.", 40, 97, C.soft);
  }

  const cx = 196, cy = 62;
  dashRing(cx, cy, 46, "#2a2640", T * (busy ? 2 : 0.5), 4);
  ring(cx, cy, 40, "#3a3448");
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    rect(cx + Math.cos(a) * 36 - 1, cy + Math.sin(a) * 36 - 1, 2, 2, i % 3 ? C.edge : C.purple);
  }
  for (let i = 0; i < 3; i++) {
    const a = T * (0.8 + i * 0.3) * (busy ? 3 : 1) + i * 2;
    rect(cx + Math.cos(a) * 46 - 1, cy + Math.sin(a) * 46 - 1, 3, 3, [C.purple, C.blue, C.redSoft][i] ?? C.purple);
  }
  const speed = busy ? 4 : 1;
  const ah = -Math.PI / 2 + ((t * speed) / 60) * TAU, am = -Math.PI / 2 + ((t * speed) / 5) * TAU;
  line(cx, cy, cx + Math.cos(ah) * 20, cy + Math.sin(ah) * 20, C.purple);
  line(cx, cy, cx + Math.cos(am) * 30, cy + Math.sin(am) * 30, C.text);
  plainHead(cx - 8, cy - 8, 1, busy ? "focus" : "closed", C.purple);

  const ty = 124, at = (h: number) => 8 + (240 * h) / 24;
  const nowX = at(now.getHours() + now.getMinutes() / 60);
  rect(8, ty, 240, 3, "#1c1a26");
  rect(8, ty, Math.round(nowX - 8), 3, C.purpleDim);
  ([[state.reflections.midday, "MIDI"], [state.reflections.evening, "SOIR"]] as const).forEach(([h, label]) => {
    const lx = at(h);
    rect(lx - 1, ty - 4, 3, 11, C.purple);
    text(label, lx, ty + 10, C.purple, 1, "c");
  });
  // Light running to the next one; tomorrow's is off the right end.
  const goal = next.getDate() === now.getDate() ? at(next.getHours()) : 248;
  for (let k2 = 0; k2 < 3; k2++) rect(lerp(nowX, goal, (T * 0.4 + k2 / 3) % 1), ty + 1, 2, 1, C.purple);
  rect(nowX - 1, ty - 3, 3, 9, C.text);
  text(`${two(now.getHours())}:${two(now.getMinutes())}`, nowX, ty - 11, C.text, 1, "c");
  text("0 H", 8, ty + 10, C.dim);
}

/* ---------- its birthday, every month ---------- */
function ageTitle(months: number): string {
  if (months % 12 === 0) return months === 12 ? "MON PREMIER AN" : `MES ${String(months / 12)} ANS`;
  return months === 1 ? "MON PREMIER MOIS" : `MES ${String(months)} MOIS`;
}

/** The cake on the birthday screen, a new one every 7 s so its party starts again. */
let party: { title: string; round: number; scene: Scene } | null = null;
/** When the screen came that last tore its page, so the bits of paper fly once. */
let torn = -1;

function birthdayScreen(t: number): void {
  rect(0, 0, W, H, "#0b0a10");
  bunting(CONFETTI, 4);
  const bornAt = state.snap?.born;
  if (!bornAt) {
    text("JE CHERCHE MA DATE", 128, 70, C.faint, 2, "c");
    return;
  }
  // On the day itself, the party all day long instead of the count.
  const title = fetedToday(new Date(bornAt), new Date(), state.ages);
  if (title) {
    const round = Math.floor(t / 7);
    if (party?.title !== title || party.round !== round) party = { title, round, scene: cake(title) };
    party.scene.draw(t % 7);
    return;
  }
  const { next, prev, months, days } = monthlyBirthday(new Date(bornAt), new Date());
  panel(18, 22, 96, 100, "#f1e6c8", null);
  rect(18, 22, 96, 18, C.red);
  text(MONTHS[next.getMonth()] ?? "", 66, 28, "#ffffff", 1, "c");
  for (const x of [34, 98]) rect(x, 18, 4, 8, "#2b2b35");
  const page = (n: number, dx: number, dy: number) => {
    text(n ? `J-${String(n)}` : "JOUR J", 66 + dx, 62 + dy, "#2a1f14", n ? 4 : 3, "c");
    text(`LE ${two(next.getDate())}/${two(next.getMonth() + 1)}`, 66 + dx, 102 + dy, "#7b6a45", 1, "c");
  };
  page(days, 0, 0);
  // Yesterday's page comes off as the screen arrives, and falls away.
  const tear = seg(t, 0.6, 1.5);
  if (tear < 1) {
    const dx = Math.round(tear * tear * 40), dy = Math.round(tear * tear * 110);
    const arrived = Math.round((T - t) * 10);
    if (tear > 0 && torn !== arrived) {
      torn = arrived;
      for (let i = 0; i < 6; i++) spawn({ x: rnd(22, 110), y: 41, vx: rnd(-10, 10), vy: rnd(-12, 4), ay: 60, life: 1, c: "#d9ccaa" });
    }
    rect(18 + dx, 40 + dy, 96, 82, "#f1e6c8");
    rect(18 + dx, 40 + dy, 96, 1, "#d9ccaa");
    page(days + 1, dx, dy);
  }
  text(ageTitle(months), 186, 34, C.text, 2, "c");
  text(days ? "JE FÊTE CHAQUE MOIS." : "C'EST AUJOURD'HUI !", 186, 54, days ? C.soft : C.yellow, 1, "c");
  const span = Math.max(1, Math.round((next.getTime() - prev.getTime()) / 86_400_000));
  const p = days ? (span - days) / span : 1;
  panel(128, 68, 116, 8, "#16161e", C.line);
  rect(130, 70, Math.round(112 * p), 4, C.yellow);
  text(`${String(Math.round(p * 100))} % DU MOIS`, 186, 82, C.faint, 1, "c");
  // One candle a month.
  rect(166, 104, 40, 14, "#f1e6c8");
  rect(166, 104, 40, 3, "#ff8ab0");
  const n = Math.max(1, Math.min(12, months));
  const gap = n > 1 ? Math.min(14, 34 / (n - 1)) : 0;
  const x0 = 186 - ((n - 1) * gap) / 2 - 1;
  for (let i = 0; i < n; i++) {
    const cx = Math.round(x0 + i * gap);
    rect(cx, 96, 2, 8, C.blue);
    if (Math.sin(T * 9 + i) > -0.3) rect(cx, 93, 2, 3, C.yellow);
  }
  plainHead(120, 112, 1, "amused");
}

export const ROTATION_SCREENS = { weather, links, top, countdown, birthday: birthdayScreen };
