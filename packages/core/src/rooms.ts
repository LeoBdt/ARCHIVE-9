import { clipped, rng, sprite, step, txt, type Pen } from "./pixels.ts";
import { UNIT_IDS, UNIT_SPRITES, type UnitId } from "./units.ts";

export const C = { r: "#ff4757", V: "#16161c", k: "#2b2b35", d: "#5c1420", i: "#34343c" };

/** A room in pixels; ARCHIVE-9's hall is as wide as two of them and the gap. */
export const ROOM_W = 88;
export const ROOM_H = 50;
export const HALL_W = 178;
const RW = ROOM_W;
/** Where the floor starts. */
export const FL = 43;
export const K = {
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
function sky(pen: Pen, X: number, Y: number, w: number, h: number, t: number, day: boolean, seed: number) {
  const x = clipped(pen, X, Y, w, h);
  x(X, Y, w, h, day ? "#7fa9c9" : "#111b30");
  if (day)
    for (let i = 0; i < 1 + w / 24; i++) {
      const c = X - 12 + ((Math.floor(t / 420) + i * 29 + seed * 11) % (w + 24)),
        y = Y + 2 + ((i * 5 + seed) % Math.max(3, h - 5));
      x(c, y + 1, 9, 2, "#dfe9f0");
      x(c + 2, y, 5, 1, "#dfe9f0");
    }
  else {
    const r = rng(seed * 71 + 5);
    for (let i = 0; i < 2 + (w * h) / 40; i++) {
      const a = X + Math.floor(r() * w),
        b = Y + Math.floor(r() * h);
      x(a, b, 1, 1, step(t + i * 610, 500, 5) ? "#e9e9ee" : "#4a5570");
    }
  }
}
export function win(x: Pen, X: number, Y: number, t: number, day: boolean, seed: number, w = 8, h = 10) {
  x(X - 1, Y - 1, w + 2, h + 2, K.sd);
  sky(x, X, Y, w, h, t, day, seed);
  x(X + (w >> 1), Y, 1, h, K.sd);
  x(X, Y + (h >> 1), w, 1, K.sd);
  x(X - 2, Y + h + 1, w + 4, 1, K.st);
}
export function flame(x: Pen, X: number, Y: number, t: number) {
  const k = step(t + X * 37, 130, 4);
  x(X, Y + 1, 3, 3, C.r);
  x(X + (k & 1), Y - (k > 1 ? 1 : 0), 2, 3, "#ff8a3d");
  x(X + 1, Y + 2, 1, 2, "#ffe08a");
}
export function torch(x: Pen, X: number, Y: number, t: number) {
  x(X, Y + 4, 3, 1, K.st);
  x(X + 1, Y + 5, 1, 6, K.wk);
  flame(x, X, Y, t);
}
export function face(x: Pen, X: number, Y: number, w: number, h: number, hair: string, skin: string, blink: boolean) {
  x(X, Y, w, h, K.au);
  x(X + 1, Y + 1, w - 2, h - 2, "#1f4a40");
  const a = X + (w >> 1) - 2;
  x(a, Y + 3, 5, 5, skin);
  x(a, Y + 2, 5, 2, hair);
  if (!blink) {
    x(a + 1, Y + 5, 1, 1, C.V);
    x(a + 3, Y + 5, 1, 1, C.V);
  }
  x(a - 1, Y + 8, 7, h - 9, hair);
}
export function books(x: Pen, X: number, Y: number, w: number, rows: number) {
  x(X, Y, w, rows * 8 + 1, K.wk);
  for (let r = 0; r < rows; r++) {
    x(X + 1, Y + 1 + r * 8, w - 2, 7, "#2a1f14");
    for (let i = 0; i < w - 3; i += 2) {
      const h = 4 + ((i * 5 + r * 3) % 3);
      x(X + 1 + i, Y + 8 + r * 8 - h, 2, h, [C.d, K.bl, K.wl, "#8a2a33", K.ps][(i / 2 + r * 2) % 5] ?? C.d);
    }
  }
}
export function dust(x: Pen, w: number, t: number, n: number) {
  for (let i = 0; i < 5; i++) x((i * 23 + n * 7 + Math.floor(t / 300)) % w, 8 + ((i * 9 + Math.floor(t / 700)) % 28), 1, 1, "#8f7d62");
}
export function gear(x: Pen, cx: number, cy: number, r: number, a: number, c: string) {
  for (let i = 0; i < 8; i++) {
    const g = a + (i * Math.PI) / 4;
    x(Math.round(cx + Math.cos(g) * (r + 1)) - 1, Math.round(cy + Math.sin(g) * (r + 1)) - 1, 2, 2, c);
  }
  for (let y = -r; y <= r; y++) {
    const h = Math.floor(Math.sqrt(r * r - y * y));
    x(cx - h, cy + y, h * 2, 1, c);
  }
  x(cx - 1, cy - 1, 2, 2, C.V);
}
export function bird(x: Pen, X: number, Y: number, up: boolean) {
  x(X, Y, 4, 2, "#e9e9ee");
  x(X + 4, Y, 1, 1, C.r);
  x(X + 1, up ? Y - 2 : Y + 2, 2, 2, "#bdbdc8");
}

const CROWD: [x: number, hair: string, body: string][] = [
  [18, "#8a4a2c", K.bl],
  [40, "#2b2b35", "#8a2a33"],
  [61, "#c9a66b", K.gd],
];
export const PORTRAITS: [hair: string, skin: string][] = [
  ["#8a4a2c", "#e0b48c"],
  ["#2b2b35", "#c98d63"],
  ["#c9a66b", "#f0cfa8"],
  ["#8a2a33", "#a86d48"],
];

/* The furniture, where it stands in its room; the Discord banners put the same pieces elsewhere. */

/** 1: the sorting counter. */
export function counter(x: Pen, X: number, w: number) {
  x(X, 32, w, 3, K.wl);
  x(X + 2, 35, w - 4, 10, K.wd);
  for (let i = 0; i < Math.floor((w - 4) / 11); i++) x(X + 5 + i * 11, 37, 7, 6, K.wk);
}
/** 1: the big stamp over it, `dn` pixels down. */
export function stamp(x: Pen, dn: number) {
  x(22, 10, 3, 22, K.wd);
  x(39, 10, 3, 22, K.wd);
  x(20, 8, 24, 3, K.wk);
  x(31, 11, 2, 8 + dn, K.st);
  x(27, 18 + dn, 10, 4, C.r);
  x(27, 21 + dn, 10, 1, C.d);
}
export function letter(x: Pen, X: number, Y: number, stamped: boolean) {
  x(X, Y, 7, 3, K.pa);
  x(X + 3, Y + 1, 1, 1, stamped ? C.r : K.ps);
}
/** 2: the clock and its pendulum. */
export function clock(x: Pen, t: number) {
  x(40, 6, 12, 26, K.wk);
  x(42, 8, 8, 8, K.pa);
  x(45, 9, 1, 4, C.V);
  x(46, 12, 2, 1, C.V);
  x(42, 18, 8, 12, "#2a1f14");
  const p = Math.round(2.4 * Math.sin(t / 420));
  x(46, 18, 1, 4, K.au);
  x(46 + Math.round(p / 2), 22, 1, 3, K.au);
  x(45 + p, 25, 3, 3, K.au);
}
/** 2: the desk, the candle, the red book and its quill. */
export function desk(x: Pen, t: number, on: boolean) {
  x(6, 33, 34, 3, K.wl);
  x(8, 36, 3, 9, K.wd);
  x(35, 36, 3, 9, K.wd);
  x(9, 27, 3, 6, K.pa);
  flame(x, 9, 22, t);
  x(17, 30, 18, 3, C.d);
  x(18, 28, 8, 3, K.pa);
  x(27, 28, 7, 3, K.pa);
  x(26, 28, 1, 4, C.r);
  const w = on ? step(t, 150, 14) : 9;
  x(19, 29, Math.min(6, w), 1, C.i);
  if (w > 6) x(28, 29, Math.min(5, w - 6), 1, C.i);
  if (on) {
    const q = w > 6 ? 21 + w : 19 + w;
    for (let i = 0; i < 5; i++) x(q + i, 27 - i, 2, 1, i > 1 ? "#f3f0e7" : C.r);
  }
}
/** 3: one drawer of the wall, pulled `far` pixels when it is open. */
export function drawer(x: Pen, X: number, Y: number, open: boolean, far: number) {
  const y = Y + (open ? far : 0);
  if (open) {
    x(X + 2, Y - 3, 3, 5, K.pa);
    x(X + 6, Y - 2, 3, 4, "#f3f0e7");
  }
  x(X, y, 11, 8, open ? K.wl : K.wd);
  x(X, y, 11, 1, K.wl);
  x(X + 3, y + 3, 5, 2, K.pa);
  x(X, Y + 8, 11, 1, K.wk);
}
/** 3: the reading table and its candle. */
export function table(x: Pen, t: number) {
  x(62, 37, 26, 3, K.wl);
  x(64, 40, 3, 7, K.wd);
  x(84, 40, 3, 7, K.wd);
  x(68, 35, 9, 2, K.pa);
  x(69, 33, 7, 2, K.ps);
  x(81, 32, 2, 5, K.pa);
  flame(x, 80, 27, t);
}
/** 4: the easel, and `k` strokes of the portrait on it. */
export function easel(x: Pen, k: number, on: boolean) {
  x(62, 9, 2, 4, K.wd);
  x(53, 13, 20, 21, K.wl);
  x(54, 14, 18, 19, K.pa);
  x(51, 34, 24, 2, K.wd);
  x(55, 36, 2, 10, K.wd);
  x(69, 36, 2, 10, K.wd);
  for (let i = 0; i < Math.min(16, k); i++) x(i > 8 ? 57 : 60, 16 + i, i > 8 ? 12 : 6, 1, i > 8 ? "#8a2a33" : i < 3 ? K.wk : "#e0b48c");
  if (k > 6) {
    x(61, 21, 1, 1, C.V);
    x(64, 21, 1, 1, C.V);
  }
  if (on && k < 16) {
    x(52, 17 + k, 7, 1, K.wd);
    x(58, 16 + k, 2, 2, C.r);
  }
}
/** 5: the sky, the mountains and the plain, `w` wide. */
export function kingdom(x: Pen, w: number, t: number, day: boolean) {
  sky(x, 0, 0, w, FL, t, day, 3);
  for (let X = 0; X < w; X++) {
    const h = Math.round(20 + 5 * Math.sin(X / 9) + 3 * Math.sin(X / 4));
    x(X, h, 1, 40 - h, day ? "#5f7f8f" : "#1b2740");
    if (h < 16) x(X, h, 1, 2, day ? "#dfe9f0" : "#4a5570");
  }
  x(0, 28, w, 15, day ? "#4d7a52" : "#182b25");
}
/** 5: the river's glints, over `w` pixels from `X`. */
export function river(x: Pen, X: number, w: number, n: number, t: number, day: boolean) {
  for (let i = 0; i < n; i++) x(X + ((i * 7 + Math.floor(t / 260)) % w), 32 + (i % 3) * 2, 3, 1, day ? "#a9d0e6" : "#3b5a86");
}
/** 5: ARCHIVE-9's castle, its visor for a gate. */
export function castle(x: Pen, t: number, day: boolean) {
  const s = day ? "#59596a" : "#2b2b3a";
  x(11, 17, 20, 15, s);
  [11, 17, 23, 28].forEach((X) => { x(X, 14, 3, 3, s); });
  x(15, 20, 12, 6, C.V);
  x(17, 22, 8, 1, step(t, 170, 23) ? C.r : C.V);
  const f = step(t, 260, 2);
  x(20, 7, 1, 8, K.st);
  x(21, 7 + f, 5, 3, C.r);
  x(26, 8 - f, 2, 2, C.r);
}
/** 5: a lone tower, a light in its window. */
export function tower(x: Pen, day: boolean) {
  x(65, 19, 7, 13, day ? "#59596a" : "#2b2b3a");
  for (let i = 0; i < 4; i++) x(65 + i, 18 - i, 7 - i * 2, 1, C.r);
  x(68, 23, 1, 2, "#ffe08a");
}
/** 5: the watchtower's wall, roof and two posts. */
export function lookout(x: Pen, w: number) {
  for (let i = 0; i < Math.ceil(w / 16); i++) x(i * 16 - 2, 32, 9, 5, K.st);
  x(0, 36, w, 8, K.st);
  x(0, 36, w, 1, K.sl);
  x(0, 0, w, 4, "#5c1420");
  x(0, 4, w, 1, C.r);
  const right = w - 9;
  x(5, 5, 4, 38, K.wd);
  x(right, 5, 4, 38, K.wd);
  x(5, 5, 1, 38, K.wl);
  x(right, 5, 1, 38, K.wl);
}
/** 6: a printed sheet drying on the line. */
export function sheet(x: Pen, X: number, i: number) {
  x(X, 20, 6, 8, i % 2 ? K.ps : K.pa);
  x(X + 1, 22, 4, 1, C.i);
  x(X + 1, 24, 3, 1, C.i);
}
export function barrel(x: Pen) {
  x(78, 34, 9, 10, K.wd);
  x(78, 36, 9, 1, K.st);
  x(78, 41, 9, 1, K.st);
}
/** 6: the press, its plate `dn` pixels down. */
export function press(x: Pen, dn: number) {
  x(5, 6, 5, 38, K.wd);
  x(38, 6, 5, 38, K.wd);
  x(3, 4, 42, 5, K.wk);
  x(3, 4, 42, 1, K.wl);
  x(22, 9, 4, 8 + dn, K.st);
  for (let y = 10; y < 16 + dn; y += 2) x(22, y, 4, 1, K.sl);
  x(12, 17 + dn, 24, 4, K.sd);
  x(12, 17 + dn, 24, 1, K.st);
  x(10, 31, 28, 4, K.wl);
  x(10, 35, 28, 9, K.wk);
  x(14, 29, 20, 2, K.pa);
}
/** 7: the tall window and its curtains. */
export function curtains(x: Pen, t: number) {
  x(24, 4, 40, 39, K.sd);
  x(26, 6, 36, 37, "#1a1318");
  const s = Math.round(Math.sin(t / 700));
  x(26, 6, 7 + s, 26, "#8a2a33");
  x(55 - s, 6, 7 + s, 26, "#8a2a33");
  x(28 + s, 6, 1, 26, C.d);
  x(58 - s, 6, 1, 26, C.d);
  x(24, 4, 40, 2, K.au);
}
/** 7: its voice, going out on both sides, `reach` steps far. */
export function waves(x: Pen, t: number, reach = 7) {
  for (let i = 0; i < 3; i++) {
    const a = (Math.floor(t / 110) + i * 4) % 12,
      h = 3 + a * 2;
    if (a < reach) {
      x(55 + a * 2, 22 - (h >> 1), 1, h, C.r);
      x(32 - a * 2, 22 - (h >> 1), 1, h, C.r);
    }
  }
}
export function balcony(x: Pen) {
  x(12, 30, 64, 2, K.wl);
  for (let X = 13; X < 76; X += 6) x(X, 32, 2, 6, K.wd);
  x(10, 38, 68, 3, K.wd);
  x(10, 40, 68, 1, K.wk);
}
/** 7: someone below, seen from behind. */
export function listener(x: Pen, X: number, y: number, hair: string, body: string) {
  x(X, y, 7, 6, "#e0b48c");
  x(X, y - 1, 7, 3, hair);
  x(X - 2, y + 5, 11, 3, body);
}
/** 8: the pipe along the ceiling. */
export function pipe(x: Pen, w: number) {
  x(0, 6, w, 2, K.au);
  x(0, 8, w, 1, K.wd);
}
/** 8: one that comes down from it. */
export function downpipe(x: Pen, X: number) {
  x(X, 8, 3, 13, K.au);
  x(X + 2, 8, 1, 13, K.wd);
  x(X - 1, 12, 5, 2, K.wl);
}
/** 8: the `i`th screen of the console, its pulse and its lights. */
export function monitor(x: Pen, X: number, i: number, t: number, on: boolean) {
  x(X, 23, 16, 10, "#07100b");
  for (let c = 0; c < 14; c++) {
    const q = (c + i * 5 + Math.floor(t / (on ? 90 : 220))) % 14,
      y = q === 5 ? -3 : q === 6 ? 2 : 0;
    x(X + 1 + c, 28 + Math.min(0, y), 1, Math.abs(y) + 1, c > 9 ? K.gr : K.gd);
  }
  for (let b = 0; b < 5; b++) x(X + 1 + b * 3, 36, 2, 1, step(t + b * 370 + i * 910, 420, 4) ? K.gr : C.r);
  x(X, 39, 16, 2, C.V);
}
export function steam(x: Pen, t: number) {
  for (let i = 0; i < 3; i++) {
    const a = (Math.floor(t / 170) + i * 6) % 18;
    if (a < 11) {
      const z = 2 + (a >> 2);
      x(71 + (a >> 1) - 1, 17 - a, z, z, a > 6 ? "#4a4a55" : "#8b8b98");
    }
  }
}
export function wrench(x: Pen, k: number) {
  x(51, 33 + k, 6, 2, K.sl);
  x(56, 32 + k, 3, 4, K.sl);
  x(58, 33 + k, 1, 2, C.k);
}

/* each room draws its backdrop, says where its unit stands, and gives what goes in front */
const ROOM: Record<Exclude<UnitId, 9>, (x: Pen, t: number, on: boolean, day: boolean) => [number, number, () => void]> = {
  1: (x, t, on, day) => {
    // the sorting room: the counter, the big stamp, the mail
    [8, 27, 46, 65].forEach((X, i) => { win(x, X, 5, t, day, i + 1); });
    for (let i = 0; i < 5; i++) x(76, 38 - i * 3, 9 - (i % 2), 2, i % 2 ? K.ps : K.pa);
    dust(x, RW, t, 1);
    return [
      56,
      28,
      () => {
        const k = on ? step(t, 130, 9) : 0;
        counter(x, 4, 48);
        stamp(x, k === 4 || k === 5 ? 7 : k === 3 || k === 6 ? 3 : 0);
        const slide = on ? step(t, 65, 18) : 0;
        for (let i = 0; i < 3; i++) {
          const X = 6 + i * 18 + slide;
          if (X < 46) letter(x, X, 29, i > 0 || (on && slide > 9));
        }
      },
    ];
  },
  2: (x, t, on, day) => {
    // the workshop: the desk, the red book, the shelves, the clock
    books(x, 60, 8, 25, 4);
    win(x, 8, 6, t, day, 4, 10, 12);
    clock(x, t);
    dust(x, 60, t, 2);
    return [38, 28, () => { desk(x, t, on); }];
  },
  3: (x, t, on, day) => {
    // the archives: the long wall of drawers, the reading table
    [8, 25, 42, 59, 76].forEach((X, i) => { win(x, X, 4, t, day, i + 6, 7, 6); });
    const o = on ? step(t, 900, 14) : -1,
      far = on && step(t, 225, 4) > 0 ? 3 : 1;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) drawer(x, 2 + c * 12, 15 + r * 9, o === (c * 5 + r * 3) % 14 && r * 7 + c < 14, far);
    dust(x, RW, t, 3);
    return [on ? 30 + Math.round(16 * Math.sin(t / 1500)) : 34, 28, () => { table(x, t); }];
  },
  4: (x, t, on, day) => {
    // the gallery: gold frames that blink, the easel
    PORTRAITS.forEach(([hair, skin], i) => {
      face(x, i % 2 ? 18 : 4, i > 1 ? 21 : 4, 12, 14, hair, skin, step(t + i * 1130, 160, 27) === 0);
    });
    win(x, 74, 6, t, day, 12, 9, 13);
    torch(x, 34, 12, t);
    dust(x, RW, t, 4);
    return [37, 28, () => { easel(x, on ? step(t, 190, 19) : 18, on); }];
  },
  5: (x, t, on, day) => {
    // the watchtower, over the kingdom
    kingdom(x, RW, t, day);
    river(x, 60, 28, 9, t, day);
    castle(x, t, day);
    tower(x, day);
    if (on) {
      const k = step(t, 60, 110),
        X = k < 55 ? 52 + k * 0.7 : 90 - (k - 55) * 0.7;
      bird(x, Math.round(X), 18 - Math.round(6 * Math.sin((k / 110) * Math.PI)), step(t, 140, 2) === 1);
    } else
      for (let i = 0; i < 2; i++) {
        const X = ((Math.floor(t / 210) + i * 41) % 100) - 6;
        x(X, 10 + i * 3, 2, 1, C.V);
        x(X + 3, 10 + i * 3, 2, 1, C.V);
        x(X + 2, 11 + i * 3 - step(t + i * 90, 240, 2), 1, 1, C.V);
      }
    lookout(x, RW);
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
    x(50, 19, 38, 1, K.st);
    for (let i = 0; i < 4; i++) sheet(x, 52 + i * 9 + step(t + i * 400, 800, 2), i);
    barrel(x);
    const k = on ? step(t, 110, 14) : 0;
    press(x, k < 4 ? k * 2 : k < 7 ? 7 : Math.max(0, 7 - (k - 6) * 2));
    dust(x, RW, t, 6);
    return [
      52,
      28,
      () => {
        if (on && k > 6) {
          const X = 14 + (k - 6) * 4;
          x(X, 29, 14, 2, K.pa);
          x(X + 2, 29, 8, 1, C.i);
        }
      },
    ];
  },
  7: (x, t, on) => {
    // the balcony, and the people below
    curtains(x, t);
    torch(x, 13, 13, t);
    torch(x, 72, 13, t + 300);
    if (on) waves(x, t);
    return [
      36,
      15,
      () => {
        balcony(x);
        if (on) CROWD.forEach(([X, hair, body], i) => { listener(x, X, 44 - step(t + i * 230, 340, 2), hair, body); });
      },
    ];
  },
  8: (x, t, on) => {
    // the engine room: pipes, gears, screens
    pipe(x, RW);
    [20, 45, 70].forEach((X) => { downpipe(x, X); });
    const v = on ? 260 : 900;
    gear(x, 9, 20, 6, t / v, K.au);
    gear(x, 19, 29, 4, (-t / v) * 1.5 + 0.4, K.wl);
    x(27, 20, 59, 24, C.k);
    x(27, 20, 59, 1, K.st);
    for (let i = 0; i < 3; i++) monitor(x, 30 + i * 19, i, t, on);
    steam(x, t);
    return [
      36,
      28,
      () => {
        if (on) wrench(x, step(t, 160, 2));
      },
    ];
  },
};
function throne(x: Pen, t: number, W: number) {
  // his hall: the throne, the steps, the torches, the gallery and the stairs
  const c = W / 2;
  PORTRAITS.forEach(([hair, skin], i) => {
    face(x, i % 2 ? 17 : 4, i > 1 ? 22 : 6, 11, 13, hair, skin, step(t + i * 970, 160, 29) === 0);
  });
  for (let i = 0; i < 9; i++) {
    x(W - 34 + i * 4, 39 - i * 4, 40, 2, K.st);
    x(W - 34 + i * 4, 41 - i * 4, 40, 2, K.sd);
  }
  [c - 38, c + 28].forEach((X, i) => {
    const k = i + 1;
    x(X - 1, 3, 12, 1, K.au);
    for (let y = 0; y < 26; y++) x(X + Math.round((Math.sin(t / 520 + y / 6 + k) * y) / 20), 4 + y, 10, 1, y > 22 ? K.au : K.bl);
    const s = Math.round(Math.sin(t / 520 + 1.7 + k) * 0.5);
    x(X + 3 + s, 12, 4, 6, C.r);
  });
  [c - 54, c + 46].forEach((X) => {
    x(X, 0, 8, FL, K.st);
    x(X, 0, 2, FL, K.sl);
    x(X - 2, FL - 3, 12, 3, K.sl);
    x(X - 2, 0, 12, 3, K.sl);
  });
  x(c - 32, 43, 64, 3, K.st);
  x(c - 32, 43, 64, 1, K.sl);
  x(c - 40, 46, 80, 4, K.sd);
  x(c - 40, 46, 80, 1, K.sl);
  x(c - 9, 42, 18, 8, "#8a2a33");
  x(c - 9, 46, 18, 1, C.r);
  x(c - 19, 6, 38, 37, K.wk);
  x(c - 17, 8, 34, 30, "#8a2a33");
  x(c - 19, 4, 38, 2, K.au);
  [c - 19, c - 2, c + 15].forEach((X) => { x(X, 1, 4, 3, K.au); });
  x(c - 1, 0, 2, 2, C.r);
  x(c - 24, 30, 6, 13, K.wk);
  x(c + 18, 30, 6, 13, K.wk);
  x(c - 25, 28, 8, 2, K.au);
  x(c + 17, 28, 8, 2, K.au);
  torch(x, c - 36, 32, t);
  torch(x, c + 33, 32, t + 200);
}

