import "./trial.css";
import { OFF } from "./declare.ts";
import { keepApart } from "./saves.ts";
import { SETTINGS, TRIED } from "./start.ts";

// Only in a trial's build (vite.config.ts), before the game's own script.
declare const __TRIAL_VERSION__: string;

keepApart(Storage.prototype);

const banner = document.createElement("div");
banner.id = "trial";
const tab = document.createElement("button");
tab.type = "button";
tab.textContent = "Essai";
const inside = document.createElement("div");
banner.append(inside, tab);
const unfold = (open: boolean) => {
  inside.hidden = !open;
  tab.setAttribute("aria-expanded", String(open));
};
const line = <T extends "p" | "a" | "strong">(tag: T, text: string) => {
  const el = document.createElement(tag);
  el.textContent = text;
  inside.append(el);
  return el;
};
line("p", __TRIAL_VERSION__);
const on = TRIED.filter((it) => it.variant !== OFF).map(({ view, variant }) => {
  const way = view.variants.find((it) => it.id === variant);
  return way ? `${view.name} : ${way.name}` : view.name;
});
if (TRIED.length) {
  for (const text of on.length ? on : ["Tout est éteint"]) line("p", text);
}
if (SETTINGS) {
  // Another tab: the game stays where it is.
  const link = line("a", "Régler");
  link.href = SETTINGS;
  link.target = "_blank";
}
unfold(true);
// Heard before the game, which takes every click and key while it loads. The first press elsewhere folds it: it would lie over the game's own buttons.
for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "keydown", "keyup"]) {
  addEventListener(
    type,
    (event) => {
      const ours = event.target instanceof Element ? event.target.closest<HTMLElement>("#trial a, #trial button") : null;
      if (!ours) {
        if (type === "pointerdown" || type === "keydown") unfold(false);
        return;
      }
      event.stopImmediatePropagation();
      // Never focused by a click, or the space bar would press it again while you play.
      if (type === "mousedown") event.preventDefault();
      if (type === "click" && ours === tab) unfold(tab.getAttribute("aria-expanded") === "false");
    },
    { capture: true },
  );
}
addEventListener("trial-broken", (event) => {
  line("strong", `En panne : ${(event as CustomEvent<string>).detail}`);
  unfold(true);
});
document.body.append(banner);
document.title = `Essai · ${document.title}`;
