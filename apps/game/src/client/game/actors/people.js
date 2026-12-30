import { $, REDUCED, V } from "../engine/boot.js";
import { BOTS } from "../data/server-data.js";
import { S, Vox, add, dispose, dyn, simT } from "../engine/three-setup.js";
import { label, tmp } from "../engine/labels.js";
import { wearPerson } from "./wear-skins.js";
import { wearHip } from "./wear-player.js";
import { SEAT_PITCH, TALK_MIN, buildings, drawBoard, parisHour } from "../world/buildings.js";
import { A9 } from "../world/castle.js";
import { dressVillager, figureOf, walkers, wrote } from "./villagers.js";
import { walk } from "../data/flows.js";

/* ---------- people ---------- */
export const movers = new Set(), timers = [];
export const after = (s, fn) => timers.push({ t: simT + s, fn });
export function person(name, shirt) {
  return wearPerson(name, shirt); // everyone wears a wardrobe skin: 32-wear-3-skins.js
   // a finer grain on him: 31-zz-grain.js
}
export function stride(p, ph, amt) { const L = p.userData.limbs; if (!L) return; const a = Math.sin(ph) * 0.8 * amt; L[0].rotation.x = a; L[1].rotation.x = -a; L[2].rotation.x = -a * 0.9; L[3].rotation.x = a * 0.9; }
// the people of a salon: its guests sit at its table (who wrote there under 5 min ago, 52-villagers.js; those without a stool stand behind).
// seatSalon(b) can be called again whenever `here` changes (prod: on each refresh of /api/royaume): it takes everyone out and seats them anew
export const villagers = [], MUG = ["#b3202f", "#1d4f7a", "#1f6a45", "#7a5400"];
// the seat of someone in a salon: his for as long as he is there. A newcomer takes the free one furthest from the others; none left: he stands behind
export function salonSeat(b, n) {
  const T_ = (b.taken ??= new Map()); if (T_.has(n)) return T_.get(n) % b.seats.length; const used = new Set(T_.values()), len = b.seats.length;
  let best = -1, gap = -1; for (let i = 0; i < len; i++) { if (used.has(i)) continue; const g = Math.min(99, ...[...used].map((u) => b.seats[u % len].p.distanceTo(b.seats[i].p))); if (g > gap) { gap = g; best = i; } }
  if (best < 0) { best = len; while (used.has(best)) best++; } T_.set(n, best); return best % len;
}
export function seatSalon(b) {
  const c = b.c;
  for (const p of b.folk ?? []) { dispose(p); villagers.splice(villagers.indexOf(p), 1); if (p.userData.q) dyn.splice(dyn.indexOf(p.userData.q), 1); }
  dispose(b.mugs); b.folk = [];
  // guests: the members whose place is this salon (52-villagers.js: each member once, at the salon he wrote in last)
  const here = b.guests ?? c.here, mugs = new Vox(), talk = here.filter((n) => c.ago[n] < TALK_MIN), around = here.filter((n) => c.ago[n] >= TALK_MIN), seats = b.seats;
  const put = (n, pos, to, sit) => {
    const p = person(n), L = p.userData.limbs; p.position.copy(pos); p.lookAt(to.x, pos.y, to.z);
    // seated: hips on the stool, legs under the table (a bot has no legs: it stands)
    if (sit && L) { p.position.y = -0.2 + wearHip(p); L[0].rotation.x = L[1].rotation.x = -1.45; L[2].rotation.x = L[3].rotation.x = -0.5; }
    p.userData.home = b; p.userData.inside = sit !== null; add(p); villagers.push(p); b.folk.push(p);
    // in your way like anyone (not the bots, which can be hidden)
    { const q = [pos.x - 0.35, 0, pos.z - 0.3, pos.x + 0.35, 1.9, pos.z + 0.3]; dyn.push(q); p.userData.q = q; }
    return p;
  };
  for (const n of b.taken?.keys() ?? []) if (!here.includes(n) && walkers.get(n)?.userData.inb !== b) b.taken.delete(n);
  talk.forEach((n, j) => {
    // spread over the seats; more talkers than seats: the rest stand behind, between two stools
    const k = salonSeat(b, n), s = seats[k], extra = b.taken.get(n) >= seats.length;
    const pos = extra ? s.p.clone().add(tmp.subVectors(s.p, s.to).setLength(SEAT_PITCH)) : s.p;
    put(n, pos, s.to, s.sit && !extra);
    if (s.mug && !extra && !BOTS.has(n)) mugs.box(s.mug.x - 0.11, s.mug.y, s.mug.z - 0.11, 0.22, 0.26, 0.22, MUG[j % 4]).box(s.mug.x - 0.07, s.mug.y + 0.26, s.mug.z - 0.07, 0.14, 0.03, 0.14, "#e9e4d6");
  });
  around.forEach((n, j) => put(n, V(b.door.x + 2.6 + j * 1.4, 0, b.door.z + b.out.z * 0.8), V(b.road.x + 2.6 + j * 1.4, 0, b.road.z), null));
  b.mugs = add(mugs.build());
  b.folk.forEach(dressVillager);
}
// the first seating is done by 52-villagers.js, once it knows where each member is
// someone writes: a speech bubble pops over their head, and the letter leaves from them towards the door (its flap lets it out).
// Returns the first points of the letter's way: [over the writer's head, just inside the door]
let BUBBLE;
function bubble(p) { if (!REDUCED) { p.userData.bubble?.removeFromParent(); const g = BUBBLE.build(false); g.position.set(0, 2.25 - p.position.y, 0); p.add(g); p.userData.bubble = g; after(1.6, () => { if (p.userData.bubble === g) { dispose(g); p.userData.bubble = null; } }); } }
export function said(b, who) {
  wrote(b, who);
  const p = b.folk?.find((x) => x.userData.name === who && x.visible), inDoor = b.door.clone().addScaledVector(b.out, -2.4).setY(0.8);
  // he is out: his bubble pops where he walks, the letter leaves from him if he is at the door, else from the house
  if (!p) { const w = figureOf(who); if (w?.visible) { bubble(w); if (w.position.distanceTo(b.door) < 4) return [w.position.clone().setY(1.9)]; } return [b.mid.clone().setY(1.2), inDoor]; }
  bubble(p);
  const head = p.position.clone().setY(1.9);
  // someone by the door outside: the letter leaves straight from them
  return p.userData.inside ? [head, inDoor] : [head];
}
export let player;
// other visitors of the site, seen live (prototype: two of them walk a loop; prod: positions relayed by WebSocket)
export let visitors;
// those who walk around are in your way too
export let bodies;

