import type { Trial } from "../declare.ts";

export default {
  name: "Souris",
  about: "Comment la souris tourne la caméra. Au clic droit, le pointeur reste libre et le navigateur n'affiche aucun message.",
  variants: { "clic-droit": "clic droit maintenu", "plein-ecran": "pointeur retenu, plein écran proposé", retenue: "pointeur retenu" },
  load: (variant) =>
    Promise.resolve(async () => {
      const { init } = variant === "clic-droit" ? await import("../../game/ui/mouse-right.js") : variant === "plein-ecran" ? await import("../../game/ui/full-screen.js") : await import("../../game/ui/pointer-lock.js");
      init();
    }),
} satisfies Trial;
