import { $, DBG, REDUCED, T, V } from "../engine/boot.js";
import { S, add, cam, hemi, hv, simT } from "../engine/three-setup.js";
import { earR, snd } from "../sound/sound.js";
import { groundAt } from "./land.js";
import { SKYV, applySky, mixLook, mkLook, skyCur, set_applySky } from "./sky.js";
import { wxGust, wxThunder } from "../sound/weather-audio.js";
import { L_, globalLight } from "./lights.js";
import { camTarget } from "../engine/loop.js";
import { html, put } from "../../ui/html.ts";

/* ---------- weather: four skies (clair, voilé, pluie fine, orage) on top of the nine moments of the day ---------- */
// ONE value drives it: the face of its last reflection (self.icon, the same one the kiosk's « Météo de l'humeur » reads).
// Kiosk (apps/screen rotation.ts WEATHER): tired rain · curious aurora · amused sun · annoyed/angry storm · glitch static · anything else calm.
// Folded into four: sun and calm = clair, aurora = voilé, rain = pluie, storm and static = orage (a glitch is the one day it came apart).
const WX_OF_FACE = { neutral: "clair", amused: "clair", curious: "voile", tired: "pluie", annoyed: "orage", angry: "orage", glitch: "orage" };
export const weatherOfFace = (face) => WX_OF_FACE[face] ?? "clair";
// the mockup's four moods (MOODS in 05-data.js) as the faces they would be in prod
export const MOOD_FACE = ["curious", "neutral", "tired", "amused"];
// g: how far the colours go grey · dk: how dark that grey is · fn/ff: fog near/far kept · sun/sh: sun strength and shadow kept · st: stars kept
// rain, wind, mist, shade (the shadows of the clouds on the land): 0..1, read by 62-wx-fall.js and 73-wx-audio.js
export const WX = [
  { id: "clair", name: "Clair", g: 0, dk: 1, fn: 1, ff: 1, sun: 1, sh: 1, st: 1, rain: 0, wind: 0, mist: 0, shade: 0 },
  { id: "voile", name: "Voilé", g: 0.62, dk: 0.9, fn: 0.5, ff: 0.6, sun: 0.5, sh: 0.35, st: 0.4, rain: 0, wind: 0.12, mist: 1, shade: 1 },
  { id: "pluie", name: "Pluie fine", g: 0.72, dk: 0.74, fn: 0.4, ff: 0.5, sun: 0.35, sh: 0.18, st: 0.15, rain: 0.4, wind: 0.3, mist: 0.5, shade: 0.4 },
  { id: "orage", name: "Orage", g: 0.82, dk: 0.5, fn: 0.25, ff: 0.4, sun: 0.2, sh: 0.08, st: 0, rain: 1, wind: 1, mist: 0.25, shade: 0 },
];
const WX_KEYS = ["g", "dk", "fn", "ff", "sun", "sh", "st", "rain", "wind", "mist", "shade"];
export let WXI;
// strike: the lightning under way (null = none, and then no light of it is left anywhere) · thunder: what is still to be heard, [when, metres, pan]
// wet: the ground, slower than the rain both ways · gust: 0..1, on top of the weather's own wind
export let WXS;
const wxTarget = () => WXI[WXS.hand ?? weatherOfFace(WXS.face ?? MOOD_FACE[S.mood])];

/* --- lightning. Everything about a strike is worked out from the moment it struck (flashOf): nothing is left to count down,
   so taking the strike away (stormOff) takes all of its light away on the same frame --- */
