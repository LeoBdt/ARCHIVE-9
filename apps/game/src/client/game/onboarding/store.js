import { PROGRESS } from "../world/places.js";
import { WEAR_SAVE } from "../actors/wear-player.js";
import { merged, parse } from "./state.ts";

/* ---------- where the first minutes are kept: this browser, like the purse they pay into ----------
   `known` is read from the character and the discoveries, which the account keeps: on another machine you are not new. */
const KEY = "a9-accueil";
export function load() { try { return parse(localStorage.getItem(KEY)); } catch { return null; } }
/** Another window of the same person may have gone further: what it did is kept. A replay starts over on purpose. */
export function save(state, over = false) {
  const kept = over ? state : merged(state, load());
  try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* storage refused: kept for this visit only */ }
  return kept;
}
export const known = () => !!WEAR_SAVE.entree || Object.keys(PROGRESS.zones).length > 0;
