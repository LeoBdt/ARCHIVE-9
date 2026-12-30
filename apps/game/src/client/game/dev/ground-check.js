import { onceIn } from "../ui/loading-screen.js";
import { T } from "../engine/boot.js";
import { scene } from "../engine/three-setup.js";
import { SEATS } from "../actors/seats-list.js";
import { RL, RL_N, RL_O, plainAt, reliefAt } from "../world/relief.js";
import { lanterns } from "../world/land.js";
import { shown } from "../camera/views.js";
import { hk } from "../ui/pointing.js";
import { PLACES } from "../ui/map.js";
import { dcAt } from "./decor-check.js";

/* ---------- test hook: #sitcheck = does everything stand on the ground of the countryside (body[data-sit], tools/attr.sh) ----------
   Every box drawn by a Vox over the open land (24-relief.js: neither rock, nor water, nor the flat ground of the castle and the town, nor what is built by hand from its own
   ground, RL.manual: the belvedere's stairs, the graveyard, whose gate hangs 0.12 over its sill), whose
   foot is within 0.6 m of the ground under its middle, that rests on no other box and is fixed to no bigger one. `floating`: its foot is more than SIT_TOL over the
   highest ground under it (no corner touches) · `buried`: its top is under the lowest ground under it (it is wholly in the earth).
   A thing wider than a cell is set into the slope on purpose (its foot on the lowest ground under it): that is neither.
   lamps / seats / pins: the lights of the lamp posts (2.9 m up their post), the benches' seats, the map's pins, by the same ground.
   0 wanted everywhere; the lists name the first ones. */
const SIT_TOL = 0.06;

export function init() {
 // a slab or a rug is drawn up to 0.05 over its ground
if (hk("sitcheck")) onceIn(() => {
  // every box (as drawnBoxes(), 98-decorcheck.js) but those drawn as one upright face alone: a riser of the ground itself, not a thing on it
  scene.updateMatrixWorld(); const D = [], bb = new T.Box3();
  scene.traverse((g) => { if (g.userData.bx && shown(g)) for (const q of g.userData.bx) { if ([1, 2, 16, 32].includes(q[9])) continue; bb.min.set(q[0], q[1], q[2]); bb.max.set(q[3], q[4], q[5]); bb.applyMatrix4(g.matrixWorld); D.push([...bb.min.toArray(), ...bb.max.toArray()]); } });
  const G = new Map(), key = (x, z) => Math.floor(x / 2) + "," + Math.floor(z / 2), out = { boxes: D.length, judged: 0, floating: 0, buried: 0, list: [] };
  for (const q of D) if ((q[3] - q[0]) * (q[5] - q[2]) < 400) for (let i = Math.floor(q[0] / 2); i <= Math.floor(q[3] / 2); i++) for (let j = Math.floor(q[2] / 2); j <= Math.floor(q[5] / 2); j++) { const k = i + "," + j; if (G.has(k)) G.get(k).push(q); else G.set(k, [q]); }
  const land = (x, z) => { const i = Math.floor(x) - RL_O, j = Math.floor(z) - RL_O; return RL.kind && i >= 0 && j >= 0 && i < RL_N && j < RL_N && RL.kind[i + j * RL_N] === 0 && plainAt(x, z) && !RL.manual.some(([a, b, c, e]) => x > a && x < c && z > b && z < e); };
  for (const p of D) {
    const cx = (p[0] + p[3]) / 2, cz = (p[2] + p[5]) / 2, w = p[3] - p[0], d = p[5] - p[2]; if (w * d >= 400 || !land(cx, cz) || Math.abs(p[1] - reliefAt(cx, cz)) > 0.6) continue;
    // what it rests on: a box under it that it overlaps, whose top reaches its foot
    if ((G.get(key(cx, cz)) ?? []).some((q) => q !== p && q[1] < p[1] - 0.01 && q[4] >= p[1] - 0.05 && Math.min(p[3], q[3]) - Math.max(p[0], q[0]) > 0.01 && Math.min(p[5], q[5]) - Math.max(p[2], q[2]) > 0.01)) continue;
    // or what it is fixed to: a box whose side it touches, overlapping it in height and along that side (a brace or a label on a crate)
    const over = (q, k) => Math.min(p[k + 3], q[k + 3]) - Math.max(p[k], q[k]);
    if ((G.get(key(cx, cz)) ?? []).some((q) => q !== p && over(q, 1) > 0.01 && ((over(q, 0) > 0.01 && Math.abs(over(q, 2)) < 0.01) || (over(q, 2) > 0.01 && Math.abs(over(q, 0)) < 0.01)) && (q[4] - q[1]) * (q[3] - q[0]) * (q[5] - q[2]) > (p[4] - p[1]) * w * d)) continue;
    let lo = 99, hi = -99; for (let a = Math.floor(p[0] + 0.001); a < p[3] - 0.001; a++) for (let b = Math.floor(p[2] + 0.001); b < p[5] - 0.001; b++) { if (!land(a + 0.5, b + 0.5)) continue; const h = reliefAt(a + 0.5, b + 0.5); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (lo === 99) continue; out.judged++;
    const up = p[1] - hi, down = lo - p[4];
    if (up > SIT_TOL) { out.floating++; if (out.list.length < 12) out.list.push(`en l'air ${up.toFixed(2)} : ${dcAt(p)} (${w.toFixed(2)} × ${(p[4] - p[1]).toFixed(2)} × ${d.toFixed(2)})`); }
    else if (down > 0.01) { out.buried++; if (out.list.length < 12) out.list.push(`enterré ${down.toFixed(2)} : ${dcAt(p)} (${w.toFixed(2)} × ${(p[4] - p[1]).toFixed(2)} × ${d.toFixed(2)})`); }
  }
  const off = (l) => l.filter(([x, y, z, want]) => land(x, z) && Math.abs(y - reliefAt(x, z) - want) > SIT_TOL).length;
  out.lamps = off(lanterns.map((l) => [l.x, l.y, l.z, 2.9])); out.seats = off(SEATS.map((s) => [s.x, s.y, s.z, 0.52])); out.pins = off(PLACES.filter((p) => !p[2]).map((p) => [p[1].x, p[1].y, p[1].z, 0]));
  document.body.dataset.sit = JSON.stringify(out);
});
}