/** The same faces, eyes closed. */
const SHUT = Object.fromEntries(UNIT_IDS.map((id) => [id, UNIT_SPRITES[id].map((r) => r.replaceAll("E", "V"))])) as unknown as Record<UnitId, string[]>;

/** The bricks and the floor of a room `W` wide, lit when its unit works. */
export function walls(x: Pen, W: number, H: number, lit: boolean, wood: boolean) {
  const joint = lit ? "#3b2c28" : "#252023";
  x(0, 0, W, H, lit ? "#46352f" : "#2c2628");
  for (let y = 5, k = 0; y < FL; y += 6, k++) {
    x(0, y, W, 1, joint);
    for (let X = k % 2 ? 0 : 9; X < W; X += 18) x(X, y - 5, 1, 5, joint);
  }
  for (let X = 0, k = 0; X < W; X += 11, k++) {
    x(X, FL, 11, 7, wood ? "#6b4a2a" : k % 2 ? "#5b5349" : "#7a6f60");
    x(X, FL + 3, 11, 4, wood ? "#5c3f24" : k % 2 ? "#7a6f60" : "#5b5349");
  }
}

/** What a room shows: its unit works, is free, has its cap spent, or is off. */
export type RoomState = "work" | "free" | "cap" | "off";

/** One frame of a room, ROOM_W wide (HALL_W for ARCHIVE-9) and ROOM_H high. `time` in milliseconds: 0 gives a still picture. */
export function paintRoom(x: Pen, id: UnitId, state: RoomState, day: boolean, time: number) {
  const W = id === 9 ? HALL_W : ROOM_W;
  const H = ROOM_H;
  const on = state === "work";
  const t = state === "off" ? 0 : time;
  walls(x, W, H, on, id === 2 || id === 6);
  const map = (state === "off" || step(t + id * 777, 150, 31) === 1 ? SHUT : UNIT_SPRITES)[id];
  if (id === 9) {
    throne(x, t, W);
    sprite(x, map, W / 2 - 16, 7 + (on ? Math.round(Math.sin(t / 260)) : 0), 2);
  } else {
    const [X, Y, front] = ROOM[id](x, t, on, day);
    sprite(x, map, X, Y + (on ? Math.round(Math.sin(t / 220 + id)) : 0));
    front();
  }
  if (!on) x(0, 0, W, H, state === "off" ? "rgba(6,6,11,.72)" : "rgba(10,10,18,.4)");
  if (state === "cap") {
    // The portcullis is down.
    for (let X = 3; X < W; X += 9) {
      x(X, 0, 2, H - 5, K.st);
      x(X, H - 5, 1, 2, K.st);
    }
    for (let y = 5; y < H - 6; y += 10) {
      x(0, y, W, 2, K.st);
      x(0, y, W, 1, K.sl);
    }
    x(W / 2 - 18, 18, 36, 13, C.V);
    x(W / 2 - 17, 19, 34, 11, C.r);
    txt(x, "PLAFOND", W / 2 - 13, 22, C.V);
  }
  if (state === "off" && id === 9) txt(x, "Z Z", W / 2 + 20, 5, "#d4d4dc");
}

