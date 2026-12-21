import { UNIT_COLORS, UNIT_IDS, UNIT_SPRITES, type UnitId } from "@archive-9/core";
import type { RoomState } from "./units.ts";

/* Everything « L'équipe » draws, in flat pixels: the nine rooms, the banners, the faces. The backdrop of a room always
   moves; its tools only when the unit works. */

type Ctx = CanvasRenderingContext2D;

const C = { r: "#ff4757", V: "#16161c", k: "#2b2b35", d: "#5c1420", i: "#34343c" };

function R(x: Ctx, X: number, Y: number, w: number, h: number, c: string) {
  x.fillStyle = c;
  x.fillRect(X, Y, w, h);
}
/** Same seed, same drawing. */
function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A 3×5 font, 15 pixels a letter. */
const F: Record<string, string> = {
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
function txt(x: Ctx, s: string, X: number, Y: number, c: string) {
  x.fillStyle = c;
  let cx = X;
  for (const ch of s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()) {
    const g = F[ch] ?? "";
    for (let i = 0; i < 15; i++) if (g[i] === "1") x.fillRect(cx + (i % 3), Y + Math.floor(i / 3), 1, 1);
    cx += 4;
  }
}
function sprite(x: Ctx, map: readonly string[], X: number, Y: number, size = 1) {
  map.forEach((row, j) => {
    for (let i = 0; i < 16; i++) {
      const c = UNIT_COLORS[row[i] ?? "."];
      if (c) R(x, X + i * size, Y + j * size, size, size, c);
    }
  });
}

/** A room in pixels; ARCHIVE-9's hall is as wide as two of them and the gap. */
export const ROOM_W = 88;
export const ROOM_H = 50;
export const HALL_W = 178;
const RW = ROOM_W;
/** Where the floor starts. */
const FL = 43;
const K = {
  wd: "#7a5a34",
  wk: "#523b22",
  wl: "#c9a66b",
  au: "#e0a93b",
  st: "#6b6b78",
  sl: "#8b8b98",
  sd: "#3a3a44",
  pa: "#e9e4d6",
  ps: "#cfc6b1",
  gr: "#6ee7a8",
  gd: "#2f6b4b",
  bl: "#1f4f63",
};
const step = (t: number, ms: number, n: number) => Math.floor(t / ms) % n;
const clip = (x: Ctx, X: number, Y: number, w: number, h: number, f: () => void) => {
  x.save();
  x.beginPath();
  x.rect(X, Y, w, h);
  x.clip();
  f();
  x.restore();
};
function sky(x: Ctx, X: number, Y: number, w: number, h: number, t: number, day: boolean, seed: number) {
  clip(x, X, Y, w, h, () => {
    R(x, X, Y, w, h, day ? "#7fa9c9" : "#111b30");
    if (day)
      for (let i = 0; i < 1 + w / 24; i++) {
        const c = X - 12 + ((Math.floor(t / 420) + i * 29 + seed * 11) % (w + 24)),
          y = Y + 2 + ((i * 5 + seed) % Math.max(3, h - 5));
        R(x, c, y + 1, 9, 2, "#dfe9f0");
        R(x, c + 2, y, 5, 1, "#dfe9f0");
      }
    else {
      const r = rng(seed * 71 + 5);
      for (let i = 0; i < 2 + (w * h) / 40; i++) {
        const a = X + Math.floor(r() * w),
          b = Y + Math.floor(r() * h);
        R(x, a, b, 1, 1, step(t + i * 610, 500, 5) ? "#e9e9ee" : "#4a5570");
      }
    }
  });
}
function win(x: Ctx, X: number, Y: number, t: number, day: boolean, seed: number, w = 8, h = 10) {
  R(x, X - 1, Y - 1, w + 2, h + 2, K.sd);
  sky(x, X, Y, w, h, t, day, seed);
  R(x, X + (w >> 1), Y, 1, h, K.sd);
  R(x, X, Y + (h >> 1), w, 1, K.sd);
  R(x, X - 2, Y + h + 1, w + 4, 1, K.st);
}
function flame(x: Ctx, X: number, Y: number, t: number) {
  const k = step(t + X * 37, 130, 4);
  R(x, X, Y + 1, 3, 3, C.r);
  R(x, X + (k & 1), Y - (k > 1 ? 1 : 0), 2, 3, "#ff8a3d");
  R(x, X + 1, Y + 2, 1, 2, "#ffe08a");
}
function torch(x: Ctx, X: number, Y: number, t: number) {
  R(x, X, Y + 4, 3, 1, K.st);
  R(x, X + 1, Y + 5, 1, 6, K.wk);
  flame(x, X, Y, t);
}
function face(x: Ctx, X: number, Y: number, w: number, h: number, hair: string, skin: string, blink: boolean) {
  R(x, X, Y, w, h, K.au);
  R(x, X + 1, Y + 1, w - 2, h - 2, "#1f4a40");
  const a = X + (w >> 1) - 2;
  R(x, a, Y + 3, 5, 5, skin);
  R(x, a, Y + 2, 5, 2, hair);
  if (!blink) {
    R(x, a + 1, Y + 5, 1, 1, C.V);
    R(x, a + 3, Y + 5, 1, 1, C.V);
  }
  R(x, a - 1, Y + 8, 7, h - 9, hair);
}
function books(x: Ctx, X: number, Y: number, w: number, rows: number) {
  R(x, X, Y, w, rows * 8 + 1, K.wk);
  for (let r = 0; r < rows; r++) {
    R(x, X + 1, Y + 1 + r * 8, w - 2, 7, "#2a1f14");
    for (let i = 0; i < w - 3; i += 2) {
      const h = 4 + ((i * 5 + r * 3) % 3);
      R(x, X + 1 + i, Y + 8 + r * 8 - h, 2, h, [C.d, K.bl, K.wl, "#8a2a33", K.ps][(i / 2 + r * 2) % 5] ?? C.d);
    }
  }
}
function dust(x: Ctx, w: number, t: number, n: number) {
  for (let i = 0; i < 5; i++) R(x, (i * 23 + n * 7 + Math.floor(t / 300)) % w, 8 + ((i * 9 + Math.floor(t / 700)) % 28), 1, 1, "#8f7d62");
}
function gear(x: Ctx, cx: number, cy: number, r: number, a: number, c: string) {
  for (let i = 0; i < 8; i++) {
    const g = a + (i * Math.PI) / 4;
    R(x, Math.round(cx + Math.cos(g) * (r + 1)) - 1, Math.round(cy + Math.sin(g) * (r + 1)) - 1, 2, 2, c);
  }
  for (let y = -r; y <= r; y++) {
    const h = Math.floor(Math.sqrt(r * r - y * y));
    R(x, cx - h, cy + y, h * 2, 1, c);
  }
  R(x, cx - 1, cy - 1, 2, 2, C.V);
}
function bird(x: Ctx, X: number, Y: number, up: boolean) {
  R(x, X, Y, 4, 2, "#e9e9ee");
  R(x, X + 4, Y, 1, 1, C.r);
  R(x, X + 1, up ? Y - 2 : Y + 2, 2, 2, "#bdbdc8");
}

const CROWD: [x: number, hair: string, body: string][] = [
  [18, "#8a4a2c", K.bl],
  [40, "#2b2b35", "#8a2a33"],
  [61, "#c9a66b", K.gd],
];
const PORTRAITS: [hair: string, skin: string][] = [
  ["#8a4a2c", "#e0b48c"],
  ["#2b2b35", "#c98d63"],
  ["#c9a66b", "#f0cfa8"],
  ["#8a2a33", "#a86d48"],
];

/* each room draws its backdrop, says where its unit stands, and gives what goes in front */
const ROOM: Record<Exclude<UnitId, 9>, (x: Ctx, t: number, on: boolean, day: boolean) => [number, number, () => void]> = {
  1: (x, t, on, day) => {
    // the sorting room: the counter, the big stamp, the mail
    [8, 27, 46, 65].forEach((X, i) => { win(x, X, 5, t, day, i + 1); });
    for (let i = 0; i < 5; i++) R(x, 76, 38 - i * 3, 9 - (i % 2), 2, i % 2 ? K.ps : K.pa);
    dust(x, RW, t, 1);
    return [
      56,
      28,
      () => {
        const k = on ? step(t, 130, 9) : 0,
          dn = k === 4 || k === 5 ? 7 : k === 3 || k === 6 ? 3 : 0;
        R(x, 4, 32, 48, 3, K.wl);
        R(x, 6, 35, 44, 10, K.wd);
        for (let i = 0; i < 4; i++) R(x, 9 + i * 11, 37, 7, 6, K.wk);
        R(x, 22, 10, 3, 22, K.wd);
        R(x, 39, 10, 3, 22, K.wd);
        R(x, 20, 8, 24, 3, K.wk);
        R(x, 31, 11, 2, 8 + dn, K.st);
        R(x, 27, 18 + dn, 10, 4, C.r);
        R(x, 27, 21 + dn, 10, 1, C.d);
        const slide = on ? step(t, 65, 18) : 0;
        for (let i = 0; i < 3; i++) {
          const X = 6 + i * 18 + slide;
          if (X < 46) {
            R(x, X, 29, 7, 3, K.pa);
            R(x, X + 3, 30, 1, 1, i || (on && slide > 9) ? C.r : K.ps);
          }
        }
      },
    ];
  },
  2: (x, t, on, day) => {
    // the workshop: the desk, the red book, the shelves, the clock
    books(x, 60, 8, 25, 4);
    win(x, 8, 6, t, day, 4, 10, 12);
    R(x, 40, 6, 12, 26, K.wk);
    R(x, 42, 8, 8, 8, K.pa);
    R(x, 45, 9, 1, 4, C.V);
    R(x, 46, 12, 2, 1, C.V);
    R(x, 42, 18, 8, 12, "#2a1f14");
    const p = Math.round(2.4 * Math.sin(t / 420));
    R(x, 46, 18, 1, 4, K.au);
    R(x, 46 + Math.round(p / 2), 22, 1, 3, K.au);
    R(x, 45 + p, 25, 3, 3, K.au);
    dust(x, 60, t, 2);
    return [
      38,
      28,
      () => {
        R(x, 6, 33, 34, 3, K.wl);
        R(x, 8, 36, 3, 9, K.wd);
        R(x, 35, 36, 3, 9, K.wd);
        R(x, 9, 27, 3, 6, K.pa);
        flame(x, 9, 22, t);
        R(x, 17, 30, 18, 3, C.d);
        R(x, 18, 28, 8, 3, K.pa);
        R(x, 27, 28, 7, 3, K.pa);
        R(x, 26, 28, 1, 4, C.r);
        const w = on ? step(t, 150, 14) : 9;
        R(x, 19, 29, Math.min(6, w), 1, C.i);
        if (w > 6) R(x, 28, 29, Math.min(5, w - 6), 1, C.i);
        if (on) {
          const q = w > 6 ? 21 + w : 19 + w;
          for (let i = 0; i < 5; i++) R(x, q + i, 27 - i, 2, 1, i > 1 ? "#f3f0e7" : C.r);
        }
      },
    ];
  },
  3: (x, t, on, day) => {
    // the archives: the long wall of drawers, the reading table
    [8, 25, 42, 59, 76].forEach((X, i) => { win(x, X, 4, t, day, i + 6, 7, 6); });
    const o = on ? step(t, 900, 14) : -1,
      far = on && step(t, 225, 4) > 0 ? 3 : 1;
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 7; c++) {
        const X = 2 + c * 12,
          Y = 15 + r * 9,
          op = o === (c * 5 + r * 3) % 14 && r * 7 + c < 14;
        if (op) {
          R(x, X + 2, Y - 3, 3, 5, K.pa);
          R(x, X + 6, Y - 2, 3, 4, "#f3f0e7");
        }
        R(x, X, Y + (op ? far : 0), 11, 8, op ? K.wl : K.wd);
        R(x, X, Y + (op ? far : 0), 11, 1, K.wl);
        R(x, X + 3, Y + 3 + (op ? far : 0), 5, 2, K.pa);
        R(x, X, Y + 8, 11, 1, K.wk);
      }
    dust(x, RW, t, 3);
    return [
      on ? 30 + Math.round(16 * Math.sin(t / 1500)) : 34,
      28,
      () => {
        R(x, 62, 37, 26, 3, K.wl);
        R(x, 64, 40, 3, 7, K.wd);
        R(x, 84, 40, 3, 7, K.wd);
        R(x, 68, 35, 9, 2, K.pa);
        R(x, 69, 33, 7, 2, K.ps);
        R(x, 81, 32, 2, 5, K.pa);
        flame(x, 80, 27, t);
      },
    ];
  },
  4: (x, t, on, day) => {
    // the gallery: gold frames that blink, the easel
    PORTRAITS.forEach(([hair, skin], i) => {
      face(x, i % 2 ? 18 : 4, i > 1 ? 21 : 4, 12, 14, hair, skin, step(t + i * 1130, 160, 27) === 0);
    });
    win(x, 74, 6, t, day, 12, 9, 13);
    torch(x, 34, 12, t);
    dust(x, RW, t, 4);
    return [
      37,
      28,
      () => {
        R(x, 62, 9, 2, 4, K.wd);
        R(x, 53, 13, 20, 21, K.wl);
        R(x, 54, 14, 18, 19, K.pa);
        R(x, 51, 34, 24, 2, K.wd);
        R(x, 55, 36, 2, 10, K.wd);
        R(x, 69, 36, 2, 10, K.wd);
        const k = on ? step(t, 190, 19) : 18;
        for (let i = 0; i < Math.min(16, k); i++) R(x, i > 8 ? 57 : 60, 16 + i, i > 8 ? 12 : 6, 1, i > 8 ? "#8a2a33" : i < 3 ? K.wk : "#e0b48c");
        if (k > 6) {
          R(x, 61, 21, 1, 1, C.V);
          R(x, 64, 21, 1, 1, C.V);
        }
        if (on && k < 16) {
          R(x, 52, 17 + k, 7, 1, K.wd);
          R(x, 58, 16 + k, 2, 2, C.r);
        }
      },
    ];
  },
  5: (x, t, on, d) => {
    // the watchtower, over the kingdom
    sky(x, 0, 0, RW, FL, t, d, 3);
    const m = d ? "#5f7f8f" : "#1b2740",
      g = d ? "#4d7a52" : "#182b25",
      s = d ? "#59596a" : "#2b2b3a";
    for (let X = 0; X < RW; X++) {
      const h = Math.round(20 + 5 * Math.sin(X / 9) + 3 * Math.sin(X / 4));
      R(x, X, h, 1, 40 - h, m);
      if (h < 16) R(x, X, h, 1, 2, d ? "#dfe9f0" : "#4a5570");
    }
    R(x, 0, 28, RW, 15, g);
    for (let i = 0; i < 9; i++) R(x, 60 + ((i * 7 + Math.floor(t / 260)) % 28), 32 + (i % 3) * 2, 3, 1, d ? "#a9d0e6" : "#3b5a86");
    R(x, 11, 17, 20, 15, s);
    [11, 17, 23, 28].forEach((X) => { R(x, X, 14, 3, 3, s); });
    R(x, 15, 20, 12, 6, C.V);
    R(x, 17, 22, 8, 1, step(t, 170, 23) ? C.r : C.V);
    const f = step(t, 260, 2);
    R(x, 20, 7, 1, 8, K.st);
    R(x, 21, 7 + f, 5, 3, C.r);
    R(x, 26, 8 - f, 2, 2, C.r);
    R(x, 65, 19, 7, 13, s);
    for (let i = 0; i < 4; i++) R(x, 65 + i, 18 - i, 7 - i * 2, 1, C.r);
    R(x, 68, 23, 1, 2, "#ffe08a");
    if (on) {
      const k = step(t, 60, 110),
        X = k < 55 ? 52 + k * 0.7 : 90 - (k - 55) * 0.7;
      bird(x, Math.round(X), 18 - Math.round(6 * Math.sin((k / 110) * Math.PI)), step(t, 140, 2) === 1);
    } else
      for (let i = 0; i < 2; i++) {
        const X = ((Math.floor(t / 210) + i * 41) % 100) - 6;
        R(x, X, 10 + i * 3, 2, 1, C.V);
        R(x, X + 3, 10 + i * 3, 2, 1, C.V);
        R(x, X + 2, 11 + i * 3 - step(t + i * 90, 240, 2), 1, 1, C.V);
      }
    for (let i = 0; i < 6; i++) R(x, i * 16 - 2, 32, 9, 5, K.st);
    R(x, 0, 36, RW, 8, K.st);
    R(x, 0, 36, RW, 1, K.sl);
    R(x, 0, 0, RW, 4, "#5c1420");
    R(x, 0, 4, RW, 1, C.r);
    R(x, 5, 5, 4, 38, K.wd);
    R(x, 79, 5, 4, 38, K.wd);
    R(x, 5, 5, 1, 38, K.wl);
    R(x, 79, 5, 1, 38, K.wl);
    return [
      36,
      28,
      () => {
        if (!on) bird(x, 60, 33, step(t, 900, 5) === 0);
      },
    ];
  },
  6: (x, t, on, day) => {
    // the printing house: the press and its sheets
    win(x, 60, 5, t, day, 14, 9, 10);
    win(x, 75, 5, t, day, 15, 9, 10);
    R(x, 50, 19, 38, 1, K.st);
    for (let i = 0; i < 4; i++) {
      const w = step(t + i * 400, 800, 2);
      R(x, 52 + i * 9 + w, 20, 6, 8, i % 2 ? K.ps : K.pa);
      R(x, 53 + i * 9 + w, 22, 4, 1, C.i);
      R(x, 53 + i * 9 + w, 24, 3, 1, C.i);
    }
    R(x, 78, 34, 9, 10, K.wd);
    R(x, 78, 36, 9, 1, K.st);
    R(x, 78, 41, 9, 1, K.st);
    const k = on ? step(t, 110, 14) : 0,
      dn = k < 4 ? k * 2 : k < 7 ? 7 : Math.max(0, 7 - (k - 6) * 2);
    R(x, 5, 6, 5, 38, K.wd);
    R(x, 38, 6, 5, 38, K.wd);
    R(x, 3, 4, 42, 5, K.wk);
    R(x, 3, 4, 42, 1, K.wl);
    R(x, 22, 9, 4, 8 + dn, K.st);
    for (let y = 10; y < 16 + dn; y += 2) R(x, 22, y, 4, 1, K.sl);
    R(x, 12, 17 + dn, 24, 4, K.sd);
    R(x, 12, 17 + dn, 24, 1, K.st);
    R(x, 10, 31, 28, 4, K.wl);
    R(x, 10, 35, 28, 9, K.wk);
    R(x, 14, 29, 20, 2, K.pa);
    dust(x, RW, t, 6);
    return [
      52,
      28,
      () => {
        if (on && k > 6) {
          const X = 14 + (k - 6) * 4;
          R(x, X, 29, 14, 2, K.pa);
          R(x, X + 2, 29, 8, 1, C.i);
        }
      },
    ];
  },
  7: (x, t, on) => {
    // the balcony, and the people below
    R(x, 24, 4, 40, 39, K.sd);
    R(x, 26, 6, 36, 37, "#1a1318");
    const s = Math.round(Math.sin(t / 700));
    R(x, 26, 6, 7 + s, 26, "#8a2a33");
    R(x, 55 - s, 6, 7 + s, 26, "#8a2a33");
    R(x, 28 + s, 6, 1, 26, C.d);
    R(x, 58 - s, 6, 1, 26, C.d);
    R(x, 24, 4, 40, 2, K.au);
    torch(x, 13, 13, t);
    torch(x, 72, 13, t + 300);
    if (on)
      for (let i = 0; i < 3; i++) {
        const a = (Math.floor(t / 110) + i * 4) % 12,
          h = 3 + a * 2;
        if (a < 7) {
          R(x, 55 + a * 2, 22 - (h >> 1), 1, h, C.r);
          R(x, 32 - a * 2, 22 - (h >> 1), 1, h, C.r);
        }
      }
    return [
      36,
      15,
      () => {
        R(x, 12, 30, 64, 2, K.wl);
        for (let X = 13; X < 76; X += 6) R(x, X, 32, 2, 6, K.wd);
        R(x, 10, 38, 68, 3, K.wd);
        R(x, 10, 40, 68, 1, K.wk);
        if (on)
          CROWD.forEach(([X, c, body], i) => {
            const y = 44 - step(t + i * 230, 340, 2);
            R(x, X, y, 7, 6, "#e0b48c");
            R(x, X, y - 1, 7, 3, c);
            R(x, X - 2, y + 5, 11, 3, body);
          });
      },
    ];
  },
  8: (x, t, on) => {
    // the engine room: pipes, gears, screens
    R(x, 0, 6, RW, 2, K.au);
    R(x, 0, 8, RW, 1, K.wd);
    [20, 45, 70].forEach((X) => {
      R(x, X, 8, 3, 13, K.au);
      R(x, X + 2, 8, 1, 13, K.wd);
      R(x, X - 1, 12, 5, 2, K.wl);
    });
    const v = on ? 260 : 900;
    gear(x, 9, 20, 6, t / v, K.au);
    gear(x, 19, 29, 4, (-t / v) * 1.5 + 0.4, K.wl);
    R(x, 27, 20, 59, 24, C.k);
    R(x, 27, 20, 59, 1, K.st);
    for (let i = 0; i < 3; i++) {
      const X = 30 + i * 19;
      R(x, X, 23, 16, 10, "#07100b");
      for (let c = 0; c < 14; c++) {
        const q = (c + i * 5 + Math.floor(t / (on ? 90 : 220))) % 14,
          y = q === 5 ? -3 : q === 6 ? 2 : 0;
        R(x, X + 1 + c, 28 + Math.min(0, y), 1, Math.abs(y) + 1, c > 9 ? K.gr : K.gd);
      }
      for (let b = 0; b < 5; b++) R(x, X + 1 + b * 3, 36, 2, 1, step(t + b * 370 + i * 910, 420, 4) ? K.gr : C.r);
      R(x, X, 39, 16, 2, C.V);
    }
    for (let i = 0; i < 3; i++) {
      const a = (Math.floor(t / 170) + i * 6) % 18;
      if (a < 11) {
        const z = 2 + (a >> 2);
        R(x, 71 + (a >> 1) - 1, 17 - a, z, z, a > 6 ? "#4a4a55" : "#8b8b98");
      }
    }
    return [
      36,
      28,
      () => {
        if (on) {
          const k = step(t, 160, 2);
          R(x, 51, 33 + k, 6, 2, K.sl);
          R(x, 56, 32 + k, 3, 4, K.sl);
          R(x, 58, 33 + k, 1, 2, C.k);
        }
      },
    ];
  },
};
function throne(x: Ctx, t: number, W: number) {
  // his hall: the throne, the steps, the torches, the gallery and the stairs
  const c = W / 2;
  PORTRAITS.forEach(([hair, skin], i) => {
    face(x, i % 2 ? 17 : 4, i > 1 ? 22 : 6, 11, 13, hair, skin, step(t + i * 970, 160, 29) === 0);
  });
  for (let i = 0; i < 9; i++) {
    R(x, W - 34 + i * 4, 39 - i * 4, 40, 2, K.st);
    R(x, W - 34 + i * 4, 41 - i * 4, 40, 2, K.sd);
  }
  [c - 38, c + 28].forEach((X, i) => {
    const k = i + 1;
    R(x, X - 1, 3, 12, 1, K.au);
    for (let y = 0; y < 26; y++) R(x, X + Math.round((Math.sin(t / 520 + y / 6 + k) * y) / 20), 4 + y, 10, 1, y > 22 ? K.au : K.bl);
    const s = Math.round(Math.sin(t / 520 + 1.7 + k) * 0.5);
    R(x, X + 3 + s, 12, 4, 6, C.r);
  });
  [c - 54, c + 46].forEach((X) => {
    R(x, X, 0, 8, FL, K.st);
    R(x, X, 0, 2, FL, K.sl);
    R(x, X - 2, FL - 3, 12, 3, K.sl);
    R(x, X - 2, 0, 12, 3, K.sl);
  });
  R(x, c - 32, 43, 64, 3, K.st);
  R(x, c - 32, 43, 64, 1, K.sl);
  R(x, c - 40, 46, 80, 4, K.sd);
  R(x, c - 40, 46, 80, 1, K.sl);
  R(x, c - 9, 42, 18, 8, "#8a2a33");
  R(x, c - 9, 46, 18, 1, C.r);
  R(x, c - 19, 6, 38, 37, K.wk);
  R(x, c - 17, 8, 34, 30, "#8a2a33");
  R(x, c - 19, 4, 38, 2, K.au);
  [c - 19, c - 2, c + 15].forEach((X) => { R(x, X, 1, 4, 3, K.au); });
  R(x, c - 1, 0, 2, 2, C.r);
  R(x, c - 24, 30, 6, 13, K.wk);
  R(x, c + 18, 30, 6, 13, K.wk);
  R(x, c - 25, 28, 8, 2, K.au);
  R(x, c + 17, 28, 8, 2, K.au);
  torch(x, c - 36, 32, t);
  torch(x, c + 33, 32, t + 200);
}

