// The milestones of the validated mockup, one per kind of thing: the puzzle and the tower for
// fragments, the constellation for relations, the tool wall for skills, the bubbles for a day's
// replies, the medal for core versions, the cake for its age. Admin sets every threshold.
import type { ScreenEvent } from "../shared/events.ts";
import { crossed, grouped } from "../shared/milestones.ts";
import type { Scene } from "./animations.ts";
import type { EffectName } from "./effects.ts";
import { cone, disc, fadeOut, once, otext, rays, stars } from "./fx.ts";
import { addShake, backOut, burst, C, clean, ctx2d, eio, eo, frame1, g, glyphRows, H, lerp, line, mapCanvas, mk, panel, pick, q, rect, ring, rnd, seg, spawn, srand, T, TAU, text, textW, typed, W, withCtx } from "./gfx.ts";
import { plainHead } from "./heads.ts";
import { state } from "./state.ts";

const two = (n: number) => String(n).padStart(2, "0");
/* ---------- the puzzle: every info is a piece, the last one is the new info ---------- */
const PZ = { x: 68, y: 14 };
let puzzlePicture: HTMLCanvasElement | null = null;
function picture(): HTMLCanvasElement {
  if (puzzlePicture) return puzzlePicture;
  const c = mk(120, 80);
  withCtx(ctx2d(c), () => {
    for (let y = 0; y < 80; y++) rect(0, y, 120, 1, y < 40 ? "#1a1530" : "#251a33");
    for (let i = 0; i < 30; i++) rect((i * 37) % 120, (i * 23) % 50, 1, 1, "#6b6b88");
    disc(60, 42, 30, "#2a2140");
    plainHead(28, 8, 4, "amused");
    for (let x = 0; x < 120; x += 8) rect(x, 74, 4, 2, ["#ff4757", "#f5c04a", "#7cc4ff", "#6ee7a8", "#c4a0ff"][(x / 8) % 5] ?? C.red);
  });
  return (puzzlePicture = c);
}
const PZ_ORDER = (() => {
  const r = srand(50);
  const a = Array.from({ length: 49 }, (_, i) => (i < 22 ? i : i + 1));
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j] ?? 0, a[i] ?? 0];
  }
  a.push(22);
  const sc = srand(7);
  return a.map((k) => ({ k, sx: sc() * 236, sy: 100 + sc() * 60, rot: (sc() - 0.5) * 6 }));
})();

function puzzle(value: number, member: string): Scene {
  const D = 7.5, at = once();
  const last = `LA DERNIÈRE PIÈCE : DOSSIER DE ${clean(member, 16)}`;
  let nextSpark = 0;
  return {
    dur: D,
    draw(tt) {
      rect(0, 0, W, H, "#0b0a12");
      stars(H, C.edge, "#1a1a24");
      panel(PZ.x - 4, PZ.y - 4, 128, 88, "#14111e", "#3a3448");
      for (let gx = 0; gx < 10; gx++) for (let gy = 0; gy < 5; gy++) rect(PZ.x + gx * 12, PZ.y + gy * 16, 11, 15, "#18142a");
      const done = seg(tt, 4.1, 4.6);
      PZ_ORDER.forEach((p, i) => {
        const isLast = i === 49, t0 = isLast ? 3.4 : 0.3 + i * 0.062, k = eo(seg(tt, t0, t0 + (isLast ? 0.6 : 0.38)));
        if (k <= 0) return;
        const gx = p.k % 10, gy = Math.floor(p.k / 10), tx = PZ.x + gx * 12, ty = PZ.y + gy * 16;
        const x = lerp(p.sx, tx, k), y = lerp(isLast ? -30 : p.sy, ty, k);
        g.save();
        g.translate(Math.round(x) + 6, Math.round(y) + 8);
        g.rotate((1 - k) * p.rot);
        g.drawImage(picture(), gx * 12, gy * 16, 12, 16, -6, -8, 12, 16);
        if (done < 1) {
          const edge = isLast ? C.yellow : "#0b0a12";
          frame1(-6, -8, 12, 16, edge);
          if (gx < 9) rect(5, -2, 2, 3, edge);
          if (gy < 4) rect(-1, 7, 3, 2, edge);
        }
        g.restore();
        at("snap", k >= 1 && isLast, () => {
          addShake(0.28);
          burst(tx + 6, ty + 8, 40, [C.yellow, C.text, C.purple], [40, 140]);
        });
      });
      if (done > 0 && done < 1) {
        g.globalAlpha = q(1 - done);
        rect(PZ.x, PZ.y, 120, 80, "#ffffff");
        g.globalAlpha = 1;
      }
      if (tt > 4.5) {
        const k = backOut(seg(tt, 4.5, 4.85)), w = Math.round(150 * k);
        if (w > 4) {
          panel(128 - w / 2, 104, w, 16, C.yellow, null);
          if (k > 0.9) text(`${grouped(value)} FRAGMENTS`, 128, 109, "#14110a", 1, "c");
        }
      }
      if (tt > 5) text(typed(last, (tt - 5) * 30), 128, 130, C.soft, 1, "c");
      if (tt > 4.6 && tt < 6.5 && T > nextSpark) {
        nextSpark = T + 0.04;
        spawn({ x: rnd(PZ.x, PZ.x + 120), y: PZ.y, vx: rnd(-8, 8), vy: rnd(-30, -10), drag: 0.5, life: 1, c: pick([C.yellow, C.text]) });
      }
      plainHead(12, 116, 2, tt > 4.1 ? "amused" : "focus");
      fadeOut(tt, D);
    },
  };
}

