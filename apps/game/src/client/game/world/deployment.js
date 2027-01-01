import { REDUCED, T, V } from "../engine/boot.js";
import { HEALTH } from "../data/server-data.js";
import { HASH, Vox, add, simT } from "../engine/three-setup.js";
import { feed } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { units } from "../actors/units.js";
import { EXT, archives, atelier, keep, printery, spells, treasury, tri, waiting } from "./castle.js";
import { ENGINE_KEEPERS, MACHINE } from "./engine-room.js";
import { chronicles } from "./chronicles-crypt.js";
import { movers, timers } from "../actors/people.js";
import { hms } from "../data/flows.js";
import { SKYV, applySky, mixLook, mkLook, skyCur } from "./sky.js";
import { KEEPER_AT } from "../ui/portraits.js";
import { LIVE } from "../data/live.js";
import { UPDATE } from "./deployment-hook.js";
import { fxDust, fxPop } from "../emotes/particles.js";
import { shaft, shaftSet } from "./show-light.js";
import { html, put } from "../../ui/html.ts";

/* ---------- the castle's own part when the bot goes away ----------
   An update (game/update/ leads it): the crate of the new version in the court, the scaffolding, the ARCHIVE that fall asleep and wake, and everything
   on its way that waits where it is. Its steps are the site's: pulled, restarting, awake, then up or failed (docs/self-hosting.md « Updates »).
   An outage, which is not one: no step announced it. The sky goes grey and flat, a strip says since when. Played from the owner's Options, or #outage,
   outage=lost|bot|back (that step kept on screen). */
const OUTAGE = [["lost", 0], ["bot", 16], ["back", 26]]; // seconds
const DEP_FR = { lost: "Plus de nouvelles", bot: "Le bot ne répond pas", back: "Revenu" };
const FEED = { lost: "plus de nouvelles du serveur", bot: "le site répond, pas le bot", back: "tout répond de nouveau" };
const RETRY = [2, 4, 8, 16, 30];
const DEP_SAY = {
  lost: (d) => `Je ne reçois plus rien du serveur depuis ${d.since}. Aucune mise à jour n'était annoncée : c'est une coupure. ${d.retry}`,
  bot: (d) => `Le site répond, mais le bot ne répond plus depuis ${d.since}. Je dors tant qu'il ne revient pas.`,
  back: (d) => `Revenu à ${d.backAt}. Je relis l'état du Royaume et tout reprend.`,
};
const CRATE = { x: 5.5, z: -5 };

// the outage's sky: grey, flat
const depLook = (sky, fog, hemi, sun, shadow, cloud, orb, stars, lamp) => { const l = mkLook(); sky.forEach((c, i) => l.sky[i].set(c)); l.fog.set(fog[0]); l.fogN = fog[1]; l.fogF = fog[2]; l.hemiC.set(hemi[0]); l.hemiG.set(hemi[1]); l.hemiI = hemi[2]; l.sunC.set(sun[0]); l.sunI = sun[1]; l.shadow = shadow; l.cloud.set(cloud); l.orb.set(orb); l.stars = stars; l.lamp = lamp; return l; };
let LOOK_OUT;
let DEP_BUILDINGS;
let foot, head, SAND, EARTH;
export let DEP;
const hmsAt = (ms) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" });
const easeC = (u) => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
const depAt = (id) => DEP.steps?.find((s) => s[0] === id)?.[1] ?? Infinity;
const depPhase = () => { let p = null; for (const [id, t] of DEP.steps) if (DEP.t >= t) p = id; return p; };

