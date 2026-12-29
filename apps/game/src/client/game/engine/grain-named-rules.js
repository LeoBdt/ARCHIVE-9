import { T, rng } from "./boot.js";
import { HANDS, HASH, LAMPS, R } from "./three-setup.js";
import { G4 } from "./grain-named.js";
import { MTILE_DEF, MTILE_IDX } from "./tiles.js";
import { SURF, surfGuess, surfOf, surfShade, set_surfOf, set_surfShade } from "./surfaces.js";
import { G3 } from "./grain-fitted.js";
import { g4Bird } from "../world/built-details.js";
import { NS_M } from "./surfaces-nature.js";
import { mkBird, set_mkBird } from "../data/flows.js";

/* ---------- grain4: what is laid where, one name each (10-zz-grain4.js). All off: nothing here runs and the world is the one of grain3 ----------
   No geometry: tiles on the boxes that are there, drawings fitted to one box (the attribute g3, 12-zz-grain3.js), and the painted textures
   (moat, sludge, boards) painted finer. The places wrapped in g4In() say their tile themselves; g4Any() knows the few that a shape and a colour tell. */
const G4_IRON = new Set(["#2b2b35", "#3a3a44", "#33333b"]);
function g4Any(v, hex, w, h, d) {
  if (v.surf === false || NS_M) return null;
  const big = Math.max(w, h, d), lo = Math.min(w, h, d), mid = w + h + d - big - lo;
  // a merlon: one block of stone, 0.8 to 1.2 m each way. It takes the wall's own stone: the courses go on from the wall under it
  if (h >= 0.8 && h <= 1 && Math.min(w, d) >= 0.8 && Math.max(w, d) <= 1.2 && surfGuess(hex) === "stone") return ["creneaux", "wall3"];
  // iron: posts, bars, straps, collars. Not the big dark panels, not the pixels of a sign (5 cm thick or less)
  if (G4_IRON.has(hex) && mid >= 0.09 && mid <= 0.65 && (lo > 0.06 || big >= 1)) return ["fer", "iron3"];
  if (hex === "#8a4a3a" && h > 2) return ["cheminee", "brick3"];
  if (hex === "#2a6a9c") return ["eau", "water3"]; // the well, the sheep's trough
  return null;
}
// a texture painted again at another size, in place (the world keeps the one it has: its drift, its repeat)
function g4Repaint(tex, n, draw) { const c = tex.image; c.width = c.height = n; draw(c.getContext("2d"), n); tex.needsUpdate = true; }
// a run of texels that closes on itself at the edge
export const g4Run = (c, n, x, y, w, h) => { for (const ox of [0, -n]) for (const oy of [0, -n]) c.fillRect(x + ox, y + oy, w, h); };
// moat, lake, pond, brook: 8 m of water in 128 texels (16 a metre) where there were 32 (4). The same five blues; strokes of 0.4 to 1.6 m, with ragged ends
export function g4Water(tex) {
  g4Repaint(tex, 128, (c, n) => {
    const r = rng(9), R_ = (k) => Math.floor(r() * k); c.fillStyle = "#2a6a9c"; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 60; i++) { c.fillStyle = r() < 0.5 ? "#2d6fa2" : "#286594"; const x = R_(n), y = R_(n), w = 16 + R_(24), h = 3 + R_(4); g4Run(c, n, x, y, w, h); g4Run(c, n, x + 4, y - 1, w - 9, h + 2); }
    for (let i = 0; i < 150; i++) { c.fillStyle = r() < 0.5 ? "#3f86b8" : "#235a86"; const x = R_(n), y = R_(n), w = 7 + R_(18); g4Run(c, n, x, y, w, 1); if (r() < 0.6) g4Run(c, n, x + 2 + R_(3), y + 1, Math.max(3, w - 6 - R_(5)), 1); }
    for (let i = 0; i < 26; i++) { c.fillStyle = "#9fd0f0"; g4Run(c, n, R_(n), R_(n), 3 + R_(5), 1); }
  });
  tex.minFilter = T.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy()); // finer than a pixel far away: without its smaller copies it would shimmer
}
// the sewers' sludge: 5.8 m in 96 texels. Its greens, slicks with a pale rim, bubbles
export function g4Sludge(tex) {
  g4Repaint(tex, 96, (c, n) => {
    const r = rng(21), R_ = (k) => Math.floor(r() * k); c.fillStyle = "#5a6b2a"; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 70; i++) { c.fillStyle = r() < 0.5 ? "#6f7a2e" : "#46541f"; const x = R_(n), y = R_(n), w = 6 + R_(14), h = 2 + R_(4); g4Run(c, n, x, y, w, h); g4Run(c, n, x + 2, y - 1, w - 4, h + 2); }
    for (let i = 0; i < 90; i++) { c.fillStyle = r() < 0.5 ? "#63742c" : "#505f25"; g4Run(c, n, R_(n), R_(n), 3 + R_(8), 1); }
    for (let i = 0; i < 16; i++) { const x = R_(n), y = R_(n), k = 3 + R_(3); c.fillStyle = "#46541f"; g4Run(c, n, x, y, k, k); c.fillStyle = "#9bb04a"; g4Run(c, n, x, y - 1, k, 1); g4Run(c, n, x - 1, y, 1, k - 1); }
  });
  tex.minFilter = T.LinearMipmapLinearFilter; tex.generateMipmaps = true;
}
// a slate under what is written on a board: veins, old chalk wiped off. px: how many of the canvas's points one of the slate's takes. Kept once per
// size (a board is drawn again each time its numbers move)
const g4Slates = new Map();
export function g4Slate(g, W, H, px) {

  let cv = g4Slates.get(W + "x" + H);
  if (!cv) {
    cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d"), r = rng(W * 7 + H), R_ = (k) => Math.floor(r() * k) * px, w = W / px, h = H / px;
    for (let i = 0; i < (w * h) / 110; i++) { c.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.1)"; c.fillRect(R_(w), R_(h), (3 + Math.floor(r() * 14)) * px, px); }
    for (let i = 0; i < (w * h) / 2200; i++) { const x = R_(w), y = R_(h), l = 8 + Math.floor(r() * 16); c.fillStyle = "rgba(240,238,228,0.05)"; for (let k = 0; k < 4; k++) c.fillRect(x + k * px, y + k * px, l * px, px); }
    g4Slates.set(W + "x" + H, cv);
  }
  g.drawImage(cv, 0, 0);
}

