import { CH } from "../data/server-data.js";
import { HASH, NONE, R, cam, dyn, nearSolids, scene } from "../engine/three-setup.js";
import { SEATS } from "../actors/seats-list.js";
import { PLACES_ALL, ROADS, ROAD_X } from "../world/town.js";
import { RL, plainAt, reliefAt } from "../world/relief.js";
import { RIM, TRAILS, groundAt, inWater, lanterns, mountAt } from "../world/land.js";
import { buildings, stations } from "../world/buildings.js";
import { A9 } from "../world/castle.js";
import { SECRETS } from "../world/surroundings.js";
import { SIGNS, lampFar } from "../world/trails.js";
import { salons, toTri } from "../data/flows.js";
import { locate } from "../world/places.js";
import { PLACES } from "../ui/map.js";
import { blocked, floorAt, inNow, inRock, set_inNow, set_inRock } from "../actors/physics.js";

/* ---------- the relief, measured (24-relief.js). In #terrain: its numbers. #reach: who can be reached on foot (body[data-reach]) ---------- */
// bad: steps of more than one, flat cells that rose, pads that sank (0 wanted) · uneven: things wider than a cell whose ground is not level within
// two steps · trail: the highest step met along the middle of each trail · banks: shore cells lower than the water · house: houses not on 0
function reliefCheck() {
  if (!RL.g) return { on: false };
  const trail = TRAILS.map((L) => { let top = 0; for (let i = 0; i < L.length - 1; i++) { const n = Math.ceil(Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]) / 0.25); let was = null; for (let k = 0; k <= n; k++) { const x = L[i][0] + ((L[i + 1][0] - L[i][0]) * k) / n, z = L[i][1] + ((L[i + 1][1] - L[i][1]) * k) / n; if (!plainAt(x, z)) { was = null; continue; } const h = reliefAt(x, z); if (was !== null) top = Math.max(top, Math.abs(h - was)); was = h; } } return top; });
  let banks = 0; for (let x = -182; x < -92; x++) for (let z = -102; z < 6; z++) if (!inWater(x, z) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => inWater(x + a, z + b)) && groundAt(x + 0.5, z + 0.5) < -0.5) banks++;
  const house = buildings.filter((b) => { for (let x = b.x0; x <= b.x0 + b.w; x++) for (let z = b.z0; z <= b.z0 + b.d; z++) if (reliefAt(x, z)) return true; return false; }).map((b) => b.name);
  return { ...RL.stat, uneven: RL.off.length, unevenList: RL.off.slice(0, 14), trail, banks, house };
}

