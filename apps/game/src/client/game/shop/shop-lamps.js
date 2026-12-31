import { T, V } from "../engine/boot.js";
import { add } from "../engine/three-setup.js";
import { SHOPLIB } from "./shop-lib.js";
import { SHOPW, SHOP_X, SHOP_Z } from "./shop-building.js";
import { L_, src } from "../world/lights.js";
import { SHOP_B } from "./shop.js";

/* ---------- the shop's lamps: what burns in it lights what is around it (82-lights.js) ----------
   Nine of the game's shared lights, the count a pet's two leave free inside a room (LPOOL: 11 beside your own), so none goes on or off as you walk:
   the hearth, the two lanterns over the nave, the stage's footlights, and five wall lanterns spread over the three walls. Every wall lantern
   also paints a warm pool on its wall (one mesh for the ten), and the mockup's own pools lie on the floor under each at night.
   By day they burn at SHOP_LAMP.day of their night strength: the windows do the rest. */
export const SHOP_LAMP = { day: 0.5, src: [], mat: null,
  hearth: { col: "#ff9a4a", i: 12, d: 9 }, nave: { col: "#ffc27a", i: 10, d: 9 }, stage: { col: "#ffb96a", i: 8, d: 6 }, wall: { col: "#ffb45a", i: 3.5, d: 6 } };
// (every frame, from shopTick)
export function shopLampTick() { SHOP_LAMP.mat.color.setScalar(SHOP_LAMP.on()); }

export function init() {
{
  const W = SHOPW, L = SHOPLIB.SHOP, box = new T.Box3(), on = () => SHOP_LAMP.day + (1 - SHOP_LAMP.day) * L_.lamp;
  const lamp = (kind, p) => { const k = SHOP_LAMP[kind], s = src(p, k.col, k.i, k.d, "shop", on, SHOP_B); s.kind = kind; SHOP_LAMP.src.push(s); return s; };
  lamp("hearth", W.lamps[0].userData.at).fl = 1;
  // the stage: the middle footlight of its arc (1.3 m before the stage's middle, towards the room), a hand over its flame
  { const p = W.sec.find((s) => s.id === "emotes").show.p; lamp("stage", V(p[0] - 1.3, p[1] + 0.35, p[2])); }
  // the lanterns: each at the middle of its own glass, read off the mesh
  W.shop.g.updateMatrixWorld(true); const lans = []; W.shop.g.traverse((o) => { if (o.userData.sec !== undefined) lans.push(box.setFromObject(o).getCenter(new T.Vector3())); });
  // a wall lantern hangs within WALL_NEAR of its wall (their hooks are 0.6 m long at most); the others hang over the nave
  const WALL_NEAR = 0.8, walls = [[1, SHOP_X + L.d, -1], [0, SHOP_Z, 1], [0, SHOP_Z + L.w, -1]]; // [along x (1) or z (0), the wall's inner face, the way into the room]
  const wallOf = (c) => walls.find(([ax, at]) => Math.abs((ax ? c.x : c.z) - at) < WALL_NEAR), onWall = lans.filter(wallOf), nave = lans.filter((c) => !wallOf(c));
  nave.forEach((c, i) => { const s = lamp("nave", c); if (!i) s.room = true; }); // one of them is what the windows show from the street at night
  // five of the ten get a real light: the furthest from every light already there, one after the other (so they spread by themselves).
  // It stands WALL_OUT from the wall, as the game's wall torches do (1.1 m): at the glass itself the wall behind would burn white
  const WALL_OUT = 1.1, lit = SHOP_LAMP.src.map((s) => s.p.clone()), spare = [...onWall], far = (c) => Math.min(...lit.map((q) => Math.hypot(q.x - c.x, q.z - c.z))); // (on the floor plan)
  for (let n = 0; n < 5 && spare.length; n++) { spare.sort((a, b) => far(b) - far(a)); const c = spare.shift(), [ax, at, way] = wallOf(c), p = c.clone(); if (ax) p.x = at + way * WALL_OUT; else p.z = at + way * WALL_OUT; lamp("wall", p); lit.push(c); }
  // the pools on the walls: a fan behind each lantern, bright at the glass, nothing at its rim; it adds to what the wall already shows
  // (1.3 m wide each way, 1 m up, 1.8 m down: a lantern lights under itself more than over its cap)
  const pos = [], colr = [], N = 20, C = new T.Color("#7a5220"), OFF = 0.04;
  for (const c of onWall) { const [ax, at, way] = wallOf(c), w = at + way * OFF; for (let i = 0; i < N; i++) { const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2, P = (a) => { const u = Math.cos(a) * 1.3, v = Math.sin(a) * (Math.sin(a) > 0 ? 1 : 1.8); return ax ? [w, c.y + v, c.z + u] : [c.x + u, c.y + v, w]; };
    pos.push(...(ax ? [w, c.y, c.z] : [c.x, c.y, w]), ...P(a0), ...P(a1)); colr.push(C.r, C.g, C.b, 0, 0, 0, 0, 0, 0); } }
  const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(colr, 3));
  SHOP_LAMP.mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.DstColorFactor, blendDst: T.OneFactor });
  const m = new T.Mesh(geo, SHOP_LAMP.mat); m.renderOrder = 2; m.raycast = () => { /* the pointer goes through */ }; add(m); SHOP_LAMP.pool = m; SHOP_LAMP.on = on; SHOP_LAMP.lans = lans.length; SHOP_LAMP.walls = onWall.length;
}
}
