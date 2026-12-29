import { cam } from "../engine/three-setup.js";
import { bodies, player } from "../actors/people.js";
import { camGliding } from "../camera/glide.js";

/* ---------- who a door opens for: someone in front of its doorway, about to go through; not someone standing by a window (90-loop.js) ----------
   In front: no further aside than the doorway and half a body (DOOR_SIDE). About to: at arm's length (DOOR_NEAR), or there within DOOR_LEAD seconds at the
   pace you come at, the time a leaf takes to clear the way (15 m/s at a run: 4 m). Once open it stays so until you are DOOR_KEEP further.
   A door is heard from both sides of its wall: `thru` on the place of its sound (20-sound.js), never muffled as a noise of the room. */
const DOOR_NEAR = 1.5, DOOR_LEAD = 0.18, DOOR_KEEP = 0.7, DOOR_SIDE = 0.35, DOOR_CAM = 14; // DOOR_CAM: a room's length, the furthest the camera is when it starts for the door
export function doorFor(b, L, dt) {
  const o = b.out, P = player.position, far = (p) => Math.abs((p.x - L.mid.x) * o.x + (p.z - L.mid.z) * o.z), keep = L.open ? DOOR_KEEP : 0;
  const front = (p) => Math.abs((p.x - L.mid.x) * o.z - (p.z - L.mid.z) * o.x) < L.DW / 2 + DOOR_SIDE + (L.open ? 0.3 : 0) && Math.abs(p.y - b.door.y) < L.DH;
  const d = far(P), pace = L.was === undefined || dt <= 0 ? 0 : Math.min(15, Math.max(0, (L.was - d) / dt)); L.was = d;
  if (front(P) && d < DOOR_NEAR + pace * DOOR_LEAD + keep) return P;
  // the camera follows you through: the door waits for it too (it closed on it). side: how far out of the wall, inside below 0
  const side = (p) => (p.x - L.mid.x) * o.x + (p.z - L.mid.z) * o.z, c = cam.position;
  if (L.open && camGliding() && Math.abs(side(c)) < DOOR_CAM && (side(c) * side(P) < 0 || Math.abs(side(c)) < L.DW / 2 + DOOR_KEEP)) return P;
  for (const [q] of bodies) if (q !== player && front(q.position) && far(q.position) < DOOR_NEAR + 0.5 + keep) return q.position;
  return null;
}
