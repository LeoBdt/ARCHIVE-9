import { whenBuilt } from "../engine/slices.js";
import { T, V } from "../engine/boot.js";
import { MAT, Vox, add, h2, nearSolids, solid } from "../engine/three-setup.js";
import { g4In } from "../engine/grain-named.js";
import { MAIN_W, ROADS, STREET_W, onStreet } from "./town.js";
import { plainAt, RL, reliefAt } from "./relief.js";
import { TRAILS, deco, flora, inField, lantern, lanterns, onTrail } from "./land.js";
import { posteLamp } from "./stations.js";
import { boat, far, tipBox } from "./surroundings.js";
import { PIXFONT } from "./square.js";
import { fiche } from "../ui/info-sheet.js";

/* ---------- the ways outside the town: signposts, border stones, lamps ---------- */
// THE LAMPS. A post lights a pool of 5 m (POOLR, 82-lights.js). One every 20 m = two pools and as much dark between them: from under one you always
// see the next, and the way stays a way in the night, not a lit street. They register by themselves (lantern() → lanterns → 82-lights.js).
const LAMP_STEP = 20, LAMP_OFF = 2.6; // off the middle of a trail: past its verge (2.2)
// what is built later than this file and a post must not stand in: the chronicles' porch, lane and notice (47-chronicles-admin.js)
export const LATER = [[-33, 134, -2, 157]];
const postOk = (x, z) => [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([a, b]) => plainAt(x + a, z + b) && !nearSolids(x + a, z + b).some((q) => q[4] > 0.2 && x + a > q[0] && x + a < q[3] && z + b > q[2] && z + b < q[5])) && !onStreet(x, z, 0.6) && inField(x, z) < 0 && !LATER.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);
export const lampFar = (x, z, m) => !lanterns.some((l) => Math.hypot(l.x - x, l.z - z) < m);
// posts along a line, one side then the other; where something stands, the other side, then a few steps on
function lampLine(L, off = LAMP_OFF, from = LAMP_STEP / 2) {
  let at = -from, n = 0;
  for (let i = 0; i < L.length - 1; i++) {
    const [ax, az] = L[i], [bx, bz] = L[i + 1], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    for (let s = -at; s < len; s += LAMP_STEP) { let done = false; for (const e of [0, 2, -2, 4, -4]) for (const side of n % 2 ? [1, -1] : [-1, 1]) { if (done) continue; const x = ax + dx * (s + e) - dz * off * side, z = az + dz * (s + e) + dx * off * side; if (onTrail(x, z, 0.6) || !postOk(x, z) || !lampFar(x, z, LAMP_STEP * 0.55)) continue; lantern(x - 0.12, z - 0.12); done = true; n++; } }
    at = (at + len) % LAMP_STEP;
  }
}
// a post on something higher than the ground (the jetty, the islet, the belvedere)
const lampAt = (x, y, z) => { posteLamp((...a) => far.box(...a), x, y, z); solid(x, y, z, 0.25, 3.2, 0.25); lanterns.push(V(x + 0.12, y + 2.9, z + 0.12)); };

