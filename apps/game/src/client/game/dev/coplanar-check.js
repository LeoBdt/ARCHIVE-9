import { T } from "../engine/boot.js";
import { HASH, HIT, hv, scene } from "../engine/three-setup.js";
import { CX, CZ, grassMat } from "../world/land.js";
import { buildings } from "../world/buildings.js";



export function init() {
/* ---------- #coplanar: faces that fight. Two faces of the world that lie in the same plane, look the same way, overlap, and are not drawn the same
   (another colour, another material or another mesh) flicker in lines when the camera moves: the card cannot tell which one is in front.
   Every face of every still mesh is read from what is really drawn (the boxes of all the Vox, the grass), sorted by plane, and each overlap is kept
   when it can be seen: its middle, 1 cm in front of it, is in the open air (inside no box), and it is not an underside at or below the ground. Written to body[data-coplanar]:
   n (pairs seen), area (m²), by (where: castle, a building's name, town, land), top (the 60 largest: axis and side, the plane, the middle, the size,
   the two colours). #coplanar=all counts the hidden ones too. tools/coplanar.sh prints it. ---------- */
if (hv("coplanar") || HASH.includes("coplanar")) setTimeout(() => {
  scene.updateMatrixWorld(true);
  const faces = [], boxes = [], hex = (r, g, b) => "#" + new T.Color(r, g, b).getHexString();
  let meshes = 0, turned = 0;
  scene.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !m.visible || m.material === HIT || m.userData.ghost) return;
    const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, U = g.attributes.surf;
    if (!P || !N || !C || g.index || P.count % 6 || !(m.parent?.userData.vox || m.material === grassMat)) return;
    const w = m.matrixWorld.elements;
    // a mesh that is turned or scaled is not on the grid: people, units, doors ajar (they move anyway)
    if (Math.abs(w[0] - 1) > 1e-6 || Math.abs(w[5] - 1) > 1e-6 || Math.abs(w[10] - 1) > 1e-6 || Math.abs(w[1]) + Math.abs(w[2]) + Math.abs(w[4]) + Math.abs(w[6]) + Math.abs(w[8]) + Math.abs(w[9]) > 1e-6) { turned++; return; }
    meshes++; const o = [w[12], w[13], w[14]], id = meshes;
    // the box a face belongs to (bx keeps where each box's vertices start): said in the report, to find it in the code
    const own = (m.parent.userData.bx ?? []).filter((q) => q[6] === m.userData.key), boxOf = (i) => { const q = own.find((q) => i * 3 >= q[7] && i * 3 < q[8]); return q ? [q[0] + o[0], q[1] + o[1], q[2] + o[2], q[3] - q[0], q[4] - q[1], q[5] - q[2]].map((n) => +n.toFixed(2)) : null; };
    for (let i = 0; i < P.count; i += 6) {
      const n = [N.getX(i), N.getY(i), N.getZ(i)], ax = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let k = i; k < i + 6; k++) { const p = [P.getX(k) + o[0], P.getY(k) + o[1], P.getZ(k) + o[2]]; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a]); hi[a] = Math.max(hi[a], p[a]); } }
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      faces.push({ ax, s: n[ax] > 0 ? 1 : -1, pl: lo[ax], u0: lo[u], u1: hi[u], v0: lo[v], v1: hi[v], c: hex(C.getX(i), C.getY(i), C.getZ(i)), sf: U ? U.getX(i) : -1, id, key: m.userData.key ?? "?", i, boxOf });
    }
    for (const b of m.parent.userData.bx ?? []) if (b[6] === m.userData.key) boxes.push([b[0] + o[0], b[1] + o[1], b[2] + o[2], b[3] + o[0], b[4] + o[1], b[5] + o[2]]);
  });
  // is a point inside a box (the boxes in cells of 8 m)
  const G = 8, grid = new Map();
  for (const b of boxes) for (let i = Math.floor(b[0] / G); i <= Math.floor(b[3] / G); i++) for (let j = Math.floor(b[2] / G); j <= Math.floor(b[5] / G); j++) { const k = i * 4096 + j; (grid.get(k) ?? grid.set(k, []).get(k)).push(b); }
  const inside = (p) => (grid.get(Math.floor(p[0] / G) * 4096 + Math.floor(p[2] / G)) ?? []).some((b) => p[0] > b[0] + 1e-4 && p[0] < b[3] - 1e-4 && p[1] > b[1] + 1e-4 && p[1] < b[4] - 1e-4 && p[2] > b[2] + 1e-4 && p[2] < b[5] - 1e-4);
  // same plane, same side: sorted along u, each face against the next ones that start before it ends
  const planes = new Map();
  for (const f of faces) { const k = f.ax + (f.s > 0 ? "+" : "-") + Math.round(f.pl * 2000); (planes.get(k) ?? planes.set(k, []).get(k)).push(f); }
  const all = hv("coplanar") === "all", pairs = []; let hidden = 0, under = 0;
  const where = (x, z) => { const b = buildings.find((q) => x >= q.x0 - 3.5 && x <= q.x0 + q.w + 3.5 && z >= q.z0 - 3.5 && z <= q.z0 + q.d + 3.5); return b ? b.name ?? b.kind : Math.abs(x) <= CX + 9 && Math.abs(z) <= CZ + 9 ? "castle" : Math.abs(x) < 130 && z > CZ && z < 210 ? "town" : "land"; };
  for (const list of planes.values()) {
    if (list.length < 2) continue; list.sort((a, b) => a.u0 - b.u0);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].u0 < list[i].u1 - 0.01; j++) {
      const a = list[i], b = list[j], u0 = Math.max(a.u0, b.u0), u1 = Math.min(a.u1, b.u1), v0 = Math.max(a.v0, b.v0), v1 = Math.min(a.v1, b.v1);
      // under a centimetre either way nothing shows; drawn the same (one colour, one material, one mesh's shader) the two give the same pixels
      if (u1 - u0 < 0.01 || v1 - v0 < 0.01 || (a.c === b.c && a.sf === b.sf && a.key === b.key)) continue;
      const p = [0, 0, 0]; p[a.ax] = a.pl + a.s * 0.01; p[(a.ax + 1) % 3] = (u0 + u1) / 2; p[(a.ax + 2) % 3] = (v0 + v1) / 2;
      if (inside(p)) { hidden++; if (!all) continue; }
      // the underside of what lies on or under the ground: the camera never goes below
      if (a.ax === 1 && a.s < 0 && a.pl <= 0.05) { under++; if (!all) continue; }
      pairs.push({ f: "xyz"[a.ax] + (a.s > 0 ? "+" : "-"), at: p.map((q) => +q.toFixed(2)), size: [+(u1 - u0).toFixed(2), +(v1 - v0).toFixed(2)], area: (u1 - u0) * (v1 - v0), c: [a.c, b.c], sf: [a.sf, b.sf], k: a.key === b.key ? a.key : a.key + "/" + b.key, w: where(p[0], p[2]), bx: [a.boxOf(a.i), b.boxOf(b.i)] });
    }
  }
  pairs.sort((a, b) => b.area - a.area);
  const by = {}; for (const q of pairs) by[q.w] = (by[q.w] ?? 0) + 1;
  document.body.dataset.coplanar = JSON.stringify({ n: pairs.length, area: +pairs.reduce((s, q) => s + q.area, 0).toFixed(1), hidden, under, faces: faces.length, meshes, turned, by, top: pairs.slice(0, +hv("coptop") || 60).map((q) => ({ ...q, area: +q.area.toFixed(3) })) });
}, 4000);
}
