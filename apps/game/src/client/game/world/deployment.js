import { $, REDUCED, T, V } from "../engine/boot.js";
import { HEALTH, RELEASES, VERSIONS } from "../data/server-data.js";
import { HASH, S, UNIT, Vox, add, mesh, simT } from "../engine/three-setup.js";
import { feed, label } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { units } from "../actors/units.js";
import { A9, EXT, archives, atelier, keep, printery, spells, treasury, tri, waiting } from "./castle.js";
import { ENGINE_KEEPERS, MACHINE } from "./engine-room.js";
import { CH_LECT, chronicleAdd, chronicles } from "./chronicles-crypt.js";
import { after, movers, timers } from "../actors/people.js";
import { FLOWS, P, burst, fly, gone, hms, made, stage, thing, trace, walk } from "../data/flows.js";
import { SKYV, applySky, mixLook, mkLook, skyCur } from "./sky.js";
import { optTab, toggleOpts } from "../ui/options.js";
import { KEEPER_AT } from "../ui/portraits.js";
import { LIVE } from "../data/live.js";
import { UPDATE } from "./deployment-hook.js";
import { add as addHtml, html, put } from "../../ui/html.ts";

const STARTS = ["No", "Ka", "Mi", "Ve", "Sy", "Lu", "Ny", "Sa", "Zé", "Ta", "Ri", "Ko", "Né", "Da", "Fi", "Ro"];
const MIDDLES = ["va", "li", "ra", "lè", "ru", "ly", "na", "ma", "no", "se", "ta", "vo", "ri", "ze", "mé", "lo"];
const ENDS = ["he", "ro", "ne", "re", "lo", "ra", "xa", "ny", "ka", "ve", "mi", "sé", "no", "ry", "za", "té"];
// packages/core/src/version.ts: the same commit always gives the same word
const versionName = (sha) => { const [a, b, c] = [0, 2, 4].map((i) => parseInt(sha.slice(i, i + 2), 16)); return STARTS[a % 16] + MIDDLES[b % 16] + ENDS[c % 16]; };
// the test's own timings (seconds): about what a real one takes, the bot's restart and the site's swap made shorter
const DEP_RUNS = {
  run: [["pulled", 0], ["restarting", 5], ["awake", 13], ["swap", 16], ["up", 18], ["release", 21]],
  fail: [["pulled", 0], ["restarting", 5], ["awake", 13], ["failed", 19], ["release", 21]],
  outage: [["lost", 0], ["bot", 16], ["back", 26]],
};
const DEP_FR = { pulled: "Livraison", restarting: "Redémarrage", awake: "Réveil du bot", swap: "Le site change", up: "En ligne", failed: "Le site a échoué", release: "Nouveau registre", lost: "Plus de nouvelles", bot: "Le bot ne répond pas", back: "Revenu" };
const RETRY = [2, 4, 8, 16, 30];
const DEP_SAY = {
  pulled: (d) => `Une nouvelle version de moi vient d'arriver sur le serveur : ${d.name}. Je redémarre dans quelques secondes.`,
  restarting: () => "Je redémarre. Pendant quelques secondes je ne lis plus rien : le Royaume se fige et m'attend.",
  awake: (d) => `Me revoilà, en ${d.name}. Le site passe à la nouvelle version à son tour.`,
  swap: () => "Le site change de version : la connexion saute deux secondes, je la reprends tout seul.",
  up: () => "Mise à jour finie, tout répond.",
  failed: (d) => `Le nouveau site n'a pas démarré, l'ancien reste en place. Moi, je tourne déjà en ${d.name}.`,
  release: (d) => `Mon registre part à la maison des chroniques : tout ce qui change avec ${d.name}.`,
  lost: (d) => `Je ne reçois plus rien du serveur depuis ${d.since}. Aucune mise à jour n'était annoncée : c'est une coupure. ${d.retry}`,
  bot: (d) => `Le site répond, mais le bot ne répond plus depuis ${d.since}. Je dors tant qu'il ne revient pas.`,
  back: (d) => `Revenu à ${d.backAt}. Je relis l'état du Royaume et tout reprend.`,
};

