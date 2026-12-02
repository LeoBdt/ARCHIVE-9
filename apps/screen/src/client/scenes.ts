// The event scenes of the validated mockup, drawn with the live numbers: the giant counter, the
// burst and its cabinet, the dossier that opens, the affinity gauge, the full-screen colour, the
// cinema, the welcome, the budget alert, the sunrise and the sunset.
import type { FactCard, ScreenEvent } from "../shared/events.ts";
import { avatar, sceneFor, type Scene } from "./animations.ts";
import type { EffectName } from "./effects.ts";
import { dashRing, hud, otext, stars, tileClip } from "./fx.ts";
import { addShake, backOut, bounce, burst, C, clean, eio, eo, frame1, g, H, lerp, line, mk, ctx2d, panel, pick, q, rect, ring, rnd, seg, spawn, T, TAU, text, textW, typed, W } from "./gfx.ts";
import { isFace, plainHead, type Face } from "./heads.ts";
import { MOODS } from "./screens.ts";
import { setMood, state, versionLabel } from "./state.ts";

type Of<K extends ScreenEvent["kind"]> = Extract<ScreenEvent, { kind: K }>;

/* ---------- helpers from the mockup ---------- */
function disc(cx: number, cy: number, r: number, c: string): void {
  for (let y = -r; y <= r; y++) {
    const w = Math.floor(Math.sqrt(r * r - y * y));
    rect(cx - w, cy + y, w * 2 + 1, 1, c);
  }
}
function cone(x0a: number, x0b: number, y0: number, x1a: number, x1b: number, y1: number, c: string): void {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x0a, y0);
  g.lineTo(x0b, y0);
  g.lineTo(x1b, y1);
  g.lineTo(x1a, y1);
  g.closePath();
  g.fill();
}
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
function stripes(a: string, b: string, speed = 10, gap = 8, y = 0, h = H): void {
  const off = Math.floor(T * speed) % gap;
  g.drawImage(stripeCanvas(a, b, gap), 0, y, W + gap * 2, h, -off, y, W + gap * 2, h);
}
function ticker(y: number, h: number, str: string, fg: string, bg: string, speed = 30, s = 1): void {
  rect(0, y, W, h, bg);
  const unit = `${str}   ·   `;
  const w = textW(unit, s) + s * 3;
  const off = (T * speed) % w;
  for (let x = -off; x < W; x += w) text(unit, x, y + Math.round((h - 5 * s) / 2), fg, s);
}
/** The last part of a scene goes back to the screen under it. */
function fadeOut(t: number, dur: number, len = 0.35): void {
  if (t > dur - len) {
    g.globalAlpha = q(seg(t, dur - len, dur));
    rect(0, 0, W, H, C.bg);
    g.globalAlpha = 1;
  }
}
const money = (v: number) => v.toFixed(2).replace(".", ",");
/** A limit reads as it was set: « 1 $ », « 2,50 $ ». */
const limitText = (v: number) => (Number.isInteger(v) ? String(v) : money(v));
const upper = (s: string, max = 14) => clean(s, max);
/** Runs once per scene, the first frame past `at`. */
function once() {
  const done = new Set<string>();
  return (key: string, ready: boolean, fn: () => void) => {
    if (ready && !done.has(key)) {
      done.add(key);
      fn();
    }
  };
}

const FOLDER_COLS = [C.blue, C.green, C.purple, C.yellow, C.blue, C.green, C.redSoft];
/** A small folder, as in the archive: coloured tab, avatar, reference, barcode. */
function miniFolder(x: number, y: number, card: FactCard, i: number): void {
  rect(x - 42, y - 6, 30, 7, FOLDER_COLS[i % FOLDER_COLS.length] ?? C.blue);
  text(upper(card.category, 6).slice(0, 6), x - 40, y - 5, "#14141a");
  rect(x - 42, y, 84, 24, "#c9a45c");
  rect(x - 42, y, 84, 1, "#e0bd72");
  rect(x - 40, y + 3, 80, 19, "#e9e4d4");
  g.drawImage(avatar(card.member), x - 38, y + 5, 16, 16);
  text(upper(card.member, 9), x - 18, y + 6, "#2b2b35");
  text(`#${card.ref}`, x - 18, y + 14, "#7b7165");
  for (let k = 0; k < 9; k++) if ((k * 7 + i) % 3) rect(x + 20 + k * 2, y + 6, 1, 12, "#2b2b35");
}
/** The « Mémoire » cabinet: its top drawer opens by `open` pixels and shows `n` folders. */
function cabinet(x: number, y: number, open: number, n: number): void {
  rect(x, y, 40, 64, "#2a2e3a");
  frame1(x, y, 40, 64, "#4a5164");
  rect(x + 2, y + 2, 36, 4, "#3a4050");
  text("MÉMOIRE", x + 20, y + 2, C.faint, 1, "c");
  for (let d = 0; d < 3; d++) {
    const dy = y + 9 + d * 18, ox = d === 0 ? -Math.round(open) : 0;
    if (d === 0 && open > 1) {
      rect(x + ox, dy, 38, 15, "#1b1e26");
      for (let f = 0; f < Math.min(n, 8); f++) rect(x + ox + 3 + f * 4, dy + 1, 3, 4, [C.blue, C.green, C.yellow, C.purple, C.redSoft][f % 5] ?? C.blue);
    }
    rect(x + 2 + ox, dy, 36, 15, "#353b4a");
    frame1(x + 2 + ox, dy, 36, 15, "#4a5164");
    rect(x + 6 + ox, dy + 3, 14, 4, [C.blue, C.green, C.yellow][d] ?? C.blue);
    rect(x + 24 + ox, dy + 9, 10, 2, C.faint);
  }
}