/** A unit's face on 24×24, its number in the corner. */
export function paintFace(x: Pen, id: UnitId) {
  x(0, 0, 24, 24, "#16161c");
  for (let y = 0; y < 24; y += 2) x(0, y, 24, 1, "#121217");
  sprite(x, UNIT_SPRITES[id], 3, 3);
  x(16, 14, 5, 7, id === 9 ? "#ff4757" : "#e9e4d6");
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

/** A unit's banner on its sheet of the site, on 170×60, its job written in the corner. */
export function paintSheetBanner(x: Pen, id: UnitId) {
  BANNER[id](x);
  const label = LABEL[id];
  const w = label.length * 4 - 1;
  x(165 - w, 2, w + 5, 9, id === 2 || id === 6 ? "#1a1a20" : "#0a0a0d");
  txt(x, label, 168 - w, 4, id === 9 ? "#ff4757" : "#e9e9ee");
}

const BANNER: Record<UnitId, (x: Pen) => void> = {
  9: (x) => {
    x(0, 0, 170, 60, "#0a0a0d");
    for (let y = 0; y < 60; y += 2) x(0, y, 170, 1, "#101015");
    x(18, 10, 134, 40, "#e9e9ee");
    x(20, 12, 130, 36, "#2b2b35");
    x(26, 18, 118, 24, "#16161c");
    x(24, 27, 122, 6, "#5c1420");
    x(32, 28, 106, 4, "#ff4757");
    for (let i = 0; i < 6; i++) x(40 + i * 16, 44, 8, 2, "#6b6b78");
  },
  1: (x) => {
    x(0, 0, 170, 60, "#0a0a0d");
    for (let i = 4; i < 170; i += 10) {
      x(i, 0, 3, 60, "#2b2b35");
      x(i, 0, 1, 60, "#3a3a44");
    }
    x(0, 27, 170, 1, "#5c1420");
    x(0, 28, 170, 2, "#ff4757");
    x(0, 30, 170, 1, "#5c1420");
    x(80, 4, 10, 6, "#ff4757");
    x(82, 2, 6, 2, "#ff8a95");
  },
  2: (x) => {
    x(0, 0, 170, 60, "#e9e4d6");
    for (let y = 8; y < 60; y += 6) x(0, y, 170, 1, "#cfc6b1");
    x(22, 0, 1, 60, "#ff4757");
    x(24, 0, 1, 60, "#ff8a95");
    const r = rng(7);
    for (let y = 4; y < 50; y += 6) {
      let X = 30;
      while (X < 120) {
        const w = 3 + Math.floor(r() * 12);
        x(X, y, w, 2, "#34343c");
        X += w + 3;
      }
    }
    x(124, 24, 40, 16, "#8a2a33");
    x(126, 26, 36, 12, "#e9e4d6");
    txt(x, "#K7QX3M", 128, 29, "#8a2a33");
  },
  3: (x) => {
    x(0, 0, 170, 60, "#1a1a20");
    for (let c = 0; c < 5; c++)
      for (let r = 0; r < 3; r++) {
        const X = 6 + c * 33,
          Y = 4 + r * 18,
          o = c === 3 && r === 1 ? 3 : 0;
        x(X, Y + o, 30, 15, o ? "#3a3a44" : "#2b2b35");
        x(X, Y + o, 30, 1, "#6b6b78");
        x(X + 9, Y + 3 + o, 12, 4, "#e9e4d6");
        x(X + 10, Y + 5 + o, 10, 1, "#c9a66b");
        x(X + 13, Y + 10 + o, 4, 2, "#ff4757");
        if (o) {
          x(X + 4, Y - 2, 8, 5, "#e9e4d6");
          x(X + 16, Y - 3, 9, 6, "#f3f0e7");
        }
      }
  },
  4: (x) => {
    x(0, 0, 170, 60, "#16161c");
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
      x(X, Y, w, h, i === 1 ? "#ff4757" : "#e9e4d6");
      x(X + 2, Y + 2, w - 4, h - 4, "#2b2b35");
      const cx = (X + w / 2) | 0,
        hy = (Y + h / 2 - 4) | 0;
      x(cx - 3, hy, 6, 6, "#6b6b78");
      x(cx - 6, hy + 8, 12, h - 12 - (hy - Y) > 0 ? Math.min(6, Y + h - 3 - (hy + 8)) : 0, "#6b6b78");
    });
  },
  5: (x) => {
    x(0, 0, 170, 60, "#0a0a0d");
    for (let X = 0; X < 170; X += 8) for (let Y = 2; Y < 40; Y += 8) x(X, Y, 1, 1, "#3a3a44");
    const r = rng(3);
    for (let i = 0; i < 14; i++) x(Math.floor(r() * 170), Math.floor(r() * 30), 1, 1, "#e9e9ee");
    for (let X = 0; X < 170; X++) {
      const h = 34 + Math.round(6 * Math.sin(X / 14) + 3 * Math.sin(X / 5));
      x(X, h, 1, 60 - h, "#1a1a20");
      x(X, h, 1, 1, "#3a3a44");
    }
    for (let X = 6; X < 146; X += 4) {
      const Y = 40 - Math.round(((X - 6) / 140) * 18 + 3 * Math.sin(X / 11));
      x(X, Y, 2, 2, "#ff4757");
    }
    x(146, 18, 2, 2, "#ff4757");
    x(150, 18, 2, 2, "#ff4757");
    x(148, 20, 2, 2, "#ff4757");
    x(146, 22, 2, 2, "#ff4757");
    x(150, 22, 2, 2, "#ff4757");
  },
  6: (x) => {
    x(0, 0, 170, 60, "#e9e4d6");
    x(0, 0, 10, 60, "#f3f0e7");
    x(160, 0, 10, 60, "#f3f0e7");
    for (let y = 3; y < 60; y += 7) {
      x(3, y, 4, 4, "#1a1a20");
      x(163, y, 4, 4, "#1a1a20");
    }
    x(11, 0, 1, 60, "#cfc6b1");
    x(158, 0, 1, 60, "#cfc6b1");
    const T = 18;
    txt(x, "+----------+-----+------+", T, 14, "#34343c");
    txt(x, "|PARI      |QUI  |  MISE|", T, 20, "#1a1a20");
    txt(x, "+==========+=====+======+", T, 26, "#34343c");
    txt(x, "|LYON-NANTE|MAX  |   5  |", T, 32, "#34343c");
    txt(x, "|PSG-LENS  |SAM  |  10  |", T, 38, "#34343c");
    txt(x, "+----------+-----+------+", T, 44, "#34343c");
    x(118, 40, 40, 14, "#ff4757");
    x(120, 42, 36, 10, "#e9e4d6");
    txt(x, "CONFORME", 121, 45, "#ff4757");
  },
  7: (x) => {
    x(0, 0, 170, 60, "#0a0a0d");
    x(0, 30, 170, 1, "#3a3a44");
    for (let X = 2; X < 168; X += 3) {
      const h = Math.max(1, Math.round(Math.abs(Math.sin(X / 9) * Math.sin(X / 23)) * 22));
      x(X, 30 - h, 2, h * 2 + 1, "#ff4757");
      x(X, 30 - h, 2, 1, "#ff8a95");
    }
  },
  8: (x) => {
    x(0, 0, 170, 60, "#101015");
    for (let X = 0; X < 170; X += 10) x(X, 0, 1, 60, "#26262e");
    for (let Y = 0; Y < 60; Y += 10) x(0, Y, 170, 1, "#26262e");
    const base = 30;
    let X = 0;
    const flat = (n: number) => {
      for (let i = 0; i < n; i++) {
        x(X, base, 1, 1, "#ff4757");
        X++;
      }
    };
    const spike = (h: number) => {
      for (let i = 0; i < h; i++) x(X, base - i, 1, 1, "#ff4757");
      X++;
      for (let i = -h; i < 4; i++) x(X, base + i, 1, 1, "#ff4757");
      X++;
      for (let i = 0; i < 4; i++) x(X, base + i, 1, 1, "#ff4757");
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