export function init() {
{
  const surfOf1 = surfOf;
  set_surfOf(function (v, hex, w, h, d, x, y, z) {
    if (G3.fit) return surfOf1(v, hex, w, h, d, x, y, z);
    let r = null; if (G4.cx) { const t = G4.cx.rule(hex, w, h, d); if (t === false) return 0; if (t) r = [G4.cx.name, t]; }
    r ??= g4Any(v, hex, w, h, d); if (!r) return surfOf1(v, hex, w, h, d, x, y, z);
    // (hammered iron has no grain: one axis for all of it, or two bars that cross would differ where they share a plane)
    SURF.tint = null; G4.n[r[0]] = (G4.n[r[0]] ?? 0) + 1;
    const run = MTILE_DEF[MTILE_IDX[r[1]]].run; return 1 + MTILE_IDX[r[1]] * 6 + (r[1] === "iron3" || (w >= d) === (run !== "slope") ? 0 : 2) + (run === "slope" ? 3 : 0);
  });
  const surfShade1 = surfShade;
  set_surfShade(function (s) {
    surfShade1(s);
    s.fragmentShader = s.fragmentShader.replace("} else { // a bench:", `} else if (kk == 4) { // a book's back: rounded (its two edges in the shade, a lit line), a cap at head and foot, two raised bands
        float side = min(t.x, e.x), foot = min(t.y, e.y), a = floor(abs(p.y - sz.y * 0.3) * 32.0), b = floor(abs(p.y - sz.y * 0.86) * 32.0);
        bool back = sz.x < 0.3; // the two covers are 0.3125 deep: they only get the cap and the grain
        k = (back ? (side < 1.0 ? 0.8 : t.x == 1.0 ? 1.12 : 1.0) : 1.0) * (0.96 + 0.08 * tlHash(vec3(t, floor(sz.y * 64.0))));
        if (foot < 1.0) k *= 0.82; if (back) { if (a < 1.0 || b < 1.0) k *= 1.22; else if (p.y < sz.y * 0.5 ? a < 2.0 && p.y < sz.y * 0.3 : b < 2.0 && p.y < sz.y * 0.86) k *= 0.84; }
      } else if (kk == 5) { // a pumpkin: ribs down the sides, that meet at the stalk on top
        vec2 c = floor(p * 32.0) + 0.5 - sz * 16.0; float rib = mk == 1 ? abs(fract(atan(c.y, c.x) * 1.2732 + 0.5) - 0.5) * 2.0 : abs(fract(p.x / sz.x * 4.0 + 0.5) - 0.5) * 2.0;
        k = rib < 0.22 ? 0.74 : rib > 0.75 ? 1.12 : 1.0; if (mk == 1 && length(c) < 3.0) k = 0.7; if (mk == 0) k *= t.y < 2.0 ? 0.8 : e.y < 1.0 ? 1.08 : 1.0; k *= 0.96 + 0.08 * tlHash(vec3(t, 3.0));
      } else { // a bench:`);
  });
  // the lantern in the hand: the street lamps' glass, for a glass of 0.3 m: a thinner frame, and the lead across is drawn (theirs is an iron bar)
  HANDS.onBeforeCompile = (s) => {
    LAMPS.onBeforeCompile(s);
    s.fragmentShader = s.fragmentShader.replace("vG3.z > 0.3 && vG3.w > 0.3", "vG3.z > 0.2 && vG3.w > 0.2").replace("if (side == 2.0 || foot == 1.0) k *= 0.86;", "").replace("if (mid < 1.0 || side < 2.0 || foot < 1.0)", "if (t.x == floor(sz.x * 16.0) || t.y == floor(sz.y * 16.0) || side < 1.0 || foot < 1.0)");
  };
  set_mkBird(g4Bird);
}
// what each flag laid (body[data-g4]): with #g4stat
if (HASH.includes("g4stat")) setTimeout(() => { document.body.dataset.g4 = JSON.stringify(G4.n); }, 5000);
}
