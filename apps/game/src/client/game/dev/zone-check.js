import { HASH, S, simT, set_simT } from "../engine/three-setup.js";
import { groundAt, groundPoint } from "../world/land.js";
import { archives, atelier, keep, printery, spells, treasury, tri, waiting } from "../world/castle.js";
import { player } from "../actors/people.js";
import { PROGRESS, SUBS, TOWN, WHERE, ZN, ZONES, landAt, locate, zoneTick } from "../world/places.js";

/* ---------- the audit of the lands and places (#zcheck) ---------- */
// #zcheck audits the tables (read it in body[data-zcheck])
// a walk replayed without the world (no walls): how many times the raw tables change along it, how many times you really change place, how many banners show
function zoneWalk(path, speed) {
  const keep = [player.position.clone(), simT, JSON.stringify(PROGRESS), S.follow], dt = 0.05; let raw = 0, prev = null, t = 0;
  Object.assign(ZN, { zone: null, sub: null, candZ: null, candS: null, left: {}, wait: { zone: null, sub: null }, until: 0, last: null, log: [], dry: true }); S.follow = null;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / (speed * dt));
    for (let k = 0; k < n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; player.position.set(x, groundAt(x, z), z); set_simT(simT + (dt)); t += dt; const l = locate(player.position), key = l.zone.id + "/" + l.sub?.id; if (prev && key !== prev) raw++; prev = key; ZN.acc = 1; zoneTick(dt); }
  }
  const log = ZN.log, out = { seconds: +t.toFixed(1), raw, settled: log.filter((e) => e[1] === "zone" || e[1] === "sub").length - 1, banners: log.filter((e) => e[1] === "show").map((e) => `${e[0] - +keep[1].toFixed(1) | 0}s ${e[2]} ${e[3]}`) };
  player.position.copy(keep[0]); set_simT(keep[1]); Object.assign(PROGRESS, JSON.parse(keep[2])); S.follow = keep[3];
  Object.assign(ZN, { zone: null, sub: null, candZ: null, candS: null, left: {}, wait: { zone: null, sub: null }, until: 0, showing: null, last: null, log: [], dry: false }); WHERE.zone = WHERE.sub = null;
  return out;
}

export function init() {
if (HASH.includes("zcheck")) {
  const cells = {}, wrongParent = {}, overlaps = {};
  for (let x = -219; x < 220; x += 2) for (let z = -219; z < 220; z += 2) {
    const p = groundPoint(x, z), loc = locate(p), key = loc.zone.id + (loc.sub ? "/" + loc.sub.id : "");
    cells[key] = (cells[key] ?? 0) + 1;
    // a sub-zone placed by hand should sit in the land it names as its parent
    if (loc.sub && !loc.sub.b) { const land = landAt(p).id; if (land !== loc.zone.id) (wrongParent[loc.sub.id] ??= {})[land] = (wrongParent[loc.sub.id][land] ?? 0) + 1; }
    const all = SUBS.filter((s) => s.shape(p)); if (all.length > 1) { const k = all.map((s) => s.id).join("+"); overlaps[k] = (overlaps[k] ?? 0) + 1; }
  }
    const zig = (x0, x1, za, zb, n) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, i % 2 ? zb : za]);
  const walks = {
    "gate to keep door (walk)": zoneWalk([[0, 100], [0, 60], [0, 12], [0, -12]], 8),
    "zigzag on the moat's south bank, castle / town (run)": zoneWalk(zig(-50, 50, 57, 68, 12), 15),
    "zigzag on the meadows / rust woods border (run)": zoneWalk(zig(70, 130, -34, -8, 14), 15),
    "zigzag on the meadows / cherry woods border (walk)": zoneWalk(zig(-64, -92, -60, 30, 10), 8),
    "in and out of the Tri's door, 6 times (walk)": zoneWalk(Array.from({ length: 13 }, (_, i) => [i % 2 ? tri.door.x - tri.out.x * 5 : tri.door.x + tri.out.x * 4, tri.door.z]), 8),
    "round of the courtyard through every building (walk)": zoneWalk([[0, 40], ...[tri, waiting, printery, treasury, keep, archives, atelier, spells].map((b) => [b.mid.x, b.mid.z]), [0, 40]], 8),
    "along the north road through the town (run)": zoneWalk([[-84, 86], [88, 86]], 15),
    "west trail: town, mill, lake, islet, waterfall, cave (run)": zoneWalk([[-86, 86], [-102, 60], [-101, 4], [-126, -18], [-140, -70], [-166, -74], [-180, -84]], 15),
  };
  document.body.dataset.zcheck = JSON.stringify({ walks, zones: ZONES.length, subs: SUBS.length, empty: SUBS.filter((s) => !Object.keys(cells).some((k) => k.endsWith("/" + s.id))).map((s) => s.id), cells, wrongParent, overlaps, town: TOWN, tree: ZONES.map((z) => [z.name, z.subs.map((s) => s.name)]) });
}
if (HASH.includes("still")) document.body.classList.add("still");
}
