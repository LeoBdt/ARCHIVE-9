// The update, in three acts as the validated mockup has it: a delivery, a workshop, a wake-up,
// in yellow and black rather than the intro's red. It follows the real deployment: the host's
// deploy script writes each step, the bot writes the new version once it is back, and a page
// reloaded in the middle by the new version picks it up where it was, without the intro.
import type { DeployStep, ScreenEvent, UpdateState } from "../shared/events.ts";
import type { Scene } from "./animations.ts";
import { UPDATE_SOUNDS } from "./effects.ts";
import { cone, disc, fade, hud, rays, stars, stripes, tileClip } from "./fx.ts";
import { addShake, burst, C, eio, eo, frame1, g, H, lerp, line, panel, pick, q, rect, ring, rnd, seg, spawn, T, text, textW, typed, W } from "./gfx.ts";
import { plainHead, type Face } from "./heads.ts";
import { cue } from "./player.ts";
import { setMood, state } from "./state.ts";

const YEL = "#f5c04a", YDK = "#5a4518", INK = "#14110a";
/** Act 1: the beam comes on, the crate lands, then the workshop. */
const BEAM = 1.2, LAND = 2.6, ARRIVE = 4.2;
/** The workshop lasts at least this long; its lights then go out for this long. */
const WORK_MIN = 4.4, DARK = 0.6;
/** Once the new version is known, the last OK and the full bar stay this long before the lights go out. */
const HOLD = 1.8;
/** Back up but no new version after this: the bot didn't change, nothing will wake up. */
const NO_VERSION_MS = 3 * 60_000;
/** Act 3, the wake-up; the screen comes back tile by tile from `BACK`. */
const WAKE = 7.2, BACK = 6.4;
/** A deployment silent for this long went wrong somewhere: the screen stops waiting. */
const STALE_MS = 8 * 60_000;
/** After a reload, a new version this recent still gets its wake-up. */
const FRESH_MS = 3 * 60_000;
/** sessionStorage: the update this page is in, so the reload it causes carries on with it. */
const KEY = "a9-maj";
/** sessionStorage: the last version this page woke up to, so a reload doesn't play it twice. */
const SEEN = "a9-maj-vu";
const LINES = ["IMAGES TÉLÉCHARGÉES", "ARRÊT DU NOYAU", "CONTENEURS RECRÉÉS", "IL SE RÉVEILLE"];

type Release = Extract<ScreenEvent, { kind: "release" }>;
interface Run {
  sha: string | null;
  /** The new version's name, from its commit, and the one it replaces. */
  name: string | null;
  from: string | null;
  steps: Set<DeployStep>;
  release: { sha: string | null; label: string; previous: string | null; lines: string[] } | null;
  act: 1 | 2 | 3;
  /** When the act started. */
  t0: number;
  /** When each workshop line appeared. */
  shown: number[];
  darkAt: number | null;
  failedAt: number | null;
  /** When the new version became known (T), and when the containers were back up (Date.now()). */
  releasedAt: number | null;
  upAt: number | null;
  /** When the workshop started (Date.now()), to carry on after a reload. */
  workSince: number | null;
  /** Date.now() of the last step heard. */
  news: number;
  over: boolean;
  bar: number;
  lastT: number;
  beat: number;
  done: Set<string>;
}
let run: Run | null = null;
/** The page reloaded during an update: what the snapshot says decides how it goes on. */
let resumed = false;

const store = {
  get(k: string): string | null {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string): void {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      // A page without storage just doesn't carry on after a reload.
    }
  },
  del(k: string): void {
    try {
      sessionStorage.removeItem(k);
    } catch {
      // Same.
    }
  },
};

