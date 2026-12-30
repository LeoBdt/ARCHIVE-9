import { S, cam, hv } from "../engine/three-setup.js";
import { WEAR_SAVE } from "../actors/wear-player.js";
import { SHOPW, SHOP_X } from "../shop/shop-building.js";
import { player } from "../actors/people.js";
import { enterRoom } from "../camera/views.js";
import { hk } from "../ui/pointing.js";
import { FIT, PETS, ROY, SHOPUI, SHOP_AREA, SHOP_B, fitGet, fitOf, petFollow, petOf, petPresent, shopBuy, shopDraw, shopEnter, shopNear, shopSec } from "../shop/shop.js";
import { petPick } from "../shop/pets-panel.js";
import { clk, frame } from "../engine/loop.js";



export async function init() {
/* ---------- the shop's address hooks and its checks (89-shop.js) ----------
   #boutique            you stand inside, past the door
   #rayon=familiers | emotes | tenues | comptoir   you stand at that section, its paper open (&choix=slot:id for a piece)
   &choix=<id>          that pet or emote picked · &etape=ask  the confirmation shown · &scene  its scene or its preview playing
   #achat=<id>          buys that pet, emote or piece (top:coat; &mettre puts it on) at once (pets and emotes never saved; a piece is kept by the wardrobe) · #solde=N  that balance (never saved) · #avec=<id>  that pet out with you
   #bourse              the wallet open, wherever you are
   #mesfamiliers        the paper of your own pets open (with #achat=<pet> or #avec=<pet>: nothing is owned otherwise)
   #shopcheck           body[data-shopcheck]: the scripted walk and the measures (tools/attr.sh "jour&dbg&shopcheck" shopcheck 200000) */
{
  const run = (s) => { const real = clk.getDelta; for (let i = 0; i < s * 20; i++) { clk.getDelta = () => 0.05; frame.noDraw = true; frame(); } clk.getDelta = real; frame.noDraw = false; };
  const goSec = (id) => { const s = shopSec(id); enterRoom(SHOP_B); player.position.set(s.at[0], SHOPW.F, s.at[1]); player.rotation.y = s.yaw; S.yaw = s.yaw + Math.PI; run(0.5); };
  const inside = () => { enterRoom(SHOP_B); run(0.5); };
  if (hv("solde")) ROY.st.bal = +hv("solde");
  if (hv("avec") && petOf(hv("avec"))) { ROY.st.own.pet.push(hv("avec")); petFollow(hv("avec")); }
  if (hk("boutique")) inside();
  if (hv("achat")) { const id = hv("achat"), pet = petOf(id), sec = pet ? "familiers" : id.includes(":") ? "tenues" : "emotes"; goSec(sec); if (sec === "tenues") SHOPUI.pick.tenues = id; shopEnter(sec); SHOPUI.pick[sec] = id; if (pet) petPresent(); SHOPUI.step = "ask"; shopDraw(); shopBuy(); await null; await null; if (hk("mettre")) SHOPUI.el.querySelector('[data-a="wear"]')?.click(); run(1.5); }
  const r = hv("rayon"); if (r && shopSec(r)) { goSec(r); if (hv("choix")) SHOPUI.pick[r] = hv("choix"); shopEnter(r); if (SHOPUI.open) { if (hv("etape")) SHOPUI.step = hv("etape"); if (hk("scene")) SHOPUI.el.querySelector('[data-a="look"]')?.click(); shopDraw(); } run(1.5); }
  if (hk("bourse")) { shopEnter("bourse"); run(0.3); }
  if (hk("mesfamiliers")) { petPick(); run(0.3); }
  // #shopzones: which section E opens at each point of the floor, every 0.25 m (rows north to south, the door wall on the left).
  // F C E T: familiers, comptoir, emotes, tenues · a small letter: the section's own standing point · '.': none · '#': a piece, a pillar · 'o': a show stand
  if (hk("shopzones")) { const q = SHOP_B.cam.box, x0 = SHOP_X, R_ = 0.3, rows = [], L = { familiers: "F", comptoir: "C", emotes: "E", tenues: "T" }, cnt = {};
    const hard = (x, z) => [...SHOPW.furn, ...SHOP_AREA.cols].some((f) => x > f[0] - R_ && x < f[2] + R_ && z > f[1] - R_ && z < f[3] + R_);
    for (let z = q[2] + 0.125; z < q[5]; z += 0.25) { let row = ""; for (let x = x0 + 0.125; x < q[3]; x += 0.25) { const sec = SHOPW.sec.find((s) => Math.abs(s.at[0] - x) <= 0.125 && Math.abs(s.at[1] - z) <= 0.125), st = SHOPW.sec.some((s) => s.show && Math.abs(s.show.p[0] - x) <= 0.125 && Math.abs(s.show.p[2] - z) <= 0.125), a = SHOP_AREA.at(x, z); const c = st ? "o" : hard(x, z) ? "#" : sec ? L[sec.id].toLowerCase() + (a === sec ? "" : "!") : a ? L[a.id] : "."; if (a && !hard(x, z)) cnt[a.id] = (cnt[a.id] ?? 0) + 1; row += c[0]; if (c.length > 1) cnt.bad = (cnt.bad ?? 0) + 1; } rows.push(row); }
    document.body.dataset.shopzones = rows.join("/") + " | " + JSON.stringify(cnt); }
  if (r || hk("boutique") || hv("achat") || hk("bourse") || hv("solde") || hv("avec")) document.body.dataset.shop = JSON.stringify({ room: S.room?.name ?? null, open: SHOPUI.open, near: shopNear()?.id ?? null, bal: ROY.balance, own: ROY.st.own, fit: { pick: SHOPUI.pick.tenues, on: FIT.on, owns: fitOf(SHOPUI.pick.tenues) ? ROY.owns("outfit", SHOPUI.pick.tenues) : null, kept: FIT.base && fitOf(SHOPUI.pick.tenues) ? fitGet(FIT.base, fitOf(SHOPUI.pick.tenues).sl) : null, saved: WEAR_SAVE.skin ? 1 : 0, tiles: SHOPUI.el.querySelectorAll(".tile").length, slots: SHOPUI.el.querySelectorAll(".slots button").length, yaw: +player.rotation.y.toFixed(2), p: player.position.toArray().map((n) => +n.toFixed(1)) }, pet: ROY.st.pet, mate: !!PETS.mate, shown: PETS.shown?.def.id ?? null, stalls: PETS.stalls.filter(Boolean).length, picsMs: PETS.picsMs ?? null, cam: cam.position.toArray().map((n) => +n.toFixed(1)), say: SHOPUI.sayEl.hidden ? "" : SHOPUI.sayEl.textContent, over: document.documentElement.scrollWidth - innerWidth });
}
}
