import type { ScreenEvent } from "../shared/events.ts";
import {
  backOut, bounce, burst, C, clean, ctx2d, eio, eo, frame1, g, H, lerp, line, mapCanvas, mk, panel, pick, q, rect, ring, rnd, seg, spawn, srand, T, TAU, text, textW, typed, veil, W, withCtx, wrap,
} from "./gfx.ts";
import { drawHead, type Face, type HeadName } from "./heads.ts";
import { channelLabel, setMood, state, toolLabel, versionLabel } from "./state.ts";

/** A full-screen animation: its length, and how to draw it `t` seconds in. */
export interface Scene {
  dur: number;
  draw: (t: number) => void;
}
/** A small strip in the bottom right corner. */
export interface Toast {
  t0: number;
  title: string;
  text: string;
  color: string;
  head: HeadName;
  talking: boolean;
}

const envelope = (t: number, dur: number, fadeIn = 0.3, fadeOut = 0.5) => Math.min(seg(t, 0, fadeIn), 1 - seg(t, dur - fadeOut, dur));
const aux = mk(W, H);
const auxCtx = ctx2d(aux);
/** Copies what is on screen, for the effects that tear it apart. */
function snapshotScreen(): void {
  auxCtx.clearRect(0, 0, W, H);
  auxCtx.drawImage(g.canvas, 0, 0);
}
function onceFlag() {
  const done = new Set<string>();
  return (key: string, fn: () => void) => {
    if (!done.has(key)) {
      done.add(key);
      fn();
    }
  };
}
const counts = () => state.snap?.counts;

/* ---------- step 1, shared: the head drops in the middle, reacts, then moves aside ---------- */
interface Intro {
  head: HeadName;
  color: string;
  dim?: string;
  shout?: string;
  face?: (t: number) => Face | undefined;
  big?: number;
  small?: number;
  end?: number;
  tx?: number;
  ty?: number;
  shake?: boolean;
}
function headIntro(t: number, o: Intro, once: ReturnType<typeof onceFlag>): void {
  const big = o.big ?? 6, small = o.small ?? 3, end = o.end ?? 1.5;
  const kIn = seg(t, 0, 0.45), kMove = eio(seg(t, end, end + 0.45));
  const s = Math.max(1, Math.round(lerp(big, small, kMove)));
  const cx = lerp(128, o.tx ?? 40, kMove);
  const cy = lerp(lerp(-60, 66, bounce(kIn)), o.ty ?? 52, kMove);
  const jx = o.shake && t > 0.45 && t < 0.9 ? Math.round(Math.sin(t * 90) * 2) : 0;
  if (t > 0.45 && t < end + 0.1) {
    const r = (t - 0.45) * 140;
    if (r < 140) ring(128, 66, r, o.color);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + t;
      line(128 + Math.cos(a) * 54, 66 + Math.sin(a) * 54, 128 + Math.cos(a) * 70, 66 + Math.sin(a) * 70, o.dim ?? C.edge, 2);
    }
  }
  drawHead(cx - 8 * s + jx, cy - 8 * s, s, o.head, o.face?.(t));
  if (o.shout && t > 0.5 && t < end) {
    const sx = 128 + 8 * big + 4, sy = 66 - 8 * big;
    panel(sx - 2, sy - 2, textW(o.shout, 2) + 8, 14, C.bg, o.color);
    const ga = g.globalAlpha;
    g.globalAlpha = ga * q(backOut(seg(t, 0.5, 0.7)));
    text(o.shout, sx + 2, sy + 1, o.color, 2);
    g.globalAlpha = ga;
  }
  if (t > 0.45) once("intro", () => { burst(128, 66, 40, [o.color, C.text], [40, 120]); });
}

