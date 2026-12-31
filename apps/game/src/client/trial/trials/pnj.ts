import type { Trial } from "../declare.ts";

export default {
  name: "Marche des habitants",
  about: "Les pieds ne glissent plus. Les habitants démarrent, tournent et s'arrêtent en douceur, et s'écartent des gens et des obstacles.",
  load: () =>
    Promise.resolve(async () => {
      const { init } = await import("../../game/actors/gait.js");
      init();
    }),
} satisfies Trial;
