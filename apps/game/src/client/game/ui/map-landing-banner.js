import { groundPoint } from "../world/land.js";
import { S, simT } from "../engine/three-setup.js";
import { PROGRESS, SUBS, ZN, landAt, pumpBanners, showBanner, set_pumpBanners } from "../world/places.js";
import { PLACES, teleport, set_teleport } from "./map.js";

/* ---------- the bird lands on a place you know: its pastille, as when you walk in (Léo, 28/12) ----------
   You land at the door, outside the place itself: nothing was entered, so only its land could greet you, and nothing at all inside the same land.
   The place you picked now greets you, its land under its name: the usual pastille, sound and queue (showBanner, 75-places.js). A first visit keeps
   its own seal. Walking in right after says nothing more (AWAY_S, 75-places.js). */
const LANDED = { sub: null, zone: null };

export function init() {
{ const go = teleport; set_teleport((to) => {
  go(to); if (!S.tp) return; const pl = PLACES.find((p) => p[1] === to) ?? PLACES.find((p) => p[1].distanceTo(to) < 0.5);
  LANDED.sub = (pl && SUBS.find((s) => (pl[2] && s.b === pl[2]) || s.name === pl[0])) ?? null; LANDED.zone = LANDED.sub?.zone ?? landAt(groundPoint(to.x, to.z));
}); }
{ const pump = pumpBanners; set_pumpBanners(() => {
  const { sub, zone } = LANDED;
  if (zone && !S.tp && !ZN.dry) {
    LANDED.sub = LANDED.zone = null; const w = ZN.wait, now = sub ?? zone;
    if (!w.zone?.first && !w.sub?.first && (sub ? PROGRESS.subs : PROGRESS.zones)[now.id]) { w.zone = w.sub = null; ZN.left[now.id] = simT; return showBanner(sub ? "sub" : "zone", now, true); }
  }
  pump();
}); }
}
