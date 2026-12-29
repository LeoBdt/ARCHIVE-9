import { T } from "../engine/boot.js";
import { player } from "../actors/people.js";
import { HAND, LPOOL } from "../world/lights.js";
import { EMOTES, emoRest, set_emoRest } from "./emotes.js";

/* ---------- the Lanterne emote, softer and warmer (Léo, 28/12: « trop fort, un peu plus de chaleur ») ----------
   Seen from 3 m, its glow covered the picture: a sprite of 4.6 m at full opacity, in pale yellow, and your lamp twice as strong (the mean of the
   picture went from 112 to 174 of 255, tools/vol2/emo.mjs). Now: the glow is 2.7 m wide at 55 %, amber instead of pale yellow, and your lamp
   gains 30 % at its best. Only this emote: the others that light the lantern (the map emotes' gesture, the whale…) keep their glow.
   LANT.k: the share of the old flare that is kept. */
let LANT;

export function init() {
/* ---------- the Lanterne emote, softer and warmer (Léo, 28/12: « trop fort, un peu plus de chaleur ») ----------
   Seen from 3 m, its glow covered the picture: a sprite of 4.6 m at full opacity, in pale yellow, and your lamp twice as strong (the mean of the
   picture went from 112 to 174 of 255, tools/vol2/emo.mjs). Now: the glow is 2.7 m wide at 55 %, amber instead of pale yellow, and your lamp
   gains 30 % at its best. Only this emote: the others that light the lantern (the map emotes' gesture, the whale…) keep their glow.
   LANT.k: the share of the old flare that is kept. */
LANT = { k: 0.45, lamp: 0.3, warm: new T.Color("#ff8f3d"), pale: new T.Color("#ffc46b") };
{
  const d = EMOTES.find((e) => e.id === "lanterne"), pose0 = d.pose, rest0 = emoRest;
  d.pose = (r, b, t, e) => {
    pose0(r, b, t, e); const f = r.flare; r.flare = f * LANT.k;
    if (r.halo) { r.halo.material.color.copy(LANT.warm); r.warm = true; }
    if (r.own === player && f > 0.01) LPOOL[0].intensity = Math.max(LPOOL[0].intensity, HAND.i * (1 + LANT.lamp * f));
  };
  // (every pose starts from rest: the glow is pale again for whatever comes next)
  set_emoRest(function (r) { rest0(r); if (r.warm) { r.halo.material.color.copy(LANT.pale); r.warm = false; } });
}
}
