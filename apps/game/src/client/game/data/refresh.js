import { CH, DOSSIERS, MOODS, NAMES, OUT, STATUS } from "./server-data.js";
import { archives, drawBin, drawCol, drawShelf, drawTables, treasury, waiting } from "../world/castle.js";
import { kBonds, kDrawBonds, kRenew } from "../world/keep-rooms.js";
import { engineRenew } from "../world/engine-room.js";
import { drawBooks } from "../world/waiting-room-spell-tower.js";
import { SETTINGS } from "../world/chronicles-crypt.js";
import { closeHouse, renameHouse } from "../world/town-life.js";
import { SALONS, placeAll, vclock } from "../actors/villagers.js";
import { MEMBERS, memberOf, newPicture } from "../actors/member-looks.js";
import { layTools, reflected, showMood } from "./flows.js";
import { MSGS, MSG_OF } from "./replies.js";
import { rereadWaiting } from "./live.js";
import { showHuts } from "./huts.js";
import { S } from "../engine/three-setup.js";
import { unfollow } from "../camera/views.js";

/* ---------- the site's snapshot, read again while you play: what changed is shown on the world that already stands ---------- */
// What it can't show until the next visit, since the ground is laid once: a new channel's house, a new dossier's shelf and portrait, a drawer
// added or removed, a new version on the chronicles' wall.
const same = (a, b) => a.length === b.length && [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();

// readAgain: server-data.js; recount: adds what happened since that reading (live.js)
export function showWorld(snapshot, readAgain, recount) {
  // a channel renamed on Discord takes its new name; the others, and everyone, keep the one they go by since you came
  const raw = new Map(snapshot.channels.map((c) => [c.id, c.name])), mood = MOODS[0].join(), status = STATUS[0];
  const w = readAgain(snapshot, { names: NAMES, rooms: new Map(CH.filter((c) => raw.get(c.id) === c.discordName).map((c) => [c.id, c.name])) });
  const items = DOSSIERS.map((ds) => ds.items); for (const ds of DOSSIERS) { const n = w.DOSSIERS.find((d) => d.id === ds.id); ds.items = [...(n?.items ?? [])]; ds.summaryAt = n?.summaryAt ?? null; }
  const next = new Map(w.CH.map((c) => [c.id, c]));
  for (const c of CH) { const n = next.get(c.id); if (n) Object.assign(c, { n: n.n, hours: n.hours }, c.shut ? {} : { hp: n.hp, hb: n.hb, lively: n.lively }); }
  kBonds(); engineRenew(w.CHAINS);
  recount();

  // a shelf keeps its scrolls where they lie when nothing moved
  DOSSIERS.forEach((ds, i) => { if (same(ds.items, items[i])) { ds.items = items[i]; return; } const s = archives.shelves.find((x) => x.ds === ds); if (s) drawShelf(s); });
  for (const k in OUT) drawBin(k);
  treasury.cols.forEach(drawCol); drawBooks(); kDrawBonds(); layTools();
  if (kRenew()) reflected(); else if (mood !== MOODS[0].join() || status !== STATUS[0]) showMood();
  towns(next); people(w); showHuts(w.TALKING);
}

// the houses follow the channels: renamed, listened to or not (world/town-life.js), or gone from what you may read
function towns(next) {
  for (const b of SALONS) {
    const n = next.get(b.c.id);
    if (!n) { if (!b.c.gone) { closeHouse(b); forget(b); } continue; }
    if (n.name !== b.c.name) { renameHouse(b, n.name); for (const cv of waiting.convs.values()) if (cv.b === b) cv.where = n.name; } b.c.discordName = n.discordName;
    const on = SETTINGS.listenedChannelIds.includes(b.c.id); if (on === n.unheard) SETTINGS.listenedChannelIds = on ? SETTINGS.listenedChannelIds.filter((id) => id !== b.c.id) : [...SETTINGS.listenedChannelIds, b.c.id];
  }
}

// what was said there is no longer yours to read: its piles, its messages and their letters go
function forget(b) {
  for (const cv of [...waiting.convs.values()]) if (cv.b === b) waiting.convs.delete(cv.id);
  for (const m of MSGS.filter((x) => x.b === b)) { MSGS.splice(MSGS.indexOf(m), 1); MSG_OF.delete(m.id); if (m.o && m.o === S.follow) unfollow(); }
  drawTables(); rereadWaiting();
}

// where each one wrote last, for what was missed (a cut, a hidden page)
function people(w) {
  const home = new Map(SALONS.map((b) => [b.c.id, b])), at = (ago) => vclock() - ago * 60000;
  for (const n of w.CH) { const c = home.get(n.id)?.c; if (c && !c.shut) for (const [name, ago] of Object.entries(n.ago)) c.at[name] = Math.max(c.at[name] ?? 0, at(ago)); }
  for (const p of w.PEOPLE) { const m = memberOf.get(p.name), b = p.last && home.get(p.last.c.id); if (m) { m.today = p.today; m.messages = p.messages; } if (m && b && at(p.last.ago) > (m.last?.at ?? 0) + 60000) m.last = { c: b.c, b, at: at(p.last.ago) }; }
  // whoever left, or asked to be forgotten, has no picture here any more
  const pictures = new Map(w.PEOPLE.filter((p) => p.inGuild).map((p) => [p.id, p.avatar])); for (const m of MEMBERS) newPicture(m, pictures.get(m.id) ?? null);
  placeAll();
}
