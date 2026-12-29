import { T, V } from "../engine/boot.js";
import { SKY_DISC, SUN_DIR, UNIT, cam } from "../engine/three-setup.js";
import { ear } from "../sound/sound.js";
import { visitors } from "../actors/people.js";
import { walkers } from "../actors/villagers.js";
import { skyCur } from "../world/sky.js";
import { AUDIO, ZM_T } from "../sound/audio.js";
import { FIN_HAZE, FXSKY } from "../world/finale-secrets.js";
import { SRC, haloTex } from "../world/lights.js";
import { eEase } from "./emotes.js";
import { FXF, FXG, FX_EMBER, FX_GOLD, FX_SMOKE, FX_WHITE, fxBirds, fxComet, fxPut, fxRing, fxRnd, fxSpark } from "./particles.js";
import { PREM_EYE, T10, pC, pIn, pK, pOut, premMat } from "./premium.js";
import { ZC_, ZM_F, ZM_SCALE, ZS, zmDeep, zmDef, zmDisc, zmDiscs, zmFlash, zmFolk, zmGlow, zmGy, zmLights, zmLit, zmReact, zmShake, zmTrail, zmWave, zs } from "./zone.js";

/* ---------- map emotes: the wheel's fourth page. Three events for the whole kingdom (machinery: 85-emotes3-zone.js) ---------- */
// Each one is a show in three movements (a build-up the whole land feels, a peak, an ending): a night of its own (FXSKY, the finales' sky), things as big as
// the mountains, sounds in layers that are the same for everyone, the villagers and the birds of every region, and for its author a wide shot (`shot`,
// by the show's clock; skipped by any key; anyone else gets it with the watch key, 85-emotes5-zonecam.js). Phases: ZM_T, levels: AUDIO.zm (72-audio.js).
const MAP_KEEP = [0, -27];
export let MAP_UP;
export let MAP_V;
let MAP_W;
const MAP_R = 215; // MAP_R: the land inside the mountains
export const mapSky = (k, phase) => { FXSKY.k = k; FXSKY.phase = phase; FXSKY.haze = FIN_HAZE; FXSKY.stars = 1; };
// the gesture that calls one: both arms and the lantern to the sky, the head back
const mapPose = (r, t) => { const k = eEase(t / 0.5) * (1 - eEase(pK(t, 2.4, 2.95))); r.arm.rotation.x = r.lamp.rotation.x = -3 * k; r.torso.rotation.x = -0.25 * k; r.head.rotation.x = -0.6 * k; r.rig.position.y = 0.3 * k * Math.abs(Math.sin(t * 3)); r.flare = k; };
// rotY(a)·rotZ(b)·scale, written straight into an instance's matrix
export function mapMat(M, o, x, y, z, a, b, sx, sy, sz) { const c = Math.cos(a), s = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); M[o] = c * cb * sx; M[o + 1] = sb * sx; M[o + 2] = -s * cb * sx; M[o + 3] = 0; M[o + 4] = -c * sb * sy; M[o + 5] = cb * sy; M[o + 6] = s * sb * sy; M[o + 7] = 0; M[o + 8] = s * sz; M[o + 9] = 0; M[o + 10] = c * sz; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1; }
export const mapInst = (s, n, mat) => { const m = new T.InstancedMesh(UNIT, mat, n); m.frustumCulled = false; m.raycast = () => {}; s.g.add(m); return m; };
// every lamp that burns outdoors and every room's lamp, by its distance to the keep: a wave from the keep lights them in turn
const mapLamps = () => SRC.filter((q) => (!q.b || q.room) && q.p.y > -1).map((q) => ({ q, d: Math.hypot(q.p.x - MAP_KEEP[0], q.p.z - MAP_KEEP[1]) })).sort((a, b) => a.d - b.d);
// anywhere on the land, into ZS
const mapSpot = (R = MAP_R) => { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * R; ZS[0] = Math.cos(a) * r; ZS[1] = Math.sin(a) * r; };
// a bolt of lightning from the sky to a place: a broken line of white squares that lasts a quarter of a second, its light, its thunder a little late
function mapBolt(s, x, y, z, top, key = "thunder") {
  let px = x + fxRnd(30), pz = z + fxRnd(30); const n = 9;
  for (let k = 0; k < n; k++) { const y0 = top - ((top - y) * k) / n, y1 = top - ((top - y) * (k + 1)) / n, nx = k === n - 1 ? x : px + fxRnd(14), nz = k === n - 1 ? z : pz + fxRnd(14); for (let j = 0; j < 7; j++) { const u = j / 7; fxPut(px + (nx - px) * u, y0 + (y1 - y0) * u, pz + (nz - pz) * u, 0, 0, 0, FX_WHITE, ZC_("#9fd0f0"), 1.4, 0.22 + Math.random() * 0.1, 0, 0, FXG.dot, FXF.sky | FXF.twinkle, 1, 0, 2, s); } px = nx; pz = nz; }
  zmLit(s, 1, x, y + 20, z, FX_WHITE, 9000, 300); zmGlow(s, 0.5, "#dfeaff"); zmFlash(s, 0.3, "#dfeaff"); zs(s, key, x, z, 0.9 + Math.random() * 0.2); fxPut(x, y + 2, z, 0, 0, 0, FX_WHITE, FX_WHITE, 2.4, 0.2, 0, 0, FXG.cross, FXF.sky | FXF.hold, 1, 0, 2, s);
}

/* --- Colosse: ARCHIVE-9 made of light, 18 rows of 5 m: 90 m, the height of the mountains. Its head is its eye (PREM_EYE). Each of its pixels is four
   blocks of 2.5 m: the rim lighter, one row in two darker (the lines of a screen) --- */
