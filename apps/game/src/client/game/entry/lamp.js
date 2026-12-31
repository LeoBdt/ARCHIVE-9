import { T } from "../engine/boot.js";
import { simT } from "../engine/three-setup.js";
import { SRC, lampPick } from "../world/lights.js";

/* ---------- a warm light held up before a face, in the dark of the pass: one of the world's own lamps. at: where the face is; null puts it out ---------- */
let lamp;
export function faceLamp(at) {
  if (!lamp && !at) return;
  if (!lamp) SRC.push((lamp = { p: at.clone(), col: new T.Color("#ffd9a6"), i: 22, d: 9, place: null, on: () => (lamp.k ? 1 : Math.max(0, 1 - (simT - lamp.off) / 1.2)), k: 0, off: -9, b: null, fl: 0.4 }));
  lamp.k = at ? 1 : 0; lamp.off = simT; if (at) { lamp.p.set(at.x + 1.3, 2.5, at.z + 3); lampPick(); }
}
