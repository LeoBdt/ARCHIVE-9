import { LATER, SOUND_FILES, soundBytes } from "./files.js";
import { T, pick } from "../engine/boot.js";
import { PRELOAD } from "../ui/loading-screen.js";
import { S } from "../engine/three-setup.js";
import { buildings } from "../world/buildings.js";
import { OPT, applyOpt } from "../ui/options.js";
import { audioTick } from "./audio.js";
import { PN } from "../admin/panel.js";

/* ---------- sound: real CC0 samples (Kenney, OpenGameArt: see sons/README.md), nothing before the first click ---------- */
export let SND;
export let AC = null, master = null; export const BUF = {}, lastPlay = {}, BUS = {};
// every sound goes through one bus; Options > Mixage scales each of them (OPT.mix). The music is a streamed <audio>: its bus is applied to its volume.
export const BUSES = [["main", "Général"], ["music", "Musique"], ["amb", "Ambiances"], ["steps", "Pas"], ["world", "Effets du monde"], ["emo", "Émotes et vol"], ["wx", "Météo"], ["ui", "Interface"], ["cues", "Découvertes"]];
// 28/12: the emotes and the bird's journey have their own fader (« Émotes et vol »): their levels are set in dB (72-audio.js), the effects of the
// world are raw takes, and one fader for both could not put them in order. Their code sends to BUS.world (85-emotes*.js, 88-zz-vol2-fx.js): that
// node is their fader's now. What has a place and names no bus (a letter, a coin, a door) goes to BUS.fx, under the fader « Effets du monde » as before
export const BUS_NODE = { world: "fx", emo: "world" };
export function applyMix() {
  if (!AC) return; for (const [k] of BUSES) { const n = BUS[BUS_NODE[k] ?? k]; if (n) n.gain.setTargetAtTime(OPT.mix[k] ?? 1, AC.currentTime, 0.05); }
  // the base level of a family of sounds (admin/panel-world.js), times the player's own fader
  if (!PN?.s?.mix) return; for (const [k] of BUSES) { const w = PN.s.mix[k] ?? 1, n = BUS[BUS_NODE[k] ?? k]; if (w !== 1 && n) n.gain.setTargetAtTime((OPT.mix[k] ?? 1) * w, AC.currentTime, 0.05); }
}
export let ear;
export function audioOn() {
  if (AC || !Object.keys(SND).length) return;
  AC = new AudioContext(); master = AC.createGain(); master.gain.value = S.mute ? 0 : 0.8; master.connect(AC.destination);
  for (const [k] of BUSES) if (k !== "music") { const n = BUS_NODE[k] ?? k; BUS[n] = AC.createGain(); BUS[n].connect(n === "main" ? master : BUS.main); }
  applyMix(); setInterval(audioTick, 50);
  for (const name of Object.keys(SND)) { if (!LATER.has(name) && !PRELOAD.pending.has(name)) soundLater(name); }
  applyOpt("start");
}
// one sound now, if it is not here yet: asked once
const asked = new Set();
export function soundLater(name) {
  if (!AC || BUF[name] || asked.has(name)) return; asked.add(name);
  soundBytes(name).then((bytes) => AC.decodeAudioData(bytes)).then((b) => (BUF[name] = b)).catch(() => { /* a sound that can't load stays silent */ });
}
// at = where it happens in the world: quieter with distance, panned left or right of the camera, muffled through a wall.
// null = interface sound. A list of names = one of them at random.
// bus: steps for any footstep, world for what has a place, ui for the rest; the cues (a place, a secret) name theirs and play at their true pitch.
export let earR;
export const roomAt = (p) => buildings.find((b) => !b.closed && p.x > b.x0 && p.x < b.x0 + b.w && p.z > b.z0 && p.z < b.z0 + b.d) ?? null;
export function snd(name, at = null, vol = 1, rate = 1, bus = null) {
  if (Array.isArray(name)) name = pick(name);
  if (!AC || S.mute || !BUF[name]) return;
  let pan = 0, muffled = false;
  if (at) {
    const dx = at.x - ear.x, dy = at.y - ear.y, dz = at.z - ear.z, d = Math.hypot(dx, dy, dz); if (d > 48) return;
    vol *= 1 / (1 + (d / 8) ** 2); pan = Math.max(-0.9, Math.min(0.9, ((dx * earR.x + dz * earR.z) / (d + 3)) * 1.2));
    muffled = !at.thru && roomAt(at) !== roomAt(ear); if (muffled) vol *= 0.5;
  }
  if (vol < 0.012) return;
  const now = AC.currentTime; if (now - (lastPlay[name] ?? -1) < 0.07) return; lastPlay[name] = now;
  const src = AC.createBufferSource(), g = AC.createGain(); src.buffer = BUF[name]; src.playbackRate.value = rate * (bus === "cues" ? 1 : 0.94 + Math.random() * 0.12); g.gain.value = vol;
  let node = src;
  if (muffled) { const lp = AC.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; node.connect(lp); node = lp; }
  if (at && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = pan; node.connect(p); node = p; }
  node.connect(g); g.connect(BUS[bus ?? (name.startsWith("footstep_") ? "steps" : at ? "fx" : "ui")]); src.start();
  if (bus === "cues") { const e = [src, g]; CUE_LIVE.add(e); src.onended = () => CUE_LIVE.delete(e); }
}
// the cues sounding now and those still to start (a cue's delayed layers): a show cut short hushes them (74-queue.js)
export const CUE_LIVE = new Set(), CUE_WAIT = new Set();
export function cueHush() {
  for (const id of CUE_WAIT) clearTimeout(id); CUE_WAIT.clear(); if (!AC) return;
  // 30 ms down, no click; stopped once silent
  for (const [src, g] of CUE_LIVE) { g.gain.setTargetAtTime(0, AC.currentTime, 0.03); src.stop(AC.currentTime + 0.2); } CUE_LIVE.clear();
}
export const SFX = { open: ["doorOpen_1", "doorOpen_2"], close: ["doorClose_1", "doorClose_2", "doorClose_4"], paper: ["dropLeather", "handleSmallLeather", "handleSmallLeather2"], coin: ["handleCoins", "handleCoins2"], shelf: ["bookPlace2", "bookFlip1"], quill: ["drawKnife1", "drawKnife2"], lamp: ["creak1", "creak3"] };

export function init() {
/* ---------- sound: real CC0 samples (Kenney, OpenGameArt: see sons/README.md), nothing before the first click ---------- */
SND = SOUND_FILES;
ear = new T.Vector3();
addEventListener("pointerdown", audioOn, { once: true });
// at = where it happens in the world: quieter with distance, panned left or right of the camera, muffled through a wall.
// null = interface sound. A list of names = one of them at random.
// bus: steps for any footstep, world for what has a place, ui for the rest; the cues (a place, a secret) name theirs and play at their true pitch.
earR = new T.Vector3(1, 0, 0);
}
