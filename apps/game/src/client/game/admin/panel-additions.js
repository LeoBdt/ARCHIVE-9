import { fr } from "../engine/boot.js";
import { WITEMS } from "../actors/wear-pieces.js";
import { ZONES } from "../world/places.js";
import { EMOTES } from "../emotes/emotes.js";
import { emoPages } from "../emotes/premium.js";
import { GARDE_SLOTS } from "../ui/wardrobe-views.js";
import { PETS, ROY, SHOPUI, SHOP_DEEP, SHOP_EMO, SHOP_FAM, SHOP_RAR, petFollow, petOf, petPrice, petStock, shopLeave } from "../shop/shop.js";
import { PN, pnAsk, pnDraw, pnH, pnLog, pnRank, pnSection } from "./panel.js";
import { pnPic } from "./panel-images.js";
import { PN_PAGE, pnFind, pnPaged, pnSearch, pnSeg } from "./panel-access.js";

/* ---------- admin panel, « Ajouts »: one switch an emote, a land, a pet, a paid piece of outfit (PLAN-PROD § 9) ----------
   Four positions: off, me, the testers, everyone. The switch says who SEES the thing, everywhere (wheel, shop, wardrobe); whoever owns it
   keeps it and finds it again when it is switched back. Prod: a table (kind, id, level) read with the world's snapshot; the server refuses
   an emote or a purchase the sender may not see.
   Mockup: emotes, pets and outfits really leave the wheel and the shop; a land's switch is kept and logged only (the land stays walkable). */
const PN_LV = [[4, "Éteint"], [3, "Moi"], [2, "Testeurs"], [1, "Tous"]], pnLvName = (n) => PN_LV.find((l) => l[0] === n)[1];
const pnLv = (key) => PN.s.sw[key] ?? 1;
// called by the wheel (85-emotes2-premium.js) and the shop (89-shop.js); true before the panel exists
export function pnOn(kind, id) { return !PN?.s?.sw || pnRank() >= (PN.s.sw[kind + ":" + id] ?? 1); }
// a section of the shop with nothing left to show is « bientôt », like the outfits without figures (shopShut, 89-shop.js)
export function pnShut(id) { return id === "familiers" ? !SHOP_FAM.length : id === "emotes" ? !SHOP_EMO.some(([, , L]) => L.some((d) => pnOn("emote", d.id))) : false; }
// the shop and the wardrobe read SHOP_FAM and WITEMS wherever they list things: both are refilled in place from the full lists (PN.fam, PN.fit)
function pnSwApply() {
  const sig = Object.keys(PN.s.sw).length ? pnRank() + JSON.stringify(PN.s.sw) : ""; if (sig === (PN.swSig ?? "")) return; PN.swSig = sig;
  SHOP_FAM.splice(0, SHOP_FAM.length, ...PN.fam.filter((f) => pnOn("pet", f.id)));
  for (const sl of GARDE_SLOTS) WITEMS[sl.id].splice(0, WITEMS[sl.id].length, ...PN.fit[sl.id].filter((x) => !x.rar || pnOn("outfit", sl.id + ":" + x.id)));
  if (ROY.st.pet && !petOf(ROY.st.pet)) petFollow(null); // the pet at your heels was switched off: it goes home, it is still yours
  if (!petOf(SHOPUI.pick.familiers)) SHOPUI.pick.familiers = (SHOP_FAM.find((f) => petPrice(f)) ?? SHOP_FAM[0])?.id ?? null;
  if (!pnOn("emote", SHOPUI.pick.emotes)) SHOPUI.pick.emotes = SHOP_EMO.flatMap(([, , L]) => L).find((d) => pnOn("emote", d.id))?.id ?? SHOPUI.pick.emotes;
  if (SHOPUI.open && SHOPUI.open !== "bourse") shopLeave();
  // the pets standing in the shop, and a picture for one that comes back
  PETS.disp = null; petStock(false); petStock(!!PETS.near); if (PETS.picsDone && SHOP_FAM.some((f) => !PETS.pics[f.id])) PETS.picsDone = false;
  document.body.dataset.pnsw = JSON.stringify({ pets: SHOP_FAM.length, emotes: emoPages().reduce((n, p) => n + p.list.length, 0), fits: GARDE_SLOTS.reduce((n, sl) => n + WITEMS[sl.id].filter((x) => x.rar).length, 0) });
}