/** `workSince` and `bar`: where the workshop was, so the reload it causes doesn't start it again. */
interface Saved { sha: string | null; name: string | null; from: string | null; steps: DeployStep[]; at: number; workSince?: number | null; bar?: number }
/** Admin's test plays the update without leaving anything for a reload to pick up. */
const TEST_SHA = "a1b2c3d4e5f6";
function save(): void {
  if (run?.sha === TEST_SHA) return;
  if (!run || run.over) {
    store.del(KEY);
    return;
  }
  const saved: Saved = { sha: run.sha, name: run.name, from: run.from, steps: [...run.steps], at: run.news, workSince: run.workSince, bar: run.bar };
  store.set(KEY, JSON.stringify(saved));
}
function saved(): Saved | null {
  try {
    const s = JSON.parse(store.get(KEY) ?? "null") as Saved | null;
    return s && Date.now() - s.at < STALE_MS ? s : null;
  } catch {
    return null;
  }
}

/** « Novahe » → NO, VA, HE: its syllables, dropped in one by one. */
const syllables = (name: string | null) => (name ?? "?").toUpperCase().match(/.{1,2}/gu) ?? ["?"];
const has = (r: Run, step: DeployStep) => r.steps.has(step);
const restarting = (r: Run) => has(r, "restarting") || has(r, "up") || r.release !== null;
const backUp = (r: Run) => has(r, "up") || r.release !== null;

/** Is an update on screen? Then the offline notice and the rotation wait. */
export const updating = () => run !== null && !run.over;

function newRun(act: 1 | 2 | 3, sha: string | null, name: string | null): Scene {
  run = {
    sha, name, from: state.snap?.versions.core ?? null, steps: new Set(), release: null,
    act, t0: T, shown: [], darkAt: null, failedAt: null, releasedAt: null, upAt: null, workSince: null, news: Date.now(), over: false, bar: 0, lastT: T, beat: -1, done: new Set(),
  };
  return updateScene(run);
}

function startAct(r: Run, act: 2 | 3): void {
  r.act = act;
  r.t0 = T;
  r.beat = -1;
  if (act === 2) {
    r.shown = [];
    r.workSince = Date.now();
    save();
    cue(UPDATE_SOUNDS.work, "version");
    return;
  }
  const rel = r.release;
  if (rel) {
    if (rel.sha) store.set(SEEN, rel.sha);
    const snap = state.snap;
    if (snap) snap.versions.core = rel.label;
  }
  setMood("amused", 20, T);
  cue(UPDATE_SOUNDS.wake, "version");
}

function end(r: Run): void {
  r.over = true;
  save();
}

/** A step of the deployment. Returns the update's scene when this starts one. */
export function deployStep(ev: Extract<ScreenEvent, { kind: "deploy" }>): Scene | null {
  let scene: Scene | null = null;
  if (!run || run.over || (run.sha && run.sha !== ev.sha)) {
    // The version it already runs, its containers swapped again: nothing new will wake up.
    if ((ev.name && ev.name === state.snap?.versions.core) || store.get(SEEN) === ev.sha) return null;
    // Images downloaded: the delivery. Anything later, and it goes straight to the workshop.
    scene = newRun(ev.step === "pulled" ? 1 : 2, ev.sha, ev.name);
    if (run?.act === 1) cue(UPDATE_SOUNDS.arrive, "version");
    else if (run) startAct(run, 2);
  }
  const r = run;
  if (!r) return scene;
  r.sha ??= ev.sha;
  r.name ??= ev.name;
  r.steps.add(ev.step);
  r.news = Date.now();
  if (ev.step === "up") r.upAt ??= Date.now();
  if (ev.step === "failed" && r.failedAt === null) {
    r.failedAt = T;
    if (r.act === 1) startAct(r, 2);
    cue(UPDATE_SOUNDS.failed, "version");
  }
  save();
  return scene;
}

