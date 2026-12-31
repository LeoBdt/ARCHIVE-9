import type { Trial } from "../declare.ts";

export default {
  name: "Interface",
  about: "Les panneaux, les fiches et la barre du haut redessinés.",
  load: async () => {
    await import("../../game/ui2/index.js");
    return undefined;
  },
} satisfies Trial;
