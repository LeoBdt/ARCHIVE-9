import { EVENT_KINDS, type MachineStats, type ScreenEvent, type Snapshot } from "../shared/events.ts";
import { sampleEvent, sampleMachine, sampleSnapshot } from "../shared/samples.ts";
import { drawToasts, sceneFor, toastFor, type Scene, type Toast } from "./animations.ts";
import { advance, burst, C, ctx2d, drawParticles, H, mk, pick, rect, rnd, setCtx, stepParticles, T, W } from "./gfx.ts";
import { drawScreen, offline } from "./screens.ts";
import { applySnapshot, isNightHour, record, restingMood, ROTATION, state, turnsFrom, type PageSettings, type ScreenName } from "./state.ts";

const view = document.querySelector<HTMLCanvasElement>("#screen");
if (!view) throw new Error("no #screen canvas");
const out = ctx2d(view);
const lo = mk(W, H);
const main = ctx2d(lo);
setCtx(main);
const bloom = mk(64, 38);
const bloomCtx = bloom.getContext("2d");

// LCD grid, drawn once over every frame. No vignette: small screens show its gradient as rings.
const overlay = mk(1024, 600);
{
  const o = ctx2d(overlay);
  o.fillStyle = "rgba(0,0,0,.24)";
  for (let y = 3; y < 600; y += 4) o.fillRect(0, y, 1024, 1);
  o.fillStyle = "rgba(0,0,0,.1)";
  for (let x = 3; x < 1024; x += 4) o.fillRect(x, 0, 1, 600);
}

const params = new URLSearchParams(location.search);
// The site serves this page at /direct and relays the API under its own path.
const API = document.documentElement.dataset.api ?? "/api";
/** Where to sign in when the site says no session; unset on the screen's own server. */
const LOGIN = document.documentElement.dataset.login;
const demo = params.has("demo");
/** Waiting big events; past this, the rest only goes in the journal and a strip. */
const QUEUE_MAX = 3;

let scene: { s: Scene; t0: number } | null = null;
const queue: ScreenEvent[] = [];
let toasts: Toast[] = [];
let nextRotate = 15;
const order = Array.from({ length: 32 * 19 }, () => Math.random());

const isNight = () => isNightHour(new Date().getHours(), state.night);

/** How long a screen stays, from the settings; 15 s for one outside the rotation. */
const turnLength = (s: ScreenName) => state.rotation.find((t) => t.screen === s)?.seconds ?? 15;

function setScreen(s: ScreenName): void {
  if (s === state.screen) return;
  state.screen = s;
  state.screenT0 = T;
  state.trans = T;
  nextRotate = T + turnLength(s);
}

/** The next screen in turn, or the first one when the current one left the rotation. */
function nextScreen(): ScreenName {
  const turns = state.rotation;
  const i = turns.findIndex((t) => t.screen === state.screen);
  return turns[(i + 1) % turns.length]?.screen ?? "veille";
}

/** Admin › Le direct changed something: it applies right away. */
function applySettings(s: PageSettings): void {
  state.rotation = turnsFrom(s.rotation);
  state.night = { start: s.night.start, end: s.night.end, dim: s.night.dim };
  if (!pinned && state.screen !== "nuit" && !state.rotation.some((t) => t.screen === state.screen)) setScreen(nextScreen());
  else nextRotate = Math.min(nextRotate, T + turnLength(state.screen));
}

/** This page's own name for the site, kept in the browser: it stays « Léo 1 » after a reload. */
function pageId(): string {
  try {
    let id = localStorage.getItem("a9-ecran");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("a9-ecran", id);
    }
    return id;
  } catch {
    return "";
  }
}

function toast(ev: ScreenEvent): void {
  toasts.push(toastFor(ev, T));
  if (toasts.length > 2) toasts.shift();
  burst(W - 8, 128, 10, [C.text, C.red], [20, 60]);
}

function play(ev: ScreenEvent): void {
  record(ev, T);
  const s = isNight() ? null : sceneFor(ev);
  if (!s) {
    toast(ev);
    return;
  }
  if (scene) {
    if (queue.length < QUEUE_MAX) queue.push(ev);
    else toast(ev);
    return;
  }
  scene = { s, t0: T };
}

function startNext(): void {
  const ev = queue.shift();
  if (!ev) return;
  const s = sceneFor(ev);
  if (s) scene = { s, t0: T };
}

/* ---------- data ---------- */
let refreshTimer = 0;
async function loadSnapshot(): Promise<void> {
  if (demo) {
    applySnapshot(sampleSnapshot());
    return;
  }
  try {
    const res = await fetch(`${API}/snapshot`);
    if (res.status === 401 && LOGIN) location.assign(LOGIN);
    if (res.ok) applySnapshot((await res.json()) as Snapshot);
  } catch {
    // The stream says when the server is back.
  }
}
async function loadMachine(): Promise<void> {
  // Off the rotation (Admin can hide it): nothing to ask for.
  if (!state.rotation.some((t) => t.screen === "machines") && params.get("screen") !== "machines") return;
  if (demo) {
    state.machine = sampleMachine();
    return;
  }
  try {
    const res = await fetch(`${API}/machine`);
    if (res.ok) state.machine = (await res.json()) as MachineStats;
  } catch {
    // Shown as unknown until it answers again.
  }
}
void loadMachine();
window.setInterval(() => void loadMachine(), 3000);

