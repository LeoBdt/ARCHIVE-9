// What the game tells the loading screen (screen.js, which fills this with the page's first script). Without a page, in the tests, nothing listens.
const asleep = () => { /* no screen */ };
const never = () => false;
export const LOADER = {
  // v: how much of each step has run · set: a step's line changed (loading-screen.js) · at: how much of a step's code has run, 0 to 1 · lost: a sound that did not load
  // ready: the way in is open · fail: the game will not start · leave: takes the button's press, calls back once the screen is on its way out
  v: {}, set: asleep, at: asleep, lost: asleep, ready: asleep, fail: asleep, leave: never,
  // enters: is this event the button's own press? · lets: may it go through to what is over the screen?
  // rest: what the pause before the land waits for
  enters: never, lets: never, rest: asleep,
};
