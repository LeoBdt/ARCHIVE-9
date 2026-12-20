import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { RoyaumeChannel, RoyaumePerson } from "../../api.ts";
import { avatarColor, avatarUrl, initials } from "../../format.ts";
import { fr, hhmm, isToday, names } from "./util.ts";
import { dm } from "../dossier/util.tsx";

// The kingdom, drawn like the approved mockup (v6e): one building per public channel around the castle.

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) {
    h ^= c.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
const rng = (seed: number) => {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

const NIGHT = { sky: "#0b0b18", sky2: "#11112a", mount: "#161a2c", snow: "#2e3450", hill: "#121626", pine: "#0c1712", grass: "#13201a", grassTop: "#24402e", stone: "#34343f", keep: "#3a3a46", tower: "#2e2e3a", plaster: "#3a3340", timber: "#241c22", roofH: "#6b2a2a", roofH2: "#5a2222", roofT: "#3d2a4f", roofT2: "#33233f", win: "#121217", lit: "#f5a83a", wall: "#26262f", gate: "#0b0b10", awning: "#2e2a24", water: "#0f1830", water2: "#3a4c80", plank: "#3d2a1a", path: "#2b2a30", path2: "#222128" };
const DAYP: typeof NIGHT = { sky: "#7fb6e6", sky2: "#a9d0f0", mount: "#8796b0", snow: "#f3f0e7", hill: "#5b8f63", pine: "#2f5a37", grass: "#3f7a46", grassTop: "#5d9a5a", stone: "#6b6b78", keep: "#77778a", tower: "#5b5670", plaster: "#c9b89a", timber: "#5a3a1e", roofH: "#8a2a33", roofH2: "#74222b", roofT: "#4b3a72", roofT2: "#3f3062", win: "#2a3340", lit: "#ffe08a", wall: "#58586a", gate: "#1a1a20", awning: "#2e2a24", water: "#3d6f9e", water2: "#8fc0e8", plank: "#7a5a32", path: "#9d9583", path2: "#8a826f" };

// ARCHIVE-9's sprite, as in the mockup.
const SMAP = ["................", ".......rr.......", ".......ww.......", "...wwwwwwwwww...", "..wkkkkkkkkkkw..", "..wkVVVVVVVVkw..", "..wkVEEVVEEVkw..", "..wkVVVVVVVVkw..", "..wkkkkkkkkkkw..", "..wkgkgkgkgkkw..", "..wkkkkkkkkkkw..", "...wwwwwwwwww...", "................", ".....dddddd.....", "......dddd......", "................"];
const SCOL: Record<string, string> = { r: "#ff4757", w: "#e9e9ee", k: "#2b2b35", V: "#16161c", E: "#ff4757", g: "#6b6b78", d: "#5c1420" };

const G = 380;
const S4 = 4;
const H = G + 100;
/** The status bubble wraps past this many characters, so a long line stays whole but readable. */
const BUBBLE_CHARS = 46;

type Kind = "tower" | "house" | "stall";
const kindOf = (c: RoyaumeChannel): Kind => {
  const cat = c.category?.trim().toUpperCase() ?? null;
  return cat === "AGENTS" ? "tower" : cat === null || cat === "" ? "stall" : "house";
};
const wOf = (c: RoyaumeChannel) => 44 + Math.round(Math.log10(c.n + 1) * 2.5) * 4;
export const busy = (c: RoyaumeChannel) => c.lastHour > 0 && c.lastHour > c.usual;

/** The emoji a channel's name starts with, for its banner; none means a plain banner. */
function emojiOf(name: string): string | null {
  const first = new Intl.Segmenter("fr", { granularity: "grapheme" }).segment(name)[Symbol.iterator]().next().value?.segment ?? "";
  return /\p{Extended_Pictographic}/u.test(first) ? first : null;
}

function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function Face({ p, x, y, size }: { p: RoyaumePerson; x: number; y: number; size: number }) {
  const [broken, setBroken] = useState(false);
  const url = avatarUrl(p.id, p.avatar, 16);
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <rect width={size} height={size} fill={avatarColor(p.id)} />
      <text x={size / 2} y={size * 0.72} textAnchor="middle" fontSize={size * 0.55} fill="#f3f0e7" fontFamily="Silkscreen, monospace">
        {initials(p.name).slice(0, 1)}
      </text>
      {url && !broken && (
        <image
          href={url}
          width={size}
          height={size}
          style={{ imageRendering: "pixelated" }}
          onError={() => {
            setBroken(true);
          }}
        />
      )}
    </g>
  );
}

export interface SceneProps {
  channels: RoyaumeChannel[];
  privateChannels: number;
  status: string | null;
  day: boolean;
  selected: string | null;
  castleTip: string;
  onPick: (id: string) => void;
}

export function Scene({ channels, privateChannels, status, day, selected, castleTip, onPick }: SceneProps) {
  const box = useRef<HTMLDivElement>(null);
  const P = day ? DAYP : NIGHT;
  const order: RoyaumeChannel[] = [];
  [...channels].sort((a, b) => b.n - a.n).forEach((c, i) => (i % 2 ? order.push(c) : order.unshift(c)));
  const left = order.slice(0, Math.ceil(order.length / 2));
  const right = order.slice(Math.ceil(order.length / 2));
  const cw = 240;
  const cx = 50 + left.reduce((t, c) => t + wOf(c) + 12, 0) + 10;
  const lines = status ? wrap(status, BUBBLE_CHARS) : [];
  const seg = new Intl.Segmenter("fr", { granularity: "grapheme" });
  const bw = Math.round(Math.max(...lines.map((l) => Array.from(seg.segment(l)).length), 0) * 7.9) + 24;
  const bx = cx + 160;
  const end = cx + cw + 22 + right.reduce((t, c) => t + wOf(c) + 12, 0);
  const W = Math.max(end + 24 + privateChannels * 44 + 60, status ? bx + bw + 24 : 0);

  // Centre the castle when the scene is wider than the screen (phones).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = ((cx + cw / 2) / W) * el.scrollWidth - el.clientWidth / 2;
  }, [cx, W]);

  const r = rng(9);
  const out: ReactNode[] = [];
  let key = 0;
  const R = (x: number, y: number, w: number, h: number, fill: string, extra: Record<string, unknown> = {}) => <rect key={key++} x={x} y={y} width={w} height={h} fill={fill} {...extra} />;
  const delay = (s: number) => ({ style: { animationDelay: `${s.toFixed(1)}s` } });

  out.push(R(0, 0, W, G, P.sky), R(0, G - 180, W, 180, P.sky2));
  if (day) {
    out.push(
      <g key={key++} fill="#f5d76e">
        <rect x={W - 150} y="30" width="28" height="44" />
        <rect x={W - 158} y="38" width="44" height="28" />
      </g>,
    );
    for (const [x, y] of [[120, 50], [520, 80], [900, 40], [1350, 70]] as const) {
      if (x > W - 100) continue;
      out.push(
        <g key={key++} className="r-cloud" fill="#f3f0e7">
          <rect x={x} y={y} width="80" height="16" />
          <rect x={x + 16} y={y - 10} width="40" height="12" />
        </g>,
      );
    }
    ([[300, 110], [330, 124], [1100, 96]] as const).forEach(([x, y], i) => {
      out.push(
        <g key={key++} className="r-bird" fill="#1a1a20" {...delay(i * 1.3)}>
          <rect x={x} y={y} width="4" height="2" />
          <rect x={x + 4} y={y + 2} width="4" height="2" />
          <rect x={x + 8} y={y} width="4" height="2" />
        </g>,
      );
    });
  } else {
    for (let i = 0; i < 120; i++) {
      const x = Math.floor(r() * W);
      const y = Math.floor(r() * 200);
      const op = (0.3 + r() * 0.6).toFixed(2);
      out.push(R(x, y, 2, 2, "#e9e9ee", { opacity: op, className: i % 5 ? undefined : "r-tw", ...delay(r() * 3) }));
    }
    out.push(R(260, 40, 20, 2, "#f3f0e7", { className: "r-shoot" }));
    out.push(
      <g key={key++} fill="#e9e4d6">
        <rect x={W - 150} y="36" width="24" height="40" />
        <rect x={W - 158} y="44" width="40" height="24" />
      </g>,
      R(W - 142, 48, 6, 6, "#bdb6a3"),
      R(W - 134, 60, 8, 6, "#bdb6a3"),
    );
  }
  // Mountains far away, snow on top, then the hills with their pines.
  for (let m = -60, j = 0; m < W; m += 330, j++) {
    const mw = 420;
    const rows = 18 + (j % 3) * 4;
    for (let i = 0; i < rows; i++) {
      const ww = Math.round((mw * (1 - i / rows)) / 8) * 8;
      out.push(R(m + (mw - ww) / 2, G - 40 - (i + 1) * 8, ww, 8, i >= rows - 4 ? P.snow : P.mount));
    }
  }
  for (let x = 0; x < W; x += 40) {
    const h = 40 + Math.round(Math.abs(Math.sin(x / 260)) * 70);
    out.push(R(x, G - h, 40, h, P.hill));
    if (r() < 0.5) {
      const tx = x + Math.floor(r() * 24);
      const ty = G - h;
      out.push(
        <g key={key++} fill={P.pine}>
          <rect x={tx + 6} y={ty - 20} width="4" height="6" />
          <rect x={tx + 3} y={ty - 14} width="10" height="6" />
          <rect x={tx} y={ty - 8} width="16" height="8" />
        </g>,
      );
    }
  }
  out.push(R(0, G, W, H - G, P.grass), R(0, G, W, 4, P.grassTop));

  const roof = (x: number, y: number, w: number, col: string, col2: string): [ReactNode[], number] => {
    const g: ReactNode[] = [];
    for (let i = 0; i * 2 * S4 < w; i++) g.push(R(x + i * S4, y - (i + 1) * S4, w - 2 * i * S4, S4, i % 2 ? col2 : col));
    return [g, y - Math.ceil(w / (2 * S4)) * S4];
  };
  const crenel = (x: number, y: number, w: number, col: string) => {
    const g: ReactNode[] = [];
    for (let k = 0; k < w; k += 12) g.push(R(x + k, y - 8, 7, 8, col));
    return g;
  };
  const flag = (x: number, y: number, emo: string | null, col = "#5c1420") => [
    R(x, y - 30, 2, 30, "#8d8d98"),
    <g key={key++} className="r-flagc">
      <rect x={x + 2} y={y - 30} width="26" height="18" fill={col} />
      {emo && (
        <text x={x + 15} y={y - 16} textAnchor="middle" fontSize="13">
          {emo}
        </text>
      )}
    </g>,
  ];
  const win = (x: number, y: number, on: boolean, i: number) => R(x, y, 8, 12, on ? P.lit : P.win, on ? { className: day ? undefined : "r-lit", ...delay((i % 7) * 0.4) } : {});
  const robot = (x: number, y: number) => (
    <g key={key++}>
      <g fill="#8d8d98">
        <rect x={x + 2} y={y} width="10" height="8" />
        <rect x={x} y={y + 9} width="14" height="7" />
        <rect x={x + 6} y={y - 3} width="2" height="3" />
      </g>
      <rect x={x + 4} y={y + 3} width="6" height="2" fill="#ff4757" />
    </g>
  );

  let x = 50;
  const building = (c: RoyaumeChannel) => {
    const w = wOf(c);
    const h = Math.round(40 + Math.log10(c.n + 1) * 52);
    const y = G - h;
    const hot = busy(c);
    const kind = kindOf(c);
    const g: ReactNode[] = [];
    let top: number;
    if (kind === "tower") {
      g.push(R(x, y, w, h, P.tower, { className: "r-wall" }));
      for (let k = y + 57; k < G - 30; k += 22) g.push(R(x, k, w, 2, "rgba(0,0,0,.2)"));
      g.push(R(x - 4, y + 30, w + 8, 4, P.stone));
      const [rf, t] = roof(x - 6, y, w + 12, P.roofT, P.roofT2);
      g.push(...rf);
      top = t;
      if (hot) g.push(R(x + w / 2 - 6, y - 12, 12, 8, "#c4a0ff", { className: "r-orb" }));
    } else if (kind === "house") {
      // The chimney on the side opposite the flag.
      const chx = x + 8;
      g.push(R(chx, y - 34, 8, 34, P.stone), R(chx - 2, y - 36, 12, 3, P.stone));
      if (hot) for (let i = 0; i < 3; i++) g.push(R(chx, y - 46, 8, 8, "#9d9aa6", { className: "r-puff", ...delay(i * 0.8) }));
      g.push(R(x, y, w, h, P.plaster, { className: "r-wall" }));
      // Timber frame in the gaps between windows (columns every 16 px from x + 8, rows every 22 px from y + 12).
      const nc = Math.max(1, Math.floor((w - 12) / 16));
      const mid = Math.floor(nc / 2) - 1;
      g.push(R(x, y, 4, h, P.timber), R(x + w - 4, y, 4, h, P.timber));
      if (nc >= 3) g.push(R(x + 18 + mid * 16, y, 4, h, P.timber));
      for (let k = y + 27; k < G - 30; k += 22) g.push(R(x, k, w, 4, P.timber));
      const [rf, t] = roof(x - 8, y, w + 16, P.roofH, P.roofH2);
      g.push(...rf);
      top = t;
    } else {
      g.push(R(x, G - 46, w, 46, P.awning, { className: "r-wall" }));
      for (let k = 0; k < w; k += 12) g.push(R(x + k, G - 58, 6, 12, "#b3202f"), R(x + k + 6, G - 58, 6, 12, "#e9e4d6"));
      top = G - 58;
    }
    const cols = Math.max(1, Math.floor((w - 12) / 16));
    const rows = kind === "stall" ? 1 : Math.max(1, Math.floor((h - 40) / 22));
    const wy = kind === "stall" ? G - 38 : y + (kind === "tower" ? 40 : 12);
    const cells = Array.from({ length: cols * rows }, (_, k) => k).filter((k) => wy + Math.floor(k / cols) * 22 < G - 30);
    const lit = Math.min(cells.length, Math.ceil(c.lastHour / 4));
    const rr = rng(hash(c.id));
    const on = new Set<number>();
    while (on.size < lit) on.add(cells[Math.floor(rr() * cells.length)] ?? 0);
    for (const k of cells) g.push(win(x + 8 + (k % cols) * 16, wy + Math.floor(k / cols) * 22, on.has(k), k));
    g.push(...flag(x + Math.round(w / 2) - 1, top, emojiOf(c.name)));
    // In front of the door: who wrote here lately, as many as fit.
    const fit = Math.max(1, Math.floor((w + 30) / 18));
    c.here.slice(0, fit).forEach((p, j) => {
      const px = x + Math.round(w / 2) - 24 + j * 18;
      g.push(
        <g key={key++} className="r-walker" {...delay(j * 0.3)}>
          {p.isBot ? robot(px, G + 32) : <Face p={p} x={px} y={G + 30} size={16} />}
        </g>,
      );
    });
    const who = names(c.here.map((p) => p.name));
    const tip = `${c.name} : ${fr(c.n)} messages, ${fr(c.lastHour)} dans la dernière heure${hot ? ", plus que d'habitude" : ""}${who ? `, ${who} y ${c.here.length > 1 ? "écrivent" : "écrit"}` : ""}`;
    const node = (
      <g
        key={c.id}
        className={`r-bld${selected === c.id ? " r-sel" : ""}`}
        data-tip={tip}
        role="button"
        tabIndex={0}
        aria-label={tip}
        onClick={() => {
          onPick(c.id);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPick(c.id);
          }
        }}
      >
        {g}
      </g>
    );
    x += w + 12;
    return node;
  };

  out.push(...left.map(building));
  // The castle: where I keep the archives of the kingdom.
  const k: ReactNode[] = [
    R(cx, G - 170, 50, 170, P.stone),
    R(cx + cw - 50, G - 170, 50, 170, P.stone),
    ...crenel(cx, G - 170, 50, P.stone),
    ...crenel(cx + cw - 50, G - 170, 50, P.stone),
    R(cx + 60, G - 240, 120, 240, P.keep),
    ...crenel(cx + 60, G - 240, 120, P.keep),
    R(cx + 40, G - 110, 160, 110, P.tower),
    ...crenel(cx + 40, G - 110, 160, P.tower),
  ];
  // Two long banners on the keep, with my visor on them.
  for (const bxx of [cx + 66, cx + 158]) {
    k.push(
      <g key={key++} className="r-hang">
        <rect x={bxx} y={G - 226} width="16" height="64" fill="#9e1726" />
        <rect x={bxx} y={G - 162} width="6" height="6" fill="#9e1726" />
        <rect x={bxx + 10} y={G - 162} width="6" height="6" fill="#9e1726" />
        <rect x={bxx + 3} y={G - 210} width="10" height="6" fill="#16161c" />
        <rect x={bxx + 4} y={G - 208} width="2" height="2" fill="#ff4757" />
        <rect x={bxx + 10} y={G - 208} width="2" height="2" fill="#ff4757" />
      </g>,
    );
  }
  k.push(R(cx + 98, G - 64, 44, 64, "#1a1014"), R(cx + 100, G - 60, 40, 60, P.gate));
  for (let i = 0; i < 4; i++) k.push(R(cx + 104 + i * 10, G - 60, 2, 34, "#5a5a66"));
  for (let i = 0; i < 3; i++) k.push(i === 1 ? R(cx + 112, G - 200, 10, 16, "#ff4757") : win(cx + 82 + i * 30, G - 200, true, i));
  k.push(win(cx + 20, G - 150, true, 3), win(cx + cw - 30, G - 150, true, 5));
  const sprite: ReactNode[] = [];
  SMAP.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row.charAt(i);
      if (ch !== ".") sprite.push(R(cx + 88 + i * 4, G - 318 + j * 4, 4, 4, SCOL[ch] ?? "#000", ch === "E" ? { className: "r-eye" } : {}));
    }
  });
  k.push(
    <g key={key++} className="r-sprite">
      {sprite}
    </g>,
    ...flag(cx + 172, G - 240, null, "#ff4757"),
  );
  // My status line, the same as on Discord, whole.
  if (lines.length) {
    const bh = 26 + (lines.length - 1) * 16;
    const by = G - 352 - (lines.length - 1) * 16;
    k.push(
      R(bx, by, bw, bh, "#f3f0e7"),
      R(bx, by - 2, bw, 2, "#1a1a20"),
      R(bx, by + bh, bw, 2, "#1a1a20"),
      R(bx - 2, by, 2, bh, "#1a1a20"),
      R(bx + bw, by, 2, bh, "#1a1a20"),
      R(bx - 6, by + bh, 8, 4, "#f3f0e7"),
      R(bx - 12, by + bh + 4, 8, 4, "#f3f0e7"),
      <text key={key++} x={bx + 11} y={by + 18} fontFamily="JetBrains Mono, monospace" fontSize="12.5" fill="#1a1a20">
        {lines.map((l, i) => (
          <tspan key={i} x={bx + 11} dy={i ? 16 : 0}>
            {l}
          </tspan>
        ))}
      </text>,
    );
  }
  out.push(
    <g key="castle" data-tip={castleTip}>
      {k}
    </g>,
  );
  const gateL = cx + 100;
  const gateR = cx + 140;
  x = cx + cw + 22;
  out.push(...right.map(building));
  // Ramparts in front, the moat, the drawbridge and the road; two torches at the gate.
  const wy = G - 22;
  out.push(R(30, wy, gateL - 30, 22, P.wall), ...crenel(30, wy, gateL - 30, P.wall), R(gateR, wy, end - gateR, 22, P.wall), ...crenel(gateR, wy, end - gateR, P.wall));
  out.push(R(30, G + 4, end - 30, 16, P.water));
  for (let i = 0; i < 26; i++) {
    const sx = 40 + Math.floor(r() * (end - 80));
    const sy = G + 8 + Math.floor(r() * 8);
    const sw = 8 + Math.floor(r() * 3) * 4;
    out.push(R(sx, sy, sw, 2, P.water2, { className: "r-shim", ...delay(r() * 3) }));
  }
  out.push(R(gateL - 4, G, 48, 22, P.plank));
  for (let i = 0; i < 5; i++) out.push(R(gateL - 4, G + 3 + i * 4, 48, 1, "rgba(0,0,0,.35)"));
  out.push(R(gateL - 4, G + 22, 48, H - G - 22, P.path));
  for (let i = 0, yy = G + 26; yy + 4 <= H; i++, yy += 8) for (let sx = gateL - 2 + (i % 2) * 6; sx + 8 <= gateL + 42; sx += 12) out.push(R(sx, yy, 8, 4, P.path2));
  for (const tx of [gateL - 12, gateR + 4]) {
    out.push(R(tx, wy - 2, 8, 14, "#5a3a1e"));
    if (!day) out.push(R(tx, wy - 14, 8, 12, "#f5a83a", { className: "r-flame" }), R(tx + 2, wy - 18, 4, 6, "#ffe08a", { className: "r-flame", style: { animationDelay: ".3s" } }));
  }
  if (!day) {
    for (let i = 0; i < 14; i++) {
      const fx = Math.floor(r() * W);
      const fy = G + 26 + Math.floor(r() * (H - G - 34));
      out.push(R(fx, fy, 2, 2, "#f5d76e", { className: "r-ff", ...delay(r() * 4) }));
    }
  }
  // Private channels: shuttered huts outside the walls, never named.
  x = end + 24;
  for (let i = 0; i < privateChannels; i++) {
    const [rf] = roof(x - 4, G - 40, 44, day ? "#55505a" : "#2a2a30", day ? "#4a4550" : "#25252b");
    out.push(
      <g key={`hut${String(i)}`} data-tip="Salon privé : son nom n'est pas montré">
        <rect x={x} y={G - 40} width="36" height="40" fill={day ? "#77727c" : "#1c1c22"} />
        {rf}
        <rect x={x + 8} y={G - 28} width="20" height="4" fill="#3a3a44" />
        <rect x={x + 8} y={G - 18} width="20" height="4" fill="#3a3a44" />
      </g>,
    );
    x += 44;
  }

  return (
    <div className="r-stage" ref={box}>
      <svg viewBox={`0 0 ${String(W)} ${String(H)}`} shapeRendering="crispEdges" role="img" aria-label="Le Royaume : un bâtiment par salon autour de mon château">
        {out}
      </svg>
    </div>
  );
}

/** The castle's hover line: how many fragments, and when the last one came. */
export function castleTip(facts: number, lastAt: string | null): string {
  if (!facts) return "Mon château : je n'y garde encore rien sur le Royaume";
  const last = lastAt ? (isToday(lastAt) ? `à ${hhmm(lastAt)}` : `le ${dm(lastAt)}`) : null;
  return `Mon château : j'y garde ${fr(facts)} fragment${facts > 1 ? "s" : ""} sur le Royaume${last ? `, le dernier noté ${last}` : ""}`;
}
