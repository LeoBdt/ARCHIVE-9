import { T, V } from "../engine/boot.js";
import { R, S, Vox, add, solid } from "../engine/three-setup.js";
import { SURF } from "../engine/surfaces.js";
import { SFX, snd } from "../sound/sound.js";
import { MAIN_W, SHOP_PATH, SHOP_PLOT } from "../world/town.js";
import { COBBLE, KEEP, cobble } from "../world/land.js";
import { PAVED } from "../world/square-paving.js";
import { buildings } from "../world/buildings.js";
import { SHOPLIB } from "./shop-lib.js";
import { player } from "../actors/people.js";
import { WXS } from "../world/weather.js";
import { L_ } from "../world/lights.js";
import { camRoom, hides } from "../camera/camera.js";

/* ---------- the shop (« La boutique »): the mockup's building (36-shop-lib.js, never edited here), stood where you arrive ----------
   WHERE. You come in by the south gate (z 204) and walk north on the main road (x -4..4). The shop is the first house on your right, its door
   looking west onto the road, 22 m past the gate. Its plot is SHOP_PLOT (23-town.js): no house (TOWN_KEEP), the rock carved level (25-land.js),
   nothing grown or laid by scatter() (KEEP), flat by the relief's own rule (|x| < 40, z > 172).
   The mockup's frame: room x 0..w, z -d..0, door in the wall z = 0 looking +z. Here it is turned a quarter (SHOP_TH): its +z is the game's -x.
   THE CAMERA (86-camera.js): a room like any other. Nothing opens: the front and the roof stay drawn, the camera stands inside (camRoom). */
const SHOP_TH = -Math.PI / 2;
// SHOP_X: the inner face of the door wall (the porch's posts stand 1.5 m before it, 7 m from the road's kerb). SHOP_Z: the room's north end,
// so that the door's middle (8.2 m along) is the middle of the paved way (SHOP_PATH) and the north eave (0.8) stays off the third street's kerb (171.4)
export const SHOP_X = 12.5;
export let SHOP_Z;
export let SHOPW;
// every frame (90-loop.js): the mockup's own life (door, bell, sign, fire, bunting, dust, smoke), told where you are in its own frame.
// It would hide its front and its roof around you: here nothing opens (86-camera.js, rule 1)
export function shopWorldTick(dt) {
  const W = SHOPW, p = player.position, [mx, mz] = W.from(p.x, p.z), far = Math.hypot(p.x - W.b.mid.x, p.z - W.b.mid.z) > 140;
  W.hold.visible = !far || !!S.st || !!S.follow || !!S.tp; if (far && !W.first) return; W.first = true; W.t += dt;
  // THE DOOR opens by the game's own rule (doorFor, 89-doors.js: someone in front of the doorway, about to go through; not at a window): the
  // unseen leaf the game swings for this building (b.leaf) says when, the mockup's two leaves follow it
  const mid = (W.dz0 + W.dz1) / 2, half = (W.dz1 - W.dz0) / 2, px = p.x - (SHOP_X - 0.2), side = Math.abs(p.z - mid), low = p.y > -0.5 && p.y < W.F + W.DH - 0.4;
  const want = !far && !!W.b.leaf.open;
  // (the mockup opens its leaves within 2.8 m of the threshold: outside the area above it is told you stand just beyond that)
  let qx = mx, qz = mz; { const D = W.shop.door, dx = mx - D[0], dz = mz - D[1], l = Math.hypot(dx, dz); if (!want && l < 2.85) { const k = 2.85 / Math.max(l, 0.01); qx = D[0] + (l < 0.01 ? 2.85 : dx * k); qz = D[1] + dz * k; } else if (want && l > 2.6) { qx = D[0] + (dx * 2.6) / l; qz = D[1] + (dz * 2.6) / l; } } // (held open for the camera behind you)
  W.shop.update({ t: W.t, dt, night: L_.lamp, rain: WXS.cur.rain ?? 0, player: { x: qx, z: qz }, near: { x: qx, z: qz } });
  // door and bell are heard at the doorway, as clear from the street as from the room, quieter with distance (thru: never muffled, 20-sound.js)
  const at = () => Object.assign(V(SHOP_X - 0.2, 1.6, mid), { thru: true });
  if (want !== W.want && W.first2) snd(want ? SFX.open : SFX.close, at(), 0.7); W.want = want; W.first2 = true;
  W.open += ((want ? 1 : 0) - W.open) * (1 - Math.exp(-dt * (want ? 7 : 3.5)));
  // THE BELL rings when you go through the doorway, once each way: your side of the wall changed (0.3 m past it), within the doorway
  { const now = px > 0.3 ? 1 : px < -0.3 ? -1 : W.side; if (now !== W.side && W.side && side < half + 0.1 && low && !S.tp && dt < 0.2) { W.rings = (W.rings ?? 0) + 1; snd("shop_bell", at().setY(2.4), 0.9, 1, "cues"); } if (Math.abs(px) > 0.3) W.side = now; if (side > half + 0.5 || S.tp) W.side = 0; }
  const P = W.shop.parts; if (P) { P.front.visible = P.top.visible = true; P.cut.visible = false; }
  // the materials the mockup's own street drove with the hour (its makeWorld): lamp glass, lit panes, the light they throw on the ground
  { const m = W.mats, kn = L_.lamp; m.lamp.color.setScalar(0.38 + 0.62 * kn); m.hand.color.setScalar(0.3 + 0.7 * kn); m.lit.color.setRGB(0.6 + 0.4 * kn, 0.72 + 0.05 * kn, 0.85 - 0.43 * kn); m.lit.opacity = 0.4 + 0.6 * kn; m.spill.color.setScalar(kn); }
}