/* ---------- the tower: a floor of drawers per tenth, a beacon on top ---------- */
function tower(value: number, step: number): Scene {
  const D = 8.5, at = once(), floors = 10, fh = 9, base = 132, tx = 104, tw = 48;
  const caption = step === 100 ? "CENT INFOS DE PLUS, UN ÉTAGE DE PLUS." : `${grouped(step)} INFOS DE PLUS, UNE TOUR DE PLUS.`;
  return {
    dur: D,
    draw(tt) {
      for (let y = 0; y < H; y++) rect(0, y, W, 1, y < 60 ? "#07070f" : y < 110 ? "#0a0a16" : "#0d0d1c");
      stars(90, C.faint, C.edge);
      for (const [x, h] of [[10, 70], [34, 50], [176, 62], [204, 40], [228, 76]] as const) {
        rect(x, base - h, 20, h, "#14142a");
        for (let wy = base - h + 4; wy < base - 4; wy += 7) for (let wx = x + 3; wx < x + 18; wx += 5) if ((wx * 7 + wy * 3) % 5) rect(wx, wy, 2, 3, Math.sin(T + wx) > 0.6 ? "#3a3a6a" : "#22224a");
      }
      rect(0, base, W, H - base, "#101018");
      rect(0, base, W, 1, "#2a2a3a");
      for (let f = 0; f < floors; f++) {
        const t0 = 0.25 + f * 0.3, k = seg(tt, t0, t0 + 0.28);
        if (k <= 0) continue;
        const ty = base - (f + 1) * fh, y = Math.round(lerp(-12, ty, k * k));
        rect(tx, y, tw, fh - 1, "#2a2e3a");
        rect(tx, y, tw, 1, "#4a5164");
        for (let d = 0; d < 4; d++) {
          rect(tx + 3 + d * 11, y + 2, 9, 5, "#353b4a");
          rect(tx + 5 + d * 11, y + 3, 5, 1, [C.blue, C.green, C.yellow, C.purple][(d + f) % 4] ?? C.blue);
          rect(tx + 6 + d * 11, y + 5, 3, 1, C.faint);
        }
        at(`f${String(f)}`, k >= 1, () => {
          addShake(0.08);
          burst(tx + tw / 2, ty + fh, 8, ["#4a5164", C.faint], [20, 60]);
        });
      }
      const top = base - floors * fh;
      if (tt > 3.4) {
        const k = eo(seg(tt, 3.4, 3.9)), ah = Math.round(18 * k);
        rect(tx + tw / 2 - 1, top - ah, 3, ah, "#6b7180");
        disc(tx + tw / 2, top - ah - 2, 3, Math.sin(T * 10) > 0 ? C.red : C.redSoft);
      }
      if (tt > 3.9) {
        const on = seg(tt, 3.9, 4.1), bx = tx + tw / 2, by = top - 20;
        cone(bx - 2, bx + 2, by, bx - 30, bx + 30, -10, `rgba(255,255,255,${(0.12 * on).toFixed(2)})`);
        for (let i = 0; i < 2; i++) {
          const a = Math.sin(T * 1.2 + i * 2.2) * 0.7;
          cone(bx - 1, bx + 1, by, bx + Math.sin(a) * 260 - 14, bx + Math.sin(a) * 260 + 14, by - Math.cos(a) * 160, "rgba(245,192,74,.07)");
        }
        at("beam", true, () => {
          addShake(0.25);
          burst(bx, by, 50, [C.yellow, C.text, C.red], [50, 160]);
        });
      }
      if (tt > 4.3) {
        const k = backOut(seg(tt, 4.3, 4.7)), sw = Math.round(66 * k);
        if (sw > 4) {
          panel(tx + tw + 8, top + 6, sw, 24, "#14110a", C.yellow);
          if (k > 0.9) {
            const flick = Math.sin(T * 13) > -0.8;
            text(grouped(value), tx + tw + 8 + sw / 2, top + 9, flick ? C.yellow : C.yellowDim, 2, "c");
            text("FRAGMENTS", tx + tw + 8 + sw / 2, top + 22, C.text, 1, "c");
          }
        }
      }
      if (tt > 5) text(typed(caption, (tt - 5) * 30), 128, 140, C.soft, 1, "c");
      plainHead(70, 114, 1, tt > 3.9 ? "wide" : "curious");
      fadeOut(tt, D);
    },
  };
}

