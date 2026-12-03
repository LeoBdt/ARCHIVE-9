import { EVENT_KINDS, type MachineStats, type ScreenEvent, type Snapshot } from "../shared/events.ts";
import { sampleAnalysis, sampleEvent, sampleMachine, sampleSnapshot } from "../shared/samples.ts";
import { drawToasts, toastFor, type Scene, type Toast } from "./animations.ts";
import { isEffect, type EffectName } from "./effects.ts";
import { advance, burst, C, clearParticles, ctx2d, drawParticles, H, mk, pick, rect, rnd, setCtx, shake, stepParticles, stepShake, T, W } from "./gfx.ts";
import { drawIntro, INTRO_END, introSounds, LT, newIntro } from "./intro.ts";
import { applySoundSettings, effect, introVoices, playing, setIntro, setNight, unlock } from "./player.ts";
import { isMilestone, knowCounts, MILESTONE_KEYS, milestoneOf, sampleMilestone, type Reached } from "./milestones.ts";
import { animationKey, plan, rarity, sky, type Planned } from "./scenes.ts";
import { drawScreen, offline } from "./screens.ts";
import { beforeReload, catchUp, deployStep, newVersion, resumeOnLoad, stopUpdate, testUpdate, updating } from "./update.ts";
import { soundButton } from "./soundButton.ts";
import { applySnapshot, isNightHour, record, restingMood, ROTATION, state, thinking, turnsFrom, type PageSettings, type ScreenName } from "./state.ts";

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

/** The scene on screen, the event it tells, and what it still has to play after it. */
let scene: { s: Scene; t0: number; key: EffectName; ev: ScreenEvent | null; rest: Planned[] } | null = null;
const queue: { ev: ScreenEvent; planned: Planned[] }[] = [];
/** Closer than this, two events fall together and only the rarest plays. */
const TOGETHER_S = 1.5;
let toasts: Toast[] = [];
/** The engine's clock already ran on the hub's door: this page counts from now. */
const START = T;
clearParticles();
state.screenT0 = START;
let nextRotate = START + 15;
const order = Array.from({ length: 32 * 19 }, () => Math.random());

const isNight = () => isNightHour(new Date().getHours(), state.night);

/** Reloaded by a new version in the middle of an update: no intro, the update goes on. */
const resumed = resumeOnLoad();
/** The intro plays once when the page opens, from the power-on; ?intro=0 skips it. */
let intro: { t0: number; s: ReturnType<typeof newIntro> } | null =
  resumed.skipIntro || params.get("intro") === "0" || params.has("screen") || params.has("play") || params.has("test") ? null : { t0: START, s: newIntro() };

/** Admin has one row for the budget, at 80 % and spent, and one for all the milestones. */
const setting = (key: string) => (key === "budgetFull" ? "budget" : isMilestone(key) ? "milestone" : key);
const imageOn = (key: string) => state.animations[setting(key)]?.image !== false;
const sound = (key: EffectName) => {
  effect(key, setting(key));
};
const playedOn = (ev: ScreenEvent, reached: Reached | null = null) => plan(ev, imageOn, reached);

/** Admin's « Tester » on one animation: its event when there is one, else its sound alone. */
function testAnimation(key: string): void {
  const at = new Date().toISOString();
  const tests: Partial<Record<string, () => ScreenEvent>> = {
    info: () => sampleAnalysis(3),
    burst: () => sampleAnalysis(7),
    firstFact: () => sampleAnalysis(1, true),
    skill: () => sampleEvent("skill"),
    relationUp: () => ({ kind: "relation", at, member: "Mira", delta: 2, affinity: 18 }),
    relationDown: () => ({ kind: "relation", at, member: "Mira", delta: -2, affinity: 14 }),
    midday: () => ({ kind: "reflection", at, label: 14.5, icon: "curious", mood: "Curieux, un peu fier de mes dossiers bien rangés.", midday: true }),
    evening: () => ({ kind: "reflection", at, label: 15, icon: "curious", mood: "Curieux, un peu fier de mes dossiers bien rangés.", midday: false }),
    tidy: () => sampleEvent("tidy"),
    fallback: () => sampleEvent("fallback"),
    newMember: () => sampleEvent("member"),
    budget: () => ({ kind: "budget", at, level: 80, spent: 0.81, limit: 1 }),
    budgetFull: () => ({ kind: "budget", at, level: 100, spent: 1.02, limit: 1 }),
    replies: () => sampleEvent("reply"),
  };
  // Admin's milestone row plays one of them; ?test=tower plays that one.
  const milestone = key === "milestone" ? MILESTONE_KEYS[Math.floor(Math.random() * MILESTONE_KEYS.length)] : isMilestone(key) ? key : null;
  // A test plays now, whatever was on screen.
  if (scene?.ev) toast(scene.ev);
  scene = null;
  stopUpdate();
  queue.length = 0;
  if (key === "version") {
    takeOver(testUpdate(), null, []);
    return;
  }
  const ev = tests[key]?.();
  if (milestone) startPlanned(null, [{ scene: sampleMilestone(milestone), key: milestone }]);
  else if (ev) play(ev);
  else if (key === "sunrise" || key === "sunset") skyScene(key === "sunrise");
  else if (isEffect(key)) effect(key);
}

