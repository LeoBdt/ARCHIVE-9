import { rng } from "../engine/boot.js";

/* ---------- the entry's drawn material: the paper, the leather, the sky, the small icons. Every picture is made here, pixel by pixel ----------
   They reach the stylesheet as custom properties on the entry's root (art()), never as files. The draws have their own numbers: the game's
   seeded ones are not touched. */
function drawn(w, h, paint) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
  paint((colour, x, y, dx = 1, dy = 1) => { g.fillStyle = colour; g.fillRect(x, y, dx, dy); }); return `url(${c.toDataURL()})`;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** A cream sheet: its grain, a few fibres, one fleck of ink here and there. Shown at 2 px a pixel, it tiles. */
const paper = () => drawn(128, 128, (f) => {
  const r = rng(907); f("#ebe4d0", 0, 0, 128, 128);
  for (let i = 0; i < 1500; i++) f(r() < 0.5 ? "#e6deC8" : "#f0ead9", Math.floor(r() * 128), Math.floor(r() * 128));
  for (let i = 0; i < 26; i++) { let x = Math.floor(r() * 120), y = Math.floor(r() * 124); const n = 3 + Math.floor(r() * 5), up = r() < 0.5 ? 1 : -1; for (let k = 0; k < n; k++) { f("#ded4b8", x, y); x++; if (r() < 0.4) y += up; } }
});
/** The cover: dark red leather. */
const leather = () => drawn(64, 64, (f) => {
  const r = rng(411); f("#6d1a24", 0, 0, 64, 64);
  for (let i = 0; i < 620; i++) f(["#5f151e", "#79202b", "#641720"][Math.floor(r() * 3)], Math.floor(r() * 64), Math.floor(r() * 64), r() < 0.3 ? 2 : 1, 1);
});
/** The day behind the character: a dithered sky, slow clouds' shapes, far hills and the castle on them. 120 × 140, shown at 4 px a pixel. */
const sky = (land) => drawn(120, 140, (f) => {
  const tones = ["#7fbfe6", "#9acdec", "#b7ddf1", "#d2eaf2", "#e9f3ea", "#f7f0d6"], H = 66;
  for (let y = 0; y < 140; y++) for (let x = 0; x < 120; x++) { const v = Math.min(0.999, y / (land ? H : 150)) * (tones.length - 1), i = Math.floor(v); f(tones[Math.min(tones.length - 1, i + (v - i > (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16 ? 1 : 0))], x, y); }
  const cloud = (x, y, k) => { for (const [dx, dy, w, h] of [[0, 3, 26, 4], [4, 1, 14, 3], [8, -1, 7, 3], [16, 2, 6, 2]]) f("#ffffff", x + dx * k, y + dy * k, w * k, h * k); f("#dcecf3", x, y + 6 * k, 26 * k, k); };
  cloud(6, 12, 1); cloud(82, 24, 1); cloud(58, 6, 1); if (!land) { cloud(70, 104, 1); cloud(14, 118, 1); return; }
  const ridge = (colour, base, r, step, amp) => { for (let x = 0; x < 120; x += step) { const y = base - Math.floor(r() * amp); f(colour, x, y, step, 140 - y); } };
  // the castle, far: two towers, the keep, its eye
  const c = "#a9c0cd"; f(c, 84, 38, 6, 24); f(c, 104, 38, 6, 24); f(c, 88, 34, 18, 28); for (const x of [84, 88, 92, 96, 100, 104, 108]) f(c, x, x === 84 || x > 102 ? 36 : 32, 2, 4); f("#8aa3b4", 92, 41, 10, 5); f("#ff8d97", 94, 43, 6, 1);
  const r = rng(77); ridge("#b9d6cd", 56, r, 6, 6); ridge("#9fcb9b", 60, r, 5, 5); ridge("#86b96f", 63, r, 4, 3);
});
/* one letter a colour: k ink, r red, d dark red, w paper, y brass, s stone */
const INKS = { k: "#26221d", r: "#c8232f", d: "#7a1620", w: "#fbf8ee", y: "#e0b040", s: "#8a8272", b: "#2e6fb0" };
const pictures = new Map();
const picture = (rows, all) => {
  const key = rows.join("|") + (all ?? ""); let url = pictures.get(key); if (url) return url;
  const c = document.createElement("canvas"); c.width = rows[0].length; c.height = rows.length; const g = c.getContext("2d");
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") { g.fillStyle = all ?? INKS[ch]; g.fillRect(x, y, 1, 1); } }));
  url = c.toDataURL(); pictures.set(key, url); return url;
};
const ICONS = {
  // the five steps
  jeu: ["k.k.k..k.k.k", "kkkkk..kkkkk", ".kkkk..kkkk.", ".kkkkkkkkkk.", ".kkkkkkkkkk.", ".kk......kk.", ".kk.kkkk.kk.", ".kkkkkkkkkk.", ".kkkk..kkkk.", ".kkk....kkk.", ".kkk....kkk.", "kkkk....kkkk"],
  perso: ["...kkkkkk...", "...kkkkkk...", "...k.kk.k...", "...kkkkkk...", "....kkkk....", ".kkkkkkkkkk.", ".kkkkkkkkkk.", ".kk.kkkk.kk.", ".kk.kkkk.kk.", "....kkkk....", "....k..k....", "...kk..kk..."],
  modele: [".....kk.....", ".....kk.....", "kkkkkkkkkkkk", "k..........k", "k..........k", "k.kkkkkkkk.k", "k.kkkkkkkk.k", "k..........k", "k..........k", "kkkkkkkkkkkk", "..kk....kk..", "..kk....kk.."],
  retouche: [".....kk.....", "....k..k....", "......k.....", ".....kk.....", "..kkkkkkkk..", "kkkkkkkkkkkk", "kkkkkkkkkkkk", "kk.kkkkkk.kk", "...kkkkkk...", "...kkkkkk...", "...kkkkkk...", "...kkkkkk..."],
  entrer: ["..kkkkkkkk..", ".kkkkkkkkkk.", ".kk......kk.", ".kk..k...kk.", ".kk..kk..kk.", ".kkkkkkk.kk.", ".kkkkkkk.kk.", ".kk..kk..kk.", ".kk..k...kk.", ".kk......kk.", ".kk......kk.", "kkkkkkkkkkkk"],
  photo: ["............", "kkkkkkkkkkkk", "k..........k", "k...kkkk...k", "k...kkkk...k", "k...kkkk...k", "k....kk....k", "k..kkkkkk..k", "k.kkkkkkkk.k", "k.kkkkkkkk.k", "kkkkkkkkkkkk", "............"],
  choix: ["............", ".kkk....kkk.", ".kkk....kkk.", "..k......k..", ".kkk....kkk.", ".kkk....kkk.", ".k.k....k.k.", "............", "..k.........", "kkkkk.......", ".kkk........", "..k........."],
  // what can be changed on you: the part in red
  skin: ["............", "..kkkkkkkk..", "..krrrrrrk..", "..krrrrrrk..", "..krkrrkrk..", "..krrrrrrk..", "..krrrrrrk..", "..krrrrrrk..", "..kkkkkkkk..", "....krrk....", "..kkkrrkkk..", "............"],
  hair: ["..rrrrrrrr..", ".rrrrrrrrrr.", ".rrrrrrrrrr.", ".rrwwwwwwrr.", ".rkwkwwkwkr.", ".rkwwwwwwkr.", "..kwwwwwwk..", "..kwwwwwwk..", "..kkkkkkkk..", "....kwwk....", "..kkkwwkkk..", "............"],
  beard: ["............", "..kkkkkkkk..", "..kwwwwwwk..", "..kwwwwwwk..", "..kwkwwkwk..", "..rwwwwwwr..", "..rrrrrrrr..", "..rrwwwwrr..", "..rrrrrrrr..", "...rrrrrr...", "............", "............"],
  glasses: ["............", "............", "............", "rrrrrrrrrrrr", "rwwwrrrrwwwr", "rwwwr..rwwwr", "rwwwr..rwwwr", "rrrrr..rrrrr", "............", "............", "............", "............"],
  head: ["............", "...rrrrrr...", "..rrrrrrrr..", "..rrrrrrrr..", "..kkkkkkkk..", "..rrrrrrrr..", "rrrrrrrrrrrr", "rrrrrrrrrrrr", "............", "............", "............", "............"],
  top: ["............", "..rrr..rrr..", ".rrrrrrrrrr.", "rrrrrrrrrrrr", "rrrrrrrrrrrr", "rr.rrrrrr.rr", "rr.rrrrrr.rr", "...rrrrrr...", "...rrrrrr...", "...rrrrrr...", "...rrrrrr...", "............"],
  legs: ["............", "..kkkkkkkk..", "..rrrrrrrr..", "..rrrrrrrr..", "..rrrrrrrr..", "..rrr..rrr..", "..rrr..rrr..", "..rrr..rrr..", "..rrr..rrr..", "..rrr..rrr..", "..rrr..rrr..", "............"],
  shoes: ["............", "..rrrrr.....", "..rrrrr.....", "..rrrrr.....", "..rrrrr.....", "..rrrrrr....", "..rrrrrrrrr.", "..rrrrrrrrrr", "..kkkkkkkkkk", "............", "............", "............"],
  extra: ["............", "k.........k.", ".k.......k..", "..k.....k...", "...k...k....", "..rrrrrrrr..", ".rrrrrrrrrr.", ".rrrrrrrrrr.", ".kkkkyykkkk.", ".rrrrrrrrrr.", ".rrrrrrrrrr.", "..rrrrrrrr.."],
  back: ["....kkkk....", "...k....k...", "..rrrrrrrr..", ".rrrrrrrrrr.", ".rrrrrrrrrr.", ".kkkkkkkkkk.", ".rrrkyykrrr.", ".rrrrrrrrrr.", "krrrrrrrrrrk", "krrrrrrrrrrk", ".rrrrrrrrrr.", ".kkkkkkkkkk."],
  // the rest
  left: ["...kk", "..kkk", ".kkk.", "kkk..", ".kkk.", "..kkk", "...kk"], right: ["kk...", "kkk..", ".kkk.", "..kkk", ".kkk.", "kkk..", "kk..."],
  arrow: ["......kk....", "......kkkk..", "kkkkkkkkkkkk", "kkkkkkkkkkkk", "......kkkk..", "......kk...."],
  coin: ["..kkkkkk..", ".kyyyyyyk.", "kyywwyyyyk", "kywykkyyyk", "kyyyk.yyyk", "kyyykkyyyk", "kyyyyyyyyk", "kyyyyyyyyk", ".kyyyyyyk.", "..kkkkkk.."].map((r) => r.replace(".y", "yy")),
  chest: [".kkkkkkkkkk.", "kyyyyyyyyyyk", "kyyyyyyyyyyk", "kkkkkkkkkkkk", "kyyyykkyyyyk", "kyyyykkyyyyk", "kyyyyyyyyyyk", "kyyyyyyyyyyk", "kkkkkkkkkkkk"],
  sign: [".....kk.....", "kkkkkkkkkk..", "kwwwwwwwwwk.", "kwwwwwwwwwwk", "kwwwwwwwwwk.", "kkkkkkkkkk..", ".....kk.....", ".....kk.....", ".....kk....."],
  bot: [".....rr.....", ".....kk.....", "kkkkkkkkkkkk", "kwwwwwwwwwwk", "kwkkkkkkkkwk", "kwkrrkkrrkwk", "kwkkkkkkkkwk", "kwwwwwwwwwwk", "kkkkkkkkkkkk"],
  lock: ["..kkkk..", ".kk..kk.", ".k....k.", "kkkkkkkk", "krrrrrrk", "krrkkrrk", "krrrrrrk", "kkkkkkkk"],
  shut: ["................", "................", "kk............kk", ".kkk........kkk.", "...kkkkkkkkkk...", "..k..k....k..k..", ".k..k......k..k."],
  eye: ["....kkkkkkkk....", "..kkwwwwwwwwkk..", "kkwwwwrrrrwwwwkk", "kwwwwrrkkrrwwwwk", "kkwwwwrrrrwwwwkk", "..kkwwwwwwwwkk..", "....kkkkkkkk...."],
};
/** An icon's address; `ink`: drawn whole in that colour. */
export const icon = (name, ink) => picture(ICONS[name], ink);
let done = null;
/** The materials, for the root's style. */
export function art() { return (done ??= { "--paper": paper(), "--leather": leather(), "--sky": sky(true), "--air": sky(false) }); }
