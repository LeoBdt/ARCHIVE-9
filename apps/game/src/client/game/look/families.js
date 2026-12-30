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
export const ST = { tier: "avant", on: Object.fromEntries(FAMILIES.map((f) => [f.id, false])), listen: /** @type {(() => void)[]} */ ([]) };
export const on = (id) => ST.on[id];
// the off-screen picture is drawn only when something needs it
export const full = () => FAMILIES.some((f) => f.full && ST.on[f.id]);
export const any = () => FAMILIES.some((f) => ST.on[f.id]);
// what a compiled shader depends on: the families that change its text
export const shaderKey = () => (any() ? "beau:" + FAMILIES.map((f) => +ST.on[f.id]).join("") : "");
export function setFamilies(on) { Object.assign(ST.on, on); for (const f of ST.listen) f(); }
export function setTier(t) { if (!(t in TIERS)) throw new Error(`no such tier: ${t}`); ST.tier = t; setFamilies(Object.fromEntries(FAMILIES.map((f) => [f.id, TIERS[t](f)]))); }

