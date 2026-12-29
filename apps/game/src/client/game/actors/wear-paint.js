import { sh } from "../engine/three-setup.js";
import { skSh } from "./skin-shade.js";

/* ---------- the finer grain on a wardrobe figure: what the grain layer (31-zz-grain.js) draws on its faces, a point of 1/32 m at a time ----------
   The layer itself is unchanged: it reads the figure's boxes back, asks here what to draw on them (wearPaint, called from its partsOf), then shows
   the drawing as before: printed (c), in thin boxes (b, the default), both (bc), or not at all (a).
   The rules know a box by the slot and the piece that drew it (userData.wt), never by a guess:
   - own rules: the face (16 × 16: eyes, brows, nose, a mouth that smiles, cheeks, ears), the hairline, hair and beards (locks, the parting),
     the chest and its seams, the three first tops (waistcoat, tunic, braces), the belt and its buckle, sleeves, cuffs, hands, trousers and their
     pockets, knees, shoes and soles, the hat, the scarf, the apron, the satchel, the skirt's pleats, a bot's panels, a unit's shell and back plate;
   - every other piece, by what it is made of: steel (a lit edge, a dark foot, rivets), leather and wood (stitches), straw (a weave), brass (a
     glint), cloth (a hem, a seam).
   Skin, what glows and a box too small for a point are left as they are. */