/* ---------- pictures ---------- */
function drawCabinet(x: number, y: number, open: number): void {
  const o = Math.round(open * 6);
  panel(x, y, 24, 30, C.k, C.edge);
  for (let i = 2; i >= 0; i--) {
    const dy = y + 2 + i * 9 + (i === 0 ? o : 0);
    if (i === 0 && o > 0) {
      rect(x + 2, y + 2, 20, o, "#050507");
      [C.blue, C.green, C.purple, C.yellow, C.blue].forEach((c, j) => {
        rect(x + 3 + j * 4, y + 2 + Math.max(0, o - 3), 2, Math.min(3, o), c);
      });
      rect(x + 2, dy + 8, 20, 1, "#050507");
    }
    rect(x + 2, dy, 20, 8, C.edge);
    rect(x + 3, dy + 1, 18, 6, C.k);
    rect(x + 9, dy + 3, 6, 1, C.faint);
    rect(x + 10, dy + 1, 4, 1, C.text);
  }
}
const CART = mapCanvas(
  ["................", "...yyyyyyyyyy...", "...yYYYYYYYYy...", "...yYkkkkkkYy...", "...yYkwwwwkYy...", "...yYkwrrwkYy...", "...yYkwwwwkYy...", "...yYkkkkkkYy...", "...yYYYYYYYYy...", "...yYYYYYYYYy...", "...yYgYgYgYYy...", "...yyyyyyyyyy...", "....d.d.d.d.....", "....d.d.d.d.....", "................", "................"],
  { ".": null, y: C.yellow, Y: "#b8862a", k: C.k, w: C.text, r: C.red, g: C.dim, d: C.faint },
);
const STRIPE = mapCanvas(
  Array.from({ length: 8 }, (_, y) => Array.from({ length: 16 }, (_, x) => ((x + y) % 8 < 4 ? "y" : "k")).join("")),
  { y: C.yellow, k: "#111114" },
);
const avatars = new Map<string, HTMLCanvasElement>();
/** A symmetric pixel face drawn from the name, like the site's avatars. */
function avatar(name: string): HTMLCanvasElement {
  const hit = avatars.get(name);
  if (hit) return hit;
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const cols = [C.blue, C.green, C.purple, C.yellow, C.redSoft];
  const c = mk(8, 8);
  const x = ctx2d(c);
  x.fillStyle = C.k;
  x.fillRect(0, 0, 8, 8);
  x.fillStyle = cols[h % 5] ?? C.blue;
  let b = h;
  for (let yy = 1; yy < 7; yy++) {
    for (let xx = 1; xx < 4; xx++) {
      b = (b * 1103515245 + 12345) >>> 0;
      if ((b >> 16) & 1) {
        x.fillRect(xx, yy, 1, 1);
        x.fillRect(7 - xx, yy, 1, 1);
      }
    }
  }
  avatars.set(name, c);
  return c;
}

