import { pick, rng } from "../engine/boot.js";
import { h2, sh, solid, vnoise } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { KINDS, flower, planted } from "./flowers.js";

/* ---------- what lines the ways of the court ----------
   Flowers in a bed along the stone, never strewn in the grass: a low tuft at the kerb, the flowers behind it, and a gap now and then to step through. */
export const HOUSE = { red: "#b3202f", gold: "#d9a53a", violet: "#7a4fc8", orange: "#d9702a", blue: "#3a62b8" };
/** Along every way, in `v`, the plants one walks through (flora): `edge(x, z)` gives how deep in the lawn a place is, the flowers' name, how far the way is. */
export function* border(v, green, edge, [x0, z0, x1, z1]) {
  const auto = v.auto, r = rng(4242); v.auto = false;
  for (let x = x0 + 0.25; x < x1; x += 0.5) for (let z = z0 + 0.25; z < z1; z += 0.5) {
    if (!(z & 7)) yield;
    if (!green(x, z)) continue; const [deep, name, way] = edge(x, z); if (deep < 0.2 || deep > 1.75 || way > 2.2 || vnoise(x / 6 + 4, z / 6 + 9) < 0.36) continue;
    if (deep < 0.65) { natOn("bush"); const w = 0.42 + h2(x, z) * 0.12, h = 0.16 + h2(z, x) * 0.12; planted(v, x, z, () => v.box(x - w / 2, 0, z - w / 2, w, h, w, h2(x * 3, z) < 0.5 ? "#356f38" : "#2c6032")); natOff(); continue; }
    const [kind, colours] = KINDS[name], n = deep < 1.3 ? 2 : r() < 0.5 ? 1 : 0;
    for (let k = 0; k < n; k++) surfAs(v, false, () => { const fx = x - 0.2 + r() * 0.4, fz = z - 0.2 + r() * 0.4, c = pick(colours, r); planted(v, fx, fz, () => flower(v, fx, fz, kind, c, r)); });
  }
  v.auto = auto;
}
/** A post at a fork: one painted board a way, its point towards the house, in the house's colour, an envelope on it. arms: ["n" | "s" | "e" | "w", colour] */
export function signpost(v, x, z, arms) {
  v.box(x - 0.3, 0, z - 0.3, 0.6, 0.18, 0.6, "#7d7d8c").box(x - 0.09, 0.18, z - 0.09, 0.18, 2.7, 0.18, "#4a2f18").box(x - 0.15, 2.88, z - 0.15, 0.3, 0.12, 0.3, "#d9b84a").box(x - 0.08, 3, z - 0.08, 0.16, 0.14, 0.16, "#d9b84a"); solid(x - 0.15, 0, z - 0.15, 0.3, 3, 0.3);
  arms.forEach(([to, name], i) => {
    const y = 2.3 - i * 0.5, s = to === "e" || to === "s" ? 1 : -1, along = to === "e" || to === "w", c = HOUSE[name];
    // l: along the board from the post, t: across it
    const b = (l, yy, t, w, h, d, hex) => { const l0 = s > 0 ? l : -l - w; return along ? v.box(x + l0, yy, z + t, w, h, d, hex) : v.box(x + t, yy, z + l0, d, h, w, hex); };
    b(-0.25, y, -0.16, 1.35, 0.4, 0.07, c); b(1.1, y + 0.06, -0.16, 0.12, 0.28, 0.07, c); b(1.22, y + 0.13, -0.16, 0.1, 0.14, 0.07, c); b(-0.25, y - 0.03, -0.17, 1.35, 0.05, 0.09, sh(c, 0.7));
    for (const t of [-0.175, -0.09]) { b(0.3, y + 0.09, t, 0.42, 0.24, 0.015, "#f3ead2"); b(0.36, y + 0.24, t - 0.004, 0.3, 0.04, 0.023, "#c9b98a"); b(0.46, y + 0.17, t - 0.006, 0.1, 0.08, 0.027, "#b3202f"); }
  });
}