export const SOUND_MS = 340; // metres a second: what puts the thunder after the light
// two bursts, a fifth of a second apart, then it dies out: under the three flashes a second that are safe to look at (WCAG 2.3.1). Reduced motion: one soft glow
const FLASH_S = 0.75;
function flashOf(t) { if (t < 0 || t >= FLASH_S) return 0; if (REDUCED) return 0.35 * (1 - t / FLASH_S); return t < 0.06 ? 1 : t < 0.18 ? 0.25 : t < 0.26 ? 0.85 : 0.7 * ((FLASH_S - t) / (FLASH_S - 0.26)) ** 2; }
// the bolt: a jagged ribbon and its branches, wide enough to hold three pixels at its distance, in a wider pale one
const BOLT_MAX = 60, boltMesh = (color, opacity) => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(BOLT_MAX * 18), 3)); const m = add(new T.Mesh(g, new T.MeshBasicMaterial({ color, transparent: true, opacity, fog: false, depthWrite: false, side: T.DoubleSide }))); m.frustumCulled = false; m.visible = false; m.raycast = () => { /* the pointer goes through */ }; m.renderOrder = 4; return m; };
export let boltHalo;
export let bolt;
// where one falls: in front of you two times out of three, on the first rock or open land past the towns (150 m from the keep and more), never on a house
function boltSpot() {
  const a = Math.random() < 0.67 ? Math.atan2(cam.position.x - camTarget.x, cam.position.z - camTarget.z) + Math.PI + (Math.random() - 0.5) * 0.8 : Math.random() * 6.28, sx = Math.sin(a), sz = Math.cos(a), far = 165 + Math.random() * 45;
  let x = camTarget.x, z = camTarget.z, d = 0; for (; d < 520; d += 4) { x = camTarget.x + sx * d; z = camTarget.z + sz * d; if (d > 70 && Math.hypot(x, z) > far) break; }
  return { x, z, d, y: Math.max(-1, groundAt(x, z)) };
}
function drawBolt(q) {
  // seen flat, facing you: `side` runs across your sight
  const l = Math.hypot(q.x - cam.position.x, q.z - cam.position.z), side = V((q.z - cam.position.z) / l, 0, -(q.x - cam.position.x) / l), px = (2 * l * Math.tan((cam.fov * Math.PI) / 360)) / (innerHeight / S.px), seg = [];
  const run = (u, y, end, w, step) => { while (y > end && seg.length < BOLT_MAX) { const nu = u + (Math.random() - 0.5) * step * 1.5, ny = Math.max(end, y - step * (0.6 + Math.random() * 0.8)); seg.push([u, y, nu, ny, w]); if (w === 1 && Math.random() < 0.28) run(nu, ny, Math.max(end, ny - step * (2 + Math.random() * 3)), 0.55, step * 0.7); u = nu; y = ny; } return u; };
  // it is drawn from the ground's point: the last jag lands on it
  const end = run(0, q.y + 150, q.y, 1, 11);
  for (const [m, wide] of [[bolt, 3], [boltHalo, 8]]) {
    const p = m.geometry.attributes.position.array; p.fill(0);
    seg.forEach(([u0, y0, u1, y1, w], i) => { const e = (wide * px * w) / 2, P = (u, y) => [q.x + side.x * (u - end), y, q.z + side.z * (u - end)], a = P(u0 - e, y0), b = P(u0 + e, y0), c = P(u1 + e, y1 - 0.6), d = P(u1 - e, y1 - 0.6); p.set([...a, ...b, ...c, ...a, ...c, ...d], i * 18); });
    m.geometry.attributes.position.needsUpdate = true;
  }
}
// a strike: one time in two a bolt on the land around, else a glow of the clouds from far away (1 to 3 km), weaker, its thunder late and low
function strike(near = Math.random() < 0.5) {
  const q = near ? boltSpot() : null, d = near ? q.d : 1000 + Math.random() * 2000, a = near ? Math.atan2(q.x - camTarget.x, q.z - camTarget.z) : Math.random() * 6.28;
  if (near) drawBolt(q);
  WXS.strike = { at: simT, amp: near ? 1 : 0.45, bolt: near };
  WXS.thunder.push([simT + d / SOUND_MS, d, Math.sin(a) * earR.x + Math.cos(a) * earR.z]);
}
// no lightning left: its light, its bolt, and (all) the thunder still on its way and the gust. The one way out, called whenever what you see is cut
function stormOff(all = false) {
  if (all) { WXS.thunder.length = 0; WXS.gust = 0; WXS.gustAt = -9; }
  if (!WXS.strike && WXS.flash === 0) return;
  WXS.strike = null; WXS.flash = 0; bolt.visible = boltHalo.visible = false; globalLight(); applySky(skyCur); SKYV.settle = Math.max(SKYV.settle, 0.1); // (a look laid over the sky, the fireworks' or the deploy's, comes back on the next frame)
}

let wxTmp;
let wxC;
export let WHITE;
// the grey of a colour, as dark as `dk`, a little blue: mixed in by `g`
function wxGrey(c, g, dk) { const lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; wxC.setRGB(lum * dk * 0.94, lum * dk * 0.98, lum * dk * 1.06); c.lerp(wxC, g); }
// a look with the weather laid over it (a copy: the day's own look is never touched)
function wxLook(l) {
  const w = WXS.cur; if (w.g < 0.001 && WXS.flash < 0.01) return l;
  mixLook(wxTmp, l, l, 1); wxTmp.up = l.up; wxTmp.day = l.day;
  for (const c of [...wxTmp.sky, wxTmp.fog, wxTmp.hemiC, wxTmp.hemiG, wxTmp.cloud]) wxGrey(c, w.g, w.dk);
  wxGrey(wxTmp.cloud, w.g * 0.5, w.dk * 0.8); // clouds get heavier on top of the grey
  wxTmp.fogN *= w.fn; wxTmp.fogF *= w.ff; wxTmp.sunI *= w.sun; wxTmp.shadow *= w.sh; wxTmp.stars *= w.st; wxTmp.hemiI *= 1 - (1 - w.dk) * 0.4;
  if (w.g > 0.6) wxTmp.up = false; // no sun or moon disc through a storm
  const f = WXS.flash; if (f > 0.01) for (const c of [...wxTmp.sky, wxTmp.fog]) c.lerp(WHITE, f * 0.45);
  return wxTmp;
}
// it glides from one weather to the next (about 3 s) and the day's look is put on again while anything moves
let _applySky;

