import * as T from "three";
import { $ } from "../engine/boot.js";
import { S, cam, hemi, scene, sun } from "../engine/three-setup.js";
import { LOOKS, LOOK_MORE, PHASES, SKYV, mkLook, sky, skyCur, skyWorn } from "../world/sky.js";
import { camTarget } from "../engine/loop.js";
import { WX, WXS } from "../world/weather.js";
import { LUM, LUM0, L_ } from "../world/lights.js";
import { deepHere } from "./rooms.js";
import { shopLit } from "./shop-light.js";
import { FOG_FROM, ST, U, full, on } from "./state.js";

/* ---------- the light of each hour, and of each weather ----------
   The game's own nine moments, with other values: a sun that is warmer and about twice as strong, a sky that fills the shadows with blue instead of
   white, and shadows that keep only that fill. Strengths go over 1 on purpose: the grade (glsl.js) brings them back under the screen's ceiling.
   glow: the light around the sun · air: metres at which two thirds of a thing are lost in the air · mist: how much lies on low ground
   exp, sat, con: exposure, colour, contrast · dark, light: what the darks and the lights are tinted with (multiplied) */
const HOURS = {
  night: { sky: ["#030828", "#0c1c64", "#2a4cae"], fog: "#142a72", hemi: ["#5f84ff", "#3c3c88", 1.05], sun: ["#a4c0ff", 1.35], shadow: 0.85, cloud: "#4a68c8", glow: ["#9db6ff", 0.4], air: 620, mist: 0.12, exp: 1.1, sat: 1.15, con: 0.3, dark: [0.84, 0.94, 1.2], light: [1.06, 1, 0.88] },
  dawn: { sky: ["#202e80", "#8a78cc", "#ffb3a0"], fog: "#9080c0", hemi: ["#9ea6ff", "#8a6c98", 1.4], sun: ["#e6b4ff", 0.9], shadow: 0.65, cloud: "#ffa8b4", glow: ["#ffb090", 0.6], air: 420, mist: 0.36, exp: 1.12, sat: 1.14, con: 0.26, dark: [0.93, 0.94, 1.14], light: [1.05, 1, 0.94] },
  sunrise: { sky: ["#3a70e0", "#ffc0b0", "#ffe2a0"], fog: "#c4b8e0", hemi: ["#92aeff", "#e8a890", 1.2], sun: ["#ffb480", 3.6], shadow: 0.92, cloud: "#ffd8c0", glow: ["#ffa860", 1], air: 470, mist: 0.22, exp: 1.06, sat: 1.14, con: 0.3, dark: [0.93, 0.94, 1.13], light: [1.04, 1, 0.95] },
  morning: { sky: ["#2378ee", "#7cc2ff", "#eef4ff"], fog: "#aed2fa", hemi: ["#94bcff", "#d0bca0", 1.3], sun: ["#fff0d2", 4.1], shadow: 0.93, cloud: "#ffffff", glow: ["#ffecc8", 0.45], air: 640, mist: 0.08, exp: 1.04, sat: 1.18, con: 0.3, dark: [0.93, 0.97, 1.09], light: [1.02, 1, 0.97] },
  noon: { sky: ["#1a70e8", "#5cb2fc", "#cfeaff"], fog: "#92c8f8", hemi: ["#90baff", "#d0bea2", 1.35], sun: ["#fff5e0", 4.3], shadow: 0.93, cloud: "#ffffff", glow: ["#fff4da", 0.35], air: 760, mist: 0.03, exp: 1.0, sat: 1.12, con: 0.32, dark: [0.92, 0.97, 1.09], light: [1.02, 1, 0.97] },
  afternoon: { sky: ["#1f74e4", "#74bcfa", "#fff0dc"], fog: "#aed0f4", hemi: ["#90b8ff", "#d8ba98", 1.28], sun: ["#ffe9c0", 4.4], shadow: 0.93, cloud: "#fffaf0", glow: ["#ffe6b4", 0.45], air: 680, mist: 0.04, exp: 1.02, sat: 1.18, con: 0.3, dark: [0.93, 0.96, 1.1], light: [1.03, 1, 0.96] },
  golden: { sky: ["#2a6ce0", "#8fb4f0", "#ffd894"], fog: "#d2b4c0", hemi: ["#8ea6ff", "#e8b088", 1.12], sun: ["#ffc070", 6.6], shadow: 0.94, cloud: "#ffe4c0", glow: ["#ffb050", 0.9], air: 1150, mist: 0.02, exp: 1.12, sat: 1.14, con: 0.36, dark: [0.92, 0.92, 1.14], light: [1.04, 1, 0.94] },
  sunset: { sky: ["#2a3cb8", "#b470b8", "#ffa84c"], fog: "#9078c0", hemi: ["#7088ff", "#c88090", 1.35], sun: ["#ff9850", 4.6], shadow: 0.92, cloud: "#ff9c80", glow: ["#ff8030", 1.0], air: 640, mist: 0.06, exp: 1.06, sat: 1.12, con: 0.32, dark: [0.94, 0.9, 1.18], light: [1.05, 1, 0.92] },
  dusk: { sky: ["#12165a", "#5c349c", "#f8687c"], fog: "#583c94", hemi: ["#7c7cff", "#80489a", 1.3], sun: ["#b8a0ff", 1.0], shadow: 0.7, cloud: "#c05c9c", glow: ["#ff6070", 0.6], air: 520, mist: 0.16, exp: 1.12, sat: 1.14, con: 0.3, dark: [0.9, 0.9, 1.2], light: [1.06, 1, 0.9] },
};
// the weathers keep what they say (a veil, a drizzle, a storm) but none of them takes the colours away: the veil is a pale sun through silver, the rain is blue, the storm violet
const SKIES = {
  voile: { g: 0.2, dk: 1, fn: 0.7, ff: 0.75, sun: 0.72, sh: 0.8, st: 0.6, mist: 0.8, shade: 0.75 },
  pluie: { g: 0.36, dk: 0.86, fn: 0.6, ff: 0.65, sun: 0.42, sh: 0.5, st: 0.2 },
  orage: { g: 0.46, dk: 0.62, fn: 0.45, ff: 0.55, sun: 0.26, sh: 0.3 },
};
const OLD = { looks: {}, wx: {}, lum: {} };
let NEW = null;
const clone = (l) => { const o = mkLook(); for (const k in o) if (o[k]?.copy) o[k].copy(l[k]); else if (Array.isArray(o[k])) o[k].forEach((c, i) => c.copy(l[k][i])); else o[k] = l[k]; return o; };
const EXTRA_C = ["glow", "dark", "light"], EXTRA_N = ["air", "mist", "exp", "sat", "con"];
function make(id, base) {
  const h = HOURS[id], l = clone(base); h.sky.forEach((c, i) => l.sky[i].set(c)); l.fog.set(h.fog); l.hemiC.set(h.hemi[0]); l.hemiG.set(h.hemi[1]); l.hemiI = h.hemi[2]; l.sunC.set(h.sun[0]); l.sunI = h.sun[1]; l.shadow = h.shadow; l.cloud.set(h.cloud);
  l.glow = new T.Color(h.glow[0]).multiplyScalar(h.glow[1]); l.dark = new T.Color().setRGB(...h.dark); l.light = new T.Color().setRGB(...h.light); for (const n of EXTRA_N) l[n] = h[n]; return l;
}
export function initLight() {
  for (const p of PHASES) OLD.looks[p.id] = LOOKS[p.id]; for (const w of WX) OLD.wx[w.id] = { ...w }; for (const k in LUM) OLD.lum[k] = LUM0[k].dose;
  NEW = Object.fromEntries(PHASES.map((p) => [p.id, make(p.id, LOOKS[p.id])]));
  for (const p of PHASES) { const n = NEW[p.id]; for (const k of [...EXTRA_C, ...EXTRA_N]) OLD.looks[p.id][k] = n[k]; } // (the grade has its hours even when the light keeps the game's own)
  // (a sky that is not an hour, the eclipse's: the night's grade, unless it has its own)
  for (const id in LOOKS) if (!NEW[id]) for (const k of [...EXTRA_C, ...EXTRA_N]) LOOKS[id][k] ??= k === "exp" ? 1.45 : NEW.night[k];
  for (const k of EXTRA_C) skyCur[k] = NEW.noon[k].clone(); for (const k of EXTRA_N) skyCur[k] = NEW.noon[k];
  LOOK_MORE.c = EXTRA_C; LOOK_MORE.n = EXTRA_N; ST.listen.push(swap); const own = scene.onBeforeRender; scene.onBeforeRender = function (...a) { own.apply(this, a); fogBack(); photo(true); }; const after = scene.onAfterRender; scene.onAfterRender = function (...a) { photo(false); after.apply(this, a); };
}
function swap() {
  const l = on("lumiere"); for (const p of PHASES) LOOKS[p.id] = (l ? NEW : OLD.looks)[p.id];
  for (const w of WX) Object.assign(w, OLD.wx[w.id], l ? SKIES[w.id] : null); Object.assign(WXS.cur, WX.find((w) => w.id === WXS.last));
  // each place's own tint, over a light that has colours of its own: half of it outdoors, or the town at the golden hour turns mustard
  for (const k in LUM) { const d = l ? OLD.lum[k] * 0.55 : OLD.lum[k]; if (LUM[k].dose === LUM0[k].dose) LUM[k].dose = d; LUM0[k].dose = d; }
  L_.cur = null; SKYV.first = true; sky();
  $("#shade").style.opacity = on("etalonnage") ? "0.4" : ""; // the page's own dark corners, lighter once the grade holds the picture
}
const G = new T.Color(1, 0.93, 0.8), STORM = new T.Color("#4a558e");
let near = 0;
// a great emote draws the camera back and the fog with it, just before the picture (emotes/zone-camera.js): so does ours. The air starts behind what
// you look at: from high over the town, the town is clear and the mountains are far
const fogBack = () => { U.lkFogN.value = Math.max(FOG_FROM, camTarget.distanceTo(cam.position) * 1.1) + Math.max(0, (scene.fog?.near ?? 0) - near); };
// the map's photo of the kingdom has no fog and no grade to bring our lights back under white: it is taken with the strengths the game had
let shot = null;
function photo(before) {
  if (!before) { if (shot) [sun.intensity, hemi.intensity] = shot; shot = null; return; } if (scene.fog || !on("lumiere")) return;
  const n = L_.lamp, k = (f) => (OLD.looks.noon[f] / NEW.noon[f]) * (1 - n) + (OLD.looks.night[f] / NEW.night[f]) * n; shot = [sun.intensity, hemi.intensity]; sun.intensity *= k("sunI"); hemi.intensity *= k("hemiI");
}
export function lightFrame() {
  const l = skyCur, w = WXS.cur, dull = w.g; // what the weather leaves of the hour
  U.lkSkyZ.value.copy(skyWorn.sky[0]); U.lkSkyM.value.copy(skyWorn.sky[1]); U.lkSkyH.value.copy(skyWorn.sky[2]); U.lkFogC.value.copy(scene.fog?.color ?? l.fog);
  U.lkSunGlow.value.copy(l.glow).multiplyScalar(1 - Math.min(1, dull * 1.5)); U.lkSunDir.value.copy(sun.position).sub(sun.target.position).normalize(); U.lkDisc.value.copy(l.disc);
  U.lkNight.value = l.lamp; U.lkStars.value = l.stars * w.st; U.lkFogL.value = l.air * (scene.fog ? scene.fog.far / l.fogF : 1); // (the weather, the place and the entry's sheet of mist bring the game's own fog nearer: so do they here)
  U.lkMist.value = Math.min(0.7, l.mist + 0.3 * w.mist);
  U.lkExp.value = l.exp; U.lkSat.value = l.sat; U.lkCon.value = l.con; U.lkLift.value.copy(l.dark); U.lkGain.value.copy(l.light);
  U.lkFogC.value.lerp(STORM, Math.min(0.6, dull)); // a storm is violet and slate blue, not grey
  near = scene.fog?.near ?? 0;
  if (S.room || deepHere()) { U.lkFogL.value = 900; U.lkMist.value = 0; } if (deepHere()) { U.lkCon.value = 0.6; U.lkExp.value = 1.12; } // (no hour down there: the same grade by day and by night)
  // the ground sends back the sun that falls on it
  U.lkBounce.value.copy(sun.color).multiply(G).multiplyScalar(on("lumiere") ? sun.intensity * 0.075 * (shopLit() ? 0.12 : S.room ? 0.4 : 1) : 0);
  U.lkRim.value.copy(hemi.color).lerp(sun.color, 0.35).multiplyScalar(0.55 + 0.25 * l.lamp + (full() ? 0.1 : 0)).multiplyScalar(S.room ? 0.4 : 1); // (indoors there is no sky behind anyone)
}
