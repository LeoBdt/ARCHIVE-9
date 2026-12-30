import { T } from "../engine/boot.js";
import { sh } from "../engine/three-setup.js";

/* ---------- the wardrobe in the game: every piece a character can wear (v2 skins, choix/onboarding2/20-wardrobe.js, validated by Léo) ----------
   The tables below are the choice page's, piece for piece and id for id (106 pieces in 9 slots), with three changes made for the game:
   - eight pieces are redrawn (same ids): flower, medal, bowtie, bandolier (extra), skirt (legs), winged (shoes), coat (top), and the three pairs of
     wings (dragon, fairy, angel), which now read from behind too. Each says « redrawn for the game » above it.
   - what moves is drawn inside c.anim(kind, pivot, …): cape, longcape, scarf, the wings, the lantern's flame, the halo, the helm's plume
     (32-wear-5-anim.js moves them).
   - no price here: a piece only keeps the name of its rarity (rar), the shop is another lot. A skin may wear any piece.
   The builder that draws a skin wearing them is 32-wear-2-figure.js. tools/wearaudit.mjs counts the faces that fight, piece by piece and pair by pair. */
// the ARCHIVE units stay the floating monitors (Léo, 28/12)
export let WSLOTS, WITEMS, WDRAW;

export function init() {
/* ---------- the wardrobe in the game: every piece a character can wear (v2 skins, choix/onboarding2/20-wardrobe.js, validated by Léo) ----------
   The tables below are the choice page's, piece for piece and id for id (106 pieces in 9 slots), with three changes made for the game:
   - eight pieces are redrawn (same ids): flower, medal, bowtie, bandolier (extra), skirt (legs), winged (shoes), coat (top), and the three pairs of
     wings (dragon, fairy, angel), which now read from behind too. Each says « redrawn for the game » above it.
   - what moves is drawn inside c.anim(kind, pivot, …): cape, longcape, scarf, the wings, the lantern's flame, the halo, the helm's plume
     (32-wear-5-anim.js moves them).
   - no price here: a piece only keeps the name of its rarity (rar), the shop is another lot. A skin may wear any piece.
   The builder that draws a skin wearing them is 32-wear-2-figure.js. tools/wearaudit.mjs counts the faces that fight, piece by piece and pair by pair. */
// the ARCHIVE units stay the floating monitors (Léo, 28/12)
({ WSLOTS, WITEMS, WDRAW } = (() => {
  // slots in the order the wardrobe shows them. p: the path of the piece in the skin; col: the path of its colour (null: none)
  const WSLOTS = [
    { id: "hair", name: "Cheveux", p: "hair.shape", col: "hair.color" },
    { id: "beard", name: "Barbe", p: "beard", col: "beardColor" },
    { id: "glasses", name: "Lunettes", p: "glasses", col: null },
    { id: "head", name: "Couvre-chef", p: "head", col: "accent" },
    { id: "top", name: "Haut", p: "top.style", col: "top.color" },
    { id: "legs", name: "Bas", p: "legs", col: "trousers" },
    { id: "shoes", name: "Chaussures", p: "shoes", col: "shoeColor" },
    { id: "extra", name: "Accessoire", p: "extra", col: "accent2" },
    { id: "back", name: "Dos", p: "back", col: "accent2" },
  ];
  const BRASS = "#d9b84a", LEATHER = "#3a2a1c", INK = "#16161c";

  // materials that keep their own colour
  const STEEL = "#9aa0ab", STEELL = "#bcc2cc", STEELD = "#6d727d", MAIL = "#8e939c", STRAW = "#d9b860", HIDE = "#6b4527", HIDED = "#5a3a1e", WOOD = "#a8742f";
  const CLOTH = "#e8e2d2", BONE = "#e9e2cf", FUR = "#f2eee2", GREEN = "#4e8a3a", NIGHT = "#26262f", WHITE = "#f3f0e7";
  // lights (drawn unlit)
  const EMBER = "#ff9a2e", RUNE = "#7fe8ff", GOLD = "#ffd866", SPARK = "#fff3c4", BOOST = "#ff73fa", RUBY = "#ff4d6d";
  const mix = (a, b, t) => "#" + new T.Color(a).lerp(new T.Color(b), t).getHexString();
  // a ring around a limb (leg 0.24 wide, arm 0.18), y0 from the pivot down; grow: thicker all round; toe: longer to the front
  const LW = 0.24, AW = 0.18;
  const seg = (w, y0, h, col, grow = 0, toe = 0, glow = false) => [-w / 2 - grow, y0, -0.12 - grow, w + 2 * grow, h, 0.24 + 2 * grow + toe, col, glow];

  /* ----- hair. top: with a bare head; under: what is left under a headwear (default: flat short hair); fall: what hangs, always drawn;
     r: half width at the temples (a headband goes round it). c.cover: 0 none, 1 a hat sits on it, 2 a hood or a helm encloses it ----- */
  const hCap = (c, top = 1.95) => c.b.box(-0.27, 1.8, -0.27, 0.54, top - 1.8, 0.54, c.h);
  const hBack = (c) => c.b.box(-0.27, 1.5, -0.27, 0.54, 0.3, 0.14, c.h);
  // a parting: the fringe is longer on one side
  const hFringe = (c) => c.b.box(c.part > 0 ? -0.27 : 0, 1.6875, 0.13, 0.27, 0.1125, 0.14, c.h).box(c.part > 0 ? 0 : -0.27, 1.75, 0.13, 0.27, 0.05, 0.14, c.h);
  const hTemples = (c) => c.b.box(-0.27, 1.5625, -0.13, 0.03, 0.2375, 0.25, c.h).box(0.24, 1.5625, -0.13, 0.03, 0.2375, 0.25, c.h);
  const hShine = (c, y = 1.95) => c.b.box(-0.2, y, -0.2, 0.25, 0.02, 0.3, sh(c.h, 1.35));
  const hShort = (c) => { hCap(c); hBack(c); hFringe(c); hTemples(c); hShine(c); };
  // flat under a headwear: a little lower, so that no brim lies in the same plane
  const hFlat = (c) => { hCap(c, 1.935); hBack(c); hFringe(c); hTemples(c); };
  const hLight = (c) => { hCap(c, 1.935); hFringe(c); };
  const both = (f) => { f(-1); f(1); };
  // x of a box w wide whose inner edge is at d from the middle, on side sd
  const sx = (sd, d, w) => (sd > 0 ? d : -d - w);
  const HAIR = [
    ["short", "Courts", null, { top: hShort }],
    ["long", "Longs", null, { top: hShort, fall: (c) => c.b.box(-0.27, 1.15, -0.27, 0.54, 0.35, 0.12, c.h).box(-0.28, 1.25, -0.15, 0.04, 0.32, 0.27, c.h).box(0.24, 1.25, -0.15, 0.04, 0.32, 0.27, c.h) }],
    ["curly", "En touffe", null, { r: 0.31, top: (c) => c.b.box(-0.31, 1.74, -0.31, 0.62, 0.27, 0.62, c.h).box(-0.31, 1.45, -0.31, 0.62, 0.29, 0.16, c.h).box(-0.31, 1.55, -0.15, 0.06, 0.19, 0.3, c.h).box(0.25, 1.55, -0.15, 0.06, 0.19, 0.3, c.h).box(-0.2, 2.01, -0.2, 0.25, 0.02, 0.3, sh(c.h, 1.35)) }],
    ["spiky", "En pointes", null, { top: (c) => { hCap(c); hBack(c); hFringe(c); hTemples(c); c.b.box(-0.2, 1.95, -0.12, 0.1, 0.1, 0.1, c.h).box(-0.04, 1.95, 0.05, 0.1, 0.14, 0.1, c.h).box(0.12, 1.95, -0.14, 0.1, 0.09, 0.1, c.h).box(-0.02, 1.95, -0.2, 0.09, 0.07, 0.09, c.h); } }],
    ["bald", "Crâne nu", null, { r: 0.25, top: () => { /* no hair */ }, under: () => { /* no hair */ } }],
    // a bob: straight fringe, thick sides down to the jaw
    ["bob", "Carré", null, { r: 0.29, top: (c) => { c.b.box(-0.29, 1.8, -0.29, 0.58, 0.15, 0.58, c.h).box(-0.27, 1.7, 0.25, 0.54, 0.1, 0.035, c.h); hShine(c); }, under: hLight,
      fall: (c) => c.b.box(-0.29, 1.42, -0.29, 0.58, 0.38, 0.1, c.h).box(-0.29, 1.42, -0.19, 0.045, 0.38, 0.4, c.h).box(0.245, 1.42, -0.19, 0.045, 0.38, 0.4, c.h) }],
    // tied high: a tuft above the crown, the tail down the back (under a hat only the tail is left)
    ["ponytail", "Queue de cheval", null, { top: (c) => { hShort(c); c.b.box(-0.06, 1.95, -0.27, 0.12, 0.04, 0.12, c.acc).box(-0.08, 1.99, -0.34, 0.16, 0.14, 0.2, c.h).box(-0.06, 1.5, -0.425, 0.12, 0.6, 0.085, c.h); },
      fall: (c) => { if (c.cover === 1) c.b.box(-0.07, 1.66, -0.335, 0.14, 0.12, 0.065, c.h).box(-0.06, 1.365, -0.39, 0.12, 0.355, 0.08, c.h); } }],
    ["bun", "Chignon", null, { top: (c) => { hShort(c); c.b.box(-0.11, 1.95, -0.24, 0.22, 0.13, 0.22, c.h).box(-0.07, 2.08, -0.2, 0.1, 0.015, 0.12, sh(c.h, 1.35)); } }],
    // a crest over a shaved head
    ["mohawk", "Crête", null, { r: 0.255, top: (c) => { const st = mix(c.skin, c.h, 0.45); c.b.box(-0.255, 1.82, -0.255, 0.51, 0.085, 0.51, st).box(-0.255, 1.5, -0.255, 0.51, 0.32, 0.05, st).box(-0.05, 1.9, -0.2, 0.1, 0.14, 0.47, c.h).box(-0.05, 2.04, -0.12, 0.1, 0.07, 0.28, c.h).box(-0.05, 1.6, -0.3, 0.1, 0.44, 0.1, c.h); },
      under: (c) => { const st = mix(c.skin, c.h, 0.45); c.b.box(-0.255, 1.82, -0.255, 0.51, 0.085, 0.51, st).box(-0.255, 1.5, -0.255, 0.51, 0.32, 0.05, st); } }],
    ["afro", "Afro", null, { r: 0.345, top: (c) => c.b.box(-0.34, 1.76, -0.34, 0.68, 0.32, 0.66, c.h).box(-0.34, 1.5, -0.35, 0.68, 0.26, 0.25, c.h).box(-0.34, 1.58, -0.1, 0.09, 0.18, 0.3, c.h).box(0.25, 1.58, -0.1, 0.09, 0.18, 0.3, c.h).box(-0.26, 2.08, -0.26, 0.52, 0.06, 0.5, c.h).box(-0.2, 2.14, -0.2, 0.25, 0.02, 0.3, sh(c.h, 1.35)) }],
    // two braids down the chest, tied with the accent colour
    ["braids", "Tresses", null, { top: (c) => { hCap(c); hBack(c); hFringe(c); hShine(c); }, under: (c) => { hCap(c, 1.935); hBack(c); hFringe(c); },
      fall: (c) => both((sd) => c.b.box(sx(sd, 0.25, 0.07), 1.4, 0.06, 0.07, 0.2, 0.2, c.h).box(sx(sd, 0.2, 0.1), 1.2, 0.2, 0.1, 0.2, 0.065, c.h).box(sx(sd, 0.215, 0.07), 1.07, 0.2, 0.07, 0.13, 0.06, c.h).box(sx(sd, 0.205, 0.09), 1.035, 0.2, 0.09, 0.035, 0.067, c.acc)) }],
    // long on the side of the parting, shaved on the other
    ["sideshave", "Rasé d'un côté", null, { top: (c) => { hCap(c); hBack(c); hShine(c); }, under: (c) => { hCap(c, 1.935); hBack(c); },
      fall: (c) => { const p = c.part > 0 ? -1 : 1; c.b.box(sx(-p, 0.25, 0.0175), 1.61, -0.13, 0.0175, 0.19, 0.38, mix(c.skin, c.h, 0.45)).box(sx(p, 0.2, 0.09), 1.45, -0.13, 0.09, 0.345, 0.4, c.h).box(p < 0 ? -0.27 : -0.1, 1.69, 0.25, 0.37, 0.105, 0.02, c.h).box(sx(p, 0.2, 0.07), 1.545, 0.25, 0.07, 0.115, 0.02, c.h); } }],
    ["wavy", "Ondulés", null, { r: 0.29, top: (c) => { hCap(c); hBack(c); hFringe(c); hShine(c); }, under: (c) => { hCap(c, 1.935); hBack(c); hFringe(c); },
      fall: (c) => { c.b.box(-0.31, 1.29, -0.31, 0.62, 0.31, 0.11, c.h); both((sd) => c.b.box(sx(sd, 0.24, 0.045), 1.58, -0.14, 0.045, 0.215, 0.3, c.h).box(sx(sd, 0.24, 0.07), 1.36, -0.2, 0.07, 0.22, 0.34, c.h)); } }],
    // long hair tied low with a wide ribbon, whose ends show on both sides of the neck
    ["lowtail", "Catogan", null, { top: hShort, fall: (c) => { c.b.box(-0.05, 1.405, -0.29, 0.1, 0.07, 0.09, c.acc).box(-0.07, 1.1, -0.262, 0.14, 0.3, 0.062, c.h); if (c.cover < 2) both((sd) => c.b.box(sx(sd, 0.05, 0.31), 1.43, -0.3125, 0.31, 0.085, 0.0325, c.acc)); } }],
    ["twin", "Couettes", "commun", { top: hShort, fall: (c) => { if (c.cover < 2) both((sd) => c.b.box(sx(sd, 0.27, 0.04), 1.71, -0.06, 0.04, 0.08, 0.105, c.acc).box(sx(sd, 0.29, 0.12), 1.42, -0.09, 0.12, 0.38, 0.155, c.h).box(sx(sd, 0.31, 0.08), 1.34, -0.06, 0.08, 0.08, 0.1, c.h)); } }],
    // one thick braid over the shoulder, held by brass rings
    ["goldbraid", "Natte dorée", "rare", { top: hShort, fall: (c) => c.b.box(0.25, 1.4, 0.05, 0.075, 0.22, 0.21, c.h).box(0.17, 1.22, 0.2, 0.13, 0.18, 0.065, c.h).box(0.165, 1.185, 0.2, 0.14, 0.035, 0.075, BRASS).box(0.18, 1.045, 0.2, 0.11, 0.14, 0.065, c.h).box(0.175, 1.01, 0.2, 0.12, 0.035, 0.075, BRASS).box(0.2, 0.935, 0.2, 0.07, 0.075, 0.06, c.h) }],
    // swept spikes whose tips glow
    ["ember", "Braises", "epique", { top: (c) => { hCap(c); hBack(c); hFringe(c); for (const [x, z, hh] of [[-0.21, -0.1, 0.1], [-0.05, 0.03, 0.15], [0.11, -0.13, 0.11]]) c.b.box(x, 1.95, z, 0.11, hh, 0.11, c.h).box(x + 0.02, 1.95 + hh, z + 0.02, 0.07, 0.06, 0.07, EMBER, true); c.b.box(0.2, 2.2, 0.05, 0.035, 0.035, 0.035, EMBER, true).box(-0.16, 2.26, -0.2, 0.03, 0.03, 0.03, GOLD, true); } }],
  ];

  /* ----- beard: its own colour (beardColor), the hair's when none is set ----- */
  const bFull = (c) => c.b.box(-0.26, 1.39, 0.06, 0.52, 0.065, 0.205, c.bh).box(-0.26, 1.455, 0.06, 0.03, 0.11, 0.205, c.bh).box(0.23, 1.455, 0.06, 0.03, 0.11, 0.205, c.bh);
  const BEARD = [
    ["none", "Rien", null, () => { /* nothing to draw */ }],
    ["full", "Barbe", null, bFull],
    ["moustache", "Moustache", null, (c) => c.b.box(-0.11, 1.5, 0.25, 0.22, 0.03, 0.025, c.bh).box(-0.135, 1.455, 0.25, 0.035, 0.065, 0.022, c.bh).box(0.1, 1.455, 0.25, 0.035, 0.065, 0.022, c.bh)],
    ["goatee", "Bouc", null, (c) => c.b.box(-0.09, 1.365, 0.19, 0.18, 0.1, 0.09, c.bh).box(-0.08, 1.5, 0.25, 0.16, 0.03, 0.025, c.bh)],
    ["sideburns", "Favoris", null, (c) => both((sd) => c.b.box(sx(sd, 0.235, 0.03), 1.43, 0, 0.03, 0.165, 0.16, c.bh).box(sx(sd, 0.195, 0.07), 1.43, 0.16, 0.07, 0.15, 0.105, c.bh))],
    ["long", "Longue barbe", null, (c) => { bFull(c); c.b.box(-0.205, 1.21, 0.2, 0.41, 0.187, 0.07, c.bh).box(-0.12, 1.08, 0.2, 0.24, 0.13, 0.06, c.bh); }],
    // a darker jaw
    ["stubble", "Barbe naissante", null, (c) => c.b.box(-0.255, 1.405, 0.04, 0.51, 0.125, 0.215, mix(c.skin, c.bh, 0.4))],
    ["braided", "Barbe tressée", "rare", (c) => { bFull(c); c.b.box(-0.11, 1.5, 0.25, 0.22, 0.03, 0.025, c.bh).box(-0.07, 1.12, 0.2, 0.14, 0.28, 0.07, c.bh).box(-0.08, 1.3, 0.2, 0.16, 0.035, 0.076, BRASS).box(-0.08, 1.17, 0.2, 0.16, 0.035, 0.076, BRASS).box(-0.03, 1.06, 0.2, 0.06, 0.06, 0.06, c.bh); }],
  ];

  /* ----- glasses: their own colours ----- */
  const GZ = 0.272, GT = 0.025, GD = 0.012, GX = [-0.215, 0.04], STRAP = [-0.26, 0, -0.26, 0.52, 0, 0.535];
  const gRound = (c, x, col) => c.b.box(x + GT, 1.68, GZ, 0.125, GT, GD, col).box(x + GT, 1.535, GZ, 0.125, GT, GD, col).box(x, 1.56, GZ, GT, 0.12, GD, col).box(x + 0.15, 1.56, GZ, GT, 0.12, GD, col);
  const GLASSES = [
    ["none", "Rien", null, () => { /* nothing to draw */ }],
    ["square", "Lunettes", null, (c) => { c.b.box(-0.215, 1.69, GZ, 0.43, GT, GD, INK); for (const x of GX) c.b.box(x, 1.535, GZ, 0.175, GT, GD, INK).box(x, 1.535, GZ, GT, 0.17, GD, INK).box(x + 0.15, 1.535, GZ, GT, 0.17, GD, INK); }],
    ["round", "Rondes", null, (c) => { for (const x of GX) gRound(c, x, BRASS); c.b.box(-0.04, 1.63, GZ, 0.08, GT, GD, BRASS); }],
    ["halfrim", "Demi-lunes", null, (c) => { for (const x of GX) c.b.box(x, 1.525, GZ, 0.175, GT, GD, STEELD).box(x, 1.55, GZ, GT, 0.065, GD, STEELD).box(x + 0.15, 1.55, GZ, GT, 0.065, GD, STEELD); c.b.box(-0.04, 1.59, GZ, 0.08, GT, GD, STEELD); }],
    ["sun", "Lunettes noires", null, (c) => { c.b.box(-0.215, 1.69, GZ, 0.43, GT, GD, INK); for (const x of GX) c.b.box(x, 1.55, GZ, 0.175, 0.14, GD, "#1b1b22").box(x + 0.03, 1.64, GZ + 0.006, 0.045, 0.025, GD, "#5a6a80"); }],
    ["monocle", "Monocle", null, (c) => { gRound(c, 0.04, BRASS); c.b.box(0.19, 1.395, 0.255, 0.02, 0.145, 0.0175, BRASS); }],
    ["patch", "Cache-œil", null, (c) => c.b.box(0.03, 1.54, GZ, 0.19, 0.16, GD, INK).box(STRAP[0], 1.67, STRAP[2], STRAP[3], 0.03, STRAP[5], INK)],
    // brass goggles, green lenses that glow
    ["goggles", "Lunettes d'alchimiste", "peu", (c) => { c.b.box(STRAP[0], 1.6, STRAP[2], STRAP[3], 0.05, STRAP[5], HIDED).box(-0.04, 1.605, GZ, 0.08, 0.035, 0.02, BRASS); for (const x of GX) c.b.box(x, 1.535, GZ, 0.175, 0.17, 0.03, BRASS).box(x + 0.03, 1.565, GZ + 0.005, 0.115, 0.11, 0.031, "#8dffb0", true); }],
    ["visor", "Visière arcanique", "epique", (c) => c.b.box(-0.255, 1.57, -0.1, 0.51, 0.125, 0.39, "#22222b").box(-0.2, 1.605, 0.25, 0.4, 0.05, 0.046, RUNE, true).box(-0.261, 1.605, -0.02, 0.006, 0.05, 0.08, RUNE, true).box(0.255, 1.605, -0.02, 0.006, 0.05, 0.08, RUNE, true)],
  ];

  /* ----- headwear, in the accent colour. cover: 1 sits on the hair (it lies flat), 2 encloses the head ----- */
  const HEAD = [
    ["none", "Rien", null, {}],
    ["hat", "Chapeau", null, { tint: false, cover: 1, draw: (c) => c.b.box(-0.375, 1.9, -0.375, 0.75, 0.05, 0.75, "#5a4a2e").box(-0.22, 1.95, -0.22, 0.44, 0.19, 0.44, "#6b5a36").box(-0.225, 1.95, -0.225, 0.45, 0.0625, 0.45, LEATHER) }],
    ["cap", "Casquette", null, { cover: 1, draw: (c) => c.b.box(-0.28, 1.86, -0.28, 0.56, 0.12, 0.56, c.acc).box(-0.21, 1.86, 0.28, 0.42, 0.035, 0.17, sh(c.acc, 0.72)).box(-0.04, 1.98, -0.04, 0.08, 0.02, 0.08, sh(c.acc, 1.3)) }],
    // the hood is the top's cloth, as it always was
    ["hood", "Capuche", null, { tint: false, cover: 2, draw: (c) => c.b.box(-0.3, 1.9, -0.3, 0.6, 0.06, 0.58, c.dark).box(-0.3, 1.34, -0.3, 0.6, 0.56, 0.06, c.dark).box(-0.3, 1.34, -0.24, 0.05, 0.56, 0.42, c.dark).box(0.25, 1.34, -0.24, 0.05, 0.56, 0.42, c.dark).box(-0.3, 1.84, 0.2, 0.6, 0.06, 0.08, c.dark) }],
    ["beanie", "Bonnet", null, { cover: 1, draw: (c) => c.b.box(-0.285, 1.8, -0.285, 0.57, 0.17, 0.57, c.acc).box(-0.295, 1.76, -0.295, 0.59, 0.07, 0.59, sh(c.acc, 0.75)).box(-0.2, 1.97, -0.2, 0.4, 0.04, 0.4, c.acc).box(-0.06, 2.01, -0.06, 0.12, 0.1, 0.12, sh(c.acc, 1.3)) }],
    ["beret", "Béret", null, { cover: 1, draw: (c) => c.b.box(-0.275, 1.83, -0.275, 0.55, 0.07, 0.55, sh(c.acc, 0.75)).box(-0.37, 1.9, -0.31, 0.66, 0.075, 0.62, c.acc).box(-0.41, 1.8, -0.22, 0.12, 0.14, 0.42, c.acc).box(-0.06, 1.975, -0.02, 0.04, 0.035, 0.04, sh(c.acc, 0.75)) }],
    ["straw", "Chapeau de paille", null, { cover: 1, draw: (c) => c.b.box(-0.42, 1.9, -0.42, 0.84, 0.04, 0.84, STRAW).box(-0.23, 1.94, -0.23, 0.46, 0.14, 0.46, sh(STRAW, 0.9)).box(-0.235, 1.94, -0.235, 0.47, 0.05, 0.47, c.acc) }],
    ["headband", "Bandeau", null, { draw: (c) => { const r = c.hr + 0.01; c.b.box(-r, 1.74, -r, 2 * r, 0.06, 2 * r, c.acc).box(-0.09, 1.605, -r - 0.02, 0.06, 0.135, 0.02, sh(c.acc, 0.8)).box(0.03, 1.575, -r - 0.02, 0.06, 0.165, 0.02, sh(c.acc, 0.8)); } }],
    ["bandana", "Bandana", null, { cover: 1, draw: (c) => c.b.box(-0.28, 1.79, -0.28, 0.56, 0.155, 0.56, c.acc).box(-0.295, 1.76, -0.295, 0.59, 0.06, 0.59, sh(c.acc, 0.78)).box(-0.075, 1.72, -0.355, 0.15, 0.1, 0.06, sh(c.acc, 0.78)).box(-0.065, 1.56, -0.3175, 0.07, 0.16, 0.0275, c.acc).box(0.02, 1.6, -0.3125, 0.06, 0.12, 0.0225, c.acc).box(-0.16, 1.85, 0.28, 0.05, 0.05, 0.006, CLOTH).box(0.1, 1.88, 0.28, 0.05, 0.05, 0.006, CLOTH) }],
    ["pointed", "Bonnet pointu", null, { cover: 1, draw: (c) => c.b.box(-0.295, 1.8, -0.295, 0.59, 0.05, 0.59, sh(c.acc, 0.75)).box(-0.285, 1.85, -0.285, 0.57, 0.1, 0.57, c.acc).box(-0.22, 1.95, -0.25, 0.44, 0.1, 0.46, c.acc).box(-0.15, 2.05, -0.25, 0.3, 0.09, 0.34, c.acc).box(-0.08, 2.14, -0.27, 0.16, 0.08, 0.2, c.acc).box(-0.05, 2.1, -0.36, 0.1, 0.1, 0.09, sh(c.acc, 0.75)) }],
    ["flowers", "Couronne de fleurs", null, { draw: (c) => { const r = c.hr + 0.01, f = [c.acc, CLOTH, c.acc]; c.b.box(-r, 1.765, -r, 2 * r, 0.035, 2 * r, GREEN); [-0.23, -0.05, 0.13].forEach((x, i) => c.b.box(x, 1.73, r - 0.03, 0.1, 0.1, 0.065, f[i])); both((sd) => c.b.box(sx(sd, r - 0.03, 0.065), 1.73, -0.065, 0.065, 0.1, 0.1, CLOTH)); c.b.box(-0.06, 1.73, -r - 0.045, 0.12, 0.1, 0.075, c.acc); } }],
    ["tophat", "Haut-de-forme", "commun", { cover: 1, draw: (c) => c.b.box(-0.36, 1.9, -0.36, 0.72, 0.04, 0.72, "#1e1e26").box(-0.23, 1.94, -0.23, 0.46, 0.32, 0.46, NIGHT).box(-0.235, 1.94, -0.235, 0.47, 0.07, 0.47, c.acc).box(-0.245, 2.26, -0.245, 0.49, 0.02, 0.49, "#1e1e26") }],
    // a headset: the mic glows green, as when one talks
    ["headset", "Casque vocal", "peu", { cover: 1, draw: (c) => { c.b.box(-0.31, 1.935, -0.05, 0.62, 0.045, 0.1, NIGHT).box(0.3, 1.5, 0.1, 0.03, 0.03, 0.2, NIGHT).box(0.13, 1.5, 0.29, 0.2, 0.03, 0.03, NIGHT).box(0.09, 1.485, 0.28, 0.05, 0.06, 0.045, "#3ba55d", true); both((sd) => c.b.box(sx(sd, 0.27, 0.04), 1.74, -0.04, 0.04, 0.195, 0.08, NIGHT).box(sx(sd, 0.255, 0.085), 1.54, -0.1, 0.085, 0.2, 0.2, "#33333d").box(sx(sd, 0.34, 0.006), 1.61, -0.03, 0.006, 0.06, 0.06, c.acc, true)); } }],
    // two colours (accent and second accent), two horns, two bells
    ["jester", "Bonnet de bouffon", "peu", { cover: 1, draw: (c) => { c.b.box(-0.295, 1.77, -0.295, 0.59, 0.04, 0.59, BRASS); both((sd) => { const k = sd < 0 ? c.acc : c.a2; c.b.box(sd < 0 ? -0.285 : 0, 1.81, -0.285, 0.285, 0.14, 0.57, k).box(sx(sd, 0.2, 0.24), 1.93, -0.08, 0.24, 0.1, 0.16, k).box(sx(sd, 0.42, 0.1), 1.79, -0.06, 0.1, 0.24, 0.12, k).box(sx(sd, 0.43, 0.08), 1.71, -0.04, 0.08, 0.08, 0.08, BRASS); }); } }],
    ["horned", "Casque à cornes", "rare", { tint: false, cover: 1, draw: (c) => { c.b.box(-0.285, 1.79, -0.285, 0.57, 0.16, 0.57, STEEL).box(-0.295, 1.77, -0.295, 0.59, 0.05, 0.59, STEELD).box(-0.2, 1.95, -0.2, 0.4, 0.05, 0.4, STEELL).box(-0.04, 1.58, 0.25, 0.08, 0.2, 0.055, STEELD); both((sd) => c.b.box(sx(sd, 0.285, 0.105), 1.84, -0.06, 0.105, 0.1, 0.12, BONE).box(sx(sd, 0.35, 0.08), 1.94, -0.045, 0.08, 0.12, 0.09, BONE).box(sx(sd, 0.39, 0.05), 2.06, -0.03, 0.05, 0.08, 0.06, sh(BONE, 0.85))); } }],
    // a closed helm: a slit for the eyes, a plume in the accent colour
    ["helm", "Heaume", "rare", { cover: 2, draw: (c) => { c.b.box(-0.295, 1.86, -0.295, 0.59, 0.1, 0.59, STEEL).box(-0.295, 1.38, -0.295, 0.59, 0.48, 0.06, STEEL).box(-0.295, 1.38, -0.235, 0.045, 0.48, 0.53, STEEL).box(0.25, 1.38, -0.235, 0.045, 0.48, 0.53, STEEL).box(-0.25, 1.38, 0.25, 0.5, 0.165, 0.045, STEELL).box(-0.25, 1.7, 0.25, 0.5, 0.16, 0.045, STEELL).box(-0.04, 1.545, 0.25, 0.08, 0.155, 0.055, STEELD);
      // the plume trembles (32-wear-5-anim.js)
      c.anim("plume", [0, 1.96, -0.07], () => c.b.box(-0.04, 1.96, -0.28, 0.08, 0.12, 0.42, c.acc).box(-0.04, 2.08, -0.28, 0.08, 0.06, 0.26, c.acc).box(-0.04, 1.78, -0.345, 0.08, 0.3, 0.05, c.acc)); } }],
    ["wizard", "Chapeau de mage", "epique", { cover: 1, draw: (c) => c.b.box(-0.42, 1.9, -0.42, 0.84, 0.04, 0.84, sh(c.acc, 0.7)).box(-0.24, 1.94, -0.24, 0.48, 0.13, 0.48, c.acc).box(-0.245, 1.94, -0.245, 0.49, 0.05, 0.49, BRASS).box(-0.17, 2.07, -0.2, 0.34, 0.12, 0.36, c.acc).box(-0.11, 2.19, -0.2, 0.22, 0.11, 0.26, c.acc).box(-0.06, 2.3, -0.22, 0.12, 0.09, 0.16, c.acc).box(-0.04, 2.3, -0.3, 0.08, 0.07, 0.08, sh(c.acc, 0.7)).box(0.08, 2.0, 0.24, 0.05, 0.05, 0.006, GOLD, true).box(-0.12, 2.1, 0.16, 0.04, 0.04, 0.006, GOLD, true) }],
    // gold, a velvet cap in the accent colour, three stones that glow
    ["crown", "Couronne", "epique", { cover: 1, draw: (c) => { c.b.box(-0.285, 1.83, -0.285, 0.57, 0.09, 0.57, BRASS).box(-0.275, 1.92, -0.275, 0.55, 0.04, 0.55, c.acc).box(-0.05, 1.92, 0.195, 0.1, 0.13, 0.09, BRASS).box(-0.03, 1.85, 0.285, 0.06, 0.05, 0.008, RUBY, true); both((sd) => { for (const z of [-0.285, 0.195]) c.b.box(sx(sd, 0.195, 0.09), 1.92, z, 0.09, 0.09, 0.09, BRASS); c.b.box(sx(sd, 0.285, 0.008), 1.85, -0.03, 0.008, 0.05, 0.06, "#5ad1ff", true); }); } }],
    // it floats and turns slowly (32-wear-5-anim.js)
    ["halo", "Auréole", "legendaire", { tint: false, draw: (c) => c.anim("halo", [0, 2.2, 0], () => c.b.box(-0.2, 2.2, 0.14, 0.4, 0.035, 0.06, GOLD, true).box(-0.2, 2.2, -0.2, 0.4, 0.035, 0.06, GOLD, true).box(-0.2, 2.2, -0.14, 0.06, 0.035, 0.28, GOLD, true).box(0.14, 2.2, -0.14, 0.06, 0.035, 0.28, GOLD, true).box(0.26, 2.3, 0.05, 0.03, 0.03, 0.03, SPARK, true).box(-0.3, 2.12, -0.1, 0.03, 0.03, 0.03, SPARK, true).box(0.05, 2.34, -0.22, 0.03, 0.03, 0.03, SPARK, true)) }],
    /* ----- new for the game (28/12): same table shape, ids of their own ----- */
    ["laurel", "Couronne de laurier", "peu", { tint: false, draw: (c) => { const r = c.hr + 0.01; c.b.box(-r, 1.765, -r, 2 * r, 0.035, 2 * r, BRASS); both((sd) => { for (let k = 0; k < 3; k++) c.b.box(sx(sd, r - 0.02, 0.07), 1.74 + k * 0.02, -0.21 + k * 0.14, 0.07, 0.1, 0.11, k % 2 ? sh(GREEN, 0.8) : GREEN); c.b.box(sx(sd, 0.1, 0.12), 1.752, r - 0.02, 0.12, 0.085, 0.06, sh(GREEN, 0.8)); }); c.b.box(-0.06, 1.73, -r - 0.045, 0.12, 0.1, 0.075, sh(GREEN, 0.8)); } }],
    ["forgecap", "Calot de forgeron", "commun", { tint: false, cover: 1, draw: (c) => { c.b.box(-0.285, 1.79, -0.285, 0.57, 0.16, 0.57, HIDE).box(-0.295, 1.77, -0.295, 0.59, 0.05, 0.59, HIDED).box(-0.2, 1.95, -0.2, 0.4, 0.03, 0.4, HIDED); both((sd) => c.b.box(sx(sd, 0.03, 0.17), 1.86, 0.285, 0.17, 0.075, 0.03, BRASS).box(sx(sd, 0.05, 0.13), 1.876, 0.315, 0.13, 0.043, 0.012, "#7fb6c8")); c.b.box(-0.03, 1.885, 0.285, 0.06, 0.03, 0.022, HIDED); } }],
    // its tassel trembles (32-wear-5-anim.js)
    ["merchcap", "Toque de marchand", "commun", { cover: 1, draw: (c) => { c.b.box(-0.285, 1.815, -0.285, 0.57, 0.075, 0.57, sh(c.acc, 0.72)).box(-0.335, 1.89, -0.335, 0.67, 0.095, 0.67, c.acc).box(-0.24, 1.985, -0.24, 0.48, 0.04, 0.48, sh(c.acc, 1.2)); c.anim("plume", [0.345, 1.94, 0], () => c.b.box(0.336, 1.76, -0.01, 0.018, 0.18, 0.02, BRASS).box(0.326, 1.7, -0.02, 0.038, 0.06, 0.04, BRASS)); } }],
    // its feather trembles
    ["bardhat", "Chapeau à plume", "commun", { cover: 1, draw: (c) => { c.b.box(-0.4, 1.9, -0.36, 0.8, 0.04, 0.72, sh(c.acc, 0.7)).box(-0.23, 1.94, -0.23, 0.46, 0.15, 0.46, c.acc).box(-0.237, 1.94, -0.237, 0.474, 0.042, 0.474, BRASS); c.anim("plume", [0.255, 1.99, -0.12], () => c.b.box(0.242, 1.99, -0.2, 0.026, 0.2, 0.11, FUR).box(0.242, 2.19, -0.27, 0.026, 0.1, 0.12, sh(FUR, 0.86))); } }],
    ["bascinet", "Bassinet", "rare", { tint: false, cover: 2, draw: (c) => { c.b.box(-0.295, 1.86, -0.295, 0.59, 0.1, 0.59, STEEL).box(-0.295, 1.38, -0.295, 0.59, 0.48, 0.06, STEEL).box(-0.295, 1.38, -0.235, 0.045, 0.48, 0.53, STEEL).box(0.25, 1.38, -0.235, 0.045, 0.48, 0.53, STEEL).box(-0.25, 1.74, 0.25, 0.5, 0.12, 0.045, STEELL).box(-0.03, 1.55, 0.25, 0.06, 0.19, 0.055, STEELD).box(-0.2, 1.96, -0.2, 0.4, 0.05, 0.4, STEELL).box(-0.11, 2.01, -0.11, 0.22, 0.045, 0.22, STEEL).box(-0.03, 2.055, -0.03, 0.06, 0.05, 0.06, BRASS); both((sd) => c.b.box(sx(sd, 0.12, 0.13), 1.38, 0.25, 0.13, 0.21, 0.045, STEELL)); } }],
    ["magehood", "Capuche runique", "epique", { cover: 2, draw: (c) => { const d = sh(c.acc, 0.72); c.b.box(-0.295, 1.9, -0.295, 0.59, 0.06, 0.575, c.acc).box(-0.295, 1.38, -0.295, 0.59, 0.52, 0.06, c.acc).box(-0.295, 1.38, -0.235, 0.045, 0.52, 0.42, c.acc).box(0.25, 1.38, -0.235, 0.045, 0.52, 0.42, c.acc).box(-0.295, 1.84, 0.185, 0.59, 0.06, 0.095, d).box(-0.15, 1.96, -0.36, 0.3, 0.07, 0.34, c.acc).box(-0.08, 2.03, -0.44, 0.16, 0.06, 0.2, d); for (const x of [-0.21, -0.025, 0.16]) c.b.box(x, 1.855, 0.28, 0.05, 0.03, 0.007, RUNE, true); both((sd) => c.b.box(sx(sd, 0.295, 0.007), 1.6, 0.02, 0.007, 0.05, 0.05, RUNE, true)); } }],
    // each ear flicks now and then
    ["catears", "Oreilles de chat", "peu", { tint: false, draw: (c) => both((sd) => c.anim("ear", [sd * 0.17, 1.9, 0], () => { c.b.box(sx(sd, 0.09, 0.17), 1.9, -0.06, 0.17, 0.1, 0.12, c.h).box(sx(sd, 0.115, 0.12), 2.0, -0.05, 0.12, 0.08, 0.1, c.h).box(sx(sd, 0.145, 0.06), 2.08, -0.035, 0.06, 0.06, 0.07, c.h).box(sx(sd, 0.13, 0.09), 1.93, 0.06, 0.09, 0.065, 0.01, "#e8a6a0"); }, sd)) }],
    ["ramhorns", "Cornes de bélier", "rare", { tint: false, draw: (c) => both((sd) => c.b.box(sx(sd, 0.24, 0.125), 1.716, -0.11, 0.125, 0.13, 0.15, BONE).box(sx(sd, 0.315, 0.1), 1.588, -0.215, 0.1, 0.128, 0.13, sh(BONE, 0.9)).box(sx(sd, 0.33, 0.075), 1.503, -0.095, 0.075, 0.085, 0.167, sh(BONE, 0.8)).box(sx(sd, 0.34, 0.055), 1.56, 0.072, 0.055, 0.07, 0.06, sh(BONE, 0.7))) }],
  ];

  /* ----- tops, in the top's colour. Each one draws the chest and says what the arms wear (c.arms), sometimes the torso's own colour (c.tc) ----- */
  const ZF = 0.2;
  // tails of a long coat: they hang from the legs, so they move with the stride
  const tails = (c, col, hem) => c.leg((sd) => [[-0.125, -0.33, -0.15, 0.25, 0.33, 0.03, col], [sd > 0 ? 0.02 : -0.125, -0.33, 0.12, 0.105, 0.33, 0.03, col], ...(hem ? [[-0.13, -0.37, -0.165, 0.26, 0.05, 0.05, hem]] : [])]);
  const TOP = [
    ["waistcoat", "Gilet", null, (c) => { c.b.box(-0.35, 0.825, ZF, 0.25, 0.575, 0.02, c.dark).box(0.1, 0.825, ZF, 0.25, 0.575, 0.02, c.dark).box(-0.1, 0.825, ZF, 0.2, 0.575, 0.01, c.light).box(-0.35, 0.825, -0.22, 0.7, 0.575, 0.02, c.dark); c.arms(c.light, { old: true }); }],
    ["tunic", "Tunique", null, (c) => { c.b.box(-0.03125, 0.825, ZF, 0.0625, 0.5, 0.015, c.dark).box(-0.1875, 1.3375, ZF, 0.375, 0.0625, 0.02, c.light); for (let i = 0; i < 3; i++) c.b.box(-0.03125, 0.9 + i * 0.15, ZF + 0.015, 0.0625, 0.0625, 0.01, BRASS); c.arms(c.shirt, { old: true }); }],
    ["braces", "Bretelles", null, (c) => { c.b.box(-0.25, 0.825, ZF, 0.0625, 0.575, 0.015, LEATHER).box(0.1875, 0.825, ZF, 0.0625, 0.575, 0.015, LEATHER).box(-0.25, 0.825, -0.215, 0.0625, 0.575, 0.015, LEATHER).box(0.1875, 0.825, -0.215, 0.0625, 0.575, 0.015, LEATHER); c.arms(c.shirt, { old: true }); }],
    // a pocket, two strings, the hood down on the nape
    ["hoodie", "Sweat à capuche", null, (c) => { c.b.box(-0.2, 0.9, ZF, 0.4, 0.17, 0.02, c.dark).box(-0.085, 1.14, ZF, 0.025, 0.2, 0.015, CLOTH).box(0.06, 1.14, ZF, 0.025, 0.2, 0.015, CLOTH).box(-0.355, 0.825, -0.205, 0.71, 0.06, 0.41, c.dark).box(-0.305, 1.3, -0.305, 0.61, 0.13, 0.105, c.dark).box(-0.2, 1.34, ZF, 0.4, 0.06, 0.02, c.dark); c.arms(c.shirt, { cuff: c.dark }); }],
    ["striped", "Marinière", null, (c) => { for (const y of [0.93, 1.08, 1.23]) c.b.box(-0.355, y, -0.205, 0.71, 0.06, 0.41, CLOTH); c.arms(c.shirt, { more: () => [seg(AW, -0.2, 0.05, CLOTH, 0.005), seg(AW, -0.38, 0.05, CLOTH, 0.005)] }); }],
    // redrawn for the game: crossed lapels on a shirt, two rows of buttons, a collar that stands up round the neck, and a skirt down to the calf
    // that wraps each leg (it swings with the stride), open in front and slit behind on a dark lining
    ["coat", "Manteau long", null, (c) => {
      c.b.box(-0.06, 1.12, ZF, 0.12, 0.28, 0.008, CLOTH).box(-0.19, 1.12, ZF, 0.13, 0.28, 0.022, c.dark).box(0.06, 1.12, ZF, 0.13, 0.28, 0.022, c.dark).box(-0.165, 1.02, ZF, 0.105, 0.1, 0.022, c.dark).box(0.06, 1.02, ZF, 0.1, 0.1, 0.022, c.dark).box(0.02, 0.825, ZF, 0.025, 0.195, 0.012, c.dark);
      for (const x of [-0.11, 0.085]) for (const y of [0.88, 0.97]) c.b.box(x, y, ZF, 0.045, 0.045, 0.025, BRASS);
      c.b.box(-0.304, 1.365, -0.26, 0.608, 0.12, 0.075, c.dark).box(-0.365, 0.695, -0.215, 0.73, 0.135, 0.43, c.shirt).box(-0.043, 0.24, -0.128, 0.086, 0.46, 0.256, sh(c.shirt, 0.45));
      both((sd) => c.b.box(sx(sd, 0.249, 0.055), 1.365, -0.185, 0.055, 0.1, 0.3, c.dark));
      c.leg(() => [seg(LW, -0.45, 0.45, c.shirt, 0.054), seg(LW, -0.49, 0.04, c.dark, 0.054)]);
      c.arms(c.shirt, { cuff: c.dark, more: () => [seg(AW, -0.07, 0.05, c.dark, 0.014)] }); }],
    // slashes on the chest, a ruff, puffed shoulders
    ["doublet", "Pourpoint", null, (c) => { c.b.box(-0.02, 0.825, ZF, 0.04, 0.575, 0.012, c.dark).box(-0.245, 1.37, -0.245, 0.49, 0.045, 0.49, CLOTH).box(-0.365, 0.8, -0.215, 0.73, 0.06, 0.43, c.dark); both((sd) => { for (const y of [1.08, 1.2]) c.b.box(sx(sd, 0.12, 0.14), y, ZF, 0.14, 0.05, 0.015, CLOTH); }); c.arms(c.shirt, { cuff: c.dark, more: () => [seg(AW, -0.16, 0.165, c.light, 0.025)] }); }],
    ["rolled", "Chemise retroussée", null, (c) => { c.b.box(-0.07, 1.27, ZF, 0.14, 0.13, 0.01, c.skin).box(-0.17, 1.3, ZF, 0.1, 0.1, 0.02, c.light).box(0.07, 1.3, ZF, 0.1, 0.1, 0.02, c.light).box(-0.02, 0.825, ZF, 0.04, 0.445, 0.012, c.light); c.arms(c.shirt, { len: 0.26, more: () => [seg(AW, -0.26, 0.06, c.light, 0.012)] }); }],
    // worn over a pale shirt: wide enough to cover the arms at the shoulder
    ["poncho", "Poncho", null, (c) => { c.tc = CLOTH; c.b.box(-0.55, 1.152, -0.255, 1.1, 0.058, 0.51, c.shirt).box(-0.55, 1.21, -0.255, 1.1, 0.05, 0.51, c.light).box(-0.55, 1.26, -0.255, 1.1, 0.13, 0.51, c.shirt).box(-0.3, 1.0, -0.245, 0.6, 0.152, 0.49, c.shirt).box(-0.17, 0.88, -0.245, 0.34, 0.12, 0.49, c.dark); c.arms(CLOTH, { cuff: sh(CLOTH, 0.8) }); }],
    ["dungarees", "Salopette", null, (c) => { c.tc = CLOTH; c.b.box(-0.2, 0.825, ZF, 0.4, 0.36, 0.02, c.shirt).box(-0.09, 0.95, 0.22, 0.18, 0.12, 0.005, c.dark).box(-0.25, 0.825, -0.22, 0.5, 0.2, 0.02, c.shirt).box(-0.365, 0.695, -0.215, 0.73, 0.13, 0.43, c.shirt); both((sd) => c.b.box(sx(sd, 0.13, 0.07), 1.185, ZF, 0.07, 0.215, 0.015, c.shirt).box(sx(sd, 0.13, 0.07), 1.025, -0.215, 0.07, 0.375, 0.015, c.shirt).box(sx(sd, 0.145, 0.04), 1.16, ZF, 0.04, 0.04, 0.025, BRASS)); c.arms(CLOTH, { cuff: sh(CLOTH, 0.8) }); }],
    // a quartered tabard over mail
    ["tabard", "Tabard", "commun", (c) => { c.tc = MAIL; for (const [x, y, hh, k] of [[-0.25, 1.1, 0.3, c.shirt], [0, 1.1, 0.3, CLOTH], [-0.25, 0.825, 0.275, CLOTH], [0, 0.825, 0.275, c.shirt]]) c.b.box(x, y, ZF, 0.25, hh, 0.02, k); c.b.box(-0.25, 0.825, -0.22, 0.25, 0.575, 0.02, c.shirt).box(0, 0.825, -0.22, 0.25, 0.575, 0.02, CLOTH).box(-0.25, 0.7, 0.212, 0.25, 0.12, 0.013, c.shirt).box(0, 0.7, 0.212, 0.25, 0.12, 0.013, CLOTH); c.leg((sd) => [[sd < 0 ? -0.08 : -0.17, -0.12, 0.212, 0.25, 0.12, 0.013, sd < 0 ? c.shirt : CLOTH]]); c.arms(MAIL, { cuff: STEELD }); }],
    // a leather jerkin, a fur collar, bracers
    ["jerkin", "Veste d'aventurier", "peu", (c) => { c.b.box(-0.35, 0.825, ZF, 0.25, 0.575, 0.02, HIDE).box(0.1, 0.825, ZF, 0.25, 0.575, 0.02, HIDE).box(-0.35, 0.825, -0.22, 0.7, 0.575, 0.02, HIDE).box(-0.335, 1.33, -0.245, 0.67, 0.08, 0.49, "#cdbb96"); for (const y of [0.95, 1.07, 1.19]) c.b.box(-0.08, y, ZF, 0.16, 0.025, 0.012, CLOTH); both((sd) => c.b.box(sx(sd, 0.2, 0.04), 1.2, ZF, 0.04, 0.04, 0.025, BRASS)); c.arms(c.shirt, { len: 0.26, more: () => [seg(AW, -0.26, 0.05, c.light, 0.012), seg(AW, -0.5, 0.15, HIDED, 0.008)] }); }],
    // a harlequin's coat in the top's colour and the second accent
    ["motley", "Habit de bouffon", "rare", (c) => { for (let i = 0; i < 3; i++) { const x = i % 2 ? -0.35 : 0, y = 0.825 + i * 0.19, hh = i < 2 ? 0.19 : 0.185; c.b.box(x, y, ZF, 0.35, hh, 0.015, c.a2).box(-0.35 - x, y, -0.215, 0.35, hh, 0.015, c.a2); } for (const x of [-0.3, -0.08, 0.14]) c.b.box(x, 1.29, ZF, 0.16, 0.09, 0.02, CLOTH).box(x + 0.06, 1.25, ZF, 0.04, 0.04, 0.025, BRASS); c.arms((sd) => (sd < 0 ? c.a2 : c.shirt), { cuff: CLOTH }); }],
    ["plate", "Armure de plates", "rare", (c) => { c.tc = STEEL; c.b.box(-0.3, 1.02, ZF, 0.6, 0.33, 0.02, STEELL).box(-0.3, 0.99, ZF, 0.6, 0.02, 0.015, STEELD).box(-0.355, 0.825, -0.205, 0.71, 0.08, 0.41, STEELD).box(-0.225, 1.36, -0.225, 0.45, 0.06, 0.45, STEELD).box(-0.3, 0.95, -0.22, 0.6, 0.385, 0.02, STEELL).box(-0.03, 1.08, ZF, 0.06, 0.2, 0.025, c.shirt).box(-0.09, 1.17, ZF, 0.06, 0.05, 0.025, c.shirt).box(0.03, 1.17, ZF, 0.06, 0.05, 0.025, c.shirt); c.arms(STEEL, { hand: STEELD, more: () => [seg(AW, -0.13, 0.14, STEELL, 0.03), seg(AW, -0.16, 0.03, c.shirt, 0.036), seg(AW, -0.5, 0.08, STEELD, 0.01)] }); }],
    // runes that glow, a short cape on the shoulders, wide sleeves
    ["magerobe", "Robe de mage", "epique", (c) => { c.b.box(-0.07, 0.825, ZF, 0.14, 0.575, 0.012, c.dark).box(-0.4, 1.28, -0.245, 0.8, 0.11, 0.49, c.dark).box(-0.04, 1.3, ZF, 0.08, 0.08, 0.055, GOLD, true).box(-0.355, 0.825, -0.205, 0.71, 0.05, 0.41, BRASS).box(-0.3, 1.39, -0.26, 0.6, 0.14, 0.06, c.dark); for (const y of [0.92, 1.05, 1.18]) c.b.box(-0.03, y, ZF, 0.06, 0.06, 0.02, RUNE, true); c.arms(c.shirt, { more: () => [seg(AW, -0.5, 0.2, c.shirt, 0.03), seg(AW, -0.505, 0.045, BRASS, 0.036)] }); }],
    // velvet, ermine on the shoulders and the cuffs, a stone at the neck
    ["mantle", "Manteau royal", "legendaire", (c) => { c.b.box(-0.47, 1.24, -0.245, 0.94, 0.15, 0.49, FUR).box(-0.14, 0.825, ZF, 0.09, 0.415, 0.02, FUR).box(0.05, 0.825, ZF, 0.09, 0.415, 0.02, FUR).box(-0.05, 0.825, ZF, 0.1, 0.415, 0.01, "#b8922e").box(-0.04, 1.28, 0.245, 0.08, 0.08, 0.015, RUBY, true); for (const x of [-0.36, -0.2, 0.15, 0.31]) c.b.box(x, 1.29, 0.245, 0.05, 0.05, 0.01, INK); tails(c, c.shirt, FUR); c.arms(c.shirt, { more: () => [seg(AW, -0.5, 0.07, FUR, 0.02)] }); }],
    /* ----- new for the game (28/12) ----- */
    // its skirt below the belt is in two halves, one on each leg: it goes with a stride, a kick, a bow
    ["surcoat", "Surcot de chevalier", "rare", (c) => { c.tc = MAIL; c.b.box(-0.25, 0.825, ZF, 0.5, 0.575, 0.02, c.shirt).box(-0.25, 0.825, -0.22, 0.5, 0.575, 0.02, c.shirt).box(-0.25, 0.695, 0.195, 0.5, 0.125, 0.03, c.shirt).box(-0.03, 0.93, ZF, 0.06, 0.38, 0.025, CLOTH).box(-0.12, 1.14, ZF, 0.09, 0.06, 0.025, CLOTH).box(0.03, 1.14, ZF, 0.09, 0.06, 0.025, CLOTH).box(-0.225, 1.36, -0.225, 0.45, 0.06, 0.45, STEELD); c.leg((sd) => [[sd < 0 ? -0.08 : -0.17, -0.12, 0.195, 0.25, 0.115, 0.03, c.shirt]]); c.arms(MAIL, { cuff: STEELD, more: () => [seg(AW, -0.13, 0.14, STEELL, 0.03)] }); }],
    ["enchanter", "Tunique d'enchanteur", "epique", (c) => { c.b.box(-0.105, 0.865, ZF, 0.21, 0.43, 0.012, c.dark).box(-0.355, 0.825, -0.205, 0.71, 0.05, 0.41, BRASS).box(-0.4, 1.28, -0.245, 0.8, 0.11, 0.49, c.light).box(-0.04, 1.3, 0.245, 0.08, 0.07, 0.015, BRASS); for (let i = 0; i < 4; i++) c.b.box(i % 2 ? 0.01 : -0.06, 0.9 + i * 0.1, ZF, 0.05, 0.035, 0.02, RUNE, true); c.arms(c.shirt, { more: () => [seg(AW, -0.5, 0.2, c.dark, 0.03), seg(AW, -0.32, 0.03, BRASS, 0.036)] }); }],
    ["smith", "Tenue de forgeron", "peu", (c) => { c.b.box(-0.21, 0.865, ZF, 0.42, 0.415, 0.02, HIDE).box(-0.105, 0.925, ZF, 0.21, 0.105, 0.025, HIDED).box(-0.21, 1.28, ZF, 0.052, 0.105, 0.015, HIDED).box(0.158, 1.28, ZF, 0.052, 0.105, 0.015, HIDED).box(-0.199, 1.243, ZF, 0.03, 0.03, 0.025, BRASS).box(0.169, 1.243, ZF, 0.03, 0.03, 0.025, BRASS); c.arms(c.shirt, { len: 0.14, more: () => [seg(AW, -0.5, 0.14, HIDED, 0.012), seg(AW, -0.16, 0.03, c.dark, 0.007)] }); }],
    ["minstrel", "Veste de ménestrel", "peu", (c) => { c.b.box(-0.052, 0.9, ZF, 0.104, 0.425, 0.012, CLOTH).box(-0.245, 1.37, -0.245, 0.49, 0.045, 0.49, CLOTH).box(-0.365, 0.8, -0.215, 0.73, 0.06, 0.43, c.dark); for (let i = 0; i < 4; i++) c.b.box(-0.042, 0.94 + i * 0.1, ZF, 0.084, 0.022, 0.02, c.dark); both((sd) => c.b.box(sx(sd, 0.12, 0.05), 0.9, ZF, 0.05, 0.4, 0.015, c.a2)); c.arms(c.shirt, { cuff: CLOTH, more: () => [seg(AW, -0.2, 0.205, c.a2, 0.03), seg(AW, -0.23, 0.03, c.dark, 0.036)] }); }],
    ["merchant", "Habit de marchand", "peu", (c) => { c.b.box(-0.1, 0.95, ZF, 0.2, 0.38, 0.01, CLOTH).box(-0.335, 1.33, -0.245, 0.67, 0.08, 0.49, FUR); both((sd) => c.b.box(sx(sd, 0.1, 0.09), 0.95, ZF, 0.09, 0.38, 0.02, FUR)); for (const y of [1.0, 1.12, 1.24]) c.b.box(-0.016, y, ZF, 0.032, 0.032, 0.025, BRASS); tails(c, c.shirt); c.arms(c.shirt, { cuff: FUR }); }],
  ];

  /* ----- legs, in the trousers' colour. A skirt or a robe is cut in two halves that follow the legs, with a fixed panel between them ----- */
  const robe = (c, hem) => () => [seg(LW, -0.69, 0.09, sh(c.pants, 0.6)), seg(LW, -0.6, 0.6, c.pants, 0.025), seg(LW, -0.6, 0.05, hem, 0.035)];
  const LEGS = [
    ["trousers", "Pantalon", null, (c) => c.leg(() => [seg(LW, -0.69, 0.69, c.pants), seg(LW, -0.4, 0.0625, sh(c.pants, 0.8), 0.005, 0.04)])],
    ["shorts", "Culotte courte", null, (c) => c.leg(() => [seg(LW, -0.69, 0.37, c.skin), seg(LW, -0.32, 0.32, c.pants), seg(LW, -0.32, 0.05, sh(c.pants, 0.75), 0.01)])],
    // redrawn for the game: a yoke at the hips, then two flared tiers and a hem on each leg (they meet in the middle and swing with the stride),
    // a dark lining between them
    ["skirt", "Jupe", null, (c) => { c.leg(() => [seg(LW, -0.69, 0.69, c.skin), seg(LW, -0.27, 0.15, c.pants, 0.062), seg(LW, -0.4, 0.13, sh(c.pants, 0.9), 0.076), seg(LW, -0.43, 0.03, sh(c.pants, 0.7), 0.082)]); c.b.box(-0.33, 0.56, -0.165, 0.66, 0.14, 0.33, c.pants).box(-0.1, 0.3, -0.136, 0.2, 0.28, 0.272, sh(c.pants, 0.55)); }],
    ["robe", "Bas de robe", null, (c) => { c.leg(robe(c, sh(c.pants, 0.72))); c.b.box(-0.05, 0.12, -0.135, 0.1, 0.58, 0.27, c.pants); }],
    ["patched", "Pantalon rapiécé", null, (c) => c.leg((sd) => [seg(LW, -0.69, 0.69, c.pants), ...(sd < 0 ? [[-0.08, -0.455, 0.12, 0.14, 0.13, 0.015, "#9a7a4a"]] : [[-0.06, -0.22, 0.12, 0.13, 0.11, 0.015, sh(c.pants, 1.5)], [-0.1, -0.53, -0.135, 0.13, 0.11, 0.015, "#9a7a4a"]])])],
    ["baggy", "Sarouel", null, (c) => { c.leg(() => [seg(LW, -0.69, 0.14, c.pants), seg(LW, -0.55, 0.55, c.pants, 0.035), seg(LW, -0.58, 0.05, sh(c.pants, 0.7), 0.015)]); c.b.box(-0.05, 0.25, -0.15, 0.1, 0.45, 0.3, c.pants); }],
    // one leg in the trousers' colour, the other in the second accent, puffed breeches the other way round
    ["hose", "Chausses bicolores", "commun", (c) => { c.leg((sd) => [seg(LW, -0.69, 0.69, sd < 0 ? c.pants : c.a2), seg(LW, -0.22, 0.22, sd < 0 ? c.a2 : c.pants, 0.04)]); c.b.box(-0.05, 0.5, -0.14, 0.1, 0.2, 0.28, sh(c.pants, 0.8)); }],
    ["greaves", "Jambières d'acier", "rare", (c) => c.leg(() => [seg(LW, -0.69, 0.69, c.pants), seg(LW, -0.56, 0.26, STEEL, 0.015), [-0.1, -0.32, 0.1, 0.2, 0.1, 0.06, STEELL], [-0.02, -0.29, 0.16, 0.04, 0.04, 0.008, BRASS], seg(LW, -0.14, 0.04, HIDED, 0.01)])],
    ["starrobe", "Robe étoilée", "epique", (c) => { c.leg((sd) => [...robe(c, BRASS)(sd), [sd < 0 ? -0.07 : 0.02, sd < 0 ? -0.3 : -0.42, 0.15, 0.045, 0.045, 0.008, GOLD, true], [sd < 0 ? 0.03 : -0.08, sd < 0 ? -0.5 : -0.18, 0.15, 0.035, 0.035, 0.008, SPARK, true]]); c.b.box(-0.05, 0.12, -0.135, 0.1, 0.58, 0.27, c.pants); }],
    /* ----- new for the game (28/12) ----- */
    ["mailleg", "Chausses de mailles", "peu", (c) => c.leg(() => [seg(LW, -0.69, 0.69, MAIL), seg(LW, -0.362, 0.08, STEELD, 0.015), [-0.08, -0.357, 0.1, 0.16, 0.07, 0.06, STEELL], seg(LW, -0.14, 0.04, HIDED, 0.01)])],
    ["runelegs", "Braies runiques", "rare", (c) => c.leg(() => [seg(LW, -0.69, 0.69, c.pants), seg(LW, -0.36, 0.05, sh(c.pants, 0.7), 0.015), [-0.03, -0.24, 0.12, 0.06, 0.035, 0.007, RUNE, true], [-0.03, -0.17, 0.12, 0.06, 0.035, 0.007, RUNE, true], seg(LW, -0.1, 0.025, RUNE, 0.007, 0, true)])],
    ["smithlegs", "Braies de forge", "commun", (c) => c.leg(() => [seg(LW, -0.69, 0.69, c.pants), [-0.09, -0.362, 0.1, 0.18, 0.11, 0.06, HIDE], seg(LW, -0.2, 0.04, HIDED, 0.01)])],
    ["bardlegs", "Culotte bouffante", "commun", (c) => { c.leg(() => [seg(LW, -0.69, 0.345, CLOTH), seg(LW, -0.345, 0.345, c.pants, 0.035), seg(LW, -0.38, 0.035, sh(c.pants, 0.7), 0.015), [-0.075, -0.3, 0.155, 0.03, 0.22, 0.006, c.a2], [0.045, -0.3, 0.155, 0.03, 0.22, 0.006, c.a2]]); c.b.box(-0.05, 0.36, -0.15, 0.1, 0.34, 0.3, c.pants); }],
    // thin lines down each face of the leg, from above the ankle (a sandal's strap) to the hip
    ["stripes", "Braies rayées", null, (c) => c.leg(() => { const k = mix(c.pants, CLOTH, 0.5); return [seg(LW, -0.69, 0.69, c.pants), ...[-0.085, 0.05].flatMap((x) => [[x, -0.54, 0.12, 0.035, 0.54, 0.007, k], [x, -0.54, -0.127, 0.035, 0.54, 0.007, k]]), [-0.127, -0.54, -0.0175, 0.007, 0.54, 0.035, k], [0.12, -0.54, -0.0175, 0.007, 0.54, 0.035, k]]; })],
  ];

  /* ----- shoes, in their own colour: drawn over the foot of the leg ----- */
  const sole = (col, grow = 0.02, toe = 0.04, h = 0.04) => seg(LW, -0.7, h, col, grow, toe);
  const sandal = (c) => [seg(LW, -0.695, 0.1, c.skin, 0.005, 0.04), sole(HIDED, 0.02, 0.04, 0.03), seg(LW, -0.63, 0.025, c.sc, 0.01, 0.04)];
  const SHOES = [
    ["shoes", "Souliers", null, (c) => c.leg(() => [seg(LW, -0.695, 0.12, c.sc, 0.01, 0.04), sole(INK)])],
    ["boots", "Bottes", null, (c) => c.leg(() => [seg(LW, -0.695, 0.12, c.sc, 0.01, 0.04), seg(LW, -0.575, 0.18, c.sc, 0.01), seg(LW, -0.44, 0.06, sh(c.sc, 1.35), 0.02), sole(INK)])],
    ["sandals", "Sandales", null, (c) => c.leg(() => [...sandal(c), seg(LW, -0.57, 0.025, c.sc, 0.01)])],
    ["clogs", "Sabots", null, (c) => c.leg(() => [seg(LW, -0.695, 0.11, c.sc, 0.02, 0.07), seg(LW, -0.6, 0.02, sh(c.sc, 1.4), 0.03, 0.07), sole(sh(c.sc, 0.6), 0.03, 0.07, 0.03)])],
    // a long toe that curls up
    ["poulaines", "Poulaines", null, (c) => c.leg(() => [seg(LW, -0.695, 0.12, c.sc, 0.01, 0.04), [-0.06, -0.695, 0.17, 0.12, 0.07, 0.1, c.sc], [-0.03, -0.66, 0.27, 0.06, 0.09, 0.05, c.sc], sole(INK)])],
    ["sabatons", "Solerets d'acier", "peu", (c) => c.leg(() => [seg(LW, -0.695, 0.12, STEEL, 0.01, 0.05), seg(LW, -0.575, 0.16, STEEL, 0.01), seg(LW, -0.44, 0.03, BRASS, 0.02), sole(STEELD, 0.02, 0.05, 0.035)])],
    // redrawn for the game: straps up the ankle, and on the outer side a wing of three feathers, each longer and thinner than the last, its tip alight
    ["winged", "Sandales ailées", "epique", (c) => c.leg((sd) => [...sandal(c), seg(LW, -0.55, 0.025, c.sc, 0.01), seg(LW, -0.47, 0.025, c.sc, 0.01),
      [sx(sd, 0.13, 0.04), -0.64, -0.1, 0.04, 0.1, 0.12, FUR], [sx(sd, 0.13, 0.035), -0.607, -0.24, 0.035, 0.077, 0.14, FUR], [sx(sd, 0.13, 0.03), -0.53, -0.3, 0.03, 0.06, 0.16, WHITE], [sx(sd, 0.13, 0.025), -0.47, -0.34, 0.025, 0.05, 0.14, FUR], [sx(sd, 0.13, 0.025), -0.42, -0.36, 0.025, 0.04, 0.08, SPARK, true]])],
    /* ----- new for the game (28/12) ----- */
    ["spurs", "Bottes à éperons", "commun", (c) => c.leg(() => [seg(LW, -0.695, 0.12, c.sc, 0.01, 0.04), seg(LW, -0.575, 0.18, c.sc, 0.01), seg(LW, -0.44, 0.045, STEELD, 0.02), sole(INK), [-0.02, -0.655, -0.19, 0.04, 0.03, 0.06, BRASS], [-0.032, -0.672, -0.222, 0.064, 0.064, 0.032, BRASS]])],
    ["babouches", "Babouches runiques", "rare", (c) => c.leg(() => [seg(LW, -0.695, 0.1, c.sc, 0.01, 0.04), [-0.05, -0.695, 0.17, 0.1, 0.06, 0.07, c.sc], [-0.03, -0.655, 0.24, 0.06, 0.085, 0.04, c.sc], [-0.02, -0.57, 0.245, 0.04, 0.035, 0.03, RUNE, true], seg(LW, -0.62, 0.02, BRASS, 0.02), sole(sh(c.sc, 0.6))])],
    ["smithboots", "Brodequins de forge", "commun", (c) => c.leg(() => [seg(LW, -0.695, 0.12, c.sc, 0.01, 0.04), seg(LW, -0.575, 0.13, c.sc, 0.01), [-0.136, -0.66, 0.13, 0.272, 0.07, 0.07, STEELD], seg(LW, -0.46, 0.03, HIDED, 0.02), sole(INK, 0.03, 0.06, 0.04)])],
    ["bardshoes", "Souliers à boucle", "commun", (c) => c.leg(() => [seg(LW, -0.695, 0.12, c.sc, 0.01, 0.04), sole(INK), [-0.045, -0.575, 0.125, 0.09, 0.012, 0.04, BRASS], [-0.06, -0.575, 0.06, 0.12, 0.045, 0.08, c.sc]])],
    ["merchboots", "Bottes à revers", "commun", (c) => c.leg(() => [seg(LW, -0.695, 0.12, c.sc, 0.01, 0.04), seg(LW, -0.575, 0.18, c.sc, 0.01), seg(LW, -0.45, 0.07, sh(c.sc, 1.35), 0.03), seg(LW, -0.56, 0.03, HIDED, 0.02), [-0.03, -0.562, 0.14, 0.06, 0.034, 0.008, BRASS], sole(HIDED)])],
  ];

  /* ----- on the body, in the second accent. They lie a little in front of the top (z 0.23 and more) ----- */
  const strapUp = (c, col, n = 5) => { for (let i = 0; i < n; i++) c.b.box(0.175 - i * 0.125, 1.3 - i * 0.11, ZF, 0.125, 0.0625, 0.03, col); };
  const EXTRA = [
    ["none", "Rien", null, () => { /* nothing to draw */ }],
    // its end sways (32-wear-5-anim.js)
    ["scarf", "Écharpe", null, (c) => { c.b.box(-0.275, 1.3425, -0.275, 0.55, 0.1075, 0.55, c.a2); c.anim("scarf", [0.12, 1.345, ZF], () => c.b.box(0.05, 1.05, ZF, 0.14, 0.3, 0.04, c.a2).box(0.05, 1, ZF, 0.14, 0.05, 0.04, sh(c.a2, 1.3))); }],
    ["apron", "Tablier", null, { tint: false, draw: (c) => c.b.box(-0.22, 0.72, 0.205, 0.44, 0.5, 0.035, "#d8d2c2").box(-0.22, 1.2, 0.205, 0.0625, 0.2, 0.025, "#d8d2c2").box(0.1575, 1.2, 0.205, 0.0625, 0.2, 0.025, "#d8d2c2").box(-0.125, 0.85, 0.24, 0.25, 0.125, 0.01, "#bdb7a6") }],
    ["satchel", "Sacoche", null, { tint: false, draw: (c) => { for (let i = 0; i < 5; i++) c.b.box(-0.3 + i * 0.125, 1.3 - i * 0.11, ZF, 0.125, 0.0625, 0.03, HIDED); c.b.box(0.3, 0.72, -0.1, 0.1, 0.25, 0.295, HIDE).box(0.3, 0.9, -0.105, 0.11, 0.075, 0.315, HIDED).box(0.4, 0.86, 0.02, 0.02, 0.0625, 0.0625, BRASS); } }],
    ["necklace", "Collier", null, (c) => c.b.box(-0.12, 1.25, ZF, 0.03, 0.15, 0.03, BRASS).box(0.09, 1.25, ZF, 0.03, 0.15, 0.03, BRASS).box(-0.09, 1.22, ZF, 0.18, 0.03, 0.03, BRASS).box(-0.04, 1.13, ZF, 0.08, 0.09, 0.04, c.a2)],
    ["pouch", "Bourse", null, { tint: false, draw: (c) => c.b.box(0.1, 0.58, 0.2, 0.17, 0.17, 0.08, HIDE).box(0.095, 0.69, 0.205, 0.18, 0.07, 0.08, HIDED).box(0.17, 0.7, 0.285, 0.03, 0.03, 0.008, BRASS).box(0.15, 0.76, 0.21, 0.07, 0.075, 0.03, HIDED) }],
    // redrawn for the game: two wings wider at their tips, a fold on each, a darker knot
    ["bowtie", "Nœud papillon", null, (c) => { both((sd) => c.b.box(sx(sd, 0.09, 0.06), 1.261, ZF, 0.06, 0.12, 0.03, c.a2).box(sx(sd, 0.025, 0.065), 1.281, ZF, 0.065, 0.08, 0.03, c.a2).box(sx(sd, 0.05, 0.09), 1.305, ZF, 0.09, 0.02, 0.0375, sh(c.a2, 0.78))); c.b.box(-0.025, 1.286, ZF, 0.05, 0.07, 0.05, sh(c.a2, 0.66)); }],
    // redrawn for the game: a strap in ten small steps from the shoulder to the hip, front and back, a brass buckle, four capped vials in its loops
    // (heights and depths picked with tools/wearaudit.mjs: no plane shared with any other piece)
    ["bandolier", "Bandoulière", null, (c) => { for (let i = 0; i < 10; i++) c.b.box(0.205 - i * 0.0615, 1.273 - i * 0.05, ZF, 0.0615, 0.1, 0.03, HIDE).box(0.2085 - i * 0.0615, 1.267 - i * 0.05, -0.2765, 0.0615, 0.1, 0.0765, HIDE); c.b.box(0.0895, 1.178, ZF, 0.07, 0.065, 0.04, BRASS); for (const i of [5, 6, 7, 8]) c.b.box(0.2105 - i * 0.0615, 1.238 - i * 0.05, ZF, 0.05, 0.1, 0.05, c.a2).box(0.2105 - i * 0.0615, 1.338 - i * 0.05, ZF, 0.05, 0.025, 0.056, BRASS); }],
    // redrawn for the game: a bloom of four thin petals, four lighter ones proud between them, a raised heart, a stem and two leaves
    // (its petals are under 4 cm thick and its planes clear a braid's by 5 mm: hair that falls on the chest crosses it)
    ["flower", "Fleur", null, (c) => { const x = 0.214, y = 1.245, l = sh(c.a2, 1.25), lf = sh(GREEN, 0.8);
      c.b.box(x - 0.012, 0.98, ZF, 0.024, 0.15, 0.03, GREEN).box(x - 0.075, 1.03, ZF, 0.06, 0.04, 0.0285, lf).box(x + 0.015, 1.07, ZF, 0.06, 0.04, 0.0285, lf).box(x - 0.04, y - 0.04, ZF, 0.08, 0.08, 0.072, "#f2c84b");
      c.b.box(x - 0.045, y + 0.04, ZF, 0.09, 0.075, 0.0295, c.a2).box(x - 0.045, y - 0.115, ZF, 0.09, 0.075, 0.0295, c.a2).box(x - 0.115, y - 0.045, ZF, 0.075, 0.09, 0.0295, c.a2).box(x + 0.04, y - 0.045, ZF, 0.075, 0.09, 0.0295, c.a2);
      for (const [dx, dy] of [[-0.095, 0.045], [0.045, 0.045], [-0.095, -0.09], [0.045, -0.09]]) c.b.box(x + dx, y + dy, ZF, 0.05, 0.05, 0.04, l); }],
    // redrawn for the game: a bar, a ribbon of three stripes, a round medal in steps and its raised star (all under 4 cm thick, as the flower)
    ["medal", "Médaille", "commun", (c) => c.b.box(0.115, 1.3, ZF, 0.15, 0.035, 0.038, BRASS).box(0.125, 1.18, ZF, 0.045, 0.12, 0.03, c.a2).box(0.17, 1.18, ZF, 0.04, 0.12, 0.034, CLOTH).box(0.21, 1.18, ZF, 0.045, 0.12, 0.03, c.a2).box(0.155, 1.06, ZF, 0.08, 0.12, 0.036, BRASS).box(0.135, 1.08, ZF, 0.12, 0.08, 0.036, BRASS).box(0.1755, 1.1005, ZF, 0.039, 0.039, 0.046, "#f6e08a")],
    // a cage of four posts; its flame wavers (32-wear-5-anim.js)
    ["lantern", "Lanterne", "peu", { tint: false, draw: (c) => c.held(() => { c.b.box(-0.471, 0.77, 0.12, 0.03, 0.04, 0.09, INK).box(-0.471, 0.69, 0.21, 0.03, 0.12, 0.03, INK).box(-0.521, 0.655, 0.205, 0.13, 0.035, 0.115, BRASS).box(-0.521, 0.52, 0.3, 0.02, 0.135, 0.02, BRASS).box(-0.411, 0.52, 0.3, 0.02, 0.135, 0.02, BRASS).box(-0.521, 0.49, 0.205, 0.13, 0.03, 0.115, BRASS); c.anim("flame", [-0.45, 0.52, 0.265], () => c.b.box(-0.506, 0.52, 0.225, 0.1, 0.135, 0.08, "#ffd27a", true)); }) }],
    // a sword in its scabbard, on the hip
    ["sword", "Épée au côté", "rare", (c) => c.b.box(-0.43, 0.22, -0.2, 0.06, 0.55, 0.1, sh(c.a2, 0.7)).box(-0.46, 0.77, -0.22, 0.12, 0.035, 0.14, BRASS).box(-0.42, 0.805, -0.17, 0.04, 0.13, 0.04, HIDED).box(-0.43, 0.935, -0.18, 0.06, 0.05, 0.06, BRASS).box(-0.435, 0.2, -0.205, 0.07, 0.07, 0.11, BRASS).box(-0.415, 0.985, -0.165, 0.03, 0.02, 0.03, RUBY, true)],
    // the pink stone of those who boost the server
    ["boost", "Gemme de boost", "epique", { tint: false, draw: (c) => c.b.box(-0.2, 1.12, ZF, 0.1, 0.16, 0.03, BRASS).box(-0.24, 1.17, ZF, 0.18, 0.06, 0.03, BRASS).box(-0.18, 1.14, ZF, 0.06, 0.12, 0.04, BOOST, true).box(-0.22, 1.18, ZF, 0.14, 0.04, 0.04, BOOST, true).box(-0.17, 1.21, ZF, 0.02, 0.02, 0.05, WHITE, true).box(-0.32, 1.3, 0.25, 0.03, 0.03, 0.03, BOOST, true).box(-0.06, 1.05, 0.27, 0.025, 0.025, 0.025, BOOST, true).box(-0.02, 1.27, 0.26, 0.02, 0.02, 0.02, WHITE, true) }],
    ["tome", "Grimoire ardent", "legendaire", (c) => { strapUp(c, BRASS, 4); c.b.box(0.12, 0.74, 0.21, 0.2, 0.26, 0.09, c.a2).box(0.13, 0.75, 0.215, 0.2, 0.24, 0.08, CLOTH).box(0.19, 0.82, 0.3, 0.06, 0.12, 0.008, RUNE, true).box(0.16, 0.86, 0.3, 0.12, 0.04, 0.008, RUNE, true).box(0.3, 0.84, 0.25, 0.035, 0.06, 0.06, BRASS).box(0.2, 1.05, 0.29, 0.03, 0.03, 0.03, RUNE, true).box(0.28, 1.12, 0.27, 0.025, 0.025, 0.025, EMBER, true); }],
    /* ----- new for the game (28/12): what the left hand holds is drawn in front of the hand, and goes with the arm (c.held) ----- */
    ["longsword", "Épée en main", "peu", { tint: false, draw: (c) => c.held(() => c.b.box(-0.476, 0.79, 0.12, 0.04, 0.06, 0.045, HIDED).box(-0.476, 0.75, 0.165, 0.04, 0.15, 0.04, HIDED).box(-0.485, 0.7, 0.156, 0.058, 0.05, 0.058, BRASS).box(-0.541, 0.9, 0.158, 0.17, 0.035, 0.054, BRASS).box(-0.482, 0.935, 0.175, 0.052, 0.42, 0.02, STEELL).box(-0.463, 0.97, 0.195, 0.014, 0.34, 0.005, STEELD).box(-0.466, 1.361, 0.177, 0.032, 0.05, 0.016, STEELL)) }],
    // its orb breathes
    ["staff", "Bâton lumineux", "epique", (c) => c.held(() => { c.b.box(-0.482, 0.79, 0.12, 0.04, 0.06, 0.045, WOOD).box(-0.482, 0.25, 0.165, 0.04, 1.09, 0.04, WOOD).box(-0.489, 0.9, 0.158, 0.054, 0.034, 0.054, BRASS).box(-0.496, 1.34, 0.151, 0.068, 0.035, 0.068, BRASS); for (const x of [-0.49, -0.44]) for (const z of [0.151, 0.201]) c.b.box(x, 1.381, z, 0.018, 0.08, 0.018, BRASS); c.anim("pulse", [-0.456, 1.422, 0.185], () => c.b.box(-0.488, 1.39, 0.153, 0.064, 0.064, 0.064, c.a2, true).box(-0.471, 1.454, 0.17, 0.03, 0.028, 0.03, WHITE, true)); })],
    // its flame wavers
    ["torch", "Torche", "commun", { tint: false, draw: (c) => c.held(() => { c.b.box(-0.476, 0.79, 0.12, 0.04, 0.06, 0.045, WOOD).box(-0.476, 0.7, 0.165, 0.04, 0.42, 0.04, WOOD).box(-0.485, 1.055, 0.156, 0.058, 0.085, 0.058, HIDED); c.anim("flame", [-0.45, 1.146, 0.185], () => c.b.box(-0.492, 1.14, 0.149, 0.072, 0.1, 0.072, EMBER, true).box(-0.475, 1.24, 0.166, 0.038, 0.06, 0.038, "#ffd27a", true)); }) }],
    ["tankard", "Chope", "commun", { tint: false, draw: (c) => c.held(() => c.b.box(-0.505, 0.72, 0.12, 0.1, 0.13, 0.1, WOOD).box(-0.511, 0.74, 0.114, 0.112, 0.022, 0.112, STEELD).box(-0.511, 0.81, 0.114, 0.112, 0.022, 0.112, STEELD).box(-0.495, 0.85, 0.13, 0.08, 0.02, 0.08, FUR).box(-0.405, 0.75, 0.155, 0.03, 0.08, 0.03, WOOD)) }],
    ["book", "Livre", "commun", (c) => c.held(() => c.b.box(-0.515, 0.7, 0.12, 0.13, 0.17, 0.012, c.a2).box(-0.515, 0.7, 0.161, 0.13, 0.17, 0.012, c.a2).box(-0.515, 0.7, 0.132, 0.012, 0.17, 0.029, sh(c.a2, 0.7)).box(-0.503, 0.707, 0.132, 0.112, 0.156, 0.029, CLOTH).box(-0.392, 0.77, 0.139, 0.012, 0.03, 0.014, BRASS))],
    ["bouquet", "Bouquet", "commun", (c) => c.held(() => c.b.box(-0.465, 0.79, 0.12, 0.03, 0.05, 0.055, GREEN).box(-0.465, 0.735, 0.172, 0.03, 0.2, 0.03, GREEN).box(-0.486, 0.86, 0.156, 0.072, 0.09, 0.062, CLOTH).box(-0.515, 0.95, 0.152, 0.062, 0.062, 0.062, c.a2).box(-0.44, 0.968, 0.166, 0.058, 0.058, 0.058, "#f0c94a").box(-0.478, 1.014, 0.182, 0.06, 0.06, 0.06, sh(c.a2, 1.3)).box(-0.523, 0.922, 0.2, 0.03, 0.03, 0.03, GREEN))],
    ["hammer", "Marteau de forge", "peu", { tint: false, draw: (c) => c.held(() => c.b.box(-0.466, 0.79, 0.12, 0.032, 0.06, 0.055, WOOD).box(-0.466, 0.5, 0.172, 0.032, 0.4, 0.032, WOOD).box(-0.521, 0.415, 0.152, 0.142, 0.09, 0.072, STEELD).box(-0.533, 0.426, 0.158, 0.012, 0.068, 0.06, STEELL)) }],
    // it swings from the hand
    ["scales", "Balance de marchand", "peu", { tint: false, draw: (c) => c.held(() => { c.b.box(-0.463, 0.79, 0.12, 0.026, 0.05, 0.055, BRASS).box(-0.463, 0.74, 0.172, 0.026, 0.13, 0.026, BRASS); c.anim("sway", [-0.444, 0.746, 0.185], () => { c.b.box(-0.57, 0.716, 0.176, 0.24, 0.022, 0.018, BRASS); for (const x of [-0.564, -0.346]) c.b.box(x, 0.556, 0.18, 0.01, 0.16, 0.01, STEELD).box(x - 0.03, 0.538, 0.155, 0.07, 0.016, 0.06, BRASS); }); }) }],
    // it floats beside the head, out of reach of a raised arm, and turns
    ["crystal", "Cristal flottant", "legendaire", (c) => c.anim("float", [-0.72, 1.76, 0], () => c.b.box(-0.76, 1.7, -0.04, 0.08, 0.12, 0.08, c.a2, true).box(-0.745, 1.82, -0.025, 0.05, 0.05, 0.05, WHITE, true).box(-0.745, 1.65, -0.025, 0.05, 0.05, 0.05, sh(c.a2, 0.75), true))],
  ];

  /* ----- on the back, in the second accent. Everything stays behind z -0.29 (long hair ends at -0.27) and below a hat's top ----- */
  const baldric = (c, col) => { for (let i = 0; i < 4; i++) c.b.box(-0.3 + i * 0.15, 0.92 + i * 0.12, ZF, 0.15, 0.0625, 0.035, col); };
  const yoke = (c) => c.b.box(-0.36, 1.312, -0.315, 0.72, 0.074, 0.115, c.a2).box(-0.2875, 1.31, ZF, 0.575, 0.04, 0.035, sh(c.a2, 0.7));
  // a wing (redrawn for the game, to read from behind as well as from the front): tiles [inner edge, y, width, height, thickness, colour, glow] that do not
  // overlap, each centred on the wing's plane (zc), so its relief is the same on both faces. Each wing hangs from the spine and flaps (32-wear-5-anim.js)
  const wing = (c, tiles, zc = -0.36) => both((sd) => c.anim("wing", [sd * 0.04, 1.3, zc], () => { c.raw = true; for (const [d, y, w, hh, t, col, glow] of tiles) c.b.box(sx(sd, d, w), y, zc - t / 2, w, hh, t, col, glow); c.raw = false; }, sd));
  const BACK = [
    ["none", "Rien", null, () => { /* nothing to draw */ }],
    ["backpack", "Sac à dos", null, (c) => c.b.box(-0.22, 0.9, -0.42, 0.44, 0.4, 0.22, HIDE).box(-0.23, 1.18, -0.43, 0.46, 0.14, 0.235, c.a2).box(-0.13, 0.93, -0.455, 0.26, 0.17, 0.035, HIDED).box(-0.03, 1.15, -0.44, 0.06, 0.08, 0.01, BRASS).box(-0.3, 0.95, ZF, 0.06, 0.45, 0.035, HIDED).box(0.24, 0.95, ZF, 0.06, 0.45, 0.035, HIDED)],
    // the cloth hangs from the yoke and lifts in the wind and with the stride (32-wear-5-anim.js)
    ["cape", "Cape courte", null, (c) => { yoke(c); c.anim("cape", [0, 1.3, -0.33], () => c.b.box(-0.35, 0.86, -0.33, 0.7, 0.44, 0.03, c.a2).box(-0.35, 0.8, -0.335, 0.7, 0.06, 0.03, sh(c.a2, 0.75))); }],
    ["quiver", "Carquois", null, (c) => { c.b.box(0.16, 0.92, -0.34, 0.175, 0.465, 0.14, HIDE).box(0.15, 1.385, -0.345, 0.18, 0.04, 0.15, HIDED); [[0.185, -0.3175, 0.16], [0.24, -0.3375, 0.2], [0.27, -0.3275, 0.13]].forEach(([x, z, hh]) => c.b.box(x, 1.425, z, 0.025, hh, 0.025, "#cdbb96").box(x - 0.01, 1.425 + hh - 0.04, z - 0.005, 0.045, 0.07, 0.035, c.a2)); baldric(c, HIDED); }],
    ["blanket", "Couverture roulée", null, (c) => { c.b.box(-0.33, 0.86, -0.37, 0.66, 0.16, 0.17, c.a2).box(-0.03, 1.03, -0.23, 0.06, 0.36, 0.03, HIDED); both((sd) => c.b.box(sx(sd, 0.33, 0.012), 0.9, -0.33, 0.012, 0.09, 0.09, sh(c.a2, 1.35)).box(sx(sd, 0.15, 0.05), 0.85, -0.38, 0.05, 0.19, 0.19, HIDED)); }],
    ["shield", "Bouclier", null, (c) => c.b.box(-0.265, 0.86, -0.32, 0.53, 0.52, 0.075, c.a2).box(-0.28, 1.36, -0.326, 0.56, 0.025, 0.095, STEELD).box(-0.28, 0.85, -0.326, 0.56, 0.03, 0.095, STEELD).box(-0.04, 0.88, -0.328, 0.08, 0.48, 0.008, sh(c.a2, 1.4)).box(-0.07, 1.05, -0.35, 0.14, 0.14, 0.03, STEELL).box(-0.1, 1.0, -0.24, 0.2, 0.2, 0.04, HIDED)],
    // in three steps, each further back, so the legs pass under it
    ["longcape", "Grande cape", "commun", (c) => { yoke(c); c.anim("cape", [0, 1.3, -0.33], () => c.b.box(-0.35, 0.86, -0.33, 0.7, 0.44, 0.03, c.a2).box(-0.35, 0.56, -0.38, 0.7, 0.3, 0.05, c.a2).box(-0.35, 0.32, -0.45, 0.7, 0.24, 0.07, c.a2).box(-0.35, 0.28, -0.455, 0.7, 0.04, 0.08, sh(c.a2, 0.75))); }],
    ["lute", "Luth", "peu", (c) => { c.b.box(-0.19, 0.86, -0.36, 0.38, 0.36, 0.16, WOOD).box(-0.13, 1.22, -0.35, 0.26, 0.1, 0.15, WOOD).box(-0.05, 0.98, -0.368, 0.1, 0.1, 0.008, INK).box(-0.012, 1.1, -0.366, 0.024, 0.22, 0.006, CLOTH).box(-0.035, 1.32, -0.34, 0.07, 0.42, 0.04, HIDED).box(-0.055, 1.74, -0.36, 0.11, 0.085, 0.075, HIDED).box(-0.085, 1.775, -0.33, 0.03, 0.03, 0.03, BRASS).box(0.055, 1.775, -0.33, 0.03, 0.03, 0.03, BRASS); baldric(c, c.a2); }],
    ["greatsword", "Espadon", "rare", (c) => { c.b.box(0.17, 0.6, -0.325, 0.1, 0.82, 0.03, STEELL).box(0.21, 0.66, -0.33, 0.02, 0.7, 0.01, STEELD).box(0.1, 1.425, -0.335, 0.24, 0.045, 0.05, BRASS).box(0.195, 1.47, -0.325, 0.05, 0.24, 0.03, c.a2).box(0.185, 1.71, -0.33, 0.07, 0.07, 0.04, BRASS).box(0.12, 1.0, -0.295, 0.2, 0.2, 0.095, HIDED); baldric(c, HIDED); }],
    // bone, a membrane in the second accent, claws that glow
    ["dragon", "Ailes de dragon", "epique", (c) => { const m = sh(c.a2, 0.8); wing(c, [[0.05, 1.4, 0.3, 0.07, 0.06, BONE], [0.35, 1.47, 0.25, 0.07, 0.06, BONE], [0.6, 1.54, 0.12, 0.07, 0.06, BONE], [0.05, 1.02, 0.06, 0.38, 0.06, BONE], [0.33, 1.02, 0.05, 0.38, 0.06, BONE], [0.35, 1.4, 0.03, 0.07, 0.06, BONE], [0.6, 1.2, 0.045, 0.34, 0.06, BONE],
      [0.11, 1.1, 0.11, 0.3, 0.028, c.a2], [0.22, 1.16, 0.11, 0.24, 0.028, m], [0.38, 1.14, 0.11, 0.33, 0.028, m], [0.49, 1.22, 0.11, 0.25, 0.028, c.a2], [0.645, 1.3, 0.075, 0.24, 0.028, m],
      [0.05, 1.47, 0.05, 0.07, 0.05, EMBER, true], [0.33, 1.54, 0.05, 0.07, 0.05, EMBER, true], [0.68, 1.61, 0.04, 0.08, 0.05, EMBER, true]], -0.367); }],
    ["fairy", "Ailes de fée", "epique", (c) => { const l = mix(c.a2, "#ffffff", 0.55), m = mix(c.a2, "#ffffff", 0.35), rib = sh(c.a2, 0.8); wing(c, [[0.04, 1.3, 0.16, 0.26, 0.024, l], [0.2, 1.34, 0.16, 0.4, 0.024, m], [0.36, 1.44, 0.16, 0.42, 0.024, l], [0.52, 1.6, 0.12, 0.3, 0.024, m],
      [0.04, 0.98, 0.14, 0.28, 0.024, m], [0.18, 0.9, 0.14, 0.36, 0.024, l], [0.32, 0.96, 0.1, 0.24, 0.024, m],
      [0.04, 1.56, 0.16, 0.03, 0.045, rib], [0.2, 1.74, 0.16, 0.03, 0.045, rib], [0.36, 1.86, 0.16, 0.03, 0.045, rib], [0.52, 1.9, 0.12, 0.03, 0.045, rib], [0.04, 1.26, 0.14, 0.03, 0.045, rib],
      [0.26, 1.513, 0.05, 0.05, 0.06, SPARK, true], [0.42, 1.703, 0.04, 0.04, 0.06, SPARK, true], [0.22, 1.053, 0.04, 0.04, 0.06, SPARK, true]]); }],
    ["angel", "Ailes d'ange", "legendaire", { tint: false, draw: (c) => { const f2 = sh(FUR, 0.88); wing(c, [[0.04, 1.38, 0.26, 0.1, 0.07, FUR], [0.3, 1.46, 0.22, 0.1, 0.07, FUR], [0.52, 1.56, 0.2, 0.1, 0.07, FUR],
      [0.04, 1.22, 0.26, 0.16, 0.05, WHITE], [0.3, 1.28, 0.22, 0.18, 0.05, WHITE], [0.52, 1.38, 0.2, 0.18, 0.05, WHITE], [0.62, 1.66, 0.1, 0.12, 0.034, WHITE],
      [0.04, 0.96, 0.085, 0.26, 0.034, FUR], [0.125, 0.9, 0.09, 0.32, 0.034, f2], [0.215, 0.86, 0.085, 0.36, 0.034, FUR], [0.3, 0.9, 0.075, 0.38, 0.034, f2], [0.375, 0.98, 0.075, 0.3, 0.034, FUR], [0.45, 1.06, 0.07, 0.22, 0.034, f2],
      [0.52, 1.12, 0.07, 0.26, 0.034, FUR], [0.59, 1.2, 0.065, 0.18, 0.034, f2], [0.655, 1.28, 0.065, 0.1, 0.034, FUR],
      [0.16, 1.27, 0.05, 0.05, 0.075, SPARK, true], [0.58, 1.44, 0.05, 0.05, 0.075, SPARK, true]]); } }],
    /* ----- new for the game (28/12) ----- */
    // its cloth flies from the pole
    ["banner", "Bannière", "peu", (c) => { c.b.box(0.2, 0.9, -0.47, 0.04, 1.5, 0.04, WOOD).box(0.18, 2.394, -0.484, 0.068, 0.068, 0.068, BRASS).box(0.168, 1.0, -0.49, 0.096, 0.25, 0.285, HIDED); baldric(c, HIDED); c.anim("banner", [0.234, 2.15, -0.45], () => c.b.box(0.234, 2.21, -0.46, 0.5, 0.15, 0.02, c.a2).box(0.234, 2.09, -0.463, 0.46, 0.12, 0.026, CLOTH).box(0.234, 1.94, -0.46, 0.5, 0.15, 0.02, c.a2)); }],
    ["barrel", "Tonnelet", "commun", { tint: false, draw: (c) => c.b.box(-0.2225, 0.95, -0.42, 0.445, 0.27, 0.22, WOOD).box(-0.136, 0.94, -0.43, 0.04, 0.29, 0.235, STEELD).box(0.106, 0.94, -0.43, 0.04, 0.29, 0.235, STEELD).box(0.2225, 1.06, -0.335, 0.035, 0.035, 0.035, BRASS).box(-0.3, 0.95, ZF, 0.06, 0.45, 0.035, HIDED).box(0.24, 0.95, ZF, 0.06, 0.45, 0.035, HIDED) }],
    // the pot hung on its side swings
    ["hotte", "Hotte de marchand", "peu", (c) => { const d = sh(STRAW, 0.78); c.b.box(-0.2225, 0.88, -0.43, 0.445, 0.4, 0.23, STRAW).box(-0.2325, 0.96, -0.44, 0.465, 0.03, 0.245, d).box(-0.2325, 1.14, -0.44, 0.465, 0.03, 0.245, d).box(-0.2325, 1.28, -0.44, 0.465, 0.04, 0.245, d).box(-0.18, 1.32, -0.41, 0.36, 0.035, 0.19, c.a2).box(0.224, 1.225, -0.34, 0.06, 0.02, 0.02, STEELD).box(-0.3, 0.95, ZF, 0.06, 0.45, 0.035, HIDED).box(0.24, 0.95, ZF, 0.06, 0.45, 0.035, HIDED); c.anim("sway", [0.265, 1.234, -0.33], () => c.b.box(0.265, 1.1, -0.336, 0.012, 0.14, 0.012, STEELD).box(0.236, 1.02, -0.365, 0.07, 0.08, 0.07, STEELD)); }],
    ["drum", "Tambour", "peu", (c) => { c.b.box(-0.19, 0.9, -0.4, 0.38, 0.3, 0.19, c.a2).box(-0.2, 1.2, -0.41, 0.4, 0.04, 0.19, WOOD).box(-0.2, 0.868, -0.41, 0.4, 0.032, 0.19, WOOD).box(-0.17, 0.92, -0.412, 0.34, 0.26, 0.012, CLOTH); for (const x of [-0.12, 0.09]) c.b.box(x, 0.9, -0.416, 0.03, 0.3, 0.008, HIDED); baldric(c, HIDED); }],
    ["harp", "Harpe", "rare", { tint: false, draw: (c) => { c.b.box(0.14, 0.78, -0.37, 0.05, 0.57, 0.05, WOOD).box(-0.2, 1.3, -0.37, 0.39, 0.05, 0.05, WOOD).box(-0.2, 0.75, -0.375, 0.07, 0.55, 0.06, sh(WOOD, 0.8)).box(-0.2, 0.72, -0.38, 0.39, 0.03, 0.07, BRASS); for (let i = 0; i < 5; i++) c.b.box(-0.1 + i * 0.046, 0.75, -0.348, 0.008, 0.55, 0.006, CLOTH); baldric(c, HIDED); } }],
    // it wags
    ["foxtail", "Queue de renard", "epique", (c) => c.anim("tail", [0, 0.74, -0.2], () => c.b.box(-0.06, 0.66, -0.3, 0.12, 0.12, 0.1, c.a2).box(-0.076, 0.5, -0.4, 0.152, 0.2, 0.12, c.a2).box(-0.066, 0.36, -0.47, 0.132, 0.16, 0.1, sh(c.a2, 0.85)).box(-0.05, 0.27, -0.505, 0.1, 0.1, 0.085, FUR))],
  ];

  // the tables: WITEMS for whoever lists the pieces (id, name, rar, tint), WDRAW for the builder
  const WITEMS = {}, WDRAW = {};
  for (const [slot, list] of Object.entries({ hair: HAIR, beard: BEARD, glasses: GLASSES, head: HEAD, top: TOP, legs: LEGS, shoes: SHOES, extra: EXTRA, back: BACK })) {
    const tinted = WSLOTS.find((sl) => sl.id === slot).col !== null; WITEMS[slot] = []; WDRAW[slot] = {};
    for (const [id, name, rar, d] of list) { const o = typeof d === "function" ? { draw: d } : d; WITEMS[slot].push({ id, name, rar, tint: tinted && id !== "none" && o.tint !== false }); WDRAW[slot][id] = o; }
  }
  WDRAW.hFlat = hFlat;
  return { WSLOTS, WITEMS, WDRAW };
})());
}