/** The rotation's turn a screen plays in, the idle slot's other half included. */
const turnOf = (s: ScreenName) => state.rotation.find((t) => t.screen === s || t.alt?.screen === s);
/** How long a screen stays, from the settings; 15 s for one outside the rotation. */
const turnLength = (s: ScreenName) => {
  const turn = turnOf(s);
  return (turn?.alt?.screen === s ? turn.alt.seconds : turn?.seconds) ?? 15;
};
/** The idle slot plays the weather every other time it comes round. */
let weatherTurn = false;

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
  const at = turnOf(state.screen);
  const next = turns[at ? (turns.indexOf(at) + 1) % turns.length : 0];
  if (!next) return "archives";
  if (!next.alt) return next.screen;
  weatherTurn = !weatherTurn;
  return weatherTurn ? next.alt.screen : next.screen;
}

/** Admin › Le direct changed something: it applies right away. */
function applySettings(s: PageSettings): void {
  state.rotation = turnsFrom(s.rotation);
  if (s.reflections) state.reflections = s.reflections;
  // New hours aren't a sunrise or a sunset: the screen just switches, without a scene.
  if (!nightKnown || s.night.start !== state.night.start || s.night.end !== state.night.end) wasNight = null;
  nightKnown = true;
  state.night = { start: s.night.start, end: s.night.end, dim: s.night.dim, sunrise: s.night.sunrise !== false };
  state.animations = s.animations ?? {};
  if (s.milestones) state.milestones = s.milestones;
  if (s.ages) state.ages = s.ages;
  // The strip for replies and actions is silent unless Admin says otherwise.
  const effects: Record<string, boolean> = { replies: false, ...Object.fromEntries(Object.entries(state.animations).map(([k, v]) => [k, v.sound])) };
  const snd = s.sound ?? { music: true, musicVolume: 70, effectsVolume: 90, parts: {} };
  applySoundSettings({ ...snd, nightMute: s.night.mute !== false, effects });
  if (!pinned && state.screen !== "nuit" && !turnOf(state.screen)) setScreen(nextScreen());
  else nextRotate = Math.min(nextRotate, T + turnLength(state.screen));
}

function toast(ev: ScreenEvent): void {
  toasts.push(toastFor(ev, T));
  if (toasts.length > 2) toasts.shift();
  burst(W - 8, 128, 10, [C.text, C.red], [20, 60]);
}

/** The update takes the screen, whatever played; what it reaches (the medal) plays after it. */
function stopIntro(): void {
  if (!intro) return;
  intro = null;
  setIntro(false);
  state.screenT0 = T;
}

function takeOver(s: Scene, ev: ScreenEvent | null, rest: Planned[]): void {
  if (scene?.ev && scene.s !== s) toast(scene.ev);
  scene = { s, t0: T, key: "version", ev, rest };
}

/** A deployment's step, or a new version: the update starts, or goes on. */
function updateEvent(ev: Extract<ScreenEvent, { kind: "deploy" | "release" }>): void {
  const reached = milestoneOf(ev);
  if (ev.kind === "release") {
    record(ev, T);
    const snap = state.snap;
    // The site moves with every version: a strip is enough.
    if (ev.target === "site") {
      if (snap) snap.versions.site = ev.label;
      toast(ev);
      return;
    }
  }
  if (isNight() || !imageOn("version")) {
    if (ev.kind === "release") {
      toast(ev);
      effect(isNight() ? "replies" : "version", "version");
    }
    return;
  }
  const after: Planned[] = reached && imageOn(reached.key) ? [{ scene: reached.scene, key: reached.key }] : [];
  const started = ev.kind === "deploy" ? deployStep(ev) : newVersion(ev);
  if (started) takeOver(started, ev, after);
  else if (scene?.key === "version") scene.rest.push(...after);
}

