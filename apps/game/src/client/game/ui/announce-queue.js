import { $, DBG } from "../engine/boot.js";
import { GATEKEEP } from "./loading-screen.js";
import { HASH, S, hv } from "../engine/three-setup.js";
import { cueHush } from "../sound/sound.js";
import { SECRETS } from "../world/surroundings.js";
import { leaveSt, mapOpen, unfollow } from "../camera/views.js";
import { toggleOpts } from "./options.js";
import { AMB, MU, nowS } from "../sound/audio.js";
import { holdLabel, holdOff } from "./hold-to-skip.js";
import { PROGRESS, SUBS, bookOpen, saveProgress, showBanner, subById, toggleBook, zoneById } from "../world/places.js";
import { BST, bannerClear, bannerTry, secretShow } from "./banners.js";
import { meetShow } from "../world/finale-archives.js";
import { toggleMap } from "./map.js";

/* ---------- one announcement at a time: every discovery takes its turn in one queue, the biggest news first ---------- */
// finale > secret > welcome > land > place and ARCHIVE met > place you know. What is on screen is never cut (but the pastille of a place you know:
// it gives way at once), each one is shown whole, then the screen stays clear ANN_GAP_MS, then the next. A place you know is not queued:
// if anything is showing or waiting it is dropped. A sound belongs to its announcement (its `play` starts it), so sounds never pile up either.
const ANN_PRIO = { finale: 6, secret: 5, welcome: 4, zone: 3, sub: 2, meet: 2, known: 1 };
const ANN_CALM_MS = 4000; // after a discovery or the welcome, the next discovery leaves you this long to play: about the length of a small banner. A secret or a finale does not wait
export const ANN_GAP_MS = 400; // the screen stays clear this long between two: two looks never touch (the dip of a cut to black is 200 ms each side)
// owed: secrets found whose spark has not reached the notebook button yet (its count waits for it)
export const ANN = { calm: 0, q: [], cur: null, timer: 0, seq: 0, owed: 0, log: [], hold: false };
const annLog = (what, a) => { if (!DBG) return; ANN.log.push(`${what}:${a.kind}${a.tag ? "=" + a.tag : ""}`); document.body.dataset.annlog = ANN.log.slice(-40).join(" "); const el = $("#annlog") ?? document.body.appendChild(Object.assign(document.createElement("pre"), { id: "annlog" })); el.textContent = ANN.log.join("\n"); };
// play() shows it (its look, its sound) when its turn comes and returns the ms it stays. o.still: asked just before, false = no longer worth showing
export function announce(kind, play, o = {}) {
  const a = { kind, prio: ANN_PRIO[kind], play, seq: ANN.seq++, ...o };
  if (kind === "known") { if (ANN.cur || ANN.q.length || performance.now() < ANN.calm) return annLog("drop", a); }
  else if (ANN.cur?.kind === "known") { annLog("cut", ANN.cur); bannerClear(BST); clearTimeout(ANN.timer); ANN.cur = null; }
  ANN.q.push(a); ANN.q.sort((x, y) => y.prio - x.prio || x.seq - y.seq); annLog("wait", a);
  if (!ANN.cur) annNext();
}
function annNext() {
  clearTimeout(ANN.timer); if (ANN.cur && ANN.cur.kind !== "known") ANN.calm = performance.now() + ANN_CALM_MS; ANN.cur = null;
  const rest = ANN.calm - performance.now(); if (rest > 0 && ANN.q.length && ANN.q[0].prio < ANN_PRIO.secret) { ANN.timer = setTimeout(annNext, rest); return; }
  if (ANN.hold && (ANN.q[0]?.prio ?? 9) < ANN_PRIO.secret) return;
  let a; while ((a = ANN.q.shift())) { if (!a.still || a.still()) break; annLog("skip", a); }
  if (!a) return;
  ANN.cur = a; annLog("show", a);
  ANN.timer = setTimeout(annNext, (a.play() ?? 0) + ANN_GAP_MS);
}
export const annBusy = () => !!ANN.cur || (!ANN.hold && ANN.q.length > 0);
// held: discoveries wait their turn, nothing is lost. A secret or a finale does not wait
export function annHold(on) { if (ANN.hold === on) return; ANN.hold = on; if (!on && !ANN.cur) annNext(); }
// what is on screen was cut short (a key or a click during a finale): its sounds stop, the music comes back, and the queue waits the ms it
// really stays from now (not the full length promised when it started), then the usual gap, then the next
export function annCut(left = 0) {
  cueHush(); MU.duckUntil = Math.min(MU.duckUntil, nowS() + left / 1000); AMB.until = Math.min(AMB.until, nowS() + left / 1000);
  if (!ANN.cur) return; annLog("cut", ANN.cur); clearTimeout(ANN.timer); ANN.timer = setTimeout(annNext, left + ANN_GAP_MS);
}

