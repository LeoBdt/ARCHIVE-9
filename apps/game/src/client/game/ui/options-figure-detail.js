import { CHOICES, OPT } from "./options.js";



export function init() {
// « Détail des personnages » in the Options, after « Lissage des bords » (31-zz-grain.js reads OPT.grain every frame: no reload; #grain= wins over it)
OPT.grain = ["a", "b", "c", "bc"].includes(OPT.grain) ? OPT.grain : "b";
CHOICES.splice(CHOICES.findIndex((c) => c[1] === "smooth") + 1, 0, ["Détail des personnages", "grain", [["a", "À plat"], ["b", "Relief partout"], ["c", "Peau dessinée"], ["bc", "Relief de près"]]]);
}
