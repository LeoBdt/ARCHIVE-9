import * as T from "three";
import { S, Vox, add } from "../engine/three-setup.js";
import { SHOP_LAMP } from "../shop/shop-lamps.js";
import { SHOPLIB } from "../shop/shop-lib.js";
import { SHOPW, SHOP_X, SHOP_Z } from "../shop/shop-building.js";
import { LUM, L_ } from "../world/lights.js";
import { later } from "./state.js";

/* ---------- the shop, lit as a shop ----------
   Its nine lights were spread evenly and the sky lit its walls as much as they did: all of it was read at once, and nothing first. Here the room is
   left in half-light and the same nine lights hang low over what is sold: the row of familiars, the pet on show, the stage, the mirror and its clothes, the
   shelves behind the counter. Each hangs from the ceiling in a brass shade one can see. No light more than before.
   The twelve lanterns on the walls and over the nave gave their lights to those nine. What they shed is baked with the other lamps of the kingdom
   (volume.js), so that the wall, the ceiling and the shelves round each are lit by it, for no light more on the card. */
// [the game's light it takes, x, z, how high, strength, reach, colour]
const SPOTS = [
  ["wall", 13.9, 174.7, 3.3, 5, 3.5, "#ffb862"], ["wall", 16.8, 174.8, 3.3, 5, 3.5, "#ffb862"], ["wall", 19.6, 174.7, 3.3, 5, 3.5, "#ffb862"],
  ["nave", 18.1, 177.7, 3.3, 4.5, 3.3, "#ffd08a"], ["nave", 23.1, 181.5, 3.3, 9, 4.8, "#ffb65c"], ["stage", 21.7, 186.9, 3.3, 7, 4, "#ffc478"],
  ["wall", 14.3, 188.2, 3.3, 5, 3.6, "#ffbe74"], ["wall", 17.2, 188.1, 3.3, 5, 3.6, "#ffbe74"],
];
const DIM = { hem: 0.3, day: 0.88 }; // what the sky keeps of itself in here; the lamps burn nearly as strong by day
// how strong a lantern burns (as the game's own lights are counted) and how far it carries: on a wall, a bay of shelves each side; over the nave, down to the floor
const HUNG = { wall: { i: 44, d: 5.5 }, nave: { i: 75, d: 8.5 } }, AMBER = new T.Color("#ffb45a");
/** The lanterns, for the picture of the kingdom's lamps; in: they light the room, not the street behind its walls. */
export function shopLanterns() {
  const L = SHOPLIB.SHOP, room = [SHOP_X, 0, SHOP_Z, SHOP_X + L.d, SHOPW.F + L.h, SHOP_Z + L.w];
  return (SHOP_LAMP.hung ?? []).map(({ p, nave }) => { const k = nave ? HUNG.nave : HUNG.wall; return { p, col: AMBER, i: k.i, d: k.d, place: "shop", in: room }; });
}
export const shopLit = () => S.room === SHOPW.b;
export function initShopLight() {
  const free = [...SHOP_LAMP.src], lit = [];
  for (const [kind, x, z, y, i, d, col] of SPOTS) { const k = free.findIndex((s) => s.kind === kind); if (k >= 0) lit.push({ s: free.splice(k, 1)[0], p: new T.Vector3(x, y - 1.05, z), col: new T.Color(col), i, d }); }
  const hearth = SHOP_LAMP.src.find((s) => s.kind === "hearth"); lit.push({ s: hearth, p: hearth.p.clone(), col: hearth.col.clone(), i: 10, d: 6 });
  const g = fixtures(); g.visible = false; add(g); // (its light is worked out without them)
  later(() => { g.visible = true; for (const o of lit) { o.s.p.copy(o.p); o.s.col.copy(o.col); o.s.i = o.i; o.s.d = o.d; } LUM.shop.hem = DIM.hem; SHOP_LAMP.day = DIM.day; L_.cur = null; });
}
// a cord, a brass shade, its bulb; and the light one sees fall from it, fading before it reaches the wares
function fixtures() {
  const v = new Vox(), b = new Vox(), top = SHOPW.F + SHOPLIB.SHOP.h, pos = [], col = [], C = new T.Color(); v.auto = b.auto = false;
  for (const [, x, z, y, , , c] of SPOTS) {
    v.box(x - 0.02, y + 0.2, z - 0.02, 0.04, Math.max(0.1, top - y - 0.2), 0.04, "#2b2b35").box(x - 0.08, y + 0.14, z - 0.08, 0.16, 0.1, 0.16, "#8a6a2a");
    for (const [w, h] of [[0.1, 0.08], [0.15, 0.02], [0.2, -0.04]]) v.box(x - w, y + h, z - w, 2 * w, 0.07, 2 * w, h < 0 ? "#d9b45a" : "#b8923e");
    b.box(x - 0.06, y - 0.09, z - 0.06, 0.12, 0.06, 0.12, "#ffe2a8", true); C.set(c);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832, e = ((k + 1) / 8) * 6.2832, P = (t, r, yy) => [x + Math.cos(t) * r, yy, z + Math.sin(t) * r], hi = y - 0.05, lo = y - 1.9; for (const [q, m] of [[P(a, 0.2, hi), 1], [P(a, 0.85, lo), 0], [P(e, 0.85, lo), 0], [P(a, 0.2, hi), 1], [P(e, 0.85, lo), 0], [P(e, 0.2, hi), 1]]) { pos.push(...q); col.push(C.r * 0.003 * m, C.g * 0.003 * m, C.b * 0.003 * m); } }
  }
  const o = new T.Group(), geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, blending: T.AdditiveBlending })); m.renderOrder = 6;
  o.add(v.build(), b.build(false), m); o.traverse((q) => { q.raycast = () => { /* the pointer goes through */ }; }); return o;
}