function refreshSoon(): void {
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => void loadSnapshot(), 8000);
}

let build: string | null = null;
const RETRY_MS = 3000;
function connect(): void {
  const query = new URLSearchParams({ ecran: pageId(), son: params.get("son") ?? "1" });
  const source = new EventSource(`${API}/events?${query.toString()}`);
  source.addEventListener("ready", (m: MessageEvent<string>) => {
    // A new version of the page after the container restarted: take it.
    build ??= m.data;
    if (m.data && m.data !== build) location.reload();
    state.online = true;
    void loadSnapshot();
  });
  source.addEventListener("event", (m: MessageEvent<string>) => {
    play(JSON.parse(m.data) as ScreenEvent);
  });
  source.addEventListener("refresh", refreshSoon);
  source.addEventListener("settings", (m: MessageEvent<string>) => {
    applySettings(JSON.parse(m.data) as PageSettings);
  });
  // Sent from Admin › Le direct.
  source.addEventListener("command", (m: MessageEvent<string>) => {
    if (m.data === "reload") location.reload();
    if (m.data === "test") play(sampleEvent("fragment"));
  });
  source.onerror = () => {
    if (state.online) state.offlineSince = Date.now();
    state.online = false;
    // A dropped stream reconnects by itself; a refused one (the site said 401 or 502) is closed for good.
    if (source.readyState !== EventSource.CLOSED) return;
    source.close();
    window.setTimeout(() => {
      void loadSnapshot();
      connect();
    }, RETRY_MS);
  };
}

if (demo) {
  state.online = true;
  void loadSnapshot();
} else {
  connect();
  window.setInterval(() => void loadSnapshot(), 60_000);
}
// A clean page every night, while it sleeps.
window.setInterval(() => {
  const d = new Date();
  if (d.getHours() === 4 && d.getMinutes() === 0) location.reload();
}, 60_000);

// ?screen=machines stays on one screen, to check it.
const pinned = ROTATION.find((s) => s === params.get("screen"));
if (pinned) {
  setScreen(pinned);
  state.trans = -9;
}

// ?play=fragment plays one event a second after loading, to check an animation.
const playParam = params.get("play");
const playKind = EVENT_KINDS.find((k) => k === playParam);
if (playKind) window.setTimeout(() => {
  play(sampleEvent(playKind));
}, 1000);

/* ---------- loop ---------- */
let nextDemo = 4;
function update(dt: number): void {
  advance(dt);
  stepParticles(dt);
  if (scene && T - scene.t0 > scene.s.dur) {
    scene = null;
    startNext();
  }
  if (state.moodUntil && T > state.moodUntil) {
    state.moodUntil = 0;
    state.mood = restingMood();
  }
  toasts = toasts.filter((o) => T - o.t0 < 4.2);
  if (isNight()) setScreen("nuit");
  else if (state.screen === "nuit") setScreen("veille");
  else if (!scene && !pinned && T > nextRotate) setScreen(nextScreen());
  if (demo && T > nextDemo) {
    nextDemo = T + rnd(8, 13);
    if (!scene) play(sampleEvent(pick(EVENT_KINDS)));
  }
}

/** Offline for a few seconds is a hiccup; longer, it says so. */
const showOffline = () => !state.online && Date.now() - state.offlineSince > 20_000;

function render(): void {
  main.globalAlpha = 1;
  rect(0, 0, W, H, C.bg);
  if (showOffline()) offline();
  else {
    drawScreen();
    const p = (T - state.trans) / 0.45;
    if (p < 1) {
      order.forEach((o, i) => {
        if (o > p) rect((i % 32) * 8, Math.floor(i / 32) * 8, 8, 8, o < p + 0.07 ? C.redDim : C.bg);
      });
      rect(0, Math.round(p * H), W, 1, C.red);
    }
    if (scene) scene.s.draw(T - scene.t0);
    drawParticles();
    drawToasts(toasts);
  }
  out.imageSmoothingEnabled = false;
  out.drawImage(lo, 0, 0, 1024, 600);
  if (bloomCtx) {
    bloomCtx.imageSmoothingEnabled = true;
    bloomCtx.clearRect(0, 0, 64, 38);
    bloomCtx.drawImage(lo, 0, 0, 64, 38);
    out.save();
    out.globalCompositeOperation = "lighter";
    out.globalAlpha = 0.26;
    out.imageSmoothingEnabled = true;
    out.drawImage(bloom, 0, 0, 1024, 600);
    out.restore();
  }
  out.drawImage(overlay, 0, 0);
  if (state.night.dim && isNight()) {
    out.fillStyle = "rgba(0,0,0,.45)";
    out.fillRect(0, 0, 1024, 600);
  }
}

let last = performance.now();
function frame(now: number): void {
  update(Math.min(0.05, (now - last) / 1000));
  last = now;
  render();
  requestAnimationFrame(frame);
}
state.offlineSince = Date.now();
requestAnimationFrame(frame);
