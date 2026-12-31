// The drawings of the hub's third door and of the doors behind it: 128 × 75 pixels, in the night of the Royaume's page.

export const DOOR_W = 128;
export const DOOR_H = 75;

const GROUND = 62;
const N = {
  sky: "#0b0b18", low: "#11112a", star: "#e9e9ee", moon: "#e9e4d6", crater: "#bdb6a3", mount: "#161a2c", snow: "#2e3450", hill: "#121626", pine: "#0c1712",
  grass: "#13201a", edge: "#24402e", path: "#2b2b35", stone: "#34343f", stoneDark: "#26262e", keep: "#3a3a46", front: "#2e2e3a", window: "#16161c", lit: "#f5c04a", warm: "#8a5a1e",
  plaster: "#3a3340", timber: "#241c22", roof: "#5c1420", roofDark: "#3d0d16", roofBlue: "#2a2a4a", roofBlueDark: "#1e1e38", banner: "#9e1726", red: "#ff4757", pole: "#8d8d98",
  wood: "#7a5230", woodDark: "#4d331d", plan: "#7cc4ff", planDark: "#1a3a55",
};

export type DoorScene = (g: CanvasRenderingContext2D, t: number) => void;
type Rect = (x: number, y: number, w: number, h: number, color: string) => void;

const pen = (g: CanvasRenderingContext2D): Rect => (x, y, w, h, color) => {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), w, h);
};

/** Always the same order for the same seed. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function night(r: Rect, t: number, moon = 108): void {
  r(0, 0, DOOR_W, GROUND, N.sky);
  r(0, 28, DOOR_W, GROUND - 28, N.low);
  const next = dice(41);
  for (let i = 0; i < 34; i++) {
    const x = Math.floor(next() * DOOR_W);
    const y = Math.floor(next() * 36);
    if (Math.floor(t * 1.5 + next() * 12) % 9) r(x, y, 1, 1, i % 3 ? "#5a5a72" : N.star);
  }
  r(moon + 2, 6, 6, 10, N.moon);
  r(moon, 8, 10, 6, N.moon);
  r(moon + 3, 9, 2, 2, N.crater);
  r(moon + 6, 12, 2, 1, N.crater);
  for (const [x, w, rows] of [[-22, 70, 11], [38, 64, 9], [84, 72, 12]] as const)
    for (let i = 0; i < rows; i++) {
      const wide = Math.round((w * (1 - i / rows)) / 2) * 2;
      r(x + (w - wide) / 2, GROUND - 8 - (i + 1) * 3, wide, 3, i >= rows - 2 ? N.snow : N.mount);
    }
  for (let x = 0; x < DOOR_W; x += 8) {
    const h = 8 + Math.round(Math.abs(Math.sin(x / 34)) * 7);
    r(x, GROUND - h, 8, h, N.hill);
    if ((x / 8) % 3 === 1) {
      r(x + 3, GROUND - h - 6, 1, 2, N.pine);
      r(x + 2, GROUND - h - 4, 3, 2, N.pine);
      r(x + 1, GROUND - h - 2, 5, 2, N.pine);
    }
  }
  r(0, GROUND, DOOR_W, DOOR_H - GROUND, N.grass);
  r(0, GROUND, DOOR_W, 1, N.edge);
}

function crenels(r: Rect, x: number, y: number, w: number, color: string): void {
  for (let k = 0; k < w; k += 4) r(x + k, y - 2, Math.min(2, w - k), 2, color);
}

function flag(r: Rect, x: number, y: number, t: number, color = N.red): void {
  r(x, y - 9, 1, 9, N.pole);
  const wave = Math.floor(t * 3) % 2;
  r(x + 1, y - 9, 4, 4, color);
  r(x + 5, y - 9 + wave, 3, 3, color);
}

/** A window that goes out for a moment, now and then. */
function light(r: Rect, x: number, y: number, i: number, t: number): void {
  r(x, y, 2, 3, Math.floor(t * 0.7 + i * 3.7) % 11 ? N.lit : N.window);
}

function house(r: Rect, x: number, w: number, h: number, i: number, t: number): void {
  const y = GROUND - h;
  r(x + 2, y - 8, 2, 8, N.stone);
  r(x, y, w, h, N.plaster);
  r(x, y, 1, h, N.timber);
  r(x + w - 1, y, 1, h, N.timber);
  r(x, y + 6, w, 1, N.timber);
  for (let k = 0; k * 2 < w + 2; k++) r(x - 2 + k, y - 1 - k, w + 4 - 2 * k, 1, k % 2 ? N.roofDark : N.roof);
  light(r, x + 3, y + 2, i, t);
  if (w > 11) light(r, x + w - 5, y + 2, i + 1, t);
  r(x + w / 2 - 1, GROUND - 4, 3, 4, N.timber);
}