// the work-site sky (amber, lamps lit) and the outage's (grey, flat)
const depLook = (sky, fog, hemi, sun, shadow, cloud, orb, stars, lamp) => { const l = mkLook(); sky.forEach((c, i) => l.sky[i].set(c)); l.fog.set(fog[0]); l.fogN = fog[1]; l.fogF = fog[2]; l.hemiC.set(hemi[0]); l.hemiG.set(hemi[1]); l.hemiI = hemi[2]; l.sunC.set(sun[0]); l.sunI = sun[1]; l.shadow = shadow; l.cloud.set(cloud); l.orb.set(orb); l.stars = stars; l.lamp = lamp; return l; };
let LOOK_WORK;
let LOOK_OUT;
let DEP_BUILDINGS;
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
  const beam = mesh(0.6, 40, 0.6, "#ffc531", true); beam.material.transparent = true; beam.material.opacity = 0.35; beam.material.depthWrite = false; beam.position.y = 21.7; g.add(beam);
  g.scale.setScalar(1.6); g.position.set(5.5, 0, -5); g.visible = false; add(g); return { g, beam };
}
// the light that sweeps the kingdom when everything is back: a ring from the keep, a pillar over it
function mkSweep() {
  const mat = () => new T.MeshBasicMaterial({ color: "#fff3c4", transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
  const ring = new T.Mesh(new T.RingGeometry(0.9, 1, 64), mat()); ring.rotation.x = -Math.PI / 2; ring.position.set(0, 1, -27);
  const high = new T.Mesh(ring.geometry, mat()); high.rotation.x = -Math.PI / 2; high.position.set(0, 12, -27);
  const pillar = new T.Mesh(UNIT, mat()); pillar.scale.set(4, 90, 4); pillar.position.set(0, 45, -27);
  for (const m of [ring, high, pillar]) { m.visible = false; add(m); }
  return { ring, high, pillar };
}
const DEP_X = { crate: null, sweep: null, strip: null };

export function deployStart(mode, freeze = null) {
  if (UPDATE.start && !UPDATE.on && mode !== "outage") return void UPDATE.start(mode);
  if (DEP.mode) deployEnd();
  const sha = Array.from({ length: 40 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  DEP.scafs ??= DEP_BUILDINGS.map(scaffold); DEP_X.crate ??= mkCrate(); DEP_X.sweep ??= mkSweep();
  Object.assign(DEP, { mode, steps: DEP_RUNS[mode], t: 0, prev: -1, frozen: !!freeze, sha, name: versionName(sha), label: `${versionName(sha)} (${sha.slice(0, 7)})`, from: VERSIONS[0][1], times: {}, courier: null, done: false, lastAt: simT, startedAt: Date.now(), hold: false, sk: -1 });
  if (freeze) {
    // a step kept on screen: its visuals settled (the sweep halfway, the courier on the road), the clock stopped
    const t0 = depAt(freeze); DEP.t = t0 + ({ swap: 1, up: 1, release: 2.2, failed: 2.5, lost: 7, bot: 3, back: 1.5 }[freeze] ?? 3); DEP.prev = DEP.t;
    for (const [id, t] of DEP.steps) if (t <= DEP.t) DEP.times[id] = hmsAt(DEP.startedAt - (DEP.t - t) * 1000);
    if (DEP.t >= depAt("release")) depCourier(true);
    if (mode !== "outage" && DEP.t < Math.min(depAt("up"), depAt("failed"))) DEP.crateLbl = label(`${DEP.name} · ${sha.slice(0, 7)}`, V(5.5, 4.2, -5), "ev", () => !S.st, 140);
  }
  document.body.classList.add(mode === "outage" ? "dep-out" : "dep-work");
}
// everything back as it was: what was held moves again, nothing made up stays
export function deployEnd() {
  for (const m of DEP.held) movers.add(m); DEP.held.clear();
  for (const s of DEP.scafs ?? []) s.inner.visible = false;
  if (DEP_X.crate) DEP_X.crate.g.visible = false; if (DEP_X.sweep) for (const m of Object.values(DEP_X.sweep)) m.visible = false;
  if (DEP.courier && !DEP.courier.arrived) { DEP.courier.lbl.kill(); gone(DEP.courier.o); }
  if (DEP.crateLbl) DEP.crateLbl.kill(); DEP.crateLbl = null;
  if (!UPDATE.on) { applySky(skyCur); Object.assign(MACHINE, { known: true, boost: 0 }); MACHINE.services.forEach((s) => (s.ok = true)); HEALTH[0][1] = "connecté"; }
  document.body.classList.remove("dep-out", "dep-work", "dep-swap"); DEP_X.strip?.classList.remove("on");
  DEP.mode = null; DEP.hold = false; DEP.courier = null; depCheck("fini");
}
// depcheck: the state of a deployment in body[data-dep], to read it headless
function depCheck(ph) {
  if (!HASH.includes("depcheck")) return;
  document.body.dataset.dep = JSON.stringify({ ph, t: +(DEP.t ?? 0).toFixed(1), held: DEP.held.size, movers: movers.size, scaf: (DEP.scafs ?? []).filter((s) => s.inner.visible).length, crate: !!DEP_X.crate?.g.visible, sky: +DEP.sk.toFixed(2), asleep: units.filter((u) => !u.userData.eyes.visible).length, core: VERSIONS[0][1], rel: RELEASES[0]?.label, bot: MACHINE.services[1].ok, known: MACHINE.known, discord: HEALTH[0][1], strip: DEP_X.strip?.className, courier: DEP.courier ? DEP.courier.o.position.toArray().map((n) => +n.toFixed(1)) : null });
}
// the register of the new version, carried from the throne to the chronicles; parked = kept halfway for #deploy=release
function depCourier(parked = false) {
  const o = thing("book", parked ? V(0, 0.8, 44) : keep.mouth.clone(), {}); o.userData.spin = true;
  o.userData.tip = () => `Le registre de ${DEP.name}`; o.userData.cap = () => html`Le registre de <span class=k>${DEP.name}</span> part à la maison des chroniques`;
  const tr = trace(o, "release", `Registre de ${DEP.name}`, [["Version", DEP.label], ["Avant", DEP.from], ["Source", "releases, écrit par le bot à son démarrage"]], chronicles.name); stage(tr, "write"); stage(tr, "road");
  made(tr, "Voir les trois pupitres", { st: chronicles.now });
  const lbl = label(`Registre de ${DEP.name}`, o.position, "ev", () => !S.st, 160);
  const c = (DEP.courier = { o, tr, lbl, arrived: false }), path = [P(0, -20), P(0, -14), P(0, -9), P(4, -2), P(4.6, 12), P(1, 30), P(0, 44), P(0, 58), P(0, 100), P(0, 140), P(-2.5, 147), P(-8, 147), P(-12, 147), P(CH_LECT.x + CH_LECT.pitch, 148.4), P(CH_LECT.x + CH_LECT.pitch, CH_LECT.z - 0.6, 1.6)];
  if (parked) return c;
  fly(o, P(0, -27), 0.7, 0.6, () => walk(o, path, 14, () => {
    c.arrived = true; lbl.kill(); stage(tr, "shelf"); chronicleAdd("core", DEP.name); VERSIONS[0][1] = DEP.name; A9[8].userData.busyAt = simT;
    burst(o.position, "#ff4757", 10, 2.6); snd("bell_4", o.position, 0.8); feed(`Nouvelle version du cœur : ${DEP.name}`);
    const l = label(`Nouvelle version : ${DEP.name}`, V(-18, 9, 147), "ev", () => !S.st, 120); after(8, () => l.kill());
    gone(o, `${DEP.name} rangé à la maison des chroniques`);
  }));
  return c;
}
// a step reached while it plays (not when one is kept on screen): bells, the feed, the one-off things
function depStep(id) {
  if (UPDATE.on) return;
  DEP.times[id] = hms(); const d = DEP, belfry = V(waiting.belfry.x0 + 2, waiting.belfry.h, waiting.belfry.z0 + 2);
  const F_ = { pulled: "les images sont téléchargées", restarting: "le bot redémarre", awake: `le bot est revenu en ${d.name}`, swap: "le site passe à la nouvelle version", up: "tout répond", failed: "le nouveau site n'a pas démarré, l'ancien reste", lost: "plus de nouvelles du serveur", bot: "le site répond, pas le bot", back: "tout répond de nouveau" };
  if (F_[id]) feed(`${d.mode === "outage" ? "Coupure" : "Mise à jour"} : ${F_[id]}`);
  if (id === "pulled") { snd("bell_4", belfry, 1); d.crateLbl = label(`${d.name} · ${d.sha.slice(0, 7)}`, V(5.5, 4.2, -5), "ev", () => !S.st, 140); }
  if (id === "restarting") { for (let i = 0; i < 3; i++) after(i * 0.7, () => snd("bell_3", belfry, 1)); snd("acc_anvil", V(5.5, 1, -5), 0.8); }
  if (id === "awake" || id === "back") snd("magic_3", keep.mouth, 0.7);
  if (id === "swap") snd("metalLatch", null, 0.6);
  if (id === "up") { snd("bell_4", belfry, 1); after(0.5, () => snd("bell_4", belfry, 0.8)); const f = $("#flash"); f.className = ""; void f.offsetWidth; f.className = "on"; }
  if (id === "failed") { snd("bell_3", belfry, 0.6, 0.7); burst(keep.mouth, "#ff4757", 14, 3); }
  if (id === "release" && !d.courier) depCourier();
}
const DEP_SLEEP = [1, 2, 3, 4, 5, 6, 7, 8, 9]; // ARCHIVE-9 falls asleep last, wakes first
export function deployTick(dt) {
  UPDATE.tick?.(dt);
  if (!DEP.mode) return;
  const d = DEP, run = d.mode !== "outage";
  if (!d.frozen) { d.t += dt; for (const [id, t] of d.steps) if (d.prev < t && d.t >= t) depStep(id); d.prev = d.t; }
  const t = d.t, ph = depPhase(), end = run ? Math.min(depAt("up"), depAt("failed")) : depAt("back");
  // the sky: in over 4 s, back over 3 s once it is over
  const k = run ? easeC(t / 4) * (1 - easeC((t - end) / 3)) : easeC(t / 2) * (1 - easeC((t - end) / 3));
  if (UPDATE.on) d.sk = 0; else if (Math.abs(k - d.sk) > 0.002 || (k > 0 && SKYV.settle > 0)) { d.sk = k; if (k > 0.002) { const L = run ? LOOK_WORK : LOOK_OUT; L.dir.copy(skyCur.dir); L.disc.copy(skyCur.disc); L.discS = skyCur.discS; mixLook(d.look, skyCur, L, k); d.look.up = skyCur.up; applySky(d.look); } else applySky(skyCur); }
  // nothing moves for the bot while it is away (or while the game is cut off): what was on its way waits where it is
  const hold = run ? (t >= depAt("restarting") && t < depAt("awake")) || (t >= depAt("swap") && t < depAt("up")) : t < end;
  if (hold) {
    for (const m of movers) { const u = m.o.userData; if (u.tr || u.kind || u.unit != null) { movers.delete(m); d.held.add(m); } }
    if (!UPDATE.on) for (const x of timers) x.t += dt; // (a real one lasts a minute: what you play goes on)
    LIVE.hold?.(dt);
    if (!d.hold) Object.assign(d, { spin0: EXT.spin, spinA0: EXT.spinA, wheel0: treasury.wheel.rotation.x });
    EXT.spin = d.spin0; EXT.spinA = d.spinA0; EXT.cogM.rotation.z = EXT.spin; EXT.cogA.rotation.z = EXT.spinA; treasury.wheel.rotation.x = d.wheel0;
  } else if (d.hold) { for (const m of d.held) movers.add(m); d.held.clear(); }
  d.hold = hold;
  // the units fall asleep one by one (eyes off, no bob), and wake up the other way round
  const sleepAt = run ? depAt("restarting") + 0.3 : depAt("bot"), wakeAt = run ? depAt("awake") : end, gap = run ? 0.35 : 0.15;
  for (const u of units) {
    const n = u.userData.unit, i = DEP_SLEEP.indexOf(n), w = n === 9 ? 0 : n;
    if (t >= sleepAt + i * gap && t < wakeAt + w * 0.2) { u.userData.eyes.visible = false; u.userData.body.position.y = -0.04; }
  }
  if (t >= sleepAt + 8 * gap && t < wakeAt) keep.eye.visible = false;
  // the scaffolding rises from the ground with the restart, building after building, and sinks once the site is back
  if (run) d.scafs.forEach((s, i) => { const up = easeC((t - depAt("restarting") - i * 0.25) / (REDUCED ? 0.01 : 1.6)) * (1 - easeC((t - end - 0.5 - i * 0.2) / (REDUCED ? 0.01 : 1.4))); s.inner.visible = up > 0.001; s.inner.position.y = -(s.H + 0.5) * (1 - up); });
  // the delivery comes down its beam in 2.5 s, waits on the courtyard, goes in a burst once the site is back
  if (run && DEP_X.crate) { const c = DEP_X.crate, on = t < end + 0.4; if (c.g.visible && !on && !d.frozen) burst(c.g.position.clone().setY(1), "#ffc531", 16, 3); c.g.visible = on; c.g.position.y = 30 * (1 - easeC(t / 2.5)); c.beam.material.opacity = 0.35 * (1 - easeC((t - 2.5) / 1.5)); c.beam.visible = c.beam.material.opacity > 0.01; if (!on && d.crateLbl) { d.crateLbl.kill(); d.crateLbl = null; } }
  // the sweep of light when everything answers again
  if (DEP_X.sweep && !UPDATE.on) { const s = DEP_X.sweep, u = t - depAt("up"), on = u >= 0 && u < 2.8; for (const m of Object.values(s)) m.visible = on; if (on) { const r = 4 + easeC(u / 2.6) * 150; s.ring.scale.setScalar(r); s.high.scale.setScalar(r * 0.8); s.ring.material.opacity = s.high.material.opacity = 0.9 * (1 - u / 2.8); s.pillar.material.opacity = 0.6 * (1 - u / 2.8); } }
  if (UPDATE.on) { MACHINE.services[1].ok = !hold; return; }
  // what the HUD and the boiler know
  document.body.classList.toggle("dep-swap", ph === "swap");
  if (run) { MACHINE.known = true; MACHINE.services[1].ok = !(t >= depAt("restarting") && t < depAt("awake")); MACHINE.boost = t >= depAt("restarting") && t < depAt("awake") + 2 ? 45 : 0; HEALTH[0][1] = MACHINE.services[1].ok ? "connecté" : "déconnecté, il redémarre"; }
  else { MACHINE.known = t >= depAt("bot"); MACHINE.services[1].ok = t >= end; HEALTH[0][1] = t >= end ? "connecté" : t >= depAt("bot") ? "déconnecté, le bot ne répond pas" : "pas de nouvelles"; }
  depStrip(ph); depCheck(ph);
  // over: the strip stays a few seconds, then all goes back (a kept step stays on screen)
  const over = run ? (d.courier ? d.courier.arrived : t > depAt("release") + 30) && t > end + 4 : t > end + 6;
  if (over && !d.frozen) { if ((d.doneAt ??= t) && t - d.doneAt > 3) deployEnd(); } else d.doneAt = null;
}
// the strip under the top bar: the steps with their times, and what ARCHIVE-9 says (redrawn only when it changes)
function depStrip(ph) {
  const d = DEP, el = (DEP_X.strip ??= Object.assign(document.createElement("div"), { id: "maj", className: "hud px" }));
  if (!el.parentNode) document.body.append(el);
  let retry = "";
  if (ph === "lost") { let at = 0; for (const s of RETRY) { if (at + s > d.t) { retry = `Nouvel essai dans ${Math.ceil(at + s - d.t)} s.`; break; } at += s; } retry ||= "Nouvel essai toutes les 30 s."; }
  const words = { ...d, since: d.times[d.steps[0][0]] ?? hms(), retry, backAt: d.times.back ?? hms() }, say = ph ? DEP_SAY[ph](words) : "";
  const steps = d.steps.map(([id]) => html`<li class="${id === ph ? (id === "failed" ? "bad" : "now") : d.times[id] ? "done" : ""}">${DEP_FR[id]}${d.times[id] ? html`<i>${d.times[id]}</i>` : ""}</li>`);
  const h = html`<h4>${d.mode === "outage" ? "Coupure" : `Mise à jour : ${d.label}`}</h4><ol>${steps}</ol><p>${say}</p>`;
  if (String(h) !== d.strip) { d.strip = String(h); put(el, h); }
  el.classList.toggle("out", d.mode === "outage"); el.classList.add("on");
}
// the game's own « new version » event (55-flows.js) only comes with a deployment now: with #autodeploy, at most one every 10 minutes
export function deployAuto() { if (HASH.includes("autodeploy") && !DEP.mode && simT - DEP.lastAt > 600) deployStart("run"); }

export function init() {
/* ---------- a deployment seen from the kingdom, and a plain outage (which is not one) ----------
   What really happens (docs/self-hosting.md « Updates »: a job on the host checks main every minute, and deploys only once the bot,
   web and screen images carry the same commit):
   1. git pull, docker compose pull bot web screen           → deploy_steps (sha, "pulled")
   2. a 5 s pause, so the delivery can be seen               → deploy_steps "restarting"
   3. docker compose up -d --wait bot screen: the bot stops, migrates, starts again. At start it writes settings.botVersion =
      { label: « Novahe (a1b2c3d) », startedAt } (NOTIFY settings), then recordRelease writes its row in releases (GitHub compare
      and the changelog model: it can land before or after step 6; the game holds its courier until the site is back)
   4. a second web starts next to the old one; the job waits for it to be healthy, then 5 s
   5. docker stop -t 40 on the old web: it closes its /api/live streams at once, the page reconnects through Caddy to the new one
   6. deploy_steps "up", or "failed" (the new site never got healthy: it is removed and the old one stays; the bot is already new)
   The steps put the game in « update » mode, so the cut of step 5 is expected: a reconnect, not an outage. An outage is a cut, or
   the bot down in GET /api/screen/machine (services, name bot), with no "restarting" step in the last 15 minutes. Steps for the
   version already running (its containers swapped again) are left out, as le direct does.
   Missing in prod for the game to know all this:
   - deploy_steps is not in LIVE_TYPES (apps/web/src/server/live.ts): add it, so /api/live sends « change: deploy_steps »;
   - a route that reads them, GET /api/update: the screen's readUpdate(sql) (apps/screen/src/server/feed.ts), steps of the last
     15 minutes and the core release;
   - /api/live's « ready » carries no build id (le direct's /events has one): add it, so the game sees the new site and reloads
     itself, keeping this state in sessionStorage;
   - nothing reads the bot's health from the game yet: poll GET /api/screen/machine while the stream is up and nothing comes.
   After a cut the game tries again after 2, 4, 8 and 16 s, then every 30 s.
   Tests: Options → « Tester une mise à jour » (and a failed one, and an outage); #deploy (or deploy=run), deploy=fail, deploy=<step>
   keeps that step on screen (pulled restarting awake swap up release failed); #outage, outage=lost|bot|back; #autodeploy lets the
   game's own « new version » event start one, at most every 10 minutes. */
// the engine room's voices (43-engine-room.js runs before 78-say.js)
Object.assign(KEEPER_AT, ENGINE_KEEPERS);
FLOWS.release = { name: "Version", col: "#ff4757", pic: "book", steps: [["write", "Écrit par ARCHIVE-9 à son réveil", keep.name, 9], ["road", "Porté par la route du Sud"], ["shelf", "Rangé à la maison des chroniques", chronicles.name, 8]] };
LOOK_WORK = depLook(["#2a1d3a", "#8a4f2a", "#ffb347"], ["#c98a4a", 100, 460], ["#ffd6a0", "#3a2a1a", 0.8], ["#ffa040", 1], 0.5, "#ffb070", "#ffcf6b", 0.1, 0.8);
LOOK_OUT = depLook(["#3a3d45", "#5d6270", "#8d929c"], ["#7d828c", 70, 340], ["#c8ccd4", "#2a2c30", 0.75], ["#c8ccd4", 0.35], 0.15, "#8d929c", "#c8ccd4", 0, 0.2);
DEP_BUILDINGS = [keep, tri, waiting, atelier, archives, treasury, printery, spells, chronicles];
DEP = { mode: null, held: new Set(), look: mkLook(), sk: 0, lastAt: -1e9, scafs: null, strip: "", say: "" };
// Options → the mockup's access section gets the three test buttons (drawOpts redraws the panel: they are put back each time)
new MutationObserver(() => {
  const el = $("#opts"); if (optTab !== "choix" || el.querySelector("#majtest")) return;
  const h = [...el.querySelectorAll("h3")].find((x) => x.textContent === "Accès (maquette)"); if (!h) return;
  addHtml(h.nextElementSibling, html`<h3>Mise à jour (maquette)</h3><div class="row" id="majtest"><button data-dep="run">Tester une mise à jour</button><button data-dep="fail">Une mise à jour ratée</button><button data-dep="outage">Une coupure</button></div>`, "afterend");
  el.querySelectorAll("[data-dep]").forEach((b) => (b.onclick = () => { snd("metalClick", null, 0.4); toggleOpts(); deployStart(b.dataset.dep); }));
}).observe($("#opts"), { childList: true });
{
  const dm_ = /(?:^#|&)deploy(?:=(\w+))?(?=&|$)/.exec(HASH), om = /(?:^#|&)outage(?:=(\w+))?(?=&|$)/.exec(HASH);
  if (dm_) { const p = dm_[1] ?? "run"; if (p === "run" || p === "fail") deployStart(p); else if (DEP_RUNS.run.some((s) => s[0] === p)) deployStart("run", p); else if (p === "failed") deployStart("fail", p); }
  else if (om) { const p = om[1]; if (p && DEP_RUNS.outage.some((s) => s[0] === p)) deployStart("outage", p); else deployStart("outage"); }
}
}
