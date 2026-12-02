import { C, clamp, clean, eo, frame1, g, H, marquee, marqueeTail, line, panel, q, rect, rnd, seg, spawn, T, text, textW, typed, W, wrap } from "./gfx.ts";
import { drawHead } from "./heads.ts";
import { hm, state, versionLabel, type ScreenName } from "./state.ts";

const DAYS = ["DIMANCHE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI"];
const MONTHS = ["JANVIER", "FÉVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOÛT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DÉCEMBRE"];
export const MOODS: Record<string, string> = { neutral: "NEUTRE", amused: "AMUSÉ", curious: "CURIEUX", tired: "FATIGUÉ", annoyed: "AGACÉ", glitch: "EN PLEIN BUG" };
/** When it has no mood sentence yet. */
const IDLE = ["J'ÉCOUTE LE SERVEUR.", "JE RANGE MES DOSSIERS.", "TOUT EST CALME ICI."];

const dust = Array.from({ length: 48 }, () => ({ x: rnd(0, W), y: rnd(14, 108), v: rnd(1, 4), ph: rnd(0, 6.3) }));
const stars = Array.from({ length: 50 }, () => ({ x: Math.floor(rnd(0, W)), y: Math.floor(rnd(0, H)), ph: rnd(0, 6.3), sp: rnd(0.5, 2) }));

export function agoText(): string {
  if (!state.lastAt) return "";
  const m = Math.floor((Date.now() - state.lastAt) / 60000);
  if (m < 1) return "À L'INSTANT";
  if (m < 60) return `IL Y A ${m} MIN`;
  if (m < 48 * 60) return `IL Y A ${Math.floor(m / 60)} H`;
  return `IL Y A ${Math.floor(m / 1440)} J`;
}
const lastLine = () => (state.lastText ? `${agoText()} · ${state.lastText}` : "RIEN DE NOUVEAU POUR L'INSTANT");

function topBar(clock: boolean): void {
  rect(0, 0, W, 13, C.deep);
  rect(0, 13, W, 1, C.line);
  text("ARCHIVE-9", 6, 2, C.red, 2);
  const on = state.online;
  rect(82, 5, 3, 3, on ? (Math.floor(T * 1.2) % 2 ? C.greenDim : C.green) : C.red);
  text(on ? "EN LIGNE" : "HORS LIGNE", 88, 5, on ? C.green : C.red);
  if (clock) {
    const d = new Date();
    text(`${hm(d)}:${String(d.getSeconds()).padStart(2, "0")}`, 250, 2, C.text, 2, "r");
  }
}
function bottomBar(): void {
  rect(0, 138, W, 1, C.line);
  rect(0, 139, W, 11, C.deep);
  state.rotation.forEach((turn, i) => {
    rect(6 + i * 6, 143, 4, 3, turn.screen === state.screen ? C.red : C.edge);
  });
  // Clear of the page dots, and of the version on the right.
  const from = 6 + state.rotation.length * 6 + 6;
  const core = state.snap?.versions.core;
  const vw = core ? text(clean(core, 10), 250, 142, C.dim, 1, "r") + 8 : 0;
  marqueeTail(lastLine(), from, 142, 250 - vw - from, C.faint);
}