/** The bot is back and wrote its new core version: it wakes up. Returns the scene when this starts one. */
export function newVersion(ev: Release): Scene | null {
  const release = { sha: ev.sha ?? null, label: ev.label, previous: ev.previous, lines: ev.lines ?? [] };
  if (run && !run.over && (!run.sha || !release.sha || run.sha === release.sha)) {
    run.release = release;
    run.releasedAt ??= T;
    run.from = release.previous ?? run.from;
    run.news = Date.now();
    save();
    return null;
  }
  // No deployment heard (a script that doesn't write its steps): only the wake-up.
  const scene = newRun(3, release.sha, release.label);
  if (!run) return null;
  run.release = release;
  run.from = release.previous;
  startAct(run, 3);
  return scene;
}

/** The page opens: was it reloaded in the middle of an update? Then no intro, and the workshop goes on. */
export function resumeOnLoad(): { skipIntro: boolean; scene: Scene | null } {
  const s = saved();
  if (!s) return { skipIntro: false, scene: null };
  resumed = true;
  if (!s.steps.length) return { skipIntro: true, scene: null };
  const scene = newRun(2, s.sha, s.name);
  const r = run;
  if (!r) return { skipIntro: true, scene };
  r.from = s.from;
  s.steps.forEach((step) => r.steps.add(step));
  r.news = s.at;
  if (r.steps.has("up")) r.upAt = s.at;
  if (!s.workSince) {
    startAct(r, 2);
    return { skipIntro: true, scene };
  }
  // The workshop goes on where it was: the old name already gone, its lines written, its bar as far.
  r.workSince = s.workSince;
  r.t0 = T - (Date.now() - s.workSince) / 1000;
  r.bar = s.bar ?? 0;
  [true, restarting(r), backUp(r), backUp(r)].forEach((on, i) => {
    if (on) r.shown[i] = T - 10;
  });
  cue(UPDATE_SOUNDS.drone, "version");
  return { skipIntro: true, scene };
}

/** The page reloads for the new version: what comes after it is the update's, not the intro's. */
export function beforeReload(): void {
  if (updating()) save();
  else store.set(KEY, JSON.stringify({ sha: null, name: null, from: state.snap?.versions.core ?? null, steps: [], at: Date.now() } satisfies Saved));
}

/**
 * A snapshot, after a reload or while the workshop waits. A step or the new version can come
 * while the page is away (the site restarting, the page reloading), and the snapshot has them.
 */
export function catchUp(u: UpdateState | null | undefined): Scene | null {
  const going = run && !run.over ? run : null;
  const afterReload = resumed;
  resumed = false;
  if (!going) {
    const joined = join(u);
    if (joined) return joined;
    if (!afterReload) return null;
  }
  if (going && u?.sha && (!going.sha || going.sha === u.sha)) {
    for (const s of u.steps) if (!going.steps.has(s.step)) deployStep({ kind: "deploy", at: s.at, sha: u.sha, step: s.step, name: u.name });
  }
  const release = u?.release ?? null;
  const seen = release !== null && store.get(SEEN) === release.sha;
  // The version of the deployment on screen counts however long it took; any other only if it is recent.
  const ours = release !== null && going !== null && (!going.sha || !release.sha || going.sha === release.sha);
  if (release && !seen && going?.release === null && (ours || Date.now() - new Date(release.at).getTime() < FRESH_MS)) {
    const ev: Release = { kind: "release", at: release.at, target: "core", label: release.label, previous: release.previous, sha: release.sha, lines: release.lines };
    // The workshop finishes its bar and its last OK, then wakes up.
    newVersion(ev);
    return null;
  }
  if (release && !seen && !going && afterReload && Date.now() - new Date(release.at).getTime() < FRESH_MS) {
    return newVersion({ kind: "release", at: release.at, target: "core", label: release.label, previous: release.previous, sha: release.sha, lines: release.lines });
  }
  // Reloaded, but the server knows of no deployment: nothing to carry on.
  if (going && afterReload && !u?.sha && !release) end(going);
  save();
  return null;
}

/**
 * No update on screen, but the server is in the middle of one: a page that opened or reloaded
 * without its saved state, or that missed the steps, picks the workshop up from there.
 */