// scaffolding around each castle building: poles, ledgers every 2 m, planks every 4 m, the yellow and black tape at the foot.
// Built the first time a deployment plays; its own group, inside a wrapper
function scaffold(b) {
  const v = new Vox(), x0 = b.x0 - 1, z0 = b.z0 - 1, x1 = b.x0 + b.w + 1, z1 = b.z0 + b.d + 1, H = b.h + 1.2, pole = "#f0b030", wood = "#c9a66b";
  const along = (a, c) => { const n = Math.max(2, Math.round((c - a) / 3.2)); return Array.from({ length: n + 1 }, (_, i) => a + (i * (c - a)) / n); };
  for (const x of along(x0, x1)) for (const z of [z0, z1]) v.box(x - 0.15, 0, z - 0.15, 0.3, H, 0.3, pole);
  for (const z of along(z0, z1).slice(1, -1)) for (const x of [x0, x1]) v.box(x - 0.15, 0, z - 0.15, 0.3, H, 0.3, pole);
  for (let y = 2; y < H; y += 2) {
    v.box(x0 - 0.15, y, z0 - 0.15, x1 - x0 + 0.3, 0.22, 0.22, pole).box(x0 - 0.15, y, z1 - 0.15, x1 - x0 + 0.3, 0.22, 0.22, pole).box(x0 - 0.15, y, z0, 0.22, 0.22, z1 - z0, pole).box(x1 - 0.15, y, z0, 0.22, 0.22, z1 - z0, pole);
    if (y % 4 === 0) v.box(x0, y + 0.22, z0 + 0.15, x1 - x0, 0.14, 0.8, wood).box(x0, y + 0.22, z1 - 0.95, x1 - x0, 0.14, 0.8, wood).box(x0 + 0.15, y + 0.22, z0, 0.8, 0.14, z1 - z0, wood).box(x1 - 0.95, y + 0.22, z0, 0.8, 0.14, z1 - z0, wood);
  }
  // the yellow and black tape, at the foot and along the top
  for (const y of [0.9, Math.floor((H - 0.4) / 2) * 2 + 0.3]) for (let x = x0; x < x1 - 0.5; x += 1) v.box(x, y, z1 + 0.15, 0.5, 0.3, 0.05, "#ffc531", true).box(x + 0.5, y, z1 + 0.15, 0.5, 0.3, 0.05, "#16161c").box(x, y, z0 - 0.2, 0.5, 0.3, 0.05, "#ffc531", true).box(x + 0.5, y, z0 - 0.2, 0.5, 0.3, 0.05, "#16161c");
  const inner = v.build(false), wrap = new T.Group(); wrap.add(inner); add(wrap);
  inner.visible = false; return { b, inner, H };
}
// the delivery: a crate with the new version's name comes down a beam onto the courtyard (le direct's first act)
function mkCrate() {
  const v = new Vox(), g = new T.Group();
  v.box(-0.9, 0, -0.9, 1.8, 1.6, 1.8, "#8a6a3a").box(-0.95, 1.6, -0.95, 1.9, 0.14, 1.9, "#5a3a1e");
  for (let i = 0; i < 6; i++) { const c = i % 2 ? "#16161c" : "#ffc531", gl = !(i % 2); v.box(-0.9 + i * 0.3, 0.6, -0.94, 0.3, 0.4, 0.04, c, gl).box(-0.9 + i * 0.3, 0.6, 0.9, 0.3, 0.4, 0.04, c, gl).box(-0.94, 0.6, -0.9 + i * 0.3, 0.04, 0.4, 0.3, c, gl).box(0.9, 0.6, -0.9 + i * 0.3, 0.04, 0.4, 0.3, c, gl); }
  g.add(v.build());
  g.scale.setScalar(1.6); g.position.set(CRATE.x, 0, CRATE.z); g.visible = false; add(g); return { g, beam: shaft({ col: "#ffb52e" }) };
}
const DEP_X = { crate: null, strip: null };