function veille(): void {
  const hy = 108;
  rect(0, hy, W, H - hy, "#0f0508");
  for (let k = -12; k <= 12; k++) line(128 + k * 3, hy, 128 + k * 34, H, "#2a0c12");
  for (let i = 0; i < 8; i++) {
    const z = (i + ((T * 0.5) % 1)) / 8;
    rect(0, hy + Math.round(Math.pow(z, 2.2) * (H - hy)), W, 1, z < 0.25 ? "#2a0c12" : C.redDim);
  }
  for (const d of dust) {
    d.y -= d.v * 0.016;
    if (d.y < 14) {
      d.y = hy;
      d.x = rnd(0, W);
    }
    rect(d.x + Math.sin(T * 0.7 + d.ph) * 3, d.y, 1, 1, Math.sin(T * 2 + d.ph) > 0.6 ? C.faint : C.edge);
  }
  const bob = Math.floor(T / 1.2) % 2 ? -2 : 0;
  rect(44, 112, bob ? 40 : 44, 2, "#2a0c12");
  drawHead(26, 30 + bob, 5, "base", state.mood);

  // Its mood sentence, or a resting thought, typed in a bubble.
  const mood = state.snap?.self?.mood;
  // A long mood goes two lines at a time, each pair typed in turn.
  const all = mood ? wrap(clean(mood, 240), 104) : [IDLE[Math.floor(T / 9) % IDLE.length] ?? ""];
  const pages = Math.ceil(all.length / 2);
  const page = Math.floor(T / 9) % pages;
  const lines = all.slice(page * 2, page * 2 + 2);
  const width = Math.max(...all.map((l) => textW(l))) + 8;
  const shown = (T % 9) * 22;
  const by = 17, bh = 4 + lines.length * 7;
  panel(12, by, width, bh, C.redDeep, C.redDim);
  let used = 0;
  lines.forEach((l, i) => {
    text(typed(l, shown - used), 16, by + 3 + i * 7, C.redInk);
    used += l.length;
  });
  rect(46, by + bh + 1, 3, 1, C.redDim);
  rect(47, by + bh + 2, 2, 1, C.redDim);

  const d = new Date();
  text(String(d.getHours()).padStart(2, "0"), 128, 34, C.text, 7);
  if (d.getMilliseconds() < 600) text(":", 184, 34, C.red, 7);
  text(String(d.getMinutes()).padStart(2, "0"), 198, 34, C.text, 7);
  const sec = d.getSeconds();
  for (let i = 0; i < 60; i++) rect(128 + i * 2, 74, 1, 2, i < sec ? C.red : i === sec ? C.text : C.line);
  text(DAYS[d.getDay()] ?? "", 128, 80, C.text, 2);
  text(`${d.getDate()} ${MONTHS[d.getMonth()] ?? ""} ${d.getFullYear()}`, 128, 93, C.faint);
  const w = text("HUMEUR", 128, 101, C.faint);
  text(MOODS[state.mood] ?? "NEUTRE", 132 + w, 101, C.purple);

  const plate = lastLine();
  const pw = Math.min(236, textW(plate) + 10);
  panel(128 - pw / 2, 125, pw, 11, C.bg, C.redDim);
  marqueeTail(plate, 128 - pw / 2 + 5, 128, pw - 10, C.soft);
}

function stats(t: number): void {
  const snap = state.snap;
  text("MES CHIFFRES", 8, 19, C.text, 2);
  text("AUJOURD'HUI", 248, 22, C.faint, 1, "r");
  if (!snap) {
    text("JE COMPTE...", 128, 70, C.faint, 2, "c");
    return;
  }
  const k = eo(seg(t, 0.1, 1.4));
  const n = snap.counts;
  const big = (v: number) => (v >= 10000 ? `${(v / 1000).toFixed(1).replace(".", ",")}K` : String(Math.round(v)));
  const tiles: [string, string, string][] = [
    ["FRAGMENTS", big(n.fragments * k), C.blue],
    ["RELATIONS", big(n.relations * k), C.green],
    ["SKILLS", big(n.skills * k), C.yellow],
    ["ARCHIVÉS 30 J", big(n.messages * k), C.text],
    ["RÉPONSES", big(n.repliesToday * k), C.redSoft],
    ["COÛT", `${(n.costToday * k).toFixed(3).replace(".", ",")}$`, C.purple],
  ];
  tiles.forEach(([label, value, color], i) => {
    const a = seg(t, i * 0.06, i * 0.06 + 0.3);
    if (a <= 0) return;
    const x = 8 + (i % 3) * 82;
    const y = 33 + Math.floor(i / 3) * 34 + Math.round((1 - eo(a)) * 6);
    panel(x, y, 76, 30);
    text(label, x + 4, y + 4, C.faint);
    text(value, x + 4, y + 13, color, 3);
  });

  text("MESSAGES SUR 24 H", 8, 104, C.faint);
  const max = Math.max(1, ...snap.hours);
  const now = new Date().getHours();
  snap.hours.forEach((v, i) => {
    const h = Math.round((v / max) * 22 * eo(seg(t, 0.3 + i * 0.03, 0.9 + i * 0.03)));
    if (h <= 0) return;
    const x = 8 + i * 7;
    rect(x, 134 - h, 5, h, i === now ? C.red : C.redDim);
    rect(x, 134 - h, 5, 1, i === now ? C.redInk : C.red);
  });
  text("VERSION", 190, 104, C.faint);
  text(clean(snap.versions.core ?? "?", 12), 190, 112, C.text);
  if (snap.self) {
    text("MOI", 190, 120, C.faint);
    text(versionLabel(snap.self.label), 206, 120, C.purple);
  }
  text("HUMEUR", 190, 128, C.faint);
  text(MOODS[state.mood] ?? "NEUTRE", 218, 128, C.soft);
}