// THE SIGNPOSTS. An arm per place, turned to the way you take (`by`: the next point of the road or the trail), the name painted on both faces.
// All the arms are one mesh and all the names one picture: two draws for the whole land. Point at a post to read it from afar.
export const SIGNS = { p: [], n: [], c: [], tp: [], tn: [], tu: [], rows: [], W: 160, H: 16 };
export function signpost(x, z, arms) {
  // one thing: its post, its arms (built apart, turned) and the names painted on them go up together on the relief
  const n = SIGNS.tp.length, up = reliefAt(x, z); RL.scope = up; try { signBuild(x, z, arms); } finally { RL.scope = null; }
  for (let i = n + 1; i < SIGNS.tp.length; i += 3) SIGNS.tp[i] += up;
}
function signBuild(x, z, arms) {
  deco.box(x - 0.14, 0, z - 0.14, 0.28, 1.6 + arms.length * 0.56, 0.28, "#4a2f18").box(x - 0.24, 0, z - 0.24, 0.48, 0.25, 0.48, "#3a3a44"); far.box(x - 0.2, 1.6 + arms.length * 0.56, z - 0.2, 0.4, 0.12, 0.4, "#3a3a44");
  arms.forEach(([name, by], k) => {
    const a = Math.atan2(by[1] - z, by[0] - x), c = Math.cos(a), s = Math.sin(a), y = 1.62 + (arms.length - 1 - k) * 0.56, v = new Vox(), X = (l, t) => x + l * c - t * s, Z = (l, t) => z + l * s + t * c;
    v.box(-0.35, y, -0.06, 3.35, 0.46, 0.12, "#3a2a18").box(3, y + 0.08, -0.06, 0.18, 0.3, 0.12, "#3a2a18").box(3.18, y + 0.16, -0.06, 0.16, 0.14, 0.12, "#3a2a18").box(-0.35, y + 0.4, -0.075, 3.35, 0.07, 0.15, "#8a6a3a").box(-0.35, y - 0.01, -0.075, 3.35, 0.07, 0.15, "#8a6a3a");
    const [p, n, col_] = v.q.a; for (let i = 0; i < p.length; i += 3) { SIGNS.p.push(X(p[i], p[i + 2]), p[i + 1], Z(p[i], p[i + 2])); SIGNS.n.push(n[i] * c - n[i + 2] * s, n[i + 1], n[i] * s + n[i + 2] * c); SIGNS.c.push(col_[i], col_[i + 1], col_[i + 2]); }
    let r = SIGNS.rows.indexOf(name); if (r < 0) r = SIGNS.rows.push(name) - 1;
    for (const f of [1, -1]) for (const [u, w] of f > 0 ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] : [[1, 0], [0, 0], [0, 1], [1, 0], [0, 1], [1, 1]]) { const l = 0.16 + u * 2.8; SIGNS.tp.push(X(l, f * 0.068), y + 0.07 + w * 0.32, Z(l, f * 0.068)); SIGNS.tn.push(-s * f, 0, c * f); SIGNS.tu.push(f > 0 ? u : 1 - u, r + 1 - w); }
  });
  tipBox(x - 0.5, 0, z - 0.5, 1, 1.7 + arms.length * 0.56, 1, () => fiche("Par ici", ...arms.map(([name, , at]) => (at ? `${name}, ${Math.round(Math.hypot(at[0] - x, at[1] - z) / 5) * 5} m` : name))));
}