export function init() {
// SHOP_X: the inner face of the door wall (the porch's posts stand 1.5 m before it, 7 m from the road's kerb). SHOP_Z: the room's north end,
// so that the door's middle (8.2 m along) is the middle of the paved way (SHOP_PATH) and the north eave (0.8) stays off the third street's kerb (171.4)
SHOP_Z = (SHOP_PATH[0] + SHOP_PATH[1]) / 2 - SHOPLIB.SHOP.w / 2;
SHOPW = (() => {
  const L = SHOPLIB.SHOP, hx = SHOP_X + L.z, hz = SHOP_Z - L.x, hold = new T.Group(); hold.position.set(hx, 0, hz); hold.rotation.y = SHOP_TH;
  // mockup's ground (x, z) <-> the game's
  const to = (x, z) => [hx - z, hz + x], from = (x, z) => [z - hz, hx - x], rect = ([a, b, c, d]) => [hx - d, hz + a, hx - b, hz + c];
  const shop = SHOPLIB.makeShop(hold, R);
  // the mockup adds its own street gate next to the shop: the game has its gate
  for (const c of [...hold.children]) if (c !== shop.g) { hold.remove(c); c.traverse((m) => m.geometry?.dispose()); }
  // its three lights are real three.js lights: here the lamps are shared out (82-lights.js). Taken off, their places kept for src() (89-shop.js)
  add(hold); hold.updateMatrixWorld(true);
  const lamps = []; shop.g.traverse((o) => { if (o.isPointLight) lamps.push(o); });
  for (const l of lamps) { l.userData.at = l.getWorldPosition(new T.Vector3()); l.removeFromParent(); }
  // how tall each thing of the room really is (the mockup's table is a ground plan): the highest box met under 2.6 m, on five rays down. And the ridge
  const tops = (() => { const rc = new T.Raycaster(), dn = new T.Vector3(0, -1, 0), M = []; shop.g.traverse((m) => { if (m.isMesh) M.push(m); }); rc.far = 2.6;
    return (g) => { let top = 0; for (const [u, v] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { rc.set(new T.Vector3(g[0] + (g[2] - g[0]) * u, L.f + 2.6, g[1] + (g[3] - g[1]) * v), dn); const h = rc.intersectObjects(M, false)[0]; if (h) top = Math.max(top, h.point.y - L.f); } return top; }; })();
  const ridge = new T.Box3().setFromObject(shop.parts.top).max.y;
  // the building, as the game knows one: its outer walls (0.4 thick), the room's height, the door's side
  const F = L.f, WT = 0.4, x0 = SHOP_X - WT, z0 = SHOP_Z - WT, w = L.d + 2 * WT, d = L.w + 2 * WT;
  // the door: read from the mockup's own solids (the two pieces of the front wall leave it free)
  const front = L.solids.map((r) => [r[0] - L.x, r[1] - L.z, r[2] - L.x, r[3] - L.z]).filter((r) => Math.abs(r[1]) < 0.01 && Math.abs(r[3] - WT) < 0.01).sort((a, b) => a[0] - b[0]);
  const dz0 = SHOP_Z + front[0][2], dz1 = SHOP_Z + front.at(-1)[0], DH = 2.6;
  const b = { name: "Boutique du bourg", kind: "shop", x0, z0, w, d, h: F + L.h, roofH: 6.4, side: "w", group: hold, top: new T.Group(), stations: [], floorKind: "wood", litN: 1, wins: [], role: () => "familiers, émotes et tenues", shop: true };
  hold.add(b.top); b.out = V(-1, 0, 0); b.mid = V(x0 + w / 2, 0, z0 + d / 2); b.door = V(x0 - 1, 0, (dz0 + dz1) / 2); b.yaw = Math.atan2(-1, 0);
  // its leaves are the mockup's (they open by themselves). This one is not drawn: it is what the threshold's camera and the door's sound read (90-loop.js)
  { const hxd = SHOP_X - WT / 2, DW = dz1 - dz0, rot = -Math.PI / 2;
    b.leaf = { g: new T.Group(), rot, sgn: -1, way: 1, k: 0, open: false, at: V(hxd, -4000, dz0) /* its own sound is never heard (too far): the shop plays its door's, shopWorldTick */, q: [hxd, 0, dz0, hxd, DH, dz1], hx: hxd, hz: dz0, DW, DH, flap: new T.Group(), fk: 0, mail: false, ms: 1, mid: V(hxd, 0, (dz0 + dz1) / 2), nx: -1, nz: 0, ghost: true }; }
  // its name floats over the ridge: over the door it lay across the big coin (shopTick, 89-shop.js)
  b.signAt = V(x0, ridge + 0.9, (dz0 + dz1) / 2);
  // the camera comes behind your way after 3 m of it, not 1 (rule 10, 88-follow-glide.js): the biggest thing you step round here is 2.6 m.
  // Measured (tools/shopcam.sh): 9.2° of turn a metre walked at 1 m, 6.5° at 3 m; the two rooms of this size 4.4° to 7.6°
  b.rfArm = 3;
  buildings.push(b);
  // (the door wall counts 1 m thick for the camera, as a hall's: the threshold's rules and its tests are written for that; 0.05 in from the others.
  // jamb: a hall's door is 3 m wide and counts CAM_JAMB (1 m) aside: 2.5 m from its middle. This one is 1.8 m wide: the same 2.5 m)
  camRoom(b, { box: [SHOP_X + 1 - WT, F, SHOP_Z + 0.05, SHOP_X + L.d - 0.05, F + L.h - 0.3, SHOP_Z + L.w - 0.05], gates: [{ s: "w", a0: dz0, a1: dz1, y1: DH, depth: 1, jamb: 2.5 - (dz1 - dz0) / 2 }] });
  // what stops you. Walls to the eaves, the porch's posts, the room's two pillars to the ceiling; the furniture 1.9 m high: you jump 1.6, nobody lands on a counter.
  // THE CAMERA reads these boxes too (camBlockers, 86-camera.js: in a room, anything 1 m tall or more that is 0.4 by 1 on the ground is a thing it
  // never stands in, so it comes closer or turns for each). This room is full of small furniture: the camera pumped and turned at every stool.
  // Only what is really tall (FURN_TALL: over your head, 1.9) stays one box, a wall for the camera; the rest is two boxes of 0.95 one on the
  // other: they stop you the same, and the camera looks over them (measured: tools/shopcam.sh)
  const FURN_TALL = 1.9, furn = [];
  const inRoom = (r) => r[2] > 0.01 && r[0] < L.w - 0.01 && r[3] > -L.d + 0.01 && r[1] < -0.01;
  for (const m of L.solids) {
    const r = [m[0] - L.x, m[1] - L.z, m[2] - L.x, m[3] - L.z], g = rect(m), thin = Math.max(r[2] - r[0], r[3] - r[1]) < 0.5;
    if (inRoom(r) && !thin) { const top = tops(g), tall = top >= FURN_TALL; furn.push([...g, +top.toFixed(2)]); if (tall) solid(g[0], F, g[1], g[2] - g[0], Math.max(2.2, top), g[3] - g[1]); else for (const k of [0, 1]) solid(g[0], F + k * 0.95, g[1], g[2] - g[0], 0.95, g[3] - g[1]); continue; }
    const [y, h] = !inRoom(r) ? (r[1] >= WT - 0.01 ? [0, 3.4] : [0, F + L.h + 0.6]) : [F, L.h];
    solid(g[0], y, g[1], g[2] - g[0], h, g[3] - g[1]);
  }
  hold.traverse((m) => { m.raycast = () => { /* the pointer goes through */ }; }); // nothing of it answers the pointer (66-point.js reads the game's own parts)
  // the floor (a step of 0.23: you walk up it), the paved step before the door
  solid(x0, 0, z0, w, F, d); { const g = rect([L.x + 6.9, L.z + 0.5, L.x + 9.5, L.z + 1.2]); solid(g[0], 0, g[1], g[2] - g[0], 0.12, g[3] - g[1]); }
  // what hides you from a camera in the street: the four walls (the door's gap left open) and the ceiling
  hides([x0, 0, z0, x0 + WT, F + L.h, dz0]); hides([x0, 0, dz1, x0 + WT, F + L.h, z0 + d]); hides([x0 + w - WT, 0, z0, x0 + w, F + L.h, z0 + d]);
  hides([x0, 0, z0, x0 + w, F + L.h, z0 + WT]); hides([x0, 0, z0 + d - WT, x0 + w, F + L.h, z0 + d]); hides([x0, F + L.h, z0, x0 + w, F + L.h + 0.3, z0 + d]);
  KEEP.push(SHOP_PLOT);
  // the way to the door: the road's own setts, from its kerb to the paved step
  { const v = new Vox(), x1 = Math.floor(SHOP_X - 1.2); SURF.auto = "cobble"; for (let x = MAIN_W; x < x1; x++) for (let z = SHOP_PATH[0]; z < SHOP_PATH[1]; z++) cobble(x, z, v, COBBLE.street); SURF.auto = true; add(v.build()); PAVED.push([MAIN_W, SHOP_PATH[0], x1, SHOP_PATH[1]]); }
  const sec = shop.sections.map((s) => ({ id: s.id, src: s, at: to(...s.at), yaw: s.yaw + SHOP_TH, r: s.r ?? 1.5, closed: !!s.closed, cam: s.cam ? to(s.cam[0], s.cam[2]) : null, show: s.show ? { p: [to(s.show.p[0], s.show.p[2])[0], s.show.p[1], to(s.show.p[0], s.show.p[2])[1]], yaw: (s.show.yaw ?? 0) + SHOP_TH, max: s.show.max ?? 2, r: s.show.r ?? 1 } : null }));
  const pt = (q) => { const [x, z] = to(q.p[0], q.p[2]); return { p: [x, q.p[1], z], yaw: (q.yaw ?? 0) + SHOP_TH, max: q.max ?? 1, k: q.k ?? 1, r: q.r ?? 1 }; };
  return { dz0, dz1, DH, open: 0, want: false, side: 0, furn, ridge, shop, b, hold, lamps, to, from, F, sec, stalls: shop.stalls.map(pt), show: pt(shop.show), mats: SHOPLIB.sc_base(R).mats, door: to(...shop.door), inDoor: [SHOP_X + 2.5, (dz0 + dz1) / 2], t: 0 };
})();
}
