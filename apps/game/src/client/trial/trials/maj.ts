import type { Trial } from "../declare.ts";

export default {
  name: "Mise à jour",
  about: "Quand ARCHIVE-9 se met à jour : visible de partout, avec ses sons et un panneau de suivi. Options, « Mise à jour » pour la rejouer.",
  variants: { couleurs: "les couleurs partent et reviennent avec lui", plan: "le Royaume redevient un plan, puis se reconstruit" },
  // Before the look, whose last pass it adds to.
  order: -2,
  load: (variant) =>
    Promise.resolve(async () => {
      const { install } = await import("../../game/update/index.js");
      install(variant);
    }),
} satisfies Trial;
