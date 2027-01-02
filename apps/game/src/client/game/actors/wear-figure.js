import { REDUCED, T } from "../engine/boot.js";
import { sh } from "../engine/three-setup.js";
import { SPC, SPR } from "./units.js";
import { figVox } from "./figures.js";
import { skSh } from "./skin-shade.js";
import { WDRAW, WITEMS } from "./wear-pieces.js";
import { wearAnimAdd } from "./wear-motion.js";
import { standIn } from "./member-looks.js";

/* ---------- a v2 skin (a small JSON) -> the character the game draws. The same JSON gives the same character: nothing is drawn at random ----------
   The build and the pivots are the ones the game always had (hips 0.7, shoulders 1.38: stride(), the seats and the emotes move it the same).
   Three kinds of skin:
     a person  { skin, hair: { color, shape, part }, beard, beardColor?, glasses, head, top: { color, style }, legs, trousers, shoes, shoeColor,
                 extra, back, accent, accent2 }   (beardColor absent: the hair's colour)
     a bot     { kind: "bot", shell, trim, antenna, face }   a member bot: a metal body, a screen for a head that shows its portrait
     a unit    { kind: "unit", unit: n, top, legs, shoes, extra, back, … }   an ARCHIVE unit: its own sprite's monitor for a head, clothes on a metal body
   What it returns: a group whose first child is the body (one drawn mesh), then the head on its own hinge at the neck (userData.head: the emotes
   turn it, 85-emotes.js), then the four limbs (userData.limbs). What moves by itself (a cape, a wing…) hangs from the body or the head.
   userData.wearParts lists every drawn part for the grain layer (31-zz-grain.js): [its Vox group, x and y of its origin, what it is].
   Faces that another box of the same part hides are not drawn (wearCull): a piece laid on the chest has no back. */
export const WEAR_NECK = 1.4, WEAR_PIV = [[-0.17, 0.7], [0.17, 0.7], [-0.45, 1.38], [0.45, 1.38]], WEAR_METAL = "#3b3b45";
// what turns with the head
const WEAR_HEAD = new Set(["hair", "beard", "glasses", "head", "face", "unit"]);

// an old skin (v1: beard and glasses are booleans, no legs / shoes / back) -> v2, every field present. A v2 skin comes back unchanged.
export function skinV2(s) {
  const o = JSON.parse(JSON.stringify(s ?? {}));
  // a kind is for bots and units: the character the entry reads from a picture came as « human », and kept the flat face
  if (o.kind === "human") delete o.kind;
  o.skin ??= "#e0ac85"; o.hair = { color: "#5a3a1e", shape: "short", part: 1, ...o.hair }; o.top = { color: "#2a3a5c", style: "tunic", ...o.top };
  o.beard = o.beard === true ? "full" : o.beard || "none"; o.glasses = o.glasses === true ? "square" : o.glasses || "none";
  o.head ??= "none"; o.extra ??= "none"; o.trousers ??= "#3a2f2a";
  o.legs ??= "trousers"; o.shoes ??= "shoes"; o.shoeColor ??= "#2a2018"; o.back ??= "none"; o.accent ??= "#b3202f"; o.accent2 ??= o.accent; o.v = 2; return o;
}

// which faces of each box of a part are drawn: not the ones another box of the part covers whole (FACES, 10-three.js: +x -x +y -y +z -z)
function wearCull(q) {
  const E = 1e-5;
  for (const a of q) {
    let f = 0;
    for (let i = 0; i < 6; i++) {
      const ax = i >> 1, pos = !(i & 1), u = (ax + 1) % 3, v = (ax + 2) % 3, p = pos ? a[ax] + a[3 + ax] : a[ax]; let hid = false;
      for (const b of q) {
        if (b === a || b[u] > a[u] + E || b[u] + b[3 + u] < a[u] + a[3 + u] - E || b[v] > a[v] + E || b[v] + b[3 + v] < a[v] + a[3 + v] - E) continue;
        if (pos ? b[ax] < p + E && b[ax] + b[3 + ax] > p + 1e-4 : b[ax] + b[3 + ax] > p - E && b[ax] < p - 1e-4) { hid = true; break; }
      }
      if (!hid) f |= 1 << i;
    }
    a.f = f & (a[10] ?? 63);
  }
}