function play(ev: ScreenEvent): void {
  if (ev.kind === "deploy" || ev.kind === "release") {
    updateEvent(ev);
    return;
  }
  // Seen even at night, so the counts stay right.
  const reached = milestoneOf(ev);
  record(ev, T);
  const key = animationKey(ev);
  const planned = isNight() ? [] : playedOn(ev, reached);
  if (!planned.length) {
    toast(ev);
    effect(isNight() ? "replies" : key, setting(key));
    return;
  }
  const lead = rarity(planned[0]?.key ?? key);
  // Two at once: the rarest plays, the other one becomes a strip.
  if (scene?.ev && !intro && T - scene.t0 < TOGETHER_S) {
    if (lead > rarity(scene.key)) {
      toast(scene.ev);
      startPlanned(ev, planned);
    } else toast(ev);
    return;
  }
  // During the intro or another scene, it waits its turn, the rarest first.
  if (scene || intro) {
    if (queue.length < QUEUE_MAX) {
      queue.push({ ev, planned });
      queue.sort((a, b) => rarity(b.planned[0]?.key ?? "info") - rarity(a.planned[0]?.key ?? "info"));
    } else toast(ev);
    return;
  }
  startPlanned(ev, planned);
}

function startPlanned(ev: ScreenEvent | null, planned: Planned[]): void {
  const [first, ...rest] = planned;
  if (!first) return;
  scene = { s: first.scene, t0: T, key: first.key, ev, rest };
  sound(first.key);
}

/** The scene ended: what it still had to play, or the next event waiting. */
function startNext(): void {
  const rest = scene?.rest ?? [];
  scene = null;
  if (rest.length) {
    startPlanned(null, rest);
    return;
  }
  const next = queue.shift();
  if (next) startPlanned(next.ev, next.planned);
}

