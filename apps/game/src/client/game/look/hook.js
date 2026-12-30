// The one door between the game and its new look (a mockup, off by default): the loop draws through LOOK.draw when there is one, and as before when
// there is none. Everything else of the look is loaded in development only, by dev/index.js, when the address says ?beau=
export const LOOK = { draw: null };
