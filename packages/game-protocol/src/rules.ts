// How people move: the page plays it, the server checks it.

/** Metres per second. */
export const WALK_SPEED = 8;
export const RUN_SPEED = 15;
/** Speed upwards when leaving the ground, and what brings it back down each second. */
export const JUMP_SPEED = 9;
export const GRAVITY = 26;

/**
 * The kingdom, in metres. `radius` is where the game stops you (RIM in the client's world/land.js; a test compares them).
 * The heights were read from the terrain, metre by metre: the lowest ground is the floor of the archives' cellar, at -7.2 (the
 * crypt's is at -5), and the mountains stop at 84. The bottom is the next whole metre down, 0.8 to spare: the game never puts feet
 * under the ground, so only rounding needs room (a test reads the terrain again). The top adds a jump
 * (JUMP_SPEED² / 2 GRAVITY = 1.6). Between the two the server knows no ground.
 */
export const WORLD = { radius: 316, bottom: -8, top: 86 };

/** Inside the south gate, where the arrival ends. Someone stands there until their page says where the game put them. */
export const ARRIVAL = { x: 0, y: 0, z: 196 };

/** One warp this often. The page waits a little longer, so two of them never arrive too close. */
export const WARP_MS = 1_000;

/** Seconds a slow network may hold positions back. Past that, a silence is someone gone, and a position is no longer believed. */
export const HELD_MAX_S = 2;

/** Look, pet, seat and emote changes, together: the page keeps to it by itself, the server cuts who doesn't. */
export const SIGNS_PER_S = 2;
/** What a stalled network may deliver at once: 10 s of them. */
export const SIGNS_BURST = 20;
