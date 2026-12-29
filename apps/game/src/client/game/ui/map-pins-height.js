import { RL, reliefAt } from "../world/relief.js";
import { PLACES } from "./map.js";



export function init() {
/* ---------- relief: the map's pins outdoors stand on the ground (24-relief.js); a pin with a building is that building's door, on flat ground ---------- */
if (RL.g) for (const p of PLACES) if (!p[2] && Math.abs(p[1].y) < 0.3) p[1].y += reliefAt(p[1].x, p[1].z);
}