/* ---------- the constellation: the people become stars that write the number ---------- */
function digitCells(str: string, sc: number): { cells: [number, number][]; w: number } {
  const cells: [number, number][] = [];
  let ox = 0;
  for (const ch of str) {
    const rows = glyphRows(ch);
    rows.forEach((r, y) => {
      for (let x = 0; x < r.length; x++) if (r[x] === "#") cells.push([ox + x * sc, y * sc]);
    });
    ox += ((rows[0]?.length ?? 3) + 1) * sc;
  }
  return { cells, w: ox - sc };
}
const FIREWORKS = [[C.blue, C.text], [C.purple, "#ff8ab0"], [C.yellow, C.text], [C.green, C.blue]] as const;

function constellation(value: number, member: string): Scene {
  const D = 8, at = once();
  const str = String(value);
  const sc = Math.min(9, Math.floor(220 / (str.length * 4)));
  const { cells, w } = digitCells(str, sc);
  const r = srand(value);
  const pts = cells.map(([x, y]) => ({ tx: 128 - w / 2 + x + 4, ty: 22 + y + 4, a: r() * TAU, d: 30 + r() * 70, sp: 0.2 + r() * 0.4 }));
  const prev: ([number, number] | undefined)[] = [];
  const lastStar = `LA DERNIÈRE ÉTOILE : ${clean(member, 16)}`;
  let fw = -1;
  return {
    dur: D,
    draw(tt) {
      const k = eio(seg(tt, 1.2, 2.4)), out = eio(seg(tt, 6.6, 7.4));
      rect(0, 0, W, H, "#05050c");
      const hue = [["#140a2a", "#0a1a2a"], ["#1a0a1e", "#0a1424"]][Math.floor(tt / 4) % 2] ?? ["#140a2a", "#0a1a2a"];
      g.globalAlpha = 0.55;
      disc(Math.round(70 + Math.sin(T * 0.3) * 20), 50, 60, hue[0] ?? C.bg);
      disc(Math.round(190 + Math.cos(T * 0.25) * 20), 100, 70, hue[1] ?? C.bg);
      g.globalAlpha = 1;
      if (tt < 1.4) {
        const warp = 1 - seg(tt, 0.9, 1.4);
        for (let i = 0; i < 70; i++) {
          const a = i * 2.39, d = (T * 120 + i * 37) % 160;
          line(128 + Math.cos(a) * d, 75 + Math.sin(a) * d * 0.6, 128 + Math.cos(a) * (d + 14 * warp), 75 + Math.sin(a) * (d + 14 * warp) * 0.6, i % 5 ? "#5a6a9a" : C.text);
        }
      } else stars(H, C.faint, C.edge, 1);
      if (tt > 2.4 && tt < 6.6) rays(128, 75, 20, `rgba(124,196,255,${(0.06 + 0.04 * Math.sin(T * 4)).toFixed(2)})`, T * 0.5);
      pts.forEach((p, i) => {
        const a = p.a + T * p.sp * 0.6, ox = 128 + Math.cos(a) * p.d * 1.5, oy = 75 + Math.sin(a) * p.d * 0.6;
        const x = lerp(lerp(ox, p.tx, k), 128 + Math.cos(a * 3) * 120, out), y = lerp(lerp(oy, p.ty, k), 75 + Math.sin(a * 3) * 70, out);
        const pv = prev[i];
        if (pv && ((k > 0 && k < 1) || out > 0)) {
          line(pv[0], pv[1], x, y, i % 3 ? C.blue : C.purple);
          line((pv[0] + x) / 2, (pv[1] + y) / 2, x, y, C.text);
        }
        prev[i] = [x, y];
        const q2 = pts[i - 1];
        if (k >= 1 && out === 0 && q2 && Math.abs(q2.tx - p.tx) + Math.abs(q2.ty - p.ty) <= sc + 1) {
          const mx = (q2.tx + p.tx) / 2 + rnd(-2, 2), my = (q2.ty + p.ty) / 2 + rnd(-2, 2);
          line(q2.tx, q2.ty, mx, my, Math.random() < 0.5 ? C.blue : C.text);
          line(mx, my, p.tx, p.ty, Math.random() < 0.5 ? C.blue : C.text);
        }
        const isLast = i === pts.length - 1, sz = isLast && tt > 2.4 && tt < 3.2 ? 5 : 3;
        rect(Math.round(x) - (sz >> 1), Math.round(y) - (sz >> 1), sz, sz, isLast ? C.yellow : Math.sin(T * 5 + i) > 0.2 ? C.text : C.blue);
      });
      at("nova", tt >= 2.4, () => {
        addShake(0.4);
        burst(128, 60, 120, [C.blue, C.purple, C.text, C.yellow, "#ff8ab0"], [60, 220]);
      });
      if (tt > 2.4 && tt < 2.7) {
        g.globalAlpha = q(1 - seg(tt, 2.4, 2.7));
        rect(0, 0, W, H, "#ffffff");
        g.globalAlpha = 1;
        ring(128, 60, seg(tt, 2.4, 3.2) * 200, C.text);
      }
      const n = Math.floor((tt - 3) / 0.35);
      if (tt > 3 && tt < 6.2 && n !== fw) {
        fw = n;
        burst(rnd(20, 236), rnd(10, 60), 36, pick(FIREWORKS), [25, 90], { ay: 30, drag: 0.9, life: 1.4 });
      }
      if (tt > 2.6 && tt < 6.6) {
        const col = [C.blue, C.purple, "#ff8ab0", C.yellow, C.green][Math.floor(T * 8) % 5] ?? C.blue;
        otext(`${grouped(value)} RELATIONS`, 128, 108, col, "#000", 2, "c");
        if (tt > 3.2) text(typed(lastStar, (tt - 3.2) * 30), 128, 130, C.text, 1, "c");
      }
      if (k < 0.2) plainHead(120, 67, 1, "wide");
      fadeOut(tt, D);
    },
  };
}

