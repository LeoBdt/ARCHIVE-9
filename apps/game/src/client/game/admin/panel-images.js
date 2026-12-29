import { skinV2 } from "../actors/wear-figure.js";
import { wearSkinOf } from "../actors/wear-skins.js";
import { looks, mockAvatar } from "../actors/member-looks.js";
import { ZONES } from "../world/places.js";
import { MAP, MW, mapShot } from "../ui/map.js";
import { emoDef } from "../emotes/emotes.js";
import { emoIcon } from "../ui/window-looks-late.js";
import { GARDE_SLOTS, GARDE_VUES } from "../ui/wardrobe-views.js";
import { FIT, PETS, PIC_BLANK, ROY_PIC, fitBase, fitPic, petPics } from "../shop/shop.js";
import { PN, PnSafe, pnH } from "./panel.js";
import { pnCatalog } from "./panel-players.js";

/* ---------- admin panel, the pictures: what a line is about is shown, by the picture the game already has of it ----------
   An emote: its icon on the wheel. A pet, a piece of outfit: its tile in the shop (89-shop.js), drawn a few a frame, blank until then.
   A land: the kingdom's map cut around it. A member: his Discord avatar (prod: avatarUrl, as the site), and the character drawn from it. */
const pnImg = (cls, url, pic) => pnH`<img class="pn-pic ${cls}" src="${url}" ${pic ? pnH`data-pic="${pic}"` : ""} alt="">`;
const PN_AVA = new Map(), PN_LAND = new Map();
export const pnAva = (name) => { let u = PN_AVA.get(name); if (!u) PN_AVA.set(name, (u = looks(name)?.url ?? mockAvatar(name).toDataURL())); return pnImg("ava", u); };
export const pnChar = (name) => pnImg("", GARDE_VUES.thumb(skinV2(wearSkinOf(name)), "pn|" + name, 84, 84, "head", 0.4));
// the map from above, taken once (80-map.js): 70 m around the land's middle, what tells one from another at 40 px
const LAND_M = 70;
function pnLand(z) {
  let u = PN_LAND.get(z.id); if (u) return pnImg("", u);
  if (!MAP.img) mapShot();
  const k = MAP.img.width / MW, n = LAND_M * k, c = document.createElement("canvas"), at = (v) => Math.max(0, Math.min(MAP.img.width - n, (v + MW / 2) * k - n / 2)); c.width = c.height = 80;
  const g = c.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(MAP.img, at(z.at[0]), at(z.at[1]), n, n, 0, 0, 80, 80); PN_LAND.set(z.id, (u = c.toDataURL())); return pnImg("", u);
}
export const pnIcon = (rows) => pnH`<i class="pn-pic ico">${new PnSafe(emoIcon(rows))}</i>`; // (drawn from the game's own table of points, never from what someone wrote)
// key: "emote:id", "pet:id", "outfit:slot:id", "zone:id"
export function pnPic(key) {
  const [k, a, b] = key.split(":");
  if (k === "emote") { const d = emoDef(a); return d?.icon ? pnIcon(d.icon) : ""; }
  if (k === "zone") return pnLand(ZONES.find((z) => z.id === a));
  if (k === "pet") { petPics(); return pnImg("", PETS.pics[a] ?? PIC_BLANK, a); }
  const sl = GARDE_SLOTS.find((x) => x.id === a), it = PN.fit[a]?.find((x) => x.id === b); if (!it) return "";
  if (!FIT.base) fitBase(); return pnImg("", fitPic({ key: a + ":" + b, sl, it }));
}
// a movement says what it paid for by its name: back to the thing. A secret pays: the coin
let pnByName = null;
export function pnMovePic(m) { if (m.kind === "gain") return pnImg("coin", ROY_PIC); pnByName ??= new Map(pnCatalog().flatMap(([, L]) => L.map((k) => [PN.label(k), k]))); const k = pnByName.get(m.reason) ?? pnByName.get("Émote " + m.reason); return k ? pnPic(k) : pnImg("coin", ROY_PIC); }
export const PN_WX = {
  "": ["...........", ".....#.....", ".....#.....", ".#########.", ".#.......#.", ".#.##.##.#.", ".#.......#.", ".#..###..#.", ".#.......#.", ".#########.", "..........."],
  clair: [".....#.....", ".#...#...#.", "..#.....#..", "....###....", "...#####...", "##.#####.##", "...#####...", "....###....", "..#.....#..", ".#...#...#.", ".....#....."],
  voile: ["...........", "...........", "....###....", "...#####...", ".#########.", "###########", "...........", ".#########.", "...........", "...#####...", "..........."],
  pluie: ["....###....", "...#####...", ".#########.", "###########", "...........", ".#...#...#.", ".#...#...#.", "...........", "...#...#...", "...#...#...", "..........."],
  orage: ["....###....", "...#####...", ".#########.", "###########", "......#....", ".....#.....", "....####...", "......#....", ".....#.....", "....#......", "..........."],
};