function join(u: UpdateState | null | undefined): Scene | null {
  const last = u?.steps.at(-1);
  if (!u?.sha || !last || u.steps.some((s) => s.step === "failed")) return null;
  // The version already running, or one this page already woke up to.
  if (store.get(SEEN) === u.sha || u.release?.sha === u.sha || (u.name !== null && u.name === state.snap?.versions.core)) return null;
  const up = u.steps.find((s) => s.step === "up");
  const now = Date.now();
  if (up ? now - Date.parse(up.at) > NO_VERSION_MS : now - Date.parse(last.at) > STALE_MS) return null;
  const scene = newRun(2, u.sha, u.name);
  const r = run;
  if (!r) return scene;
  u.steps.forEach((s) => r.steps.add(s.step));
  r.news = Date.parse(last.at);
  if (up) r.upAt = Date.parse(up.at);
  startAct(r, 2);
  return scene;
}

/** Admin's « Tester »: the whole update, its steps played a few seconds apart. */
export function testUpdate(): Scene {
  const sha = TEST_SHA;
  const scene = deployStep({ kind: "deploy", at: new Date().toISOString(), sha, step: "pulled", name: "Novahe" }) ?? newRun(1, sha, "Novahe");
  // The name it leaves, as long as it isn't the test's own.
  const now = state.snap?.versions.core;
  const from = now && now !== "Novahe" ? now : "Kaliro";
  if (run) run.from = from;
  const later = (ms: number, fn: () => void) => window.setTimeout(fn, ms);
  later(5_000, () => deployStep({ kind: "deploy", at: new Date().toISOString(), sha, step: "restarting", name: "Novahe" }));
  later(6_500, () => deployStep({ kind: "deploy", at: new Date().toISOString(), sha, step: "up", name: "Novahe" }));
  later(8_000, () => newVersion({
    kind: "release", at: new Date().toISOString(), target: "core", label: "Novahe", previous: from, sha,
    lines: ["IL RETIENT MIEUX LES PRÉNOMS", "NOUVEL ÉCRAN : LA CARTE DES LIENS", "SES COÛTS SONT PLUS CLAIRS"],
  }));
  return scene;
}

/** Something else takes the screen (a test): the update stops there. */
export function stopUpdate(): void {
  if (run && !run.over) end(run);
}

/* ---------- drawing ---------- */
function crate(r: Run, cx: number, y: number, w: number, h: number): void {
  const x = Math.round(cx - w / 2), name = syllables(r.name).join("·"), sc = textW(name, 2) <= w - 16 ? 2 : 1;
  rect(x, y, w, h, "#2b2414");
  g.save();
  g.beginPath();
  g.rect(x, y, w, 6);
  g.rect(x, y + h - 6, w, 6);
  g.clip();
  stripes(YEL, INK, 6, 8, y, h);
  g.restore();
  frame1(x, y, w, h, YEL);
  panel(x + 6, y + 9, w - 12, h - 18, "#f1e6c8", null);
  text(name, cx, y + 11, INK, sc, "c");
  if (r.sha) text(`#${r.sha.slice(0, 7).toUpperCase()}`, cx, y + 24, "#7b6a45", 1, "c");
}

