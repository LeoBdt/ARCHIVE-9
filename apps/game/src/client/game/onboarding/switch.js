/* ---------- the first minutes, second version: its switch, and the few places where the game asks it something ----------
   Off, every hook below stays null and the game is what it was. In development `?accueil=2` turns it on (dev/tools.js);
   main.js then loads index.js, which fills the hooks. */
export const ONB = {
  // camera/arrival.js. enter(): the way in was pressed; true when it is ours. gate(event): an event while the screen is held;
  // true lets it through, false keeps it, null: not ours. quiet: the arrival's own welcome does not drop
  enter: null, gate: null, quiet: false,
  // engine/loop.js. tick: each frame, once everything moved. cam: the last word on where the camera stands and looks
  tick: null, cam: null,
  // ui/wardrobe-game.js: our row in Options, « Mon personnage »
  opts: null, optsWire: null,
};
