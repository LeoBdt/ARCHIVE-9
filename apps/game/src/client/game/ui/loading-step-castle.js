import { loadPaint, loadStep } from "./loading-screen.js";



export async function init() {
// the loading screen: the castle and the salons
loadStep("castle"); await loadPaint();
}
