import { RL, reliefAt } from "./relief.js";
import { lanterns } from "./land.js";
import { SECRETS, sails } from "./surroundings.js";



export function init() {
/* ---------- relief, once everything stands: what is not a box follows the ground too (24-relief.js) ---------- */
if (RL.g) {
  // a lamp's light is a point 2.9 m up its post (the posts on the jetty, the islet and the belvedere stand where the ground is 0 or rock)
  for (const l of lanterns) l.y += reliefAt(l.x, l.z);
  for (const s of SECRETS) if (Math.abs(s.at.y) < 0.3) s.at.y += reliefAt(s.at.x, s.at.z);
  sails.position.y += reliefAt(sails.position.x, sails.position.z - 3.5); // the mill's own pad
}
}