// what has a switch, by family. tag: its group or rarity, col: that group's colour
function pnAjoutList(kind) {
  if (kind === "emote") return [["De base", "#ff4757", EMOTES], ...SHOP_EMO.map(([, n, L, c]) => [n, c, L])].flatMap(([tag, col, L]) => L.map((d) => ({ key: "emote:" + d.id, name: d.name, tag, col })));
  if (kind === "zone") return ZONES.map((z) => ({ key: "zone:" + z.id, name: z.name, tag: `${z.subs.length} ${z.subs.length > 1 ? "lieux" : "lieu"}`, col: "#8d8d98" }));
  if (kind === "pet") return PN.fam.map((f) => ({ key: "pet:" + f.id, name: f.name, tag: SHOP_RAR[f.rar].name, col: SHOP_DEEP[f.rar][0] }));
  return GARDE_SLOTS.flatMap((sl) => PN.fit[sl.id].filter((x) => x.rar).map((x) => ({ key: `outfit:${sl.id}:${x.id}`, name: x.name, tag: `${sl.name}, ${SHOP_RAR[x.rar].name.toLowerCase()}`, col: SHOP_DEEP[x.rar][0] })));
}
const PN_KIND = [["emote", "Émotes"], ["zone", "Contrées"], ["pet", "Familiers"], ["outfit", "Tenues"]];
function pnAjouts() {
  const kind = PN.ui.ak ?? "emote", A = pnAjoutList(kind), only = PN.ui.af === "1", L = pnFind(A.filter((x) => !only || pnLv(x.key) > 1), PN.ui.qa, (x) => x.name + " " + x.tag);
  const held = (k) => PN_KIND.map(([id]) => pnAjoutList(id).filter((x) => pnLv(x.key) > 1).length)[PN_KIND.findIndex((x) => x[0] === k)];
  return pnH`<h3>Ajouts</h3><div class="pn-tabs" role="group">${PN_KIND.map(([id, l]) => pnH`<button data-a="ak" data-v="${id}" data-f="ak-${id}" aria-pressed="${kind === id}">${l}<b>${fr(pnAjoutList(id).length)}</b>${held(id) ? pnH`<i class="pn-n">${held(id)}</i>` : ""}</button>`)}</div>
<div class="pn-bar">${pnSeg("af", only ? "1" : "0", [["0", "Tout"], ["1", `Pas encore pour tous (${fr(A.filter((x) => pnLv(x.key) > 1).length)})`]], "af")}${pnSearch("qa", "pa", "Chercher un nom")}</div>
<div class="pn-list pn-sw">${pnPaged("pa", L, (x) => pnH`<div class="pn-li" data-f="li-${x.key}">${pnPic(x.key)}<b>${x.name}<i class="pn-rar" data-col="${x.col}">${x.tag}</i></b><span class="pn-lv" role="group" aria-label="${x.name}">${PN_LV.map(([n, l]) => pnH`<button data-a="lv" data-k="${x.key}" data-v="${n}" data-f="lv-${x.key}-${n}" aria-pressed="${pnLv(x.key) === n}">${l}</button>`)}</span></div>`, only ? "Tout est ouvert à tous" : "Rien à ce nom")}</div>`;
}

export function init() {
PN.onAccess.push(pnSwApply);
pnSection("ajouts", pnAjouts, {
  ak(el) { PN.ui.ak = el.dataset.v; PN.ui.pa = PN_PAGE; pnDraw(); },
  af(el) { PN.ui.af = el.dataset.v; PN.ui.pa = PN_PAGE; pnDraw(); },
  lv(el) {
    const key = el.dataset.k, to = +el.dataset.v, was = pnLv(key); if (to === was) return;
    const name = pnAjoutList(key.split(":")[0]).find((x) => x.key === key).name, have = PN.players.filter((p) => p.own.includes(key)).length;
    const run = () => { if (to === 1) Reflect.deleteProperty(PN.s.sw, key); else PN.s.sw[key] = to; pnLog("ajouts", `${PN_KIND.find((k) => k[0] === key.split(":")[0])[1].replace(/s$/, "")} ${name}`, pnLvName(was), pnLvName(to)); pnSwApply(); };
    // taking something away from people who have it is the one case that asks first
    if (to > was && have) pnAsk(`${name} : ${pnLvName(to).toLowerCase()} ?`, [`${fr(have)} ${have > 1 ? "joueurs l'ont" : "joueur l'a"}. Ils ne le voient plus, ils le gardent.`, "Aucun ROY n'est rendu."], "Appliquer", run); else { run(); pnDraw(); }
  },
});
PN.badge.ajouts = () => Object.keys(PN.s.sw).length;
}
