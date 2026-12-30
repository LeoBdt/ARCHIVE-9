import { HASH, S, hv } from "../engine/three-setup.js";
import { salons } from "../data/flows.js";
import { mapOpen } from "../camera/views.js";
import { PLACES } from "../ui/map.js";
import { MAP3 } from "../ui/map-relief.js";
import { VOL } from "../camera/bird-flight.js";
import { renameHouse } from "../world/town-life.js";



export function init() {
/* ---------- test hook: #mapcheck = what the relief map draws, counted (body[data-mapcheck]); with salons=N, salon=new, mapknow=all ----------
   places: the game's PLACES · pins: drawn (known: tall and coloured, studs: grey) · minPx: the smallest distance between two pin heads, in px of
   the 640 px map as it opens (minPxTilted: turned and tilted as far as it goes) · offMap: pins outside the picture · builds, shots: how often the
   model and its two shots were made · live: a house renamed while the map is open (89-town-life.js) is a new model with the new name */
if (/[#&]mapcheck/.test(HASH)) setTimeout(() => {
  const out = MAP3.check(), b = salons()[0];
  if (b && typeof renameHouse === "function") { const n0 = MAP3.builds; renameHouse(b, "🧪┃essai-carte"); MAP3.draw(); out.live = { builds: MAP3.builds - n0, name: PLACES.find((p) => p[2] === b)?.[0] }; }
  // mapclick=part of a name: the mouse goes to that pin (the frame names it), then clicks (the bird takes you there: with #dev, else the frame says what is missing)
  if (hv("mapclick")) {
    const at = MAP3.pinAt(decodeURIComponent(hv("mapclick"))), el = document.querySelector("#map3box"), ev = (type) => el.dispatchEvent(new PointerEvent(type, { clientX: at[0], clientY: at[1], pointerId: 1, bubbles: true }));
    ev("pointermove"); out.click = { hover: MAP3.hovered(), panel: document.querySelector("#maphv").textContent }; ev("pointerdown"); ev("pointerup");
    Object.assign(out.click, { flying: !!S.tp?.vol, to: VOL.trip?.name ?? null, mapOpen: mapOpen(), after: document.querySelector("#maphv").textContent });
  }
  document.body.dataset.mapcheck = JSON.stringify(out);
}, 500);
}
