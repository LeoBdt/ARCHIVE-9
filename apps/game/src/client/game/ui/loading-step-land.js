import { loadPaint, loadStep, preloadSounds } from "./loading-screen.js";
import { LOAD2 } from "./loading2/switch.js";



export async function init() {
// the loading screen (01-loading.js): the sounds start decoding beside the world, then the land is laid
preloadSounds(); loadStep("land"); await loadPaint(); await LOAD2.rest?.();
}
