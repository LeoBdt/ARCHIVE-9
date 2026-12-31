import type { Trial } from "../declare.ts";

export default {
  name: "Dallage de la grand-place",
  about: "Un seul sol de dalles sur la grand-place, bordé le long de la route et de la fontaine.",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    const { install } = await import("../../game/world/squares-plaza.js");
    install();
    return undefined;
  },
} satisfies Trial;
