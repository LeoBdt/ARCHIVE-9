import { DBG, pick } from "../engine/boot.js";
import { S } from "../engine/three-setup.js";
import { AC, BUF, BUS, roomAt } from "./sound.js";
import { WXI, WXS } from "../world/weather.js";
import { OPT } from "../ui/options.js";
import { AUDIO, dbGain, earAt, gainFor, nowS, placeKeys } from "./audio.js";

/* ---------- the sound of the weather: rain (outside, or on the roof over you), thunder, gusts. Levels: AUDIO.weather (72-audio.js) ---------- */
export const WXA = { lp: null, duckUntil: 0, log: [], last: {} };
// what you hear of the outside goes through one low-pass, that closes when a roof is over you. The drops on that roof do not
export function wxIn(bed) {
  if (!WXA.lp) { WXA.lp = AC.createBiquadFilter(); WXA.lp.type = "lowpass"; WXA.lp.frequency.value = 20000; WXA.lp.connect(BUS.wx); }
  return bed === "amb_rainroof" ? BUS.wx : WXA.lp;
}
function wxCover(keys = placeKeys()) {
  const C = AUDIO.weather.cover, b = roomAt(earAt()); if (b?.airy) return C.airy;
  for (const k of keys) if (C[k]) return C[k]; return b ? C.room : C.open;
}
// light rain comes first, the downpour takes over from the level of « Pluie fine » up
const wxLight = () => Math.min(1, WXS.cur.rain / WXI.pluie.rain), wxHeavy = () => Math.max(0, (WXS.cur.rain - WXI.pluie.rain) / (1 - WXI.pluie.rain));
export const wxHush = () => { const [a, b] = AUDIO.weather.hush, h = wxHeavy(); return 1 + (a - 1) * wxLight() + (b - a) * h; };
export const wxMusic = () => { const D = AUDIO.weather.duck; return dbGain(OPT.amb ? D.light * wxLight() + (D.heavy - D.light) * wxHeavy() + (nowS() < WXA.duckUntil ? D.thunder : 0) : 0); };
// called by ambTick with its own `put` (a bed, its level, a share of it)
export function wxBeds(put, keys, open) {
  const W = AUDIO.weather, [out, hz, roof] = wxCover(keys), l = wxLight(), h = wxHeavy();
  put("amb_rain", W.rain.light, l * (1 - 0.6 * h) * out); put("amb_rainheavy", W.rain.heavy, h * out);
  put("amb_rainroof", W.rain.roof[0], l * (1 - h) * roof); put("amb_rainroof", W.rain.roof[1], h * roof);
  put("amb_wind", W.wind, WXS.cur.wind * open);
  if (WXA.lp) WXA.lp.frequency.setTargetAtTime(hz, AC.currentTime, 0.15); // a door passed: heard at once
}
// a sample of the weather, through what covers you. Never the same one twice in a row
function wxShot(list, group, db, pan, hz = 20000, rate = 1) {
  const names = list.filter((n) => n !== WXA.last[group]), name = pick(names); WXA.last[group] = name;
  const [out, cut] = wxCover(), vol = gainFor(name, db) * out * (OPT.beds[group] ?? 1);
  if (DBG) WXA.log.push(`${name}@${Math.round(20 * Math.log10(vol || 1e-6))}`);
  if (!AC || S.mute || !OPT.amb || !BUF[name] || vol < 0.002) return;
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), p = AC.createStereoPanner(); s.buffer = BUF[name]; s.playbackRate.value = rate;
  f.type = "lowpass"; f.frequency.value = Math.min(hz, cut); p.pan.value = Math.max(-0.7, Math.min(0.7, pan)); g.gain.value = vol; s.connect(f); f.connect(p); p.connect(g); g.connect(BUS.wx); s.start();
}
// thunder, when its sound gets here. Near = a bolt that fell on the land around you (under 520 m); far, the air has kept the cracks: only the low part is left
export function wxThunder(d, pan) {
  const near = d < 600, T_ = AUDIO.weather.thunder;
  if (near) { WXA.duckUntil = nowS() + AUDIO.weather.duck.s; wxShot(["thunder_near1", "thunder_near2", "thunder_near3"], "thunder", T_.near - Math.min(6, d / 80), pan); }
  else wxShot(["thunder_far1", "thunder_far2", "thunder_far3"], "thunder", T_.far - Math.min(6, (d - 1000) / 330), pan * 0.6, 2500);
}
export function wxGust() { wxShot(["gust_1", "gust_2", "gust_3"], "gust", AUDIO.weather.gust, -0.4 + Math.random() * 0.3, 20000, 0.92 + Math.random() * 0.16); }
