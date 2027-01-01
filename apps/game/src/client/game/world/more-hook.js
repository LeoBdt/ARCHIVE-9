// What the trials add to the land. All empty: the land is as it was, and nobody pays more than a test.
//   look(dt): a place that points the camera somewhere itself, once it is set (the observatory: up at the sky)
//   lands: the places made only to explore (outings.js), any number of them, each { box: [x0, z0, x1, z1] it holds in,
//     carve(): its share of the mountains · flat: [[x0, z0, x1, z1]] laid level with the town · taken(x, z): was rock, nothing wild is sown there ·
//     felled(x, z): what is sown there is thrown away · under(p): the sound of your steps · tick(dt): once a frame, after your own move · line(): what the bottom line offers ·
//     ground(x, z, y): where your feet stop, when it is not the land (water that carries you), or null · hears(p): the place whose ambience is heard there }
//   deep: the places without a sky that the look has to know, by the name of their light: [the mist's colour, metres it is thick, where it lies] (look/rooms.js)
export const MORE = { look: null, lands: [], deep: {} };
const holds = (l, x, z) => x > l.box[0] && x < l.box[2] && z > l.box[1] && z < l.box[3];
// does one of them answer yes at (x, z)
export const landSays = (what, x, z) => MORE.lands.some((l) => l[what] && holds(l, x, z) && l[what](x, z));
export const landUnder = (p) => { for (const l of MORE.lands) if (l.under && holds(l, p.x, p.z)) { const s = l.under(p); if (s) return s; } return null; };
export const landTick = (dt) => { for (const l of MORE.lands) l.tick?.(dt); };
export const landLine = () => { for (const l of MORE.lands) { const s = l.line?.(); if (s) return s; } return null; };
export const landGround = (x, z, y) => { for (const l of MORE.lands) if (l.ground && holds(l, x, z)) { const g = l.ground(x, z, y); if (g !== null) return g; } return null; };
export const landHears = (p) => { for (const l of MORE.lands) if (l.hears && holds(l, p.x, p.z)) { const s = l.hears(p); if (s) return s; } return null; };
