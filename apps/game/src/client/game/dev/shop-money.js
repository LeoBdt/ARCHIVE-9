import { $ } from "../engine/boot.js";
import { SFX, snd } from "../sound/sound.js";
import { drawOpts, set_drawOpts } from "../ui/options.js";
import { ROY, SHOPUI, roy, shopDraw, shopPurse } from "../shop/shop.js";



export function init() {
// dev (options): ROY to try the shop with. Kept with the purchases, taken back by « Remettre la boutique à zéro »
{ const draw0 = drawOpts; set_drawOpts(() => { draw0(); const row = $("#opts .dev .row"); if (!row) return; const b = document.createElement("button"); b.id = "devmoney"; b.textContent = `+ ${roy(100000)}`; b.onclick = () => { ROY.st.bal += 100000; ROY.save(); snd(SFX.coin, null, 0.6); shopPurse(); if (SHOPUI.open) shopDraw(false); }; row.append(b); }); }
}
