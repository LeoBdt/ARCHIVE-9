/* The cabinet of the last bench in the workshop: a tile for every drawer of the memory, and its front is 1.8 by 1 m. Up to eight, four a row, as it was drawn;
   past that, the columns that give the biggest squares with all of them inside the frame. */
const W = 1.67, H = 0.84; // what the tiles may cover, from the first one's corner
export function drawerFit(n) {
  if (n <= 8) return { cols: 4, step: [0.43, 0.46], side: 0.38 };
  let best = { cols: n, pitch: 0 };
  for (let cols = 1; cols <= n; cols++) { const pitch = Math.min(W / cols, H / Math.ceil(n / cols)); if (pitch > best.pitch) best = { cols, pitch }; }
  return { cols: best.cols, step: [W / best.cols, H / Math.ceil(n / best.cols)], side: best.pitch * 0.88 };
}