const GB = 1024 ** 3;
const gb = (bytes: number) => (bytes / GB).toFixed(bytes < 10 * GB ? 1 : 0).replace(".", ",");
function duration(seconds: number): string {
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60);
  return d ? `${d} J ${h} H` : h ? `${h} H ${m} MIN` : `${m} MIN`;
}
function gauge(x: number, y: number, ratio: number | null): void {
  const on = ratio === null ? 0 : Math.round(clamp(ratio) * 20);
  for (let i = 0; i < 20; i++) {
    const r = i / 20;
    rect(x + i * 4, y, 3, 5, i < on ? (r < 0.6 ? C.green : r < 0.8 ? C.yellow : C.red) : C.line);
  }
}

function machines(t: number): void {
  const m = state.machine;
  text("MON SERVEUR", 8, 19, C.text, 2);
  if (m?.uptime) text(`EN MARCHE ${duration(m.uptime)}`, 248, 22, C.faint, 1, "r");
  if (!m) {
    text("JE REGARDE...", 128, 70, C.faint, 2, "c");
    return;
  }
  const slide = Math.round((1 - eo(seg(t, 0, 0.4))) * 8);
  panel(8, 32 + slide, 136, 102);
  const rows: [string, number | null, string][] = [
    ["CPU", m.cpu === null ? null : m.cpu / 100, m.cpu === null ? "?" : `${m.cpu}%`],
    ["RAM", m.memory ? m.memory.used / m.memory.total : null, m.memory ? `${gb(m.memory.used)}/${gb(m.memory.total)} GO` : "?"],
    ["DISQUE", m.disk ? m.disk.used / m.disk.total : null, m.disk ? `${gb(m.disk.used)}/${gb(m.disk.total)} GO` : "?"],
    ["TEMP", m.temperature === null ? null : (m.temperature - 20) / 70, m.temperature === null ? "?" : `${Math.round(m.temperature)}°C`],
  ];
  rows.forEach(([label, ratio, value], i) => {
    const y = 38 + slide + i * 24;
    text(label, 14, y, C.faint);
    text(value, 138, y, C.text, 1, "r");
    gauge(14, y + 8, ratio);
  });

  const gx = 152, gy = 32 + slide;
  panel(gx, gy, 96, 52);
  text("CPU 2 MIN", gx + 5, gy + 5, C.faint);
  for (let r = 0; r < 32; r += 8) for (let i = 0; i < 86; i += 4) rect(gx + 5 + i, gy + 14 + r, 1, 1, C.line);
  m.history.slice(-43).forEach((v, i) => {
    const h = Math.max(1, Math.round((v / 100) * 32));
    rect(gx + 5 + i * 2, gy + 46 - h, 2, h, C.blueDim);
    rect(gx + 5 + i * 2, gy + 46 - h, 2, 1, C.blue);
  });

  panel(gx, gy + 58, 96, 44);
  text("SERVICES", gx + 5, gy + 63, C.faint);
  m.services.slice(0, 4).forEach((s, i) => {
    const y = gy + 72 + i * 7;
    rect(gx + 5, y + 1, 3, 3, s.ok ? (Math.floor(T * 2 + i) % 7 ? C.green : C.greenDim) : Math.floor(T * 4) % 2 ? C.red : C.redDim);
    text(clean(s.name, 10), gx + 12, y, s.ok ? C.soft : C.red);
    text(s.ok ? "OK" : "EN PANNE", gx + 90, y, s.ok ? C.faint : C.red, 1, "r");
  });
}

