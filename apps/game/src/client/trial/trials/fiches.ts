import type { Trial } from "../declare.ts";

export default {
  name: "Fiches et compteurs",
  about: "La fiche d'un fragment retiré au cimetière, le panneau d'ARCHIVE-9 et les compteurs sur la table des ordres.",
  load: () =>
    Promise.resolve(async () => {
      const { init } = await import("../../game/ui/fiches/index.js");
      init();
    }),
} satisfies Trial;
