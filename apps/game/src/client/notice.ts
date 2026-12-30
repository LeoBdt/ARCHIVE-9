import { UI2 } from "./game/ui2/state.js";
import type { Status } from "./net/connection.ts";

const NOTICES: Record<Exclude<Status, "playing">, { text: string; button?: string }> = {
  connecting: { text: "Connexion…" },
  lost: { text: "Connexion perdue, je réessaie…" },
  elsewhere: { text: "Tu joues dans une autre fenêtre", button: "Reprendre ici" },
  outdated: { text: "Le jeu a été mis à jour", button: "Recharger" },
  full: { text: "Le jeu est plein", button: "Réessayer" },
  refused: { text: "Accès refusé", button: "Recharger" },
};

/** The message over the world while you aren't playing. */
export function showNotice(status: Status, resume: () => void): void {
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
    if (status === "elsewhere" || status === "full") resume();
    else location.reload();
  };
}
