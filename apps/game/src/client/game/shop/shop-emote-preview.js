import { S, cam } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { groundAt } from "../world/land.js";
import { player } from "../actors/people.js";
import { VO } from "../camera/views.js";
import { OPT } from "../ui/options.js";
import { EMW, emoEnd, emoPlay, emoRest, emoRig } from "../emotes/emotes.js";
import { PREM, premTick } from "../emotes/premium.js";
import { ZC, ZM, zmCineEnd, zmKill } from "../emotes/zone.js";
import { ZCAM } from "../emotes/zone-camera.js";
import { PH } from "../actors/physics.js";
import { SHOPUI, emoShop, shopDraw, shopLantern, shopPreview, shopSay } from "./shop.js";
import { html, put } from "../../ui/html.ts";

/* ---------- « Voir en vrai »: the emote picked in the shop, played for real, outside, then back to the stage as you left it (89-shop.js) ----------
   A cut to SHOP_REAL_AT, the real emote in full by your own character (emoPlay: the game's own, for the three kinds), under the emotes' own camera
   (a zone show's frame, 85-emotes5-zonecam.js; a map show's wide shot; the walk's camera for a premium one). The paper is put away: only the
   emote's name and one button. At its end, on the button or on Escape: the emotes' own way out (emoEnd, zmKill) gives back the sky, the lamps, the
   sounds and the villagers, and a cut puts you back on the stage. Nothing is bought, nothing is saved; prod: never relayed, it is yours alone. */
// the nearest open grass to the shop's door, in its own land (no new place found by going there): flat within 0.15 m and nothing standing
// within 8 m, no road within 6 m (scan of 28/12; tools/shopemo.mjs checks it at every run)
const SHOP_REAL_AT = [11.3, 163.5];
// where the walk's camera stands for it: over the main road, west of you, looking east. Of 16 headings, the six from south-west to north-west
// have nothing between the camera and you, 6 m around you or 8 m above you, at 12, 18 and 27 m (the shop's roof hid you from the south): this
// is their middle
const SHOP_REAL_YAW = -Math.PI / 2;
const SHOP_REAL_DIST = 18;
export function shopReal(id) {
  const U = SHOPUI, e = emoShop(id); if (!e || U.real || U.open !== "emotes" || U.step) return;
  shopPreview(null); const p = player.position, [x, z] = SHOP_REAL_AT;
  U.real = { id, e: null, show: null, began: false, pos: p.clone(), rot: player.rotation.y, cam: [S.yaw, S.pitch, S.dist], view: U.view, zoneCam: OPT.zoneCam, vo: [VO.x, VO.y, VO.tx, VO.ty] };
  U.view = null; U.ck = 0; VO.x = VO.y = VO.tx = VO.ty = 0; /* (the picture no longer makes room for the paper) */ U.el.hidden = true; U.sayEl.hidden = true; U.say = 0; put(U.realEl, html`<b>${e.d.name}</b><button>Revenir à la boutique</button>`); U.realEl.hidden = false; document.body.classList.add("shopreal");
  // out: facing the camera, your lantern back in your hand
  p.set(x, groundAt(x, z), z); PH.vy = 0; PH.ground = true; player.rotation.y = SHOP_REAL_YAW; S.yaw = SHOP_REAL_YAW; S.pitch = 0.4; S.dist = SHOP_REAL_DIST; shopLantern(true); OPT.zoneCam = true;
}
export function shopRealTick() {
  const R_ = SHOPUI.real; if (!R_ || R_.over) return;
  PH.ground = true; // (emoStop: nothing in the air)
  if (!R_.began) { if (S.room) return; R_.began = true; R_.e = emoPlay(player, R_.id); if (!R_.e) { const why = ZM.msg; R_.over = true; setTimeout(() => { shopRealEnd(); if (why) shopSay(why + "."); }, 0); } return; }
  if (R_.e.show) R_.show = R_.e.show;
  // over: your gesture and its show. The way back is taken between two frames, so that none is drawn half outside
  if (EMW.on.get(player) !== R_.e && !(R_.show && ZM.shows.has(R_.show))) { R_.over = true; setTimeout(shopRealEnd, 0); }
}
export function shopRealEnd() {
  const U = SHOPUI, R_ = U.real; if (!R_) return; U.real = null;
  // the emotes' own way out, cut short if it still runs; then what « lets go by itself » is let go at once (we are leaving the place)
  emoEnd(player); for (const s of [...ZM.shows]) if (s.by === player) zmKill(s, true);
  const r = emoRig(player); PREM.fall.delete(player); PREM.hops.delete(player); if (r) emoRest(r);
  PREM.flash = PREM.glow = PREM.dim = PREM.deep = PREM.shake = 0; premTick(0);
  OPT.zoneCam = R_.zoneCam; ZCAM.k = 0; ZCAM.to = 0; ZCAM.s = null; if (cam.far !== ZCAM.far0) { cam.far = ZCAM.far0; cam.updateProjectionMatrix(); } S.tr = 0;
  // back on the stage, the paper as it was
  player.position.copy(R_.pos); player.rotation.y = R_.rot; PH.vy = 0; PH.ground = true; [S.yaw, S.pitch, S.dist] = R_.cam; S.cy = S.yaw; S.cp = S.pitch;
  shopLantern(false);
  U.view = R_.view; U.ck = 1; [VO.x, VO.y, VO.tx, VO.ty] = R_.vo; U.rest = 0.6; U.el.hidden = false; U.realEl.hidden = true; document.body.classList.remove("shopreal"); shopDraw(false);
}

export function init() {
 // the walk's camera for a premium emote: between its middle zoom and its far one (12, 27). At 12 the giant's head left the picture
{
  const el = (SHOPUI.realEl = document.createElement("div")); el.id = "shopreal"; el.hidden = true; document.body.append(el);
  el.addEventListener("click", (e) => { if (e.target.closest("button")) { snd("metalClick", null, 0.4); shopRealEnd(); } });
  // a map show's wide shot holds the keys and the clicks (75-hold.js: held, they only give the camera back): Escape or the button still bring you back at once
  ZC.now = (e) => { if (!SHOPUI.real || !(e.type === "keydown" ? e.key === "Escape" : e.type === "click" && e.target?.closest?.("#shopreal button"))) return false; zmCineEnd(ZC.s, true); shopRealEnd(); return true; };
}
}