function arrive(r: Run, u: number): void {
  g.globalAlpha = q(0.75 * seg(u, 0.2, 0.8));
  rect(0, 0, W, H, "#07070a");
  g.globalAlpha = 1;
  const by = Math.round(lerp(-16, 16, eo(seg(u, 0, 0.35))));
  g.save();
  g.beginPath();
  g.rect(0, by, W, 14);
  g.clip();
  stripes(YEL, INK, 14, 10, by, 14);
  g.restore();
  const label = "UNE MISE À JOUR ARRIVE", lw = textW(label) + 14;
  panel(128 - lw / 2, by + 1, lw, 12, INK, YEL);
  text(label, 128, by + 5, YEL, 1, "c");
  if (u > BEAM) {
    const k = seg(u, BEAM, BEAM + 0.4);
    cone(124, 132, 30, 70, 186, H, `rgba(245,192,74,${(0.13 * k).toFixed(2)})`);
    for (let i = 0; i < 6; i++) rect(100 + ((i * 37) % 56), H - ((T * 40 + i * 23) % 110), 1, 2, YEL);
    crate(r, 128, Math.round(lerp(-50, 56, eo(seg(u, BEAM, LAND)))), 84, 40);
  }
  if (u >= LAND && !r.done.has("land")) {
    r.done.add("land");
    addShake(0.2);
    burst(128, 94, 30, [YEL, C.text], [30, 100]);
  }
  if (u > LAND + 0.1) {
    const p = eio(seg(u, LAND + 0.1, ARRIVE - 0.1));
    panel(78, 104, 100, 8, "#0e0e12", C.line);
    for (let i = 0; i < Math.floor(p * 24); i++) rect(80 + i * 4, 106, 3, 4, YEL);
    text(`TÉLÉCHARGEMENT ${String(Math.floor(p * 100))} %`, 128, 116, C.soft, 1, "c");
  }
  plainHead(16, 104, 2, u < LAND ? "curious" : "wide");
}