/* ---------- the tool wall: the new skill flies into its outline ---------- */
const TOOLS = [
  mapCanvas(["..##....", ".#..#...", ".#..#...", "..##....", "...#....", "....#...", ".....#..", "......##"], { ".": null, "#": "#c9ced8" }),
  mapCanvas(["######..", "######..", "..##....", "..##....", "..##....", "..##....", "..##....", "..##...."], { ".": null, "#": "#c9a45c" }),
  mapCanvas(["...##...", "...##...", "...##...", "...##...", "..####..", "..#..#..", "..####..", "..####.."], { ".": null, "#": "#7cc4ff" }),
  mapCanvas([".#.##.#.", "########", ".##..##.", "##....##", "##....##", ".##..##.", "########", ".#.##.#."], { ".": null, "#": "#f5c04a" }),
];

function workbench(value: number, name: string, author: string | null): Scene {
  const D = 7, at = once();
  const slots = Math.max(1, Math.min(15, value));
  const lastLine = `LE DERNIER : /${clean(name, 16)}${author ? `, PAR ${clean(author, 12)}` : ""}`;
  return {
    dur: D,
    draw(tt) {
      rect(0, 0, W, H, "#140f0a");
      rect(20, 10, 216, 96, "#2a1f14");
      for (let y = 14; y < 104; y += 6) for (let x = 24; x < 234; x += 6) rect(x, y, 1, 1, "#3d2e1e");
      const on = tt > 2.2;
      rect(20, 6, 216, 3, on ? (Math.sin(T * 20) > -0.5 ? C.yellow : C.yellowDim) : "#3a2e18");
      for (let i = 0; i < slots; i++) {
        const x = 32 + (i % 5) * 40, y = 18 + Math.floor(i / 5) * 28, tool = TOOLS[i % 4];
        if (!tool) continue;
        if (i === slots - 1) {
          frame1(x - 2, y - 2, 20, 20, on ? C.yellow : "#5a4518");
          const k = eo(seg(tt, 0.8, 1.9)), fx = lerp(-30, x, k), fy = lerp(150, y, k);
          g.save();
          g.translate(fx + 8, fy + 8);
          g.rotate((1 - k) * 9);
          g.drawImage(tool, -8, -8, 16, 16);
          g.restore();
          at("snap", k >= 1, () => {
            addShake(0.2);
            burst(x + 8, y + 8, 30, [C.yellow, C.text], [30, 110]);
          });
        } else {
          g.drawImage(tool, x, y, 16, 16);
          if (on) rect(x, y + 18, 16, 1, "#5a4518");
        }
      }
      if (tt > 2.4) {
        const k = backOut(seg(tt, 2.4, 2.9)), y = Math.round(lerp(-34, 43, k)), sw = Math.round(Math.sin(T * 3) * (1 - seg(tt, 2.9, 4)) * 3);
        line(72, 6, 60 + sw, y, "#8a90a0", 2);
        line(184, 6, 196 + sw, y, "#8a90a0", 2);
        g.globalAlpha = 0.55;
        rect(20, 10, 216, 96, "#0a0806");
        g.globalAlpha = 1;
        panel(58 + sw, y, 140, 30, "#c9a45c", null);
        frame1(58 + sw, y, 140, 30, "#7a5a2a");
        rect(62 + sw, y + 3, 132, 1, "#e0bd72");
        text(`${grouped(value)} SKILLS`, 128 + sw, y + 8, "#2a1f14", 3, "c");
      }
      if (tt > 3.2) text(typed(lastLine, (tt - 3.2) * 30), 128, 124, C.soft, 1, "c");
      plainHead(226, 118, 1, tt > 2 ? "amused" : "focus");
      fadeOut(tt, D);
    },
  };
}

