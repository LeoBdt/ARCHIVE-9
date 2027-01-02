import type { Trial } from "../declare.ts";

export default {
  name: "La caméra",
  about: "Dehors elle passe par-dessus ce qui gêne au lieu de coller au personnage ; dans les lieux serrés, chaque endroit a sa vue ; on entre et on sort d'un seul mouvement.",
  // The one hesitation: leaving a house, look where you walk (half a turn), or no turn at all.
  variants: {
    derriere: "En sortant d'une maison, elle se remet derrière moi",
    fixe: "En sortant d'une maison, elle ne tourne pas",
  },
  // After the places: it reads what they declared.
  order: 9,
  load: async (variant) => {
    const { init } = await import("../../game/camera/take-run.js");
    return () => {
      init(variant === "fixe");
    };
  },
} satisfies Trial;
