import { T } from "../engine/boot.js";
import { S, cam, nearSolids } from "../engine/three-setup.js";
import { SHOP_PLOT } from "../world/town.js";
import { groundAt } from "../world/land.js";
import { SHOPLIB } from "../shop/shop-lib.js";
import { signLb } from "../world/castle.js";
import { SHOPW, SHOP_X, SHOP_Z } from "../shop/shop-building.js";
import { movers, player } from "../actors/people.js";
import { unfollow } from "../camera/views.js";
import { hk } from "../ui/pointing.js";
import { PLACES, teleport } from "../ui/map.js";
import { PH, floorAt, moveP } from "../actors/physics.js";
import { arrivalEnd } from "../camera/arrival.js";
import { PETS, ROY, SHOPUI, SHOP_AREA, SHOP_B, SHOP_FAM, petFloor, petFollow, shopEnter, shopLeave } from "../shop/shop.js";
import { clk, frame } from "../engine/loop.js";

/* ---------- the shop's scripted checks: #shopcheck, read body[data-shopcheck] (tools/shopcheck.sh) ----------
   front: along the whole front, past both windows, at 1.8 (just outside the porch's posts), 2.4 and 3 m from the wall, there and back. opens: times the door opened; aside: of those,
          with you not in front of the doorway (must be 0); rings: the bell (must be 0: nobody went through)
   door:  from the road through the doorway and back out. rings: [on the way in, on the way out] (1 and 1); opens
   visit: from the south gate to the shop, to each section's standing point, what E does there, the paper that opened, closed, then out by the door.
          room: the place's name once in · each section: what E opened · back: metres between where you stood and where you stand after closing
   areas: every point of the floor (0.25 m) where E is offered: reach (metres to the thing, the largest) · through: points whose way to the
          thing crosses a piece or a pillar (must be 0) · own: is each section's own standing point in its area
   pet:   with a pet out: over the mill hill (a slope), up and down the belvedere's steps, a flight. far: the furthest it was from you, in
          metres, while you walked (it runs 13 a second, you walk 8) · off: frames with its feet more than 0.6 m off the ground it stands on ·
          after: metres from you 3 s after landing
   plot:  trees, rocks and things of the world standing on the shop's plot (must be 0) · folk: the most strollers seen on it during the checks
   label: the place's name against the big coin, from the road and from the path: px between the name's box and the coin's (0 or less: they overlap) */
