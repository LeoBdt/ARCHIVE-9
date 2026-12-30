import { loadPaint, loadStep } from "./loading-screen.js";



export async function init() {
// the loading screen: the land around, its nature, the people, the flows
loadStep("around"); await loadPaint();
}