// run: an update, whose steps game/update/ writes as they are told; outage: a cut, played from start to end
export function deployStart(mode, freeze = null) {
  if (DEP.mode) deployEnd();
  if (mode === "run") { DEP.scafs ??= DEP_BUILDINGS.map(scaffold); DEP_X.crate ??= mkCrate(); }
  Object.assign(DEP, { mode, steps: mode === "outage" ? OUTAGE : [], t: 0, prev: -1, frozen: !!freeze, times: {}, startedAt: Date.now(), lastAt: simT, hold: false, sk: -1 });
  if (freeze) {
    DEP.t = depAt(freeze) + { lost: 7, bot: 3, back: 1.5 }[freeze]; DEP.prev = DEP.t;
    for (const [id, t] of DEP.steps) if (t <= DEP.t) DEP.times[id] = hmsAt(DEP.startedAt - (DEP.t - t) * 1000);
  }
  document.body.classList.toggle("dep-out", mode === "outage");
}
// everything back as it was: what was held moves again, nothing made up stays
export function deployEnd() {
  const out = DEP.mode === "outage"; for (const m of DEP.held) movers.add(m); DEP.held.clear();
  for (const s of DEP.scafs ?? []) s.inner.visible = false;
  if (DEP_X.crate) { DEP_X.crate.g.visible = false; DEP_X.crate.beam.visible = false; }
  DEP.crateLbl?.kill(); DEP.crateLbl = null;
  if (out) { applySky(skyCur); MACHINE.known = true; HEALTH[0][1] = "connecté"; } MACHINE.services.forEach((s) => (s.ok = true));
  document.body.classList.remove("dep-out"); DEP_X.strip?.classList.remove("on");
  DEP.mode = null; DEP.hold = false;
}
const DEP_SLEEP = [1, 2, 3, 4, 5, 6, 7, 8, 9]; // ARCHIVE-9 falls asleep last, wakes first
export function deployTick(dt) {
  UPDATE.tick?.(dt);
  if (!DEP.mode) return;
  const d = DEP, run = d.mode === "run"; if (!d.frozen) d.t += dt;
  const t = d.t, end = run ? Math.min(depAt("up"), depAt("failed")) : depAt("back");
  // nothing moves for the bot while it is away (or while the game is cut off): what was on its way waits where it is
  const hold = run ? t >= depAt("restarting") && t < Math.min(depAt("awake"), end) : t < end;
  if (hold) {
    for (const m of movers) { const u = m.o.userData; if (u.tr || u.kind || u.unit != null) { movers.delete(m); d.held.add(m); } }
    if (!run) for (const x of timers) x.t += dt; // (an update lasts a minute: what you play goes on)
    LIVE.hold?.(dt);
    if (!d.hold) Object.assign(d, { spin0: EXT.spin, spinA0: EXT.spinA, wheel0: treasury.wheel.rotation.x });
    EXT.spin = d.spin0; EXT.spinA = d.spinA0; EXT.cogM.rotation.z = EXT.spin; EXT.cogA.rotation.z = EXT.spinA; treasury.wheel.rotation.x = d.wheel0;
  } else if (d.hold) { for (const m of d.held) movers.add(m); d.held.clear(); }
  d.hold = hold;
  // the units fall asleep one by one (eyes off, no bob), and wake up the other way round
  const sleepAt = run ? depAt("restarting") + 0.3 : depAt("bot"), wakeAt = run ? Math.min(depAt("awake"), end) : end, gap = run ? 0.35 : 0.15;
  for (const u of units) {
    const n = u.userData.unit, i = DEP_SLEEP.indexOf(n), w = n === 9 ? 0 : n;
    if (t >= sleepAt + i * gap && t < wakeAt + w * 0.2) { u.userData.eyes.visible = false; u.userData.body.position.y = -0.04; }
  }
  if (t >= sleepAt + 8 * gap && t < wakeAt) keep.eye.visible = false;
  if (run) { works(t, end); MACHINE.services[1].ok = !hold; } else outage(t, end);
}
const puff = (n, sp) => fxDust(CRATE.x, 0.1, CRATE.z, n, sp, SAND, EARTH, 0.11);
function works(t, end) {
  const d = DEP, c = DEP_X.crate, on = t < end + 0.4;
  // the scaffolding rises from the ground with the restart, building after building, and sinks once the site is back
  d.scafs.forEach((s, i) => { const up = easeC((t - depAt("restarting") - i * 0.25) / (REDUCED ? 0.01 : 1.6)) * (1 - easeC((t - end - 0.5 - i * 0.2) / (REDUCED ? 0.01 : 1.4))); s.inner.visible = up > 0.001; s.inner.position.y = -(s.H + 0.5) * (1 - up); });
  // the delivery comes down its beam in 2.5 s, waits on the courtyard, goes in a puff and sparks once it is over
  if (c.g.visible && !on) { puff(14, 2.4); fxPop(head.set(CRATE.x, 1.6, CRATE.z), "#ffb52e", 30, 5, true); }
  const y = REDUCED ? 0 : 30 * (1 - easeC(t / 2.5)); if (c.g.visible && c.y > 0.05 && y <= 0.05) puff(16, 2.6); c.y = y;
  c.g.visible = on; c.g.position.y = y; shaftSet(c.beam, foot.set(CRATE.x, 0.1, CRATE.z), head.set(CRATE.x, 70, CRATE.z), 1.5, on ? 0.8 * (1 - easeC((t - 2.5) / 1.5)) : 0, t, 30);
  if (!on && d.crateLbl) { d.crateLbl.kill(); d.crateLbl = null; }
}
function outage(t, end) {
  const d = DEP, ph = depPhase();
  for (const [id, at] of d.steps) if (d.prev < at && t >= at) { d.times[id] = hms(); feed(`Coupure : ${FEED[id]}`); if (id === "back") snd("magic_3", keep.mouth, 0.7); } d.prev = t;
  // the sky: in over 2 s, back over 3 s once it is over
  const k = easeC(t / 2) * (1 - easeC((t - end) / 3));
  if (Math.abs(k - d.sk) > 0.002 || (k > 0 && SKYV.settle > 0)) { d.sk = k; if (k > 0.002) { const L = LOOK_OUT; L.dir.copy(skyCur.dir); L.disc.copy(skyCur.disc); L.discS = skyCur.discS; mixLook(d.look, skyCur, L, k); d.look.up = skyCur.up; applySky(d.look); } else applySky(skyCur); }
  // what the boiler knows
  MACHINE.known = t >= depAt("bot"); MACHINE.services[1].ok = t >= end; HEALTH[0][1] = t >= end ? "connecté" : t >= depAt("bot") ? "déconnecté, le bot ne répond pas" : "pas de nouvelles";
  depStrip(ph); if (!d.frozen && t > end + 9) deployEnd(); // (the strip is read by then)
}
// the strip under the top bar: the steps with their times, and what ARCHIVE-9 says (redrawn only when it changes)
function depStrip(ph) {
  const d = DEP, el = (DEP_X.strip ??= Object.assign(document.createElement("div"), { id: "maj", className: "hud px out" }));
  if (!el.parentNode) document.body.append(el);
  let retry = "";
  if (ph === "lost") { let at = 0; for (const s of RETRY) { if (at + s > d.t) { retry = `Nouvel essai dans ${Math.ceil(at + s - d.t)} s.`; break; } at += s; } retry ||= "Nouvel essai toutes les 30 s."; }
  const words = { ...d, since: d.times[d.steps[0][0]] ?? hms(), retry, backAt: d.times.back ?? hms() }, say = ph ? DEP_SAY[ph](words) : "";
  const steps = d.steps.map(([id]) => html`<li class="${id === ph ? "now" : d.times[id] ? "done" : ""}">${DEP_FR[id]}${d.times[id] ? html`<i>${d.times[id]}</i>` : ""}</li>`);
  const h = html`<h4>Coupure</h4><ol>${steps}</ol><p>${say}</p>`;
  if (String(h) !== d.strip) { d.strip = String(h); put(el, h); }
  el.classList.add("on");
}
// the made-up life's « new version » (dev/made-up-life.js): with #autodeploy, at most one every 10 minutes
export function deployAuto() { if (HASH.includes("autodeploy") && !DEP.mode && simT - DEP.lastAt > 600) UPDATE.start?.("run"); }

export function init() {
foot = V(0, 0, 0); head = V(0, 0, 0); SAND = new T.Color("#cdb98f"); EARTH = new T.Color("#8d7a58");
// the engine room's voices
Object.assign(KEEPER_AT, ENGINE_KEEPERS);
LOOK_OUT = depLook(["#3a3d45", "#5d6270", "#8d929c"], ["#7d828c", 70, 340], ["#c8ccd4", "#2a2c30", 0.75], ["#c8ccd4", 0.35], 0.15, "#8d929c", "#c8ccd4", 0, 0.2);
DEP_BUILDINGS = [keep, tri, waiting, atelier, archives, treasury, printery, spells, chronicles];
DEP = { mode: null, held: new Set(), look: mkLook(), sk: 0, lastAt: -1e9, scafs: null, strip: "" };
const om = /(?:^#|&)outage(?:=(\w+))?(?=&|$)/.exec(HASH); if (om) deployStart("outage", OUTAGE.some((s) => s[0] === om[1]) ? om[1] : null);
}
