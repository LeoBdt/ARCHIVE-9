import type { Trial } from "../declare.ts";

export default {
  name: "Accueil et livret d'entrée",
  load: () =>
    Promise.resolve(async () => {
      const { init } = await import("../../game/entry/index.js");
      init();
    }),
} satisfies Trial;
