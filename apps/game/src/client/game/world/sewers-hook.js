// What the rest of the game asks the sewers (sewers*.js), which are built last, on a finished world:
//   live: the place stands · ground(x, z, y): the floor under the ground, null where there is none
//   has(p): someone is down there · wet(x, z): in its water · land(): where an ignored message ends · heap(): one more on the heap · out: the Tri's pipe
//   for the look: below: the picture is taken from down there · root, box, solid(x, y, z): what its light is worked out from · mist: what lies on the water
//   veil: the great fall as a box, for the camera (no solid: you hear it, you do not bump into it) · water, fall: their materials · air(p): the walls of the place p is in · sky: the hole in the vault · made(o): what is built late takes the look too
export const SEW = { live: false, ground: null, has: null, wet: null, land: null, heap: null, out: null, below: false, root: null, box: null, solid: null, mist: null, water: null, fall: null, veil: null, air: null, sky: null, made: null };
export const inSewers = (p) => SEW.live && SEW.has(p);
