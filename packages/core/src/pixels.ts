import { UNIT_COLORS } from "./units.ts";

/** Fills a rectangle of whole pixels: the only thing a drawing ever asks for, from the site's canvas or the bot's PNG. */
export type Pen = (x: number, y: number, w: number, h: number, color: string) => void;

/** The same pen, further right and down. */
export const moved = (pen: Pen, dx: number, dy: number): Pen => (x, y, w, h, color) => {
  pen(x + dx, y + dy, w, h, color);
};

/** The same pen, that can't draw out of a rectangle. */
export const clipped = (pen: Pen, left: number, top: number, width: number, height: number): Pen => (x, y, w, h, color) => {
  const x0 = Math.max(x, left);
  const y0 = Math.max(y, top);
  const x1 = Math.min(x + w, left + width);
  const y1 = Math.min(y + h, top + height);
  if (x1 > x0 && y1 > y0) pen(x0, y0, x1 - x0, y1 - y0, color);
};

/** Same seed, same drawing. */
export function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Which of its `n` steps an animation is at. */
export const step = (t: number, ms: number, n: number) => Math.floor(t / ms) % n;

/** A 3×5 font, 15 pixels a letter. */
const FONT: Record<string, string> = {
  A: "010101111101101",
  B: "110101110101110",
  C: "011100100100011",
  D: "110101101101110",
  E: "111100110100111",
  F: "111100110100100",
  G: "011100101101011",
  H: "101101111101101",
  I: "111010010010111",
  J: "001001001101010",
  K: "101101110101101",
  L: "100100100100111",
  M: "101111111101101",
  N: "110101101101101",
  O: "010101101101010",
  P: "110101110100100",
  Q: "010101101110011",
  R: "110101110101101",
  S: "011100010001110",
  T: "111010010010010",
  U: "101101101101111",
  V: "101101101101010",
  W: "101101111111101",
  X: "101101010101101",
  Y: "101101010010010",
  Z: "111001010100111",
  "0": "111101101101111",
  "1": "010110010010111",
  "2": "110001010100111",
  "3": "110001010001110",
  "4": "101101111001001",
  "5": "111100110001110",
  "6": "011100111101111",
  "7": "111001010010010",
  "8": "111101111101111",
  "9": "111101111001110",
  "-": "000000111000000",
  ":": "000010000010000",
  ".": "000000000000010",
  "/": "001001010100100",
  "·": "000000010000000",
  "%": "101001010100101",
  "#": "101111101111101",
  "+": "000010111010000",
  "=": "000111000111000",
  "|": "010010010010010",
  "?": "110001010000010",
  " ": "000000000000000",
};
export function txt(x: Pen, s: string, X: number, Y: number, c: string) {
  let cx = X;
  for (const ch of s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()) {
    const g = FONT[ch] ?? "";
    for (let i = 0; i < 15; i++) if (g[i] === "1") x(cx + (i % 3), Y + Math.floor(i / 3), 1, 1, c);
    cx += 4;
  }
}
export function sprite(x: Pen, map: readonly string[], X: number, Y: number, size = 1) {
  map.forEach((row, j) => {
    for (let i = 0; i < 16; i++) {
      const c = UNIT_COLORS[row[i] ?? "."];
      if (c) x(X + i * size, Y + j * size, size, size, c);
    }
  });
}