function work(r: Run, u: number): void {
  const dark = r.darkAt === null ? 0 : seg(T - r.darkAt, 0, DARK);
  const busy = r.darkAt === null && r.failedAt === null;
  rect(0, 0, W, H, "#0b0a07");
  for (let x = 0; x < W; x += 16) rect(x, 0, 1, H, "#15130c");
  for (let y = 0; y < H; y += 16) rect(0, y, W, 1, "#15130c");
  // scaffolding
  for (const x of [70, 182]) {
    g.save();
    g.beginPath();
    g.rect(x, 14, 4, 88);
    g.clip();
    stripes(YEL, INK, 0, 6, 14, 88);
    g.restore();
  }
  for (const y of [24, 100]) {
    rect(70, y, 116, 3, "#6b5a2e");
    rect(70, y, 116, 1, YEL);
  }
  // the head, asleep while its core is swapped
  plainHead(96, 34, 4, r.failedAt === null ? "asleep" : "sweat");
  // the old name breaks off, syllable by syllable
  syllables(r.from).slice(0, 3).forEach((syl, i) => {
    const t0 = 0.3 + i * 0.4, x = 92 + i * 26, k = seg(u, t0, t0 + 0.55);
    if (k >= 1) return;
    g.save();
    g.translate(x + 11, 6 + k * k * 86 + 7);
    g.rotate(k * (i - 1) * 0.9);
    panel(-11, -7, 22, 14, "#2a2418", "#6b5a2e");
    text(syl, 0, -3, C.faint, 1, "c");
    if (k > 0) rect(-2, -7, 1, 14, "#0b0a07");
    g.restore();
    if (k > 0.97 && !r.done.has(`br${String(i)}`)) {
      r.done.add(`br${String(i)}`);
      burst(x + 11, 98, 16, ["#6b5a2e", C.faint], [20, 70], { ay: 120 });
    }
  });
  // two arms that weld while it waits for the real thing
  for (const side of [-1, 1]) {
    const bx = side < 0 ? 0 : W, ph = T * 3 + (side > 0 ? 1.6 : 0), tx = 128 + side * (30 + Math.sin(ph) * 6), ty = 58 + Math.cos(ph * 1.3) * 16, mx = (bx + tx) / 2, my = 20;
    line(bx, 30, mx, my, "#4a4f5c");
    line(bx, 31, mx, my + 1, "#4a4f5c");
    line(mx, my, tx, ty, "#6b7180");
    rect(mx - 2, my - 2, 5, 5, "#8a90a0");
    rect(tx - 1, ty - 1, 3, 3, C.text);
    if (busy && Math.random() < 0.5) spawn({ x: tx, y: ty, vx: rnd(-50, 50), vy: rnd(-60, 10), ay: 160, drag: 0.5, life: rnd(0.2, 0.5), c: pick(["#ffffff", YEL, "#ff9a3c"]) });
    if (busy && Math.sin(T * 40 + side) > 0.6) {
      g.globalAlpha = 0.25;
      disc(tx, ty, 6, "#9ad1ff");
      g.globalAlpha = 1;
    }
  }
  // what it is really doing, line by line, each with its OK once the next step comes
  rect(0, 106, W, H - 106, "#0b0a07");
  rect(0, 106, W, 1, "#3a3220");
  const on = [true, restarting(r), backUp(r), backUp(r)];
  // Each line gets its OK when it is true: the containers once they are up, the wake-up once the bot wrote its version.
  const ok = [restarting(r), backUp(r), backUp(r), r.release !== null];
  on.forEach((isOn, i) => {
    if (!isOn || r.shown[i] !== undefined) return;
    r.shown[i] = Math.max(T, r.t0 + 0.2, (r.shown[i - 1] ?? -1) + 0.3);
  });
  let okCount = 0;
  LINES.forEach((label, i) => {
    const at = r.shown[i];
    if (at === undefined || T < at) return;
    const failed = i === 3 && r.failedAt !== null;
    const l = failed ? "ÉCHEC, JE RESTE COMME AVANT" : label;
    const y = 112 + (i % 2) * 10, x = i < 2 ? 6 : 132;
    text(typed(l, (T - at) * 40), x, y, failed ? C.red : C.soft);
    if (ok[i] && T - at > 0.5) {
      okCount++;
      text("OK", x + 116, y, C.green, 1, "r");
    }
  });
  if (r.failedAt !== null && r.shown[3] === undefined) {
    r.shown[3] = T;
  }
  // Back up, waiting for the bot to write its version: the bar keeps creeping, it isn't stuck.
  const waited = okCount === 3 && r.upAt !== null ? Math.min(1, (Date.now() - r.upAt) / NO_VERSION_MS) : 0;
  const target = r.failedAt !== null ? r.bar : ([0.15, 0.35, 0.55, 0.8, 1][okCount] ?? 1) + 0.15 * waited;
  r.bar += (target - r.bar) * Math.min(1, (T - r.lastT) * 2.5);
  rect(6, 136, 214, 3, "#1c190f");
  rect(6, 136, Math.round(214 * r.bar), 3, r.failedAt === null ? YEL : C.red);
  text(`${String(Math.floor(r.bar * 100))} %`, 250, 135, r.failedAt === null ? YEL : C.red, 1, "r");
  if (dark > 0) {
    g.globalAlpha = q(dark * 0.9);
    rect(0, 0, W, H, "#000");
    g.globalAlpha = 1;
    const rr = Math.round(2 + dark * 6);
    disc(128, 66, rr, "#ffffff");
    ring(128, 66, rr + 4 + Math.sin(T * 20) * 2, YEL);
  }
  // the workshop's beat, and its drone again while it waits
  if (busy) {
    const k = Math.floor(u / 0.25);
    if (k !== r.beat) {
      r.beat = k;
      cue(() => {
        UPDATE_SOUNDS.step(k);
      }, "version");
      if (k > 0 && k % 18 === 0) cue(UPDATE_SOUNDS.drone, "version");
    }
  }
}

