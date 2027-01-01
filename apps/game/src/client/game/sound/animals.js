import { S } from "../engine/three-setup.js";
import { critters } from "../world/surroundings.js";
import { AC, BUF, snd, soundLater } from "./sound.js";
import { AUDIO, drawIn, earAt, gainFor } from "./audio.js";

/* ---------- the animals' voices: each one calls from where it stands, now and then, when you are near enough to hear it ----------
   db: the level beside it (the kingdom's music is at -30); gap: seconds between two calls of one animal; far: metres past which it keeps quiet
   (what sound/sound.js would leave of it there is next to nothing). The fader is « Effets du monde », like all that has a place.
   Real recordings, all CC0 or public domain: sheep 1 and 2, doves ("Sheep bleating.ogg", "Dove cooing.ogg", PDSounds) and ducks ("Ducks snatching.ogg") from
   Wikimedia Commons; sheep 3, crow, rats (sheep-baa, crow-caw, squeaky-rat) from OpenGameArt; owls (655380 faxfaxfax, 558214 Cinetony) and bees
   (570986 TRP, 588521 felix.blume) from Freesound. */
const VOICES = {
  sheep: { names: ["sheep_1", "sheep_2", "sheep_3"], db: -29, gap: [7, 24], far: 26 },
  duck: { names: ["duck_1", "duck_2"], db: -31, gap: [9, 28], far: 24 },
  crow: { names: ["crow_1"], db: -30, gap: [10, 30], far: 26 },
  dove: { names: ["dove_1", "dove_2"], db: -33, gap: [8, 24], far: 20 },
  rat: { names: ["rat_1", "rat_2"], db: -35, gap: [5, 16], far: 14 },
  owl: { names: ["owl_1", "owl_2"], db: -31, gap: [12, 32], far: 24 },
  bee: { names: ["bee_1", "bee_2"], db: -36, gap: [1.5, 5], far: 10 },
};
const APART = 1.1; // seconds between two calls of one kind: a flock answers itself, it does not shout at once
const CALLERS = [], last = {};
/** `at`: its position, followed while it moves. `here`: is it there to be heard (the owl at night, a crow not away)? */
export const caller = (kind, at, here = () => true) => CALLERS.push({ kind, at, here, wait: drawIn(VOICES[kind].gap) * Math.random() });
/** One call now: what an animal says when you startle it. */
export function call(kind, at) { const V = VOICES[kind], name = V.names[Math.floor(Math.random() * V.names.length)]; if (ready(name)) snd(name, at, gainFor(name, V.db)); last[kind] = 0; }
const ready = (name) => { if (BUF[name]) return true; soundLater(name); return false; };
function tick(dt) {
  if (!AC || S.mute) return; for (const k in last) last[k] += dt; const ear = earAt();
  for (const c of CALLERS) {
    const V = VOICES[c.kind]; if (c.at.distanceTo(ear) > V.far || !c.here()) continue;
    for (const n of V.names) if (!BUF[n]) ready(n); // fetched when you first come near one
    if ((c.wait -= dt) > 0) continue; if ((last[c.kind] ?? 9) < APART) { c.wait = APART; continue; }
    c.wait = drawIn(V.gap); call(c.kind, c.at);
  }
}

export function init() {
  // mean levels of the files, as the others (ffmpeg volumedetect)
  Object.assign(AUDIO.mean, { sheep_1: -18.3, sheep_2: -16.8, sheep_3: -20.4, duck_1: -19.4, duck_2: -18.5, crow_1: -13.7, dove_1: -13.6, dove_2: -13.6, rat_1: -12.4, rat_2: -13.9, owl_1: -18.8, owl_2: -20.5, bee_1: -27.1, bee_2: -22.1 });
  critters.push({ tick });
}
