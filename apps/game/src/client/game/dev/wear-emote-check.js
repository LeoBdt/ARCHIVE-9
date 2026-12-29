import { T, V } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { HASH, S, UNIT, add, cam, hv, simT } from "../engine/three-setup.js";
import { grainOf } from "../actors/figures-grain.js";
import { WITEMS, WSLOTS } from "../actors/wear-pieces.js";
import { wearFigure, wearRecipe } from "../actors/wear-figure.js";
import { WANIM, wearAnimMove } from "../actors/wear-motion.js";
import { player } from "../actors/people.js";
import { EMOTES, emoDef, emoPelvis, emoRest, emoRig } from "../emotes/emotes.js";
import { PREMIUM, PREM_RE } from "../emotes/premium.js";
import { ZM_RE, ZONE_EM } from "../emotes/zone.js";
import { MAP_EM } from "../emotes/map.js";

/* ---------- the wardrobe during the emotes: two checks by numbers (no picture is judged here) ----------
   An emote is a pose of seven nodes (emoRig, 85-emotes.js): the whole figure, the torso (it carries the body, the head and the two arms),
   the head, each arm, each leg. What a figure wears is boxes hung on those same nodes (32-wear-2-figure.js), so a pose can be asked at any
   time of an emote without playing it, and the boxes measured where it puts them.
   #emoprobe=gigue,1.2 : the player takes the pose of that emote at that time; body[data-emoprobe] says how far each hand and the head went
     from where they rest (m), and whether the arms and the head hang from the torso. A rig that lost its arms answers 0.
   #emoaudit (or #emoaudit=dos,tete: only these slots): every piece, worn alone on the same villager, in every emote, at 12 times of it.
     For each box of the piece: how deep it stands inside a part of the body it does not hang from (torso, head, an arm, a leg), beyond what
     it does at rest and beyond what the bare limb it hangs from does itself in that pose (an arm across the chest is the pose's own business).
     body[data-emoaudit]: how many (piece, emote) pairs go deeper than 3 cm, the worst twenty, the deepest per emote. */
const EMO_SETS = () => [EMOTES, PREMIUM, PREM_RE, ZONE_EM, MAP_EM, ZM_RE].flat().filter((d) => typeof d.pose === "function");
function emoPoseAt(p, d, t) {
  const r = emoRig(p), e = { p, d, r, t, s: t, n: -1, dur: d.dur ?? Infinity, to: null, answer: false, lead: null, held: null, src: null };
  emoRest(r); d.pose(r, (t * (d.bpm ?? 60)) / 60, t, e); emoPelvis(r); p.updateMatrixWorld(true); return r;
}