/* ---------- the bubbles: a day's replies fill the screen and merge into one ---------- */
const BUB = (() => {
  const r = srand(100);
  const cols = [C.soft, C.blue, C.green, C.yellow, C.purple];
  return Array.from({ length: 100 }, () => ({ x: 8 + r() * 230, y: 8 + r() * 120, w: 12 + Math.floor(r() * 12), c: cols[Math.floor(r() * 5)] ?? C.soft }));
})();

function bubbles(value: number): Scene {
  const D = 7;
  return {
    dur: D,
    draw(tt) {
      const share = eio(seg(tt, 0.2, 2.4)), n = Math.min(100, Math.floor(share * 100)), m = eio(seg(tt, 2.6, 3.3));
      rect(0, 0, W, H, "#0a0a10");
      for (let i = 0; i < n && m < 1; i++) {
        const b = BUB[i];
        if (!b) continue;
        const x = Math.round(lerp(b.x, 128 - b.w / 2, m)), y = Math.round(lerp(b.y, 60, m));
        panel(x, y, b.w, 8, "#16161e", b.c);
        rect(x + 2, y + 8, 2, 2, b.c);
        for (let d = 0; d < 3; d++) rect(x + 3 + d * 3, y + 3, 1, 1, b.c);
      }
      if (m < 1) otext(String(Math.floor(share * value)), 128, 60, C.text, "#000", 4, "c");
      else {
        const k = backOut(seg(tt, 3.3, 3.7)), w = Math.round(176 * k), h = Math.round(52 * k), by = 75 - h / 2;
        if (w > 4) {
          panel(128 - w / 2, by, w, h, "#16161e", C.text);
          rect(124, by + h, 8, 4, C.text);
          rect(126, by + h + 4, 4, 3, C.text);
        }
        if (k > 0.9) {
          text(`${grouped(value)} RÉPONSES`, 128, by + 15, C.text, 2, "c");
          text("AUJOURD'HUI. MERCI DE ME PARLER.", 128, by + 33, C.soft, 1, "c");
        }
      }
      plainHead(12, 116, 2, tt > 3.3 ? "amused" : "wide");
      fadeOut(tt, D);
    },
  };
}

