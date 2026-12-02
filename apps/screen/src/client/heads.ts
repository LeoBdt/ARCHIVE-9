import { C, ctx2d, g, mapCanvas, mk, T } from "./gfx.ts";

// The same 16×16 sprite as the site, with more faces and a few hats.
const MAP = [
  "................", ".......rr.......", ".......ww.......", "...wwwwwwwwww...",
  "..wkkkkkkkkkkw..", "..wkVVVVVVVVkw..", "..wkVEEEEEEVkw..", "..wkVVVVVVVVkw..",
  "..wkkkkkkkkkkw..", "..wkgkgkgkgkkw..", "..wkkkkkkkkkkw..", "...wwwwwwwwww...",
  "................", ".....dddddd.....", "......dddd......", "................",
];

/** The visor (rows 5 to 7, columns 4 to 11) carries the face. */
const VISORS = {
  neutral: ["VVVVVVVV", "VEEEEEEV", "VVVVVVVV"],
  amused: ["VVEVVEVV", "VEVEEVEV", "VVVVVVVV"],
  curious: ["VVVVVEEV", "VEEVVEEV", "VEEVVVVV"],
  tired: ["VVVVVVVV", "VVVVVVVV", "VEEEEEEV"],
  annoyed: ["VEVVVVEV", "VVEEEEVV", "VVVVVVVV"],
  glitch: ["VEVEVVEV", "EEVVEEEV", "VVEVVVEE"],
  asleep: ["VVVVVVVV", "VVVVVVVV", "VzzzzzzV"],
  wide: ["VEEVVEEV", "VEEVVEEV", "VVVVVVVV"],
  hearts: ["EVEVVEVE", "EEEVVEEE", "VEVVVVEV"],
  closed: ["VVVVVVVV", "VEEVVEEV", "VVVVVVVV"],
  focus: ["VVVVVVVV", "EEEVVEEE", "VVVVVVVV"],
  sweat: ["VEEVVEEV", "VVVVVVVV", "VVEEEEVV"],
  talk1: ["VEEVVEEV", "VVVVVVVV", "VVVEEVVV"],
  talk2: ["VEEVVEEV", "VVVVVVVV", "VVEEEEVV"],
  puzzled: ["VVVVVEEV", "VEEVVVVV", "VVVVEEVV"],
  angry: ["EVVVVVVE", "VEEVVEEV", "VVVVVVVV"],
  load0: ["VVVVVVVV", "VvvvvvvV", "VVVVVVVV"],
  load1: ["VVVVVVVV", "VEEvvvvV", "VVVVVVVV"],
  load2: ["VVVVVVVV", "VEEEEvvV", "VVVVVVVV"],
  load3: ["VVVVVVVV", "VEEEEEEV", "VVVVVVVV"],
} as const;
export type Face = keyof typeof VISORS;
export const isFace = (s: string | null | undefined): s is Face => !!s && s in VISORS;

/** Accessories drawn over the head: rows, then where they sit. */
const ACCS = {
  glasses: [["ww..ww", "w.ww.w", "ww..ww"], 5, 5],
  crown: [["y.y.y", "yyyyy"], 6, -1],
  halo: [["..pppp..", ".p....p.", "..pppp.."], 4, -2],
  hat: [["....yyyy....", "..yyyyyyyy..", "yyyyyyyyyyyy"], 2, 1],
  bolt: [["..y", "yy.", "..y"], 13, 0],
  heart: [[".r.r.", "rrrrr", ".rrr.", "..r.."], 11, -1],
  q: [["ww.", "..w", ".w.", "...", ".w."], 13, -1],
} as const satisfies Record<string, readonly [readonly string[], number, number]>;

const PAL: Record<string, string | null> = {
  ".": null, r: C.red, w: C.text, k: C.k, V: C.visor, E: C.red, g: C.dim, d: C.redDim, z: C.edge, Z: C.faint, b: "#4a1a22", v: "#2a2a33", y: C.yellow, p: C.purple,
};

