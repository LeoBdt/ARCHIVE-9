import { TICK_MS } from "@archive-9/game-protocol/protocol";
import { html, put } from "../../ui/html.ts";
import { player } from "../actors/people.js";
import { $ } from "../engine/boot.js";
import { frame } from "../engine/loop.js";
import { R, S, scene } from "../engine/three-setup.js";
import { NET } from "../net/others.js";
import { AMB, MUS } from "../sound/audio.js";
import { AC, BUF } from "../sound/sound.js";
import { statsSet } from "./options.js";

/* ---------- the game's own figures, under the clock: three of them, or the whole list (Options > Choix, « Sous le capot », key N) ----------
   Fetched the first time they are shown. While they are, each picture leaves its time here and the text is written again twice a second,
   from the loop: no timer of its own. Hidden, nothing here runs. */
const FRAMES = 240, EVERY_MS = 500, RATE_READS = 10; // the last 4 s at 60 a second; what goes through the network, over 5 s: a ping and its answer are always in it
const SLOW_MS = 17.5, BAD_MS = 1000 / 30; // it misses 60 a second, then 30
const NB = "\u202f", NONE = "–", F0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }), F1 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }), F2 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const known = (v, write) => (v === null || v === undefined ? NONE : write(v)), whole = (v) => F0.format(Math.round(v) || 0), ms = (v) => F1.format(v) + NB + "ms";
/** A tick's work is often under a tenth of a millisecond: said in hundredths then. */
const work = (v) => (v < 0.1 ? F2 : F1).format(v);
/** « 3 j 4 h 12 min », from the first that isn't nothing. */
const since = (min) => { const L = [[Math.floor(min / 1440), "j"], [Math.floor(min / 60) % 24, "h"], [min % 60, "min"]]; return L.slice(min >= 1440 ? 0 : min >= 60 ? 1 : 2).map(([v, unit]) => v + NB + unit).join(" "); };

let el = null, state = "off", texts = null, gems = null, blocks = 0, under = "";
const times = new Float32Array(FRAMES); let n = 0, was = 0, due = 0, reads = [];

/* --- the sounds playing now: those started since the list is open, the beds of the place you can hear, the music --- */
const sounds = new Set(); let spied = null;
function spy() {
  if (spied || !AC) return; spied = AC; // (no sound before the first click)
  AC.createBufferSource = () => { const s = new AudioBufferSourceNode(AC); sounds.add(s); s.addEventListener("ended", () => sounds.delete(s), { once: true }); return s; };
}
function unspy() { if (spied) delete spied.createBufferSource; spied = null; sounds.clear(); }
function playing() {
  if (!AC || S.mute || AC.state !== "running") return 0;
  // the beds all run from the start, silent where they don't belong
  const beds = Object.keys(AMB.beds ?? {}), own = new Set(beds.map((k) => BUF[k]));
  return [...sounds].filter((s) => !(s.loop && own.has(s.buffer))).length + beds.filter((k) => AMB.want[k] > 0.001).length + (MUS.paused ? 0 : 1);
}