/* ---------- the scenes ---------- */
function fragment(ev: Extract<ScreenEvent, { kind: "fragment" }>): Scene {
  const once = onceFlag();
  const who = clean(ev.member, 12), cat = clean(ev.category, 14);
  const before = counts()?.fragments ?? 0;
  const card = mk(130, 44);
  withCtx(ctx2d(card), () => {
    panel(1, 1, 128, 42, C.panel, C.blue);
    text("JE RETIENS QUELQUE CHOSE", 6, 6, C.blue);
    text(`#${clean(ev.ref.replace("#", ""), 7)}`, 6, 15, C.text, 2);
    text("DOSSIER", 124, 15, C.faint, 1, "r");
    text(who, 124, 22, C.text, 2, "r");
    rect(6, 33, 118, 1, C.line);
    text("TIROIR", 6, 36, C.faint);
    text(cat, 124, 36, C.blue, 1, "r");
  });
  const data = ctx2d(card).getImageData(0, 0, 130, 44).data;
  const pts: [number, number, string][] = [];
  for (let y = 0; y < 44; y++) {
    for (let x = 0; x < 130; x++) {
      const i = (y * 130 + x) * 4;
      const [r = 0, gg = 0, b = 0, a = 0] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
      if (a > 128 && r + gg + b > 150) pts.push([x, y, `rgb(${r},${gg},${b})`]);
    }
  }
  pts.sort(() => Math.random() - 0.5);
  const parts = pts.slice(0, 320).map(([x, y, c]) => {
    const a = rnd(0, TAU), r = rnd(110, 170);
    return { sx: 40 + Math.cos(a) * 10, sy: 52 + Math.sin(a) * 10, ex: 128 + Math.cos(a) * r, ey: 60 + Math.sin(a) * r * 0.7, tx: 108 + x, ty: 30 + y, c, d: rnd(0, 0.5) };
  });
  setMood("curious", 20, T);
  const dur = 6.6;
  return {
    dur,
    draw(t) {
      const A = q(envelope(t, dur, 0.25, 0.6));
      veil(0.86 * A);
      g.globalAlpha = A;
      headIntro(t, { head: "archiviste", color: C.blue, dim: C.blueDim, shout: "!", face: (tt) => (tt < 1 ? "wide" : undefined) }, once);
      if (t > 1.9) {
        const tt = t - 1.9;
        if (tt < 1.7) {
          for (const p of parts) {
            const k = seg(tt, p.d, p.d + 1);
            if (k <= 0) continue;
            const k1 = eo(Math.min(1, k * 2)), k2 = eio(seg(k, 0.35, 1));
            rect(lerp(lerp(p.sx, p.ex, k1), p.tx, k2), lerp(lerp(p.sy, p.ey, k1), p.ty, k2), 1, 1, k < 1 ? C.text : p.c);
          }
        }
        if (tt > 1.2 && t < 5.2) {
          const fly = eio(seg(t, 4.1, 5.1)), s = lerp(1, 0.08, fly);
          g.globalAlpha = A * q(seg(tt, 1.2, 1.5));
          const cx = lerp(173, 196, fly), cy = lerp(52, 108, fly);
          g.drawImage(card, Math.round(cx - 65 * s), Math.round(cy - 22 * s), Math.max(1, Math.round(130 * s)), Math.max(1, Math.round(44 * s)));
          g.globalAlpha = A;
          if (tt > 1.45 && tt < 1.7 && Math.floor(t * 20) % 2) frame1(107, 29, 132, 46, C.text);
        }
        if (tt > 1.45) once("flash", () => { burst(173, 52, 30, [C.blue, C.text], [30, 80]); });
      }
      if (t > 3.6) {
        const cy = Math.round(lerp(160, 98, eo(seg(t, 3.6, 4)))), open = eo(seg(t, 4, 4.3)) * (1 - eo(seg(t, 5.1, 5.4)));
        drawCabinet(184, cy, open);
        text(`DOSSIER DE ${who}`, 178, cy + 4, C.faint, 1, "r");
        if (t > 5.2) {
          once("puff", () => {
            const n = counts();
            if (n) n.fragments = before + 1;
            burst(196, cy + 3, 18, [C.faint, C.edge], [10, 40]);
          });
          if (before) text(`${before} → ${before + 1}`, 178, cy + 13, C.blue, 2, "r");
        }
      }
      g.globalAlpha = 1;
    },
  };
}

function skill(ev: Extract<ScreenEvent, { kind: "skill" }>): Scene {
  const once = onceFlag();
  const name = `/${clean(ev.name, 14)}`;
  const size = textW(name, 3) <= 120 ? 3 : 2;
  setMood("amused", 20, T);
  const dur = 6.4;
  return {
    dur,
    draw(t) {
      const A = q(envelope(t, dur, 0.25, 0.6));
      veil(0.88 * A);
      g.globalAlpha = A;
      headIntro(t, { head: "inventeur", color: C.yellow, dim: C.yellowDim, shout: "OH !", tx: 36, ty: 98, small: 2, shake: true }, once);
      if (t > 1.9) {
        const tt = t - 1.9, cx = 150, cy = 50;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU + T * 0.35;
          for (let r = 30; r < 150; r += 4) rect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1, 1, C.yellowDim);
        }
        for (const t0 of [0.4, 0.58, 0.82]) {
          const r = (tt - t0) * 150;
          if (r > 0 && r < 170) ring(cx, cy, r, r < 50 ? C.yellow : C.yellowDim);
        }
        if (tt > 0.4) {
          once("boom", () => {
            burst(cx, cy, 110, [C.yellow, C.yellow, C.text, C.red], [30, 140], { ay: 70, drag: 1.2 });
            const n = counts();
            if (n) n.skills += 1;
          });
        }
        if (tt > 1 && Math.random() < 0.4) spawn({ x: cx + rnd(-40, 40), y: cy + rnd(-28, 28), life: 0.5, c: C.yellow, glyph: "+" });
        const y = tt < 0.55 ? lerp(-50, cy - 24, bounce(seg(tt, 0, 0.55))) : cy - 24 + (Math.floor(T * 2.5) % 2 ? 0 : -1);
        g.drawImage(CART, cx - 24, Math.round(y), 48, 48);
        if (tt > 0.7) text(typed("NOUVEAU SKILL", (tt - 0.7) * 30), cx, 84, C.yellow, 2, "c");
        if (tt > 1.1) text(name, cx, 98, C.text, tt < 1.2 ? size + 1 : size, "c");
        if (tt > 1.6 && ev.author) text(`CRÉÉ PAR ${clean(ev.author, 12)}`, cx, 118, C.faint, 1, "c");
      }
      g.globalAlpha = 1;
    },
  };
}