export function init() {
if (hv("emoprobe")) { const go = setInterval(() => {
  if (GATEKEEP.on) return; clearInterval(go);
  const [id, t = "1"] = hv("emoprobe").split(","), d = emoDef(id), u = player.userData, L = u.limbs, out = { id, t: +t };
  try {
    const r = emoRig(player), pts = { hand: [L[3], V(0, -0.56, 0)], hand2: [L[2], V(0, -0.56, 0)], head: [u.head, V(0, 0.5, 0)] }, at = () => Object.fromEntries(Object.entries(pts).map(([k, [o, v]]) => [k, o.localToWorld(v.clone())]));
    emoRest(r); player.updateMatrixWorld(true); const a = at(); emoPoseAt(player, d, +t); const b = at();
    for (const k in pts) out[k] = +a[k].distanceTo(b[k]).toFixed(3);
    out.onTorso = [L[2], L[3], u.head, player.children[0] === r.rig ? r.torso.children[0] : null].every((o) => o && o.parent === r.torso); emoRest(r);
  } catch (err) { out.err = String(err); }
  document.body.dataset.emoprobe = JSON.stringify(out);
}, 200); }

if (HASH.includes("emoaudit")) { const go = setInterval(() => {
  if (GATEKEEP.on) return; clearInterval(go);
  const only = (hv("emoaudit") ?? "").split(",").filter(Boolean), base = { skin: "#e0ac85", hair: { color: "#5a3a1e", shape: "short", part: 1 }, top: { color: "#2a3a5c", style: "tunic" } };
  // the body's own boxes, each in the frame of the part it belongs to: [part index (0 body, 1 head, 2-3 legs, 4-5 arms), x, y, z, w, h, d]
  const CORES = [[0, -0.35, 0.825, -0.2, 0.7, 0.575, 0.4], [1, -0.25, 0, -0.25, 0.5, 0.5, 0.5], [2, -0.12, -0.69, -0.12, 0.24, 0.69, 0.24], [3, -0.12, -0.69, -0.12, 0.24, 0.69, 0.24], [4, -0.09, -0.62, -0.12, 0.18, 0.62, 0.24], [5, -0.09, -0.62, -0.12, 0.18, 0.62, 0.24]];
  const v = new T.Vector3(), inv = new T.Matrix4();
  // how deep the box b (in the frame of group g) stands inside the core c of the figure's parts
  const depth = (parts, g, b, c) => {
    inv.copy(parts[c[0]][0].matrixWorld).invert(); let worst = 0;
    for (let i = 0; i < 9; i++) {
      // its eight corners, drawn in by a tenth, and its middle
      const fx = i === 8 ? 0.5 : i & 1 ? 0.9 : 0.1, fy = i === 8 ? 0.5 : i & 2 ? 0.9 : 0.1, fz = i === 8 ? 0.5 : i & 4 ? 0.9 : 0.1;
      v.set(b[0] + b[3] * fx, b[1] + b[4] * fy, b[2] + b[5] * fz).applyMatrix4(g.matrixWorld).applyMatrix4(inv);
      const d = Math.min(v.x - c[1], c[1] + c[4] - v.x, v.y - c[2], c[2] + c[5] - v.y, v.z - c[3], c[3] + c[6] - v.z); if (d > worst) worst = d;
    }
    return worst;
  };
  const defs = EMO_SETS(), bad = [], perEmote = {}, failed = []; let pairs = 0, pieces = 0;
  for (const sl of WSLOTS) { if (!sl.p || (only.length && !only.includes(sl.id))) continue;
    for (const it of WITEMS[sl.id]) { if (it.id === "none") continue; pieces++;
      const skin = JSON.parse(JSON.stringify(base)); if (sl.id === "hair") skin.hair.shape = it.id; else if (sl.id === "top") skin.top.style = it.id; else skin[sl.id] = it.id;
      const fig = wearFigure(skin), rc = wearRecipe(fig.userData.wear), P = [rc.body, rc.head, ...rc.limbs, ...rc.subs], parts = fig.userData.wearParts; add(fig); fig.position.set(0, -300, 0);
      // the piece's boxes: [group, local box, the index of the body part its group hangs from]
      const mine = []; P.forEach((part, i) => { const host = i < 6 ? i : part.host === rc.head ? 1 : rc.limbs.includes(part.host) ? 2 + rc.limbs.indexOf(part.host) : 0;
        for (const b of part.q) if (b[8] === sl.id) mine.push([parts[i][0], [b[0] - (part.limb ? 0 : part.ox), b[1] - (part.limb ? 0 : part.oy), b[2], b[3], b[4], b[5]], host]); });
      const r = emoRig(fig); emoRest(r); fig.updateMatrixWorld(true);
      const rest = mine.map(([g, b, host]) => CORES.map((c) => (c[0] === host ? 0 : depth(parts, g, b, c))));
      for (const d of defs) { let worst = 0, what = "";
        try {
          const len = Math.min(d.len ?? d.dur ?? 4, 30);
          for (let k = 0; k < 12; k++) { const t = 0.3 + ((len - 0.4) * k) / 11; emoPoseAt(fig, d, t);
            // what the bare parts do to each other in this pose
            const own = CORES.map((a) => CORES.map((c) => (a[0] === c[0] ? 0 : depth(parts, parts[a[0]][0], a.slice(1), c))));
            mine.forEach(([g, b, host], n) => CORES.forEach((c, ci) => { if (c[0] === host || (host === 0 && c[0] === 1) || (host === 1 && c[0] === 0)) return;
              const x = depth(parts, g, b, c) - Math.max(rest[n][ci], own[host][ci]); if (x > worst) { worst = x; what = ["torse", "tête", "jambe g", "jambe d", "bras g", "bras d"][c[0]] + " t=" + t.toFixed(1); } })); }
        } catch { if (!failed.includes(d.id)) failed.push(d.id); continue; }
        pairs++; perEmote[d.id] = Math.max(perEmote[d.id] ?? 0, +worst.toFixed(3));
        if (worst > 0.03) bad.push([+worst.toFixed(3), `${sl.id}:${it.id} ${d.id} ${what}`]);
      }
      emoRest(r); fig.removeFromParent(); fig.traverse((o) => o.geometry !== UNIT && o.geometry?.dispose());
    } }
  bad.sort((a, b) => b[0] - a[0]);
  document.body.dataset.emoaudit = JSON.stringify({ pieces, emotes: defs.length, pairs, over3cm: bad.length, piecesOver: new Set(bad.map((x) => x[1].split(" ")[0])).size, worst: bad.slice(0, 20).map((x) => x.join(" ")), perEmote, failed });
}, 200); }

/* #emoshow=reverence,0.8,hourra,1 : six dressed villagers per emote, held in its pose at that time, a row per emote in front of the camera
   (a still picture to look at: the moving pieces are given the pose twice, so their lag has settled). body[data-emoshow]: who stands there. */
if (hv("emoshow")) { const go = setInterval(() => {
  if (GATEKEEP.on) return; clearInterval(go);
  // 13 m and 0.3 rad: a row of six, 1.7 m apart, fills the picture's width; 4 m between the rows
  S.dist = S.cd = +(hv("emodist") ?? 13); S.pitch = S.cp = 0.3; // #emodist=7: nearer (the middle of the row); #emodos: seen from behind
  const { x, y, z } = player.position, dir = Math.hypot(cam.position.x - x, cam.position.z - z) > 0.5 ? Math.atan2(cam.position.x - x, cam.position.z - z) : S.yaw, ux = Math.sin(dir), uz = Math.cos(dir);
  const base = { skin: "#e0ac85", hair: { color: "#5a3a1e", shape: "short", part: 1 }, top: { color: "#2a3a5c", style: "tunic" }, accent: "#b3202f", accent2: "#d98a2b" };
  // the first one: the outfit of Léo's capture of 28/12 (a thigh came out through the belt)
  const SETS = [{ skin: "#7a4a2e", head: "cap", accent: "#f3f0e7", top: { color: "#efe9dc", style: "braces" }, legs: "hose", trousers: "#efe2c8", accent2: "#b3202f", back: "angel" }, { back: "cape", extra: "scarf", head: "halo" }, { head: "bascinet", top: { color: "#8a1f2b", style: "surcoat" }, legs: "mailleg", shoes: "spurs", extra: "longsword", back: "banner" },
    { head: "magehood", top: { color: "#3b2a6b", style: "enchanter" }, legs: "robe", extra: "staff", back: "longcape" }, { head: "helm", extra: "torch", back: "foxtail", legs: "skirt" },
    { head: "merchcap", top: { color: "#7a3b8f", style: "merchant" }, legs: "stripes", extra: "scales", back: "hotte" }, { head: "bardhat", top: { color: "#26404f", style: "coat" }, extra: "lantern", back: "angel" }];
  const args = hv("emoshow").split(","), said = [];
  for (let row = 0; row * 2 < args.length; row++) { const d = emoDef(args[row * 2]), t = +(args[row * 2 + 1] ?? 1); if (!d) continue;
    SETS.forEach((m, i) => { const f = grainOf(wearFigure({ ...base, ...m })), side = (i - 3) * 1.7, out = 1.5 + row * 4;
      f.position.set(x + ux * out + uz * side, y, z + uz * out - ux * side); f.rotation.y = dir + (i % 2 ? 0.7 : -0.7) + (HASH.includes("emodos") ? Math.PI : 0); add(f);
      emoPoseAt(f, d, t); for (const a of f.userData.wanim) { wearAnimMove(a, simT); wearAnimMove(a, simT); WANIM.on.delete(a); a.seen = -9; } });
    said.push(`${d.id} t=${t}`); }
  document.body.dataset.emoshow = said.join(" | ");
}, 200); }

/* #hipaudit : does a leg come out through the belt? Every top × every bottom (the other slots bare), in every pose that turns a leg: each
   emote at 12 times, the stride at both ends (±0.8), the jump, the seat (-1.45). Of what hangs from a leg, within 0.35 m under its top
   (the thigh), 27 points per box are looked at from the body's own frame: a point above the belt's lower edge (0.7), no further than
   5 cm in front of or behind the belt (|z| < 0.26: further out it is the knee of a raised leg, which is where a knee goes), and in
   none of the body's boxes, shows. body[data-hipaudit]: how many (top, bottom) pairs show more than 5 mm, the highest a point stands above that
   edge, the worst ten; and the same question at the shoulder: a point of an arm's top 0.2 m above the torso, over it (|x| < 0.35) and
   outside every box of the body and the head. */
if (HASH.includes("hipaudit")) { const go = setInterval(() => {
  if (GATEKEEP.on) return; clearInterval(go);
  const base = { skin: "#e0ac85", hair: { color: "#5a3a1e", shape: "short", part: 1 }, top: { color: "#2a3a5c", style: "tunic" } }, defs = EMO_SETS(), v = new T.Vector3(), inv = new T.Matrix4(), bad = [];
  let pairs = 0, worst = 0, armWorst = 0, armBad = 0, turn = 0, waistWorst = 0, gapWorst = 0, gapPairs = 0, gapSum = 0, pokeWorst = 0, gapAt = "", pokeAt = "";
  for (const top of WITEMS.top) for (const legs of WITEMS.legs) {
    const fig = wearFigure({ ...base, top: { color: "#2a3a5c", style: top.id }, legs: legs.id }), u = fig.userData, rc = wearRecipe(u.wear), parts = u.wearParts, L = u.limbs; add(fig); fig.position.set(0, -300, 0);
    const r = emoRig(fig), solid = [...rc.body.q, ...rc.head.q], inBody = () => solid.some((b) => v.x > b[0] - 1e-4 && v.x < b[0] + b[3] + 1e-4 && v.y > b[1] - 1e-4 && v.y < b[1] + b[4] + 1e-4 && v.z > b[2] - 1e-4 && v.z < b[2] + b[5] + 1e-4);
    let out = 0, where = "", arm = 0, waist = 0, gap = 0, gapW = "";
    // the waist, as it shows from outside: 32 points round the rim of the belt's underside, in the pose; how high one stands over what is
    // seen under it, looking in across its edge (the legs' flat tops at 0.7, or the pelvis's outline). And how far a corner of the pelvis
    // comes out of the belt above its lower edge
    const open = () => {
      let top = 0; fig.updateMatrixWorld(true); const M = parts[0][0].matrixWorld, W = (u.pelvis ?? L[0].parent).matrixWorld, F = inv.copy(W).invert();
      for (let n = 0; n < 81; n++) {
        v.set(-0.36 + (0.72 * (n % 9)) / 8, 0.7, -0.21 + (0.42 * Math.floor(n / 9)) / 8).applyMatrix4(M).applyMatrix4(F);
        const ez = n < 9 || n >= 72, ex = n % 9 === 0 || n % 9 === 8; if (!ez && !ex) continue;
        let under = 0.7; for (const b of rc.pelvis.q) if ((ez && v.x >= b[0] && v.x <= b[0] + b[3]) || (ex && v.z >= b[2] && v.z <= b[2] + b[5])) under = Math.max(under, b[1] + b[4]);
        top = Math.max(top, v.y - under);
      }
      const B = inv.copy(M).invert().multiply(W);
      for (const b of rc.pelvis.q) for (let n = 0; n < 4; n++) { v.set(b[0] + b[3] * (n & 1), b[1] + b[4], b[2] + b[5] * (n >> 1)).applyMatrix4(B); if (v.y > 0.701) { const d = Math.max(Math.abs(v.x) - 0.36, Math.abs(v.z) - 0.21); if (d > pokeWorst) { pokeWorst = d; pokeAt = r.torso.rotation.toArray().slice(0, 3).map((x) => +x.toFixed(2)).join(","); } } }
      return top;
    };
    // One pose. The arms are looked at as posed. The legs are looked at under a torso put back upright, with the turn the pose gives them:
    // a bow tilts the belt itself over legs that did not move, which is the waist's doing, not the hip's (counted apart: `waist`)
    const look = (name) => {
      const bowed = see(); if (bowed > waist) waist = bowed;
      const o = open(); if (o > gap) { gap = o; gapW = name; }
      const a = L[0].rotation.clone(), b = L[1].rotation.clone(); emoRest(r); L[0].rotation.copy(a); L[1].rotation.copy(b);
      const here = see(true); if (here > out) { out = here; where = name; }
    };
    const see = (legsOnly) => {
      let top = 0; fig.updateMatrixWorld(true); inv.copy(parts[0][0].matrixWorld).invert();
      for (let i = 0; i < (legsOnly ? 2 : 4); i++) for (const b of rc.limbs[i].q) { if (b[1] + b[4] < (i < 2 ? -0.35 : -0.2)) continue;
        for (let n = 0; n < 27; n++) {
          v.set(b[0] + (b[3] * (n % 3)) / 2, b[1] + (b[4] * (Math.floor(n / 3) % 3)) / 2, b[2] + (b[5] * Math.floor(n / 9)) / 2).applyMatrix4(parts[2 + i][0].matrixWorld).applyMatrix4(inv);
          if (i < 2) { if (v.y > 0.7 + top && Math.abs(v.z) < 0.26 && !inBody()) top = v.y - 0.7; }
          else if (v.y > 1.4 + arm && Math.abs(v.x) < 0.35 && !inBody()) arm = v.y - 1.4;
        } }
      return top;
    };
    for (const d of defs) { try { const len = Math.min(d.len ?? d.dur ?? 4, 30); for (let k = 0; k < 12; k++) { const t = 0.3 + ((len - 0.4) * k) / 11; emoPoseAt(fig, d, t); turn = Math.max(turn, Math.abs(L[0].rotation.x), Math.abs(L[1].rotation.x)); look(d.id + " t=" + t.toFixed(1)); } } catch { /* an emote that can't be posed alone is left out */ } }
    emoRest(r);
    for (const [name, a, b] of [["marche", 0.8, -0.8], ["marche", -0.8, 0.8], ["saut", 0.6, -0.3], ["assis", -1.45, -1.45]]) { L[0].rotation.x = a; L[1].rotation.x = b; look(name); }
    L[0].rotation.x = L[1].rotation.x = 0;
    if (gap > gapWorst) { gapWorst = gap; gapAt = `${top.id} + ${legs.id} (${gapW})`; } gapSum += gap; if (gap > 1 / 32 + 1e-4) gapPairs++;
    pairs++; worst = Math.max(worst, out); waistWorst = Math.max(waistWorst, waist); armWorst = Math.max(armWorst, arm); if (arm > 0.005) armBad++;
    if (out > 0.005) bad.push([+out.toFixed(3), `${top.id} + ${legs.id} (${where})`]);
    fig.removeFromParent(); fig.traverse((o) => o.geometry !== UNIT && o.geometry?.dispose());
  }
  bad.sort((a, b) => b[0] - a[0]);
  document.body.dataset.hipaudit = JSON.stringify({ pairs, poses: defs.length * 12 + 4, widestTurn: +turn.toFixed(2), show: bad.length, highest: +worst.toFixed(3), worst: bad.slice(0, 10).map((x) => x.join(" ")), by: Object.fromEntries(["0", "2"].map((k) => [k === "0" ? "tops" : "legs", Object.fromEntries([...new Set(bad.map((x) => x[1].split(" ")[k]))].map((id) => [id, Math.max(...bad.filter((x) => x[1].split(" ")[k] === id).map((x) => x[0]))]))])), waistHighest: +waistWorst.toFixed(3), waistOpen: { highest: +gapWorst.toFixed(3), at: gapAt, mean: +(gapSum / pairs).toFixed(3), overATexel: gapPairs, pelvisOut: +pokeWorst.toFixed(3), pelvisOutTorso: pokeAt }, shoulder: { show: armBad, highest: +armWorst.toFixed(3) } });
}, 200); }
}
