import { ARRIVE, passDraw, setGate } from "../camera/arrival.js";
import { player } from "../actors/people.js";

/* ---------- the south gate, for someone who walks up to it: open while you are near and outside, shut again once you are well in ---------- */
const GATE_Z = 214;
export const DOOR = { want: 0, k: 0 };
export function door(dt) {
  const z = player.position.z, was = DOOR.k; if (z > GATE_Z && z < 240) DOOR.want = 1; else if (z < 192) DOOR.want = 0;
  DOOR.k = Math.min(1, Math.max(0, DOOR.k + (DOOR.want ? dt / 1.9 : -dt / 1.4))); if (was !== DOOR.k) doorAt(DOOR.k);
}
export function doorAt(k) { DOOR.k = k; ARRIVE.port = Math.min(1, k * 1.6); setGate(Math.max(0, (k * 1.6 - 0.6))); passDraw(); }