function hanging(r: Rect, x: number, y: number, h: number): void {
  r(x, y, 4, h, N.banner);
  r(x, y + h, 1, 2, N.banner);
  r(x + 3, y + h, 1, 2, N.banner);
  r(x, y + 3, 4, 3, N.window);
  r(x, y + 4, 1, 1, N.red);
  r(x + 3, y + 4, 1, 1, N.red);
}

function gate(r: Rect, x: number, w: number, h: number, t: number): void {
  r(x + 1, GROUND - h, w - 2, 1, N.lit);
  r(x, GROUND - h + 1, w, h - 1, Math.floor(t * 4) % 5 ? N.lit : "#e0ab3c");
  r(x + 2, GROUND - h + 3, w - 4, h - 3, N.warm);
  for (let k = x + 1; k < x + w; k += 3) r(k, GROUND - h + 1, 1, 4, N.window);
}

function castle(r: Rect, t: number): void {
  r(38, 24, 12, GROUND - 24, N.stone);
  crenels(r, 38, 24, 12, N.stone);
  r(78, 24, 12, GROUND - 24, N.stone);
  crenels(r, 78, 24, 12, N.stone);
  r(50, 14, 28, GROUND - 14, N.keep);
  crenels(r, 50, 14, 28, N.keep);
  r(46, 38, 36, GROUND - 38, N.front);
  crenels(r, 46, 38, 36, N.front);
  // The courses of the stones.
  for (const [x, y, w] of [[40, 32, 4], [44, 44, 3], [82, 30, 4], [84, 42, 4], [58, 20, 5], [66, 33, 4], [52, 48, 4], [74, 46, 5], [48, 56, 4], [76, 55, 4]] as const) r(x, y, w, 1, N.stoneDark);
  hanging(r, 53, 18, 13);
  hanging(r, 71, 18, 13);
  for (const [x, y, i] of [[61, 18, 0], [65, 18, 1], [61, 25, 2], [65, 25, 3], [43, 30, 4], [83, 30, 5], [43, 40, 6], [83, 40, 7], [51, 43, 8], [75, 43, 9]] as const) light(r, x, y, i, t);
  gate(r, 58, 12, 15, t);
  flag(r, 44, 22, t);
  flag(r, 64, 12, t + 0.3);
  flag(r, 84, 22, t + 0.6);
}

/** The castle at night, its village on both sides. */
const kingdom: DoorScene = (g, t) => {
  const r = pen(g);
  night(r, t);
  castle(r, t);
  house(r, 6, 13, 13, 20, t);
  house(r, 23, 10, 10, 23, t);
  house(r, 95, 10, 11, 26, t);
  house(r, 110, 13, 14, 29, t);
  for (let y = GROUND + 1, w = 12; y < DOOR_H; y += 2, w += 5) r(64 - w / 2, y, w, 2, y % 4 ? N.path : "#34343f");
  for (const [x, i] of [[53, 0], [74, 1]] as const) {
    r(x, GROUND - 8, 1, 4, N.woodDark);
    r(x, GROUND - 10 - ((Math.floor(t * 5) + i) % 2), 1, 2 + ((Math.floor(t * 5) + i) % 2), N.red);
    r(x, GROUND - 9, 1, 1, N.lit);
  }
};

