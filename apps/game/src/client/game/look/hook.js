// The one door between the game and its new look (a mockup, off by default): the loop draws through LOOK.draw when there is one, and as before when
// there is none. Everything else of the look is loaded by its trial (trial/trials/beau.ts)
// book, carried, shelf: its drawings of the spell tower's books (look/skills.js), in the place of plain boxes
export const LOOK = { draw: null, book: null, carried: null, shelf: null };