function relation(ev: Extract<ScreenEvent, { kind: "relation" }>): Scene {
  const once = onceFlag();
  const who = clean(ev.member, 12);
  const pos = ev.delta > 0;
  const now = Math.max(-50, Math.min(50, ev.affinity)), old = Math.max(-50, Math.min(50, ev.affinity - ev.delta));
  const delta = `${pos ? "+" : ""}${String(ev.delta).replace(".", ",")}`;
  const col = pos ? C.green : C.red;
  setMood(pos ? "amused" : "annoyed", 15, T);
  let nextHeart = 0;
  const dur = 6.4;
  return {
    dur,
    draw(t) {
      const A = q(envelope(t, dur, 0.25, 0.6));
      veil(0.88 * A);
      g.globalAlpha = A;
      headIntro(t, { head: pos ? "coeur" : "fache", color: pos ? C.redSoft : C.red, shout: pos ? "♥" : "!", tx: 58, ty: 50, shake: !pos }, once);
      if (t > 1.9) {
        const tt = t - 1.9;
        const ay = Math.round(lerp(150, 26, eo(seg(tt, 0, 0.4))));
        g.drawImage(avatar(ev.member), 174, ay, 48, 48);
        frame1(174, ay, 48, 48, C.edge);
        text(who, 198, 80, C.text, 1, "c");
        text("A9", 58, 80, C.text, 1, "c");
        const p = seg(tt, 0.3, 0.8);
        for (let x = 86; x < 86 + 84 * p; x += 2) rect(x, 50, 1, 1, C.edge);
        if (tt > 0.8) {
          for (let j = 0; j < 4; j++) {
            const ph = (tt * 55 + j * 21) % 84;
            const x = j % 2 ? 170 - ph : 86 + ph;
            rect(x, 50, 2, 1, col);
            rect(x + (j % 2 ? 2 : -2), 50, 2, 1, pos ? C.greenDim : C.redDim);
          }
        }
        if (tt > 1) {
          const s = tt < 1.08 ? 6 : tt < 1.16 ? 5 : 4;
          text(delta, 128, 28 - (s - 4) * 2, col, s, "c");
        }
        if (tt > 1 && tt < 3.4 && T > nextHeart) {
          nextHeart = T + 0.13;
          spawn({ x: 128 + rnd(-24, 24), y: 46, vx: rnd(-6, 6), vy: -rnd(12, 26), life: 1.6, c: pos ? C.redSoft : C.red, glyph: pos ? "♥" : "×", s: Math.random() < 0.3 ? 2 : 1 });
        }
        text(`LIEN AVEC ${who}`, 128, 94, C.text, 2, "c");
        rect(48, 110, 160, 5, C.line);
        for (let k = -50; k <= 50; k += 10) rect(128 + k * 1.6, 116, 1, 2, C.edge);
        const v = lerp(old, now, eo(seg(tt, 1.4, 2.4))), vx = Math.round(v * 1.6);
        rect(vx >= 0 ? 128 : 128 + vx, 110, Math.abs(vx), 5, v >= 0 ? C.green : C.red);
        rect(128, 107, 1, 11, C.faint);
        rect(128 + vx - 1, 107, 3, 11, C.text);
        text("-50", 48, 120, C.faint);
        text("+50", 208, 120, C.faint, 1, "r");
        text(`${Math.round(old)} → ${Math.round(now)}`, 128, 121, col, 1, "c");
      }
      g.globalAlpha = 1;
    },
  };
}

