import { SAVES } from "../../net/saves.ts";
import { $ } from "../engine/boot.js";
import { HASH, S } from "../engine/three-setup.js";
import { audioOn } from "../sound/sound.js";
import { kc } from "../ui/info-sheet.js";
import { player } from "../actors/people.js";
import { mapOpen } from "../camera/views.js";
import { optTab } from "../ui/options.js";
import { ANN, CINE } from "../ui/announce-queue.js";
import { PROGRESS, PROGRESS_KEY, bookOpen, saveProgress } from "../world/places.js";
import { PETS, PIC_BLANK, ROY, SHOPUI, SHOP_DEEP, SHOP_FAM, SHOP_RAR, petFloor, petFollow, petMine, petOf, petPics, petPuff, royFresh, shopEnter, shopHead, shopLeave, shopTile } from "./shop.js";
import { add as addHtml, html, put } from "../../ui/html.ts";

/* ---------- your pets, away from the shop: a small paper to call one or put it away (89-shop.js) ----------
   Only for who owns one: with none, there is no key, no button and no word in the help line. */
// P: read by nobody else; pressed again it closes the paper (89-shop.js, where an open paper keeps the keys)
//  (walking takes ZQSD, WASD and the arrows; the rest: B C E F M R Tab Enter Escape, the digits)
export const PET_KEY = "p";
export const petOwned = () => SHOP_FAM.filter(petMine);
export const petLine = () => (petOwned().length ? html` <kbd>${PET_KEY.toUpperCase()}</kbd> familiers` : "");
let PET_ICON;
export function petPaper() {
  const L = petOwned(), out = ROY.st.pet; if (!L.some((d) => d.id === SHOPUI.pick.mes)) SHOPUI.pick.mes = out ?? L[0]?.id; const pk = SHOPUI.pick.mes, d = petOf(pk); if (!d) return shopHead("Mes familiers", false);
  const tiles = L.map((f) => shopTile(f.id, html`<img data-pic="${f.id}" src="${PETS.pics[f.id] ?? PIC_BLANK}" alt="">`, f.name, f.id === pk, out === f.id ? "Avec toi" : ""));
  return html`${[html`${shopHead("Mes familiers", false)}<div class="list"><div class="tiles">${tiles}</div></div><section class="det" data-css="--r:${SHOP_DEEP[d.rar][0]};--rk:${SHOP_DEEP[d.rar][1]}"><h3>${d.name}<i>${SHOP_RAR[d.rar].name}</i></h3><div class="acts">`,
    html`${out ? html`<button class="b2" data-a="leave">Ranger${out === pk ? "" : " " + petOf(out).name}</button>` : ""}${out === pk ? html`<button class="b1" aria-disabled="true">Avec toi</button>` : html`<button class="b1" data-a="call">Appeler</button>`}</div></section>`]}`;
}
// the pets chosen on a wheel instead (shop/pet-wheel.js, only being tried): it puts here how to open it, and its own line in Options
export const PET_HOOK = { open: null, opts: null };
// held: by its key, which is still down
export const petPick = (held = false) => { audioOn(); petKeyKnown(); if (PET_HOOK.open) { if (!SHOPUI.open && !S.intro && !S.tp && petOwned().length) PET_HOOK.open(held); return; } if (SHOPUI.open === "mes") shopLeave(); else if (!SHOPUI.open && !S.intro && !S.tp && petOwned().length) { petPics(); shopEnter("mes"); } };
// the one you call arrives beside you, on your left, in its puff
export function petCall(id) { const p = player.position, y = player.rotation.y, x = p.x - Math.cos(y) * 0.9, z = p.z + Math.sin(y) * 0.9, at = [x, petFloor(x, z, p.y + 0.5), z]; petFollow(id, at); petPuff(...at); }
// (every frame, from shopTick)
export function petPickTick() { petHintTick(); petPickTick.held = !!S.intro || !!S.tp; const n = petOwned().length, b = SHOPUI.petBtn; if (b.hidden !== !n) b.hidden = !n; if (SHOPUI.open === "mes" && (!n || S.tp || S.intro)) shopLeave(); }

/* --- P, told when it starts to be of use (Léo, 28/12: he did not know the key) ---
   Your first pet, bought or won: a slip of paper under the pets' button of the top bar names the key. It leaves by itself, and comes back
   with the next pet as long as P (or the button) was never used. Until then the help line outdoors, else empty, offers the key too.
   PROGRESS.petKey: "used" once you did; else the number of pets you had when the slip was last shown.
   #pethint: the slip as if the fox had just been bought (nothing is kept) */