export function init() {
// the first seating is done by 52-villagers.js, once it knows where each member is
// someone writes: a speech bubble pops over their head, and the letter leaves from them towards the door (its flap lets it out).
// Returns the first points of the letter's way: [over the writer's head, just inside the door]
BUBBLE = (() => { const v = new Vox(); v.box(-0.45, 0, -0.06, 0.9, 0.6, 0.12, "#f3f0e7", true).box(-0.12, -0.18, -0.06, 0.2, 0.18, 0.12, "#f3f0e7", true); for (const x of [-0.28, -0.06, 0.16]) v.box(x, 0.24, 0.06, 0.12, 0.12, 0.02, "#16161c", true); return v; })();
// the charts follow the clock, the last hour and the Bots button
(function watchBoards() { for (const b of buildings) if (b.board && b.board.key !== `${parisHour()}${S.bots}${b.c.hp}${b.c.hb}`) drawBoard(b); after(1, watchBoards); })();
player = person("toi", "#ff4757"); player.position.set(0, 0, 63); player.rotation.y = Math.PI; add(player);
// other visitors of the site, seen live (prototype: two of them walk a loop; prod: positions relayed by WebSocket)
visitors = [
  { name: "Zoé", shirt: "#4aa3ff", legs: [[[V(2, 0, 50), V(2, 0, 40), V(10, 0, 30), V(22, 0, 28), V(30, 0, 28), V(31, 0, 31)], 6], [[V(27, 0, 28), V(18, 0, 26), V(8, 0, 16), V(5, 0, 2), V(1.6, 0, -11), V(1.6, 0, -20), V(3.4, 0, -27)], 8], [[V(1.6, 0, -18), V(1.6, 0, -11), V(5, 0, 4), V(4, 0, 30), V(2, 0, 44), V(6, 0, 62)], 3]] },
  { name: "Tom", shirt: "#3ddc84", legs: [[[V(-30, 0, 86), V(-2, 0, 86), V(-2, 0, 60), V(-1.6, 0, 44), V(-12, 0, 28), V(-30, 0, 28), V(-38, 0, 28), V(-41, 0, 29.5)], 7], [[V(-36, 0, 28), V(-20, 0, 27), V(-16.5, 0, 2), V(-24, 0, 0), V(-30, 0, 0), V(-34, 0, 2)], 7], [[V(-27, 0, 0), V(-4, 0, 1), V(-1.6, 0, 44), V(-2, 0, 60), V(-2, 0, 86), V(-50, 0, 86), V(-50, 0, 83.4)], 5]] },
].map((v, i) => { const p = person(v.name, v.shirt); p.position.copy(i ? V(-50, 0, 83.4) : V(6, 0, 62)); add(p); const l = label(v.name, null, "who", () => !S.st, 45); l.obj = p; l.dy = 2.5; let k = 0; const go = () => { const [pts, wait] = v.legs[k]; k = (k + 1) % v.legs.length; walk(p, pts.map((q) => q.clone()), 5.5, () => after(wait, go)); }; after(1 + i * 2, go); return p; });
{ const n = visitors.length + 1; $("#heren").textContent = n; $("#here").textContent = n > 1 ? "visiteurs" : "visiteur"; }
// those who walk around are in your way too
bodies = [A9[2], A9[3], ...visitors].map((o) => { const q = [0, 0, 0, 0, 0, 0]; dyn.push(q); return [o, q]; });
}
