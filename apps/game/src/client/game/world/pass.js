import { rng } from "../engine/boot.js";
import { Vox, add, sh, solid } from "../engine/three-setup.js";
import { g3Fit } from "../engine/grain-fitted.js";
import { g4Rope } from "./built-details.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { treeLarch } from "./trees.js";
import { mountAt } from "./land.js";
import { PASS } from "./surroundings.js";



export function* init() {
/* ---------- the south pass, as a pass (Léo, 25/12: « grosse coupure dans la montagne ») ----------
   What it was: a trench 16 m wide with two flat walls 20 to 84 m high, dead straight for 136 m, shut by rock at its far end; and the ring of
   mountains itself ended on a wall with no face (you saw through it from outside), 60 m and more above the plain.
   What it is: a valley. passCarve() (called from 25-land.js once the rock is carved, before the relief and the mountains are built) steps the
   rock back from the way in ledges (PASS_LEDGE: 10, 18, 28… m, each cell a little higher or lower), widens the floor into bays, opens the far
   end onto the plain, steps the walls down on the kingdom's side, and lets the whole range fall to the plain on its outer side (RIM_STEP a cell).
   The floor stays flat and as wide as before or wider (the arrival walks x = 0; 24-relief.js keeps |x| < 40 flat there).
   Then, below: what lies on that rock (buttresses, scree, snow, pines, gravel), a signpost and milestones, pennants over the way. */
/* --- what lies on the rock of the pass --- */
{
  const v = new Vox(), r = rng(3232), ROCK = ["#5d6470", "#535a66", "#666d78", "#6b5d52", "#5a616c", "#4d545f"], SNOW = ["#e9e9ee", "#d8dce6"], rock = () => sh(ROCK[Math.floor(r() * ROCK.length)], 0.92 + r() * 0.2);
  natOn("rock");
  // the rock as it is drawn: the range stops 300 m out (25-land.js), nothing is laid beyond
  const H = (x, z) => (Math.hypot(x, z) > 300 ? 0 : mountAt(x, z));
  const byFire = (zc) => PASS.braz.some((b) => Math.abs(zc - b - 0.5) < 2.2);
  for (let z = 184; z < 300; z += 4) for (let x = -44; x < 44; x += 4) {
    yield;
    const h = H(x + 2, z + 2); if (!h || h > 40) continue;
    // a face of this cell that looks down on a lower one: [dx, dz, the lower height]
    const faces = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [a, b, H(x + 2 + a * 4, z + 2 + b * 4)]).filter((f) => h - f[2] >= 4);
    for (const [a, b, low] of faces) {
      // the gate's own wall and the towers are masonry: no rock stuck on them
      if ((z < 216 && Math.abs(x + 2) < 22) || (z < 204 && !low)) continue;
      // buttresses: one to three ribs of rock standing 0.4 to 1.2 m proud of the face, from its foot part of the way up. On the floor's edge
      // (low = 0) they stay within 1.2 m of the wall: the way (|x| < 4.4) and the braziers (5.4 to 6.9) are never reached
      const n = 1 + Math.floor(r() * 2.6);
      for (let i = 0; i < n; i++) {
        const w = 1 + r() * 1.8, t = r() * (4 - w), tight = !low && byFire(z + t + w / 2), dep = tight ? 0.4 : 0.4 + r() * 0.8, top = low + (h - low) * (0.3 + r() * 0.6), c = rock();
        if (a) v.box(a > 0 ? x + 4 : x - dep, low, z + t, dep, top - low, w, c); else v.box(x + t, low, b > 0 ? z + 4 : z - dep, w, top - low, dep, c);
        // a block fallen at its foot
        if (r() < 0.6 && !tight) { const s = 0.4 + r() * 0.7, o = dep + 0.1 + r() * 0.5; if (a) v.box(a > 0 ? x + 4 + o : x - o - s, low, z + t + r() * w, s, s * 0.7, s, rock()); else v.box(x + t + r() * w, low, b > 0 ? z + 4 + o : z - o - s, s, s * 0.7, s, rock()); }
      }
      // a lip: the ledge's edge is broken, a slab stands 0.3 to 0.6 m over it here and there
      if (r() < 0.7) { const w = 1.2 + r() * 2, t = r() * (4 - w), up = 0.3 + r() * 0.5; if (a) v.box(a > 0 ? x + 3.2 : x, h, z + t, 0.8, up, w, rock()); else v.box(x + t, h, b > 0 ? z + 3.2 : z, w, up, 0.8, rock()); }
    }
    // on the ledge: stones, snow from 18 m up (the range's own snow starts at 46: here it is what the wind left in the shade), a pine now and then
    if (h >= 6) {
      for (let i = 0; i < 2; i++) if (r() < 0.6) { const s = 0.4 + r() * 0.8; v.box(x + 0.3 + r() * (3.4 - s), h, z + 0.3 + r() * (3.4 - s), s, s * 0.6, s, rock()); }
      if (h >= 18 && r() < 0.45) { const w = 1.5 + r() * 2, d = 1.2 + r() * 1.8; v.box(x + r() * (4 - w), h, z + r() * (4 - d), w, 0.12, d, SNOW[Math.floor(r() * 2)]); }
      if (h <= 30 && r() < 0.16 && faces.length) { const s = 0.6 + r() * 0.4, px = x + 1.4 + r() * 1.2, pz = z + 1.4 + r() * 1.2; treeLarch(px, pz, v, h, s * 0.6); }
    }
  }
  natOff(); natOn("stone"); yield;
  // gravel on the floor of the gorge, between the verge and the walls: flat patches, more of them towards the walls
  for (let z = 244; z < 299; z += 0.9 + r() * 1.3, yield) for (const s of [-1, 1]) {
    let edge = 8; while (edge < 24 && !H(s * (edge + 2), z)) edge += 4;
    const w = 0.6 + r() * 1.6, d = 0.6 + r() * 1.4, x = 4.6 + r() ** 0.6 * (edge - 4.8 - w); if (x < 4.6) continue;
    v.top(s > 0 ? x : -x - w, 0.025, z, w, d, ["#77777f", "#6b6b75", "#8a8a92", "#6b5d52"][Math.floor(r() * 4)]);
  }
  // in the bays: boulders
  for (let z = 250; z < 298; z += 4) for (const s of [-1, 1]) if (!H(s * 10, z) && r() < 0.7) { const w = 0.9 + r() * 1.3, h = 0.5 + r() * 0.9, x = 8.6 + r() * 1.8; v.box(s > 0 ? x : -x - w, 0, z + r() * 2, w, h, w * (0.7 + r() * 0.5), rock()); solid(s > 0 ? x : -x - w, 0, z, w, h, w); }
  natOff();
  // milestones along the way every 24 m (one side then the other), and a signpost where the gorge opens: two boards, the kingdom's in red
  for (let z = 256, i = 0; z < 298; z += 24, i++) { const x = i % 2 ? -4.9 : 4.3; v.box(x, 0, z, 0.6, 0.9, 0.4, "#8d8d98").box(x - 0.05, 0.9, z - 0.05, 0.7, 0.12, 0.5, "#7d7d8c").box(x + 0.15, 0.45, z - 0.02, 0.3, 0.3, 0.03, "#b3202f"); }
  v.box(5, 0, 268.5, 0.25, 3.2, 0.25, "#5a3a1e").box(4.9, 0, 268.4, 0.45, 0.2, 0.45, "#6b6b75").box(3.6, 2.5, 268.55, 2.2, 0.5, 0.12, "#b3202f").box(3.4, 2.62, 268.55, 0.2, 0.26, 0.12, "#b3202f").box(3.9, 2.66, 268.52, 1.5, 0.18, 0.03, "#e9e4d6").box(5.1, 1.8, 268.55, 1.6, 0.42, 0.12, "#6b4527").box(6.7, 1.9, 268.55, 0.2, 0.22, 0.12, "#6b4527");
  // pennants over the way where the gorge meets the court: a rope between two posts on the ledges, sagging 1.2 m
  { const z = 246.5, x0 = -8.2, x1 = 8.2, y = Math.max(H(-10, 246), H(10, 246), 8) + 2.2; for (const x of [x0 - 0.3, x1]) v.box(x, y - 3.4, z - 0.15, 0.3, 3.6, 0.3, "#5a3a1e");
    for (let i = 0; i < 16; i++) { const u = (i + 0.5) / 16, x = x0 + (x1 - x0) * u, sag = 1.2 * 4 * u * (1 - u); if (!i) g4Rope(32, x0, x1, (q) => y - 4.8 * q * (1 - q), 0.06, (p, yy, l, h) => v.box(p, yy, z - 0.03, l, h, 0.06, "#3a2a18")); if (i % 2 === 0) g3Fit("pennon", () => v.box(x - 0.3, y - sag - 0.7, z - 0.02, 0.6, 0.7, 0.04, i % 4 ? "#e9e4d6" : "#b3202f").box(x - 0.15, y - sag - 0.95, z - 0.02, 0.3, 0.25, 0.04, i % 4 ? "#e9e4d6" : "#b3202f")); } }
  const g = add(v.build()); g.userData.pass = true; PASS.detail = g;
}
}
