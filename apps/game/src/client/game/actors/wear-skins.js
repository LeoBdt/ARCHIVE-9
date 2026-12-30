import { pick, rng } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { BOTS, seedOf } from "../data/server-data.js";
import { HASH, S, add, cam, hv } from "../engine/three-setup.js";
import { unit } from "./units.js";
import { FIG_SCARF, FIG_TROUSERS } from "./figures.js";
import { grainOf } from "./figures-grain.js";
import { WITEMS } from "./wear-pieces.js";
import { wearFigure } from "./wear-figure.js";
import { WEAR_SAVE } from "./wear-player.js";
import { looks } from "./member-looks.js";
import { player } from "./people.js";

/* ---------- who wears what: the skin of everyone the game draws, and the builder the game calls (person()) ----------
   prod: a member's skin is the JSON saved with his account (the wardrobe, another lot); until he has one, it is read from his avatar.
   Here: a member, a visitor, you: what the game drew from the avatar and the name until now (48-looks.js, 31-figures.js: same colours, same
   clothes, same accessory), as a v2 skin. The bots, the ARCHIVE units and the two visitors have a skin written below.
   */
// the member bots: the grey shell and the blue light they had, their picture on the screen (prod: shell and trim read from the avatar)
const WEAR_BOTS = { Glyphrain: { antenna: "single" }, "Cum Slayer": { antenna: "double" } };
// the two visitors (other players: they have been through the wardrobe): what the name drew, and a piece or two of their own
const WEAR_MORE = { "Zoé": { hair: { shape: "ponytail" }, shoes: "boots" }, Tom: { beard: "moustache", shoes: "clogs", shoeColor: "#6b4527" } };

export function wearSkinOf(name, shirt) {
  if (BOTS.has(name)) return { kind: "bot", shell: "#8d8d98", trim: "#7cc4ff", antenna: "single", face: name, ...WEAR_BOTS[name] };
  if (name.startsWith("Foule ")) return wearMix(name);
  if (name === "toi" && WEAR_SAVE.skin) return WEAR_SAVE.skin; // what the player saved in his wardrobe: 32-wear-6-joueur.js
  // as figPerson drew him (31-figures.js): the same draws from the same name, in the same order
  const lk = looks(name), r = rng(seedOf(name)), hr = rng(seedOf(name) + 3);
  const skin = lk?.skin ?? pick(["#f1c9a5", "#e0ac85", "#c68863", "#8d5a3b", "#5c3a24"], r), hair = lk?.hair ?? pick(["#2b1d14", "#5a3a1e", "#a8642b", "#e3c16f", "#1a1a20"], r);
  shirt = lk?.shirt ?? shirt ?? pick(["#2a3a5c", "#3d2a4f", "#1f4a40", "#5a2a2a", "#4a4020", "#26404f", "#b3202f"], r);
  const pants = pick(FIG_TROUSERS, hr), style = Math.floor(hr() * 3), part = hr() < 0.5 ? -1 : 1, extra = Math.floor(hr() * 4), acc = extra === 1 ? pick(FIG_SCARF, hr) : "#b3202f";
  const s = { v: 2, skin, hair: { color: hair, shape: "short", part }, top: { color: shirt, style: ["waistcoat", "tunic", "braces"][style] }, trousers: pants, head: extra === 0 ? "hat" : "none", extra: ["none", "scarf", "apron", "satchel"][extra], accent: acc, accent2: acc };
  const m = WEAR_MORE[name]; return m ? { ...s, ...m, hair: { ...s.hair, ...m.hair } } : s;
}
// #foule=N (31-zz-grain.js): the crowd wears everything, a mix drawn from the name, to see a square full of dressed players and what it costs
function wearMix(name) {
  const r = rng(seedOf(name) + 17), of = (slot, p) => (r() < p ? pick(WITEMS[slot], r).id : WITEMS[slot][0].id), C = ["#b3202f", "#1d4f7a", "#1f6a45", "#7a5400", "#7a5ab8", "#e0782a", "#2a8a8a", "#c2527a", "#e9e4d6", "#26404f"];
  return { v: 2, skin: pick(["#f1c9a5", "#e0ac85", "#c68863", "#8d5a3b", "#5c3a24"], r), hair: { color: pick(["#2b1d14", "#5a3a1e", "#a8642b", "#e3c16f", "#1a1a20", "#8a2a33", "#c9c9d2"], r), shape: of("hair", 1), part: r() < 0.5 ? -1 : 1 },
    beard: of("beard", 0.3), glasses: of("glasses", 0.25), head: of("head", 0.45), top: { color: pick(C, r), style: of("top", 1) }, legs: of("legs", 1), trousers: pick(FIG_TROUSERS, r), shoes: of("shoes", 1), shoeColor: pick(["#2a2018", "#6b4527", "#16161c", "#8a2a33"], r),
    extra: of("extra", 0.5), back: of("back", 0.4), accent: pick(C, r), accent2: pick(C, r) };
}

