// The second loading screen, behind ?chargement=2 while its design is being judged. Off: every hook below does nothing and the page is as before.
// (Read from the whole address: the build test refuses the options of the mockup in the page, and this one goes away once the design is chosen.)
const asleep = () => { /* the first screen is up */ };
export const LOAD2 = {
  on: typeof document !== "undefined" && new URL(document.URL).searchParams.get("chargement") === "2",
  // set: a step's line changed (loading-screen.js) · at: how much of a step's code has run, 0 to 1 · lost: a sound that did not load
  // ready: the way in is open · fail: the game will not start · leave: takes the button's press, calls back once the screen is on its way out
  set: asleep, at: asleep, lost: asleep, ready: asleep, fail: asleep, leave: null,
  // enters: is this event the button's own press? · lets: may it go through to what is over the screen?
  // rest: what the pause before the land waits for
  enters: null, lets: null, rest: null,
};