/* ---------- data ---------- */
let refreshTimer = 0;
async function loadSnapshot(): Promise<void> {
  if (demo) {
    const snap = sampleSnapshot();
    applySnapshot(snap);
    knowCounts(snap.counts);
    return;
  }
  try {
    const res = await fetch(`${API}/snapshot`);
    if (res.status === 401 && LOGIN) location.assign(LOGIN);
    if (res.ok) {
      const snap = (await res.json()) as Snapshot;
      applySnapshot(snap);
      knowCounts(snap.counts);
      const going = catchUp(snap.update);
      if (going && (isNight() || !imageOn("version"))) stopUpdate();
      else if (going) {
        // An update going on outranks the intro: the screen is already on.
        stopIntro();
        takeOver(going, null, []);
      }
    }
  } catch {
    // The stream says when the server is back.
  }
}
async function loadMachine(): Promise<void> {
  // Off the rotation (Admin can hide it): nothing to ask for.
  if (!turnOf("machines") && params.get("screen") !== "machines") return;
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

/** The site's name for this page, to tell Admin what it plays. */
let screenId = "";
let reported = "";
function report(): void {
  const now = JSON.stringify({ id: screenId, ...playing() });
  if (!screenId || now === reported) return;
  reported = now;
  void fetch(`${API}/now`, { method: "POST", headers: { "content-type": "application/json" }, body: now }).catch(() => {
    reported = "";
  });
}

let build: string | null = null;
const RETRY_MS = 3000;
function connect(): void {
  const query = new URLSearchParams({ son: params.get("son") ?? "1" });
  const source = new EventSource(`${API}/events?${query.toString()}`);
  source.addEventListener("ready", (m: MessageEvent<string>) => {
    // A new version of the page after the container restarted: take it.
    build ??= m.data;
    if (m.data && m.data !== build) {
      beforeReload();
      location.reload();
    }
    state.online = true;
    void loadSnapshot();
  });
  source.addEventListener("event", (m: MessageEvent<string>) => {
    play(JSON.parse(m.data) as ScreenEvent);
  });
  source.addEventListener("refresh", refreshSoon);
  source.addEventListener("screen", (m: MessageEvent<string>) => {
    screenId = m.data;
    reported = "";
  });
  source.addEventListener("settings", (m: MessageEvent<string>) => {
    applySettings(JSON.parse(m.data) as PageSettings);
  });
  // Sent from Admin › Le direct.
  source.addEventListener("command", (m: MessageEvent<string>) => {
    if (m.data === "reload") location.reload();
    if (m.data === "test") play(sampleEvent("fragment"));
    // test:skill comes from Admin's animation table.
    if (m.data.startsWith("test:")) testAnimation(m.data.slice(5));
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
  // The workshop asks more often: the new version may come while the stream is down.
  window.setInterval(() => {
    if (updating()) void loadSnapshot();
  }, 10_000);
  window.setInterval(report, 5000);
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
// ?test=burst plays one animation of Admin's table, as its « Tester » does.
const testParam = params.get("test");
if (testParam) window.setTimeout(() => {
  testAnimation(testParam);
}, 1000);

/** The sunrise or the sunset, over whatever plays. */
function skyScene(rising: boolean): void {
  const key = rising ? "sunrise" : "sunset";
  if (!imageOn(key)) {
    effect(key);
    return;
  }
  if (scene?.ev) toast(scene.ev);
  startPlanned(null, [{ scene: sky(rising, rising ? state.night.end : state.night.start), key }]);
}

/* ---------- loop ---------- */
let nextDemo = START + 4;
let wasNight: boolean | null = null;
/** The night's hours come with the settings: until then, the page can't tell night from day. */
let nightKnown = demo;
let quietUntil: number | null = null;
/** Night falls or ends: the sunset or the sunrise, then the night's quiet. */
function nightChange(night: boolean): void {
  if (wasNight === night) return;
  const first = wasNight === null;
  wasNight = night;
  if (first) {
    setNight(night);
    return;
  }
  if (night) {
    if (state.night.sunrise) skyScene(false);
    // The sunset is heard before the quiet.
    quietUntil = T + 6;
  } else {
    quietUntil = null;
    setNight(false);
    if (state.night.sunrise) skyScene(true);
  }
}

function update(dt: number): void {
  advance(dt);
  stepParticles(dt);
  stepShake(dt);
  if (nightKnown) nightChange(isNight());
  if (quietUntil !== null && T > quietUntil) {
    quietUntil = null;
    setNight(true);
  }
  if (intro) {
    if (T - intro.t0 + LT.power < INTRO_END) return;
    intro = null;
    setIntro(false);
    state.screenT0 = T;
    nextRotate = T + turnLength(state.screen);
    startNext();
  }
  if (scene && T - scene.t0 > scene.s.dur) {
    startNext();
  }
  if (state.moodUntil && T > state.moodUntil) {
    state.moodUntil = 0;
    state.mood = restingMood();
  }
  toasts = toasts.filter((o) => T - o.t0 < 4.2);
  if (isNight()) setScreen("nuit");
  else if (state.screen === "nuit") setScreen("archives");
  else if (!pinned && turnOf("countdown") && thinking(new Date())) {
    // The hour of its reflection: the countdown waits with « je réfléchis… » until it comes.
    if (!scene) setScreen("countdown");
    nextRotate = T + turnLength("countdown");
  } else if (!scene && !pinned && T > nextRotate) {
    setScreen(nextScreen());
    effect("screen");
  }
  if (demo && T > nextDemo) {
    nextDemo = T + rnd(8, 13);
    if (!scene) play(sampleEvent(pick(EVENT_KINDS)));
  }
}

/** Offline for a few seconds is a hiccup; longer, it says so. */
/** During an update the site restarts: the workshop says so better than the offline notice. */
const showOffline = () => !state.online && Date.now() - state.offlineSince > 20_000 && !updating();

function render(): void {
  main.globalAlpha = 1;
  rect(0, 0, W, H, C.bg);
  main.save();
  if (shake > 0) main.translate(Math.round(rnd(-2, 2) * Math.min(1, shake * 4)), Math.round(rnd(-1, 1) * Math.min(1, shake * 4)));
  if (intro) {
    const tt = T - intro.t0 + LT.power;
    drawIntro(tt, intro.s);
    const s = intro.s;
    // Unheard, the timeline still moves on: a sound let through mid-intro doesn't play what it missed.
    if (playing().sound) introVoices(() => {
      introSounds(tt, s);
    });
    else s.prevT = tt;
    drawParticles();
  } else if (showOffline()) offline();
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
    // The room has its plate at the bottom for the last thing it did.
    if (state.screen !== "archives") drawToasts(toasts);
  }
  main.restore();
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
if (resumed.scene) takeOver(resumed.scene, null, []);
soundButton();
setIntro(intro !== null);
// The kiosk lets it play straight away; elsewhere the button waits for a click.
void unlock();
requestAnimationFrame(frame);