/** Names and drawers it met lately, to swirl around its head while it thinks. */
function recentWords(): string[] {
  const words = new Set<string>();
  for (const j of state.journal) {
    const name = j.text.replace(/^(DOSSIER DE|À) /, "").split(/ DANS | [+-]|,/)[0];
    if (name && name.length <= 12) words.add(name);
  }
  for (const w of ["#GÉNÉRAL", "LES SKILLS", "LA NUIT", "MES DOSSIERS", "LES BLAGUES"]) words.add(w);
  return [...words].slice(0, 7);
}

function reflection(ev: Extract<ScreenEvent, { kind: "reflection" }>): Scene {
  const once = onceFlag();
  const words = recentWords().map((w) => ({ w, a: rnd(0, TAU), r: rnd(80, 112), sp: rnd(0.3, 0.6) * (Math.random() < 0.5 ? -1 : 1), ab: rnd(3.2, 4.6) }));
  const label = `MOI ${versionLabel(ev.label)}`;
  const sentence = wrap(clean(ev.mood ?? "J'AI UN PEU CHANGÉ.", 160), 236).slice(0, 3);
  const dur = 7.8;
  return {
    dur,
    draw(t) {
      const A = q(envelope(t, dur, 0.4, 0.7));
      veil(0.93 * A, "12,9,20");
      g.globalAlpha = A;
      if (Math.random() < 0.5) spawn({ x: rnd(0, W), y: H, vy: -rnd(8, 20), life: 3, c: C.purpleDim });
      headIntro(t, { head: "penseur", color: C.purple, dim: C.purpleDim, shout: "...", end: 1.3, small: 4, tx: 128, ty: 60 }, once);
      if (t > 1.8) {
        const tt = t - 1.8;
        for (let k = 0; k < 6; k++) {
          const r = (tt - k * 0.55) * 55;
          if (r > 0 && r < 140 && tt < 3.4) ring(128, 60, r, r < 50 ? C.purple : C.purpleDim, 0.8);
        }
        if (Math.floor(T * 3) % 2) ring(128, 60, 38, C.purpleDim, 0.9);
        for (const w of words) {
          if (t > w.ab) {
            once(`ab${w.w}`, () => { burst(128, 60, 8, [C.purple, C.text], [10, 40]); });
            continue;
          }
          const r = lerp(w.r, 20, eio(seg(t, 1.8, w.ab))), a = w.a + t * w.sp;
          text(w.w, 128 + Math.cos(a) * r * 1.2, 58 + Math.sin(a) * r * 0.6, r < 40 ? C.text : C.purple, 1, "c");
        }
        if (t > 4.9) {
          once("stamp", () => {
            const snap = state.snap;
            if (snap) snap.self = { label: ev.label, icon: ev.icon, mood: ev.mood };
            state.moodUntil = 0;
          });
          veil(1 - seg(t, 4.9, 5.3), "233,233,238");
          const big = t < 5;
          const w = textW(label, 3) + 12;
          panel(128 - w / 2, 98, w, 19, C.bg, C.purple);
          text(label, 128, big ? 96 : 100, C.purple, big ? 5 : 3, "c");
          let used = 0;
          sentence.forEach((l, i) => {
            text(typed(l, (t - 5.4) * 24 - used), 128, 124 + i * 7, C.soft, 1, "c");
            used += l.length;
          });
        }
      }
      g.globalAlpha = 1;
    },
  };
}

