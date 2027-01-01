import type { Trial } from "../declare.ts";

export default {
  name: "Le champ de blé",
  about: "Le champ de blé à la moisson : des épis, des gerbes, des coquelicots, un épouvantail, et le vent qui passe dessus.",
  default: "off",
  // Before the look, which lights what is built.
  order: -2,
  load: async () => {
    const { init } = await import("../../game/world/wheat.js");
    return () => {
      init();
    };
  },
} satisfies Trial;