export function* init() {
{
  const castle = ["Le château", [0, -900], [0, 48]], pass = ["Le col du Sud", [0, 900], [0, 196]], chron = (by) => ["La maison des chroniques", by, [-8, 147]], town = (by) => ["Le bourg des salons", by], e = MAIN_W + 1.7;
  const to = { mill: [-112, 63], lake: [-97, -18], falls: [-166, -71], sewers: [87, 34.5], farm: [84.5, 142] };
  // where a street crosses the main road, each arm along the street that leads there
  const at = (x, z, L) => signpost(x, z, L.map(([n, by, d]) => [n, by === "n" ? [x, z - 9] : by === "s" ? [x, z + 9] : by === "w" ? [x - 9, z] : by === "e" ? [x + 9, z] : by, d]));
  at(e, ROADS[0] + STREET_W + 1.6, [[castle[0], "n", castle[2]], ["Le moulin", "w", to.mill], ["Les égouts", "e", to.sewers], [pass[0], "s", pass[2]]]);
  at(e, ROADS[1] - STREET_W - 1.6, [[castle[0], "n", castle[2]], ["La clairière", "w", [-134, 126]], ["La ferme", "e", to.farm], ["La maison des chroniques", "s", [-8, 147]], [pass[0], "s", pass[2]]]);
  at(e, 143.6, [[castle[0], "n", castle[2]], chron("w"), [pass[0], "s", pass[2]]]);
  // the streets' ends, where the trails leave, then the forks of the trails
  at(-89.6, 82.4, [["Le moulin", [-90, 70], to.mill], ["Le lac", [-90, 70], to.lake], town("e")]);
  at(93.4, 81.2, [["Les égouts", [94, 66], to.sewers], ["La pinède noire", [94, 66], [102, -92]], town("w")]);
  at(-89.4, 122.2, [["La clairière", [-104, 122], [-134, 126]], town("e")]);
  at(92.8, 122, [["La ferme", [88, 132], to.farm], town("w")]);
  at(-98.8, 57.6, [["Le moulin", [-112, 60], to.mill], ["Le lac", [-105, 34], to.lake], town([-90, 72])]);
  at(-94, -23.5, [["La cascade", [-100, -40], to.falls], ["Le lac", [-100, -18], to.lake], ["Le moulin", [-101, 4], to.mill]]);
  at(89, 43, [["Les égouts", [84, 35], to.sewers], ["La pinède noire", [96, 8], [102, -92]], town([94, 66])]);
  at(105, -89.5, [["La falaise du nord", [96, -128], [42, -186]], ["Les égouts", [102, -58], to.sewers]]);
  // the names, painted once the pixel font is there
  const { W, H, rows } = SIGNS, cvs = document.createElement("canvas"); cvs.width = W; cvs.height = H * rows.length; const tex = new T.CanvasTexture(cvs); tex.magFilter = T.NearestFilter; tex.minFilter = T.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = T.SRGBColorSpace;
  const paint = () => { const g = cvs.getContext("2d"); g.fillStyle = "#3a2a18"; g.fillRect(0, 0, W, cvs.height); g.fillStyle = "#f3f0e7"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = PIXFONT(16); rows.forEach((t, i) => { const w = g.measureText(t.toUpperCase()).width; g.save(); g.translate(W / 2, i * H + H / 2); g.scale(Math.min(1, (W - 6) / w), 1); g.fillText(t.toUpperCase(), 0, 0); g.restore(); }); tex.needsUpdate = true; };
  paint(); document.fonts?.load?.(PIXFONT(16)).then(paint, () => { /* the fallback font stays */ }); whenBuilt(paint, { also: document.fonts?.ready });
  const geo = (p, n, extra, k, size) => { const q = new T.BufferGeometry(); q.setAttribute("position", new T.Float32BufferAttribute(p, 3)); q.setAttribute("normal", new T.Float32BufferAttribute(n, 3)); q.setAttribute(k, new T.Float32BufferAttribute(extra, size)); return q; };
  const m = add(new T.Mesh(geo(SIGNS.p, SIGNS.n, SIGNS.c, "color", 3), MAT)); m.castShadow = m.receiveShadow = true;
  for (let i = 1; i < SIGNS.tu.length; i += 2) SIGNS.tu[i] = 1 - SIGNS.tu[i] / rows.length;
  add(new T.Mesh(geo(SIGNS.tp, SIGNS.tn, SIGNS.tu, "uv", 2), new T.MeshLambertMaterial({ map: tex, side: T.DoubleSide, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.3 })));
}

// THE BORDER STONES of the trails: one every 2.4 m on each side, on the verge. In flora: you walk over them, nothing stops you
yield; for (const L of TRAILS) for (let i = 0; i < L.length - 1; i++, yield) {
  const [ax, az] = L[i], [bx, bz] = L[i + 1], len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
  for (let s = 0.8; s < len; s += 2.4) for (const side of [-1, 1]) { const u = s + h2(s + ax, side) * 0.8, x = ax + dx * u - dz * 1.85 * side, z = az + dz * u + dx * 1.85 * side, w = 0.32 + h2(x, z) * 0.22; if (!plainAt(x, z) || onStreet(x, z, 0.5) || onTrail(x, z, -0.1)) continue; g4In("pierres", () => "rtop3", () => flora.box(x - w / 2, 0, z - w / 2, w, 0.16 + h2(z, x) * 0.12, w * 0.85, h2(x + 5, z) < 0.5 ? "#a9a596" : "#8f8c80", false, 55)); }
}

// what is lit by hand: where people stop. The posts by the rule fill in after, and keep 11 m from these
lampAt(-106.9, 0.25, -18.95); lampAt(-124.3, 0.04, -20.3); // the jetty's end, the islet
{ const v = new Vox(); v.box(-0.05, 0.5, 1.2, 0.1, 1.3, 0.1, "#4a2f18").box(-0.17, 1.3, 1.08, 0.34, 0.4, 0.34, "#ffc46b", "lamp").box(-0.22, 1.7, 1.03, 0.44, 0.08, 0.44, "#2b2b35"); boat.add(v.build()); lanterns.push(V(-105.5, 0.9, -13.7)); } // the boat's own
lantern(-108.4, 60.4); lantern(79.4, 144.2); lantern(83.2, 133.6); // the mill's door, the barn, the sheep
lampAt(-3.4, 12, -189.4); lampAt(13.6, 12, -198.4); lantern(41.4, -184.2); // the belvedere: by the spyglass, at the back, at the foot of its stairs
lantern(5.3, 188.2); lantern(-5.55, 188.2); // the south pass, inside the gate (its braziers burn at z 201)
lantern(-161.6, -74.4); lantern(113.3, -97.6); lantern(122.5, -97.6); // the waterfall's pond, the graveyard's gate
lantern(-5.7, 143.4); // the chronicles' lane
for (const L of TRAILS) { yield; lampLine(L); } yield;
lampLine([[0, ROADS[1] + 8], [0, 184]], MAIN_W + 1.1, 4);
lampLine(Array.from({ length: 49 }, (_, k) => [-122.5 + Math.cos(k / 48 * 6.283) * 27.5, -18.5 + Math.sin(k / 48 * 6.283) * 20.5]), 0);
}