// an ARCHIVE unit's head: the monitor of its 16 × 16 sprite (SPR, 30-units.js), a pixel of 5 cm (12 wide: 0.6 m, like a bot's case), half a metre
// deep like any head. The shell stands proud, the dark face is set in, the glass deeper; behind, a plate with its slots and its port.
// Its lit eyes are a mesh of their own (userData.eyes: they blink and go out, 90-loop.js, 88-deploy.js)
function wearUnitHead(c, n) {
  const S_ = SPR[n], px = 0.05, zp = 1 / 12, shell = SPC.w, at = (r, k) => S_[r]?.[k] ?? ".", eyes = [], drawn = (r) => !(r >= 13 && !S_[r].includes("p"));
  const rowsW = S_.map((row, i) => (row.includes("w") && i >= 3 && drawn(i) ? i : -1)).filter((i) => i >= 0), top = Math.min(...rowsW), bot = Math.max(...rowsW);
  S_.forEach((row, r) => {
    if (!drawn(r)) return; // the sprite's drawn shadow: the sun does it here
    for (let k = 0; k < 16;) {
      const ch = row[k]; let e = k; while (e < 16 && row[e] === ch) e++;
      const x = (k - 8) * px, w = (e - k) * px, y = WEAR_NECK + (bot - r) * px, k0 = k; k = e; // the shell's last row stands on the neck
      if (ch === ".") continue;
      if (r < 3 && ch !== "r" && ch !== "p") c.b.box(x, y, at(r - 1, k0) === "p" ? 2 * zp : -0.025, w, px, 0.05, ch === "w" ? "#b9b9c4" : SPC[ch]);
      else if (ch === "w") c.b.box(x, y, -3 * zp, w, px, 6 * zp, r === top ? "#f6f6fa" : r === bot ? sh(shell, 0.82) : shell);
      else if (ch === "k") c.b.box(x, y, -2.6 * zp, w, px, 5.3 * zp, SPC.k);
      else if (ch === "V") c.b.box(x, y, -2.6 * zp, w, px, 4.9 * zp, SPC.V);
      else if (ch === "E") { c.b.box(x, y, -2.6 * zp, w, px, 4.9 * zp, SPC.k); eyes.push([x, y, w]); }
      else if (ch === "g") c.b.box(x, y, -2.6 * zp, w, px, 5 * zp, SPC.k).box(x, y + px * 0.25, 2.4 * zp, w, px * 0.5, 0.3 * zp, "#8a8a96");
      else if (ch === "r") c.b.box(x, y, -0.05, w, px, 0.1, SPC.r, true);
      else if (ch === "p") c.b.box(x, y, 2 * zp, w, px, zp, SPC.p);
      else if (ch === "i") c.b.box(x, y, 2 * zp, w, px, zp, SPC.p).box(x, y, 3 * zp, w, px, 0.2 * zp, SPC.i);
      else c.b.box(x, y, -3 * zp, w, px, 6 * zp, SPC[ch]);
    }
  });
  const kr = S_.map((row, i) => (row.includes("k") ? i : -1)).filter((i) => i >= 0), k0 = Math.min(...kr), k1 = Math.max(...kr), kc0 = Math.min(...kr.map((i) => S_[i].indexOf("k"))), kc1 = Math.max(...kr.map((i) => S_[i].lastIndexOf("k")));
  const bx = (kc0 - 8) * px, bw = (kc1 + 1 - kc0) * px, by = WEAR_NECK + (bot - k1) * px, bh = (k1 + 1 - k0) * px;
  // the back plate, 5 mm proud of the shell; cooling slots; a port and its light
  c.b.box(bx + 0.002, by + 0.002, -0.255, bw - 0.004, bh - 0.004, 0.04, sh(shell, 0.9));
  for (let i = 0; i < 3 && bh - (2 + i * 1.5) * px >= px * 0.99; i++) c.b.box(bx + px, by + bh - (2 + i * 1.5) * px, -0.262, bw * 0.45, px * 0.5, 0.01, SPC.k);
  c.b.box(bx + bw - 2.5 * px, by + px, -0.264, 1.5 * px, 1.5 * px, 0.012, SPC.g).box(bx + bw - 2 * px, by + 1.5 * px, -0.27, 0.5 * px, 0.5 * px, 0.01, SPC.r, true);
  // a glint on the glass, where no eye is lit
  if (at(k0 + 1, kc0 + 1) === "V") c.b.box(bx + px * 1.5, by + bh - px * 2, 2.3 * zp, px * 0.5, px, 0.004, "#33333f");
  c.sub("eyes", [0, WEAR_NECK, 0], () => { for (const [x, y, w] of eyes) c.b.box(x, y, 2.3 * zp, w, px, 0.35 * zp, SPC.E, true).box(x + px * 0.25, y + px * 0.25, 2.65 * zp, w - px * 0.5, px * 0.5, 0.005, "#ffb0b6", true); });
}