/* ---------- the giant counter: an analysis with 1 to 4 fragments ---------- */
export function counter(ev: Of<"fragment">): Scene {
  const D = 4.2;
  const total = state.snap?.counts.fragments ?? ev.count;
  const n0 = Math.max(0, total), n1 = n0 + ev.count;
  // The numbers come back from the site a few seconds later; until then, they already count.
  if (state.snap) state.snap.counts.fragments = n1;
  const people = [...new Set(ev.items.map((i) => i.member))];
  const sub = people.length > 1 ? `${String(people.length)} DOSSIERS` : `DOSSIER DE ${upper(ev.member, 18)}`;
  const label = "FRAGMENTS", c = C.blue, dark = "#3f7fb8";
  setMood("curious", 20, T);
  const fx = once();
  return {
    dur: D,
    draw(tt) {
      rect(0, 0, W, H, C.bg);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU + (i % 3) * 0.05, r0 = 30 + ((T * 160 + i * 37) % 160), r1 = r0 + 10 + (i % 4) * 6;
        line(128 + Math.cos(a) * r0, 60 + Math.sin(a) * r0 * 0.7, 128 + Math.cos(a) * r1, 60 + Math.sin(a) * r1 * 0.7, i % 2 ? dark : C.line);
      }
      if (tt > 0.3 && tt < 0.42) {
        g.globalAlpha = 0.5;
        rect(0, 0, W, H, c);
        g.globalAlpha = 1;
      }
      fx("hit", tt > 0.3, () => {
        addShake(0.2);
        burst(128, 50, 60, [c, C.text, dark], [50, 160]);
      });
      for (const t0 of [0.3, 0.45]) {
        const r = (tt - t0) * 220;
        if (r > 0 && r < 200) ring(128, 50, r, r < 60 ? C.text : dark, 0.7);
      }
      const s0 = String(n0), s1 = String(n1), sc = 8, cw = 4 * sc, total = s1.length * cw - sc, x0 = Math.round(128 - total / 2), y0 = 26, roll = eo(seg(tt, 0.3, 0.75));
      rect(x0 - 6, y0 - 6, total + 12, 5 * sc + 12, "#000");
      g.save();
      g.beginPath();
      g.rect(x0 - 6, y0 - 4, total + 12, 5 * sc + 8);
      g.clip();
      const from = s0.padStart(s1.length, " ");
      for (let k = 0; k < s1.length; k++) {
        const a = from[k] ?? " ", b = s1[k] ?? " ", x = x0 + k * cw;
        if (a === b) text(b, x, y0, C.text, sc);
        else {
          text(a, x, y0 - roll * 48, C.text, sc);
          text(b, x, y0 + (1 - roll) * 48, c, sc);
        }
      }
      g.restore();
      hud(x0 - 9, y0 - 9, total + 18, 5 * sc + 18, c);
      for (let k = 1; k < s1.length; k++) rect(x0 + k * cw - sc / 2 - 1, y0 - 4, 1, 5 * sc + 8, "#1a1a22");
      if (tt > 0.8) text(typed(label, (tt - 0.8) * 25), 128, 84, c, 3, "c");
      if (tt > 1.3) text(`+${String(ev.count)} · ${sub}`, 128, 108, C.soft, 1, "c");
      ticker(136, 14, `${label} ${String(n1)} · ${sub}`, C.bg, c, 35);
      fadeOut(tt, D);
    },
  };
}

