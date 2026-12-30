// Pixels drawn in code: every frame, icon and texture of the interface comes from here, on one grid: 1 art pixel = 2 px of the page.
// They are written four times bigger and shown at half that size, so an art pixel falls on whole pixels at 1x and 2x.
export const INK = {
  k: "#0a0a0d", // outline
  n: "#0d0d12", // the windows' ink
  p: "#16161c",
  i: "#26262f",
  l: "#33333b",
  s: "#8d8d98", // steel, from dark to light
  t: "#6b6b78",
  u: "#a9a9b8",
  S: "#c9c9d4",
  W: "#e9e9ee",
  w: "#ffffff",
  c: "#e9e4d6", // paper
  C: "#f3eedf",
  e: "#c9b98f",
  b: "#5a3a1e", // leather
  B: "#8a5a2e",
  a: "#3d2612",
  R: "#b3202f", // reds
  r: "#ff4757",
  P: "#ff8a94",
  d: "#8a1f2b",
  D: "#5e141d",
  g: "#d9a520", // gold
  G: "#f5d76e",
  h: "#fff3c4",
  o: "#a87a10",
  y: "#5ef1ff", // what can be clicked
  Y: "#2a9fb0",
  E: "#3ddc84",
  F: "#1f8a50",
  m: "#4aa3ff",
  M: "#2a5f9e",
  v: "#c4a0ff",
};
const ART = 4;

/** A canvas of w × h art pixels, drawn by draw(dot) with dot(x, y, colour), as a PNG address. */
export function paint(w, h, draw) {
  const small = document.createElement("canvas");
  small.width = w; small.height = h;
  const g = small.getContext("2d");
  draw((x, y, color, n = 1, m = 1) => { if (!color) return; g.fillStyle = INK[color] ?? color; g.fillRect(x, y, n, m); }, g);
  const big = document.createElement("canvas");
  big.width = w * ART; big.height = h * ART;
  const b = big.getContext("2d");
  b.imageSmoothingEnabled = false; b.drawImage(small, 0, 0, w * ART, h * ART);
  return big.toDataURL();
}
/** Rows of letters (INK, "." is empty) as a PNG address. */
export const sprite = (rows, swap = {}) => paint(rows[0].length, rows.length, (dot) => rows.forEach((row, y) => [...row].forEach((c, x) => c !== "." && dot(x, y, swap[c] ?? c))));

/* --- frames: nine-slice pictures for border-image (their slices are art pixels × 4) --- */
// how far a pixel is from the edge, and whether a stepped corner of `cut` pixels takes it away
const ring = (x, y, n, cut) => { const dx = Math.min(x, n - 1 - x), dy = Math.min(y, n - 1 - y); return dx + dy < cut ? -1 : dx + dy === cut && cut ? 0 : Math.min(dx, dy); };
const low = (x, y, n) => x + y >= n; // the lower right half, in the shade

