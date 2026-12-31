// Where everything stands, in art pixels, for a window: the drawing (worker) and the page's texts (screen.js) share it.
// s: screen pixels per art pixel, always whole, so every pixel of the drawing is a sharp square whatever the display's density.
export const STEPS = ["engine", "land", "castle", "around", "image", "sounds"];
export function layout(w, h, dpr) {
  const dw = w * dpr, dh = h * dpr, s = Math.max(1, Math.round(1.6 * dpr), Math.min(Math.floor(dw / 176), Math.round(dh / 270)));
  const W = Math.ceil(dw / s), H = Math.ceil(dh / s), u = s / dpr, fs = Math.round(Math.min(20, Math.max(12, 4.4 * u)));
  const line = Math.round(fs * 1.5), ticket = Math.ceil((6 * line + 22) / u), mouth = Math.max(26, Math.ceil(50 / u));
  const rest = 14 + 20 + mouth + 10 + ticket; // antenna, forehead, mouth, slot and chin, the paper
  let vh = Math.round(Math.min(H * 0.45, H - rest - 8)); vh = Math.max(48, Math.min(vh, Math.round((W - 32) * 0.62)));
  const hw = Math.min(W - 12, Math.round((vh * 2.5) / 2) * 2 + 20), hx = Math.floor((W - hw) / 2), hy = 14 + Math.max(3, Math.floor((H - rest - vh) * 0.42));
  const v = { x: hx + 10, y: hy + 20, w: hw - 20, h: vh }, m = { x: hx + 10, y: v.y + vh + 5, w: hw - 20, h: mouth };
  // Silkscreen is drawn on eight rows: only sizes in eights keep its pixels square
  const silk = u >= 4 ? 24 : 16, button = Math.min(u >= 4 ? 32 : 24, 8 * Math.floor((hw * u) / 150));
  return { s, u, W, H, fs, line, silk, button, dpr, head: { x: hx, y: hy, w: hw, h: 20 + vh + 5 + mouth + 10 }, v, m, slot: { x: Math.floor(W / 2 - Math.min(hw - 28, (28.5 * fs) / u) / 2), y: m.y + mouth + 3, w: Math.floor(Math.min(hw - 28, (28.5 * fs) / u)) }, ticket };
}
