import { moved, sprite, type Pen } from "./pixels.ts";
import * as r from "./rooms.ts";
import { UNIT_SPRITES, type UnitId } from "./units.ts";

/**
 * The banners of ARCHIVE-1 to 8 on Discord: their rooms of « L'équipe », at night, wider, each at work.
 * 17:6, as Discord's 680×240. The avatar hides the lower left (up to x 49, from y 27) and a 5:2 frame
 * would cut 8 pixels on each side: only walls and furniture there.
 */
export const BANNER_W = 136;
export const BANNER_H = 48;

const { C, K } = r;
const W = BANNER_W;

/** A wall of pigeonholes, mail in most of them. */
function pigeonholes(x: Pen, X: number, Y: number, cols: number, rows: number) {
  x(X, Y, cols * 9 + 1, rows * 7 + 1, K.wd);
  x(X, Y, cols * 9 + 1, 1, K.wl);
  for (let i = 0; i < cols * rows; i++) {
    const a = X + 1 + (i % cols) * 9,
      b = Y + 1 + Math.floor(i / cols) * 7,
      n = (i * i + 3 * i + (i >> 2)) % 5;
    x(a, b, 8, 6, "#2a1f14");
    if (n < 4) x(a + 1, b + 4 - (n % 3), 6, 2 + (n % 3), n % 2 ? K.ps : K.pa);
    if (n === 1) x(a + 3, b + 4, 2, 1, C.r);
  }
}
function ladder(x: Pen, X: number, Y: number, h: number) {
  x(X, Y, 1, h, K.wl);
  x(X + 7, Y, 1, h, K.wl);
  for (let y = Y + 3; y < Y + h - 1; y += 4) x(X + 1, y, 6, 1, K.wl);
}
/** On its tripod, pointed up and left, over the kingdom. */
function telescope(x: Pen, X: number, Y: number) {
  for (let i = 0; i < 10; i++) for (const side of [-1, 0, 1]) x(X + side * Math.floor(i / 2), Y + 7 + i, 1, 1, K.wk);
  for (let i = 0; i < 5; i++) {
    x(X + 4 - i * 3, Y + 5 - i, 3, i > 2 ? 4 : 3, i === 3 ? K.wl : K.au);
    x(X + 4 - i * 3, Y + 7 - i + (i > 2 ? 1 : 0), 3, 1, K.wd);
  }
  x(X + 7, Y + 6, 2, 2, K.sl);
}
/** Its bird on the way back, wings up, a letter under it. */
function messenger(x: Pen, X: number, Y: number) {
  x(X, Y, 7, 2, "#e9e9ee");
  x(X - 1, Y, 1, 1, C.r);
  x(X + 7, Y - 1, 2, 2, "#bdbdc8");
  x(X + 2, Y - 2, 3, 2, "#bdbdc8");
  x(X + 3, Y - 4, 3, 2, "#bdbdc8");
  r.letter(x, X, Y + 3, true);
}
function moon(x: Pen, X: number, Y: number) {
  x(X + 1, Y, 5, 7, "#e9e4d6");
  x(X, Y + 1, 7, 5, "#e9e4d6");
  x(X + 2, Y + 2, 2, 1, K.ps);
  x(X + 4, Y + 4, 1, 1, K.ps);
}
/** A lit window with someone listening at it. */
function neighbour(x: Pen, X: number, Y: number, hair: string, body: string) {
  x(X - 1, Y - 1, 14, 16, K.sd);
  x(X, Y, 12, 14, "#e0a93b");
  x(X, Y, 12, 1, "#ffe08a");
  x(X + 4, Y + 5, 5, 5, "#e0b48c");
  x(X + 4, Y + 4, 5, 2, hair);
  x(X + 5, Y + 7, 1, 1, C.V);
  x(X + 7, Y + 7, 1, 1, C.V);
  x(X + 2, Y + 10, 9, 4, body);
  x(X - 2, Y + 14, 16, 2, K.sl);
}
function boiler(x: Pen, X: number, Y: number) {
  x(X + 2, Y, 16, 2, K.au);
  x(X, Y + 2, 20, 28, K.wd);
  x(X, Y + 2, 3, 28, K.au);
  for (const y of [Y + 5, Y + 16]) x(X, y, 20, 1, K.wk);
  x(X + 6, Y + 7, 8, 8, K.sd);
  x(X + 7, Y + 8, 6, 6, K.pa);
  x(X + 10, Y + 9, 1, 3, C.r);
}
/** A bigger wheel than the site's: its teeth need a root. */
function cog(x: Pen, X: number, Y: number, radius: number, angle: number, color: string) {
  r.gear(x, X, Y, radius - 1, angle, color);
  r.gear(x, X, Y, radius, angle, color);
}
function pot(x: Pen, X: number, Y: number, color: string) {
  x(X, Y + 1, 5, 4, K.sd);
  x(X, Y, 5, 2, color);
}
/** ARCHIVE-9 in a gold frame. */
function chief(x: Pen, X: number, Y: number) {
  x(X, Y, 20, 19, K.au);
  x(X + 1, Y + 1, 18, 17, "#1f4a40");
  sprite(x, UNIT_SPRITES[9], X + 2, Y + 2);
}
/** The printer's low cabinet, one flat drawer per typeface. */
function cabinet(x: Pen, X: number, Y: number, w: number) {
  x(X, Y, w, 2, K.wl);
  x(X, Y + 2, w, 43 - Y, K.wk);
  for (let y = Y + 3; y < 43; y += 4) for (let a = X + 2; a < X + w - 8; a += 14) {
    x(a, y, 12, 3, K.wd);
    x(a + 5, y + 1, 2, 1, K.au);
  }
}