/** The same castle being built: scaffolding, the crane and its load, what is left to raise drawn like a plan. */
const works: DoorScene = (g, t) => {
  const r = pen(g);
  night(r, t, 14);
  r(38, 34, 12, GROUND - 34, N.stone);
  r(50, 30, 28, GROUND - 30, N.keep);
  r(54, 27, 8, 3, N.keep);
  r(78, 24, 12, GROUND - 24, N.stone);
  crenels(r, 78, 24, 12, N.stone);
  r(46, 40, 36, GROUND - 40, N.front);
  crenels(r, 46, 40, 36, N.front);
  // Still on paper.
  for (let y = 14; y < 30; y += 3) {
    r(50, y, 1, 2, N.plan);
    r(77, y, 1, 2, N.plan);
  }
  for (let x = 50; x < 78; x += 3) r(x, 12 + ((x - 50) % 6 ? 2 : 0), 2, 1, N.plan);
  for (let y = 24; y < 34; y += 3) {
    r(38, y, 1, 2, N.plan);
    if (y > 24) r(49, y, 1, 2, N.planDark);
  }
  for (let x = 38; x < 50; x += 3) r(x, 23, 2, 1, N.plan);
  for (const [x, y, i] of [[83, 30, 5], [83, 40, 7], [55, 34, 2], [71, 34, 3], [75, 45, 9]] as const) light(r, x, y, i, t);
  gate(r, 58, 12, 15, t);
  // The scaffolding.
  for (const x of [33, 41, 50]) r(x, 30, 1, GROUND - 30, N.wood);
  for (const y of [32, 42, 52]) r(31, y, 22, 1, N.wood);
  for (const [x, y] of [[34, 51], [42, 41]] as const) for (let k = 0; k < 7; k++) r(x + k, y - k, 1, 1, N.woodDark);
  // The crane.
  r(100, 12, 2, GROUND - 12, N.wood);
  for (let y = 16; y < GROUND; y += 5) r(99, y, 4, 1, N.woodDark);
  r(58, 12, 52, 1, N.wood);
  r(106, 13, 5, 4, N.stoneDark);
  for (let k = 0; k < 8; k++) r(100 - k, 20 - k, 1, 1, N.woodDark);
  const down = Math.round((Math.sin(t * 0.8) + 1) * 3);
  r(66, 13, 1, 3 + down, N.pole);
  r(63, 16 + down, 7, 4, N.stone);
  r(63, 16 + down, 7, 1, N.pole);
  // What waits on the ground.
  r(112, 57, 8, 5, N.stone);
  r(116, 52, 7, 5, N.keep);
  r(108, 60, 4, 2, N.stoneDark);
  r(8, 58, 16, 2, N.wood);
  r(10, 60, 16, 2, N.woodDark);
  // A lamp at the foot of the works, blinking.
  r(29, 58, 2, 4, N.woodDark);
  if (Math.floor(t * 1.2) % 2) r(28, 55, 4, 3, N.lit);
  else r(28, 55, 4, 3, N.warm);
  for (let y = GROUND + 1, w = 12; y < DOOR_H; y += 2, w += 5) r(64 - w / 2, y, w, 2, y % 4 ? N.path : "#34343f");
};

/** The console that moves the works: a screen on them, switches and sliders. */
const console: DoorScene = (g, t) => {
  const r = pen(g);
  r(0, 0, DOOR_W, DOOR_H, "#0c0b10");
  r(6, 5, 116, 65, "#1a1a22");
  for (const [x, y] of [[8, 7], [118, 7], [8, 66], [118, 66]] as const) r(x, y, 2, 2, "#3a3a44");
  // Its screen: the castle again, far away.
  r(14, 12, 48, 32, "#050507");
  r(16, 14, 44, 28, N.sky);
  r(16, 34, 44, 8, N.grass);
  r(29, 24, 4, 10, N.stone);
  r(43, 24, 4, 10, N.stone);
  r(33, 20, 10, 14, N.keep);
  for (const x of [29, 32, 34, 38, 41, 43, 46]) r(x, x > 32 && x < 43 ? 19 : 23, 1, 1, N.keep);
  r(36, 29, 4, 5, N.lit);
  r(35, 23, 1, 2, N.lit);
  r(40, 23, 1, 2, N.lit);
  r(53, 17, 3, 3, N.moon);
  for (const [x, y] of [[20, 18], [25, 23], [49, 25], [56, 28], [22, 29]] as const) r(x, y, 1, 1, "#5a5a72");
  r(16, 14 + (Math.floor(t * 9) % 28), 44, 1, "#1d2440");
  // Three switches, two of them on.
  for (const [y, on, lamp] of [[12, true, "#6ee7a8"], [24, false, "#2b2b35"], [36, true, "#6ee7a8"]] as const) {
    r(70, y + 2, 4, 4, lamp);
    r(80, y, 34, 8, "#0b0b0f");
    r(on ? 98 : 81, y + 1, 15, 6, on ? N.red : "#6b6b78");
    r(on ? 98 : 81, y + 1, 15, 1, on ? "#ff8a95" : "#a6a6b2");
    r(on ? 98 : 81, y + 6, 15, 1, on ? "#a3202d" : "#3a3a44");
  }
  // Sliders below, one of them being moved.
  for (const [i, at] of [[0, 0.3], [1, 0.5 + Math.sin(t * 0.9) * 0.3], [2, 0.75]] as const) {
    const x = 14 + i * 35;
    r(x, 56, 30, 2, "#0b0b0f");
    r(x, 56, Math.round(30 * at), 2, ["#7cc4ff", "#f5c04a", "#c4a0ff"][i] ?? N.plan);
    r(x + 30 * at - 2, 52, 4, 10, "#a6a6b2");
    r(x + 30 * at - 2, 61, 4, 1, "#3a3a44");
  }
};

/** By the icon the server gives a door. */
export const DOOR_SCENES = { keep: kingdom, wrench: works, sliders: console };