/* --- cutscenes: a finale takes the camera (S.intro = the show, which has a `cam`), your keys are frozen, a key or a click held skips it (75-hold.js) --- */
export const CINE = { cur: null }, CINE_CUT = 0.2; // a cut dips to black 0.2 s each side, like the arrival's
export function cineStart(show) {
  if (S.st) leaveSt(false); unfollow(); if (mapOpen()) toggleMap(); if (bookOpen()) toggleBook(); if ($("#opts").style.display === "block") toggleOpts();
  holdOff(); holdLabel(show.word); CINE.cur = show; S.intro = show; GATEKEEP.on = true; document.body.classList.add("intro"); $("#cine").classList.add("on");
}
export function cineEnd(show) {
  if (CINE.cur !== show) return; CINE.cur = null; if (S.intro === show) S.intro = null;
  GATEKEEP.on = false; $("#cine b").style.opacity = 0; $("#cine").classList.remove("on"); document.body.classList.remove("intro"); document.body.classList.add("arrived");
  setTimeout(() => document.body.classList.remove("arrived"), 1000);
}
// the black of a cut around the times given (seconds), for a show at t
export const cineDip = (t, ...cuts) => { $("#cine b").style.opacity = Math.max(0, ...cuts.map((c) => 1 - Math.abs(t - c) / CINE_CUT)); };
// a camera path: keys = [t, ...numbers], read at t with a Catmull-Rom spline through them (it never stops at a key)
export function trackAt(keys, t, out = []) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(keys.length - 1, i + 2)], u = Math.min(1, Math.max(0, (t - b[0]) / (c[0] - b[0])));
  for (let k = 1; k < b.length; k++) {
    const m1 = ((c[k] - a[k]) / Math.max(1e-6, c[0] - a[0])) * (c[0] - b[0]), m2 = ((d[k] - b[k]) / Math.max(1e-6, d[0] - b[0])) * (c[0] - b[0]), u2 = u * u, u3 = u2 * u;
    out[k - 1] = (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * m2;
  }
  return out;
}

/* --- the three finales: every secret (77-finale.js), every place (77-lieux.js), the nine ARCHIVE (78-archives.js) ---
   Each: { name, done(): is it earned, show(freeze): plays it and returns its ms, sync(): what it leaves in the world, shown or hidden }.
   A finale is owed the moment its last piece is announced: it comes right after it, once (PROGRESS.finales keeps the day). */
export const FINALES = {};
export function finaleOwed(id) {
  if (PROGRESS.finales[id]) return; PROGRESS.finales[id] = new Date().toISOString(); saveProgress();
  announce("finale", () => FINALES[id].show(), { tag: id });
}
// seeing one again (Options > Découvertes, bn=): nothing is counted, what it leaves in the world goes back to what you earned
export function finaleReplay(id, freeze = null) { if (freeze != null) return FINALES[id].show(freeze); announce("finale", () => FINALES[id].show(), { tag: id }); }
// everything the finales leave in the world, put in line with PROGRESS (after a load, after « Tout oublier »)
export function finalesSync() { for (const f of Object.values(FINALES)) f.sync?.(); }

/* --- test hook annq: a place you know, a place, a land, a secret (and with annq=fin the last secret, so its finale too) all at the same instant.
   Read the order in body[data-annlog] (#dbg). Nothing is saved --- */
export function annMany(fin = false, hook = false) {
  const z = zoneById.town, s = subById.mill ?? SUBS[0], k = fin ? SECRETS.length - 1 : 2;
  showBanner("sub", subById.well ?? SUBS[1], true); showBanner("sub-first", s, true); showBanner("zone", zoneById.castle, true);
  // only the hook plays with what is found (it saves nothing): from the Options the secret is shown as a try, the notebook is left alone
  if (hook) { SECRETS.forEach((x, i) => (x.found = i <= k)); if (fin) PROGRESS.finales = {}; }
  secretShow(SECRETS[k], k + 1, !(hook && fin));
  showBanner("zone-first", z, true); meetShow(5, true);
}

/* --- Options > Découvertes: one row to see the three finales and the arrival again (nothing is counted) --- */
export const REPLAY_BIG = [["secrets", "Tous les secrets"], ["places", "Tous les lieux"], ["archives", "Les neuf ARCHIVE"], ["arrival", "L'arrivée"], ["arrivalback", "L'arrivée, version courte"]];

export function optsReplay() {
  const box = $("#opts .body") ?? $("#opts"), h = document.createElement("h3"), row = document.createElement("div");
  h.textContent = "Rejouer"; row.className = "row";
  for (const [id, label] of REPLAY_BIG) { const b = document.createElement("button"); b.textContent = label; b.onclick = () => bannerTry(id); row.append(b); }
  box.append(h, row);
}

export function init() {
setTimeout(() => { if (HASH.includes("annq")) annMany(hv("annq") === "fin", true); }, 500);
}
