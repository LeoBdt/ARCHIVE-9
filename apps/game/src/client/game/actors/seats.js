import { V, pick } from "../engine/boot.js";
import { S, nearSolids } from "../engine/three-setup.js";
import { SEATS } from "./seats-list.js";
import { snd } from "../sound/sound.js";
import { groundAt } from "../world/land.js";
import { wearHip } from "./wear-player.js";
import { SEAT_PITCH } from "../world/buildings.js";
import { player, stride } from "./people.js";
import { roadOf } from "./villagers.js";
import { PH, blocked, floorAt, hitsBody } from "./physics.js";
import { html } from "../../ui/html.ts";
import { hereKey } from "../ui/info-sheet.js";

/* ---------- sitting: every bench of the world (SEATS, 11-seats.js), for you and for the villagers ---------- */
// A bench is one record of SEATS: x, z the middle of its seat, y the top of the seat, yaw where you look once seated (0 = south, +z), w its length.
// It holds one person every SEAT_PITCH (0.9: a person is 0.7 wide, elbows out). A place taken is taken, by you or by a villager.
// prod: the relay sends { x, y, z, yaw } many times a second; it must also carry `seat` (the bench's index and the place on it, or null), so that the
// others see you seated and the server refuses a place already taken (the first who asked has it). Villagers are each browser's own: they give way.
let PLACES_ON = null;
export const SIT = { q: null, held: false }, SEAT_REACH = 1.3, SEAT_HIP = 0.58; // from the seat's top down to the figure's feet once its thighs lie on it
export function seatPlaces() {
  if (PLACES_ON && PLACES_ON.n === SEATS.length) return PLACES_ON;
  const old = PLACES_ON ?? []; PLACES_ON = SEATS.flatMap((s, bench) => {
    const n = Math.max(1, Math.floor((s.w + 0.2) / SEAT_PITCH)), step = Math.min(SEAT_PITCH, s.w / n), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    // `out`: where you stand up, a step before the bench
    return Array.from({ length: n }, (_, i) => old.find((q) => q.bench === bench && q.i === i) ?? (() => { const a = (i - (n - 1) / 2) * step, x = s.x + fz * a, z = s.z - fx * a; return { bench, i, x, z, y: s.y, yaw: s.yaw, out: V(x + fx * 0.85, 0, z + fz * 0.85), who: null, road: undefined }; })());
  }); PLACES_ON.n = SEATS.length; return PLACES_ON;
}
export function sitPose(p, q) { p.position.set(q.x, q.y - SEAT_HIP + wearHip(p), q.z); p.rotation.y = q.yaw; const L = p.userData.limbs; if (L) { L[0].rotation.x = L[1].rotation.x = -1.45; L[2].rotation.x = L[3].rotation.x = -0.5; } }
// the free place at arm's length of you, or null
export function seatNear() {
  if (S.st || S.follow || S.tp || S.intro || SIT.q || !PH.ground) return null; let best = null, bd = SEAT_REACH; const p = player.position;
  for (const q of seatPlaces()) { if (q.who || Math.abs(p.y - (q.y - 0.5)) > 0.9) continue; const d = Math.min(Math.hypot(q.x - p.x, q.z - p.z), Math.hypot(q.out.x - p.x, q.out.z - p.z)); if (d < bd) { bd = d; best = q; } }
  return best;
}
export function sitDown(q) { SIT.q = q; q.who = player; SIT.held = true; PH.vy = 0; PH.ground = true; sitPose(player, q); snd("cloth1", null, 0.3); }
export function standUp() {
  const q = SIT.q; if (!q) return; SIT.q = null; q.who = null; stride(player, 0, 0);
  // in front of the bench; if someone stands there, on either side; else on the bench itself
  const y = groundAt(q.out.x, q.out.z, q.y - 0.5), fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), at = [[0, 0], [fz * 0.8, -fx * 0.8], [-fz * 0.8, fx * 0.8]].map(([a, b]) => [q.out.x + a, q.out.z + b]).find(([x, z]) => !blocked(x, z, floorAt(x, z, y + 0.36)));
  if (at) player.position.set(at[0], floorAt(at[0], at[1], y + 0.36), at[1]); else player.position.y = q.y;
}
// called by the loop before your walk: true while you are seated. The key you came with must be let go first: only a new press gets you up
export function seatTick(moving) {
  const q = SIT.q; if (!q) return false;
  if (Math.hypot(player.position.x - q.x, player.position.z - q.z) > 0.1) { SIT.q = null; q.who = null; stride(player, 0, 0); return false; } // taken elsewhere (the map, a door)
  if (!moving) SIT.held = false; else if (!SIT.held) { standUp(); return false; }
  sitPose(player, q); return true;
}
export const seatLine = () => (SIT.q ? html`<kbd>ZQSD</kbd> se lever <kbd>Glisser</kbd> tourner` : seatNear() ? hereKey("E", "s'asseoir") : null);

/* --- the villagers --- */
export function villagerSit(p, q) { q.who = p; p.userData.seatTo = null; p.userData.seat = q; sitPose(p, q); }
export function seatFree(p) { for (const k of ["seat", "seatTo"]) { const q = p.userData[k]; if (q?.who === p) q.who = null; p.userData[k] = null; } }
// a bench a stroller can reach: straight from a road to its front without a wall in the way (worked out once per place), the nearest of three drawn at random
export function freeBench(p) {
  const free = seatPlaces().filter((q) => { if (q.road === undefined) q.road = benchRoad(q); return q.road !== null && !q.who; }); if (!free.length) return null;
  return Array.from({ length: 3 }, () => pick(free, Math.random)).sort((a, b) => a.out.distanceTo(p.position) - b.out.distanceTo(p.position))[0];
}
// (from the nearest road, else from the main one: a bench that turns its back on the nearest is reached from its side)
export const benchRoad = (q) => benchFrom(q, roadOf(q.out)) ?? benchFrom(q, "v");
function benchFrom(q, r) {
  const a = r === "v" ? V(0, 0, q.out.z) : V(q.out.x, 0, r), n = Math.ceil(a.distanceTo(q.out) / 0.3); if (n > 100) return null;
  for (let i = 0; i <= n; i++) { const x = a.x + ((q.out.x - a.x) * i) / n, z = a.z + ((q.out.z - a.z) * i) / n; if (nearSolids(x, z).some((s) => hitsBody(s, x, z, 0)) || Math.abs(groundAt(x, z)) > 0.4) return null; }
  return r;
}
