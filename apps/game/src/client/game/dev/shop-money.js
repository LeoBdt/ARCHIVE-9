import { $ } from "../engine/boot.js";
import { SFX, snd } from "../sound/sound.js";
import { drawOpts, set_drawOpts } from "../ui/options.js";
import { WEAR_OWNED, wearKeep } from "../actors/wear-player.js";
import { resetProgress } from "../world/places.js";
import { PETS, ROY, SHOPUI, petFollow, petStock, roy, royFresh, shopDraw, shopPurse } from "../shop/shop.js";

// The shop back to its first day. The pieces bought go back too: the wardrobe has no way to give one back, so its list is emptied; what you wear stays on you
function shopReset() { petFollow(null); Object.assign(ROY.st, royFresh()); ROY.save(); WEAR_OWNED.clear(); wearKeep(); PETS.disp = null; petStock(false); petStock(!!PETS.near); shopDraw(false); }

export function init() {
// dev (options): ROY to try the shop with, and the resets. None of it reaches a player: starting again would be a way to earn ROY twice
{ const draw0 = drawOpts; set_drawOpts(() => {
  draw0(); const row = $("#opts .dev .row"); if (!row) return;
  const button = (id, text, onclick) => { const b = document.createElement("button"); b.id = id; b.textContent = text; b.onclick = () => onclick(b); row.append(b); };
  const asked = (b, sure, run, done) => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = sure; return; } run(); snd("metalLatch", null, 0.5); b.textContent = done; delete b.dataset.sure; };
  button("devreset", "Remettre la progression à zéro", (b) => asked(b, "Tout effacer pour de bon ?", resetProgress, "Progression à zéro"));
  button("devshop", "Remettre la boutique à zéro", (b) => asked(b, "Rendre les achats et les 24\u202f650 ROY ?", shopReset, "Boutique à zéro"));
  button("devmoney", `+ ${roy(100000)}`, () => { ROY.st.bal += 100000; ROY.save(); snd(SFX.coin, null, 0.6); shopPurse(); if (SHOPUI.open) shopDraw(false); });
}); }
}
