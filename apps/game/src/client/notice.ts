import { UI2 } from "./game/ui2/state.js";
import type { Status } from "./net/connection.ts";
import type { WorldFailure } from "./net/world.ts";

const NOTICES: Record<Exclude<Status, "playing"> | WorldFailure, { text: string; button?: string }> = {
  connecting: { text: "Connexion…" },
  lost: { text: "Connexion perdue, je réessaie…" },
  elsewhere: { text: "Tu joues dans une autre fenêtre", button: "Reprendre ici" },
  outdated: { text: "Le jeu a été mis à jour", button: "Recharger" },
  full: { text: "Le jeu est plein", button: "Réessayer" },
  refused: { text: "Accès refusé", button: "Recharger" },
  unreachable: { text: "Le Royaume ne répond pas", button: "Recharger" },
};

/** The message over the world while you aren't playing, or in its place when it can't be built. */
export function showNotice(status: Status | WorldFailure, resume?: () => void): void {
  const box = document.querySelector<HTMLElement>("#notice");
  const text = box?.querySelector("p");
  const button = box?.querySelector("button");
  if (!box || !text || !button) return;
  box.hidden = status === "playing";
  if (status === "playing") return;
  const notice = NOTICES[status];
  text.textContent = notice.text;
  if (UI2.on) box.dataset.status = status; // [ui2]
  button.hidden = !notice.button;
  button.textContent = notice.button ?? "";
  button.onclick = () => {
    if (resume && (status === "elsewhere" || status === "full")) resume();
    else location.reload();
  };
}