/* ---------- the medal: struck with the version's name, every tenth ---------- */
function medal(cx: number, cy: number, r: number, sx: number, front: boolean, name: string, num: string, reveal: number): void {
  const w = Math.max(1, Math.round(r * Math.abs(sx)));
  for (let y = -r; y <= r; y++) {
    const hw = Math.round((Math.sqrt(r * r - y * y) * w) / r);
    rect(cx - hw, cy + y, hw * 2 + 1, 1, y < -r * 0.3 ? "#ffe08a" : y < r * 0.4 ? "#f5c04a" : "#c9962e");
  }
  for (let y = -r + 3; y <= r - 3; y++) {
    const rr = r - 3, hw = Math.round((Math.sqrt(rr * rr - y * y) * w) / r);
    rect(cx - hw, cy + y, 1, 1, "#9a7020");
    rect(cx + hw, cy + y, 1, 1, "#9a7020");
  }
  if (Math.abs(sx) < 0.55) return;
  if (front) {
    text(num, cx, cy - 8, "#6b4a10", 3, "c");
    text(typed(name, reveal * name.length), cx, cy + 10, "#6b4a10", 1, "c");
  } else plainHead(cx - 12, cy - 12, 1.5, "neutral", "#9a7020", "#9a7020");
}

function medalScene(value: number, label: string, at: string): Scene {
  const D = 8, hit = 1.1, once1 = once();
  const name = clean(label, 10);
  const title = `${String(value)}E VERSION DU NOYAU`;
  const d = new Date(at);
  const when = `${name} · LE ${two(d.getDate())}/${two(d.getMonth() + 1)} À ${two(d.getHours())}:${two(d.getMinutes())}`;
  return {
    dur: D,
    draw(tt) {
      rect(0, 0, W, H, "#0c0a08");
      rays(128, 64, 16, "#17130b", T * 0.3);
      const dy = tt < hit ? lerp(-60, 18, Math.pow(seg(tt, 0.4, hit), 3)) : lerp(18, -60, eo(seg(tt, hit + 0.15, hit + 0.7)));
      rect(98, Math.round(dy) - 40, 60, 40, "#3a3f4c");
      rect(104, Math.round(dy), 48, 6, "#5b6272");
      rect(124, Math.round(dy) - 60, 8, 20, "#2a2e38");
      once1("hit", tt >= hit, () => {
        addShake(0.3);
        burst(128, 64, 50, ["#ffe08a", "#ffffff", "#f5c04a"], [50, 170]);
      });
      const spin = tt > 2.4 && tt < 5.4 ? Math.cos(((tt - 2.4) * Math.PI * 2) / 1.5) : 1;
      const lift = eo(seg(tt, hit + 0.5, 2.2)) * 6;
      medal(128, Math.round(64 - lift + Math.sin(T * 2) * (tt > 2.2 ? 1.5 : 0)), 26, spin, spin >= 0, name, String(value), seg(tt, hit + 0.2, hit + 1));
      if (tt > 2) {
        const n = Math.floor((tt - 2) * 22);
        let x = 128 - textW(title) / 2;
        for (let i = 0; i < Math.min(n, title.length); i++) {
          const ch = title[i] ?? "", kk = eo(seg(tt, 2 + i / 22, 2 + i / 22 + 0.15));
          text(ch, x, 104 - Math.round((1 - kk) * 4), C.yellow);
          x += textW(ch) + 1;
        }
      }
      if (tt > 3.2) text(when, 128, 118, C.faint, 1, "c");
      fadeOut(tt, D);
    },
  };
}

