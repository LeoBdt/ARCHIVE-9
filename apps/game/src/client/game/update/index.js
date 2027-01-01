import { $, REDUCED, V } from "../engine/boot.js";
import { S, simT } from "../engine/three-setup.js";
import { label } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { OPT, optTab, toggleOpts } from "../ui/options.js";
import { DEP, deployEnd, deployStart } from "../world/deployment.js";
import { UPDATE } from "../world/deployment-hook.js";
import { VERSIONS } from "../data/server-data.js";
import { SITE } from "../../net/site.ts";
import { add as addHtml, html } from "../../ui/html.ts";
import { REACH, U_, passOf } from "./picture.js";
import { beacon } from "./beacon.js";
import { say, soundsReady } from "./sound.js";
import { hidePanel, showPanel } from "./panel.js";
import { SILENT_MS, follow, has, last, over, woken } from "./steps.ts";

/* ---------- an update seen from the whole kingdom ----------
   The story is the one the castle told (world/deployment.js, which still plays its crate, its scaffolding and the ARCHIVE falling asleep): the bot goes
   away and comes back. Here the kingdom goes with him, wherever you stand:
   pulled       a gold line runs over the whole land, from the keep: something arrived
   restarting   the life of the place runs back to the keep, from the mountains in, and he falls asleep. A heart beats every four seconds
   awake        he is back: the castle lives again, and waits for the site
   up           everything else comes back, from the keep out
   failed       it comes back too, in red and with a stumble: the old site stays, nothing is lost
   Everyone hears the same steps from the site, each on the page's own clock. Who comes in the middle finds the kingdom as it stands by then. */
const T_ = { ring: 3.2, leave: 4.2, castle: 1.4, back: 4, stumble: 6.5, heart: 4, still: 9 }; // seconds. ring, leave, back: the front crosses 420 m. still: what is on show once it is over
const CASTLE = 64; // metres round the keep: the court and its walls
const PANEL_S = 14; // the panel stays as long once it is over: its sentence, read twice
const GOLD = [1, 0.78, 0.3], WHITE = [1, 0.84, 0.5], AMBER = [1, 0.55, 0.2], RED = [1, 0.16, 0.2];
const CUT = "Coupure pendant la mise à jour, je te ramène dès que possible"; // (notice.ts writes its own again at each try)
const ease = (u) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };

let run = null, mine = false, heart = 0, lost = false, ended = 0, script = [], beat = -1, drawn = 0;
const since = (id) => DEP.t - (DEP.steps.find((s) => s[0] === id)?.[1] ?? Infinity); // seconds since a step, below 0 (or -Infinity) before

/* --- what is told --- */
function take(next, fresh = true) {
  if (!next || next === run) return;
  const before = run && !lost && UPDATE.on ? run : null, on = before && before.steps.every((s, i) => s.id === next.steps[i]?.id); run = next; lost = false; beat = -1;
  const age = next.age / 1000;
  if (!on) begin(age);
  // the castle's own clock: a step is put where it was told. He is back at the latest when everything answers
  const known = new Set(DEP.steps.map((s) => s[0]));
  for (const s of run.steps) { if (known.has(s.id)) continue; if (s.id === "up" && !known.has("awake")) DEP.steps.push(["awake", DEP.t]); DEP.steps.push([s.id, s.id === last(run) ? DEP.t - age : 0]); }
  if (age < 2 && fresh) step(last(run)); heart = DEP.t + T_.leave + 1;
  showPanel(run, Date.now(), { fresh: true, mine });
}
function begin(age) {
  if (DEP.mode) deployEnd();
  UPDATE.on = true; deployStart("run");
  Object.assign(DEP, { steps: [], t: age > 2 ? age + 60 : 0, doneAt: null, name: run.version ?? "Nouvelle version" });
  ended = 0; DEP.crateLbl = label(DEP.name, V(5.5, 4.2, -5), "ev", () => !S.st, 140);
}
function step(id) {
  if (id === "pulled") say("upd_arrive"); if (id === "restarting") say("upd_leave"); if (id === "awake") say("upd_wake"); if (id === "up") say("upd_done"); if (id === "failed") say("upd_failed");
}
function end() {
  if (DEP.mode === "run") deployEnd(); UPDATE.on = false; run = null; mine = false; script = [];
  U_.upA.value = 0; U_.upF.value[2] = 0; beacon(0, { grown: 0 }); hidePanel();
}

