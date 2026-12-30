import "./trial.css";
import { keepApart } from "./saves.ts";
import { ON } from "./tried.ts";

// Only in a trial's build (vite.config.ts), before the game's own script.
declare const __TRIAL_VERSION__: string;

keepApart(Storage.prototype);

const banner = document.createElement("p");
banner.id = "trial";
const title = document.createElement("b");
title.textContent = "Essai";
banner.append(title, ` ${__TRIAL_VERSION__}`);
const names = Object.values(ON).flatMap((it) => (it ? [it.name] : []));
if (names.length) {
  const list = document.createElement("span");
  list.textContent = names.join(", ");
  banner.append(list);
}
document.addEventListener("DOMContentLoaded", () => {
  document.body.append(banner);
});
document.title = `Essai · ${document.title}`;