/* ---------- the burst: 5 fragments or more, filed in the cabinet ---------- */
export function rafale(ev: Of<"fragment">): Scene {
  const D = 6.5;
  if (state.snap) state.snap.counts.fragments += ev.count;
  setMood("curious", 20, T);
  const cards = ev.items.slice(-7);
  const shown = cards.length;
  let n = 0, pop = 0;
  const fx = once();
  return {
    dur: D,
    draw(tt) {
      stripes("#0b0d18", "#10142a", 8, 12);
      for (let x = 2; x < W; x += 6) {
        const on = (Math.floor(T * 6) + x / 6) % 2;
        rect(x, 2, 2, 2, on ? C.yellow : C.yellowDim);
        rect(x, H - 4, 2, 2, on ? C.red : C.redDim);
      }
      for (let y = 8; y < H - 4; y += 6) {
        const on = (Math.floor(T * 6) + y / 6) % 2;
        rect(2, y, 2, 2, on ? C.red : C.redDim);
        rect(W - 4, y, 2, 2, on ? C.yellow : C.yellowDim);
      }
      const tb = 1 - seg(tt, 0, 4.2);
      rect(20, 9, 216, 4, C.line);
      rect(20, 9, Math.round(216 * tb), 4, tb < 0.3 ? C.red : C.yellow);
      const now = Math.min(shown, Math.floor(tt / 0.4));
      if (now > n && tt < 4.4) {
        n = now;
        addShake(0.12);
        pop = T;
        burst(132, 100 - n * 9, 18, [C.blue, C.text], [30, 90]);
      }
      const gone = eio(seg(tt, 4.7, 5.4));
      const op = 16 * (eo(seg(tt, 4.3, 4.6)) - eo(seg(tt, 5.45, 5.7)));
      cabinet(208, 62, op, gone > 0.9 ? ev.count : 0);
      if (tt > 5.7 && tt < 6.5) {
        fx("closed", true, () => {
          addShake(0.15);
          burst(228, 70, 16, [C.blue, C.text], [20, 70]);
        });
        otext(`+${String(ev.count)} RANGÉS`, 228, 46 - Math.round(eo(seg(tt, 5.7, 6)) * 6), C.blue, "#000", 1, "c");
      }
      for (let i = 0; i < n; i++) {
        const card = cards[i];
        if (!card) continue;
        const y = lerp(-34, 100 - i * 10, bounce(seg(tt - (i + 1) * 0.4, 0, 0.45))), x = 134 + ((i * 37) % 9) - 4;
        const fxx = lerp(x, 206, gone), fyy = lerp(y, 72, gone), sc = 1 - gone * 0.8;
        if (gone < 1) {
          g.save();
          g.translate(Math.round(fxx), Math.round(fyy));
          g.scale(sc, sc);
          miniFolder(0, 0, card, i);
          g.restore();
        }
      }
      if (n >= 2 && tt < 4.6) {
        const popped = T - pop < 0.12, col = [C.yellow, C.red, C.blue, C.green][Math.floor(T * 10) % 4] ?? C.yellow;
        // Past seven folders the count still says how many there were.
        const combo = n === shown ? ev.count : n;
        otext("COMBO", 46, 22, C.text, "#000", 2, "c");
        otext(`×${String(combo)}`, 46, 40, col, "#000", popped ? 7 : 6, "c");
      }
      if (tt > 4.4 && tt < 5.8) {
        fx("super", true, () => {
          addShake(0.3);
          burst(128, 50, 80, [C.yellow, C.red, C.text], [60, 180]);
        });
        const k = backOut(seg(tt, 4.4, 4.7));
        otext("SUPER !", 112, 26, C.yellow, "#000", Math.max(1, Math.round(5 * k)), "c");
        text(`${String(ev.count)} INFOS RANGÉES`, 112, 60, C.text, 1, "c");
      }
      plainHead(14, 100 - Math.round(Math.abs(Math.sin(T * 6)) * (tt < 4.4 ? 2 : 5)), 2, tt < 4.4 ? "wide" : "amused", C.blue);
      fadeOut(tt, D, 0.3);
    },
  };
}

/* ---------- the dossier that opens: the first fragment on someone ---------- */
export function dossier(card: FactCard, at: string): Scene {
  const D = 6;
  const name = upper(card.member, 10);
  const d = new Date(at);
  const p2 = (n: number) => String(n).padStart(2, "0");
  const entry = `${p2(d.getDate())}/${p2(d.getMonth() + 1)} · ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const fields: [string, string][] = [["NOM", name], ["TIROIR", upper(card.category, 12)], ["RÉF", `#${card.ref}`], ["ENTRÉE", entry]];
  const fx = once();
  return {
    dur: D,
    draw(tt) {
      rect(0, 0, W, H, "#140e0a");
      for (let y = 3; y < H; y += 7) for (let x = (y * 13) % 23; x < W; x += 31) rect(x, y, 14, 1, "#1d150e");
      for (let k = 0; k < 4; k++) cone(170 - k * 6, 186 + k * 6, -2, 60 + k * 18, 250 - k * 18, H, `rgba(255,214,140,${String(0.03 + k * 0.02)})`);
      const fxx = 36, fy = Math.round(lerp(H + 10, 22, eo(seg(tt, 0, 0.6))));
      rect(fxx, fy - 7, 44, 8, "#a8843f");
      text(name.slice(0, 9), fxx + 4, fy - 5, "#3a2a12");
      rect(fxx, fy, 184, 116, "#a8843f");
      const open = eio(seg(tt, 0.7, 1.3));
      if (open > 0) {
        rect(fxx + 8, fy + 6, 168, 102, "#e9e4d4");
        rect(fxx + 8, fy + 104, 168, 4, "#cfc8b4");
        text("NOUVEAU DOSSIER", fxx + 170, fy + 9, C.red, 1, "r");
        g.drawImage(avatar(card.member), fxx + 16, fy + 14, 32, 32);
        frame1(fxx + 16, fy + 14, 32, 32, "#2b2b35");
        rect(fxx + 22, fy + 10, 2, 10, "#8a8a96");
        rect(fxx + 22, fy + 10, 8, 1, "#8a8a96");
        rect(fxx + 29, fy + 10, 1, 6, "#8a8a96");
        fields.forEach(([k, v], j) => {
          const n = (tt - 1.3 - j * 0.3) * 30;
          if (n <= 0) return;
          text(k, fxx + 56, fy + 18 + j * 9, "#7b7165");
          text(typed(v, n), fxx + 96, fy + 18 + j * 9, "#2b2b35");
        });
        if (tt > 2.6) {
          text("CONFIANCE", fxx + 16, fy + 56, "#7b7165");
          const n = Math.min(9, Math.floor((tt - 2.6) * 12));
          for (let k = 0; k < 10; k++) rect(fxx + 60 + k * 6, fy + 56, 5, 5, k < n ? "#2b2b35" : "#cfc8b4");
        }
        if (tt > 2.9) {
          for (let k = 0; k < 36; k++) if ((k * 13) % 5 !== 0) rect(fxx + 16 + k * 3, fy + 70, 1 + ((k * 7) % 3 === 0 ? 1 : 0), 14, "#2b2b35");
          text(`A9-${card.ref}`, fxx + 16, fy + 88, "#7b7165");
        }
        const ch = Math.round(116 * (1 - open));
        if (ch > 0) {
          rect(fxx, fy + 116 - ch, 184, ch, "#c9a45c");
          rect(fxx, fy + 116 - ch, 184, 2, "#e0bd72");
        }
      } else {
        rect(fxx, fy, 184, 116, "#c9a45c");
        rect(fxx, fy, 184, 2, "#e0bd72");
        text("DOSSIER", fxx + 92, fy + 50, "#8a6a2c", 3, "c");
      }
      if (tt > 3.6 && tt < D - 0.2) {
        const k = seg(tt, 3.6, 3.75), sc = Math.round(lerp(6, 3, k));
        fx("stamp", tt > 3.75, () => {
          addShake(0.25);
          burst(fxx + 140, fy + 82, 24, [C.red, C.redDim], [20, 70]);
        });
        g.globalAlpha = k < 1 ? 0.6 : 1;
        const w = textW("ARCHIVÉ", sc) + 10;
        frame1(Math.round(fxx + 140 - w / 2), fy + 76 - sc, w, 7 * sc + 4, C.red);
        text("ARCHIVÉ", fxx + 140, fy + 78, C.red, sc, "c");
        g.globalAlpha = 1;
      }
      plainHead(226, 112, 2, "curious");
      fadeOut(tt, D, 0.3);
    },
  };
}

