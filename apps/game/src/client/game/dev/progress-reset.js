import { hk } from "../ui/pointing.js";
import { OPT } from "../ui/options.js";
import { resetProgress } from "../world/places.js";

/* ---------- the mockup's own tools (Options, « Dev (maquette) »): none of it exists in the real game ---------- */

export function init() {
// test hooks: #dev = journeys from the map always open (this load only), #reset = starts from an empty progress
if (hk("dev")) OPT.devFly = true;
if (hk("reset")) resetProgress();
}