/* --- what is shown --- */
const BIG = { fps: "images/s", ping: "ms réseau", tick: "ms jeu" };
const fig = (key, unit) => html`<span><b data-v="${key}">${NONE}</b><span><i data-g="${key}"></i>${unit}</span></span>`;
const rows = (title, list) => html`<h4>${title}</h4><dl>${list.map(([name, key]) => html`<dt>${name}</dt><dd data-v="${key}">${NONE}</dd>`)}</dl>`;
function build() {
  el = document.createElement("div"); el.className = "win stats";
  put(el, html`<button type="button" aria-controls="statlist">${Object.entries(BIG).map(([key, unit]) => fig(key, unit))}</button><div id="statlist">${[
    rows("Ton image", [["Une image, en moyenne", "mean"], ["La plus longue", "worst"], ["Dessins", "calls"], ["Triangles", "tris"], ["Taille", "size"]]),
    rows("Réseau", [["Aller-retour", "trip"], ["Reçu", "down"], ["Envoyé", "up"], ["Coupures", "cuts"]]),
    rows("Serveur du jeu", [["Joueurs", "players"], ["Tours", "rate"], ["Mémoire", "memory"], ["Allumé", "since"]]),
    rows("Autour de toi", [["Position", "pos"], ["Blocs du monde", "blocks"], ["Sons en cours", "sounds"]]),
  ]}</div>`);
  texts = [...el.querySelectorAll("[data-v]")].map((e) => [e.dataset.v, e.firstChild]); gems = [...el.querySelectorAll("[data-g]")];
  el.querySelector("button").onclick = () => statsSet(state === "list" ? "line" : "list");
  $(".hud.tl").append(el); // under the clock whatever its height, and gone with it
}
/** What goes through the network in KB/s, over the last reads. */
function speeds(meter, now) {
  if (!meter) return {};
  reads = [...reads, { now, down: meter.received, up: meter.sent }].slice(-RATE_READS - 1);
  const a = reads[0], b = reads.at(-1), s = (b.now - a.now) / 1000; if (!s) return {};
  return { down: (b.down - a.down) / 1024 / s, up: (b.up - a.up) / 1024 / s };
}
function write(now) {
  const L = times.subarray(0, Math.min(n, FRAMES)); if (!L.length) return;
  let sum = 0, worst = 0; for (const t of L) { sum += t; if (t > worst) worst = t; }
  const mean = sum / L.length, net = NET.figures?.read(now), server = net?.meter?.server, speed = speeds(net?.meter, now), kbs = (v) => F1.format(v) + NB + "Ko/s", p = player.position;
  const v = { fps: whole(1000 / mean), ping: known(net?.trip, whole), tick: known(server?.work, work) };
  if (state === "list") Object.assign(v, {
    mean: ms(mean), worst: ms(worst), calls: whole(R.info.render.calls), tris: whole(R.info.render.triangles), size: `${R.domElement.width} × ${R.domElement.height}`,
    trip: known(net?.trip, (t) => whole(t) + NB + "ms"), down: known(speed.down, kbs), up: known(speed.up, kbs), cuts: known(net?.cuts, whole),
    players: known(net?.players, (x) => (server ? `${x} sur ${server.places}` : String(x))), rate: known(server?.rate, (x) => `${x} par s`), memory: known(server?.memory, (x) => whole(x) + NB + "Mo"), since: known(server?.up, since),
    pos: [p.x, p.y, p.z].map(whole).join(", "), blocks: whole(blocks), sounds: whole(playing()),
  });
  // the title block grows with the path of the room you are in: the list scrolls in what is left
  if (state === "list") { const top = `${Math.round(el.getBoundingClientRect().top)}px`; if (top !== under) el.style.setProperty("--top", (under = top)); }
  for (const [key, text] of texts) if (v[key] !== undefined && text.data !== v[key]) { text.data = v[key]; if (key in BIG) text.parentNode.toggleAttribute("data-long", v[key].length > 4); } // (a second of network and more: smaller, to stay in its square)
  const tone = { fps: mean > BAD_MS ? "bad" : mean > SLOW_MS ? "slow" : "ok", ping: !net ? "" : net.waits ? "bad" : "ok", tick: !server ? "" : server.work > TICK_MS ? "bad" : "ok" };
  for (const g of gems) if (g.dataset.s !== tone[g.dataset.g]) g.dataset.s = tone[g.dataset.g];
}
function drawn(now) {
  if (was) times[n++ % FRAMES] = now - was; was = now;
  if (now < due) return; due = now + EVERY_MS;
  NET.figures?.measure(true); // (the connection opens after the world: main.ts)
  if (state === "list") { spy(); if (!blocks) scene.traverse((o) => { blocks += o.userData.bx?.length ?? 0; }); }
  write(now);
}
// a hidden page draws nothing: the time away is nobody's slow picture
const back = () => { was = 0; };

/** "off", "line" or "list". */
export function statsShow(next) {
  if (next === state) return; const off = state === "off"; state = next; due = 0;
  if (next === "off") { frame.drawn = null; document.removeEventListener("visibilitychange", back); NET.figures?.measure(false); unspy(); el.remove(); el = texts = gems = null; return; }
  if (off) { build(); n = was = 0; reads = []; under = ""; frame.drawn = drawn; document.addEventListener("visibilitychange", back); }
  el.querySelector("button").setAttribute("aria-expanded", String(next === "list")); $("#statlist").hidden = next !== "list"; if (next !== "list") unspy(); blocks = 0;
}
