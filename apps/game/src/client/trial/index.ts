import "./trial.css";
import { keepApart } from "./saves.ts";

// Only in a trial's build (vite.config.ts), before the game's own script.
declare const __TRIAL_VERSION__: string;

keepApart(Storage.prototype);

const banner = document.createElement("p");
banner.id = "trial";
const name = document.createElement("b");
name.textContent = "Essai";
banner.append(name, ` ${__TRIAL_VERSION__}`);
document.addEventListener("DOMContentLoaded", () => {
  document.body.append(banner);
});
document.title = `Essai · ${document.title}`;
