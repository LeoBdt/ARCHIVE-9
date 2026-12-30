import { V, hash } from "../engine/boot.js";
import { label } from "../engine/labels.js";
import { S } from "../engine/three-setup.js";
import { fiche } from "../ui/info-sheet.js";
import { buildings } from "../world/buildings.js";
import { NAMES, TALKING } from "./server-data.js";
import { CONV_GAP_MS } from "./replies.js";

/* ---------- the huts: the private conversations with ARCHIVE-9 under way, one each ---------- */
// The site gives a code for each, another for the next one, and whose it is only to who may read it in its Journal. One keeps its hut until it has been silent as long as
// what ends any conversation; when the three are taken, the next one has none, and no letter shows.
const huts = () => buildings.filter((b) => b.kind === "private");
const talking = (p) => !!p && Date.now() - p.at <= CONV_GAP_MS;

// where the letters and the piles of a room without a house are from: { room, bare: what it is, hut: null without one, who: null when hidden, at: last sign of life (ms) }
const PLACES = new Map();
export function placeOf(room) {
  if (!PLACES.has(room)) { const p = { kind: "private", c: null, room, bare: room.startsWith("d") ? "message privé" : "salon privé", hut: null, who: null, at: 0, talk: null }; stand(p, huts()[hash(room) % huts().length]); PLACES.set(room, p); }
  return PLACES.get(room);
}
function stand(p, { door, out, mid, road }) { Object.assign(p, { door, out, mid, road }); }

// a sign of life of a DM: its place, or null when no hut is free
export function hutFor(room, who, at) {
  const p = placeOf(room); if (p.hut?.guest !== p) p.hut = null;
  if (!p.hut) { const b = huts().find((x) => !talking(x.guest)); if (!b) return null; p.hut = b; b.guest = p; p.talk = null; stand(p, b); }
  p.who = who; p.at = Math.max(p.at, at); return p;
}
// what the site says now: the others are over, or their member has just closed them and they go by another code
export function showHuts(list) { for (const b of huts()) if (b.guest && !list.some((t) => t.room === b.guest.room)) b.guest = null; for (const t of list) hutFor(t.room, NAMES.get(t.memberId) ?? t.name, Date.parse(t.lastAt)); }

export function hutTip(b) {
  if (!talking(b.guest)) return fiche("Message privé");
  const all = "Ses lettres passent au Tri comme les autres."; return b.guest.who ? fiche(b.guest.who, "Message privé", all) : fiche("Message privé", `${all} Rien d'autre ne se voit.`);
}
// once the world stands: who is in, on the hut
export function hutsStart() {
  showHuts(TALKING);
  for (const b of huts()) label("", V(b.x0 - 0.3, 3.4, b.mid.z), "who", () => !S.st && talking(b.guest) && !!b.guest.who, 60).tick = (l) => l.set(b.guest.who);
}