let COL_PIX;
const COL_U = 5;
export const COL_Z = -95;
export let COL_EYE;
let COL_H;
function colBuild(s) {
  const px = [], cols = [], at = (r, c) => COL_PIX[r]?.[c] === "#";
  COL_PIX.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== "#") return; const kind = r < 7 ? (r >= 2 && r <= 4 && c >= 5 && c <= 7 ? 2 : 1) : 0;
    for (let q = 0; q < 4; q++) { const qx = q % 2, qy = q >> 1, rim = !at(r, c + (qx ? 1 : -1)) || !at(r + (qy ? 1 : -1), c); px.push((c - 6) * COL_U + (qx - 0.5) * COL_U * 0.5, (COL_PIX.length - 1 - r + 0.5) * COL_U - (qy - 0.5) * COL_U * 0.5, Math.random(), kind, r); cols.push(kind === 2 ? (rim ? "#ff8a94" : "#ff4757") : kind === 1 ? (rim ? "#ffffff" : qy ? "#c9c6bb" : "#f3f0e7") : rim ? "#9fc0ff" : qy ? "#3f5a86" : "#5f7fb0"); } }));
  s.px = new Float32Array(px); s.pn = px.length / 5; s.col = mapInst(s, s.pn, new T.MeshBasicMaterial({ transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  for (let i = 0; i < s.pn; i++) s.col.setColorAt(i, pC(cols[i]));
  const g = new T.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0); s.beam = new T.Mesh(g, premMat("#ff4757", 0.5, true)); s.beam.userData.own = true; s.core = new T.Mesh(g, premMat("#ffd0d4", 0.8, true)); for (const m of [s.beam, s.core]) { m.visible = false; m.frustumCulled = false; m.raycast = () => {}; s.g.add(m); }
  s.hit = [0, 0, 0];
}
function colDraw(s, t, T_) {
  const M = s.col.instanceMatrix.array, y0 = -(COL_H + 2) * (1 - pOut(pK(t, T_.rise, T_.up))), gl = Math.floor(t * 9), U = COL_U / 2; s.y0 = y0;
  for (let i = 0; i < s.pn; i++) {
    const j = i * 5, seed = s.px[j + 2], row = s.px[j + 4], k = pK(t, T_.melt + seed * 1.6, T_.melt + seed * 1.6 + 1.4), sc = U * 0.9 * (1 - k), o = i * 16;
    // a row slips aside now and then, like a picture badly received; melting, each block falls and shrinks to nothing
    M[o] = sc; M[o + 5] = sc; M[o + 10] = COL_U * 0.4 * (1 - k); M[o + 12] = s.px[j] + ((row * 7 + gl * 13) % 19 === 0 ? 3 : 0) + k * (seed - 0.5) * 30; M[o + 13] = Math.max(-10, s.px[j + 1] + y0 - k * k * 70); M[o + 14] = COL_Z; M[o + 15] = 1;
  }
  s.col.instanceMatrix.needsUpdate = true; s.col.material.opacity = 0.72 + 0.1 * Math.sin(t * 31); s.col.visible = t >= T_.rise && t < T_.melt + 3.2;
}

/* --- Dragon: 30 blocks from head to tail on a lap of the mountains' rim, a belly, jaws that open, two wings of three panels, a shadow under it --- */
export const DRG_N = 30, DRG_ALL = 68, DRG_R = 172, DRG_GAP = 5.5, DRG_FIRE = 2.6, DRG_P = [0, 0, 0, 0], DRG_RATE = 1900; // points of fire a second: with their 1.5 s, about 2900 at once
// its three breaths: [core, body, rim (it ends there), where it aims: up (1) or down at the land (-1)]. Real fire, a cold fire, then the great one
const DRG_C = [["#ffd23d", "#ff7a1a", "#c81e1e", 0.45], ["#bfeaff", "#2f8dff", "#1b3fa8", -0.62], ["#fff1c9", "#ffb300", "#e8622a", 0.75]];
export let DRG_SHADE;
// where the dragon is `back` metres behind its head at t: [x, y, z, heading]. One lap between `come` and `away`, from the north (behind the keep), then up and gone
export function drgAt(t, back, T_) {
  const a = Math.PI + ((t - T_.come) / (T_.away - T_.come)) * Math.PI * 2 - back / DRG_R, tb = t - back / 46;
  DRG_P[0] = Math.sin(a) * DRG_R; DRG_P[2] = Math.cos(a) * DRG_R; DRG_P[3] = Math.atan2(Math.cos(a), -Math.sin(a));
  DRG_P[1] = 80 + 14 * Math.sin(a * 3) + Math.sin(t * 4 - back * 0.11) * 2.5 + 140 * (1 - eEase(pK(tb, T_.come - 1, T_.lap))) + 260 * pIn(pK(tb, T_.away, T_.dur));
  return DRG_P;
}
// 0-29 the body, 30-31 the wings' inner panels, 32-33 eyes, 34-35 horns, 36-45 spikes, 46-47 outer panels, 48-49 wing tips, 50 the lower jaw, 51 the snout, 52 the tail's spade, 53-67 the belly
export function drgBuild(s) {
  s.body = mapInst(s, DRG_ALL, new T.MeshBasicMaterial({ fog: false })); const C = ["#c8283a", "#9a1a2a"];
  for (let i = 0; i < DRG_ALL; i++) s.body.setColorAt(i, pC(i === 0 ? "#ff4757" : i < DRG_N ? C[i % 2] : i < 32 ? "#8a1626" : i < 34 ? "#fff1c9" : i < 46 ? "#f5d76e" : i < 48 ? "#a82030" : i < 50 ? "#c8283a" : i < 52 ? "#ff4757" : i < 53 ? "#f5d76e" : "#f5b46e"));
  s.shade = new T.InstancedMesh(DRG_SHADE, new T.MeshBasicMaterial({ color: "#05060c", transparent: true, opacity: 0.32, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }), 9); s.shade.frustumCulled = false; s.shade.raycast = () => {}; s.g.add(s.shade);
  s.head = [0, 200, -DRG_R, 0]; s.jaw = 0; s.fa = 0;
}
export function drgDraw(s, t, T_) {
  const M = s.body.instanceMatrix.array, H = s.shade.instanceMatrix.array, big = 1 - pK(t, T_.away + 2, T_.dur - 0.3), flap = Math.sin(t * 4.8) * 0.55, sd = MAP_V.copy(SUN_DIR).normalize(); let nh = 0;
  for (let i = 0; i < DRG_N; i++) {
    const p = drgAt(t, i * DRG_GAP, T_), w = (i === 0 ? 9 : 7 * (1 - i / DRG_N) ** 0.7 + 1.2) * big, c = Math.cos(p[3]), n = Math.sin(p[3]); mapMat(M, i * 16, p[0], p[1], p[2], p[3], 0, w, w * 0.8, (i === 0 ? 11 : 6) * big);
    if (i === 0) { s.head[0] = p[0]; s.head[1] = p[1]; s.head[2] = p[2]; s.head[3] = p[3];
      for (let e = 0; e < 2; e++) { const sx = e ? 1 : -1; mapMat(M, (32 + e) * 16, p[0] + c * sx * 3.2 + n * 4.2, p[1] + 1.6, p[2] - n * sx * 3.2 + c * 4.2, p[3], 0, 1.6 * big, 1.6 * big, 1.6 * big); mapMat(M, (34 + e) * 16, p[0] + c * sx * 2.6 - n * 3, p[1] + 5, p[2] - n * sx * 2.6 - c * 3, p[3], sx * -0.4, 1.2 * big, 5 * big, 1.2 * big); }
      // the snout, and the lower jaw that drops when it breathes
      mapMat(M, 51 * 16, p[0] + n * 8.5, p[1] + 0.6, p[2] + c * 8.5, p[3], 0, 6 * big, 3.4 * big, 7 * big); mapMat(M, 50 * 16, p[0] + n * 8, p[1] - 2.6 - 2.6 * s.jaw, p[2] + c * 8, p[3], 0, 5.4 * big, 1.6 * big, 7 * big); }
    // a wing: three panels hinged one on the other, each flapping a little more and a little later than the one before; hinged on the fifth block
    if (i === 5) for (let e = 0; e < 2; e++) { const sg = e ? -1 : 1; let ox = 0, oy = 2; [[30, 13, 0, 30 + e], [22, 11, 0.5, 46 + e], [12, 7, 1, 48 + e]].forEach(([len, deep, late, at]) => { const b = Math.sin(t * 4.8 - late * 0.7) * (0.55 + late * 0.35), bb = e ? -b : b, cx = ox + (Math.cos(b) * len) / 2, cy = oy + (Math.sin(b) * len) / 2; mapMat(M, at * 16, p[0] + sg * c * cx - n * late * 4, p[1] + cy, p[2] - sg * n * cx - c * late * 4, p[3], bb, len * big, 0.8, deep * big); ox += Math.cos(b) * len; oy += Math.sin(b) * len; }); }
    if (i % 3 === 1) mapMat(M, (36 + (i - 1) / 3) * 16, p[0], p[1] + w * 0.6, p[2], p[3], 0, 1 * big, 3.4 * big, 2.4 * big);
    if (i % 2 === 1) mapMat(M, (53 + (i - 1) / 2) * 16, p[0], p[1] - w * 0.36, p[2], p[3], 0, w * 0.7, w * 0.2, 5 * big);
    if (i === DRG_N - 1) mapMat(M, 52 * 16, p[0] - n * 4, p[1], p[2] - c * 4, p[3], 0, 6 * big, 0.8, 5 * big);
    // its shadow: where the sun's ray through it meets the ground
    if (i % 4 === 1 || i === 5) { const k = sd.y > 0.05 ? p[1] / sd.y : 0, x = p[0] - sd.x * k, z = p[2] - sd.z * k, r = (i === 5 ? 17 : w * 1.1) * big, o = nh * 16; H[o] = r; H[o + 5] = 1; H[o + 10] = r; H[o + 12] = x; H[o + 13] = zmGy(x, z) + 0.2; H[o + 14] = z; H[o + 15] = 1; nh++; }
  }
  s.body.instanceMatrix.needsUpdate = true; s.shade.count = nh; s.shade.instanceMatrix.needsUpdate = true; s.body.visible = s.shade.visible = t >= T_.come - 1;
}
// the breath: a stream of fire from the mouth along (fx, up, fz), let go every frame. A white core, a body of the breath's colour, a rim that ends dark, and
// smoke painted over it; each point starts hot, shrinks a texel at a time, and rises as it dies. All of it is light added to the night: where the points
// crowd, near the mouth, it burns white; it reddens as it spreads
function drgFire(s, n, dt, k) {
  const [hx, hy, hz, ha] = s.head, C = DRG_C[n], up = C[3], f = Math.sqrt(1 - up * up), dx = Math.sin(ha) * f, dz = Math.cos(ha) * f, mx = hx + Math.sin(ha) * 12, my = hy - 1.5, mz = hz + Math.cos(ha) * 12, c0 = pC(C[0]), c1 = pC(C[1]), c2 = pC(C[2]);
  for (s.fa += DRG_RATE * dt * k; s.fa >= 1; s.fa--) {
    const q = Math.random(), lane = q < 0.3 ? 0 : q < 0.75 ? 1 : 2, sp = 120 - lane * 16 + Math.random() * 14, w = 6 + lane * 8; /* 120 m/s against its drag: the breath reaches some 90 m, half the dragon's length */
    fxPut(mx + fxRnd(1.5), my + fxRnd(1.5), mz + fxRnd(1.5), dx * sp + fxRnd(w), up * sp + fxRnd(w), dz * sp + fxRnd(w), lane ? (lane > 1 ? c2 : c1) : c0, lane ? c2 : c1, 0.7 + lane * 0.35, 1 + lane * 0.3 + Math.random() * 0.5, -6, 0.9, lane === 1 ? FXG.flame : lane ? FXG.star : FXG.dot, FXF.sky | FXF.steps | (lane ? 0 : FXF.hot), lane ? 0.25 : 1, 0, 2, s); /* only the core starts white and adds all its light: a thousand points a second that add up wash the breath white */
    if (q > 0.93) fxPut(mx + dx * 70 + fxRnd(10), my + up * 70 + fxRnd(10), mz + dz * 70 + fxRnd(10), dx * 14, up * 14 + 6, dz * 14, FX_SMOKE, FX_SMOKE, 1.6, 2.4, -3, 0.5, FXG.dot, FXF.sky | FXF.steps | FXF.hold, 0, 0.5, 2, s);
  }
  s.aim = [dx, up, dz, mx, my, mz];
}

// the ring of fire: the halo's picture is brightest over its inner quarter, which must show all round the moon: 280 / 2 × 0.25 = 35 m, past the moon's half-diagonal (47 × 0.71 = 33).
const ECL_COR = 280;
// a point of the sky around the eclipse's disc, r metres from its middle at the angle a (the disc is 600 m from whoever looks)
const eclAt = (s, r, a, d = 598) => MAP_W.copy(cam.position).addScaledVector(s.dir, d).addScaledVector(s.side, Math.cos(a) * r).addScaledVector(s.up, Math.sin(a) * r);
export let MAP_EM;
let T_ECL;

// Assigned from other files.
export const set_drgBuild = (v) => (drgBuild = v);
export const set_drgDraw = (v) => (drgDraw = v);


export function init() {
/* ---------- map emotes: the wheel's fourth page. Three events for the whole kingdom (machinery: 85-emotes3-zone.js) ---------- */
// Each one is a show in three movements (a build-up the whole land feels, a peak, an ending): a night of its own (FXSKY, the finales' sky), things as big as
// the mountains, sounds in layers that are the same for everyone, the villagers and the birds of every region, and for its author a wide shot (`shot`,
// by the show's clock; skipped by any key; anyone else gets it with the watch key, 85-emotes5-zonecam.js). Phases: ZM_T, levels: AUDIO.zm (72-audio.js).
MAP_UP = new T.Vector3(0, 1, 0);
MAP_V = new T.Vector3();
MAP_W = new T.Vector3();

/* --- Colosse: ARCHIVE-9 made of light, 18 rows of 5 m: 90 m, the height of the mountains. Its head is its eye (PREM_EYE). Each of its pixels is four
   blocks of 2.5 m: the rim lighter, one row in two darker (the lines of a screen) --- */
COL_PIX = [...PREM_EYE, ".....###.....", ".###########.", "#############", "##.#######.##", "##.#######.##", "##.#######.##", "##.#######.##", "...#######...", "...###.###...", "...###.###...", "...###.###..."];
COL_EYE = (COL_PIX.length - 3.5) * COL_U;
COL_H = COL_PIX.length * COL_U;
DRG_SHADE = new T.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
MAP_EM = [
  // the wind rises and the birds leave; the disc of the sky is eaten: night over the whole map, beads of light on its rim, a diamond, then the ring of fire and its
  // streamers, shooting stars; a wave from the keep lights every lamp to the mountains; the diamond again, and the day comes back in a burst of gold
  zmDef("eclipse", "Éclipse", ["...........", "...#####...", "..#######..", ".####...##.", ".###.....#.", ".###.....#.", ".###.....#.", ".####...##.", "..#######..", "...#####...", "..........."], { map: true, pose: mapPose,
    tick(s, i, t, T_) {
      if (i === 0) {
        s.dir = skyCur.up ? SKY_DISC.clone() : V(0.35, 0.62, 0.7).normalize(); s.side = new T.Vector3().crossVectors(s.dir, MAP_UP).normalize(); s.up = new T.Vector3().crossVectors(s.side, s.dir).normalize(); s.lamps = mapLamps(); s.lp = 0; zmDiscs(s, 96); zmLights(s, 2); s.ld = 2;
        s.moon = new T.Mesh(UNIT, new T.MeshBasicMaterial({ color: "#05060c", fog: false })); s.moon.scale.setScalar(47); // a little wider than the sun's 44: nothing of it shows at the full
        s.cor = new T.Sprite(new T.SpriteMaterial({ map: haloTex, color: "#fff1c9", transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
        { s.orb = new T.Mesh(UNIT, new T.MeshBasicMaterial({ color: skyCur.up ? "#fff1c9" : skyCur.orb, fog: false })); s.orb.scale.setScalar(skyCur.up ? 44 : 40); s.g.add(s.orb); } // the eclipse brings its own disc: at night there is none, and a veiled day hides the sky's (a black square alone in a pale sky, seen on a picture)
        for (const m of [s.moon, s.cor]) { m.raycast = () => {}; m.frustumCulled = false; s.g.add(m); }
        zs(s, "horn"); zmFolk(s, "ciel", T_.total - 0.2);
      }
      if (i === T10(T_.bite)) { zs(s, "drone"); zs(s, "wind"); }
      if (i === T10(T_.bite) + 25) fxBirds(0, 0, MAP_R, 160, s);
      if (i === T10(T_.total - 3)) zs(s, "rise");
      // the last light on the rim: beads, then one diamond
      if (t >= T_.total - 1.6 && t < T_.total - 0.3) for (let j = 0; j < 3; j++) { const p = eclAt(s, 23.5, 2.6 + Math.random() * 1.4); fxPut(p.x, p.y, p.z, 0, 0, 0, FX_WHITE, ZC_("#fff1c9"), 2, 0.3, 0, 0, FXG.dot, FXF.sky | FXF.twinkle | FXF.hold, 1, 0, 2, s); }
      for (const [at, a] of [[T_.total - 0.3, 3.3], [T_.out + 0.5, 0.2]]) if (i === T10(at)) { const p = eclAt(s, 24, a); fxPut(p.x, p.y, p.z, 0, 0, 0, FX_WHITE, FX_WHITE, 5, 0.7, 0, 0, FXG.cross, FXF.sky | FXF.hold, 1, 0, 2, s); fxPut(p.x, p.y, p.z, 0, 0, 0, FX_WHITE, ZC_("#fff1c9"), 3, 1.1, 0, 0, FXG.gem, FXF.sky | FXF.hot, 1, 0, 2, s); zmFlash(s, 0.3, "#ffffff"); }
      if (i === T10(T_.total)) { zs(s, "sub"); zs(s, "bell"); zs(s, "tail"); zmFlash(s, 0.5, "#ffffff"); zmShake(s, 0.4); zmFolk(s, "peur", T_.wave - T_.total + 1.5); }
      // the full: the ring's streamers run out from the disc; shooting stars cross the night
      if (t >= T_.total && t < T_.out + 0.6) {
        for (let j = 0; j < 22; j++) { const a = Math.random() * 6.28, p = eclAt(s, 26, a), sp = 14 + Math.random() * 30, ca = Math.cos(a) * sp, sa = Math.sin(a) * sp; fxPut(p.x, p.y, p.z, s.side.x * ca + s.up.x * sa, s.side.y * ca + s.up.y * sa, s.side.z * ca + s.up.z * sa, j % 3 ? ZC_("#ffc94d") : ZC_("#ff6fa8"), ZC_("#7a3cff"), 3, 1.3 + Math.random() * 0.8, 0, 0.4, j % 4 ? FXG.dot : FXG.star, FXF.sky | FXF.steps, 1, 0, 2, s); } for (let j = 0; j < 30; j++) { const a = Math.random() * 6.28, p = eclAt(s, 24.5 + Math.random() * 5, a); fxPut(p.x, p.y, p.z, 0, 0, 0, j % 2 ? FX_GOLD : FX_EMBER, FX_EMBER, 3.5, 0.35 + Math.random() * 0.3, 0, 0, j % 5 ? FXG.dot : FXG.flame, FXF.sky | FXF.twinkle | FXF.hold, 1, 0, 2, s); }
        if (i % 4 === 0) { const a = Math.random() * 6.28, r = 150 + Math.random() * 250, x = Math.cos(a) * r, z = Math.sin(a) * r, y = 160 + Math.random() * 120; fxComet(x + 60, y + 40, z + 30, x, y, z, 0.6, FX_WHITE, 1.1, { fl: FXF.sky, add: 1, own: s, rate: 16, tail: 0.35, g: FXG.dot, c2: ZC_("#4aa3ff") }); }
      }
      // the wave of the lamps: a ring of amber from the keep to the mountains, 5 s; each lamp it crosses is lit and those it passes hop
      if (i === T10(T_.wave)) { zs(s, "bell", null, 0, 1.335); zs(s, "go", MAP_KEEP[0], MAP_KEEP[1], 0.7);
        zmWave(s, MAP_KEEP[0], MAP_KEEP[1], "#ffc46b", { speed: 50, far: 250, w: 3.5, hop: 0.3, sparks: 520, hit(R) {
          for (; s.lp < s.lamps.length && s.lamps[s.lp].d <= R; s.lp++) { const q = s.lamps[s.lp].q, p = q.p; zmDisc(s, p.x, p.z, 10, q.col, 3); fxPut(p.x, p.y, p.z, 0, 0, 0, q.col, FX_WHITE, 0.45, T_.light - s.t, 0, 0, FXG.gem, FXF.sky | FXF.hold | FXF.twinkle, 1, 0, 2, s); for (let j = 0; j < 6; j++) fxPut(p.x, p.y, p.z, fxRnd(2), 4 + Math.random() * 4, fxRnd(2), q.col, FX_WHITE, 0.25, 1.1, 6, 0, j % 2 ? FXG.star : FXG.dot, ZM_F, 1, 0, 2, s); if (s.lp % 6 === 0) zs(s, "chime", p.x, p.z, ZM_SCALE[(s.lp / 6) % 6]); }
        } }); }
      if (i === T10(T_.wave) + 20) zmFolk(s, "ciel", T_.light - T_.wave - 2);
      if (i === T10(T_.out)) zs(s, "choir");
      // the day comes back: a burst of gold from the disc, the land's flash, the birds come home
      if (i === T10(T_.light)) { zs(s, "hit"); zs(s, "fin"); zs(s, "bell", null, 0, 1.498); zmGlow(s, 0.5, "#fff1c9"); zmFlash(s, 0.3, "#fff1c9"); zmFolk(s, "bravo", 2.6); fxBirds(0, 0, MAP_R, 80, s, false);
        for (let j = 0; j < 260; j++) { const a = (j / 260) * 6.2832, p = eclAt(s, 22, a), sp = 30 + (j % 5) * 14, ca = Math.cos(a) * sp, sa = Math.sin(a) * sp; fxPut(p.x, p.y, p.z, s.side.x * ca + s.up.x * sa, s.side.y * ca + s.up.y * sa, s.side.z * ca + s.up.z * sa, j % 2 ? FX_GOLD : FX_WHITE, FX_EMBER, 2.2, 1.6 + (j % 3) * 0.4, 0, 0.5, j % 2 ? FXG.star : FXG.gem, FXF.sky | FXF.hot | FXF.dot | (j % 2 ? FXF.twinkle : 0), 1, 0, 2, s); }
        for (let j = 0; j < 14; j++) { mapSpot(); const y = zmGy(ZS[0], ZS[1]); zmDisc(s, ZS[0], ZS[1], 30, FX_GOLD, 2.5, y); } }
    },
    frame(s, t, dt, T_) {
      const k = eEase(pK(t, T_.bite, T_.total)), out = eEase(pK(t, T_.out, T_.light)), dark = k * (1 - out), tot = eEase(pK(t, T_.total - 0.7, T_.total)) * (1 - eEase(pK(t, T_.out, T_.out + 1)));
      mapSky(dark * 0.94, "night"); zmDeep(s, 0.7 * dark, "#3a2f7a");
      // the moon comes over the disc from one side and leaves by the other
      s.moon.position.copy(cam.position).addScaledVector(s.dir, 600).addScaledVector(s.side, (1 - k) * 62 - out * 62); s.moon.lookAt(cam.position); s.moon.visible = t > T_.bite - 0.6 && t < T_.light + 0.4;
      s.cor.position.copy(cam.position).addScaledVector(s.dir, 612); s.cor.scale.setScalar(ECL_COR + 14 * Math.sin(t * 2.2)); s.cor.material.opacity = tot; s.cor.material.color.setRGB(2.2, 1.8, 1.25); /* over one: the halo's picture is dim past its inner quarter, and it stands alone in a black sky */
      if (s.orb) { s.orb.position.copy(cam.position).addScaledVector(s.dir, 620); s.orb.lookAt(cam.position); s.orb.visible = s.moon.visible; }
    },
    // from the side away from the sun, over the land: the keep, up to the ring of fire, back down for the lamps, up again for the day's return
    shot(s, ts, pos, look) {
      const tc = Math.max(0, ts - 2.6), h = Math.hypot(s.dir.x, s.dir.z) || 1, a = Math.max(eEase(pK(tc, 0.4, 2.6)) * (1 - eEase(pK(tc, 8.4, 10.6))), eEase(pK(ts, T_ECL.out + 2, T_ECL.light - 1.5)) * (1 - eEase(pK(ts, T_ECL.light + 1.5, T_ECL.dur - 0.5)))), d = Math.max(96, 150 - tc * 2); pos.set(MAP_KEEP[0] - (s.dir.x / h) * d, Math.min(140, 80 + tc * 3), MAP_KEEP[1] - (s.dir.z / h) * d);
      look.set(MAP_KEEP[0] + (pos.x + s.dir.x * 300 - MAP_KEEP[0]) * a, 20 + (pos.y + s.dir.y * 300 - 20) * a, MAP_KEEP[1] + (pos.z + s.dir.z * 300 - MAP_KEEP[1]) * a);
    } }),
  // the ground shakes, dust goes up around the keep, the birds leave; ARCHIVE-9, of light, rises behind the keep as tall as the mountains, rubble falling off its
  // shoulders, lightning around its head; its eye opens and sweeps a red beam over the land, leaving a line of embers; then it falls apart into numbers that rain
  // on every region, and a last ring runs from the keep
  zmDef("colosse", "Colosse", ["....###....", "..##...##..", ".#..###..#.", "..##...##..", "....###....", ".....#.....", ".#########.", "##.#####.##", "##.#####.##", "...##.##...", "...##.##..."], { map: true, pose: mapPose,
    tick(s, i, t, T_) {
      const red = pC("#ff4757");
      if (i === 0) { colBuild(s); zmDiscs(s, 96); zmLights(s, 2); s.ld = 4; zs(s, "horn"); }
      // the build-up: the quake, a ring of red signs on the ground around where it will stand
      if (i === 12) { zs(s, "quake"); fxBirds(0, COL_Z + 40, 190, 150, s); zmFolk(s, "peur", T_.rise - 1); for (let j = 0; j < 72; j++) { const a = (j / 72) * 6.2832, x = Math.cos(a) * 64, z = COL_Z + Math.sin(a) * 64; fxPut(x, zmGy(x, z) + 0.6, z, 0, 0, 0, red, ZC_("#ff8a94"), 0.5, T_.up - 1.2, 0, 0, [FXG.block, FXG.one, FXG.zero][j % 3], FXF.sky | FXF.hold | FXF.twinkle, 1, (j % 12) * 0.08, 2, s); } }
      if (t >= 1.2 && t < T_.up) { zmShake(s, t < T_.rise ? 0.14 : 0.24);
        for (let j = 0; j < 16; j++) { const a = Math.random() * 6.28, r = 20 + Math.random() * 50, x = Math.cos(a) * r, z = COL_Z + Math.sin(a) * r * 0.5; fxPut(x, zmGy(x, z) + 0.5, z, fxRnd(3), 5 + Math.random() * 9, fxRnd(3), ZC_("#b89a6a"), ZC_("#3a2a18"), 0.5, 1.6, 5, 0.8, FXG.dot, FXF.sky | FXF.steps, 1, 0, 2, s); } }
      if (i === T10(T_.rise)) { zs(s, "sub"); zs(s, "drone"); zmFolk(s, "ciel", T_.sweep - T_.rise); }
      if (i === T10(T_.up - 3)) zs(s, "rise");
      // rising: rubble falls off its shoulders, lightning strikes around its head
      if (t >= T_.rise + 0.5 && t < T_.up + 1) for (let j = 0; j < 22; j++) { const k = Math.floor(Math.random() * s.pn) * 5, y = s.px[k + 1] + (s.y0 ?? 0); if (y < 4) continue; fxPut(s.px[k] + fxRnd(3), y, COL_Z + fxRnd(4), fxRnd(6), -4, fxRnd(6), j % 3 ? ZC_("#9fc0ff") : FX_WHITE, ZC_("#3f5a86"), 0.6, 1.8, 16, 0.2, j % 4 ? FXG.dot : FXG.block, FXF.sky | FXF.steps, 1, 0, 2, s); }
      for (const [at, x] of [[T_.rise + 2.4, -46], [T_.rise + 4.3, 52], [T_.up, 0]]) if (i === T10(at)) mapBolt(s, x, x ? zmGy(x, COL_Z + 20) : COL_H - 4, COL_Z + (x ? 20 : 2), 230, x ? "thunder2" : "thunder");
      // it stands: the blow, and its eye opens in a burst of red
      if (i === T10(T_.up)) { zs(s, "hit"); zs(s, "choir"); zmGlow(s, 0.4, "#ff4757"); zmShake(s, 0.6); for (let j = 0; j < 140; j++) { const a = (j / 140) * 6.2832, sp = 24 + (j % 3) * 12; fxPut(0, COL_EYE, COL_Z + 3, Math.cos(a) * sp, Math.sin(a) * sp, 4, j % 2 ? red : ZC_("#ff8a94"), ZC_("#5c1420"), 1, 1.4, 0, 1.2, j % 2 ? FXG.star : FXG.gem, ZM_F, 1, 0, 2, s); } }
      if (t >= T_.up && t < T_.melt) zmLit(s, 1, 0, 55, COL_Z + 30, pC("#9fc0ff"), 5200, 320);
      if (i === T10(T_.sweep) || i === T10(T_.sweep) + 37) zs(s, "beam");
      if (t >= T_.sweep && t < T_.sweepEnd) {
        // where the beam touches: sparks thrown up, a line of embers left on the ground, the lamps near it turn red
        const [x, y, z] = s.hit; zmDisc(s, x, z, 11, red, 2.4, y); zmLit(s, 0, x, y + 5, z, red, 900, 80);
        for (let j = 0; j < 14; j++) fxPut(x, y + 0.5, z, fxRnd(9), 6 + Math.random() * 12, fxRnd(9), j % 3 ? red : FX_WHITE, ZC_("#5c1420"), 0.4, 1, 16, 0, j % 2 ? FXG.star : FXG.dot, ZM_F, 1, 0, 2, s);
        for (let j = 0; j < 8; j++) fxPut(x + fxRnd(3), y + 0.3, z + fxRnd(3), 0, 0.3, 0, j % 2 ? FX_EMBER : red, ZC_("#3a2a18"), 0.4, 3.5 + Math.random(), 0, 0, FXG.dot, FXF.sky | FXF.twinkle | FXF.hot, 1, 0, 2, s);
        for (const q of SRC) if ((!q.b || q.room) && q.p.y > -1 && Math.hypot(q.p.x - x, q.p.z - z) < 32) fxPut(q.p.x, q.p.y, q.p.z, 0, 0, 0, red, red, 0.45, 0.5, 0, 0, FXG.gem, FXF.sky | FXF.hold, 1, 0, 2, s);
        const d = Math.hypot(ear.x - x, ear.z - z); if (d < 32) { zmGlow(s, 0.45, "#ff4757", x, z, 32); zmShake(s, 0.3 * (1 - d / 32)); }
        for (const q of visitors) if (Math.hypot(q.position.x - x, q.position.z - z) < 32) zmReact(s, q, "peur", 2); for (const q of walkers.values()) if (Math.hypot(q.position.x - x, q.position.z - z) < 32) zmReact(s, q, "peur", 2);
      }
      if (i === T10(T_.melt)) { zs(s, "data"); zs(s, "sub", null, 0, 1.3); zmFlash(s, 0.25, "#ffffff"); }
      if (i === T10(T_.rain) + 30) zs(s, "data", null, 0, 0.85);
      // the rain of numbers: 44 columns of five every tenth of a second, anywhere on the land (about 3000 at once), a splash where some land
      if (t >= T_.rain && t < T_.end - 1.5) for (let j = 0; j < 44; j++) { mapSpot(); const x = ZS[0], z = ZS[1], y = zmGy(x, z), top = y + 70 + Math.random() * 40, c = j % 3 ? pC("#f3f0e7") : red; for (let b = 0; b < 5; b++) fxPut(x, top + b * 2.4, z, 0, -58, 0, b ? c : FX_WHITE, c, 0.5, (top + b * 2.4 - y) / 58, 0, 0, (j + b) % 2 ? FXG.one : FXG.zero, FXF.sky | FXF.hold, 1, 0, 1, s); if (j < 4) { zmDisc(s, x, z, 9, c, 1.3, y); fxRing(x, y + 0.4, z, 8, c, FX_WHITE, 7, 0.3, 0.5, { fl: FXF.sky, add: 1, min: 2, own: s, delay: (top - y) / 58 }); } }
      // the ending: what is left goes back to the keep in one column, and a ring runs from it to the mountains
      if (i === T10(T_.end)) { zs(s, "bell"); zs(s, "chord"); zmFolk(s, "bravo", 2.6); zmFlash(s, 0.25, "#ff4757"); zmWave(s, MAP_KEEP[0], MAP_KEEP[1], "#ff4757", { speed: 95, far: 250, w: 3.5, hop: 0.3, sparks: 500 });
        for (let j = 0; j < 260; j++) fxPut(MAP_KEEP[0] + fxRnd(5), 18 + Math.random() * 10, MAP_KEEP[1] + fxRnd(5), 0, 40 + Math.random() * 50, 0, j % 3 ? red : FX_WHITE, ZC_("#5c1420"), 0.7, 1.8, 0, 0.5, j % 3 ? FXG.bar : FXG.one, ZM_F, 1, Math.random() * 0.5, 2, s); }
    },
    frame(s, t, dt, T_) {
      colDraw(s, t, T_); mapSky(0.95 * eEase(pK(t, T_.rise - 1.5, T_.up)) * (1 - eEase(pK(t, T_.end - 1, T_.dur - 0.5))), "night");
      const on = t >= T_.sweep && t < T_.sweepEnd, u = pK(t, T_.sweep, T_.sweepEnd); s.beam.visible = s.core.visible = on; if (!on) return;
      // the eye's beam: from the west to the east across the south of the map, nearer and further as it goes
      const a = -1.3 + 2.6 * eEase(u), rho = 125 + 50 * Math.sin(u * Math.PI * 3), x = Math.sin(a) * rho, z = MAP_KEEP[1] + Math.cos(a) * rho * 0.95, y = zmGy(x, z), ey = COL_EYE; s.hit[0] = x; s.hit[1] = y; s.hit[2] = z;
      MAP_W.set(x, y - ey, z - COL_Z - 2); const len = MAP_W.length(); MAP_W.multiplyScalar(1 / len);
      s.beam.position.set(0, ey, COL_Z + 2); s.beam.quaternion.setFromUnitVectors(MAP_UP, MAP_W); s.core.position.copy(s.beam.position); s.core.quaternion.copy(s.beam.quaternion); s.beam.scale.set(2.4, len, 2.4); s.core.scale.set(0.8, len, 0.8); s.beam.material.opacity = 0.42 + 0.12 * Math.sin(t * 40);
      zmDeep(s, 0.35, "#7a1320");
    },
    // from the south, rising: the whole of it against the mountains; the look follows the beam a little while it sweeps
    shot(s, ts, pos, look) { const tc = Math.max(0, ts - 3.2), k = ts >= ZM_T.colosse.sweep && ts < ZM_T.colosse.sweepEnd ? 0.3 : 0; pos.set(Math.sin(tc * 0.09) * 26, Math.min(96, 38 + tc * 2.6), Math.max(100, 178 - tc * 3.2)); look.set(s.hit[0] * k, 18 + 42 * eEase(pK(tc, 0.5, 6)) * (1 - k), (COL_Z + 15) * (1 - k) + s.hit[2] * k); } }),
  // the birds leave; a dragon comes over the mountains and flies one lap of their rim, its shadow running over the land. It breathes three times: fire into
  // the sky; a cold fire down along the land, that leaves embers; then the great breath, whose ball of fire bursts over the kingdom. Those it flies over crouch
  zmDef("dragon", "Dragon", ["...........", ".##.....##.", "####...####", "#####.#####", "###########", ".#########.", "...#####...", "....###....", "...##.##...", "..##...##..", "..........."], { map: true, pose: mapPose,
    tick(s, i, t, T_) {
      if (i === 0) { drgBuild(s); zmDiscs(s, 96); zmLights(s, 2); s.ld = 2.5; zs(s, "horn"); zs(s, "wind"); }
      const [hx, hy, hz, ha] = s.head, live = t >= T_.come && t < T_.away + 3;
      if (i === 8) fxBirds(0, 0, MAP_R, 160, s);
      if (i === T10(T_.come)) { zs(s, "roar", hx, hz, 0.85); zmFolk(s, "ciel", T_.away - T_.come); }
      if (i === T10(T_.lap)) zs(s, "hit");
      if (i === T10(T_.fire[2]) - 30) { zs(s, "choir"); zs(s, "rise"); }
      if (live && i % 13 === 0) zs(s, "wing", hx, hz, 0.8);
      // embers off its tail
      if (live) for (let j = 0; j < 4; j++) { const p = drgAt(t, DRG_N * DRG_GAP, T_); fxPut(p[0] + fxRnd(3), p[1] + fxRnd(3), p[2] + fxRnd(3), 0, -2, 0, j % 2 ? FX_EMBER : FX_GOLD, ZC_("#5c1420"), 0.7, 1.8, 1, 0, FXG.dot, FXF.sky | FXF.twinkle | FXF.steps, 1, 0, 2, s); }
      T_.fire.forEach((f, n) => {
        const C = DRG_C[n], len = DRG_FIRE * (n === 2 ? 1.25 : 1);
        if (i === T10(f) - 7) zs(s, "roar", hx, hz, 1 + n * 0.06);
        if (i === T10(f)) { zs(s, "fire", hx, hz); if (n) zs(s, "fire", hx, hz, 0.7, 0.4); zmShake(s, 0.25); }
        if (t < f || t >= f + len) return; s.ph["fire" + n] = 1; const A = s.aim; if (!A) return;
        // its light on the land; under the cold breath, where the stream meets the ground: frost and embers left in a line, the lamps near flare
        zmLit(s, 0, A[3] + A[0] * 40, A[4] + A[1] * 40, A[5] + A[2] * 40, pC(C[1]), 12000, 360); zmGlow(s, 0.4, C[1], hx, hz, 260);
        if (C[3] < 0) { const k = (A[4] - zmGy(A[3], A[5])) / -A[1], x = A[3] + A[0] * k * 0.8, z = A[5] + A[2] * k * 0.8, y = zmGy(x, z); zmDisc(s, x, z, 26, pC(C[1]), 2.2, y); zmLit(s, 1, x, y + 6, z, pC(C[1]), 3000, 120);
          for (let j = 0; j < 26; j++) fxPut(x + fxRnd(9), y + 0.4, z + fxRnd(9), fxRnd(2), j % 2 ? 0.4 : 5 + Math.random() * 8, fxRnd(2), j % 3 ? pC(C[1]) : pC(C[0]), pC(C[2]), 0.45, j % 2 ? 4 + Math.random() : 1.2, j % 2 ? 0 : 12, 0, j % 4 ? FXG.dot : FXG.glint, FXF.sky | FXF.twinkle | FXF.hot, 1, 0, 2, s); }
      });
      // the great breath's ball of fire bursts where it was thrown, 150 m ahead of the dragon: a ball of 420, a ring around it, and its embers rain on the land
      if (i === T10(T_.fire[2] + DRG_FIRE * 1.25) && s.aim) {
        const A = s.aim, x = A[3] + A[0] * 150, y = A[4] + A[1] * 150 + 30, z = A[5] + A[2] * 150, gold = pC("#f5d76e"), or = pC("#ff9b3d"); s.ball = [x, y, z];
        zs(s, "sub", x, z); zs(s, "boom", x, z, 0.6); zs(s, "thunder", x, z, 1, 0.3); zs(s, "hit"); zmFlash(s, 0.45, "#fff1c9"); zmShake(s, 0.7); zmGlow(s, 0.6, "#ff9b3d"); zmLit(s, 1, x, y, z, or, 20000, 500); fxPut(x, y, z, 0, 0, 0, FX_WHITE, gold, 6, 0.25, 0, 0, FXG.cross, FXF.sky | FXF.hold, 1, 0, 2, s);
        for (let j = 0; j < 420; j++) { const u = 1 - (2 * (j + 0.5)) / 420, r = Math.sqrt(1 - u * u), a = j * 2.39996, sp = 70, vx = Math.cos(a) * r * sp, vy = u * sp, vz = Math.sin(a) * r * sp; fxSpark(x, y, z, vx, vy, vz, j % 2 ? gold : or, FX_EMBER, 1.2, 3 + (j % 3) * 0.3, 5, 1.2, j % 2 ? FXG.star : FXG.gem, ZM_F | (j % 2 ? FXF.twinkle : 0), 1, 2, s, j % 2 === 0); if (j % 4 === 0) zmTrail(s, x, y, z, vx, vy, vz, 5, 1.2, 2.2, 8, or, ZC_("#b3202f"), 1); }
        for (let j = 0; j < 140; j++) { const a = (j / 140) * 6.2832; fxPut(x, y, z, Math.cos(a) * 95, 0, Math.sin(a) * 95, j % 2 ? FX_WHITE : gold, or, 1.2, 2, 0, 1.4, FXG.gem, ZM_F, 1, 0, 2, s); }
        for (let j = 0; j < 10; j++) { mapSpot(170); zmDisc(s, ZS[0], ZS[1], 34, or, 2.4, zmGy(ZS[0], ZS[1])); } zmFolk(s, "peur", 1.6);
      }
      if (s.ball && t < T_.dur - 2.2) for (let j = 0; j < 46; j++) { mapSpot(190); fxPut(ZS[0], 70 + Math.random() * 60, ZS[1], fxRnd(2), -9, fxRnd(2), j % 3 ? FX_EMBER : FX_GOLD, ZC_("#5c1420"), 0.5, 2.6, 2, 0.3, j % 5 ? FXG.dot : FXG.star, FXF.sky | FXF.twinkle, 1, 0, 2, s); }
      // those it flies over crouch until it has passed
      if (live) { for (const q of visitors) if (Math.hypot(q.position.x - hx, q.position.z - hz) < 75) zmReact(s, q, "peur", 2.5); for (const q of walkers.values()) if (Math.hypot(q.position.x - hx, q.position.z - hz) < 75) zmReact(s, q, "peur", 2.5); }
      if (i === T10(T_.away)) { zs(s, "roar", hx, hz, 0.9); zs(s, "bell"); }
      if (i === T10(T_.away) + 20) { zs(s, "cheer"); zs(s, "fin"); zmFolk(s, "bravo", 2.6); }
    },
    frame(s, t, dt, T_) {
      drgDraw(s, t, T_); mapSky(0.92 * eEase(pK(t, 0.5, T_.lap)) * (1 - eEase(pK(t, T_.away + 1, T_.dur - 0.5))), "night");
      let jaw = 0; T_.fire.forEach((f, n) => { const len = DRG_FIRE * (n === 2 ? 1.25 : 1); if (t >= f - 0.3 && t < f + len + 0.2) jaw = eEase(pK(t, f - 0.3, f)) * (1 - eEase(pK(t, f + len, f + len + 0.2))); if (t >= f && t < f + len) drgFire(s, n, dt, Math.min(1, (t - f) * 4, (f + len - t) * 3)); }); s.jaw = jaw;
    },
    // from inside its lap, a little behind it, turning with it: the dragon against the mountains; for the great breath, back and up to hold the ball of fire
    shot(s, ts, pos, look) { const a = Math.atan2(s.head[0], s.head[2]) - 0.5, T_ = ZM_T.dragon, k = eEase(pK(ts, T_.fire[2] + 1.5, T_.fire[2] + 3.4)) * (1 - eEase(pK(ts, T_.away, T_.away + 2))), R = 50 - 22 * k; pos.set(Math.sin(a) * R, 46 + 20 * k, Math.cos(a) * R); /* 50 m from the middle is over 120 m from the head: the wings and the breath's 50 m fit the picture */ look.set(s.head[0], s.head[1] - 6, s.head[2]); if (s.ball && k > 0) look.set(s.head[0] + (s.ball[0] - s.head[0]) * k * 0.6, s.head[1] - 6 + (s.ball[1] - s.head[1]) * k * 0.6, s.head[2] + (s.ball[2] - s.head[2]) * k * 0.6); } }),
];
T_ECL = ZM_T.eclipse;
for (const d of MAP_EM) AUDIO.emotes[d.id] = [];
}