export function init() {
/* ---------- test hook: #terrain = the town and the ways, measured (body[data-terrain], tools/attr.sh) ---------- */
if (HASH.includes("terrain")) {
  const sal = salons(), over = (a, b, m = 0) => a.x0 < b.x0 + b.w + m && a.x0 + a.w > b.x0 - m && a.z0 < b.z0 + b.d + m && a.z0 + a.d > b.z0 - m, gap = (a, b) => Math.hypot(Math.max(a.x0 - b.x0 - b.w, b.x0 - a.x0 - a.w, 0), Math.max(a.z0 - b.z0 - b.d, b.z0 - a.z0 - a.d, 0));
  const bad = [], stops = (x, z) => mountAt(x, z) > 0.36 || nearSolids(x, z).some((q) => x > q[0] - 0.35 && x < q[3] + 0.35 && z > q[2] - 0.35 && z < q[5] + 0.35 && q[1] < 1.9 && q[4] > 0.36);
  for (const b of sal) {
    for (const o of buildings) if (o !== b && over(b, o)) bad.push(`${b.name} dans ${o.name}`);
    for (let x = b.x0; x <= b.x0 + b.w; x += 2) for (let z = b.z0; z <= b.z0 + b.d; z += 2) if (groundAt(x, z) !== 0) { bad.push(`${b.name} sur le rocher`); x = 1e9; break; }
    // the letter's way (door → street → main road → gate): nothing on it, no rock
    const w = toTri(b).slice(0, 4); for (let i = 0; i < 3; i++) for (let k = 0, n = Math.ceil(w[i].distanceTo(w[i + 1])); k <= n; k++) { const x = w[i].x + ((w[i + 1].x - w[i].x) * k) / n, z = w[i].z + ((w[i + 1].z - w[i].z) * k) / n; if (stops(x, z)) { bad.push(`${b.name} : route barrée en ${x.toFixed(0)},${z.toFixed(0)}`); k = n; } }
    const l = locate(b.door.clone().addScaledVector(b.out, 1.6)); if (l.zone.id !== "town") bad.push(`${b.name} : zone ${l.zone.id}`);
  }
  // the trails and the streets, walked down their middle: what stands on them
  const line = (L, name) => { for (let i = 0; i < L.length - 1; i++) { const n = Math.ceil(Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1])); for (let k = 0; k <= n; k++) { const x = L[i][0] + ((L[i + 1][0] - L[i][0]) * k) / n, z = L[i][1] + ((L[i + 1][1] - L[i][1]) * k) / n; if (stops(x, z)) { bad.push(`${name} barré en ${x.toFixed(0)},${z.toFixed(0)}`); break; } } } };
  TRAILS.forEach((L, i) => line(L, `sentier ${i + 1}`)); for (const rz of ROADS) line([[ROAD_X[rz][0], rz], [ROAD_X[rz][1], rz]], `rue ${rz}`); line([[0, 58], [0, 200]], "grand-route");
  for (const pl of PLACES) if (stops(pl[1].x, pl[1].z) && groundAt(pl[1].x, pl[1].z) === 0) bad.push(`lieu ${pl[0]} : on arrive dans quelque chose`);
  let near = 1e9; sal.forEach((a, i) => sal.slice(i + 1).forEach((b) => (near = Math.min(near, gap(a, b)))));
  // the dark between two lamps along the trails: the longest stretch farther than a pool (5 m) from any post
  const dark = TRAILS.map((L) => { let run = 0, top = 0; for (let i = 0; i < L.length - 1; i++) { const n = Math.ceil(Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1])); for (let k = 0; k < n; k++) { const x = L[i][0] + ((L[i + 1][0] - L[i][0]) * k) / n, z = L[i][1] + ((L[i + 1][1] - L[i][1]) * k) / n; run = lampFar(x, z, 5) ? run + 1 : 0; top = Math.max(top, run); } } return top; });
  const far_ = sal.reduce((m, b) => { const w = toTri(b); let s = 0; for (let i = 1; i < w.length; i++) s += w[i].distanceTo(w[i - 1]); return Math.max(m, s); }, 0);
  R.info.autoReset = false; R.info.reset(); R.render(scene, cam); const draws = R.info.render.calls, tris = R.info.render.triangles; R.info.autoReset = true;
  document.body.dataset.terrain = JSON.stringify({ channels: CH.length, houses: sal.length, room: PLACES_ALL.length, board: CH.length - sal.length, streets: ROADS.map((rz) => [rz, ...ROAD_X[rz].map(Math.round), sal.filter((b) => b.road.z === rz).length]), nearest: near === 1e9 ? null : +near.toFixed(1), farthestR: Math.round(Math.max(0, ...sal.map((b) => Math.hypot(Math.abs(b.mid.x) + 7, b.mid.z + 6)))), letterS: Math.round(far_ / 12), lamps: lanterns.length, dark, seats: SEATS.length, signs: SIGNS.rows.length, pins: PLACES.length, draws, tris, bad: [...new Set(bad)], relief: reliefCheck() });
}
if (HASH.includes("reach")) {
  // a flood from the square on a 0.5 m grid with the player's own physics, doors held open as in #access. walk: steps only (0.36). jump: what a jump
  // clears too (1.2 up, from the bed of the lake onto its islet). A fall of more than 2.5 m is not a way
  const flood = (jump) => {
    const G = 0.5, held = dyn.splice(0), seen = new Map(), Q = [[0, 0, 0]], key = (i, j) => (i + 600) * 1200 + j + 600, put = (i, j, y) => { const k = key(i, j), a = seen.get(k); if (a) { if (a.some((v) => Math.abs(v - y) < 0.5)) return false; a.push(y); } else seen.set(k, [y]); return true; };
    put(0, 0, 0);
    for (let h = 0; h < Q.length && h < 3e6; h++) {
      const [i, j, y] = Q[h];
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let cy = y, ok = true;
        for (let k = 1; k <= 2 && ok; k++) { const cx = (i + (a * k) / 2) * G, cz = 63 + (j + (b * k) / 2) * G; set_inNow(NONE); set_inRock(false); let up = 0; if (blocked(cx, cz, cy)) { if (jump && !blocked(cx, cz, cy + 1.2)) up = 1.2; else { ok = false; break; } } const f = floorAt(cx, cz, cy + up); if (f < cy - 2.5) ok = false; cy = f; }
        if (!ok || Math.hypot((i + a) * G, 63 + (j + b) * G) > RIM || !put(i + a, j + b, cy)) continue; Q.push([i + a, j + b, cy]);
      }
    }
    dyn.push(...held);
    return (x, z, y, r) => { for (let i = Math.floor((x - r) / G); i <= Math.ceil((x + r) / G); i++) for (let j = Math.floor((z - 63 - r) / G); j <= Math.ceil((z - 63 + r) / G); j++) { const a = seen.get(key(i, j)); if (a && Math.hypot(i * G - x, 63 + j * G - z) <= r && (y === null || a.some((v) => Math.abs(v - y) < 2))) return true; } return false; };
  };
  const what = [...PLACES.map((p) => [p[0], p[1].x, p[1].z, p[1].y, 3]), ...SECRETS.map((s) => ["secret " + s.name, s.at.x, s.at.z, s.at.y, Math.max(3, s.r)]), ...SEATS.map((s, i) => [`banc ${i} ${Math.round(s.x)},${Math.round(s.z)}`, s.x, s.z, s.y - 0.5, 2.5]), ...stations.filter((s) => !s.b).map((s) => ["poste " + s.name, s.look.x, s.look.z, null, 12]), ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => ["ARCHIVE-" + k, A9[k].position.x, A9[k].position.z, A9[k].position.y, 3]), ...TRAILS.map((L, i) => [`bout du sentier ${i + 1}`, L.at(-1)[0], L.at(-1)[1], null, 2]), ...RL.pads.map((p) => ["pad " + p.name, (p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2, null, 12])];
  const res = {}; for (const mode of ["walk", "jump"]) { const hit = flood(mode === "jump"), out = what.filter(([, x, z, y, r]) => !hit(x, z, y, r)).map((w) => w[0]); res[mode] = { asked: what.length, unreachable: out.length, list: out }; }
  document.body.dataset.reach = JSON.stringify(res);
}
}
