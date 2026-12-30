// The reworked interface (?ui=2, development only). Off, `UI2` holds nothing: every hook in the game's modules is a test of one empty field,
// and the page is the one it was. ui2/index.js fills it before the world is built.
/** @type {Record<string, any>} */
export const UI2 = { on: false };