export const HEADS = {
  base: { face: "neutral", eye: C.red, acc: null },
  archiviste: { face: "curious", eye: C.blue, acc: "glasses" },
  inventeur: { face: "wide", eye: C.yellow, acc: "crown" },
  coeur: { face: "hearts", eye: C.redSoft, acc: "heart" },
  fache: { face: "angry", eye: C.red, acc: null },
  penseur: { face: "closed", eye: C.purple, acc: "halo" },
  menage: { face: "focus", eye: C.green, acc: "hat" },
  chargement: { face: "load3", eye: C.red, acc: null },
  glitch: { face: "glitch", eye: C.yellow, acc: "bolt" },
  bavard: { face: "talk1", eye: C.red, acc: null },
  perplexe: { face: "puzzled", eye: C.redSoft, acc: "q" },
  dodo: { face: "asleep", eye: C.red, acc: null },
} as const satisfies Record<string, { face: Face; eye: string; acc: keyof typeof ACCS | null }>;
export type HeadName = keyof typeof HEADS;

function rows(face: Face): string[] {
  const grid = MAP.map((r) => r.split(""));
  const put = (y: number, x: number, ch: string) => {
    const row = grid[y];
    if (row) row[x] = ch;
  };
  const visor = VISORS[face];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) put(5 + i, 4 + j, visor[i]?.[j] ?? "V");
  if (face === "asleep") for (const [y, x] of [[0, 13], [0, 14], [1, 14], [2, 13], [2, 14]] as const) put(y, x, "Z");
  if (face === "glitch") {
    grid[3] = [".", ...(grid[3] ?? [])].slice(0, 16);
    grid[9] = [...(grid[9] ?? []).slice(1), "."];
  }
  return grid.map((r) => r.join(""));
}

/** Every pixel of a face, with its colour: the intro gathers them one by one. */
export function headPixels(face: Face = "neutral"): { x: number; y: number; c: string }[] {
  const out: { x: number; y: number; c: string }[] = [];
  rows(face).forEach((row, y) => {
    row.split("").forEach((ch, x) => {
      const c = PAL[ch];
      if (c) out.push({ x, y, c });
    });
  });
  return out;
}

const cache = new Map<string, HTMLCanvasElement>();
/** A 16×18 picture: two rows on top leave room for hats. */
export function headCanvas(face: Face, eye: string, acc: keyof typeof ACCS | null, blink: boolean): HTMLCanvasElement {
  const key = `${face}${eye}${acc ?? ""}${blink ? "b" : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = mk(16, 18);
  const x = ctx2d(c);
  let r = rows(face);
  if (blink) r = r.map((s) => s.replace(/E/g, "b"));
  x.drawImage(mapCanvas(r, { ...PAL, E: eye }), 0, 2);
  if (acc) {
    const [art, ax, ay] = ACCS[acc];
    x.drawImage(mapCanvas(art, PAL), ax, ay + 2);
  }
  cache.set(key, c);
  return c;
}

const plainCache = new Map<string, HTMLCanvasElement>();
/**
 * The bare head of the event scenes: 16×16 at (x, y), any eye colour, no hat, no blink.
 * With `mono`, a one-colour silhouette with only the eyes lit.
 */
export function plainHead(x: number, y: number, s: number, face: Face = "neutral", eye: string = C.red, mono?: string): void {
  const key = `${face}${eye}${mono ?? ""}`;
  let c = plainCache.get(key);
  if (!c) {
    const grid = MAP.map((r) => r.split(""));
    const visor = VISORS[face];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) {
      const row = grid[5 + i];
      if (row) row[4 + j] = visor[i]?.[j] ?? "V";
    }
    const pal: Record<string, string | null> = mono ? { ".": null, r: mono, w: mono, k: mono, V: "#000", E: eye, g: mono, d: null, z: mono } : { ...PAL, E: eye };
    c = mapCanvas(grid.map((r) => r.join("")), pal);
    plainCache.set(key, c);
  }
  g.drawImage(c, Math.round(x), Math.round(y), 16 * s, 16 * s);
}

/** Draws a head at scale `s`, its 16×16 body starting at (x, y). Blinks every 4.2 s. */
export function drawHead(x: number, y: number, s: number, name: HeadName = "base", face?: Face, blinkOn = true): void {
  const h = HEADS[name];
  const f = face ?? h.face;
  const ph = (T % 4.2) / 4.2;
  const blink = blinkOn && f !== "asleep" && ph > 0.93 && ph < 0.97;
  g.drawImage(headCanvas(f, h.eye, h.acc, blink), Math.round(x), Math.round(y - 2 * s), 16 * s, 18 * s);
}
