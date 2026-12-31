// The sky of the game at this hour (world/sky.js: the same nine moments of the real day in Paris, the same colours), told without three.js.
// tint: the light the drawing is painted through · lamp: windows and lamps burn · stars 0..1
const MOMENTS = [
  { id: "night", at: ["am", -12], sky: ["#060a1c", "#0f1530", "#2a3566"], fog: "#243064", orb: "#e6ecff", cloud: "#2a3566", tint: "#7484c8", stars: 1, lamp: true },
  { id: "dawn", at: ["am", -5], sky: ["#1d2a5c", "#6a6fa8", "#f0a9a0"], fog: "#b9a3b8", orb: "#ffd9a0", cloud: "#e59aa6", tint: "#b3abd6", stars: 0.35, lamp: true },
  { id: "sunrise", at: ["am", -0.833], sky: ["#3f6fc4", "#f2b98a", "#ffd36b"], fog: "#f3cfa0", orb: "#ffe08a", cloud: "#ffc79a", tint: "#ffdcb8", stars: 0, lamp: true },
  { id: "morning", at: ["am", 8], sky: ["#4a94e6", "#86bff6", "#e6f1ff"], fog: "#d9eaff", orb: "#fff3c4", cloud: "#ffffff", tint: "#ffffff", stars: 0, lamp: false },
  { id: "noon", at: ["noon"], sky: ["#4f9ae8", "#8ec5ff", "#d8ecff"], fog: "#cfe6ff", orb: "#fff8e0", cloud: "#ffffff", tint: "#ffffff", stars: 0, lamp: false },
  { id: "afternoon", at: ["mid"], sky: ["#4b90de", "#8fc0f5", "#e4ecf6"], fog: "#d6e4f2", orb: "#fff0b8", cloud: "#fffaf0", tint: "#fff8ea", stars: 0, lamp: false },
  { id: "golden", at: ["pm", 6], sky: ["#5a8fd0", "#f0cf9a", "#ffd98a"], fog: "#f2d6a2", orb: "#ffd070", cloud: "#ffe0a8", tint: "#ffe2b0", stars: 0, lamp: false },
  { id: "sunset", at: ["pm", -0.833], sky: ["#3a4f9c", "#e8845a", "#ff9a3d"], fog: "#e9a07a", orb: "#ff8a4a", cloud: "#ff9a70", tint: "#f4b496", stars: 0.05, lamp: true },
  { id: "dusk", at: ["pm", -5], sky: ["#141a48", "#4a3a80", "#b0608c"], fog: "#5b4a80", orb: "#e6ecff", cloud: "#7a4a80", tint: "#a294d6", stars: 0.5, lamp: true },
];
const LAT = 48.853, LON = 2.35, RAD = Math.PI / 180;
// the moment nearest to this hour, and how far the sun (or the moon) is on its way across, 0 to 1
export function moment(date = new Date(), asked = null) {
  const n = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000), g = ((2 * Math.PI) / 365) * (n - 0.5);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const noon = 12 - LON / 15 - eot / 60, la = LAT * RAD, top = 90 - LAT + dec / RAD;
  const half = (deg) => Math.acos(clampOne((Math.sin(deg * RAD) - Math.sin(la) * Math.sin(dec)) / (Math.cos(la) * Math.cos(dec)))) / RAD / 15;
  const at = {}; for (const m of MOMENTS) { const [k, deg] = m.at; if (k === "am" || k === "pm") at[m.id] = noon + (k === "am" ? -1 : 1) * half(Math.min(deg, top * 0.5)); }
  at.noon = noon; at.afternoon = (noon + at.golden) / 2; const end = noon + half(-12);
  let h = date.getUTCHours() + date.getUTCMinutes() / 60, best = MOMENTS[0];
  if (asked && at[asked] != null) { best = MOMENTS.find((m) => m.id === asked); h = asked === "night" ? 23 : at[asked]; }
  else if (h >= at.night && h < end) for (let i = 0; i < MOMENTS.length; i++) { const next = i < MOMENTS.length - 1 ? at[MOMENTS[i + 1].id] : end; if (h >= at[MOMENTS[i].id] && h < next) { best = h - at[MOMENTS[i].id] < next - h ? MOMENTS[i] : MOMENTS[(i + 1) % MOMENTS.length]; break; } }
  const rise = at.sunrise, set = at.sunset, day = h >= at.dawn && h < at.dusk;
  return { ...best, day, way: day ? clampOne((h - rise) / (set - rise)) : ((h - set + 24) % 24) / (24 - set + rise) };
}
const clampOne = (v) => Math.min(1, Math.max(-1, v));