/* ---------- the affinity gauge: a relationship moves ---------- */
const GX = 28, GW = 200;
const gx = (v: number) => GX + Math.round(((v + 50) / 100) * GW);
export function gauge(ev: Of<"relation">): Scene {
  const D = 4.4;
  const up = ev.delta > 0;
  const clampV = (v: number) => Math.max(-50, Math.min(50, v));
  const to = clampV(ev.affinity), from = clampV(ev.affinity - ev.delta);
  const name = upper(ev.member, 10), col = up ? C.green : C.red;
  const diff = String(Math.abs(Math.round(ev.delta * 10) / 10)).replace(".", ",");
  setMood(up ? "amused" : "annoyed", 15, T);
  const fx = once();
  return {
    dur: D,
    draw(u) {
      const k = eo(seg(u, 0.9, 1.7)), v = lerp(from, to, k);
      rect(0, 0, W, H, up ? "#07100b" : "#12070a");
      stars(H, C.edge, "#1a1a22");
      g.drawImage(avatar(ev.member), 14, 12, 24, 24);
      frame1(14, 12, 24, 24, col);
      text(name, 46, 14, C.text, 2);
      text("AFFINITÉ AVEC MOI", 46, 30, C.faint);
      for (let i = 0; i < 50; i++) {
        const val = -50 + i * 2 + 1, x = GX + i * 4, on = (val < 0 && val >= Math.min(0, v)) || (val > 0 && val <= Math.max(0, v));
        rect(x, 74, 3, 12, on ? (val < 0 ? C.red : C.green) : val < 0 ? "#2a1015" : "#10241a");
      }
      rect(gx(0), 70, 1, 20, C.text);
      text("-50", GX, 92, C.dim);
      text("0", gx(0), 92, C.faint, 1, "c");
      text("+50", GX + GW, 92, C.dim, 1, "r");
      if (u > 0.9 && u < 2.4 && Math.sin(T * 18) > 0) {
        const a = gx(Math.min(from, to)), b = gx(Math.max(from, to));
        rect(a, 72, b - a + 2, 1, col);
        rect(a, 87, b - a + 2, 1, col);
      }
      const mx = gx(v);
      rect(mx - 1, 66, 3, 24, "#ffffff");
      rect(mx - 3, 62, 7, 3, "#ffffff");
      rect(mx - 2, 65, 5, 1, "#ffffff");
      text(String(Math.round(v)), mx, 54, C.text, 1, "c");
      if (u > 1.5) {
        const p = backOut(seg(u, 1.5, 1.8)), sc = Math.max(1, Math.round(4 * p));
        otext(`${up ? "+" : "-"}${diff}`, 204, 20, col, "#000", sc, "c");
      }
      if (u > 1.7) text(typed(up ? "ON SE RAPPROCHE." : "ÇA SE TEND UN PEU.", (u - 1.7) * 30), 128, 108, C.soft, 1, "c");
      fx("hit", u > 1.7, () => {
        if (up) {
          for (let i = 0; i < 14; i++) spawn({ x: mx + rnd(-10, 10), y: 70, vx: rnd(-20, 20), vy: rnd(-60, -25), drag: 0.6, life: rnd(0.9, 1.6), c: pick([C.green, "#ff8ab0", C.text]), glyph: "♥" });
        } else {
          addShake(0.25);
          burst(mx, 80, 26, [C.red, C.redSoft, "#5c1420"], [30, 110], { ay: 140 });
        }
      });
      plainHead(110, 118, 2, up ? "hearts" : "annoyed", up ? C.green : C.red);
      fadeOut(u, D);
    },
  };
}

