import { add, html } from "./ui/html.ts";

/**
 * A newer game is served than the one this page runs, and the two still understand each other (otherwise notice.ts stops the game).
 * A card under the menu bar, folded by « Plus tard » into a button of the bar. Nothing reloads by itself.
 */
export function showNewer(newer: boolean): void {
  if (!document.querySelector("#newer")) {
    if (!newer) return;
    const bar = document.querySelector(".hud.tr");
    if (!bar) return;
    add(bar, html`<button type="button" id="bnewer" aria-controls="newer"><i class="ic newer"></i><span>Nouvelle version</span></button>`, "afterbegin");
    add(
      bar,
      html`<section class="hud win" id="newer" role="status"><h2><i class="ic newer"></i>Nouvelle version</h2><p>Le jeu a changé depuis ton arrivée. Recharge quand tu veux, tu peux continuer à jouer en attendant.</p><div><button type="button" data-do="reload">Recharger</button><button type="button" data-do="later">Plus tard</button></div></section>`,
      "afterend",
    );
    const card = document.querySelector<HTMLElement>("#newer");
    const button = document.querySelector<HTMLElement>("#bnewer");
    if (!card || !button) return;
    const open = (on: boolean) => {
      card.hidden = !on;
      // Opened by hand, it comes before whatever holds that corner.
      card.classList.toggle("asked", on);
      button.setAttribute("aria-expanded", String(on));
    };
    button.onclick = () => {
      open(getComputedStyle(card).display === "none");
    };
    card.querySelector<HTMLElement>("[data-do=later]")?.addEventListener("click", () => {
      open(false);
    });
    card.querySelector("[data-do=reload]")?.addEventListener("click", () => {
      location.reload();
    });
  }
  // Taken back when the version before is served again.
  document.body.classList.toggle("newer", newer);
}