/** The same faces, eyes closed. */
const SHUT = Object.fromEntries(UNIT_IDS.map((id) => [id, UNIT_SPRITES[id].map((r) => r.replaceAll("E", "V"))])) as unknown as Record<UnitId, string[]>;

/** One frame of a room. `time` in milliseconds: 0 gives a still picture. */
export function drawRoom(canvas: HTMLCanvasElement, id: UnitId, state: RoomState, day: boolean, time: number) {
  const x = canvas.getContext("2d");
  if (!x) return;
  const W = canvas.width;
  const H = canvas.height;
  const on = state === "work";
  const t = state === "off" ? 0 : time;
  const joint = on ? "#3b2c28" : "#252023";
  R(x, 0, 0, W, H, on ? "#46352f" : "#2c2628");
  for (let y = 5, k = 0; y < FL; y += 6, k++) {
    R(x, 0, y, W, 1, joint);
    for (let X = k % 2 ? 0 : 9; X < W; X += 18) R(x, X, y - 5, 1, 5, joint);
  }
  const wood = id === 2 || id === 6;
  for (let X = 0, k = 0; X < W; X += 11, k++) {
    R(x, X, FL, 11, 7, wood ? "#6b4a2a" : k % 2 ? "#5b5349" : "#7a6f60");
    R(x, X, FL + 3, 11, 4, wood ? "#5c3f24" : k % 2 ? "#7a6f60" : "#5b5349");
  }
  const map = (state === "off" || step(t + id * 777, 150, 31) === 1 ? SHUT : UNIT_SPRITES)[id];
  if (id === 9) {
    throne(x, t, W);
    sprite(x, map, W / 2 - 16, 7 + (on ? Math.round(Math.sin(t / 260)) : 0), 2);
  } else {
    const [X, Y, front] = ROOM[id](x, t, on, day);
    sprite(x, map, X, Y + (on ? Math.round(Math.sin(t / 220 + id)) : 0));
    front();
  }
  if (!on) R(x, 0, 0, W, H, state === "off" ? "rgba(6,6,11,.72)" : "rgba(10,10,18,.4)");
  if (state === "cap") {
    // The portcullis is down.
    for (let X = 3; X < W; X += 9) {
      R(x, X, 0, 2, H - 5, K.st);
      R(x, X, H - 5, 1, 2, K.st);
    }
    for (let y = 5; y < H - 6; y += 10) {
      R(x, 0, y, W, 2, K.st);
      R(x, 0, y, W, 1, K.sl);
    }
    R(x, W / 2 - 18, 18, 36, 13, C.V);
    R(x, W / 2 - 17, 19, 34, 11, C.r);
    txt(x, "PLAFOND", W / 2 - 13, 22, C.V);
  }
  if (state === "off" && id === 9) txt(x, "Z Z", W / 2 + 20, 5, "#d4d4dc");
}