// A member bot is a machine: the villager's build and pivots (it walks and sits like everyone), a metal body in its picture's colour, and a
// screen for a head: its portrait drawn from its id, 16 × 16 lit pixels, until its Discord picture is there (photo-screen.js)
function wearBotDraw(c, o, limb) {
  const shell = o.shell, trim = o.trim, M = WEAR_METAL; c.tag = "bot";
  c.b.box(-0.35, 0.825, -0.2, 0.7, 0.575, 0.4, shell).box(-0.36, 0.7, -0.21, 0.72, 0.125, 0.42, M);
  c.b.box(-0.2, 0.93, 0.2, 0.4, 0.34, 0.015, sh(shell, 0.6)); for (let i = 0; i < 3; i++) c.b.box(-0.14 + i * 0.11, 1.14, 0.215, 0.06, 0.06, 0.01, trim, true);
  c.b.box(-0.14, 0.98, 0.215, 0.28, 0.03, 0.01, M).box(-0.14, 1.05, 0.215, 0.28, 0.03, 0.01, M); // a grille
  c.b.box(-0.37, 1.34, -0.14, 0.06, 0.08, 0.28, M).box(0.31, 1.34, -0.14, 0.06, 0.08, 0.28, M).box(-0.08, 1.36, -0.08, 0.16, 0.07, 0.16, M); // shoulder joints, the neck
  // the head: a case, its two rims, two ears, the screen
  c.b.box(-0.3, 1.42, -0.25, 0.6, 0.52, 0.5, "#2b2b35").box(-0.31, 1.92, -0.26, 0.62, 0.04, 0.52, shell).box(-0.31, 1.4, -0.26, 0.62, 0.03, 0.52, shell);
  c.b.box(-0.34, 1.6, -0.06, 0.04, 0.16, 0.12, trim).box(0.3, 1.6, -0.06, 0.04, 0.16, 0.12, trim);
  const cv = o.face && standIn(o.face);
  if (cv) {
    // (a part of its own: a Discord picture takes its place, photo-screen.js)
    c.tag = "face"; c.sub("screen", [0, WEAR_NECK, 0], () => {
    // runs of one colour -> as few lit plates as a simple sweep finds; only their front is drawn
    const d = cv.getContext("2d").getImageData(0, 0, 16, 16).data, at = (i, j) => (d[(j * 16 + i) * 4 + 3] < 128 ? null : (d[(j * 16 + i) * 4] << 16) | (d[(j * 16 + i) * 4 + 1] << 8) | d[(j * 16 + i) * 4 + 2]), done = new Uint8Array(256), p = 0.46 / 16;
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const k = at(i, j); if (k === null || done[j * 16 + i]) continue;
      let w = 1; while (i + w < 16 && at(i + w, j) === k && !done[j * 16 + i + w]) w++;
      let h = 1; grow: while (j + h < 16) { for (let a = 0; a < w; a++) if (at(i + a, j + h) !== k || done[(j + h) * 16 + i + a]) break grow; h++; }
      for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[(j + b) * 16 + i + a] = 1;
      c.b.box(-0.23 + i * p, 1.45 + (16 - j - h) * p, 0.25, w * p, h * p, 0.004, "#" + k.toString(16).padStart(6, "0"), true, 16);
    }
    }); c.tag = "bot";
  } else c.b.box(-0.2, 1.62, 0.25, 0.4, 0.12, 0.01, trim, true); // no picture: a lit bar
  const ant = (x) => c.b.box(x - 0.015, 1.96, -0.015, 0.03, 0.2, 0.03, M).box(x - 0.04, 2.14, -0.04, 0.08, 0.08, 0.08, trim, true);
  if (o.antenna === "single") ant(0); else if (o.antenna === "double") { ant(-0.16); ant(0.16); }
  for (const i of [0, 1]) limb(i, () => [[-0.12, -0.69, -0.12, 0.24, 0.69, 0.24, M], [-0.13, -0.7, -0.13, 0.26, 0.125, 0.3, shell], [-0.125, -0.37, -0.125, 0.25, 0.05, 0.29, sh(shell, 0.7)]]);
  for (const i of [2, 3]) limb(i, () => [[-0.09, -0.5, -0.12, 0.18, 0.5, 0.24, M], [-0.09, -0.62, -0.12, 0.18, 0.12, 0.24, trim], [-0.095, -0.5, -0.125, 0.19, 0.0625, 0.29, shell]]);
}

