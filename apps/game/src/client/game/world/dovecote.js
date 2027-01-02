import { V } from "../engine/boot.js";
import { add, h2, simT, solid, stone } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { caller } from "../sound/animals.js";
import { reliefAt } from "./relief.js";
import { KEEP, deco, flora } from "./land.js";
import { SECRETS, critters, far } from "./surroundings.js";
import { flapWings, fly } from "../data/flows.js";
import { PLACES } from "../ui/map.js";
import { mkBird } from "./built-details.js";

/* ---------- the forgotten dovecote: the bird that carries you from the map lives here until someone finds it ---------- */
// In the rust woods, 50 m from any trail: nothing on the way leads to it. Built before scatter(), so the trees keep off and close round it.
// Finding it is a secret like the others (SECRETS, kept in a9-progress); it opens the map's journeys (birdFound, 80-map.js).
export const DOVE = { x: 152, z: 34 };

export function init() {
{
  const { x, z } = DOVE, st = "#8d8d98", roof = ["#75232b", "#8a2a33"];
  stone(deco, x - 2.2, 0, z - 2.2, 4.4, 5, 4.4, st, 9); solid(x - 2.2, 0, z - 2.2, 4.4, 8, 4.4); KEEP.push([x - 7, z - 5, x + 5, z + 5]);
  far.box(x - 2.5, 5, z - 2.5, 5, 0.3, 5, "#5a3a1e"); for (let i = 0; i < 4; i++) far.box(x - 2.4 + i * 0.6, 5.3 + i * 0.6, z - 2.4 + i * 0.6, 4.8 - i * 1.2, 0.6, 4.8 - i * 1.2, roof[i % 2]);
  // the pigeonholes, on the four sides, and the ledge where the birds land
  for (const y of [2.5, 3.3, 4.1]) for (let k = 0; k < 4; k++) { const u = -1.6 + k * 0.9; deco.box(x - 2.23, y, z + u, 0.06, 0.45, 0.5, "#16161c").box(x + 2.17, y, z + u, 0.06, 0.45, 0.5, "#16161c").box(x + u, y, z - 2.23, 0.5, 0.45, 0.06, "#16161c").box(x + u, y, z + 2.17, 0.5, 0.45, 0.06, "#16161c"); }
  deco.box(x - 2.8, 2.2, z - 2, 0.6, 0.12, 4, "#6b4527").box(x - 2.24, 0, z - 0.55, 0.08, 1.7, 1.1, "#4a2f18").box(x - 2.3, 0.8, z + 0.3, 0.08, 0.14, 0.14, "#d9b84a");
  // what the years left: fallen stones, ivy, seed on the ground
  for (const [a, b, s] of [[-3.8, 2.4, 0.7], [-3.1, 3, 0.45], [2.9, -2.6, 0.6]]) deco.box(x + a, 0, z + b, s, s * 0.7, s, "#7d7d8c");
  for (const [b, h] of [[-2.1, 2.1], [-1.6, 1.3], [1.6, 1.7]]) flora.box(x - 2.32, 0, z + b, 0.12, h, 0.4, "#3f6e36");
  for (let k = 0; k < 14; k++) flora.top(x - 3 - h2(k, 5) * 1.8, 0.03, z - 1.4 + h2(k, 9) * 2.8, 0.12, 0.12, "#f5d76e");
  const s = { name: "Le pigeonnier oublié", at: V(x - 3.2, 0, z), r: 5, found: false, hint: "Loin des sentiers, dans les bois roux de l'est, là où ça roucoule",
    text: () => `Le pigeon connaît ${PLACES.length} adresses du Royaume : un clic sur la carte, et il vous y porte.` };
  SECRETS.push(s); DOVE.secret = s;
  // he waits on the ledge; found, he takes off (from then on he comes when you call him from the map); forgotten, he is back
  const bird = mkBird(), home = V(x - 2.5, 2.32 + reliefAt(x, z), z); bird.userData.kind = "pigeon"; add(bird); let gone = null;
  const sit = () => { bird.position.copy(home); bird.rotation.set(0, -Math.PI / 2, 0); };
  caller("dove", home, () => !gone);
  sit(); critters.push({ tick: () => {
    if (gone === null) { gone = s.found; bird.visible = !gone; }
    if (s.found && !gone) { gone = true; snd("cloth2", home, 1); fly(bird, home.clone().add(V(-34, 24, 10)), 4, 8, () => (bird.visible = !gone)); }
    else if (!s.found && gone) { gone = false; bird.visible = true; flapWings(bird, 0); sit(); }
    else if (!gone) bird.children[0].position.y = Math.max(0, Math.sin(simT * 5)) * 0.04;
  } });
}
}
