import { loadPaint, loadStep, preloadSounds } from "./loading-screen.js";
import { LOADER } from "./loading/loader.js";



export async function init() {
// the loading screen (01-loading.js): the sounds start decoding beside the world, then the land is laid
preloadSounds(); loadStep("land"); await loadPaint(); await LOADER.rest();
}