/* --- what shows --- */
// (the option « Flashs et secousses » holds here too: the line stays, a third as bright)
const front = (at, wide, strength, col) => { U_.upF.value = [at, wide, REDUCED ? 0 : OPT.emoFlash === false ? strength * 0.3 : strength]; U_.upC.value = col; };
function picture() {
  const p = since("pulled"), r = since("restarting"), a = since("awake"), u = since("up"), f = since("failed"); front(0, 1, 0, GOLD);
  let R = REACH, A = 0;
  if (r >= 0) {
    A = 1; const k = Math.min(1, r / T_.leave), home = a >= 0 ? CASTLE * ease(a / T_.castle) : 0; R = Math.max(home, REACH * (1 - k) ** 1.5);
    if (k < 1) front(R, 5 + 0.03 * R, 0.9, AMBER);
    else if (a >= 0 && a < T_.ring) front(REACH * (a / T_.ring), 9, 0.5 * (1 - a / T_.ring), GOLD);
    // the heart of who is away: a red ring, faint, that dies on its way
    else if (a < 0) { const h = ((DEP.t - heart) % T_.heart) / 2.4; if (DEP.t >= heart && h < 1) front(300 * h, 7, 0.34 * (1 - h), RED); }
    if (u >= 0) { const q = Math.min(1, u / T_.back); R = home + (REACH - home) * q ** 1.6; if (q < 1) front(R, 6 + 0.03 * R, 0.8, WHITE); else A = 0; }
    if (f >= 0) { const q = f / T_.stumble, w = q < 0.16 ? 110 * ease(q / 0.16) : q < 0.34 ? 110 - 80 * ease((q - 0.16) / 0.18) : 30 + (REACH - 30) * ((q - 0.34) / 0.66) ** 1.4; R = Math.max(home * (1 - q), Math.min(REACH, w)); if (q < 1) front(R, 5 + 0.025 * R, 0.6, RED); else A = 0; }
  } else if (p >= 0 && p < T_.ring) front(REACH * (p / T_.ring), 7 + 0.03 * REACH * (p / T_.ring), 1 - 0.5 * (p / T_.ring), GOLD);
  // no front for who asked for less movement: the life fades out and in where you look
  if (REDUCED) { if (r >= 0) A = ease(r / 1.5) * (1 - ease(Math.max(u, f) / 1.5)); R = 0; }
  U_.upA.value = A; U_.upR.value = R;
}
const ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9];
function sky() {
  const p = since("pulled"), r = since("restarting"), a = since("awake"), u = since("up"), f = since("failed"), e = Math.max(u, f);
  const grown = ease(p / 2.5) * (1 - ease((e - T_.still + 3) / 2.5)), away = r >= 0 && a < 0 && f < 0, col = f >= 0 || away ? RED : u >= 0 ? WHITE : a >= 0 ? GOLD : AMBER;
  // (the castle's own times: deployTick)
  const lit = (n) => { const off = r - 0.3 - ORDER.indexOf(n) * 0.35, on = Math.max(a, f) - (n === 9 ? 0 : n) * 0.2; return Math.max(1 - ease(off / 0.4), ease(on / 0.4)); };
  beacon(simT, { grown, beam: away ? 0.16 + 0.3 * Math.max(0, 1 - Math.abs(((DEP.t - heart) % T_.heart) / 0.5 - 1)) : u >= 0 ? 1 - 0.6 * ease(u / 6) : 0.75, col, lit });
}

/* --- every frame --- */
function tick() {
  soundsReady(); while (script.length && DEP.t >= script[0][0]) script.shift()[1]();
  if (!UPDATE.on || !run) return;
  const now = Date.now(), cut = $("#notice"), status = cut?.hidden === false ? cut.dataset.status : null;
  // the page is older than the game's server, or you play elsewhere: that screen says it all
  if (status && status !== "lost" && status !== "connecting") { end(); return; }
  if (status === "lost") { const text = cut.querySelector("p"); if (text.textContent !== CUT) text.textContent = CUT; }
  if (!lost && !over(run) && now - run.heard + run.age > SILENT_MS) { lost = true; ended = DEP.t; if (!has(run, "awake")) DEP.steps.push(["awake", DEP.t]); DEP.steps.push(["failed", DEP.t]); showPanel(run, now, { lost, mine }); }
  if (over(run) && !ended) ended = DEP.t;
  if (ended && DEP.t - ended > PANEL_S) { end(); return; }
  if (last(run) === "restarting" && since("restarting") > T_.leave && DEP.t >= heart && Math.floor((DEP.t - heart) / T_.heart) !== beat) { beat = Math.floor((DEP.t - heart) / T_.heart); say("upd_heart"); }
  picture(); sky(); const s = Math.floor(now / 250); if (s !== drawn) { drawn = s; showPanel(run, now, { lost, mine }); }
}

/* --- played again, for who looks after the kingdom: the same steps, told by this page to itself --- */
function replay(mode) {
  if (run && !mine && !over(run)) return; // (a real one is under way)
  end(); mine = true; const version = VERSIONS[0]?.[1]?.replace(/ \(.*/, "") ?? null, told = (step) => take(follow(run, { kind: "deploy", at: new Date().toISOString(), version, step }, Date.now()));
  told("pulled"); script = [[5, () => told("restarting")], [17, () => take(woken(run, Date.now(), Date.now()))], mode === "fail" ? [26, () => told("failed")] : [26, () => told("up")]];
}
// Options: for the owner only, in place of the mockup's row
function row() {
  const el = $("#opts"), old = el.querySelector("#majtest"); if (old) { old.previousElementSibling?.remove(); old.remove(); }
  if (optTab !== "choix" || el.querySelector("#updtest")) return; const before = el.querySelector(".dev"); if (!before || !(import.meta.env.DEV || SITE.me.read().data?.isOwner)) return;
  addHtml(before, html`<h3>Mise à jour</h3><div class="row btn" id="updtest"><button data-upd="run">Rejouer une mise à jour</button><button data-upd="fail">Une mise à jour ratée</button><button data-upd="outage">Une coupure</button></div>`, "beforebegin");
  el.querySelectorAll("[data-upd]").forEach((b) => (b.onclick = () => { snd("metalClick", null, 0.4); toggleOpts(); if (b.dataset.upd === "outage") { if (run) { if (!mine && !over(run)) return; end(); } deployStart("outage"); } else replay(b.dataset.upd); }));
}

export function install(way) {
  UPDATE.pass = passOf(way); UPDATE.start = replay; UPDATE.tick = tick;
  UPDATE.told = (e) => { const from = mine ? null : run, next = follow(from, e, Date.now()); if (next && next !== from) { if (mine) end(); take(next); } };
  UPDATE.world = (w) => { if (run && !mine && w.bot.startedAt) take(woken(run, Date.parse(w.bot.startedAt), Date.now())); };
  SITE.me.read(); new MutationObserver(row).observe($("#opts"), { childList: true, subtree: true });
}