/* ---------- the full-screen colour: a skill, the midday reflection ---------- */
interface Colour {
  c: string;
  dark: string;
  ink: string;
  face: Face;
  a: string;
  b: string;
  d: string;
  tick: string;
  word: string;
}
function colour(e: Colour): Scene {
  const D = 4.5;
  const bScale = textW(e.b, 4) <= 128 ? 4 : textW(e.b, 3) <= 128 ? 3 : 2;
  const fx = once();
  return {
    dur: D,
    draw(tt) {
      g.save();
      tileClip(seg(tt, 0, 0.4), seg(tt, D - 0.45, D));
      stripes(e.c, e.dark, 12, 10);
      const ww = textW(e.word, 9) + 27, o1 = (T * 25) % ww, o2 = (T * 18) % ww;
      for (let x = -o1; x < W; x += ww) text(e.word, x, 4, e.dark, 9);
      for (let x = o2 - ww; x < W; x += ww) text(e.word, x, 100, e.dark, 9);
      const hy = lerp(-90, 30, bounce(seg(tt, 0.25, 0.8)));
      for (let r = 0; r < 3; r++) dashRing(52, hy + 40, 34 + r * 8 + Math.sin(T * 3 + r) * 2, e.ink, T * (r % 2 ? 2 : -2), 4);
      plainHead(12, hy, 5, e.face, "#ffffff", e.ink);
      const px = Math.round(lerp(W + 10, 104, eo(seg(tt, 0.45, 0.85))));
      panel(px, 30, 144, 78, e.ink, null);
      hud(px - 3, 27, 150, 84, "#ffffff");
      if (tt > 0.7) text(typed(e.a, (tt - 0.7) * 30), px + 8, 38, e.c, 2);
      if (tt > 1) text(e.b, px + 8, 54, "#ffffff", tt < 1.08 ? bScale + 1 : bScale);
      if (tt > 1.4) text(typed(e.d, (tt - 1.4) * 40), px + 8, 86, e.c);
      if (tt > 1.6) for (let k = 0; k < 20; k++) rect(px + 8 + k * 6, 96, 4, 3, k < (tt - 1.6) * 18 ? e.c : e.dark);
      ticker(134, 16, e.tick, "#ffffff", e.ink, 40);
      g.restore();
      fx("hit", tt > 0.8, () => {
        addShake(0.15);
        burst(52, 70, 40, ["#ffffff", e.c], [40, 120]);
      });
    },
  };
}
/** A reflection gives it its new mood, for the screens after it. */
function newSelf(ev: Of<"reflection">): void {
  if (state.snap) state.snap.self = { label: ev.label, icon: ev.icon, mood: ev.mood };
  state.moodUntil = 0;
  if (isFace(ev.icon)) state.mood = ev.icon;
}
export function skillColour(ev: Of<"skill">): Scene {
  setMood("amused", 20, T);
  const name = `/${upper(ev.name, 12)}`;
  const by = ev.author ? `CRÉÉ PAR ${upper(ev.author, 12)}` : "UN NOUVEL OUTIL";
  return colour({ c: C.yellow, dark: "#b88a2a", ink: "#1f1606", face: "wide", a: "NOUVEAU SKILL", b: name, d: by, tick: `NOUVEAU SKILL · ${name} · ${by}`, word: "SKILL" });
}
export function middayColour(ev: Of<"reflection">): Scene {
  newSelf(ev);
  const v = versionLabel(ev.label);
  const mood = ev.icon ? MOODS[ev.icon] : undefined;
  return colour({ c: C.purple, dark: "#7f5fb8", ink: "#140c22", face: "closed", a: "JE RÉFLÉCHIS", b: v, d: "RÉFLEXION DE MIDI", tick: `RÉFLEXION DE MIDI · MOI ${v}${mood ? ` · ${mood}` : ""}`, word: "MOI" });
}

