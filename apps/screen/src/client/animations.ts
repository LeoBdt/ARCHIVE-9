import { tidyLine, tidyParts, type ScreenEvent } from "../shared/events.ts";
import {
  backOut, bounce, burst, C, clean, ctx2d, eio, eo, frame1, g, H, lerp, line, mapCanvas, mk, panel, pick, q, rect, ring, seg, srand, T, TAU, text, textW, veil, W,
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
const STRIPE = mapCanvas(
  Array.from({ length: 8 }, (_, y) => Array.from({ length: 16 }, (_, x) => ((x + y) % 8 < 4 ? "y" : "k")).join("")),
  { y: C.yellow, k: "#111114" },
);
const avatars = new Map<string, HTMLCanvasElement>();
/** Discord pictures by URL, shrunk to 16 px: null while loading or when it failed. */
const photos = new Map<string, HTMLCanvasElement | null>();
function photo(url: string): HTMLCanvasElement | null {
  if (photos.has(url)) return photos.get(url) ?? null;
  photos.set(url, null);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    const c = mk(16, 16);
    const x = ctx2d(c);
    x.imageSmoothingEnabled = true;
    x.drawImage(img, 0, 0, 16, 16);
    photos.set(url, c);
  };
  img.src = url;
  return null;
}

/** Their Discord picture in big pixels, or a symmetric pixel face drawn from the name until it loads or without one. */
export function avatar(name: string): HTMLCanvasElement {
  const url = state.snap?.faces?.[name];
  const real = url ? photo(url) : null;
  if (real) return real;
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
function tidy(ev: Extract<ScreenEvent, { kind: "tidy" }>): Scene {
  const once = onceFlag();
  const gone = Math.min(24, ev.removed);
  const pal = [C.blue, C.green, C.purple, C.yellow, C.soft];
  const dups = new Set<number>();
  while (dups.size < gone) dups.add(Math.floor(Math.random() * 84));
  let rank = 0, order = 0;
  const blocks = Array.from({ length: 84 }, (_, i) => {
    const dup = dups.has(i);
    return { i, c: pick(pal), dup, gone: false, rank: dup ? 0 : rank++, order: dup ? order++ : 0 };
  });
  const before = counts()?.fragments ?? 0;
  const lost = ev.removed;
  // The same words as the card, one after the other, at the size that fits the screen.
  const PART_COLOR = { removed: C.red, moved: C.purple, rewritten: C.blue, drawers: C.yellow } as const;
  const parts = tidyParts(ev);
  const size = textW(tidyLine(ev), 2) <= W - 16 ? 2 : 1;
  const sep = textW(" · ", size);
  const lineW = textW(tidyLine(ev), size);
  // Whose dossiers, as many names as fit the line, then « +N ».
  const names = ev.members.map((m) => clean(m, 12));
  let shown = names.length;
  const line = (n: number) => `${names.slice(0, n).join(", ")}${n < names.length ? ` +${String(names.length - n)}` : ""}`;
  while (shown > 1 && textW(line(shown), 1) > W - 16) shown--;
  const whose = line(shown);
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
        let x = Math.round((W - lineW) / 2);
        if (!parts.length && tt > 2.2) text("RIEN À CHANGER", W / 2, 104, C.faint, size, "c");
        parts.forEach((p, i) => {
          if (tt > 2.2 + i * 0.6) {
            if (i > 0) text(" · ", x, 104, C.faint, size);
            text(p.text, x + (i > 0 ? sep : 0), 104, PART_COLOR[p.kind], size);
          }
          x += (i > 0 ? sep : 0) + textW(p.text, size);
        });
        if (tt > 3.2 && ev.members.length) text(whose, 140, 114, C.soft, 1, "c");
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

/** The scenes kept from before the mockup's: the tidy and the fallback. A release is the update's (update.ts). */
export function sceneFor(ev: ScreenEvent): Scene | null {
  switch (ev.kind) {
    case "tidy": return tidy(ev);
    case "fallback": return fallback();
    default: return null;
  }
}

/** The strip for small events, and for big ones at night. */
export function toastFor(ev: ScreenEvent, t0: number): Toast {
  const base = { t0, talking: false };
  switch (ev.kind) {
    case "reply": return ev.voice
      ? { ...base, title: "J'ACCUEILLE", text: `${clean(ev.member, 12)} EN VOCAL`, color: C.soft, head: "bavard", talking: true }
      : { ...base, title: "JE RÉPONDS", text: `À ${clean(ev.member, 10)} DANS ${channelLabel(ev.channel)}`, color: C.soft, head: "bavard", talking: true };
    case "action": return { ...base, title: "ACTION CONFIRMÉE", text: clean(toolLabel(ev.tool), 26), color: C.green, head: "base" };
    case "gap": return { ...base, title: ev.wish ? "J'AI UNE ENVIE" : "IL ME MANQUE UN OUTIL", text: "NOTÉ DANS MON CARNET", color: C.redSoft, head: "perplexe" };
    case "fragment": return { ...base, title: "JE RETIENS", text: `DOSSIER DE ${clean(ev.member, 12)}`, color: C.blue, head: "archiviste" };
    case "skill": return { ...base, title: "NOUVEAU SKILL", text: `/${clean(ev.name, 14)}`, color: C.yellow, head: "inventeur" };
    case "relation": return { ...base, title: `LIEN AVEC ${clean(ev.member, 10)}`, text: `${ev.delta > 0 ? "+" : ""}${String(ev.delta).replace(".", ",")}`, color: ev.delta > 0 ? C.green : C.red, head: ev.delta > 0 ? "coeur" : "fache" };
    case "reflection": return { ...base, title: "JE RÉFLÉCHIS", text: `MOI ${versionLabel(ev.label)}`, color: C.purple, head: "penseur" };
    case "tidy": return { ...base, title: "MÉNAGE", text: tidyLine(ev), color: C.green, head: "menage" };
    case "release": return { ...base, title: ev.target === "core" ? "NOUVELLE VERSION" : "LE SITE EST À JOUR", text: clean(ev.label, 14), color: C.red, head: "chargement" };
    case "deploy": return { ...base, title: "MISE À JOUR", text: clean(ev.name ?? ev.sha.slice(0, 7), 14), color: C.yellow, head: "chargement" };
    case "fallback": return { ...base, title: "NOYAU DE SECOURS", text: "GROQ PREND LE RELAIS", color: C.yellow, head: "glitch" };
    case "member": return { ...base, title: "BIENVENUE", text: clean(ev.member, 14), color: C.red, head: "base" };
    case "budget": return { ...base, title: ev.level === 100 ? "BUDGET ATTEINT" : "BUDGET À 80 %", text: ev.level === 100 ? "MODÈLES GRATUITS" : "JE FAIS ATTENTION", color: ev.level === 100 ? C.red : C.yellow, head: "base" };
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