async function shopCheck() {
  const DT = 1 / 60, real = clk.getDelta, out = {}, P = player.position, W = SHOPW, mid = (W.dz0 + W.dz1) / 2;
  if (typeof arrivalEnd === "function" && S.intro) arrivalEnd();
  frame.noDraw = true; clk.getDelta = () => DT;
  let folk = 0; const plot = (p) => p.x > SHOP_PLOT[0] && p.x < SHOP_PLOT[2] && p.z > SHOP_PLOT[1] && p.z < SHOP_PLOT[3];
  const tick = () => { frame(); let n = 0; for (const m of movers) if (m.o !== player && m.o.parent && plot(m.o.position)) n++; folk = Math.max(folk, n); };
  const put = (x, z, yaw = 0) => { if (SHOPUI.open) shopLeave(); unfollow(); S.keys.clear(); S.tp = null; PH.vy = 0; PH.ground = true; P.set(x, groundAt(x, z), z); P.y = floorAt(x, z, P.y + 0.6); Object.assign(S, { yaw, cy: yaw, pitch: 0.4, cp: 0.4, dist: 27, cd: 27 }); for (let i = 0; i < 60; i++) tick(); };
  const walk = (x, z, each = null, v = 8) => { for (let f = 0; f < 3000; f++) { const dx = x - P.x, dz = z - P.z, l = Math.hypot(dx, dz); if (l < 0.2) return true; const s = Math.min(l, v * DT), bx = P.x, bz = P.z; moveP((dx / l) * s, (dz / l) * s); player.rotation.y = Math.atan2(dx, dz); if (Math.hypot(P.x - bx, P.z - bz) < s * 0.1 && f > 30) return false; tick(); each?.(); } return false; };

  // --- the front
  { const r = (out.front = { opens: 0, aside: 0, rings: 0 }), z0 = SHOP_Z - 0.4, z1 = SHOP_Z + SHOPLIB.SHOP.w + 0.4, wall = SHOP_X - 0.4, half = (W.dz1 - W.dz0) / 2; let was = false; W.rings = 0;
    const each = () => { if (W.want && !was) { r.opens++; if (Math.abs(P.z - mid) > half + 0.5) r.aside++; } was = W.want; };
    r.walked = true; for (const d of [1.8, 2.4, 3]) { put(wall - d, z0); was = W.want; const ok = walk(wall - d, z1, each) && walk(wall - d, z0, each); if (!ok) { r.walked = false; (r.stopped ??= []).push(d + " m: " + P.x.toFixed(1) + "," + P.z.toFixed(1)); } } r.rings = W.rings; }
  // --- through the door
  { const r = (out.door = { rings: [0, 0], opens: 0 }); put(4, mid, Math.PI / 2); W.rings = 0; let was = W.want; const each = () => { if (W.want && !was) r.opens++; was = W.want; };
    walk(SHOP_X + 5, mid, each); r.rings[0] = W.rings; r.room = S.room?.name ?? null; for (let i = 0; i < 60; i++) tick(); walk(4, mid, each); r.rings[1] = W.rings - r.rings[0]; }
  // --- the visit
  { const r = (out.visit = {}); put(0, 206, 0); walk(0, mid + 0.2); walk(SHOP_X + 3.2, mid); r.room = S.room?.name ?? null; r.sign = SHOP_B.name;
    for (const s of W.sec) { walk(SHOP_X + 3.2, mid); walk(SHOP_X + 3.2, s.at[1]); const ok = walk(s.at[0], s.at[1]); for (let i = 0; i < 20; i++) tick();
      const at = [P.x, P.y, P.z], near = SHOPUI.near?.id ?? null; if (SHOPUI.near) shopEnter(SHOPUI.near.id); /* (what the E key does, 89-shop.js: while this runs the loading screen still holds the keys; the real key is pressed by tools/shopkeys.mjs) */ for (let i = 0; i < 40; i++) tick(); const open = SHOPUI.open, title = SHOPUI.el.querySelector("h2")?.textContent ?? null, tiles = SHOPUI.el.querySelectorAll(".tile").length;
      shopLeave(); for (let i = 0; i < 40; i++) tick(); r[s.id] = { reached: ok, prompt: near, opened: open, title, tiles, shut: !SHOPUI.open, back: +Math.hypot(P.x - at[0], P.y - at[1], P.z - at[2]).toFixed(2), seen: player.visible }; }
    walk(SHOP_X + 3.2, mid); walk(4, mid); for (let i = 0; i < 40; i++) tick(); r.out = !S.room; }
  // --- the areas
  { const r = (out.areas = { reach: 0, through: 0, own: {} }), q = SHOP_B.cam.box, F = [...W.furn, ...SHOP_AREA.cols], hard = (x, z, m) => F.find((f) => x > f[0] - m && x < f[2] + m && z > f[1] - m && z < f[3] + m);
    for (let z = q[2]; z < q[5]; z += 0.25) for (let x = q[0]; x < q[3]; x += 0.25) { if (hard(x, z, 0.3)) continue; const s = SHOP_AREA.at(x, z); if (!s) continue; r[s.id] = (r[s.id] ?? 0) + 1;
      const a = SHOP_AREA.areas.find((k) => k.s === s); let best = null, bd = 9; for (const [t] of a.things) { const d = Math.hypot(Math.max(t[0] - x, 0, x - t[2]), Math.max(t[1] - z, 0, z - t[3])); if (d < bd) { bd = d; best = t; } }
      r.reach = Math.max(r.reach, +bd.toFixed(2)); const nx = Math.min(best[2], Math.max(best[0], x)), nz = Math.min(best[3], Math.max(best[1], z)); let thr = true; /* through unless one of its things is reached freely */
      for (const [t] of a.things) { const tx = Math.min(t[2], Math.max(t[0], x)), tz = Math.min(t[3], Math.max(t[1], z)), n = Math.ceil(Math.hypot(tx - x, tz - z) / 0.05); let free = true; for (let i = 1; i < n; i++) { const h = hard(x + ((tx - x) * i) / n, z + ((tz - z) * i) / n, 0); if (h && h !== t) { free = false; break; } } if (free) { thr = false; break; } } if (thr) r.through++; }
    for (const s of W.sec) r.own[s.id] = SHOP_AREA.at(s.at[0], s.at[1]) === s; }
  // --- the pet
  if (SHOP_FAM.length) { const r = (out.pet = {}), id = "renard"; if (!ROY.owns("pet", id)) ROY.st.own.pet.push(id); petFollow(id);
    const run = (name, pts) => { let far = 0, off = 0, n = 0; put(pts[0][0], pts[0][1]); const a = PETS.mate; for (let i = 0; i < 90; i++) tick(); const each = () => { n++; far = Math.max(far, Math.hypot(a.x - P.x, a.z - P.z)); if (Math.abs(a.y - petFloor(a.x, a.z, a.y + 0.6)) > 0.6) off++; }; let ok = true; for (const p of pts.slice(1)) ok = walk(p[0], p[1], each) && ok; r[name] = { m: Math.round(n * 8 * DT), far: +far.toFixed(1), off, climbed: +(P.y - groundAt(pts[0][0], pts[0][1])).toFixed(1), walked: ok }; };
    run("slope", [[-88, 84], [-90, 70], [-102, 60], [-105, 34]]); run("steps", [[42, -186.5], [14, -186.5], [40, -186.5]]);
    put(0, 150); const to = PLACES[1][1]; teleport(to); let f = 0; for (; f < 60 * 60 && (S.tp || f < 30); f++) tick(); for (let i = 0; i < 180; i++) tick();
    r.flight = { s: +(f * DT).toFixed(1), landed: +Math.hypot(P.x - to.x, P.z - to.z).toFixed(1), after: +Math.hypot(PETS.mate.x - P.x, PETS.mate.z - P.z).toFixed(1) }; petFollow(null); }
  // --- the plot
  { const q = SHOP_PLOT, mine = new Set(); let n = 0; for (let x = q[0]; x <= q[2]; x += 2) for (let z = q[1]; z <= q[3]; z += 2) for (const s of nearSolids(x, z)) if (!mine.has(s) && s[0] > q[0] && s[3] < q[2] && s[2] > q[1] && s[5] < q[3] && !(s[0] >= SHOP_B.x0 - 1.7 && s[3] <= SHOP_B.x0 + SHOP_B.w + 0.01 && s[2] >= SHOP_B.z0 - 0.01 && s[5] <= SHOP_B.z0 + SHOP_B.d + 0.01)) { mine.add(s); n++; } out.plot = { things: n, folk }; }
  // --- the name and the coin
  { const r = (out.label = {}), cx = SHOP_X - 0.45, coin = [[cx, 5.28, mid - 1.1], [cx, 7.34, mid + 1.1]], v = new T.Vector3(); frame.noDraw = false;
    for (const [name, x, z, yaw] of [["road", 0, mid + 6, 0.5], ["path", 6, mid, Math.PI / 2 + Math.PI], ["path, near", 9, mid, Math.PI / 2 + Math.PI]]) { put(x, z, yaw); frame();
      const px = coin.map((c) => { v.set(...c).project(cam); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight]; }), bx = [Math.min(px[0][0], px[1][0]), Math.min(px[0][1], px[1][1]), Math.max(px[0][0], px[1][0]), Math.max(px[0][1], px[1][1])];
      const e = signLb.el, b = e.getBoundingClientRect(), shown = S.sign === SHOP_B && e.style.display !== "none" && b.width > 0; r[name] = !shown ? "no name shown" : Math.round(Math.max(bx[0] - b.right, b.left - bx[2], bx[1] - b.bottom, b.top - bx[3])); } }
  clk.getDelta = real; frame.noDraw = false; put(0, 190, 0); document.body.dataset.shopcheck = JSON.stringify(out);
}

export async function init() {
if (hk("shopcheck")) await shopCheck();
}