function tidy(ev: Extract<ScreenEvent, { kind: "tidy" }>): Scene {
  const once = onceFlag();
  const gone = Math.min(24, ev.merged + ev.deleted);
  const pal = [C.blue, C.green, C.purple, C.yellow, C.soft];
  const dups = new Set<number>();
  while (dups.size < gone) dups.add(Math.floor(Math.random() * 84));
  let rank = 0, order = 0;
  const blocks = Array.from({ length: 84 }, (_, i) => {
    const dup = dups.has(i);
    return { i, c: pick(pal), dup, gone: false, rank: dup ? 0 : rank++, order: dup ? order++ : 0 };
  });
  const before = counts()?.fragments ?? 0;
  const lost = ev.merged + ev.deleted;
  const dur = 7;
  return {
    dur,
    draw(t) {
      const A = q(envelope(t, dur, 0.25, 0.6));
      veil(0.9 * A);
      g.globalAlpha = A;
      headIntro(t, { head: "menage", color: C.green, dim: C.greenDim, shout: "ALLEZ", tx: 24, ty: 24, small: 2, end: 1.3 }, once);
      if (t > 1.6) {
        const tt = t - 1.6;
        text("JE FAIS LE MÉNAGE", 140, 18, C.text, 2, "c");
        const at = (i: number): [number, number] => [52 + (i % 14) * 12, 34 + Math.floor(i / 14) * 10];
        const sx = lerp(48, 222, seg(tt, 0.5, 1.9)), ck = eio(seg(tt, 3, 3.9));
        for (const b of blocks) {
          if (b.dup && !b.gone && tt > 2.1 + b.order * 0.09) {
            b.gone = true;
            const [x, y] = at(b.i);
            burst(x + 5, y + 4, 14, [C.red, C.redSoft, C.text], [20, 70]);
          }
        }
        for (const b of blocks) {
          if (b.gone) continue;
          if (seg(tt, b.i * 0.005, b.i * 0.005 + 0.2) <= 0) continue;
          const [x0, y0] = at(b.i);
          const [x1, y1] = b.dup ? [x0, y0] : at(b.rank);
          const x = Math.round(lerp(x0, x1, ck)), y = Math.round(lerp(y0, y1, ck));
          const scanned = x0 < sx;
          const col = b.dup && scanned ? (Math.floor(T * 8) % 2 ? C.red : C.redSoft) : scanned ? (Math.abs(x0 - sx) < 8 ? C.text : b.c) : C.edge;
          rect(x, y, 10, 8, col);
          rect(x + 1, y + 5, 8, 2, "rgba(0,0,0,.35)");
          if (b.dup && scanned) frame1(x, y, 10, 8, C.red);
        }
        if (tt > 0.5 && tt < 1.9) {
          rect(sx - 3, 30, 3, 64, C.greenDim);
          rect(sx, 30, 1, 64, C.green);
        }
        if (tt > 2.2 && lost) text(`-${lost} EN TROP`, 134, 104, C.red, 2, "r");
        if (tt > 3.1) text(`${ev.moved + ev.other} RANGÉS`, 146, 104, C.purple, 2);
        if (tt > 4 && before && lost) {
          once("n", () => {
            const n = counts();
            if (n) n.fragments = Math.max(0, before - lost);
          });
          text(`${before} → ${Math.max(0, before - lost)} FRAGMENTS`, 140, 124, C.faint, 1, "c");
        }
      }
      g.globalAlpha = 1;
    },
  };
}

