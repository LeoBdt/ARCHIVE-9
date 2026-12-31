import type { Trial } from "../declare.ts";

export default {
  name: "Place du château",
  about: "Trois façons d'ordonner la cour du château.",
  default: "courrier",
  variants: { honneur: "place d'honneur", metiers: "cour des métiers", courrier: "les chemins du courrier" },
  // Before the look, which lights what is built.
  order: -2,
  load: async (variant) => {
    const { install } = await import("../../game/world/squares-court.js");
    install(variant);
    return undefined;
  },
} satisfies Trial;
