import type { Trial } from "../declare.ts";

export default {
  name: "Roue des familiers",
  about: "Une roue pour choisir son familier, comme celle des emotes : P maintenu. P pressé, ton familier s'anime.",
  load: () =>
    Promise.resolve(async () => {
      const { init } = await import("../../game/shop/pet-wheel.js");
      init();
    }),
} satisfies Trial;