/* ---------- the cinema: the evening reflection ---------- */
export function cinema(ev: Of<"reflection">): Scene {
  newSelf(ev);
  const D = 7.5;
  const feel = ev.icon ? MOODS[ev.icon] : undefined;
  const first = `CE SOIR, JE ME SENS ${feel ?? "MOI-MÊME"}...`;
  const second = ev.mood ? `...${clean(ev.mood.replace(/[.!]+$/, ""), 54)}.` : "...ET C'EST DÉJÀ PAS MAL.";
  const grain = () => {
    for (let i = 0; i < 30; i++) rect(rnd(0, W), rnd(0, H), 1, 1, Math.random() < 0.5 ? "#ffffff22" : "#00000066");
  };
  return {
    dur: D,
    draw(tt) {
      if (tt < 5.8) {
        ["#1a0b16", "#2a0f1e", "#3d1426", "#5c1a2c", "#7e2430", "#a8382f"].forEach((c, i) => {
          rect(0, 16 + i * 14, W, 14, c);
        });
        disc(128, 100, 30, "#a8382f");
        disc(128, 100, 24, "#d9603a");
        disc(128, 100, 17, "#f5a04a");
        rect(0, 100, W, 50, "#0a0508");
        for (let x = 0; x < W; x++) {
          const h = 6 + Math.round(Math.sin(x * 0.05) * 4 + Math.sin(x * 0.13) * 2);
          rect(x, 100 - h, 1, h, "#0a0508");
        }
        const z = tt < 2 ? 3 : tt < 4 ? 4 : 5;
        plainHead(128 - 8 * z, 98 - 16 * z + Math.round(Math.sin(T) * 2), z, "neutral", C.red, "#0a0508");
        grain();
        if (Math.random() < 0.2) rect(rnd(0, W), 0, 1, H, "#ffffff18");
        const bar = Math.round(18 * eo(seg(tt, 0, 0.6)));
        rect(0, 0, W, bar, "#000");
        rect(0, H - bar, W, bar, "#000");
        const sub = tt < 3.2 ? first : second, st = tt < 3.2 ? 1 : 3.4;
        if (tt > st) text(typed(sub, (tt - st) * 22), 128, H - 12, "#ffffff", 1, "c");
      } else {
        rect(0, 0, W, H, "#000");
        for (let i = 0; i < 40; i++) rect(rnd(0, W), rnd(0, H), 1, 1, "#ffffff22");
        frame1(30, 40, 196, 70, "#e9e4d4");
        frame1(33, 43, 190, 64, "#6b6155");
        g.globalAlpha = q(seg(tt, 5.8, 6.2));
        text(`ÉPISODE ${String(Math.floor(ev.label))}`, 128, 56, "#e9e4d4", 3, "c");
        text(`MOI ${versionLabel(ev.label)}`, 128, 84, C.faint, 1, "c");
        g.globalAlpha = 1;
      }
      fadeOut(tt, D, 0.3);
    },
  };
}

/* ---------- the welcome: someone joins the server ---------- */
export function welcome(ev: Of<"member">): Scene {
  const D = 6.5;
  const name = upper(ev.member, 10);
  const nameScale = textW(name, 3) <= 180 ? 3 : 2;
  const fx = once();
  return {
    dur: D,
    draw(tt) {
      rect(0, 0, W, H, "#0b0709");
      for (let i = 0; i < 2; i++) {
        const a = Math.sin(T * 0.9 + i * 2) * 0.5, x0 = i ? 226 : 30;
        cone(x0 - 2, x0 + 2, 0, x0 + Math.sin(a) * 200 - 30, x0 + Math.sin(a) * 200 + 30, H, "rgba(245,192,74,.08)");
      }
      g.fillStyle = "#7e1c2c";
      g.beginPath();
      g.moveTo(112, 108);
      g.lineTo(144, 108);
      g.lineTo(178, H);
      g.lineTo(78, H);
      g.closePath();
      g.fill();
      rect(0, 108, W, 1, "#3d0e16");
      const o = eo(seg(tt, 0.3, 0.9)) * (1 - eo(seg(tt, 5.6, 6.2)));
      rect(110, 54, 36, 54, "#050305");
      if (o > 0.2) cone(110, 146, 108, 86, 170, H, `rgba(255,214,140,${String(0.14 * o)})`);
      rect(110, 54, Math.round(36 * (1 - o)), 54, "#3a2a1a");
      frame1(110, 54, 36, 54, C.edge);
      if (o < 0.95) rect(110 + 36 * (1 - o) - 5, 80, 2, 4, C.yellow);
      if (tt > 0.9 && tt < 6.2) {
        const k = eo(seg(tt, 0.9, 2)), size = Math.round(lerp(2, 4, k)) * 8, bottom = lerp(106, 128, k) - (k < 1 ? Math.abs(Math.sin(tt * 10)) * 3 : 0);
        g.drawImage(avatar(ev.member), Math.round(128 - size / 2), Math.round(bottom - size), size, size);
      }
      for (let x = 0; x < 30; x += 4) {
        rect(x, 0, 2, H, "#5c1420");
        rect(x + 2, 0, 2, H, "#3d0e16");
        rect(W - 30 + x, 0, 2, H, "#5c1420");
        rect(W - 28 + x, 0, 2, H, "#3d0e16");
      }
      for (let x = 0; x < W; x += 8) {
        rect(x, 0, 8, 4, "#7e1c2c");
        rect(x + 2, 4, 4, 2, "#7e1c2c");
      }
      const sw = 120, sx = 128 - sw / 2;
      panel(sx, 10, sw, 22, "#1a0b0e", C.yellowDim);
      for (let x = sx + 2; x < sx + sw - 1; x += 5) {
        const on = (Math.floor(T * 8) + (x - sx) / 5) % 2;
        rect(x, 11, 2, 2, on ? C.yellow : C.yellowDim);
        rect(x, 29, 2, 2, on ? C.yellowDim : C.yellow);
      }
      text("BIENVENUE", 128, 16, C.yellow, 2, "c");
      if (tt > 2.1) {
        fx("confetti", true, () => {
          burst(128, 96, 60, [C.yellow, C.red, C.text, C.green], [40, 140], { ay: 40 });
        });
        otext(typed(name, (tt - 2.1) * 12), 128, 37, C.text, "#000", nameScale, "c");
      }
      plainHead(40, 74, 2, tt > 2.1 ? "amused" : "curious");
      if (tt > 2.1) rect(74, 70 + (Math.floor(T * 4) % 2) * 3, 3, 3, C.text);
      if (tt > 2.6) text("VIENT DE NOUS REJOINDRE", 128, 141, C.redInk, 1, "c");
    },
  };
}

