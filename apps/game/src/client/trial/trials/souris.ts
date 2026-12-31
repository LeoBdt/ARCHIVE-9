import type { Trial } from "../declare.ts";

export default {
  name: "Souris retenue",
  about: "Le pointeur reste dans le jeu pour tourner la caméra, Échap le libère.",
  load: () =>
    Promise.resolve(async () => {
      const { init } = await import("../../game/ui/pointer-lock.js");
      init();
    }),
} satisfies Trial;