const PET_HINT_S = 9; // seconds on screen, read time: a dozen words at 4 a second, and the clerk's own five seconds and a half (shopBuy) that start with it
const PET_HINT_GAP = 26, PET_HINT_SIDE = 20; // px: room for its arrow and its frame, which stands out of it
let petHint;
function petKeyKnown() { petHint.hidden = true; if (PROGRESS.petKey === "used") return; PROGRESS.petKey = "used"; saveProgress(); }
export const petKeyNew = () => PROGRESS.petKey !== "used" && petOwned().length > 0;
function petHintTick() {
  const L = petOwned(), n = L.length, was = PROGRESS.petKey ?? 0;
  if (!petHint.hidden) { if (performance.now() > petHint.until || S.intro || S.tp || SHOPUI.open || mapOpen() || bookOpen()) petHint.hidden = true; return; }
  if (was === "used" || n <= was) return;
  // the shop's paper, a film, an announcement come first
  if (SHOPUI.open || SHOPUI.real || S.intro || S.tp || S.st || S.follow || CINE.cur || ANN.cur || ANN.q.length || mapOpen() || bookOpen() || SHOPUI.petBtn.hidden) return;
  const got = petOf(ROY.st.pet) ?? L.at(-1); PROGRESS.petKey = n; saveProgress(); petPics();
  put(petHint, html`<img src="${PETS.pics[got.id] ?? PET_ICON}" alt=""${PETS.pics[got.id] ? "" : html` data-css="filter:brightness(.2)"`}><div><b>${got.name} est à toi</b><p>${kc(PET_KEY.toUpperCase(), "dk")}${PET_HOOK.open ? "maintenu " : ""}pour l'appeler ou le ranger</p></div>`);
  petHint.hidden = false; petHint.until = performance.now() + PET_HINT_S * 1000;
  // under its button, as far from the bar as the panels are, and in line with their right edge 
  const r = SHOPUI.petBtn.getBoundingClientRect(), w = petHint.offsetWidth, x = Math.max(PET_HINT_SIDE, Math.min(innerWidth - w - PET_HINT_SIDE, r.left + r.width / 2 - w / 2)); petHint.style.left = Math.round(x) + "px"; petHint.style.top = Math.round(r.bottom + PET_HINT_GAP) + "px"; petHint.style.setProperty("--a", Math.round(Math.max(10, Math.min(w - 22, r.left + r.width / 2 - x - 6))) + "px");
}

// Options, beside the emotes' keys: the same one
export function optsPets() {
  if (optTab !== "choix" || !petOwned().length) return; const at = $("#gwear")?.closest(".row")?.previousElementSibling ?? $("#opts .dev"); addHtml(at, html`<h3>Familiers</h3><div class="emol"><span>${kc(PET_KEY.toUpperCase())}${PET_HOOK.open ? "maintenu, puis" : ""} appeler ou ranger un familier</span></div>${PET_HOOK.opts?.()}`, "beforebegin");
}

export function init() {
PET_ICON = (() => { const M = ["............", "...HH..HH...", "...HH..HH...", ".HH.H..H.HH.", ".HH......HH.", ".H..HHHH..H.", "...HHHHHH...", "..HHHHHHHH..", "..HHHHHHHH..", "..HHH..HHH..", "............", "............"]; const c = document.createElement("canvas"); c.width = c.height = 12; const g = c.getContext("2d"); g.fillStyle = "#e9e9ee"; M.forEach((r, j) => [...r].forEach((k, i) => { if (k === "H") g.fillRect(i, j, 1, 1); })); return c.toDataURL(); })();
SHOPUI.pick.mes = null;
{
  const b = (SHOPUI.petBtn = document.createElement("button")); b.id = "bpet"; b.hidden = true; b.dataset.l = "Familiers"; put(b, html`<img class="coin" src="${PET_ICON}" alt=""><span>Familiers</span><kbd>${PET_KEY.toUpperCase()}</kbd>`); SHOPUI.purse.before(b); b.onclick = () => petPick();
  // the paper closes so that you see it come
  SHOPUI.el.addEventListener("click", (e) => {
    if (SHOPUI.open !== "mes" || e.target.closest("[data-a]")?.dataset.a !== "call") return;
    const id = SHOPUI.pick.mes; shopLeave(); petCall(id);
  });
  addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== PET_KEY || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    // (the key that cuts the arrival short reaches the game too: it opens nothing)
    if (!SHOPUI.open && !petPickTick.held && !mapOpen() && !bookOpen()) petPick(true);
  }, true);
} // seconds on screen, read time: a dozen words at 4 a second, and the clerk's own five seconds and a half (shopBuy) that start with it
petHint = document.createElement("div"); petHint.id = "pethint"; petHint.hidden = true; document.body.append(petHint);
try { PROGRESS.petKey = JSON.parse(SAVES.read(PROGRESS_KEY) ?? "null")?.petKey; } catch { /* no readable save: the default key */ }
if (/[#&]pethint/.test(HASH)) { ROY.sim = true; ROY.st = { ...royFresh(), own: { pet: ["renard"], emote: [] }, pet: "renard" }; delete PROGRESS.petKey; }
}
