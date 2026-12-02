// The low-resolution canvas everything is drawn on, its 3×5 font and drawing helpers.
// 256×150 pixels, shown four times bigger: exactly 1024×600.

export const W = 256;
export const H = 150;
export const TAU = Math.PI * 2;

export const C = {
  bg: "#0a0a0d", panel: "#101015", deep: "#0e0e12", line: "#26262e", edge: "#3a3a44",
  text: "#e9e9ee", soft: "#d4d4dc", faint: "#a6a6b2", dim: "#6b6b78",
  red: "#ff4757", redSoft: "#ff8a95", redInk: "#ffd6da", redDim: "#5c1420", redDeep: "#1a0b0e",
  green: "#6ee7a8", greenDim: "#1d4a35", yellow: "#f5c04a", yellowDim: "#5a4518",
  blue: "#7cc4ff", blueDim: "#1a3a55", purple: "#c4a0ff", purpleDim: "#3a2a5c",
  k: "#2b2b35", visor: "#16161c",
} as const;

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const eo = (x: number) => 1 - Math.pow(1 - x, 3);
export const eio = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const backOut = (x: number) => 1 + 2.9 * Math.pow(x - 1, 3) + 1.9 * Math.pow(x - 1, 2);
export function bounce(x: number): number {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75;
  if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375;
  return n * (x - 2.625 / d) ** 2 + 0.984375;
}
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export function pick<T>(list: readonly T[]): T {
  const v = list[Math.floor(Math.random() * list.length)];
  if (v === undefined) throw new Error("empty list");
  return v;
}
/** Fades in steps, like the rest of the pixels. */
export const q = (a: number) => Math.round(clamp(a) * 6) / 6;
export function srand(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

export function mk(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const x = c.getContext("2d");
  if (!x) throw new Error("no 2d canvas");
  x.imageSmoothingEnabled = false;
  return x;
}

/** The context every helper draws on; swapped to draw into an offscreen canvas. */
export let g: CanvasRenderingContext2D;
export function setCtx(x: CanvasRenderingContext2D): void {
  g = x;
}
export function withCtx(x: CanvasRenderingContext2D, fn: () => void): void {
  const old = g;
  g = x;
  fn();
  g = old;
}

/** Seconds since the page started; every animation reads it. */
export let T = 0;
export function advance(dt: number): void {
  T += dt;
}

/* ---------- font ---------- */
const FD: Record<string, string> = {
  A: ".#./#.#/###/#.#/#.#", B: "##./#.#/##./#.#/##.", C: ".##/#../#../#../.##", D: "##./#.#/#.#/#.#/##.", E: "###/#../##./#../###",
  F: "###/#../##./#../#..", G: ".##/#../#.#/#.#/.##", H: "#.#/#.#/###/#.#/#.#", I: "###/.#./.#./.#./###", J: "..#/..#/..#/#.#/.#.",
  K: "#.#/#.#/##./#.#/#.#", L: "#../#../#../#../###", M: "#...#/##.##/#.#.#/#...#/#...#", N: "#..#/##.#/#.##/#..#/#..#", O: ".#./#.#/#.#/#.#/.#.",
  P: "##./#.#/##./#../#..", Q: ".#./#.#/#.#/##./.##", R: "##./#.#/##./#.#/#.#", S: ".##/#../.#./..#/##.", T: "###/.#./.#./.#./.#.",
  U: "#.#/#.#/#.#/#.#/###", V: "#.#/#.#/#.#/#.#/.#.", W: "#...#/#...#/#.#.#/##.##/#...#", X: "#.#/#.#/.#./#.#/#.#", Y: "#.#/#.#/.#./.#./.#.",
  Z: "###/..#/.#./#../###",
  "0": "###/#.#/#.#/#.#/###", "1": ".#./##./.#./.#./###", "2": "##./..#/.#./#../###", "3": "##./..#/.#./..#/##.", "4": "#.#/#.#/###/..#/..#",
  "5": "###/#../##./..#/##.", "6": ".##/#../###/#.#/###", "7": "###/..#/.#./.#./.#.", "8": "###/#.#/###/#.#/###", "9": "###/#.#/###/..#/##.",
  " ": "../../../../..", ".": "././././#", ",": "./././#/#", ":": "./#/./#/.", "'": "#/#/././.", "-": ".../.../###/.../...",
  "+": ".../.#./###/.#./...", "/": "..#/..#/.#./#../#..", "%": "#.#/..#/.#./#../#.#", "!": "#/#/#/./#", "?": "##./..#/.#./.../.#.",
  "·": "././#/./.", "(": ".#/#./#./#./.#", ")": "#./.#/.#/.#/#.", ">": "#../.#./..#/.#./#..", "<": "..#/.#./#../.#./..#",
  "=": ".../###/.../###/...", "°": ".#./#.#/.#./.../...", $: ".##/##./.#./.##/##.", "#": ".#.#./#####/.#.#./#####/.#.#.",
  "→": "..#../...#./#####/...#./..#..", "♥": ".#.#./#####/#####/.###./..#..", "×": ".../#.#/.#./#.#/...", "_": ".../.../.../.../###",
};
const FONT: Record<string, string[]> = Object.fromEntries(Object.entries(FD).map(([k, v]) => [k, v.split("/")]));
const ACC: Record<string, [string, number, number]> = {
  É: ["E", 2, -1], È: ["E", 0, -1], Ê: ["E", 1, -1], Ë: ["E", 1, -1], À: ["A", 0, -1], Â: ["A", 1, -1],
  Ù: ["U", 0, -1], Û: ["U", 1, -1], Î: ["I", 1, -1], Ï: ["I", 1, -1], Ô: ["O", 1, -1], Ç: ["C", 1, 5],
};
const QMARK = FONT["?"] ?? [];
function glyph(ch: string): { rows: string[]; acc: [string, number, number] | null } {
  const plain = FONT[ch];
  if (plain) return { rows: plain, acc: null };
  const acc = ACC[ch];
  if (acc) return { rows: FONT[acc[0]] ?? QMARK, acc };
  return { rows: QMARK, acc: null };
}
/** The pixel rows of a character, `#` lit. */
export const glyphRows = (ch: string): string[] => glyph(norm(ch)[0] ?? "?").rows;
const supported = (ch: string) => ch in FONT || ch in ACC;
const norm = (s: string) => s.toUpperCase().replace(/[’‘]/g, "'").replace(/…/g, "...");

/** A name or label from the database, reduced to what the font can draw. */
export function clean(s: string, max = 14): string {
  let out = "";
  for (const ch of norm(s)) {
    if (supported(ch)) out += ch;
    else {
      const base = ch.normalize("NFD")[0] ?? "";
      if (supported(base)) out += base;
    }
  }
  out = out.replace(/\s+/g, " ").trim();
  return out.length > max ? out.slice(0, max - 1).trimEnd() + "." : out;
}

export function textW(str: string, s = 1): number {
  let w = 0;
  for (const ch of norm(str)) w += ((glyph(ch).rows[0]?.length ?? 3) + 1) * s;
  return Math.max(0, w - s);
}
const cache = new Map<string, HTMLCanvasElement>();
function textCanvas(str: string, color: string, s: number): HTMLCanvasElement {
  const key = `${s}|${color}|${str}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (cache.size > 700) cache.clear();
  const c = mk(Math.max(1, textW(str, s)), 7 * s);
  const x = ctx2d(c);
  x.fillStyle = color;
  let ox = 0;
  for (const ch of str) {
    const gl = glyph(ch);
    const w = gl.rows[0]?.length ?? 3;
    gl.rows.forEach((row, r) => {
      for (let i = 0; i < w; i++) if (row[i] === "#") x.fillRect(ox + i * s, s + r * s, s, s);
    });
    if (gl.acc) x.fillRect(ox + gl.acc[1] * s, s + gl.acc[2] * s, s, s);
    ox += (w + 1) * s;
  }
  cache.set(key, c);
  return c;
}
/** Draws text with its top at `y`; returns its width. */
export function text(str: string, x: number, y: number, color: string, s = 1, align: "l" | "c" | "r" = "l"): number {
  const n = norm(str);
  if (!n.length) return 0;
  const c = textCanvas(n, color, s);
  const dx = align === "c" ? x - c.width / 2 : align === "r" ? x - c.width : x;
  g.drawImage(c, Math.round(dx), Math.round(y) - s);
  return c.width;
}
export const typed = (str: string, n: number) => Array.from(str).slice(0, Math.max(0, Math.floor(n))).join("");

/** Splits text in lines of at most `width` units. */
export function wrap(str: string, width: number, s = 1): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const word of str.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (textW(next, s) > width && cur) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

/* ---------- shapes ---------- */
export function rect(x: number, y: number, w: number, h: number, c: string): void {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}
/** A one-pixel border without its corners, like the site's frames. */
export function frame1(x: number, y: number, w: number, h: number, c: string): void {
  g.fillStyle = c;
  g.fillRect(x, y - 1, w, 1);
  g.fillRect(x, y + h, w, 1);
  g.fillRect(x - 1, y, 1, h);
  g.fillRect(x + w, y, 1, h);
}
export function panel(x: number, y: number, w: number, h: number, fill: string = C.panel, border: string | null = C.line): void {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  g.fillStyle = fill;
  g.fillRect(x, y, w, h);
  if (border) frame1(x, y, w, h, border);
}
export function ring(cx: number, cy: number, r: number, c: string, sy = 1): void {
  const n = Math.max(12, Math.floor((TAU * r) / 2));
  g.fillStyle = c;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * sy), 1, 1);
  }
}
export function line(x0: number, y0: number, x1: number, y1: number, c: string, step = 1): void {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  g.fillStyle = c;
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy, i = 0;
  for (;;) {
    if (i++ % step === 0) g.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
/** Covers the screen with a colour; `rgb` as "r,g,b". */
export function veil(a: number, rgb = "10,10,13"): void {
  const ga = g.globalAlpha;
  g.globalAlpha = 1;
  g.fillStyle = `rgba(${rgb},${clamp(a)})`;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = ga;
}
export function mapCanvas(rows: readonly string[], pal: Record<string, string | null>): HTMLCanvasElement {
  const c = mk(rows[0]?.length ?? 1, rows.length);
  const x = ctx2d(c);
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) {
      const col = pal[r[i] ?? "."];
      if (col) {
        x.fillStyle = col;
        x.fillRect(i, j, 1, 1);
      }
    }
  });
  return c;
}

/* ---------- particles ---------- */
interface Particle {
  x: number; y: number; vx: number; vy: number; ay: number; drag: number;
  life: number; age: number; c: string; s: number; glyph?: string;
}
const P: Particle[] = [];
export function spawn(o: Partial<Particle> & { x: number; y: number }): void {
  if (P.length > 700) return;
  P.push({ vx: 0, vy: 0, ay: 0, drag: 0, life: 1, age: 0, c: C.text, s: 1, ...o });
}
export function burst(x: number, y: number, n: number, cols: readonly string[], sp: [number, number] = [20, 90], extra: Partial<Particle> = {}): void {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, TAU), v = rnd(sp[0], sp[1]);
    spawn({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.6, life: rnd(0.5, 1.2), c: pick(cols), ...extra });
  }
}
export function clearParticles(): void {
  P.length = 0;
}
/** Seconds the whole picture still shakes, after a big hit. */
export let shake = 0;
export function addShake(seconds: number): void {
  shake = Math.max(shake, seconds);
}
export function stepShake(dt: number): void {
  shake = Math.max(0, shake - dt);
}
export function stepParticles(dt: number): void {
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    if (!p) continue;
    p.age += dt;
    if (p.age >= p.life) {
      P.splice(i, 1);
      continue;
    }
    p.vy += p.ay * dt;
    if (p.drag) {
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy *= k;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}
export function drawParticles(): void {
  for (const p of P) {
    g.globalAlpha = Math.ceil((1 - p.age / p.life) * 4) / 4;
    if (p.glyph) text(p.glyph, p.x, p.y, p.c, p.s, "c");
    else rect(p.x, p.y, p.s, p.s, p.c);
  }
  g.globalAlpha = 1;
}

/* ---------- text that doesn't fit ---------- */
const SCROLL_SPEED = 18;
const SCROLL_PAUSE = 1.8;

/**
 * Text in a box `width` wide: drawn still when it fits, otherwise it slides to its end,
 * waits, and slides back.
 */
export function marquee(str: string, x: number, y: number, width: number, color: string, s = 1): void {
  const travel = textW(str, s) - width;
  if (travel <= 0) {
    text(str, x, y, color, s);
    return;
  }
  const move = travel / SCROLL_SPEED;
  const p = T % (2 * (SCROLL_PAUSE + move));
  const off = p < SCROLL_PAUSE ? 0 : p < SCROLL_PAUSE + move ? (p - SCROLL_PAUSE) * SCROLL_SPEED : p < 2 * SCROLL_PAUSE + move ? travel : travel - (p - 2 * SCROLL_PAUSE - move) * SCROLL_SPEED;
  g.save();
  g.beginPath();
  g.rect(Math.round(x), Math.round(y) - s, width, 7 * s);
  g.clip();
  text(str, x - Math.round(off), y, color, s);
  g.restore();
}

/** Like `marquee`, but what comes before the last " · " stays put and only the end slides. */
export function marqueeTail(str: string, x: number, y: number, width: number, color: string, s = 1): void {
  const cut = str.lastIndexOf(" · ");
  if (cut < 0 || textW(str, s) <= width) {
    marquee(str, x, y, width, color, s);
    return;
  }
  const head = str.slice(0, cut + 3);
  const hw = textW(head, s) + s;
  if (hw > width * 0.6) {
    marquee(str, x, y, width, color, s);
    return;
  }
  text(head, x, y, color, s);
  marquee(str.slice(cut + 3), x + hw, y, width - hw, color, s);
}
