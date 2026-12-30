import type { Trial } from "../declare.ts";

export default {
  name: "Égouts",
  // After the loading screen, before the look, which lights them.
  order: -2,
  load: async () => {
    // Asked for before the world is built: the old pit is then left out.
    const { init } = await import("../../game/world/sewers.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