// person() (50-people.js) hands over to this one
export function wearPerson(name, shirt) { const g = wearFigure(wearSkinOf(name, shirt)); g.userData.name = name; return grainOf(g); }

export function init() {
// #wearshow: a line-up before you, to look at them at once (captures): the nine units, the two bots, you and the visitors, then one figure per
// piece that was redrawn or that moves. #wearshow=dos: the same, seen from behind
if ((new RegExp("(?:^#|&)wearshow(?:[=&]|$)").test(HASH))) { const wsT = setInterval(() => {
  try { if (GATEKEEP.on) return; } catch { return; } clearInterval(wsT);
  // two rows between you and the camera, which comes closer and looks down (20 m, 0.42 rad: the nearer row, 17 m long, is 12 m away and fits
  // the picture's width; 5 m between the rows, so a figure of 2 m does not hide the one behind)
  S.dist = S.cd = 20; S.pitch = S.cp = 0.42;
  const { x, y, z } = player.position, dx = Math.sin(S.yaw), dz = Math.cos(S.yaw), dir = Math.hypot(cam.position.x - x, cam.position.z - z) > 0.5 ? Math.atan2(cam.position.x - x, cam.position.z - z) : Math.atan2(dx, dz);
  const rot = dir + (hv("wearshow") === "dos" ? Math.PI : 0), ux = Math.sin(dir), uz = Math.cos(dir), base = { skin: "#e0ac85", hair: { color: "#5a3a1e", shape: "short", part: 1 }, top: { color: "#2a3a5c", style: "tunic" }, accent: "#b3202f", accent2: "#b3202f" };
  const put = (o, i, row) => { const side = (i - 7) * 1.2, out = 1.2 + row * 5; o.position.set(x + ux * out + uz * side, y, z + uz * out - ux * side); o.rotation.y = rot; add(o); };
  for (let n = 1; n <= 9; n++) put(unit(n), n - 1, 0);
  [...BOTS, "toi", "Zoé", "Tom"].forEach((n, i) => put(wearPerson(n, { toi: "#ff4757", "Zoé": "#4aa3ff", Tom: "#3ddc84" }[n]), 9 + i * 0.9, 0));
  [{ extra: "flower" }, { extra: "medal" }, { extra: "bowtie" }, { extra: "bandolier" }, { legs: "skirt", trousers: "#7a5ab8" }, { shoes: "winged", legs: "shorts" }, { top: { color: "#26404f", style: "coat" } }, { back: "angel" }, { back: "fairy", accent2: "#7a5ab8" }, { back: "dragon" }, { back: "cape" }, { extra: "scarf" }, { extra: "lantern" }, { head: "halo" }, { head: "helm" }]
    .forEach((m, i) => put(grainOf(wearFigure({ ...base, ...m })), i, 1));
}, 200); }
}
