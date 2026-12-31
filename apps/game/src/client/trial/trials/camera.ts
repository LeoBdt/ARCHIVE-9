import type { Trial } from "../declare.ts";

export default {
  name: "Caméra des lieux étroits",
  about: "Dans les salles, les égouts et la cave : la caméra tourne moins, toujours par le plus court, et plus à travers la chute.",
  default: "calme",
  variants: { calme: "calme, elle ne tourne que si tu viens vers elle", fixe: "fixe, un angle par salle", courte: "comme avant, sans le grand tour" },
  load: async (variant) => {
    const { install } = await import("../../game/camera/tight.js");
    install(variant);
    return undefined;
  },
} satisfies Trial;