/** A unit's face on 24×24, its number in the corner. */
export function drawFace(canvas: HTMLCanvasElement, id: UnitId) {
  const x = canvas.getContext("2d");
  if (!x) return;
  R(x, 0, 0, 24, 24, "#16161c");
  for (let y = 0; y < 24; y += 2) R(x, 0, y, 24, 1, "#121217");
  sprite(x, UNIT_SPRITES[id], 3, 3);
  R(x, 16, 14, 5, 7, id === 9 ? "#ff4757" : "#e9e4d6");
  txt(x, String(id), 17, 15, id === 9 ? "#16161c" : "#8a2a33");
}

const LABEL: Record<UnitId, string> = {
  9: "ARCHIVE-9",
  1: "ARCHIVE-1 · TRI",
  2: "ARCHIVE-2 · ANALYSE",
  3: "ARCHIVE-3 · RANGEMENT",
  4: "ARCHIVE-4 · PORTRAITS",
  5: "ARCHIVE-5 · DEHORS",
  6: "ARCHIVE-6 · FICHIERS",
  7: "ARCHIVE-7 · VOCAL",
  8: "ARCHIVE-8 · SANTE",
};

/** A unit's banner on 170×60, its job written in the corner. */
export function drawBanner(canvas: HTMLCanvasElement, id: UnitId) {
  const x = canvas.getContext("2d");
  if (!x) return;
  BANNER[id](x);
  const label = LABEL[id];
  const w = label.length * 4 - 1;
  R(x, 165 - w, 2, w + 5, 9, id === 2 || id === 6 ? "#1a1a20" : "#0a0a0d");
  txt(x, label, 168 - w, 4, id === 9 ? "#ff4757" : "#e9e9ee");
}