/* ---------- the budget alert: 80 %, then all of it ---------- */
export function budgetAlert(ev: Of<"budget">): Scene {
  const D = 7.5;
  const full = ev.level === 100;
  const top = full ? 1.02 : 0.8;
  let drops = 0;
  return {
    dur: D,
    draw(tt) {
      const k = Math.min(top, eo(seg(tt, 0.3, 5.2)) * top);
      rect(0, 0, W, H, C.bg);
      for (let x = 0; x < W; x += 8) rect(x, 16, 1, 112, "#121218");
      for (let y = 16; y < 128; y += 8) rect(0, y, W, 1, "#121218");
      if (k > 0.8 || (!full && k >= 0.79)) {
        stripes(C.yellow, "#111114", 20, 8, 0, 13);
        otext(Math.floor(T * 3) % 2 ? "ATTENTION" : "", 128, 4, C.text, "#000", 1, "c");
      } else {
        rect(0, 0, W, 13, C.deep);
        text("BUDGET DU JOUR", 6, 4, C.faint);
      }
      for (let x = 8; x < 150; x += 4) rect(x, 30, 2, 1, C.red);
      text(`LIMITE ${limitText(ev.limit)} $`, 8, 20, C.red);
      let px = 8, py = 120;
      const end = 8 + 140 * Math.min(1, k * 1.08);
      for (let x = 8; x <= end; x += 2) {
        const v = Math.min(1, ((x - 8) / 140) * k * 1.08 + Math.sin(x * 0.3) * 0.02), y = Math.round(120 - v * 90);
        line(px, py, x, y, v > 0.8 ? C.red : v > 0.6 ? C.yellow : C.green);
        px = x;
        py = y;
      }
      rect(px - 1, py - 1, 3, 3, C.text);
      rect(192, 60, 48, 64, "#0d1a14");
      frame1(192, 60, 48, 64, C.edge);
      rect(196, 56, 40, 4, C.edge);
      const fill = Math.round(62 * Math.min(1, k));
      rect(193, 123 - fill, 46, fill, k > 0.8 ? C.redDim : C.greenDim);
      rect(193, 123 - fill, 46, 1, k > 0.8 ? C.red : C.green);
      if (tt < 5.5 && Math.floor(tt * 10) > drops) {
        drops = Math.floor(tt * 10);
        if (Math.random() < 0.6) spawn({ x: rnd(198, 234), y: 30, vy: 30, ay: 80, life: 0.9, c: C.yellow, glyph: "$" });
      }
      text(`${money(k * ev.limit)} $`, 216, 40, C.text, 2, "c");
      plainHead(154, 94, 2, k > 0.7 ? "sweat" : "neutral");
      if (k > 0.7 && Math.random() < 0.15) spawn({ x: rnd(158, 182), y: 96, vx: rnd(-10, 10), vy: -10, ay: 60, life: 0.8, c: C.blue });
      if (full && tt > 5.6) ticker(136, 14, "LIMITE ATTEINTE · JE PASSE AUX MODÈLES GRATUITS", C.bg, C.yellow, 40);
      else ticker(136, 14, `COÛT DES RÉPONSES SUR 24 H · ${money(k * ev.limit)} $ SUR ${limitText(ev.limit)} $`, C.faint, C.deep, 30);
      fadeOut(tt, D, 0.3);
    },
  };
}

