import type { Trial } from "../declare.ts";

export default {
  name: "Souris retenue",
  load: () =>
    Promise.resolve(async () => {
      const { init } = await import("../../game/ui/pointer-lock.js");
      init();
    }),
} satisfies Trial;