function release(ev: Extract<ScreenEvent, { kind: "release" }>): Scene {
  const once = onceFlag();
  const core = ev.target === "core";
  const to = clean(ev.label, 12), from = ev.previous ? clean(ev.previous, 12) : null;
  const dur = 7.8;
  return {
    dur,
    draw(t) {
      const out = 1 - seg(t, dur - 0.6, dur);
      snapshotScreen();
      veil(out, "0,0,0");
      g.globalAlpha = q(out);
      if (t < 0.38) {
        const k = eio(seg(t, 0, 0.38)), h = Math.max(1, Math.round(H * (1 - k)));
        g.drawImage(aux, 0, 0, W, H, 0, Math.round((H - h) / 2), W, h);
        g.fillStyle = `rgba(233,233,238,${k * 0.7})`;
        g.fillRect(0, Math.round((H - h) / 2), W, h);
      } else if (t < 0.75) {
        const k = eio(seg(t, 0.38, 0.62)), w = Math.max(1, Math.round(W * (1 - k)));
        rect((W - w) / 2, 75, w, 1, C.text);
        if (k >= 1) rect(127, 74, 2, 2, C.text);
      }
      if (t > 1 && t < 4.4) {
        const n = counts();
        const lines = core
          ? [`ARCHIVE-9 ${to}`, "> NOYAU      OK", `> MÉMOIRE    ${n?.fragments ?? "OK"}`, "> YEUX       OK", `> SKILLS     ${n?.skills ?? "OK"}`, "PRÊT."]
          : [`SITE ${to}`, "> PAGES      OK", "> RECHERCHE  OK", "> DIRECT     OK", "> ACCÈS     OK", "PRÊT."];
        lines.forEach((l, i) => {
          const shown = (t - 1 - i * 0.45) * 40;
          if (shown <= 0) return;
          const part = typed(l, shown);
          text(part, 14, 16 + i * 16, i === 0 ? C.red : i === 5 ? C.green : C.soft, 2);
          if (shown < l.length + 4 && Math.floor(T * 6) % 2) rect(14 + textW(part, 2) + 3, 16 + i * 16, 6, 10, C.green);
        });
        for (let i = 0; i < 12; i++) rect(rnd(0, W), rnd(0, H), 1, 1, C.line);
        const f = Math.min(3, Math.floor(seg(t, 1, 4.2) * 4));
        drawHead(196, 30, 3, "chargement", (["load0", "load1", "load2", "load3"] as const)[f]);
      }
      if (t > 4.4) {
        once("v", () => {
          const snap = state.snap;
          if (snap) snap.versions[ev.target] = ev.label;
          setMood("amused", 20, T);
        });
        const rows = Math.floor(seg(t, 4.6, 5.3) * 18);
        g.save();
        g.beginPath();
        g.rect(88, 8, 80, rows * 5);
        g.clip();
        drawHead(88, 18, 5, "base", "amused");
        g.restore();
        if (rows < 18) rect(88, 8 + rows * 5, 80, 1, C.text);
        if (t > 5.3) {
          text(core ? "JE SUIS À JOUR" : "LE SITE EST À JOUR", 128, 104, C.text, 2, "c");
          text(from ? `${from} → ${to}` : to, 128, 120, C.faint, 1, "c");
        }
        if (t > 5 && t < 6.6 && Math.random() < 0.7) spawn({ x: rnd(0, W), y: 0, vx: rnd(-10, 10), vy: rnd(20, 40), ay: 20, life: 3, c: pick([C.red, C.text, C.yellow]), s: Math.random() < 0.3 ? 2 : 1 });
        veil(1 - seg(t, 4.4, 4.75), "233,233,238");
      }
      g.globalAlpha = 1;
    },
  };
}

function fallback(): Scene {
  setMood("glitch", 12, T);
  const dur = 5.4;
  return {
    dur,
    draw(t) {
      const A = q(envelope(t, dur, 0.05, 0.6));
      snapshotScreen();
      const I = t < 0.6 ? 1 : t < 3.8 ? 0.3 : 0.3 * (1 - seg(t, 3.8, 4.4));
      const R = srand(Math.floor(T * 12) * 7919);
      g.globalAlpha = A;
      rect(0, 0, W, H, C.bg);
      for (let y = 0; y < H; ) {
        const h = 2 + Math.floor(R() * 8);
        const off = R() < 0.45 ? Math.round((R() * 2 - 1) * 14 * I) : 0;
        g.drawImage(aux, 0, y, W, h, off, y, W, h);
        y += h;
      }
      for (let i = 0; i < Math.round(9 * I); i++) {
        g.globalAlpha = A * 0.6;
        rect(0, Math.floor(R() * H), W, 1, R() < 0.5 ? C.red : C.blue);
      }
      g.globalAlpha = A;
      veil(0.72 * seg(t, 0.3, 0.7) * A);
      const so = Math.floor(T * 16) % 16;
      for (const y of [16, 126]) for (let x = -16; x < W + 16; x += 16) g.drawImage(STRIPE, x - so, y);
      const jx = R() < 0.3 ? Math.round((R() * 2 - 1) * 3) : 0;
      drawHead(104 + jx, 30, 3, "glitch", t < 3.2 ? "glitch" : "neutral");
      if (I > 0.25) {
        text("NOYAU DE SECOURS", 127, 84, C.red, 3, "c");
        text("NOYAU DE SECOURS", 129, 84, C.blue, 3, "c");
      }
      text("NOYAU DE SECOURS", 128, 84, C.yellow, 3, "c");
      text(t < 3.2 ? "MON MODÈLE HABITUEL NE RÉPOND PAS" : "JE RESTE LÀ, EN PLUS SIMPLE.", 128, 104, t < 3.2 ? C.faint : C.green, 1, "c");
      text("GROQ PREND LE RELAIS", 128, 112, C.text, 2, "c");
      g.globalAlpha = 1;
    },
  };
}