const night = (x: Pen, t: number, xs: number[], y: number, w: number, h: number) => {
  xs.forEach((X, i) => { r.win(x, X, y, t, false, i + 3, w, h); });
};

/* Each scene stops at the moment `t` where the gesture reads best, and says where its unit stands. */
const SCENE: Record<Exclude<UnitId, 9>, { t: number; wood?: boolean; draw: (x: Pen, t: number) => [number, number, () => void] }> = {
  1: {
    t: 4_000,
    draw: (x, t) => {
      pigeonholes(x, 3, 5, 6, 3);
      night(x, t, [92, 110], 6, 9, 11);
      for (let i = 0; i < 7; i++) x(117 + (i % 2), 41 - i * 3, 11 - (i % 3), 2, i % 2 ? K.ps : K.pa);
      return [
        95,
        27,
        () => {
          r.counter(x, 2, 92);
          [5, 21, 37, 53].forEach((X) => { r.letter(x, X, 29, false); });
          r.letter(x, 70, 29, false);
          r.stamp(moved(x, 42, 0), 7);
          r.letter(x, 85, 29, true);
        },
      ];
    },
  },
  2: {
    t: 1_250,
    wood: true,
    draw: (x, t) => {
      r.books(x, 1, 10, 23, 4);
      r.books(x, 24, 10, 23, 4);
      r.clock(moved(x, 10, 0), t);
      night(x, t, [69, 86], 6, 11, 12);
      r.books(x, 113, 10, 22, 4);
      return [94, 28, () => { r.desk(moved(x, 57, 0), t, true); }];
    },
  },
  3: {
    t: 1_000,
    draw: (x, t) => {
      night(x, t, [8, 25, 42, 59, 109, 124], 4, 7, 6);
      const open = [2, 10, 13];
      for (let i = 0; i < 18; i++) r.drawer(x, 2 + (i % 6) * 12, 15 + Math.floor(i / 6) * 9, open.includes(i), 3);
      for (let i = 0; i < 9; i++) r.drawer(x, 100 + (i % 3) * 12, 15 + Math.floor(i / 3) * 9, i === 0, 3);
      ladder(x, 53, 12, 33);
      // The way to the older archives, dark behind it.
      x(76, 8, 21, 35, K.st);
      x(77, 7, 19, 1, K.st);
      x(78, 10, 17, 33, C.V);
      x(80, 9, 13, 1, C.V);
      x(78, 43, 17, 1, K.sd);
      return [79, 27, () => { r.table(moved(x, 42, 0), t); }];
    },
  },
  4: {
    t: 190 * 13,
    draw: (x, t) => {
      for (let i = 0; i < 8; i++) {
        const [hair, skin] = r.PORTRAITS[(i * 3 + (i >> 2)) % 4] ?? ["", ""];
        r.face(x, 4 + (i % 4) * 14, i > 3 ? 21 : 4, 12, 14, hair, skin, false);
      }
      r.torch(x, 64, 12, t);
      chief(x, 73, 4);
      r.win(x, 120, 6, t, false, 12, 10, 14);
      return [
        79,
        28,
        () => {
          r.easel(moved(x, 42, 0), 13, true);
          pot(x, 119, 41, "#8a2a33");
          pot(x, 126, 42, K.bl);
        },
      ];
    },
  },
  5: {
    t: 260,
    draw: (x, t) => {
      r.kingdom(x, W, t, false);
      moon(x, 67, 8);
      r.river(x, 48, 76, 16, t, false);
      r.castle(moved(x, 15, 0), t, false);
      for (const X of [28, 43]) x(X, 27, 1, 2, "#ffe08a");
      r.tower(moved(x, 42, 0), false);
      messenger(x, 87, 19);
      r.lookout(x, W);
      return [86, 27, () => { telescope(x, 76, 26); }];
    },
  },
  6: {
    t: 1_100,
    wood: true,
    draw: (x, t) => {
      night(x, t, [6, 21, 36], 5, 9, 10);
      night(x, t, [101, 118], 5, 9, 10);
      x(0, 19, W, 1, K.st);
      for (let i = 0; i < 6; i++) r.sheet(x, 2 + i * 8, i);
      for (let i = 0; i < 3; i++) r.sheet(x, 111 + i * 8, i);
      cabinet(x, 2, 32, 46);
      r.press(moved(x, 49, 0), 5);
      r.barrel(moved(x, 42, 0));
      return [
        98,
        28,
        () => {
          x(85, 29, 14, 2, K.pa);
          x(87, 29, 8, 1, C.i);
        },
      ];
    },
  },
  7: {
    t: 110,
    draw: (x, t) => {
      neighbour(x, 5, 7, "#8a4a2c", K.bl);
      neighbour(x, 25, 7, "#c9a66b", "#8a2a33");
      neighbour(x, 122, 7, "#2b2b35", K.gd);
      const b = moved(x, 45, 0);
      r.curtains(b, t);
      r.torch(x, 48, 13, t);
      r.waves(b, t, 10);
      return [
        81,
        15,
        () => {
          r.balcony(b);
          const hair = ["#8a4a2c", "#2b2b35", "#c9a66b", "#8a2a33"];
          const body = [K.bl, "#8a2a33", K.gd, K.wd];
          for (let i = 0; i < 9; i++) {
            const X = 4 + i * 15,
              y = 41 + ((i * 2) % 3);
            r.listener(x, X, y, hair[i % 4] ?? "", body[(i * 3) % 4] ?? "");
            // Seen from behind, looking up.
            x(X, y + 2, 7, 2, hair[i % 4] ?? "");
          }
        },
      ];
    },
  },
  8: {
    t: 1_300,
    draw: (x, t) => {
      r.pipe(x, W);
      [27, 70, 122].forEach((X) => { r.downpipe(x, X); });
      boiler(x, 3, 13);
      x(32, 20, 44, 24, C.k);
      x(32, 20, 44, 1, K.st);
      for (let i = 0; i < 2; i++) r.monitor(x, 36 + i * 20, i, t, true);
      cog(x, 106, 23, 8, 0.2, K.au);
      cog(x, 120, 34, 5, 0.4, K.wl);
      cog(x, 107, 38, 3, 0.1, K.sl);
      return [79, 27, () => { r.wrench(moved(x, 43, -4), 0); }];
    },
  },
};

export function paintUnitBanner(pen: Pen, unit: Exclude<UnitId, 9>) {
  // The rooms are two rows higher: the banner starts under their ceiling.
  const x = moved(pen, 0, -2);
  const { t, wood = false, draw } = SCENE[unit];
  r.walls(x, W, r.ROOM_H, true, wood);
  const [X, Y, front] = draw(x, t);
  sprite(x, UNIT_SPRITES[unit], X, Y);
  front();
}
