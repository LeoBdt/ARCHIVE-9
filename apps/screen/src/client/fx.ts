// Scenery shared by the intro, the event scenes and the screens, ported from the validated mockup.
import { C, ctx2d, g, H, mk, q, rect, rnd, seg, T, TAU, text, W, withCtx } from "./gfx.ts";

/** Draws `fn` into a canvas of its own, to paste or reveal later. */
export function shot(fn: () => void): HTMLCanvasElement {
  const c = mk(W, H);
  withCtx(ctx2d(c), fn);
  return c;
}

/** Covers the screen, in steps. */
export function fade(a: number, c = "#000"): void {
  if (a <= 0) return;
  g.globalAlpha = q(a);
  rect(0, 0, W, H, c);
  g.globalAlpha = 1;
}

/** Scan lines, every other row. */
export function scan(c = "#0d0d11"): void {
  for (let y = 0; y < H; y += 2) rect(0, y, W, 1, c);
}

/** Shifts a few bands of the picture sideways. */
export function glitchRows(n: number, amp: number): void {
  for (let i = 0; i < n; i++) {
    const y = Math.floor(rnd(0, H - 6));
    const h = 2 + Math.floor(rnd(0, 5));
    g.drawImage(g.canvas, 0, y, W, h, Math.round(rnd(-amp, amp)), y, W, h);
  }
}

/** Corner brackets around a box. */
export function hud(x: number, y: number, w: number, h: number, c: string, l = 6): void {
  rect(x, y, l, 1, c);
  rect(x, y, 1, l, c);
  rect(x + w - l, y, l, 1, c);
  rect(x + w - 1, y, 1, l, c);
  rect(x, y + h - 1, l, 1, c);
  rect(x, y + h - l, 1, l, c);
  rect(x + w - l, y + h - 1, l, 1, c);
  rect(x + w - 1, y + h - l, 1, l, c);
}

export function disc(cx: number, cy: number, r: number, c: string): void {
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    rect(cx - w, cy + y, w * 2 + 1, 1, c);
  }
}

/** A beam of light, narrow at the top. */
export function cone(x0a: number, x0b: number, y0: number, x1a: number, x1b: number, y1: number, c: string): void {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x0a, y0);
  g.lineTo(x0b, y0);
  g.lineTo(x1b, y1);
  g.lineTo(x1a, y1);
  g.closePath();
  g.fill();
}

export function dashRing(cx: number, cy: number, r: number, c: string, phase = 0, dash = 6, sy = 1): void {
  const n = Math.max(16, Math.floor((TAU * r) / 1.5));
  g.fillStyle = c;
  for (let i = 0; i < n; i++) {
    if (Math.floor(i / dash + phase) % 2) continue;
    const a = (i / n) * TAU;
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * sy), 1, 1);
  }
}

const STARS = Array.from({ length: 70 }, (_, i) => ({ x: (i * 97 + 13) % W, y: (i * 53 + 7) % H, p: i * 1.7, s: 0.5 + (i % 5) / 3 }));
export function stars(maxY = H, c1: string = C.faint, c2: string = C.edge, drift = 0): void {
  for (const st of STARS) {
    if (st.y > maxY) continue;
    const b = Math.sin(T * st.s + st.p);
    if (b > -0.2) rect((((st.x + T * drift * st.s) % W) + W) % W, st.y, 1, 1, b > 0.7 ? c1 : c2);
  }
}

/** Text with a one-pixel outline. */
export function otext(str: string, x: number, y: number, c: string, oc: string, s = 1, al: "l" | "c" | "r" = "l"): number {
  const o = Math.max(1, s >> 1);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) text(str, x + dx * o, y + dy * o, oc, s, al);
  return text(str, x, y, c, s, al);
}

/** Light rays turning around a point. */
export function rays(cx: number, cy: number, n: number, c: string, phase: number): void {
  g.fillStyle = c;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU + phase;
    const a1 = a0 + TAU / n / 2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a0) * 320, cy + Math.sin(a0) * 320);
    g.lineTo(cx + Math.cos(a1) * 320, cy + Math.sin(a1) * 320);
    g.closePath();
    g.fill();
  }
}

const TILES = Array.from({ length: 16 * 10 }, () => Math.random());
/** Clips to the tiles whose random rank sits between `pout` and `pin`: a picture appearing tile by tile. */
export function tileClip(pin: number, pout: number): void {
  g.beginPath();
  for (let k = 0; k < TILES.length; k++) {
    const v = TILES[k] ?? 0;
    if (v < pin && v >= pout) g.rect((k % 16) * 16, Math.floor(k / 16) * 15, 16, 15);
  }
  g.clip();
}

/** The last part of a scene goes back to the screen under it. */
/** A string of flags across the top, sagging in the middle, each flag swaying on its own. */
export function bunting(colors: readonly string[], sagBy = 6): void {
  for (let x = 0; x < W; x++) rect(x, 3 + Math.round(Math.sin((x / W) * Math.PI) * sagBy), 1, 1, C.faint);
  for (let i = 0; i < 16; i++) {
    const x = i * 16 + 2, sag = Math.round(Math.sin(((x + 6) / W) * Math.PI) * sagBy), c = colors[i % colors.length] ?? C.red;
    const sway = Math.sin(T * 2.2 + i * 0.9) * 2;
    for (let k = 0; k < 6; k++) rect(x + k + Math.round((sway * k) / 5), 4 + sag + k, 12 - k * 2, 1, c);
  }
}

export function fadeOut(t: number, dur: number, len = 0.35): void {
  if (t > dur - len) {
    g.globalAlpha = q(seg(t, dur - len, dur));
    rect(0, 0, W, H, C.bg);
    g.globalAlpha = 1;
  }
}
/** Runs once per scene, the first frame past `at`. */
export function once() {
  const done = new Set<string>();
  return (key: string, ready: boolean, fn: () => void) => {
    if (ready && !done.has(key)) {
      done.add(key);
      fn();
    }
  };
}

/** Diagonal stripes, like hazard tape, sliding along. */
const stripeCache = new Map<string, HTMLCanvasElement>();
function stripeCanvas(a: string, b: string, gap: number): HTMLCanvasElement {
  const key = `${a}${b}${String(gap)}`;
  const hit = stripeCache.get(key);
  if (hit) return hit;
  const c = mk(W + gap * 2, H);
  const x = ctx2d(c);
  x.fillStyle = a;
  x.fillRect(0, 0, c.width, H);
  x.fillStyle = b;
  for (let y = 0; y < H; y++) for (let i = -H; i < c.width; i += gap) x.fillRect(i + y, y, gap / 2, 1);
  stripeCache.set(key, c);
  return c;
}
export function stripes(a: string, b: string, speed = 10, gap = 8, y = 0, h = H): void {
  const off = Math.floor(T * speed) % gap;
  g.drawImage(stripeCanvas(a, b, gap), 0, y, W + gap * 2, h, -off, y, W + gap * 2, h);
}
