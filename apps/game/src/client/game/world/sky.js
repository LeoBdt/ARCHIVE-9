import { $, T, rng } from "../engine/boot.js";
import { S, SKY_DISC, SPILL, SUN_DIR, SUN_LEN, UNIT, WIN_DARK, WIN_LIT, add, cam, hemi, hv, pixTex, scene, simT, sun } from "../engine/three-setup.js";
import { nightOnly } from "./surroundings.js";
import { lampPick, lightTick } from "./lights.js";
import { wxState, wxTick } from "./weather.js";
import { fallTick } from "./weather-fall.js";
import { boardTick } from "./waiting-room-spell-tower.js";

/* ---------- sky: the hour of Paris picks the light (nine moments from night to dusk), a dithered dome, clouds, sun or moon ---------- */
// The nine looks of the sky. Each is reached at one moment of the real day in Paris (`at`) and the sky glides between two of them.
//   sky: zenith, middle, horizon (cut in nine flat bands on the dome) · fog: colour, near, far · hemi: sky colour, ground colour, strength
//   sun: colour and strength of the one light that casts shadows (the moon at night) · shadow: how dark · cloud, orb: tints
//   stars 0..1 · lamp 0..1: windows, torches and room lights (S.isNight is lamp > 0.5)
// `at`: sun height in degrees, morning (am) or evening (pm). -12 = nautical twilight, -5 = the light switches between sun and moon
// (just past civil twilight, when the sun gives nothing), -0.833 = sunrise and sunset (refraction + half a disc), 6 = golden hour.
// Strengths are set on measures (tools/lum.mjs): by day a sunlit surface shows its palette colour (a flat white light of strength π would give
// exactly that; the first rig gave 63 % of it), at night the ground stays readable. captures/lumiere-mesures.txt has the figures.
export const PHASES = [
  { id: "night", name: "Nuit", at: ["am", -12], sky: ["#060a1c", "#0f1530", "#2a3566"], fog: ["#243064", 150, 560], hemi: ["#9db0ff", "#3a4668", 1.15], sun: ["#a9b8ff", 0.85], shadow: 0.45, cloud: "#2a3566", orb: "#e6ecff", stars: 1, lamp: 1 },
  { id: "dawn", name: "Aube", at: ["am", -5], sky: ["#1d2a5c", "#6a6fa8", "#f0a9a0"], fog: ["#b9a3b8", 90, 430], hemi: ["#b8bcf0", "#4c4e66", 1.4], sun: ["#d0c0e8", 0.5], shadow: 0.25, cloud: "#e59aa6", orb: "#ffd9a0", stars: 0.35, lamp: 1 },
  { id: "sunrise", name: "Lever du soleil", at: ["am", -0.833], sky: ["#3f6fc4", "#f2b98a", "#ffd36b"], fog: ["#f3cfa0", 100, 470], hemi: ["#ffe4cc", "#74705c", 1.45], sun: ["#ffbe74", 2], shadow: 0.5, cloud: "#ffc79a", orb: "#ffe08a", stars: 0, lamp: 0.6 },
  { id: "morning", name: "Matin", at: ["am", 8], sky: ["#4a94e6", "#86bff6", "#e6f1ff"], fog: ["#d9eaff", 140, 540], hemi: ["#ffffff", "#8a9a78", 1.7], sun: ["#fff0cc", 2.3], shadow: 0.55, cloud: "#ffffff", orb: "#fff3c4", stars: 0, lamp: 0 },
  { id: "noon", name: "Midi", at: ["noon"], sky: ["#4f9ae8", "#8ec5ff", "#d8ecff"], fog: ["#cfe6ff", 150, 560], hemi: ["#ffffff", "#8a9a78", 1.8], sun: ["#fffaf0", 2.5], shadow: 0.6, cloud: "#ffffff", orb: "#fff8e0", stars: 0, lamp: 0 },
  { id: "afternoon", name: "Après-midi", at: ["mid"], sky: ["#4b90de", "#8fc0f5", "#e4ecf6"], fog: ["#d6e4f2", 150, 560], hemi: ["#fff8ea", "#8a9a78", 1.75], sun: ["#ffeec2", 2.4], shadow: 0.6, cloud: "#fffaf0", orb: "#fff0b8", stars: 0, lamp: 0 },
  { id: "golden", name: "Heure dorée", at: ["pm", 6], sky: ["#5a8fd0", "#f0cf9a", "#ffd98a"], fog: ["#f2d6a2", 130, 520], hemi: ["#ffecc8", "#8e8868", 1.85], sun: ["#ffc670", 2.35], shadow: 0.55, cloud: "#ffe0a8", orb: "#ffd070", stars: 0, lamp: 0 },
  { id: "sunset", name: "Coucher du soleil", at: ["pm", -0.833], sky: ["#3a4f9c", "#e8845a", "#ff9a3d"], fog: ["#e9a07a", 110, 480], hemi: ["#ffd0b4", "#6c5a52", 1.4], sun: ["#ff8446", 1.9], shadow: 0.5, cloud: "#ff9a70", orb: "#ff8a4a", stars: 0.05, lamp: 0.7 },
  { id: "dusk", name: "Crépuscule", at: ["pm", -5], sky: ["#141a48", "#4a3a80", "#b0608c"], fog: ["#5b4a80", 110, 480], hemi: ["#aca2ee", "#4a4664", 1.5], sun: ["#b8aaf0", 0.55], shadow: 0.25, cloud: "#7a4a80", orb: "#e6ecff", stars: 0.5, lamp: 1 },
];
export let PHASE;
// Paris (Notre-Dame), and the sun of the game: it rises in the east (+x), stands in the south (+z) at solar noon and sets in the west,
// at the real hours of Paris for the date. Its height is the game's own (62° at noon all year, so noon always has short shadows;
// the real December sun never passes 18°). The moon does the same walk through the night, up to 50°.
const PARIS = { lat: 48.853, lon: 2.35 }, SUN_TOP = 62, MOON_TOP = 50;
// the light that casts shadows never goes under 14°: lower, a shadow is over four times as long as its wall and leaves the shadow map
const LIGHT_MIN = 14, RAD = Math.PI / 180;
// Sunrise, solar noon and the hour the sun crosses a height, in UTC hours of that day (NOAA's short formulas: good to a minute or two)
function ephemeris(date) {
  const n = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000);
  const g = ((2 * Math.PI) / 365) * (n - 1 + 0.5);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const noon = 12 - PARIS.lon / 15 - eot / 60, la = PARIS.lat * RAD, top = 90 - PARIS.lat + dec / RAD;
  // hours between solar noon and the sun standing at `deg` (clamped: a height the sun never reaches that day counts as noon or midnight)
  const half = (deg) => Math.acos(Math.min(1, Math.max(-1, (Math.sin(deg * RAD) - Math.sin(la) * Math.sin(dec)) / (Math.cos(la) * Math.cos(dec))))) / RAD / 15;
  return { noon, top, half };
}
// the nine moments of today, in UTC hours, in order
function phaseHours(date = new Date()) {
  const e = ephemeris(date), at = {};
  for (const p of PHASES) { const [k, deg] = p.at; if (k === "am" || k === "pm") at[p.id] = e.noon + (k === "am" ? -1 : 1) * e.half(Math.min(deg, e.top * 0.5)); }
  at.noon = e.noon; at.afternoon = (at.noon + at.golden) / 2;
  return { at, rise: at.sunrise, set: at.sunset, nightEnd: at.night, nightStart: e.noon + e.half(PHASE.night.at[1]) };
}
// what the sky looks like at an hour: two phases and how far between them, where the sun and the moon stand
export let SKYV;
export const mkLook = () => ({ sky: [new T.Color(), new T.Color(), new T.Color()], fog: new T.Color(), fogN: 0, fogF: 0, hemiC: new T.Color(), hemiG: new T.Color(), hemiI: 0, sunC: new T.Color(), sunI: 0, shadow: 0, cloud: new T.Color(), orb: new T.Color(), stars: 0, lamp: 0, dir: new T.Vector3(0, 1, 0), disc: new T.Vector3(0, 1, 0), discS: 44 });
export let LOOKS;
export let skyCur;
let skyTo;
// (look/light.js glides values of its own with these: names of colours, names of numbers. Empty without it)
export const LOOK_MORE = { c: [], n: [] };
export function mixLook(out, a, b, k) {
  for (const c of LOOK_MORE.c) (out[c] ??= new T.Color()).lerpColors(a[c], b[c], k); for (const n of LOOK_MORE.n) out[n] = a[n] + (b[n] - a[n]) * k;
  for (let i = 0; i < 3; i++) out.sky[i].lerpColors(a.sky[i], b.sky[i], k);
  for (const c of ["fog", "hemiC", "hemiG", "sunC", "cloud", "orb"]) out[c].lerpColors(a[c], b[c], k);
  for (const n of ["fogN", "fogF", "hemiI", "sunI", "shadow", "stars", "lamp", "discS"]) out[n] = a[n] + (b[n] - a[n]) * k;
  out.dir.lerpVectors(a.dir, b.dir, k); if (out.dir.lengthSq() < 1e-4) out.dir.copy(b.dir); out.dir.normalize();
  out.disc.lerpVectors(a.disc, b.disc, k); if (out.disc.lengthSq() < 1e-4) out.disc.copy(b.disc); out.disc.normalize();
}
// east → south → west: f = 0 at rising, 1 at setting; `min` keeps the light off the ground
const arc = (v, f, top, min = -90) => { const a = Math.PI * f, el = Math.max(min, top * Math.sin(a)) * RAD; return v.set(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a)); };
function skyAt(out, h, H) {
  const ids = PHASES.map((p) => p.id), n = ids.length; let i, k;
  // before the first moment and after the last one it is plain night
  if (h >= H.at.night && h < H.nightStart) { for (i = 0; i < n - 1 && h >= H.at[ids[i + 1]]; i++); const t0 = H.at[ids[i]], t1 = i === n - 1 ? H.nightStart : H.at[ids[i + 1]]; k = (h - t0) / (t1 - t0); } else { i = 0; k = 0; }
  const a = LOOKS[ids[i]], b = LOOKS[ids[(i + 1) % n]];
  // the sun lights from dawn to dusk, the moon the rest of the time; both looks are dim there, so the light can change sides unseen
  const day = h >= H.at.dawn && h < H.at.dusk, f = (h - H.rise) / (H.set - H.rise), nightLen = 24 - (H.set - H.rise), g = ((h - H.set + 24) % 24) / nightLen;
  if (day) { arc(a.dir, Math.min(1, Math.max(0, f)), SUN_TOP, LIGHT_MIN); arc(a.disc, f, SUN_TOP); a.discS = 44; } else { arc(a.dir, g, MOON_TOP, LIGHT_MIN); arc(a.disc, g, MOON_TOP); a.discS = 30; }
  b.dir.copy(a.dir); b.disc.copy(a.disc); b.discS = a.discS;
  mixLook(out, a, b, k); out.day = day; out.up = day ? f > -0.01 && f < 1.01 : g > 0 && g < 1;
  return k < 0.5 ? ids[i] : ids[(i + 1) % n];
}
const utcHour = (d = new Date()) => d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
let domeTex;
const BANDS = 9;
let bandC;
function paintDome(l) {
  const c = domeTex.image.getContext("2d"), cols = [];
  for (let i = 0; i < BANDS; i++) { const f = (i / (BANDS - 1)) * 2; bandC.lerpColors(l.sky[Math.min(1, Math.floor(f))], l.sky[Math.min(1, Math.floor(f)) + 1], f - Math.min(1, Math.floor(f))); cols.push(bandC.getStyle()); }
  for (let y = 0; y < 64; y++) { c.fillStyle = cols[Math.round(Math.min(1, y / 34) * (BANDS - 1))]; c.fillRect(0, y, 64, 1); }
  domeTex.needsUpdate = true;
}
export let dome;
let stars;
let orbMat;
export let sunDisc;
export let cloudMat;
export let clouds;
// the lamps (torches, lit rooms, lamp posts, lanterns, the light of each place) are shared out by 62-lights.js
export const roomLights = [];
export function lightRooms() { lampPick(); }
// motes: pollen by day, fireflies by night, always around you
export const MOTES = 150;
export let moteBase;
export let motes;
let GLASS;
let WARM;
let UNLIT;
let POLLEN;
let FIREFLY;
// puts a look on the scene (every value is written into what already exists: nothing is created here)
// added to by weather.js, window-glass.js then lights.js: it is first called before they are ready
export let skyWorn; // the look the sky wears now, weather included (look/light.js reads it)
export let applySky = function (l) {
  skyWorn = l; paintDome(l); scene.background.copy(l.sky[2]); scene.fog.color.copy(l.fog); scene.fog.near = l.fogN; scene.fog.far = l.fogF;
  hemi.intensity = l.hemiI; hemi.color.copy(l.hemiC); hemi.groundColor.copy(l.hemiG);
  sun.intensity = l.sunI; sun.color.copy(l.sunC); sun.shadow.intensity = l.shadow; SUN_DIR.copy(l.dir).multiplyScalar(SUN_LEN); SKY_DISC.copy(l.disc);
  const night = l.lamp > 0.5, was = S.isNight; S.isNight = night;
  WIN_LIT.color.lerpColors(GLASS, WARM, l.lamp); WIN_LIT.userData.o = 0.3 + 0.3 * l.lamp; WIN_LIT.blending = night ? T.AdditiveBlending : T.NormalBlending;
  WIN_DARK.color.lerpColors(GLASS, UNLIT, l.lamp); WIN_DARK.userData.o = 0.3 + 0.2 * l.lamp; SPILL.visible = night;
  stars.visible = l.stars > 0.02; stars.material.opacity = l.stars; if (night !== was) nightOnly.forEach((m) => (m.visible = night));
  orbMat.color.copy(l.orb); sunDisc.scale.setScalar(l.discS); sunDisc.visible = l.up; cloudMat.color.copy(l.cloud);
  motes.material.color.lerpColors(POLLEN, FIREFLY, l.lamp); motes.material.size = night ? 3 : 2; motes.material.opacity = 0.6 + 0.4 * l.lamp;
};
// which sky is wanted: the hour of Paris, or the phase picked with the « Ciel » button (seen at its own hour of today)
export function sky() {
  const H = phaseHours(), h = SKYV.mode ? (SKYV.mode === "night" ? H.nightStart + 2 : H.at[SKYV.mode]) : utcHour();
  S.phase = skyAt(skyTo, h, H); if (SKYV.mode) S.phase = SKYV.mode;
  SKYV.at = simT; SKYV.settle = 3;
  if (SKYV.first) { SKYV.first = false; mixLook(skyCur, skyTo, skyTo, 1); skyCur.up = skyTo.up; applySky(skyCur); SKYV.settle = 0; }
  $("#night span").textContent = `Ciel : ${SKYV.mode ? PHASE[SKYV.mode].name.toLowerCase() : "heure de Paris"}`;
}
// the « Ciel » button: the hour of Paris, then each phase in turn
export function nextSky() { const ids = PHASES.map((p) => p.id), i = ids.indexOf(SKYV.mode); SKYV.mode = SKYV.mode === null ? ids[1] : i === 0 ? null : ids[(i + 1) % ids.length]; sky(); }
// every frame: the dome, the stars and the disc stay around the camera; the look glides to the wanted one (asked again every 30 s)
export function skyTick(dt) {
  boardTick(); wxTick(dt);
  if (simT - SKYV.at > 30) sky();
  if (SKYV.settle > 0) { SKYV.settle -= dt; const done = SKYV.settle <= 0; mixLook(skyCur, skyCur, skyTo, done ? 1 : 1 - Math.exp(-dt * 3)); skyCur.up = skyTo.up; applySky(skyCur); }
  dome.position.copy(cam.position); stars.position.copy(cam.position); sunDisc.position.copy(cam.position).addScaledVector(SKY_DISC, 620); sunDisc.lookAt(cam.position);
  fallTick(dt); wxState(); lightTick(dt);
}