function wake(r: Run, u: number): void {
  const rel = r.release;
  const to = syllables(rel?.label ?? r.name);
  if (u > BACK) {
    g.save();
    tileClip(1.001, seg(u, BACK, WAKE - 0.2));
  }
  rect(0, 0, W, H, "#0d0b05");
  rays(128, 62, 18, "#1b1707", T * 0.4);
  stars(H, YDK, "#2a2410", 3);
  const face: Face = u < 0.3 ? "closed" : u < 1.6 ? "neutral" : u > 3 && u < 3.12 ? "closed" : "wide";
  plainHead(104, Math.round(lerp(4, 8, eo(seg(u, 0, 0.5)))) + Math.round(Math.sin(T * 2) * 1.5), 3, face, u > 1.6 ? YEL : C.red);
  if (u > 1.7 && u < 3.2) for (let i = 0; i < 2; i++) if (Math.random() < 0.5) spawn({ x: rnd(0, W), y: -2, vx: rnd(-10, 10), vy: rnd(30, 60), life: 3, c: pick([YEL, C.text, C.red, "#ff9a3c"]), s: 2 });
  // its syllables slam in
  const bw = 40, gap = 6, x0 = 128 - (to.length * bw + (to.length - 1) * gap) / 2;
  to.forEach((syl, i) => {
    const t0 = 0.5 + i * 0.4;
    if (u < t0) return;
    const k = seg(u, t0, t0 + 0.22), y = Math.round(lerp(-30, 60, k * k)), x = x0 + i * (bw + gap);
    if (k >= 1 && !r.done.has(`sl${String(i)}`)) {
      r.done.add(`sl${String(i)}`);
      addShake(0.18);
      burst(x + bw / 2, 90, 22, [YEL, C.text], [40, 120]);
    }
    panel(x, y, bw, 30, INK, YEL);
    hud(x - 2, y - 2, bw + 4, 34, YEL, 5);
    text(syl, x + bw / 2, y + 8, YEL, 3, "c");
  });
  if (u > 1.7) text(typed("NOUVELLE VERSION", (u - 1.7) * 30), 128, 98, C.text, 1, "c");
  const from = rel?.previous ?? r.from;
  if (u > 2.3 && from) {
    const old = `AVANT : ${from.toUpperCase()}`, w = textW(old);
    text(old, 128, 107, C.dim, 1, "c");
    rect(128 - w / 2, 109, Math.round(w * seg(u, 2.4, 2.7)), 1, C.dim);
  }
  // what changes, one clean line at a time
  const items = (rel?.lines ?? []).slice(0, 3);
  if (u > 3.2 && items.length) {
    const py = Math.round(lerp(H, 116, eo(seg(u, 3.2, 3.5))));
    panel(24, py, 208, 34, "#120f07", YDK);
    text("CE QUI CHANGE", 30, py + 3, YEL);
    items.forEach((it, i) => {
      const t0 = 3.4 + i * 0.9;
      if (u < t0) return;
      const y = py + 12 + i * 7, shown = typed(it, (u - t0) * 38);
      rect(30, y + 1, 3, 3, YEL);
      text(shown, 37, y, C.soft);
      if (shown.length < it.length && Math.sin(T * 30) > 0) rect(37 + textW(shown) + 1, y, 3, 5, YEL);
    });
  }
  if (u < 0.45) fade(1 - seg(u, 0, 0.45), "#ffffff");
  if (u > BACK) g.restore();
}

/** Moves to the next act when its time or its step has come; false once the update is over. */
function advance(r: Run): boolean {
  const u = T - r.t0;
  if (r.act === 1 && u >= ARRIVE) startAct(r, 2);
  else if (r.act === 2) {
    if (r.failedAt !== null) {
      if (T - r.failedAt > 4) end(r);
    } else if (r.release && u >= WORK_MIN && T - (r.releasedAt ?? 0) >= HOLD) {
      if (r.darkAt === null) {
        r.darkAt = T;
        cue(UPDATE_SOUNDS.dark, "version");
      } else if (T - r.darkAt >= DARK) startAct(r, 3);
    } else if (!r.release && (Date.now() - r.news > STALE_MS || (r.upAt !== null && Date.now() - r.upAt > NO_VERSION_MS))) end(r);
  } else if (r.act === 3 && u >= WAKE) end(r);
  return !r.over;
}

function updateScene(r: Run): Scene {
  return {
    // It lasts as long as the deployment does.
    get dur() {
      return r.over ? -1 : Infinity;
    },
    draw() {
      if (r !== run || !advance(r)) return;
      const v = T - r.t0;
      if (r.act === 1) arrive(r, v);
      else if (r.act === 2) work(r, v);
      else wake(r, v);
      r.lastT = T;
    },
  };
}