/* ---------- sunrise and sunset ---------- */
const NIGHT = ["#05050c", "#07071a", "#0a0a22", "#0d0c2a", "#110f30", "#151236"];
const DAWN = ["#1b2a5a", "#3a3f7a", "#7a4f8a", "#c0607a", "#f08a5a", "#f5c04a"];
export function sky(rising: boolean, hour: number): Scene {
  const D = 5.5;
  const label = `${rising ? "BONJOUR" : "BONNE NUIT"} · ${String(hour).padStart(2, "0")}:00`;
  let nextZ = 0;
  return {
    dur: D,
    draw(tt) {
      const k = rising ? eio(seg(tt, 0.3, 4)) : 1 - eio(seg(tt, 0.3, 4));
      for (let i = 0; i < 6; i++) rect(0, i * 17, W, 17, k * 6 > 5 - i + 0.5 ? (DAWN[i] ?? C.bg) : (NIGHT[i] ?? C.bg));
      if (k < 0.5) stars(90, C.text, C.edge);
      const sy = Math.round(lerp(112, 26, k)), my = Math.round(lerp(26, 112, k));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + T * 0.5;
        line(200 + Math.cos(a) * 14, sy + Math.sin(a) * 14, 200 + Math.cos(a) * 18, sy + Math.sin(a) * 18, C.yellow);
      }
      g.save();
      g.beginPath();
      g.rect(0, 0, W, 96);
      g.clip();
      disc(200, sy, 11, "#f5a04a");
      disc(200, sy, 8, C.yellow);
      disc(56, my, 9, "#d4d4dc");
      rect(52, my - 3, 3, 3, "#a6a6b2");
      rect(58, my + 2, 2, 2, "#a6a6b2");
      g.restore();
      for (let i = 0; i < 4; i++) {
        const cx = ((T * (6 + i * 2) + i * 80) % (W + 60)) - 30, cy = 18 + i * 12, cc = k > 0.5 ? "#e9e4f0" : "#1e1d33";
        rect(cx, cy, 24, 4, cc);
        rect(cx + 4, cy - 3, 12, 3, cc);
        rect(cx + 14, cy - 5, 6, 2, cc);
      }
      for (let x = 0; x < W; x++) {
        const h1 = 22 + Math.round(Math.sin(x * 0.04 + 1) * 8 + Math.sin(x * 0.11) * 3);
        rect(x, 102 - h1, 1, h1 + 20, k > 0.5 ? "#3a1d38" : "#120c1c");
      }
      for (let x = 0; x < W; x++) {
        const h2 = 10 + Math.round(Math.sin(x * 0.07) * 5);
        rect(x, 112 - h2, 1, h2 + 40, k > 0.5 ? "#22101f" : "#0a0710");
      }
      rect(116, 76, 24, 38, "#16161c");
      frame1(116, 76, 24, 38, C.edge);
      for (let r = 0; r < 5; r++) {
        rect(119, 79 + r * 7, 18, 4, "#24242c");
        rect(121, 80 + r * 7, 2, 2, (Math.floor(T * 4) + r) % 3 ? C.green : C.greenDim);
        rect(125, 80 + r * 7, 2, 2, (Math.floor(T * 3) + r) % 4 ? C.greenDim : C.yellow);
      }
      const face: Face = k > 0.65 ? "amused" : k > 0.3 ? "tired" : "asleep";
      plainHead(112, 38 + Math.round(Math.sin(T * 1.5) * 2), 2, face);
      if (face === "asleep" && T > nextZ) {
        nextZ = T + 1.2;
        spawn({ x: 146, y: 38, vx: 6, vy: -8, life: 2.5, c: C.faint, glyph: "Z" });
      }
      panel(64, 128, 128, 14, C.bg, k > 0.5 ? C.yellow : C.purpleDim);
      text(label, 128, 132, C.text, 1, "c");
      fadeOut(tt, D, 0.3);
    },
  };
}

/* ---------- which scene for which event ---------- */
/** A scene and the Admin animation it is, for its switches and its sound. */
export interface Planned {
  scene: Scene;
  key: EffectName;
}

/** Admin's name for what an event shows. */
export function animationKey(ev: ScreenEvent): EffectName {
  switch (ev.kind) {
    case "fragment": return ev.count >= BURST_FROM ? "burst" : "info";
    case "skill": return "skill";
    case "relation": return ev.delta > 0 ? "relationUp" : "relationDown";
    case "reflection": return ev.midday ? "midday" : "evening";
    case "tidy": return "tidy";
    case "release": return "version";
    case "fallback": return "fallback";
    case "member": return "newMember";
    case "budget": return ev.level === 100 ? "budgetFull" : "budget";
    default: return "replies";
  }
}

/** An analysis with this many fragments plays the burst instead of the counter. */
const BURST_FROM = 5;

/** When two events fall together, the rarest plays. */
const RARITY: Partial<Record<EffectName, number>> = {
  version: 10, newMember: 9, budgetFull: 8, budget: 7, fallback: 6, evening: 5, midday: 4, tidy: 4, skill: 3, firstFact: 3, burst: 2, relationUp: 1, relationDown: 1, info: 0,
};
export const rarity = (key: EffectName) => RARITY[key] ?? 0;

/** The scenes an event plays, in order; `imageOn` is Admin's switch for each. */
export function plan(ev: ScreenEvent, imageOn: (key: EffectName) => boolean): Planned[] {
  const key = animationKey(ev);
  if (!imageOn(key)) return [];
  const one = (scene: Scene | null): Planned[] => (scene ? [{ scene, key }] : []);
  switch (ev.kind) {
    case "fragment": {
      const out: Planned[] = [{ scene: ev.count >= BURST_FROM ? rafale(ev) : counter(ev), key }];
      // A first fragment on someone: their dossier opens right after.
      const first = ev.firsts[0];
      if (first && imageOn("firstFact")) out.push({ scene: dossier(first, ev.at), key: "firstFact" });
      return out;
    }
    case "skill": return one(skillColour(ev));
    case "relation": return one(gauge(ev));
    case "reflection": return one(ev.midday ? middayColour(ev) : cinema(ev));
    case "member": return one(welcome(ev));
    case "budget": return one(budgetAlert(ev));
    default: return one(sceneFor(ev));
  }
}
