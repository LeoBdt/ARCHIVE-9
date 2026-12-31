import { fr, usd } from "../../engine/boot.js";
import { S } from "../../engine/three-setup.js";
import { DEC, MOODS, STATUS, TASKS } from "../../data/server-data.js";
import { unitTip } from "../../actors/units.js";
import { keep } from "../../world/castle.js";
import { html } from "../../../ui/html.ts";

/* ARCHIVE-9's panel: first what it says and its mood, which are words of its own and can be long, as text; then its two figures. */
export function startA9() {
  const st = keep.throne, [seat, ...banners] = [...new Set(st.hots.map((m) => m.userData.hot.item))];
  st.detail = () => {
    const [mood, colour] = MOODS[S.mood], said = STATUS[S.status];
    return html`<div class="a9">${said ? html`<p class="a9-s">« ${said} »</p>` : ""}<div class="a9-m"><i data-css="background:${colour}"></i><div><small>Humeur</small><p>${mood}</p></div></div></div>`;
  };
  seat.tip = () => unitTip(9, ["réponses aujourd'hui", fr(DEC.replied)], ["pour répondre, sur 24\u00a0h", usd(TASKS[1].spent)]);
  // the banners say the mood too: under the mouse only
  for (const item of banners) item.quiet = true;
}
