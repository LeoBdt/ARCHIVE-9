import { UNIT, ghost } from "../engine/three-setup.js";
import { GRAIN, grainOf } from "./figures-grain.js";
import { WITEMS, WSLOTS } from "./wear-pieces.js";
import { WEAR_PIV, skinV2, wearFigure } from "./wear-figure.js";
import { player } from "./people.js";
import { SAVES } from "../../net/saves.ts";

/* ---------- the player's own wardrobe: his skin and the pieces he owns, kept with his account (net/saves.ts); what he owns comes from the server ----------
   One save, "a9-garde": { skin (a v2 skin), owned (["slot:id", …]), entree (the entry was played), ia ("yes" | "no": his
   answer about showing his picture to the model), res (what the model answered), avatar (the picture his character was settled on, "" for none) }.
   The wardrobe (87-garde-*.js) and the shop (another lot) both go through the functions below. */
const WEAR_STORE = "a9-garde";
export let WEAR_SAVE;
export let WEAR_OWNED;
export const wearKeep = () => { WEAR_SAVE.owned = [...WEAR_OWNED]; SAVES.keep(WEAR_STORE, JSON.stringify(WEAR_SAVE)); };

// FOR THE SHOP. Is this piece the player's? A free piece always is; a paid one once it is in WEAR_OWNED (wearOwnAdd)
export function wearOwns(slot, id) { const it = WITEMS[slot]?.find((x) => x.id === id); return !!it && (!it.rar || WEAR_OWNED.has(slot + ":" + id)); }
// FOR THE SHOP, with a made-up purse. A piece just bought joins what the player owns, and stays
export function wearOwnAdd(slot, id) { WEAR_OWNED.add(slot + ":" + id); wearKeep(); }
// FOR THE SHOP. All that is his, as the server says
export function wearOwnAll(keys) { WEAR_OWNED.clear(); for (const k of keys) WEAR_OWNED.add(k); }
// FOR THE SHOP. Puts a piece on the player: his figure in the world changes at once, and the skin is kept. false: no such piece
export function wearPutOn(slot, id) {
  const sl = WSLOTS.find((x) => x.id === slot); if (!sl || !WITEMS[slot].some((x) => x.id === id)) return false;
  const s = wearPlayerSkin(), ks = sl.p.split("."), last = ks.pop(); ks.reduce((o, k) => o[k], s)[last] = id;
  wearDress(s); return true;
}
// the skin the player wears now (a copy)
export const wearPlayerSkin = () => JSON.parse(JSON.stringify(WEAR_SAVE.skin ?? player.userData.wear));
// a whole skin on the player, kept
export function wearDress(s) { WEAR_SAVE.skin = skinV2(s); wearKeep(); wearReskin(player, WEAR_SAVE.skin); }

// Another skin on a figure that is already in the world. The figure's own nodes stay (the group, the head's hinge, the four limb pivots: the
// emote rig, the lantern in the hand and whoever follows him hold them); what they carry is drawn again.
export function wearReskin(g, s) {
  const u = g.userData, was = u.wearParts; if (!was) return;
  const f = wearFigure(s), d = f.userData, now = d.wearParts, ghosted = was[0][0].children.some((m) => m.children.some((c) => c.userData.ghost));
  // the grain layer lets go of the old drawing first (its printed picture, its relief), and meets the new one as a new figure
  if (u.grain) { GRAIN.free(u.grain); GRAIN.live.delete(u.grain); u.grain = null; }
  const swap = (old, neu, host) => {
    const i = host.children.indexOf(old); neu.position.copy(old.position); host.add(neu);
    if (i >= 0) { host.children.splice(host.children.indexOf(neu), 1); host.children.splice(i, 0, neu); } // same place: the body is the figure's first child
    old.removeFromParent(); old.traverse((m) => m.geometry !== UNIT && m.geometry?.dispose());
    if (ghosted) ghost(neu); // your dithered shape behind a wall (10-three.js)
  };
  swap(was[0][0], now[0][0], was[0][0].parent); // the body, and what hangs from it
  swap(was[1][0], now[1][0], u.head); // the head, on its hinge
  for (let i = 0; i < 4; i++) swap(was[2 + i][0], now[2 + i][0], u.limbs[i]);
  if (u.pelvis && d.pelvis) swap(u.pelvis, d.pelvis, u.pelvis.parent); u.pelvis = d.pelvis ?? u.pelvis;
  // the hip's hinge follows what the new legs wear (32-wear-2-figure.js)
  for (let i = 0; i < 2; i++) { u.limbs[i].position.y = WEAR_PIV[i][1] - d.hip; now[2 + i][0].position.y = d.hip; } u.hip = d.hip;
  for (const a of d.wanim) a.owner = g;
  Object.assign(u, { wear: d.wear, wearParts: now, eyes: d.eyes, cells: d.cells, wanim: d.wanim, fig: d.fig });
  grainOf(g);
}

// Seated, the thighs lie flat: with the hip's hinge lower they would lie that much lower too. Who seats a figure raises it by this (0 for
// the old figures), so the thighs stay on the seat (50-people.js, 85-seats.js).
export function wearHip(p) { return p.userData.hip ?? 0; }

export function init() {
WEAR_SAVE = (() => { try { return JSON.parse(SAVES.read(WEAR_STORE)) ?? {}; } catch { return {}; } })();
WEAR_OWNED = new Set(WEAR_SAVE.owned ?? []);
}