/* ---------- the cake: its age, under bunting ---------- */
const PARTY = [C.red, C.yellow, C.blue, C.green, C.purple];
/** `fade` off when it loops, as the birthday screen does all day. */
export function cake(title: string, fade = true): Scene {
  const D = 7, cx = 160, at = once();
  return {
    dur: D,
    draw(tt) {
      rect(0, 0, W, H, "#120a14");
      for (let x = 0; x < W; x++) rect(x, 3 + Math.round(Math.sin((x / W) * Math.PI) * 6), 1, 1, C.faint);
      for (let i = 0; i < 16; i++) {
        const x = i * 16 + 2, sag = Math.round(Math.sin(((x + 6) / W) * Math.PI) * 6), c = PARTY[i % 5] ?? C.red;
        for (let k = 0; k < 6; k++) rect(x + k, 4 + sag + k, 12 - k * 2, 1, c);
      }
      rect(0, 120, W, 30, "#2a1a22");
      rect(0, 120, W, 2, "#3d2430");
      rect(cx - 40, 96, 80, 24, "#ff8a95");
      rect(cx - 40, 96, 80, 3, "#ffd6da");
      for (let i = 0; i < 8; i++) rect(cx - 38 + i * 10, 99, 4, 2 + (i % 3), "#ffd6da");
      rect(cx - 30, 78, 60, 18, C.purple);
      rect(cx - 30, 78, 60, 3, "#e9dcff");
      for (let i = 0; i < 6; i++) rect(cx - 28 + i * 10, 81, 4, 2 + (i % 2), "#e9dcff");
      for (let i = 0; i < 8; i++) rect(cx - 36 + i * 10, 108, 3, 3, [C.yellow, C.blue, C.green][i % 3] ?? C.yellow);
      const blown = tt > 4;
      for (let i = 0; i < 3; i++) {
        const x = cx - 15 + i * 14;
        rect(x, 66, 3, 12, [C.blue, C.yellow, C.green][i] ?? C.blue);
        rect(x, 66, 3, 1, "#ffffff");
        if (!blown) {
          const f = Math.floor(T * 10 + i) % 3;
          rect(x + (f === 1 ? 1 : 0), 61, 2, 3, C.yellow);
          rect(x + 1, 60 - (f === 2 ? 1 : 0), 1, 2, "#ffffff");
          rect(x, 63, 3, 1, C.red);
        } else if (Math.random() < 0.3) spawn({ x: x + 1, y: 62, vx: rnd(-4, 4), vy: -12, life: 1.4, c: "#6b6b78" });
      }
      otext(title, cx, 30, "#ffffff", C.purpleDim, 3, "c");
      const hx = 22, hy = 70;
      plainHead(hx, hy, 3, blown ? "amused" : tt > 3.4 ? "closed" : "wide");
      // His party hat.
      for (let k = 0; k < 12; k++) rect(hx + 24 - Math.floor(k / 2), hy - 14 + k, Math.floor(k / 2) * 2 + 1, 1, k % 4 < 2 ? C.red : C.yellow);
      rect(hx + 23, hy - 17, 3, 3, "#ffffff");
      if (tt > 3.4 && tt < 4) for (let k = 0; k < 3; k++) spawn({ x: hx + 50, y: hy + 24 + rnd(-3, 3), vx: 140, vy: rnd(-10, 10), life: 0.5, c: "#a6c8ff" });
      if (blown) {
        at("party", true, () => {
          burst(cx, 50, 60, PARTY, [40, 150], { ay: 50, s: 2 });
        });
        if (Math.random() < 0.4) spawn({ x: rnd(0, W), y: -2, vx: rnd(-8, 8), vy: rnd(20, 40), life: 4, c: pick(PARTY), s: 2 });
        text("JOYEUX ANNIVERSAIRE", cx, 136, C.redInk, 1, "c");
      }
      if (fade) fadeOut(tt, D);
    },
  };
}

