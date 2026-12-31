// What the trials of the world's edge, the well and the cave add to the land. All null: the land is as it was, and nobody pays more than a test.
//   carve(): more rock, once the pass is carved · ground(x, z, y): a floor under the ground, null where there is none · well: the well's hole [x0, z0, x1, z1], cut through all that is laid flat
//   cave(): more rooms behind the waterfall, once the old one is dug · under(p): what your steps sound like down there (null: as usual)
//   court: what a trial reworks in the castle's court: { yard: [x0, z0, x1, z1] paved for the carriers, build(v, green, edge, GREEN) } (court-more.js)
//   look(dt): a place that points the camera somewhere itself, once it is set (the observatory: up at the sky)
//   lands: the places made only to explore (outings.js), any number of them, each { box: [x0, z0, x1, z1] it holds in,
//     carve(): its share of the mountains · flat: [[x0, z0, x1, z1]] laid level with the town · taken(x, z): was rock, nothing wild is sown there ·
//     felled(x, z): what is sown there is thrown away · under(p): the sound of your steps · tick(dt): once a frame, after your own move · line(): what the bottom line offers }
export const MORE = { carve: null, ground: null, well: null, cave: null, under: null, court: null, look: null, lands: [] };
const holds = (l, x, z) => x > l.box[0] && x < l.box[2] && z > l.box[1] && z < l.box[3];
// does one of them answer yes at (x, z)
export const landSays = (what, x, z) => MORE.lands.some((l) => l[what] && holds(l, x, z) && l[what](x, z));
export const landUnder = (p) => { for (const l of MORE.lands) if (l.under && holds(l, p.x, p.z)) { const s = l.under(p); if (s) return s; } return null; };
export const landTick = (dt) => { for (const l of MORE.lands) l.tick?.(dt); };
export const landLine = () => { for (const l of MORE.lands) { const s = l.line?.(); if (s) return s; } return null; };
