import type { Trial } from "../declare.ts";

export default {
  name: "Accueil et livret d'entrée",
  about: "Le livret qui accueille un nouveau joueur avant son entrée dans le Royaume.",
  load: () =>
    Promise.resolve(async () => {
      const { init } = await import("../../game/entry/index.js");
      init();
    }),
} satisfies Trial;
