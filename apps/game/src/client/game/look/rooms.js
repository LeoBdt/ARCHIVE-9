import * as T from "three";
import { hash } from "../engine/boot.js";
import { S } from "../engine/three-setup.js";
import { L_ } from "../world/lights.js";
import { channelColours, channelPattern } from "./channel-colours.js";
import { SURF_ROOM } from "../engine/surfaces.js";
import { player } from "../actors/people.js";
import { CRYPT, underCrypt } from "../world/land.js";
import { MORE } from "../world/more-hook.js";
import { SEW } from "../world/sewers-hook.js";
import { U } from "./state.js";

/* ---------- the inside of the channels' houses: each in its own colours ----------
   They all come from one plan: same boards, same plaster, same table. Nothing is added to them; the look PAINTS them, with the channel's own two
   colours (channel-colours.js): the plaster under shoulder height, a pattern along its top edge, a rug on the boards. Only the room you stand in is
   painted: it is the only one you see. The rug sends its colour back on the walls and on whoever stands there. */
const known = new WeakMap(), C = new T.Color();
const coloursOf = (b) => { let c = known.get(b); if (!c || c.cells !== b.emblem.cells) known.set(b, (c = { cells: b.emblem.cells, two: channelColours(b.emblem.cells.list, b.roofC), kind: channelPattern(hash(b.c.id) >>> 5) })); return c; }; // (a channel renamed gets another emblem)
const isHouse = (b) => b?.kind === "salon" && !b.airy && b.emblem;
export function roomFrame() {
  const b = S.st?.b ?? S.room, own = isHouse(b); U.lkRmK.value = own ? 1 : 0; if (!own) return;
  const c = coloursOf(b); U.lkRm.value.set(b.x0 + 1, b.z0 + 1, b.x0 + b.w - 1, b.z0 + b.d - 1); U.lkRmA.value.set(c.two[0]); U.lkRmB.value.set(c.two[1]); U.lkRmK.value = 1 + c.kind;
  C.copy(U.lkRmA.value).multiplyScalar(0.55); U.lkBounce.value.add(C);
}
// the places without a sky: their lamps burn at every hour, and a mist of their own colour lies on the ground. [colour, metres it is thick, where it lies]
const DEEP = { crypt: [[0.05, 0.13, 0.42], 0.9, -5], cave: [[0.03, 0.2, 0.3], 0.8, 0], sewers: [[0.09, 0.14, 0.01], 0.7, -2.75], cellar: [[0.10, 0.07, 0.04], 0.5, -7.2], garden: [[0.03, 0.12, 0.16], 0.5, 0], puits: [[0.03, 0.10, 0.16], 0.6, -12] };
export const deepHere = () => (player.position.y < CRYPT.top && underCrypt(player.position.x, player.position.z) ? DEEP.crypt : SEW.below ? SEW.mist : DEEP[L_.place] ?? MORE.deep[L_.place] ?? null);

// what is painted on the inner walls and on the floor. q: the place on the texels' grid; f: the same on the face
export const room = () => `uniform vec4 lkRm; uniform vec3 lkRmA, lkRmB; uniform float lkRmK;
float lkMotif(vec2 q, float k) { vec2 m = mod(q, 16.0) - 7.5, a = abs(m); // on sixteen texels, a metre
  if (k < 0.5) return step(a.x + a.y, 6.0) * step(2.5, a.x + a.y);
  if (k < 1.5) return step(abs(mod(q.y + a.x, 8.0) - 4.0), 1.2);
  if (k < 2.5) return step(min(a.x, a.y), 1.0) * step(max(a.x, a.y), 5.0);
  if (k < 3.5) return mod(floor(q.x / 4.0) + floor(q.y / 4.0), 2.0);
  if (k < 4.5) return step(a.x * a.y, 3.5) * step(max(a.x, a.y), 6.0);
  if (k < 5.5) return step(a.x, 2.0) * step(a.y, 6.0);
  if (k < 6.5) return step(abs(max(a.x, a.y) - 4.0), 1.0) + step(max(a.x, a.y), 1.0);
  return step(abs(m.y - 3.0 * sin(q.x * 0.3927)), 1.6); }
void lkRoom(inout vec3 c, vec3 p, vec3 n, int l) { if (lkRmK < 0.5 || p.y > 4.5 || p.y < -0.5) return; float k = lkRmK - 1.0; vec2 a = p.xz - lkRm.xy, b = lkRm.zw - p.xz; if (min(min(a.x, a.y), min(b.x, b.y)) < -0.15) return; vec3 light = vec3(0.86, 0.80, 0.68);
  if (n.y > 0.5) { if (p.y > 0.2) return; // the rug: its fringe, a border with the pattern, a field, and the pattern large in the middle
    vec2 q = floor(p.xz * 16.0), lo = floor(lkRm.xy * 16.0) + 44.0, hi = floor(lkRm.zw * 16.0) - 44.0, e = min(q - lo, hi - q); float d = min(e.x, e.y); if (e.y < 0.0 || e.x < -4.0) return;
    float w = 0.90 + 0.10 * mod(q.x + q.y, 2.0) + (lkH(q) - 0.5) * 0.10; if (e.x < 0.0) { if (mod(q.y, 3.0) < 1.0) return; c = light * 0.8 * w; return; }
    vec2 h = abs(q - floor((lo + hi) * 0.5)); float mid = (h.x + h.y); vec3 v = d < 2.0 ? light : d < 5.0 ? lkRmA * 0.55 : d < 17.0 ? mix(lkRmB, lkRmA * 0.75, lkMotif(q - lo - vec2(3.0), k)) : d < 19.0 ? light : lkRmA;
    if (d >= 19.0) { if (mid < 27.0) v = mid > 24.5 ? light : mix(lkRmA * 0.6, lkRmB, lkMotif(floor((q - floor((lo + hi) * 0.5)) * 0.5) + 8.0, k)); else if (lkMotif(q, k) > 0.5) v = lkRmA * 1.22; }
    c = v * w; return; }
  if (l < ${SURF_ROOM} || abs(n.y) > 0.5 || p.y > 2.32 || p.y < 1.28) return; float x = abs(n.x) > 0.5 ? p.z : p.x; vec2 q = floor(vec2(x, p.y) * 16.0); // the painted foot of the walls, worn where the plaster is
  float g = dot(c, vec3(0.3, 0.6, 0.1)) * 1.45, wear = step(0.80, lkN(q * 0.09) * 0.75 + lkH(q) * 0.3); vec3 v = q.y > 35.0 ? lkRmA * 0.6 : q.y > 26.0 ? (q.y > 34.0 || q.y < 28.0 ? light : mix(lkRmA, lkRmB, lkMotif(vec2(q.x * 2.0, (q.y - 28.0) * 2.0 + 1.0), k))) : lkRmA * (mod(q.x, 16.0) < 1.0 ? 0.72 : 1.0);
  c = mix(v * clamp(g, 0.55, 1.15), c, wear * 0.7); }
`;
