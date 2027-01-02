import { short } from "../engine/boot.js";
import { NAMES, READ_AT, readAgain } from "./server-data.js";
import { buildings } from "../world/buildings.js";
import { FLOW_OF } from "./flows.js";
import { hutsStart, placeOf } from "./huts.js";
import { showWaiting } from "./piles.js";
import { showWorld } from "./refresh.js";
import { UPDATE } from "../world/deployment-hook.js";

/* ---------- live: what the site says while you play, handed to the flows (data/flows.js) that show it ---------- */
// source: net/live.ts, or in development the made-up life (dev/made-up-life.js). Its events are packages/game-protocol/src/live.ts.
// What an event changes comes twice: the event itself, and the snapshot read again. `count` keeps each once.
// journal: the same for the day's ledger, whose real one is the site's (net/site.ts)
export const LIVE = { source: null, waiting: null, journal: null, tick: null, hold: null };
// after an event asked for a new reading: a burst of them makes one, and the site isn't asked more often than this
const REREAD_MS = 5000;

let readAt = 0; // the reading on show: what happened before is in its numbers
let counted = []; // [when, what it adds] since
export function count(at, add) {
  const t = Date.parse(at); if (t <= readAt) return;
  add(); counted.push([t, add]);
}

/* --- ids --- */
export const nameOf = (id) => NAMES.get(id) ?? null;
// someone the snapshot didn't know: a name nobody has yet
export function meet(id, name) {
  if (NAMES.has(id)) return NAMES.get(id);
  const taken = new Set(NAMES.values()); let shown = name; for (let k = 2; taken.has(shown); k++) shown = `${name} (${k})`;
  NAMES.set(id, shown); return shown;
}
// a public channel's house (null: none stands for it yet), or what stands for a private one and a DM (data/huts.js)
export function houseOf(room) {
  return /^[pd]/.test(room) ? placeOf(room) : buildings.find((b) => b.kind === "salon" && b.c.id === room) ?? null;
}
export const roomName = (room) => { const b = room && houseOf(room); return b?.c ? short(b.c.name) : null; };

/* --- events in --- */
let missed = false;
export function tell(events) {
  // a hidden page draws nothing: rather than hundreds of letters at once when you come back, everything is read again
  if (document.hidden) { missed = true; if (UPDATE.told) for (const e of events) if (e.kind === "deploy") UPDATE.told(e); return; }
  for (const e of events) {
    try { if (e.kind === "world") rereadWorld(); else FLOW_OF[e.kind]?.(e); } catch (error) { console.error("live:", e.kind, error); }
  }
}

/* --- readings --- */
// asks now, or once REREAD_MS have passed since the last time: whatever was asked meanwhile comes with it
function calm(read) {
  let last = -Infinity, timer = null, asking = false, again = false;
  const go = async () => {
    timer = null; asking = true; last = Date.now();
    try { await read(); } finally { asking = false; if (again) { again = false; ask(); } }
  };
  const ask = () => { if (asking) again = true; else timer ??= setTimeout(go, Math.max(0, last + REREAD_MS - Date.now())); };
  return ask;
}
export const rereadWaiting = calm(async () => { const w = await LIVE.source?.waiting(); if (w) showWaiting(w); });
export const rereadWorld = calm(async () => { const w = await LIVE.source?.world(); if (w) renew(w); });
const rereadAll = () => { rereadWorld(); rereadWaiting(); };
function renew(snapshot) {
  const t = Date.parse(snapshot.at); if (t < readAt) return;
  showWorld(snapshot, readAgain, () => {
    UPDATE.world?.(snapshot); readAt = t; counted = counted.filter(([at]) => at > t); for (const [, add] of counted) add();
  });
}

export function init(live) {
LIVE.source = live?.source ?? null; LIVE.waiting = live?.waiting ?? null; readAt = READ_AT;
}
// once the world stands (engine/loop.js)
export function liveStart() {
  hutsStart();
  LIVE.source?.listen({ events: tell, open: rereadAll });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && missed) { missed = false; rereadAll(); } });
}
