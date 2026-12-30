import { T, rng } from "../engine/boot.js";

/* ---------- the look's switches ----------
   A family is one kind of effect, on or off by itself. Two tiers say which are on: "leger" (no full-screen pass, for weak machines) and
   "complet". A family marked full needs the off-screen picture (post.js): switching one on is what turns that picture on. */
export const FAMILIES = [
  { id: "lumiere", name: "Lumière des heures", light: true },
  { id: "ciel", name: "Ciel et nuages", light: true },
  { id: "etalonnage", name: "Étalonnage des couleurs", light: true },
  { id: "palette", name: "Palette du monde", light: true },
  { id: "textures", name: "Textures", light: true },
  { id: "ombres", name: "Ombres douces et recoins", light: true },
  { id: "lampes", name: "Lumière des lampes", light: true },
  { id: "air", name: "Brume et lointains", light: true },
  { id: "eau", name: "Eau", light: true },
  { id: "vent", name: "Vent dans les feuilles", light: true },
  { id: "herbe", name: "Herbes hautes" },
  { id: "vie", name: "Lucioles, oiseaux, pétales", light: true },
  { id: "perso", name: "Liseré des personnages", light: true },
  { id: "reflets", name: "Reflets dans l'eau", full: true },
  { id: "contact", name: "Ombres de contact", full: true },
  { id: "eclat", name: "Éclat des lumières", full: true },
  { id: "rayons", name: "Rayons et halos dans l'air", full: true },
  { id: "flou", name: "Flou des lointains", full: true },
];
export const TIERS = { avant: () => false, leger: (f) => !!f.light, complet: () => true };
export const ST = { tier: "avant", on: Object.fromEntries(FAMILIES.map((f) => [f.id, false])), listen: [] };
export const on = (id) => ST.on[id];
// the off-screen picture is drawn only when something needs it
export const full = () => FAMILIES.some((f) => f.full && ST.on[f.id]);
export const any = () => FAMILIES.some((f) => ST.on[f.id]);
// what a compiled shader depends on: the families that change its text
export const shaderKey = () => (any() ? "beau:" + FAMILIES.map((f) => +ST.on[f.id]).join("") : "");
export function setFamilies(on) { Object.assign(ST.on, on); for (const f of ST.listen) f(); }
export function setTier(t) { ST.tier = t; setFamilies(Object.fromEntries(FAMILIES.map((f) => [f.id, TIERS[t](f)]))); }

/* ---------- what every shader of the look shares: one object, the same everywhere, written once a frame (index.js) ---------- */
export const U = {}, FOG_FROM = 24; // metres before the air starts to take anything: you and what you touch stay clear
// the slow noise every shader reads: 64 × 64 random numbers joined smoothly, four texels from one to the next; it closes on itself
function noise() {
  const N = 256, C = 64, r = rng(77031), v = Array.from({ length: C * C }, r), d = new Uint8Array(N * N), ease = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = x >> 2, j = y >> 2, fx = ease((x & 3) / 4), fy = ease((y & 3) / 4), g = (a, b) => v[(b % C) * C + (a % C)]; d[y * N + x] = 255 * (g(i, j) * (1 - fx) * (1 - fy) + g(i + 1, j) * fx * (1 - fy) + g(i, j + 1) * (1 - fx) * fy + g(i + 1, j + 1) * fx * fy); }
  const t = new T.DataTexture(d, N, N, T.RedFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
export function initUniforms() {
  const c = (h) => ({ value: new T.Color(h) }), n = (v) => ({ value: v }), v3 = () => ({ value: new T.Vector3() });
  Object.assign(U, {
    lkT: n(0), lkRes: { value: new T.Vector2(1, 1) }, lkO: v3(), lkX: v3(), lkY: v3(), lkZ: v3(), // the camera: where it is, and what a pixel looks at
    lkSkyZ: c("#2f7fe0"), lkSkyM: c("#6fb8f7"), lkSkyH: c("#cfeaff"), lkSunDir: v3(), lkSunGlow: c("#ffffff"), lkDisc: v3(), lkNight: n(0), lkStars: n(0),
    lkFogC: c("#a9d0f0"), lkFogL: n(420), lkFogMax: n(0.9), lkFogN: n(FOG_FROM), lkMir: n(null), lkMirM: { value: new T.Matrix4() }, lkMirOn: n(0), lkMist: n(0), lkMistY: n(3),
    lkExp: n(1), lkSat: n(1), lkCon: n(0), lkLift: c("#ffffff"), lkGain: c("#ffffff"), lkWhite: n(1),
    lkBounce: c("#000000"), lkGlow: n(1), lkWet: n(0), lkWind: n(1), lkRim: c("#000000"),
    lkNz: n(noise()), lkTl: n(null), lkTlId: n(null), lkTA: n(null), lkTB: n(null), lkLit: n(1), lkVol: n(null), lkVolO: v3(), lkVolS: v3(), lkLampK: n(0), lkAo: n(1), lkShore: n(null), lkRich: n(null), lkVign: n(0.25), lkOut: n(1), lkAbove: n(null), lkTop: n(null), lkMe: v3(),
    lkRm: { value: new T.Vector4() }, lkRmA: c("#000000"), lkRmB: c("#000000"), lkRmK: n(0), // the channel's room you are in: its walls, its two colours, its pattern
  });
}