/* ---------- when a milestone is reached ---------- */
export type MilestoneKey = Extract<EffectName, "puzzle" | "tower" | "constellation" | "workbench" | "bubbles" | "medal" | "cake">;
export const MILESTONE_KEYS: readonly MilestoneKey[] = ["puzzle", "tower", "constellation", "workbench", "bubbles", "medal", "cake"];
export const isMilestone = (key: string): key is MilestoneKey => (MILESTONE_KEYS as readonly string[]).includes(key);

export interface Reached {
  scene: Scene;
  key: MilestoneKey;
}

/** The counts the screen last knew, to see a threshold crossed. */
type Count = "fragments" | "relations" | "skills" | "replies" | "versions";
const known: Record<Count, number | null> = { fragments: null, relations: null, skills: null, replies: null, versions: null };

/** The snapshot's numbers are the new starting point. */
export function knowCounts(c: { fragments: number; relations: number; skills: number; repliesToday: number; coreVersions?: number }): void {
  known.fragments = c.fragments;
  known.relations = c.relations;
  known.skills = c.skills;
  known.replies = c.repliesToday;
  if (c.coreVersions !== undefined) known.versions = c.coreVersions;
}

const stepOf = (key: string, fallback: number) => Math.max(1, state.milestones[key] ?? fallback);

/** The milestone an event reaches, if any; it also moves the counts on. */
export function milestoneOf(ev: ScreenEvent): Reached | null {
  if (!("total" in ev) || ev.total === undefined) return null;
  const now = ev.total;
  const bump = (what: Count) => {
    const before = known[what];
    known[what] = now;
    return before;
  };
  switch (ev.kind) {
    case "fragment": {
      const before = bump("fragments");
      const big = crossed(before, now, stepOf("bigFacts", 100));
      if (big !== null) return { scene: tower(big, stepOf("bigFacts", 100)), key: "tower" };
      const small = crossed(before, now, stepOf("facts", 50));
      return small === null ? null : { scene: puzzle(small, ev.member), key: "puzzle" };
    }
    case "relation": {
      const at = crossed(bump("relations"), now, stepOf("relations", 10));
      return at === null ? null : { scene: constellation(at, ev.member), key: "constellation" };
    }
    case "skill": {
      const at = crossed(bump("skills"), now, stepOf("skills", 5));
      return at === null ? null : { scene: workbench(at, ev.name, ev.author), key: "workbench" };
    }
    case "reply": {
      // Once a day: when the day's replies pass the threshold, not each multiple.
      const before = bump("replies");
      const step = stepOf("replies", 100);
      return before !== null && before < step && now >= step ? { scene: bubbles(step), key: "bubbles" } : null;
    }
    case "release": {
      if (ev.target !== "core") return null;
      const at = crossed(bump("versions"), now, stepOf("versions", 10));
      return at === null ? null : { scene: medalScene(at, ev.label, ev.at), key: "medal" };
    }
    default:
      return null;
  }
}

/** For Admin's « Tester »: each milestone with made-up numbers. */
export function sampleMilestone(key: MilestoneKey): Scene {
  switch (key) {
    case "puzzle": return puzzle(1350, "Mira");
    case "tower": return tower(1400, 100);
    case "constellation": return constellation(40, "June");
    case "workbench": return workbench(15, "météo", "Kael");
    case "bubbles": return bubbles(100);
    case "medal": return medalScene(10, "Novahe", new Date().toISOString());
    case "cake": return cake("100 JOURS");
  }
}
