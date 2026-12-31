import type { Trial } from "../declare.ts";

export default {
  name: "Arrivée",
  about: "La mise en scène de l'arrivée par la porte sud.",
  variants: { a: "A, la lettre à porter au château", b: "B, les touches dans les pierres", c: "C, ARCHIVE-1 en guide", d: "D, en lettre volante" },
  load: async (variant) => {
    const { DEVTOOLS } = await import("../../game/engine/boot.js");
    DEVTOOLS.arrival = variant;
    return async () => {
      const { init } = await import("../../game/onboarding/index.js");
      init();
    };
  },
} satisfies Trial;
