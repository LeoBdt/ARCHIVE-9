import type { Trial } from "../declare.ts";

export default {
  name: "Écran de chargement",
  variants: { cadre: "dans son cadre", plein: "tout l'écran" },
  // It is up before anything else loads.
  order: -3,
  load: async (variant) => {
    const { LOAD2 } = await import("../../game/ui/loading2/switch.js");
    LOAD2.on = true;
    LOAD2.full = variant === "plein";
    await import("../../style-loading2.css");
    await import("../../game/ui/loading2/screen.js");
    return undefined;
  },
} satisfies Trial;
