import { camVolume } from "./camera.js";



export function init() {
/* ---------- the camera's regimes on the two climbs (45-climbs.js; the contract is at the top of 86-camera.js) ---------- */
// the lookout has a roof at 16.2: the camera looks in under it from the side. Your chest is at 14.1, the roof's far edge 9.2 away, CAM_GAP under it: atan(1.5 / 9.8)
camVolume({ name: "lookout", in: (p) => p.y > 12.3 && p.x > 47.6 && p.x < 56.4 && p.z > 43.6 && p.z < 52.4, dist: 9, pitch: [0.05, 0.16] });
// the passage through the gatehouse is 2.5 high and 5 long: the camera stays behind you, under its lintel
camVolume({ name: "crier-passage", in: (p) => p.y > 5.2 && p.y < 8 && p.x > 2.2 && p.x < 4 && p.z > 44.8 && p.z < 50.1, dist: 5, pitch: [0.08, 0.16] });
}
