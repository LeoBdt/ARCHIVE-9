import type { Trial } from "../declare.ts";

export default {
  name: "Interface",
  load: async () => {
    await import("../../game/ui2/index.js");
    return undefined;
  },
} satisfies Trial;
