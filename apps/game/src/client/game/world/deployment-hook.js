// An update (game/update/) is told here what the site says, by modules it reads itself: this small one in between keeps them from going round in circles.
// on: one is under way · told: a step the site tells · world: a snapshot just read · start: one played again · tick: every frame
export const UPDATE = { on: false, told: null, world: null, start: null, tick: null };