// the « Météo » button: it follows the mood; a click picks each weather in turn, then goes back to the mood
let bWx;
export function syncWxButton() { const t = wxTarget(); bWx.querySelector("span").textContent = WXS.hand ? `Météo : ${t.name.toLowerCase()}` : `Météo : humeur (${t.name.toLowerCase()})`; }
function nextWeather() { const ids = WX.map((w) => w.id), i = ids.indexOf(WXS.hand); WXS.hand = i === ids.length - 1 ? null : ids[i + 1]; syncWxButton(); }

// every frame, before the sky's own (skyTick)
export function wxTick(dt) {
  const to = wxTarget(), w = WXS.cur, k = 1 - Math.exp(-dt * 1.2); let moving = false;
  for (const n of WX_KEYS) { const d = to[n] - w[n]; if (Math.abs(d) > 0.002) { w[n] += d * k; moving = true; } else w[n] = to[n]; }
  // the weather turns, you go in or out, you take off or land: what was flashing is over
  if (WXS.last !== to.id) { WXS.last = to.id; syncWxButton(); stormOff(true); WXS.nextBolt = 1.5; WXS.nextGust = 2; }
  if (WXS.room !== S.room) { WXS.room = S.room; stormOff(); }
  if (WXS.tp !== !!S.tp) { WXS.tp = !!S.tp; stormOff(true); }
  const storm = to.id === "orage", sky = !camTarget || camTarget.y > -1; // under the ground (crypt, sewers) no lightning is seen
  // a strike every 6 to 15 s, a gust every 5 to 12
  if (storm && !S.tp) {
    if ((WXS.nextBolt -= dt) <= 0) { WXS.nextBolt = 6 + Math.random() * 9; strike(); }
    if ((WXS.nextGust -= dt) <= 0) { WXS.nextGust = 5 + Math.random() * 7; WXS.gustAt = simT; wxGust(); }
  }
  { const u = (simT - WXS.gustAt) / 5; WXS.gust = storm && u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 2 : 0; } // 5 s: the length of the samples
  const X = WXS.strike, f = X && storm && sky ? X.amp * flashOf(simT - X.at) : 0;
  if (X && simT - X.at >= FLASH_S) stormOff();
  else if (X) { WXS.flash = f; bolt.visible = boltHalo.visible = X.bolt && f > 0.2; globalLight(1 + 1.6 * f * (S.room ? 0.4 : 1), "#cfd4ff", f * 0.5); moving = true; }
  for (let i = WXS.thunder.length - 1; i >= 0; i--) if (WXS.thunder[i][0] <= simT) { const [, d, pan] = WXS.thunder.splice(i, 1)[0]; wxThunder(d, pan); }
  // the ground is soaked in 4 s and dries in 15
  { const r = Math.min(1, w.rain * 1.6); WXS.wet += (r - WXS.wet) * (1 - Math.exp(-dt / (r > WXS.wet ? 4 : 15))); if (Math.abs(r - WXS.wet) < 0.004) WXS.wet = r; }
  if (moving) SKYV.settle = Math.max(SKYV.settle, 0.1);
}
// body[data-wx], with #dbg
export function wxState() {
  if (DBG) document.body.dataset.wx = JSON.stringify({ id: WXS.last, flash: +WXS.flash.toFixed(2), bolt: bolt.visible, light: +L_.ext.k.toFixed(2), thunder: WXS.thunder.length, wet: +WXS.wet.toFixed(2), rain: +WXS.cur.rain.toFixed(2), hemi: +hemi.intensity.toFixed(2) });
}

export function init() {
WXI = Object.fromEntries(WX.map((w) => [w.id, w]));
// strike: the lightning under way (null = none, and then no light of it is left anywhere) · thunder: what is still to be heard, [when, metres, pan]
// wet: the ground, slower than the rain both ways · gust: 0..1, on top of the weather's own wind
WXS = { hand: hv("meteo") && WXI[hv("meteo")] ? hv("meteo") : null, face: null, cur: { ...WX[0] }, wet: 0, gust: 0, gustAt: -9, nextGust: 6, flash: 0, strike: null, thunder: [], nextBolt: 4, last: "", room: null, tp: false };
boltHalo = boltMesh("#a99cff", 0.45);
bolt = boltMesh("#fbf8ff", 1);
document.addEventListener("visibilitychange", () => { if (document.hidden) stormOff(true); });

wxTmp = mkLook();
wxC = new T.Color();
WHITE = new T.Color("#ffffff");
// it glides from one weather to the next (about 3 s) and the day's look is put on again while anything moves
_applySky = applySky; set_applySky((l) => _applySky(wxLook(l)));

// the « Météo » button: it follows the mood; a click picks each weather in turn, then goes back to the mood
bWx = document.createElement("button"); bWx.id = "bmeteo"; put(bWx, html`<i class="ic sky"></i><span>Météo</span>`);
$("#night").after(bWx);
bWx.onclick = () => { nextWeather(); snd("metalClick", null, 0.5); };
// prod: the site calls this with self.icon when a reflection lands
// start on the right weather, without gliding
{ const to = wxTarget(); Object.assign(WXS.cur, to); WXS.wet = Math.min(1, to.rain * 1.6); WXS.last = to.id; syncWxButton(); applySky(skyCur); }
}
