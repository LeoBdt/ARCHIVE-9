import "../../style-ui2.css";
import "../../style-ui2-journey.css";
import { addRules } from "../../ui/html.ts";
import { cap, iron, leather, paperTile, plate, slateTile, clothTile } from "./art.js";
import { GEM_GOLD, GEM_RED, gemPic, smallGem, smallSocket } from "./gem.js";
import { iconRules } from "./icons.js";
import "./motion.js";

/* The interface's kit: `ui2` on the page's root, its rules (style-ui2.css), its pictures as variables of the root. */
const url = (s) => `url(${s})`;
const SHEETS = [
  // frames
  () => [`--f-iron:${url(iron())}`, `--f-iron-gold:${url(iron({ hi: "h", mid: "G", lo: "o", stud: "r" }))}`, `--f-iron-red:${url(iron({ hi: "P", mid: "r", lo: "d", stud: "G" }))}`, `--f-leather:${url(leather())}`, `--f-leather-bare:${url(leather(false))}`],
  () => [`--f-plate:${url(plate())}`, `--f-plate-red:${url(plate({ hi: "r", lo: "d" }))}`, `--f-plate-cyan:${url(plate({ hi: "y", lo: "Y" }))}`, `--f-plate-gold:${url(plate({ hi: "G", lo: "o" }))}`, `--f-plate-green:${url(plate({ hi: "#3ddc84", lo: "#1f8a50" }))}`, `--f-plate-dim:${url(plate({ hi: "s", lo: "l" }))}`, `--f-plate-wine:${url(plate({ hi: "d", lo: "D", line: "a" }))}`, `--f-plate-paper:${url(plate({ hi: "C", lo: "e", line: "a" }))}`, `--f-slot-l:${url(plate({ hi: "t", lo: "s" }))}`, `--f-slot:${url(plate({ hi: "k", lo: "l", line: "k" }))}`],
  // buttons and key caps: a face, its skirt; -d pressed
  ...Object.entries({
    ink: { face: "#1c1c24", hi: "t", lo: "l", skirt: "s" }, light: { face: "W", hi: "w", lo: "S", skirt: "s" }, red: { face: "r", hi: "P", lo: "R", skirt: "d" }, cyan: { face: "y", hi: "#c9faff", lo: "#3cc4d6", skirt: "Y" },
    gold: { face: "G", hi: "h", lo: "g", skirt: "o" }, green: { face: "#3ddc84", hi: "#a8f0c8", lo: "#2bb96b", skirt: "#1f8a50" }, dark: { face: "l", hi: "t", lo: "i", skirt: "k" }, paper: { face: "#fbf8ee", hi: "w", lo: "#e4dcc4", edge: "a", skirt: "e" }, bark: { face: "#26221d", hi: "b", lo: "#14110e", edge: "k", skirt: "#8a6a3a" }, wine: { face: "d", hi: "R", lo: "D", edge: "k", skirt: "#3a0c12" },
  }).map(([k, o]) => () => [`--b-${k}:${url(cap(o))}`, `--b-${k}-d:${url(cap({ ...o, down: true }))}`]),
  // grounds
  () => [`--t-paper:${url(paperTile())}`, `--t-page:${url(paperTile("#f3eedf", "#ebe4d1", "#f9f5e9"))}`, `--t-page2:${url(paperTile("#ded7c4", "#d4ccb6", "#e6dfcd"))}`, `--t-slate:${url(slateTile())}`, `--t-cloth:${url(clothTile())}`],
  // the diamond
  () => [`--g-red:${url(gemPic({ tones: GEM_RED.tones }))}`, `--g-gold:${url(gemPic({ tones: GEM_GOLD.tones }))}`, `--g-s-red:${url(smallGem(GEM_RED))}`, `--g-s-gold:${url(smallGem(GEM_GOLD))}`, `--g-s-none:${url(smallSocket("b"))}`, `--g-s-white:${url(smallSocket("W"))}`, `--g-s-steel:${url(smallSocket("s"))}`, `--g-s-hot:${url(smallSocket("r"))}`],
  ...iconRules(),
];
document.documentElement.classList.add("ui2");
/** Its pictures, drawn one after the other under the loading screen. */
export function* init() { const all = []; for (const sheet of SHEETS) { all.push(...sheet()); yield; } addRules(`:root{${all.join(";")}}`); }