const WEAR_STEEL = new Set(["#9aa0ab", "#bcc2cc", "#6d727d", "#8e939c", "#3b3b45"]), WEAR_HIDE = new Set(["#6b4527", "#5a3a1e", "#3a2a1c", "#5a4a2e", "#6b5a36", "#a8742f"]);
export function wearPaint(parts, u, G) {
  const { grid, cover, SIDES, near, mixc } = G, o = u.wear, roles = u.wearParts.map((p) => p[3]), BRASS = "#d9b84a", LEATHER = "#3a2a1c", CLOTH = "#e8e2d2", WHITE = "#f3f0e7", EYE = "#1a1a20";
  // each box gets its slot and its piece, and stands in the figure's own frame while it is drawn on
  parts.forEach((P, i) => {
    const m = new Map(), bx = P.grp.userData.bx ?? [], wt = P.grp.userData.wt ?? []; bx.forEach((b, k) => { if (b[6] === "a") m.set(b[7], wt[k]); });
    for (const c of P.cells) { const t = c.solid ? m.get(c.from) : null; c.tag = t?.[0] ?? ""; c.pid = t?.[1] ?? ""; c.role = roles[i]; c.x += P.ox; c.y += P.oy; }
  });
  const all = parts.flatMap((P) => P.cells.filter((c) => c.solid)), is = (c, w, h, d) => Math.abs(c.w - w) < 2e-3 && Math.abs(c.h - h) < 2e-3 && (d === undefined || Math.abs(c.d - d) < 2e-3);
  const take = (f) => { const c = all.find((x) => !x.id && f(x)); if (c) c.id = 1; return c; }, takeAll = (f) => all.filter((x) => !x.id && f(x)).map((c) => ((c.id = 1), c));
  const sk = o.skin, hairC = o.hair?.color, pants = o.trousers, human = !o.kind;

  if (human) {
    const head = take((c) => c.tag === "body" && c.role === "head" && is(c, 0.5, 0.5, 0.5));
    // the flat eyes, mouth and nose leave: the drawing replaces them
    for (const c of all) if (c.tag === "face") c.gone = c.id = 1;
    const hairs = all.filter((c) => (c.tag === "hair" || c.tag === "beard") && c.col !== o.accent && c.col !== BRASS);
    if (head) {
      /* the face, 16 × 16: eyes of three points with a pupil, brows, a nose, a mouth that smiles, cheeks, ears */
      const F = grid(head, "f"), shade = skSh(sk, 0.82), lip = mixc(sk, "#7a1f24", 0.55), brow = sh(hairC, 0.7), blush = mixc(sk, "#d0453a", 0.25);
      F.row(0, 0, 15, skSh(sk, 0.9));
      for (const X of [(i) => i, (i) => 15 - i]) {
        for (const i of [3, 4, 5]) { F.r(X(i), 5, 1, 2, WHITE); F.p(X(i), 8, brow); }
        F.r(X(4), 5, 1, 2, EYE); F.p(X(2), 7, brow); F.p(X(1), 3, blush); F.p(X(2), 3, blush);
      }
      F.colm(8, 4, 6, shade); F.p(7, 4, skSh(sk, 1.1));
      F.row(2, 6, 9, lip); F.p(5, 3, lip); F.p(10, 3, lip); F.row(1, 7, 8, shade);
      for (const k of ["l", "r"]) { const S = grid(head, k); S.row(0, 0, 15, skSh(sk, 0.9)); S.r(6, 3, 3, 4, skSh(sk, 0.84)); S.r(7, 4, 1, 2, skSh(sk, 0.62)); }
      grid(head, "b").row(0, 0, 15, skSh(sk, 0.9));
      // the hairline: under the hair, one column in three ends in a lock one point lower (front, nape, temples)
      for (const k of SIDES) {
        const S = grid(head, k);
        for (let i = 0; i < 16; i++) {
          if ((i * 5 + k.charCodeAt(0)) % 3) continue;
          for (let j = 0, freeJ = -1; j < 16; j++) {
            const K = cover(all, S, i, j);
            if (!K) { freeJ = j; continue; }
            if (hairs.includes(K) && K.tag === "hair") { if (freeJ === j - 1 && S.at(i, freeJ) === null) S.p(i, freeJ, K.col); break; }
          }
        }
      }
      // a mouth on the jaw a beard darkens (the head's own is under it)
      const stub = all.find((c) => c.pid === "stubble"); if (stub) grid(stub, "f").row(2, 6, 9, lip);
    }
    /* hair and beard: locks on their own boxes, a parting on the crown, on the side of the short fringe */
    for (const c of hairs) {
      c.id = 1; const dk = sh(c.col, 0.68), lt = sh(c.col, 1.32);
      for (const k of SIDES) {
        const [, us, , vs] = G.DIM[k]; if (c[us] < 0.06 || c[vs] < 0.045) continue;
        const S = grid(c, k), { W, H } = S;
        for (let i = 0; i < W; i++) { if (i % 3 === 1) S.colm(i, i % 6 === 1 ? 0 : 1, H - 2, dk); else if (i % 3 === 2 && H >= 4) S.p(i, H - 2, lt); }
      }
      if (c.tag === "hair" && near(c.y, 1.8) && c.w >= 0.5 && c.d >= 0.5) { const S = grid(c, "t"), { W, H } = S, ip = Math.round(W * (o.hair.part > 0 ? 0.68 : 0.32)); for (let j = 1; j < H; j += 3) for (let i = 0; i < W; i++) if ((i + j) % 7) S.p(i, j, sh(c.col, 0.82)); S.colm(ip, Math.floor(H / 3), H - 1, dk); }
    }
  }

  /* the chest, 22 × 18 in front and behind, 13 × 18 on the sides */
  const torso = take((c) => (c.tag === "body" || c.tag === "bot") && c.role === "body" && is(c, 0.7, 0.575, 0.4)), belt = take((c) => (c.tag === "body" || c.tag === "bot") && is(c, 0.72, 0.125, 0.42));
  if (torso && o.kind === "bot") {
    // a bot: on every side a base and its lit edge, a panel seam and its four rivets; a grille and a port behind; a grip and three slots on the sides
    const k = torso.col, dk = sh(k, 0.62), lt = sh(k, 1.25), B = grid(torso, "b");
    for (const f of SIDES) { const S = grid(torso, f), w = S.W, h = S.H; S.row(0, 0, w - 1, dk).row(1, 0, w - 1, lt).frame(2, 3, w - 3, h - 3, dk).row(h - 1, 0, w - 1, lt); for (const [i, j] of [[1, 2], [w - 2, 2], [1, h - 2], [w - 2, h - 2]]) S.p(i, j, lt); }
    for (let i = 6; i <= 15; i += 2) B.colm(i, 9, 14, dk); B.r(9, 5, 4, 3, dk).r(10, 6, 2, 1, lt);
    for (const f of ["l", "r"]) { const S = grid(torso, f); S.r(5, 6, 3, 6, dk); for (const j of [13, 15]) S.row(j, 4, 8, dk); }
    const head = take((c) => c.tag === "bot" && is(c, 0.6, 0.52, 0.5));
    if (head) {
      const dk2 = sh(head.col, 0.6), lt2 = sh(head.col, 1.5), F = grid(head, "f"), B2 = grid(head, "b");
      F.frame(1, 1, F.W - 2, F.H - 2, lt2);
      for (const j of [6, 8, 10]) B2.row(j, 4, 14, dk2); for (const [i, j] of [[1, 1], [B2.W - 2, 1], [1, B2.H - 2], [B2.W - 2, B2.H - 2]]) B2.p(i, j, lt2);
      for (const f of ["l", "r"]) grid(head, f).frame(5, 5, 10, 11, lt2).colm(2, 1, 15, dk2);
      const Tp = grid(head, "t"); Tp.frame(1, 1, Tp.W - 2, Tp.H - 2, lt2);
    }
  } else if (torso) {
    const tc = torso.col, TF = grid(torso, "f"), TB = grid(torso, "b"), dk = sh(tc, 0.74), lt = sh(tc, 1.22), st = o.top.style, brassDot = (c) => grid(c, "f").p(1, 0, sh(BRASS, 0.55)).p(0, 1, sh(BRASS, 1.3));
    if (tc === "#8e939c") { for (const k of SIDES) { const S = grid(torso, k); for (let j = 1; j < S.H; j += 2) S.row(j, 0, S.W - 1, sh(tc, 0.8)); } } // mail: its rows of rings
    else if (WEAR_STEEL.has(tc)) { for (const k of SIDES) { const S = grid(torso, k); S.row(0, 0, S.W - 1, sh(tc, 0.7)).row(S.H - 1, 0, S.W - 1, sh(tc, 1.2)); } }
    else {
      // any cloth: a hem, the side seams, the fold of the back, two folds at the waist, the shoulder seams
      for (const k of SIDES) grid(torso, k).row(0, 0, 99, dk);
      for (const k of ["l", "r"]) grid(torso, k).colm(6, 1, 17, dk);
      TB.colm(11, 2, 13, dk); TF.colm(4, 1, 5, dk).colm(17, 1, 5, dk);
      for (const S of [TF, TB]) S.row(15, 0, 2, dk).row(15, 19, 21, dk);
    }
    if (st === "waistcoat") {
      // the edge of its opening, a hem, a welt pocket and its lit flap, the armhole; shirt buttons and the collar's tips between the panels;
      // behind: the middle seam, a half belt and its two buttons
      for (const c of takeAll((c) => c.tag === "top" && is(c, 0.25, 0.575, 0.02))) { const S = grid(c, "f"), W = S.W, H = S.H, left = c.x < 0, d2 = sh(c.col, 0.7); S.colm(left ? W - 1 : 0, 0, H - 1, d2).row(0, 0, W - 1, d2).row(5, 2, 5, sh(c.col, 0.6)).row(6, 2, 5, sh(c.col, 1.35)).colm(left ? 0 : W - 1, 12, H - 1, sh(c.col, 0.82)); }
      const strip = take((c) => c.tag === "top" && is(c, 0.2, 0.575, 0.01)); if (strip) { const S = grid(strip, "f"); S.colm(2, 0, S.H - 1, sh(strip.col, 0.86)); for (const j of [2, 6, 10, 14]) S.p(3, j, sh(strip.col, 0.5)); S.p(1, 15, sh(strip.col, 0.7)).p(4, 15, sh(strip.col, 0.7)); }
      const back = take((c) => c.tag === "top" && is(c, 0.7, 0.575, 0.02)); if (back) { const S = grid(back, "b"), d2 = sh(back.col, 0.7); S.row(0, 0, S.W - 1, d2).colm(11, 1, S.H - 1, d2).row(6, 7, 14, d2).p(7, 6, BRASS).p(14, 6, BRASS).colm(0, 12, S.H - 1, sh(back.col, 0.82)).colm(S.W - 1, 12, S.H - 1, sh(back.col, 0.82)); }
    } else if (st === "tunic") {
      // stitches along the placket, a breast pocket with its button, an open collar, shaded buttons; a yoke behind
      for (let j = 1; j <= 10; j += 2) TF.p(9, j, lt).p(12, j, lt);
      TF.row(8, 14, 18, dk).colm(14, 8, 11, dk).colm(18, 8, 11, dk).row(11, 14, 18, dk).p(16, 10, BRASS); TB.row(13, 0, 21, dk);
      take((c) => c.tag === "top" && is(c, 0.0625, 0.5, 0.015));
      const collar = take((c) => c.tag === "top" && is(c, 0.375, 0.0625, 0.02)); if (collar) grid(collar, "f").r(5, 0, 2, 2, human ? sk : dk).p(4, 0, sh(collar.col, 0.7)).p(7, 0, sh(collar.col, 0.7));
      for (const c of takeAll((c) => c.tag === "top" && is(c, 0.0625, 0.0625, 0.01))) brassDot(c);
    } else if (st === "braces") {
      // stitched, a brass clip at the belt and an adjuster on the chest; the shirt's placket, its buttons and a breast pocket; a yoke
      TF.colm(10, 0, 15, sh(tc, 0.86)); for (const j of [2, 6, 10, 14]) TF.p(11, j, sh(tc, 0.5));
      TF.row(8, 12, 15, dk).colm(12, 8, 11, dk).colm(15, 8, 11, dk).row(11, 12, 15, dk); TB.row(13, 0, 21, dk);
      for (const c of takeAll((c) => c.tag === "top" && is(c, 0.0625, 0.575, 0.015))) { const fr = c.z > 0, S = grid(c, fr ? "f" : "b"), stc = sh(LEATHER, 2.1); for (let j = 2; j < S.H; j++) S.p(j % 2, j, stc); S.r(0, 0, 2, 2, BRASS); if (fr) S.r(0, 12, 2, 1, BRASS); }
    }
  }
  /* the belt: a stitched edge, three holes, the trousers' loops; a glint on the buckle */
  if (belt && o.kind !== "bot") {
    const st = sh(LEATHER, 2.1), F = grid(belt, "f"), B = grid(belt, "b");
    for (const k of SIDES) { const S = grid(belt, k); for (let i = 0; i < S.W; i += 2) S.p(i, S.H - 1, st).p(i + 1, 0, st); }
    for (const i of [15, 17, 19]) F.p(i, 2, sh(BRASS, 0.7));
    for (const i of [3, 19]) F.colm(i, 0, 3, pants); for (const i of [3, 11, 19]) B.colm(i, 0, 3, pants);
    const buckle = take((c) => c.tag === "body" && is(c, 0.125, 0.125, 0.02)); if (buckle) grid(buckle, "f").p(0, 3, sh(BRASS, 1.3)).p(3, 0, sh(BRASS, 0.6));
    take((c) => c.tag === "body" && is(c, 0.0625, 0.0625, 0.005));
  }

  /* the four pieces everyone wore before the wardrobe */
  const of = (pid, w, h, d) => take((c) => c.pid === pid && is(c, w, h, d)), ofAll = (pid, w, h, d) => takeAll((c) => c.pid === pid && is(c, w, h, d));
  {
    // a hat: rings and spokes on the brim, a stitched edge; the crown woven, a crease on top; the band stitched, with a brass buckle
    const brim = of("hat", 0.75, 0.05, 0.75), crown = of("hat", 0.44, 0.19, 0.44), band = of("hat", 0.45, 0.0625, 0.45);
    if (brim) { const S = grid(brim, "t"), W = S.W, d2 = sh(brim.col, 0.76); S.frame(1, 1, W - 2, S.H - 2, d2); for (let i = 3; i < W - 3; i += 3) S.p(i, 3, d2).p(i, S.H - 4, d2).p(3, i, d2).p(W - 4, i, d2); for (const k of SIDES) { const E = grid(brim, k); for (let i = 0; i < E.W; i += 2) E.p(i, 0, d2); } }
    if (crown) { const d2 = sh(crown.col, 0.8); for (const k of SIDES) { const S = grid(crown, k); for (let j = 2; j < S.H; j++) for (let i = j % 2; i < S.W; i += 2) S.p(i, j, d2); } const S = grid(crown, "t"); S.frame(1, 1, S.W - 2, S.H - 2, d2).colm(S.W >> 1, 3, S.H - 4, sh(crown.col, 0.66)); }
    if (band) { for (const k of SIDES) { const S = grid(band, k); for (let i = 0; i < S.W; i += 2) S.p(i, 1, sh(LEATHER, 2.1)); } grid(band, "f").r(9, 0, 2, 2, BRASS); }
    // a knitted scarf: ribs, a fold around the neck; two stripes on the end, a fringe at its foot
    const ring = of("scarf", 0.55, 0.1075, 0.55), end = of("scarf", 0.14, 0.3, 0.04), tip = of("scarf", 0.14, 0.05, 0.04);
    if (ring) { const d2 = sh(ring.col, 0.76); for (const k of SIDES) { const S = grid(ring, k); for (let i = 1; i < S.W; i += 2) S.colm(i, 0, S.H - 1, d2); S.row(S.H - 1, 0, S.W - 1, sh(ring.col, 1.2)); } const S = grid(ring, "t"); for (let i = 1; i < S.W; i += 2) S.p(i, 0, d2).p(i, S.H - 1, d2).p(0, i, d2).p(S.W - 1, i, d2); }
    if (end) { const S = grid(end, "f"), d2 = sh(end.col, 0.76); for (let i = 1; i < S.W; i += 2) S.colm(i, 0, S.H - 1, d2); S.row(2, 0, S.W - 1, sh(end.col, 1.3)).row(4, 0, S.W - 1, sh(end.col, 1.3)); }
    if (tip) { const S = grid(tip, "f"); for (let i = 1; i < S.W; i += 2) S.colm(i, 0, S.H - 1, sh(tip.col, 0.55)); }
    // an apron: hems, its ties at the waist, a crease; a stitched pocket in two halves; the straps' seams
    const panel = of("apron", 0.44, 0.5, 0.035), pocket = of("apron", 0.25, 0.125, 0.01);
    if (panel) { const S = grid(panel, "f"), d2 = sh(panel.col, 0.8); S.row(0, 0, S.W - 1, d2).colm(0, 1, S.H - 1, d2).colm(S.W - 1, 1, S.H - 1, d2).row(11, 1, S.W - 2, sh(panel.col, 0.88)).colm(S.W >> 1, 12, S.H - 1, sh(panel.col, 0.92)).row(S.H - 1, 2, S.W - 3, d2); }
    if (pocket) { const S = grid(pocket, "f"), d2 = sh(pocket.col, 0.72); S.row(S.H - 1, 0, S.W - 1, d2).colm(S.W >> 1, 0, S.H - 2, d2); for (let i = 0; i < S.W; i += 2) S.p(i, 0, d2); }
    for (const c of ofAll("apron", 0.0625, 0.2, 0.025)) { const S = grid(c, "f"); S.colm(c.x < 0 ? 1 : 0, 0, S.H - 1, sh(c.col, 0.8)); }
    // a satchel: the strap's stitches; the bag's stitched edge and a pocket seam, the flap's edge, a glint on the clasp
    const bag = of("satchel", 0.1, 0.25, 0.295), flap = of("satchel", 0.11, 0.075, 0.315), clasp = of("satchel", 0.02, 0.0625, 0.0625);
    for (const c of ofAll("satchel", 0.125, 0.0625, 0.03)) { const S = grid(c, "f"); S.p(0, 1, sh(c.col, 1.9)).p(2, 1, sh(c.col, 1.9)).p(1, 0, sh(c.col, 0.6)).p(3, 0, sh(c.col, 0.6)); }
    if (bag) { const S = grid(bag, "r"), st = sh(bag.col, 1.6), d2 = sh(bag.col, 0.7); for (let i = 0; i < S.W; i += 2) S.p(i, 0, st); for (let j = 0; j < S.H; j += 2) S.p(0, j, st).p(S.W - 1, j, st); S.row(3, 2, S.W - 3, d2); for (const k of ["f", "b"]) grid(bag, k).colm(1, 0, 7, d2); }
    if (flap) { const S = grid(flap, "r"); S.row(0, 0, S.W - 1, sh(flap.col, 0.62)); for (let i = 1; i < S.W; i += 2) S.p(i, S.H - 1, sh(flap.col, 1.6)); }
    if (clasp) grid(clasp, "r").p(0, 1, sh(BRASS, 1.3)).p(1, 0, sh(BRASS, 0.55));
  }

  /* arms: the sleeve's seam, an elbow patch and a crease, the shoulder seam, a button on the cuff; the fingers, the thumb, the knuckles.
     Nothing on the face that looks at the chest */
  let arm = 0, leg = 0;
  parts.forEach((P, pi) => {
    if (roles[pi] === "arm") {
      const sd = arm++ ? 1 : -1, outer = sd < 0 ? "l" : "r", mine = (f) => { const c = P.cells.find((x) => x.solid && !x.id && f(x)); if (c) c.id = 1; return c; };
      const sl = mine((c) => near(c.w, 0.18) && near(c.d, 0.24) && near(c.y + c.h, 1.38) && c.col !== sk), hand = mine((c) => is(c, 0.18, 0.12, 0.24) && near(c.y, 0.76)), cuff = mine((c) => near(c.h, 0.0625) && near(c.w, 0.19));
      if (sl && !WEAR_STEEL.has(sl.col)) {
        const k = sl.col, H = grid(sl, "f").H, dk = sh(k, 0.74);
        grid(sl, outer).colm(3, 0, H - 1, dk);
        if (H >= 12) { grid(sl, "b").r(1, H - 10, 4, 3, dk).r(2, H - 9, 2, 1, sh(k, 1.15)); grid(sl, "f").row(H - 9, 1, 4, dk).row(H - 7, 0, 1, dk); }
        for (const f of ["f", "b", outer]) grid(sl, f).row(H - 1, 0, 9, dk);
      } else if (sl) sl.id = 0;
      if (cuff) grid(cuff, outer).p(2, 0, BRASS);
      if (hand && o.kind !== "bot") { const S = grid(hand, outer), c = sh(hand.col, 0.7); for (const i of [1, 3, 5]) S.colm(i, 0, 1, c); grid(hand, "f").colm(sd < 0 ? 4 : 1, 0, 2, c); grid(hand, "b").row(2, 1, 4, c); }
    }
    /* legs: a hem over the shoe, a crease in front, the outer seam, a slanted pocket, a back pocket, a crease behind the knee, the knee worn pale;
       the shoe's toe cap, its lace, a heel piece, an eyelet; a tread under the sole */
    if (roles[pi] === "leg") {
      const sd = leg++ ? 1 : -1, outer = sd < 0 ? "l" : "r", mine = (f) => { const c = P.cells.find((x) => x.solid && !x.id && f(x)); if (c) c.id = 1; return c; }, cloth = ["trousers", "patched", "greaves", "hose"].includes(o.legs) && o.kind !== "bot";
      const lg = cloth ? mine((c) => c.tag === "legs" && is(c, 0.24, 0.69, 0.24)) : null, up = mine((c) => c.tag === "shoes" && near(c.h, 0.12) && near(c.w, 0.26)), sole = mine((c) => c.tag === "shoes" && near(c.h, 0.04) && near(c.w, 0.28)), knee = mine((c) => c.tag === "legs" && near(c.h, 0.0625) && near(c.w, 0.25));
      if (lg) {
        const pc = lg.col, dk = sh(pc, 0.72), F = grid(lg, "f"), B = grid(lg, "b");
        let j0 = 0; while (j0 < B.H && cover(P.cells, B, B.W >> 1, j0)) j0++; // the first row no shoe hides
        for (const f of SIDES) grid(lg, f).row(j0, 0, 9, dk);
        F.colm(sd < 0 ? 4 : 3, j0 + 1, 19, sh(pc, 0.84));
        for (let n = 0; n < 3; n++) F.p(sd < 0 ? n : 7 - n, 19 + n, dk);
        grid(lg, outer).colm(4, j0 + 1, 21, dk);
        B.row(16, 2, 5, dk).row(19, 2, 5, dk).colm(2, 16, 19, dk).colm(5, 16, 19, dk).row(13, 1, 6, sh(pc, 0.84));
      }
      if (knee) { const S = grid(knee, "f"), w = sh(lg?.col ?? knee.col, 1.12); S.p(3, 0, w).p(4, 0, w).row(1, 2, 5, w); }
      if (up && !WEAR_STEEL.has(up.col)) {
        const dk = sh(up.col, 0.6), lace = mixc(up.col, CLOTH, 0.45), T2 = grid(up, "t"); // a lace the colour of worn cord: pale cloth read as a white toe
        grid(up, "f").row(2, 1, 6, dk).p(3, 3, lace).p(4, 3, lace);
        T2.p(3, T2.H - 1, lace).p(4, T2.H - 1, lace).row(T2.H - 2, 2, 5, dk);
        for (const f of ["l", "r"]) grid(up, f).r(0, 2, 2, 2, dk).p(7, 3, lace).colm(6, 2, 3, dk);
      } else if (up) up.id = 0;
      if (sole) for (const f of SIDES) { const S = grid(sole, f); for (let i = 0; i < S.W; i += 2) S.p(i, 0, "#34343e"); }
      // a skirt: pleats, one point in three
      if (o.legs === "skirt") for (const c of P.cells) if (c.solid && !c.id && c.pid === "skirt" && c.col !== sk) { c.id = 1; for (const k of SIDES) { const S = grid(c, k); for (let i = 1; i < S.W; i += 3) S.colm(i, 0, S.H - 1, sh(c.col, 0.8)); } }
    }
  });

  /* an ARCHIVE unit's head: a seam on the shell's sides, a frame on its top, a frame, four rivets and its number in dots on the back plate */
  if (o.kind === "unit") for (const c of all) {
    if (c.tag !== "unit" || c.id) continue; c.id = 1;
    if (is(c, c.w, 0.05, 0.5) && c.w > 0.3) { for (const k of ["l", "r"]) { const S = grid(c, k); S.colm(S.W >> 1, 0, S.H - 1, sh(c.col, 0.8)); } if (c.col === "#f6f6fa") { const S = grid(c, "t"); S.frame(1, 1, S.W - 2, S.H - 2, sh(c.col, 0.8)); } }
    else if (near(c.d, 0.04) && near(c.z, -0.255)) { const S = grid(c, "b"), W = S.W, H = S.H, dk = sh(c.col, 0.76); S.frame(1, 1, W - 2, H - 2, dk); for (const [i, j] of [[2, 2], [W - 3, 2], [2, H - 3], [W - 3, H - 3]]) S.p(i, j, sh(c.col, 0.5)); for (let t = 0; t < o.unit; t++) S.p(W - 12 + (t % 5) * 2, 3 - Math.floor(t / 5) * 2 + 1, "#16161c"); }
  }

  /* everything else, by what it is made of */
  for (const c of all) {
    if (c.id || c.gone) continue; c.id = 1;
    if (c.col === sk || c.tag === "neck" || c.tag === "unit" || c.tag === "glasses") continue;
    if (WEAR_STEEL.has(c.col)) for (const k of SIDES) { const S = grid(c, k), { W, H } = S; if (W < 3 || H < 3) { Reflect.deleteProperty(c.g, k); continue; } S.row(0, 0, W - 1, sh(c.col, 0.7)).row(H - 1, 0, W - 1, sh(c.col, 1.2)); if (W >= 6 && H >= 6) for (const [i, j] of [[1, 1], [W - 2, 1], [1, H - 2], [W - 2, H - 2]]) S.p(i, j, sh(c.col, 0.55)); }
    else if (WEAR_HIDE.has(c.col)) for (const k of SIDES) { const S = grid(c, k), { W, H } = S; if (W < 3 || H < 2) { Reflect.deleteProperty(c.g, k); continue; } for (let i = 0; i < W; i += 2) S.p(i, H - 1, sh(c.col, 1.7)); if (H >= 6) for (let i = 1; i < W; i += 2) S.p(i, 0, sh(c.col, 0.62)); }
    else if (c.pid === "straw" && c.col !== o.accent) for (const k of [...SIDES, "t"]) { const S = grid(c, k), { W, H } = S; if (W < 4 || H < 2) { Reflect.deleteProperty(c.g, k); continue; } for (let j = 0; j < H; j += 2) for (let i = (j >> 1) % 2; i < W; i += 2) S.p(i, j, sh(c.col, 0.8)); }
    else if (c.col === BRASS) { const S = grid(c, "f"); if (S.W >= 2 && S.H >= 2) S.p(0, S.H - 1, sh(BRASS, 1.3)).p(S.W - 1, 0, sh(BRASS, 0.6)); else delete c.g.f; }
    else G.plainOn(c);
  }
  for (const P of parts) for (const c of P.cells) { c.x -= P.ox; c.y -= P.oy; }
}