// Assigned from other files.
export const set_applySky = (v) => (applySky = v);


export function init() {
PHASE = Object.fromEntries(PHASES.map((p) => [p.id, p]));
// what the sky looks like at an hour: two phases and how far between them, where the sun and the moon stand
SKYV = { mode: hv("phase") && PHASE[hv("phase")] ? hv("phase") : S.night === true ? "night" : S.night === false ? "noon" : null, settle: 0, at: -99, first: true };
LOOKS = Object.fromEntries(PHASES.map((p) => { const l = mkLook(); p.sky.forEach((c, i) => l.sky[i].set(c)); l.fog.set(p.fog[0]); l.fogN = p.fog[1]; l.fogF = p.fog[2]; l.hemiC.set(p.hemi[0]); l.hemiG.set(p.hemi[1]); l.hemiI = p.hemi[2]; l.sunC.set(p.sun[0]); l.sunI = p.sun[1]; l.shadow = p.shadow; l.cloud.set(p.cloud); l.orb.set(p.orb); l.stars = p.stars; l.lamp = p.lamp; return [p.id, l]; }));
skyCur = mkLook();
skyTo = mkLook();
domeTex = pixTex(64, 64, () => { /* blank, painted later */ });
bandC = new T.Color();
dome = add(new T.Mesh(new T.SphereGeometry(760, 24, 12), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, depthWrite: false, map: domeTex })));
stars = (() => { const g = new T.BufferGeometry(), p = []; const r = rng(77); for (let i = 0; i < 600; i++) { const a = r() * 6.28, e = 0.12 + r() * 1.3, d = 700; p.push(Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d); } g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); return add(new T.Points(g, new T.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false }))); })();
orbMat = new T.MeshBasicMaterial({ color: "#fff3c4", fog: false });
sunDisc = add(new T.Mesh(UNIT, orbMat)); sunDisc.scale.setScalar(44);
cloudMat = new T.MeshBasicMaterial({ color: "#ffffff", fog: false });
clouds = Array.from({ length: 11 }, (_, i) => { const r = rng(i + 40), g = new T.Group(); for (let k = 0; k < 4; k++) { const m = new T.Mesh(UNIT, cloudMat); m.scale.set(16 + r() * 22, 4 + r() * 3, 10 + r() * 12); m.position.set((r() - 0.5) * 26, r() * 4, (r() - 0.5) * 14); g.add(m); } g.position.set((r() - 0.5) * 640, 85 + r() * 50, (r() - 0.5) * 640); g.userData.v = 1.5 + r() * 2; return add(g); });
// motes: pollen by day, fireflies by night, always around you
moteBase = (() => { const r = rng(900); return Array.from({ length: MOTES }, () => [r() * 70, 0.4 + r() * 7, r() * 70, r() * 6.28, 0.5 + r()]); })();
motes = add(new T.Points(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(new Float32Array(MOTES * 3), 3)), new T.PointsMaterial({ color: "#fff6c8", size: 2, sizeAttenuation: false, transparent: true, opacity: 0.7 }))); motes.frustumCulled = false;
scene.background = new T.Color(); scene.fog = new T.Fog("#cfe6ff", 150, 560);
GLASS = new T.Color("#cfe8ff");
WARM = new T.Color("#ffb45a");
UNLIT = new T.Color("#2a3552");
POLLEN = new T.Color("#fff6c8");
FIREFLY = new T.Color("#d8ff7a");
sky();
}