/** An iron window: a black line, a steel edge lit from the top left, an inner shadow; at its corners a riveted plate. */
export const iron = ({ hi = "w", mid = "W", lo = "u", stud = "r", plate = true } = {}) => paint(19, 19, (dot) => {
  const n = 19;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const cx = Math.min(x, n - 1 - x), cy = Math.min(y, n - 1 - y);
    // the edge itself starts one pixel in: the corner plates stand out of it
    if (cx >= 1 && cy >= 1) { const d = Math.min(cx, cy) - 1, s = low(x, y, n); if (d === 0) dot(x, y, "k"); if (d === 1) dot(x, y, s ? lo : mid); if (d === 2) dot(x, y, "k"); }
  }
  if (!plate) return;
  for (const [ox, oy] of [[0, 0], [n - 6, 0], [0, n - 6], [n - 6, n - 6]]) for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
    const d = ring(x, y, 6, 1); if (d < 0) continue;
    dot(ox + x, oy + y, d === 0 ? "k" : x === 1 || y === 1 ? hi : x === 4 || y === 4 ? "s" : "S");
    if (x > 1 && x < 4 && y > 1 && y < 4) dot(ox + x, oy + y, x + y === 4 ? "P" : x + y === 6 ? "d" : stud);
  }
});
/** A small plate: a black line, one lit edge, stepped corners. For chips, tips and tiles. */
export const plate = ({ hi = "W", lo = "u", face = null, line = "k", cut = 1, n = 11 } = {}) => paint(n, n, (dot) => {
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = ring(x, y, n, cut); if (d < 0) continue; if (d === 0) dot(x, y, line); else if (d === 1) dot(x, y, low(x, y, n) ? lo : hi); else if (face) dot(x, y, face); }
});
/** A button or a key cap: a face lit from above on a skirt, `down` = pressed onto it. Slices: 4 4 6 4. */
export const cap = ({ face = "p", hi = "l", lo = "n", edge = "k", skirt = "s", down = false } = {}) => paint(11, 13, (dot) => {
  const w = 11, h = 11, top = down ? 2 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = ring(x, y, w, 1); if (d >= 0) dot(x, y + 2, d === 0 ? edge : skirt); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = ring(x, y, w, 1); if (d < 0) continue; dot(x, y + top, d === 0 ? edge : d === 1 ? (low(x, y, w) ? lo : hi) : face); }
});
/** Leather round a sheet of paper: a black line, the leather and its stitches, a gold corner. */
export const leather = (corner = true) => paint(28, 28, (dot) => {
  const n = 28;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = ring(x, y, n, 1); if (d < 0) continue; const along = Math.min(x, n - 1 - x) === d ? y : x, s = low(x, y, n);
    if (d === 0) dot(x, y, "k"); else if (d === 1) dot(x, y, s ? "a" : "B"); else if (d === 2) dot(x, y, (along + 1) % 5 < 2 ? "e" : "b"); else if (d === 3) dot(x, y, s ? "a" : "b"); else if (d === 4) dot(x, y, s ? "C" : "e");
  }
  if (!corner) return;
  for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
    if (x + y > 9 || x + y < 1) continue; const X = fx ? n - 1 - x : x, Y = fy ? n - 1 - y : y, edge = x === 0 || y === 0 || x + y === 1, lip = x + y === 9;
    dot(X, Y, edge || lip ? "k" : x === 1 || y === 1 ? (fx || fy ? "g" : "G") : x + y === 8 ? "o" : "g");
    if ((x === 3 && y === 2) || (x === 2 && y === 3) || (x === 3 && y === 3)) dot(X, Y, x === y ? "o" : "h");
  }
});

/* --- textures: small tiles, a few tones apart from their ground --- */
const noise = (x, y, s = 1) => { const v = Math.sin(x * 127.1 * s + y * 311.7) * 43758.5453; return v - Math.floor(v); };
export const paperTile = (base = "#e9e4d6", dark = "#e0dac8", light = "#efeadd") => paint(48, 48, (dot) => {
  dot(0, 0, base, 48, 48);
  // short fibres, lying mostly along the sheet
  for (let k = 0; k < 46; k++) { const x = Math.floor(noise(k, 1) * 48), y = Math.floor(noise(k, 2) * 48), n = 1 + Math.floor(noise(k, 3) * 4), c = k % 3 ? dark : light; for (let i = 0; i < n; i++) dot((x + i) % 48, (y + (i > 2 ? 1 : 0)) % 48, c); }
});
export const slateTile = () => paint(8, 8, (dot) => { dot(0, 0, "#1c1c24", 8, 8); for (const [x, y] of [[1, 1], [5, 5]]) dot(x, y, "#24242e"); for (const [x, y] of [[5, 1], [1, 5]]) dot(x, y, "#16161d"); });
export const clothTile = () => paint(8, 8, (dot) => { dot(0, 0, "#b3202f", 8, 8); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y * 2) % 4 === 0) dot(x, y, "#a91d2b"); for (const [x, y] of [[2, 1], [6, 5]]) dot(x, y, "#bd2836"); });
// the edge a paper head tears into, and the dots of a leader line
export const dotsTile = (c) => paint(3, 1, (dot) => dot(0, 0, c));
export const stitchTile = (c, gap = 3) => paint(3 + gap, 1, (dot) => dot(0, 0, c, 3));
export const tickTile = () => paint(10, 5, (dot) => dot(9, 0, "#0a0a0d", 1, 5));