// a skin -> what to build, worked out once per skin (a salon seats its guests anew at every change): the boxes of each part and the faces to draw
const WEAR_RECIPES = new Map();
export function wearRecipe(o) {
  const key = JSON.stringify(o) + (!REDUCED ? "" : " still"); let rc = WEAR_RECIPES.get(key); if (rc) return rc;
  const part = (ox, oy, more) => ({ ox, oy, q: [], ...more });
  const body = part(0, 0), head = part(0, WEAR_NECK), limbs = WEAR_PIV.map(([x, y]) => part(x, y, { limb: true })), subs = [], cells = [];
  const c = { skin: o.skin, h: o.hair.color, bh: o.beardColor ?? o.hair.color, part: o.hair.part, shirt: o.top.color, pants: o.trousers, sc: o.shoeColor, acc: o.accent, a2: o.accent2, tag: "body", pid: "", raw: false };
  c.dark = sh(c.shirt, 0.68); c.light = sh(c.shirt, 1.18); c.tc = c.shirt;
  let cur = null;
  // below the chin each slot is shifted a few millimetres (what wraps the body keeps its x), so that edges of two slots do not share a plane
  const PH = { extra: 0.006, back: -0.006, beard: 0.003, hair: -0.003 };
  c.b = { box(x, y, z, w, h, d, hex, glow = false, only = 63) {
    const ph = !c.raw && y < 1.35 && (z >= 0.19 || c.tag === "extra" || c.tag === "back") ? PH[c.tag] ?? 0 : 0; if (x > -0.2 || x + w < 0.2) x += ph; y += ph;
    const P = cur ?? (WEAR_HEAD.has(c.tag) || ((c.tag === "body" || c.tag === "bot") && y >= WEAR_NECK - 1e-6) ? head : body);
    P.q.push([x - (P.limb ? P.ox : 0), y - (P.limb ? P.oy : 0), z, w, h, d, hex, glow, c.tag, c.pid, only]); cells.push([x, y, z, w, h, d, hex + (glow ? "*" : ""), c.tag]); return this;
  } };
  const limb = (i, f) => { for (const q of f(i % 2 ? 1 : -1)) { limbs[i].q.push([...q.slice(0, 7), q[7] ?? false, c.tag, c.pid, 63]); cells.push([q[0] + WEAR_PIV[i][0], q[1] + WEAR_PIV[i][1], q[2], q[3], q[4], q[5], q[6] + (q[7] ? "*" : ""), c.tag]); } };
  c.leg = (f) => { limb(0, f); limb(1, f); };
  // the arms: a sleeve (len: how far down it goes), the hand, a cuff, and whatever the top adds
  const AW = 0.18, seg = (w, y0, h, col, grow = 0, toe = 0, glow = false) => [-w / 2 - grow, y0, -0.12 - grow, w + 2 * grow, h, 0.24 + 2 * grow + toe, col, glow];
  c.arms = (col, a = {}) => { for (const i of [2, 3]) limb(i, (sd) => { const k = typeof col === "function" ? col(sd) : col, len = a.len ?? 0.5, q = [seg(AW, -len, len, k), seg(AW, -0.62, 0.12, a.hand ?? c.skin)];
    if (len < 0.5) q.push(seg(AW, -0.5, 0.5 - len, c.skin));
    if (a.old) q.push(seg(AW, -0.5, 0.0625, sh(k, 0.7), 0.005, 0.04)); else if (a.cuff) q.push(seg(AW, -0.5, 0.0625, a.cuff, 0.008));
    return a.more ? [...q, ...a.more(sd)] : q; }); };
  // a part of its own, hung from the body or the head at `piv`: what moves by itself (c.anim: only when things move), a unit's eyes, a bot's screen
  c.sub = (kind, piv, fn, k = 1) => { const P = part(piv[0], piv[1], { kind, piv, k, host: cur?.limb ? cur : WEAR_HEAD.has(c.tag) ? head : body }), keep = cur; subs.push(P); cur = P; fn(); cur = keep; };
  c.anim = !REDUCED ? c.sub : (kind, piv, fn) => fn();
  // what the left hand holds: drawn where it is when the arm hangs, it goes with the arm (and what moves on it, with it)
  c.held = (fn) => { const keep = cur; cur = limbs[2]; fn(); cur = keep; };
  const pieceOf = (slot, id) => WDRAW[slot][id] ?? WDRAW[slot][WITEMS[slot][0].id], wearing = (slot, id) => { c.tag = slot; c.pid = id; pieceOf(slot, id).draw?.(c); };
  if (o.kind === "bot") wearBotDraw(c, o, limb);
  else {
    const unit = o.kind === "unit", hd = pieceOf("head", o.head), hp = pieceOf("hair", o.hair.shape);
    c.cover = hd.cover ?? 0; c.hr = hp.r ?? 0.27;
    if (unit) { c.tag = "unit"; wearUnitHead(c, o.unit); }
    else { c.tag = "hair"; c.pid = o.hair.shape; if (c.cover) (hp.under ?? WDRAW.hFlat)(c); else hp.top(c); hp.fall?.(c); }
    wearing("top", o.top.style);
    // torso, belt and its buckle; the head: eyes (a white and a pupil), mouth, nose; the neck, the shade under the chin
    c.tag = "body"; c.pid = "";
    c.b.box(-0.35, 0.825, -0.2, 0.7, 0.575, 0.4, c.tc).box(-0.36, 0.7, -0.21, 0.72, 0.125, 0.42, "#3a2a1c").box(-0.0625, 0.7, 0.21, 0.125, 0.125, 0.02, "#d9b84a").box(-0.03125, 0.73125, 0.23, 0.0625, 0.0625, 0.005, "#3a2a1c");
    if (unit) c.b.box(-0.08, 1.33, -0.08, 0.16, 0.08, 0.16, WEAR_METAL).box(-0.195, 1.36, -0.205, 0.39, 0.035, 0.41, sh(c.tc, 0.6));
    else {
      c.b.box(-0.25, 1.4, -0.25, 0.5, 0.5, 0.5, c.skin).box(-0.125, 1.3625, -0.129, 0.25, 0.0625, 0.258, skSh(c.skin, 0.86)).box(-0.195, 1.36, -0.205, 0.39, 0.035, 0.41, sh(c.tc, 0.6));
      // inside the torso and the head: a tilted head opens on it, not on the air
      c.tag = "neck"; c.b.box(-0.1875, 1.37, -0.125, 0.375, 0.155, 0.25, c.skin);
      c.tag = "face";
      for (const sd of [-1, 1]) c.b.box(sd > 0 ? 0.0625 : -0.125, 1.5625, 0.25, 0.0625, 0.125, 0.02, "#1a1a20").box(sd > 0 ? 0.125 : -0.1875, 1.5625, 0.25, 0.0625, 0.125, 0.015, "#f3f0e7");
      c.b.box(-0.0625, 1.4625, 0.25, 0.125, 0.0625, 0.015, skSh(c.skin, 0.68)).box(-0.03125, 1.525, 0.25, 0.0625, 0.0625, 0.03, skSh(c.skin, 0.9));
    }
    for (const slot of unit ? ["legs", "shoes", "extra", "back"] : ["beard", "glasses", "head", "legs", "shoes", "extra", "back"]) wearing(slot, o[slot]);
  }
  for (const P of [body, head, ...limbs, ...subs]) wearCull(P.q);
  /* The hip. A leg is a box that turns at its top; hinged at the belt's lower edge (0.7), a raised thigh came out through the belt and the
     belly, half its depth above the hinge (Léo, 28/12). The hinge is that half depth lower: 0.12 for a bare leg, more under what wraps
     the thigh and makes it thicker right up to the belt (a robe, a puffed culotte, a long coat), or flares 5 cm and more just under it
     (a skirt, whose band on the hips covers the joint), so the top of a thigh raised flat is the belt's lower edge. A cloth that only
     hangs in front (a tabard's skirt) does not count: flat, it lies inside the belt. Standing, nothing moves: the leg's drawing is
     raised by as much in its own frame. */
  let thick = 0;
  for (const P of limbs.slice(0, 2)) for (const q of P.q) { const g = Math.max(q[2] + q[5] - 0.12, -0.12 - q[2]), top = q[1] + q[4]; if (q[5] >= 0.24 && (top >= -0.02 || (top >= -0.3 && g >= 0.05))) thick = Math.max(thick, g); }
  const hip = 0.12 + thick;
  /* The waist. The torso tilts on the belt's lower edge (a bow, a lean): behind, the belt lifts off the legs (0.2 m deep: 19 cm in a deep
     bow) and opened on the air and on the legs' flat tops. A pelvis stays with the legs: half a barrel inside the belt and the torso, one
     texel a layer, as deep as the torso (0.2) and round the way the torso bows, so it fills what the belt uncovers and never comes out
     of it; its sides lean in 0.2 a metre, the widest lean an emote gives the torso being 0.16 rad; it turns with the torso's twist
     (emoPelvis, 85-emotes.js). It wears what wraps the top of the legs. Standing, it is inside the torso.
     #hipaudit measures both: what still opens under the belt's rim, and whether the pelvis comes out of the belt (waistOpen). */
  const pelvis = { q: [], ox: 0, oy: 0 };
  if ((o.kind !== "unit")) {
    let hex = c.pants, deep = 0; for (const q of limbs[0].q) if (q[1] + q[4] >= -0.02 && q[5] > deep) { deep = q[5]; hex = q[6]; }
    for (let k = 1; k <= 6; k++) { const f = Math.sqrt(1 - (k / 6.4) ** 2), w = 0.346 - (k / 32) * 0.2, b = [-w, 0.7 + (k - 1) / 32, -0.2 * f, 2 * w, 1 / 32, 0.4 * f, hex, false, "legs", "", 63]; b.f = 55; pelvis.q.push(b); }
  }
  rc = { body, head, limbs, subs, cells, hip, pelvis }; WEAR_RECIPES.set(key, rc); return rc;
}

