import { INK, paint } from "./art.js";

/* The game's one diamond: red over a « poste », gold for a secret, in its flow's colour over what you follow. A cut stone of six sides that turns,
   drawn pixel by pixel: the same picture in the world, in the notebook, on the map and in the bar. */
export const GEM_W = 13, GEM_H = 19;
export const GEM_RED = { line: "k", tones: ["#8a1f2b", "#c42a3a", "#ff4757", "#ff7f8a", "#ffd0d4"] };
export const GEM_GOLD = { line: "k", tones: ["#8a6210", "#c08c18", "#f0bc38", "#f9de85", "#fff7d8"] };
export const GEM_OLD = { line: "k", tones: ["#5e141d", "#8a1f2b", "#b3202f", "#c94452", "#e07a84"] };
export const GEM_FRAMES = 6;

/** dot(x, y, colour) for each pixel of the stone at one step of its turn (0 to GEM_FRAMES - 1). hollow: what is left of it once you have been there. */
export function gem(dot, { frame = 0, line = "k", tones = GEM_RED.tones, hollow = false, glint = -1 } = {}) {
  const cx = 6, cy = 8, up = 8, down = 10, turn = (frame / GEM_FRAMES) * (Math.PI / 3), half = (y) => (y <= cy ? (y / up) * 6 : ((GEM_H - 1 - y) / down) * 6);
  for (let y = 0; y < GEM_H; y++) {
    const w = Math.round(half(y));
    for (let x = cx - w; x <= cx + w; x++) {
      if (x === cx - w || x === cx + w || y === 0 || y === GEM_H - 1) { dot(x, y, line); continue; }
      // which side of the stone: where the column falls round it, turned
      const a = Math.asin(Math.max(-1, Math.min(1, (x - cx) / Math.max(1, w)))), side = Math.floor((a + turn) / (Math.PI / 3) + 0.5), mid = side * (Math.PI / 3) - turn;
      const lit = Math.cos(mid + 0.75) * 0.75 + (y < cy ? 0.42 : -0.3);
      let t = lit > 1.05 ? 3 : lit > 0.62 ? 2 : lit > 0.15 ? 1 : 0; if (y === cy) t = Math.min(4, t + 1);
      if (y < 4 && x <= cx) t = Math.min(4, t + 1);
      if (hollow && Math.abs(x - cx) < w - 2 && y > 3 && y < GEM_H - 5) { dot(x, y, y < cy ? "#1c1014" : "#120a0d"); continue; }
      // a glint crosses it from the top left
      if (glint >= 0 && (x + y === glint || x + y === glint + 1)) t = 4;
      dot(x, y, tones[t]);
    }
  }
}
/** The one over who or what you follow, seen from closer and on its own: its slopes go down in even steps, its sides are cut along straight ridges. Same size as the other. */
const MARK = { line: "#171a28", up: ["#8fa3c4", "#c3d2ea", "#eef5ff", "#ffffff"], down: ["#4d5d80", "#7488ad", "#a5b8d8", "#c9d8f0"] };
export function markGem(dot, { frame = 0, glint = -1 } = {}) {
  const cx = 6, turn = ((frame / GEM_FRAMES) * Math.PI) / 2;
  for (let y = 0; y < GEM_H; y++) {
    const w = y <= 6 ? y : Math.ceil((GEM_H - 1 - y) / 2), up = y <= 6, ridges = [-1, 0, 1].map((i) => turn + (i * Math.PI) / 2).filter((a) => Math.abs(a) < 1.5);
    for (let x = cx - w; x <= cx + w; x++) {
      const at = x - cx; if (Math.abs(at) === w) { dot(x, y, MARK.line); continue; }
      const side = ridges.filter((a) => at > Math.round(Math.sin(a) * w)).length, mid = turn - Math.PI / 4 + ((side + (ridges[0] < turn - 0.1 ? -1 : 0)) * Math.PI) / 2, lit = Math.cos(mid + 0.8);
      let t = lit > 0.8 ? 2 : lit > 0.2 ? 1 : 0;
      if (up && ridges.some((a) => at === Math.round(Math.sin(a) * w))) t = Math.min(3, t + 1); // a ridge catches the light
      if ((up && at === 1 - w) || (glint >= 0 && (x + y === glint || x + y === glint + 1))) t = 3;
      dot(x, y, (up ? MARK.up : MARK.down)[t]);
    }
  }
}
export const gemPic = (o) => paint(GEM_W, GEM_H, (dot) => gem(dot, o));
// a small one, 7 × 9: a row of the notebook, a pip under a name
const SMALL = ["...k...", "..k4k..", ".k433k.", "k43221k", "k33211k", ".k211k.", ".k210k.", "..k0k..", "...k..."], EMPTY = ["...k...", "..k.k..", ".k...k.", "k.....k", "k.....k", ".k...k.", ".k...k.", "..k.k..", "...k..."];
export const smallGem = (set) => paint(7, 9, (dot) => SMALL.forEach((r, y) => [...r].forEach((c, x) => c !== "." && dot(x, y, c === "k" ? "k" : set.tones[c]))));
export const smallSocket = (line) => paint(7, 9, (dot) => EMPTY.forEach((r, y) => [...r].forEach((c, x) => c === "k" && dot(x, y, INK[line] ?? line))));