const BANNER: Record<UnitId, (x: Ctx) => void> = {
  9: (x) => {
    R(x, 0, 0, 170, 60, "#0a0a0d");
    for (let y = 0; y < 60; y += 2) R(x, 0, y, 170, 1, "#101015");
    R(x, 18, 10, 134, 40, "#e9e9ee");
    R(x, 20, 12, 130, 36, "#2b2b35");
    R(x, 26, 18, 118, 24, "#16161c");
    R(x, 24, 27, 122, 6, "#5c1420");
    R(x, 32, 28, 106, 4, "#ff4757");
    for (let i = 0; i < 6; i++) R(x, 40 + i * 16, 44, 8, 2, "#6b6b78");
  },
  1: (x) => {
    R(x, 0, 0, 170, 60, "#0a0a0d");
    for (let i = 4; i < 170; i += 10) {
      R(x, i, 0, 3, 60, "#2b2b35");
      R(x, i, 0, 1, 60, "#3a3a44");
    }
    R(x, 0, 27, 170, 1, "#5c1420");
    R(x, 0, 28, 170, 2, "#ff4757");
    R(x, 0, 30, 170, 1, "#5c1420");
    R(x, 80, 4, 10, 6, "#ff4757");
    R(x, 82, 2, 6, 2, "#ff8a95");
  },
  2: (x) => {
    R(x, 0, 0, 170, 60, "#e9e4d6");
    for (let y = 8; y < 60; y += 6) R(x, 0, y, 170, 1, "#cfc6b1");
    R(x, 22, 0, 1, 60, "#ff4757");
    R(x, 24, 0, 1, 60, "#ff8a95");
    const r = rng(7);
    for (let y = 4; y < 50; y += 6) {
      let X = 30;
      while (X < 120) {
        const w = 3 + Math.floor(r() * 12);
        R(x, X, y, w, 2, "#34343c");
        X += w + 3;
      }
    }
    R(x, 124, 24, 40, 16, "#8a2a33");
    R(x, 126, 26, 36, 12, "#e9e4d6");
    txt(x, "#K7QX3M", 128, 29, "#8a2a33");
  },
  3: (x) => {
    R(x, 0, 0, 170, 60, "#1a1a20");
    for (let c = 0; c < 5; c++)
      for (let r = 0; r < 3; r++) {
        const X = 6 + c * 33,
          Y = 4 + r * 18,
          o = c === 3 && r === 1 ? 3 : 0;
        R(x, X, Y + o, 30, 15, o ? "#3a3a44" : "#2b2b35");
        R(x, X, Y + o, 30, 1, "#6b6b78");
        R(x, X + 9, Y + 3 + o, 12, 4, "#e9e4d6");
        R(x, X + 10, Y + 5 + o, 10, 1, "#c9a66b");
        R(x, X + 13, Y + 10 + o, 4, 2, "#ff4757");
        if (o) {
          R(x, X + 4, Y - 2, 8, 5, "#e9e4d6");
          R(x, X + 16, Y - 3, 9, 6, "#f3f0e7");
        }
      }
  },
  4: (x) => {
    R(x, 0, 0, 170, 60, "#16161c");
    const frames: [number, number, number, number][] = [
      [8, 8, 22, 28],
      [36, 4, 30, 36],
      [72, 10, 20, 24],
      [98, 6, 26, 32],
      [130, 12, 20, 22],
      [154, 4, 14, 18],
    ];
    frames.forEach((f, i) => {
      const [X, Y, w, h] = f;
      R(x, X, Y, w, h, i === 1 ? "#ff4757" : "#e9e4d6");
      R(x, X + 2, Y + 2, w - 4, h - 4, "#2b2b35");
      const cx = (X + w / 2) | 0,
        hy = (Y + h / 2 - 4) | 0;
      R(x, cx - 3, hy, 6, 6, "#6b6b78");
      R(x, cx - 6, hy + 8, 12, h - 12 - (hy - Y) > 0 ? Math.min(6, Y + h - 3 - (hy + 8)) : 0, "#6b6b78");
    });
  },
  5: (x) => {
    R(x, 0, 0, 170, 60, "#0a0a0d");
    for (let X = 0; X < 170; X += 8) for (let Y = 2; Y < 40; Y += 8) R(x, X, Y, 1, 1, "#3a3a44");
    const r = rng(3);
    for (let i = 0; i < 14; i++) R(x, Math.floor(r() * 170), Math.floor(r() * 30), 1, 1, "#e9e9ee");
    for (let X = 0; X < 170; X++) {
      const h = 34 + Math.round(6 * Math.sin(X / 14) + 3 * Math.sin(X / 5));
      R(x, X, h, 1, 60 - h, "#1a1a20");
      R(x, X, h, 1, 1, "#3a3a44");
    }
    for (let X = 6; X < 146; X += 4) {
      const Y = 40 - Math.round(((X - 6) / 140) * 18 + 3 * Math.sin(X / 11));
      R(x, X, Y, 2, 2, "#ff4757");
    }
    R(x, 146, 18, 2, 2, "#ff4757");
    R(x, 150, 18, 2, 2, "#ff4757");
    R(x, 148, 20, 2, 2, "#ff4757");
    R(x, 146, 22, 2, 2, "#ff4757");
    R(x, 150, 22, 2, 2, "#ff4757");
  },
  6: (x) => {
    R(x, 0, 0, 170, 60, "#e9e4d6");
    R(x, 0, 0, 10, 60, "#f3f0e7");
    R(x, 160, 0, 10, 60, "#f3f0e7");
    for (let y = 3; y < 60; y += 7) {
      R(x, 3, y, 4, 4, "#1a1a20");
      R(x, 163, y, 4, 4, "#1a1a20");
    }
    R(x, 11, 0, 1, 60, "#cfc6b1");
    R(x, 158, 0, 1, 60, "#cfc6b1");
    const T = 18;
    txt(x, "+----------+-----+------+", T, 14, "#34343c");
    txt(x, "|PARI      |QUI  |  MISE|", T, 20, "#1a1a20");
    txt(x, "+==========+=====+======+", T, 26, "#34343c");
    txt(x, "|LYON-NANTE|MAX  |   5  |", T, 32, "#34343c");
    txt(x, "|PSG-LENS  |SAM  |  10  |", T, 38, "#34343c");
    txt(x, "+----------+-----+------+", T, 44, "#34343c");
    R(x, 118, 40, 40, 14, "#ff4757");
    R(x, 120, 42, 36, 10, "#e9e4d6");
    txt(x, "CONFORME", 121, 45, "#ff4757");
  },
  7: (x) => {
    R(x, 0, 0, 170, 60, "#0a0a0d");
    R(x, 0, 30, 170, 1, "#3a3a44");
    for (let X = 2; X < 168; X += 3) {
      const h = Math.max(1, Math.round(Math.abs(Math.sin(X / 9) * Math.sin(X / 23)) * 22));
      R(x, X, 30 - h, 2, h * 2 + 1, "#ff4757");
      R(x, X, 30 - h, 2, 1, "#ff8a95");
    }
  },
  8: (x) => {
    R(x, 0, 0, 170, 60, "#101015");
    for (let X = 0; X < 170; X += 10) R(x, X, 0, 1, 60, "#26262e");
    for (let Y = 0; Y < 60; Y += 10) R(x, 0, Y, 170, 1, "#26262e");
    const base = 30;
    let X = 0;
    const flat = (n: number) => {
      for (let i = 0; i < n; i++) {
        R(x, X, base, 1, 1, "#ff4757");
        X++;
      }
    };
    const spike = (h: number) => {
      for (let i = 0; i < h; i++) R(x, X, base - i, 1, 1, "#ff4757");
      X++;
      for (let i = -h; i < 4; i++) R(x, X, base + i, 1, 1, "#ff4757");
      X++;
      for (let i = 0; i < 4; i++) R(x, X, base + i, 1, 1, "#ff4757");
      X++;
    };
    while (X < 165) {
      flat(16);
      spike(20);
      flat(14);
      spike(7);
    }
  },
};
