// How people move: the page plays it, the server checks it.

/** Metres per second. */
export const WALK_SPEED = 8;
export const RUN_SPEED = 15;
/** Speed upwards when leaving the ground, and what brings it back down each second. */
export const JUMP_SPEED = 9;
export const GRAVITY = 26;

/** The empty world: a disc, and nothing to climb. */
export const WORLD = { radius: 100, height: 3 };
