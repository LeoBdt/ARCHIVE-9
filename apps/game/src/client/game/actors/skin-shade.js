import { sh } from "../engine/three-setup.js";

/* ---------- the shade of a skin, for any colour (Léo, 28/12: five tones and a free colour) ----------
   A shade is the skin darkened; on a skin already near black there is nothing left to darken and nose, mouth and ears vanish. Under the darkest of
   the five tones (#5c3a24, luma 65) the same step goes towards white instead: 0.7 of it, 18 to 68 levels of 255 on pure black (half of that left the
   nose unseen). The five tones, and anything lighter, are drawn as before. */
const SKIN_LUMA = 65;
export const skSh = (sk, k) => {
  const n = parseInt(String(sk).slice(1), 16), v = [n >> 16, (n >> 8) & 255, n & 255]; if (0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2] >= SKIN_LUMA) return sh(sk, k);
  const t = Math.abs(1 - k) * 0.7; return "#" + v.map((x) => Math.round(x + (255 - x) * t).toString(16).padStart(2, "0")).join("");
};