export function wearFigure(s) {
  const o = skinV2(s), rc = wearRecipe(o), g = new T.Group(), parts = [];
  // a part's boxes -> its drawn group (its origin at the part's own); userData.wt: for each box, the slot and the piece it belongs to
  const emit = (P) => {
    const v = figVox(), wt = [], ox = P.limb ? 0 : P.ox, oy = P.limb ? 0 : P.oy;
    for (const b of P.q) { if (!b.f) continue; v.box(b[0] - ox, b[1] - oy, b[2], b[3], b[4], b[5], b[6], b[7], b.f); wt.push([b[8], b[9]]); }
    const grp = v.build(); grp.userData.wt = wt; return grp;
  };
  const bodyG = emit(rc.body), headG = emit(rc.head), hp = new T.Group();
  g.add(bodyG); hp.position.y = WEAR_NECK; hp.add(headG); g.add(hp); parts.push([bodyG, 0, 0, "body"], [headG, 0, WEAR_NECK, "head"]);
  const L = rc.limbs.map((P, i) => { const pv = new T.Group(), lg = emit(P), drop = i < 2 ? rc.hip : 0; pv.position.set(P.ox, P.oy - drop, 0); lg.position.y = drop; pv.add(lg); g.add(pv); parts.push([lg, P.ox, P.oy, i < 2 ? "leg" : "arm"]); return pv; });
  let eyes = null, screen = null; const moving = [];
  for (const P of rc.subs) {
    const pv = new T.Group(), sg = emit(P), up = P.host === rc.head, li = rc.limbs.indexOf(P.host);
    pv.position.set(P.piv[0] - (li < 0 ? 0 : P.host.ox), P.piv[1] - (up ? WEAR_NECK : li < 0 ? 0 : P.host.oy), P.piv[2]); sg.position.z = -P.piv[2]; pv.add(sg); (up ? headG : li < 0 ? bodyG : L[li].children[0]).add(pv);
    if (P.kind === "eyes") eyes = sg; else if (P.kind === "screen") { screen = sg; parts.push([sg, P.piv[0], P.piv[1], "sub"]); } else { parts.push([sg, P.piv[0], P.piv[1], "sub"]); { const a = wearAnimAdd(pv, sg, P.kind, P.k, g); if (a) moving.push(a); } }
  }
  const pelvis = rc.pelvis.q.length ? emit(rc.pelvis) : null; if (pelvis) g.add(pelvis);
  g.userData = { limbs: L, head: hp, wear: o, wearParts: parts, eyes, screen, cells: rc.cells, wanim: moving, hip: rc.hip, pelvis, fig: { style: o.top.style, extra: o.extra, part: o.hair.part } };
  return g;
}