function journal(): void {
  text("CE QUE JE FAIS", 8, 19, C.text, 2);
  text("EN DIRECT", 248, 22, C.red, 1, "r");
  if (!state.journal.length) {
    text("RIEN POUR L'INSTANT", 128, 70, C.faint, 2, "c");
    return;
  }
  const first = state.journal[0];
  const k = first ? eo(seg(T - first.shownAt, 0, 0.45)) : 1;
  const off = Math.round((1 - k) * -21);
  state.journal.slice(0, 5).forEach((j, i) => {
    const y = 31 + i * 21 + off;
    if (T - j.shownAt < 1.6 && Math.floor(T * 8) % 2) rect(4, y - 2, 248, 20, C.redDeep);
    g0(i === 0 ? q(k) : 1);
    rect(8, y + 1, 7, 7, j.color);
    text(j.type[0] ?? "", 11.5, y + 2, C.bg, 1, "c");
    text(j.time, 20, y + 2, C.faint);
    text(j.type, 44, y + 2, j.color);
    marquee(j.text, 20, y + 9, 228, C.text, 2);
    rect(8, y + 19, 240, 1, C.line);
    g0(1);
  });
}

function nuit(): void {
  for (const s of stars) {
    const b = Math.sin(T * s.sp + s.ph);
    if (b > 0) rect(s.x, s.y, 1, 1, b > 0.8 ? C.faint : C.edge);
  }
  drawHead(34, 46, 4, "dodo", undefined, false);
  if (Math.random() < 0.02) spawn({ x: 96, y: 40, vx: rnd(3, 8), vy: -rnd(6, 10), life: 3, c: C.dim, glyph: "Z", s: Math.random() < 0.5 ? 1 : 2 });
  text(hm(new Date()), 140, 56, "#4a4a56", 6);
  text(`JE DORS JUSQU'À ${String(state.night.end)} H`, 140, 96, C.edge);
}

/** Shown over everything while the server can't be reached. */
export function offline(): void {
  rect(0, 0, W, H, C.bg);
  drawHead(96, 30, 4, "dodo", undefined, false);
  const title = "JE ME RECONNECTE";
  const w = textW(title, 2) + 16;
  text(title, 128, 104, C.faint, 2, "c");
  text("LE SERVEUR NE RÉPOND PAS", 128, 120, C.edge, 1, "c");
  if (Math.floor(T * 2) % 2) frame1(Math.round(128 - w / 2), 100, w, 16, C.redDim);
}

const g0 = (a: number) => {
  g.globalAlpha = a;
};

const SCREENS: Record<ScreenName, { draw: (t: number) => void; top: boolean; clock: boolean; bottom: boolean }> = {
  veille: { draw: veille, top: true, clock: false, bottom: false },
  stats: { draw: stats, top: true, clock: true, bottom: true },
  machines: { draw: machines, top: true, clock: true, bottom: true },
  journal: { draw: journal, top: true, clock: true, bottom: true },
  nuit: { draw: nuit, top: false, clock: false, bottom: false },
};

export function drawScreen(): void {
  const s = SCREENS[state.screen];
  s.draw(T - state.screenT0);
  if (s.top) topBar(s.clock);
  if (s.bottom) bottomBar();
}
