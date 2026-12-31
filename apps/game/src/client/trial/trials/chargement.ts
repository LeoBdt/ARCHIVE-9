import type { Trial } from "../declare.ts";

export default {
  name: "Écran de chargement",
  about: "Le tableau et le son qui font patienter pendant que le monde se construit.",
  variants: { cadre: "dans son cadre", plein: "tout l'écran" },
  // It is up before anything else loads.
  order: -3,
  // The first screen is in the page itself, painted before any script: nothing of it shows while this one is on its way.
  covers: "#load:not(.l2) > *",
  load: async (variant) => {
    const { LOAD2 } = await import("../../game/ui/loading2/switch.js");
    LOAD2.on = true;
    LOAD2.full = variant === "plein";
    await import("../../style-loading2.css");
    await import("../../game/ui/loading2/screen.js");
    return undefined;
  },
} satisfies Trial;