export function sceneFor(ev: ScreenEvent): Scene | null {
  switch (ev.kind) {
    case "fragment": return fragment(ev);
    case "skill": return skill(ev);
    case "relation": return relation(ev);
    case "reflection": return reflection(ev);
    case "tidy": return tidy(ev);
    case "release": return release(ev);
    case "fallback": return fallback();
    default: return null;
  }
}

/** The strip for small events, and for big ones at night. */
export function toastFor(ev: ScreenEvent, t0: number): Toast {
  const base = { t0, talking: false };
  switch (ev.kind) {
    case "reply": return { ...base, title: "JE RÉPONDS", text: `À ${clean(ev.member, 10)} DANS ${channelLabel(ev.channel)}`, color: C.soft, head: "bavard", talking: true };
    case "action": return { ...base, title: "ACTION CONFIRMÉE", text: clean(toolLabel(ev.tool), 26), color: C.green, head: "base" };
    case "gap": return { ...base, title: ev.wish ? "J'AI UNE ENVIE" : "IL ME MANQUE UN OUTIL", text: "NOTÉ DANS MON CARNET", color: C.redSoft, head: "perplexe" };
    case "fragment": return { ...base, title: "JE RETIENS", text: `DOSSIER DE ${clean(ev.member, 12)}`, color: C.blue, head: "archiviste" };
    case "skill": return { ...base, title: "NOUVEAU SKILL", text: `/${clean(ev.name, 14)}`, color: C.yellow, head: "inventeur" };
    case "relation": return { ...base, title: `LIEN AVEC ${clean(ev.member, 10)}`, text: `${ev.delta > 0 ? "+" : ""}${String(ev.delta).replace(".", ",")}`, color: ev.delta > 0 ? C.green : C.red, head: ev.delta > 0 ? "coeur" : "fache" };
    case "reflection": return { ...base, title: "JE RÉFLÉCHIS", text: `MOI ${versionLabel(ev.label)}`, color: C.purple, head: "penseur" };
    case "tidy": return { ...base, title: "MÉNAGE", text: `${ev.merged + ev.deleted} EN MOINS`, color: C.green, head: "menage" };
    case "release": return { ...base, title: "NOUVELLE VERSION", text: clean(ev.label, 14), color: C.red, head: "chargement" };
    case "fallback": return { ...base, title: "NOYAU DE SECOURS", text: "GROQ PREND LE RELAIS", color: C.yellow, head: "glitch" };
  }
}

export function drawToasts(toasts: Toast[]): void {
  [...toasts].reverse().forEach((o, j) => {
    const age = T - o.t0;
    const dots = o.talking ? ".".repeat(Math.floor(T * 4) % 4) : "";
    const w = 24 + Math.max(textW(o.title), textW(`${o.text}...`));
    const slide = (1 - eo(seg(age, 0, 0.3))) * (w + 8) + eo(seg(age, 3.9, 4.2)) * (w + 8);
    const x = Math.round(W - 6 - w + slide), y = 119 - j * 21;
    panel(x, y, w, 18, C.panel, o.color);
    drawHead(x + 2, y + 1, 1, o.head, o.talking ? (Math.floor(T * 6) % 2 ? "talk1" : "talk2") : undefined);
    text(o.title, x + 21, y + 3, o.color);
    text(o.text + dots, x + 21, y + 10, C.soft);
  });
}
