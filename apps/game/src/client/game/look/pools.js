import * as T from "three";
import { SHOP_LAMP } from "../shop/shop-lamps.js";
import { SHOPW } from "../shop/shop-building.js";

// the materials of the shop's pools of light (shop/shop-pools.js): brought to the look's own light (wear.js)
export const POOLS = new Set();
export function initPools() {
  POOLS.add(SHOP_LAMP.mat);
  SHOPW.shop.g.traverse((o) => { if (o.isMesh && o.material.blending === T.CustomBlending) POOLS.add(o.material); });
}
