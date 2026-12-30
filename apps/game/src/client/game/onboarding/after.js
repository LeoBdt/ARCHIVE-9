import { REDUCED, T } from "../engine/boot.js";
import { UNIT, Vox, add, simT } from "../engine/three-setup.js";
import { SECRETS } from "../world/surroundings.js";
import { PIXFONT, paintedPlane } from "../world/square.js";
import { SHOPW } from "../shop/shop-building.js";
import { player } from "../actors/people.js";
import { salons } from "../data/flows.js";
import { FX_SMOKE, FX_TX, fxDust } from "../emotes/particles.js";
import { html, put } from "../../ui/html.ts";
import { TXT } from "./texts.js";
import { LAYER, el } from "./page.js";

/* ---------- where to now: a signpost planted by the keep, three boards, each with its key. A board chosen, the red thread goes there ---------- */
const AT = [-3.6, -8.2], F = { post: null, tags: [], box: null, pick: null, t: 0, on: false };
const guests = (b) => (b.guests ?? []).length;
/** The liveliest channel, by who is in it now. Prod: the one the member writes in most. */
const best = () => salons().filter((b) => guests(b)).sort((a, b) => guests(b) - guests(a) || b.c.n - a.c.n)[0] ?? salons().sort((a, b) => b.c.n - a.c.n)[0];
export function places() {
  const b = best(), out = [], p = player.position;
  if (b) out.push({ id: "salon", name: b.name, why: guests(b) ? TXT.boards.salon(b.guests) : "", way: [[0, b.road.z], [b.road.x, b.road.z], [b.door.x, b.door.z]] });
  out.push({ id: "shop", name: TXT.boards.shop, why: TXT.boards.shopWhy, way: [[0, 181.5], [SHOPW.door[0], SHOPW.door[1]]] });
  // the nearest one not found yet: its own line of the notebook, no thread (looking for it is the game)
  const s = SECRETS.filter((x) => !x.found).sort((x, y) => x.at.distanceTo(p) - y.at.distanceTo(p))[0]; if (s) out.push({ id: "secret", name: TXT.boards.secret, why: s.hint, way: null });
  return out;
}
function plant(list) {
  const g = new T.Group(), v = new Vox(); v.box(-0.14, 0, -0.14, 0.28, 3.9, 0.28, "#5a3a1e").box(-0.3, 0, -0.3, 0.6, 0.22, 0.6, "#6b6b75").box(-0.2, 3.9, -0.2, 0.4, 0.14, 0.4, "#b3202f"); g.add(v.build());
  list.forEach((q, i) => {
    const y = 3.15 - i * 0.95, side = i % 2 ? -1 : 1, b = new Vox(); b.box(-1.5, y, 0.14, 3, 0.72, 0.14, "#e9e4d6").box(-1.5, y - 0.06, 0.12, 3, 0.06, 0.18, "#5a3a1e").box(-1.5, y + 0.72, 0.12, 3, 0.06, 0.18, "#5a3a1e").box(side > 0 ? 1.5 : -1.68, y + 0.1, 0.14, 0.18, 0.52, 0.14, "#e9e4d6").box(side > 0 ? 1.68 : -1.86, y + 0.24, 0.14, 0.18, 0.24, 0.14, "#e9e4d6"); g.add(b.build());
    const word = { salon: "SALON", shop: "BOUTIQUE", secret: "SECRET" }[q.id], pl = paintedPlane(100, 22, 2.9, 0.64); pl.g.fillStyle = "#e9e4d6"; pl.g.fillRect(0, 0, 100, 22); pl.g.fillStyle = q.id === "secret" ? "#8a1f2b" : "#26221d"; pl.g.font = PIXFONT(16, true); pl.g.textAlign = "center"; pl.g.textBaseline = "middle"; pl.g.fillText(word, 50, 11); pl.tex.needsUpdate = true; pl.m.position.set(0, y + 0.36, 0.29); g.add(pl.m);
  });
  g.traverse((m) => (m.raycast = () => { /* the tags are what is clicked */ })); g.position.set(AT[0], 0, AT[1]); g.rotation.y = 0.32; return add(g);
}
export function freeShow(pick) {
  const list = places(); F.pick = pick; F.on = true; F.t = simT; if (F.post) F.post.removeFromParent(); F.post = plant(list);
  F.box = el("acc-boards"); put(F.box, html`${list.map((q, i) => html`<button type="button" class="acc-board" data-i="${i}"><kbd class="acc-key">${i + 1}</kbd><span><b>${q.name}</b>${q.why}</span></button>`)}<button type="button" class="acc-lk" data-i="-1">${TXT.alone}</button>`);
  F.list = list; F.box.onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) freePick(+b.dataset.i); }; LAYER.append(F.box); void F.box.offsetWidth; F.box.classList.add("in");
  fxDust(AT[0], 0.2, AT[1], 14, 2.2, FX_SMOKE, FX_SMOKE, FX_TX); // SOUND: a post driven into the ground
}
export const freeOpen = () => F.on;
export const freeFar = () => Math.hypot(player.position.x - AT[0], player.position.z - AT[1]);
export function freePick(i) { if (!F.on || i >= F.list.length) return; const q = i < 0 ? null : F.list[i]; freeClose(); F.pick(q); }
export function freeClose() { if (F.on) { F.t = simT; fxDust(AT[0], 0.2, AT[1], 14, 2.2, FX_SMOKE, FX_SMOKE, FX_TX); } F.on = false; /* SOUND: wood that slides, earth */ const b = F.box; if (b) { b.classList.remove("in"); setTimeout(() => b.remove(), 300); } F.box = null; }
/** The post falls in when it is asked for, and goes back into the ground once you chose: it has said what it had to. */
export function freeTick() {
  if (!F.post) return; const u = REDUCED ? 1 : Math.min(1, (simT - F.t) / 0.35); if (F.on) { F.post.position.y = (1 - u * u) * 3.5; return; }
  F.post.position.y = -u * u * 4.2; if (u >= 1) { F.post.removeFromParent(); F.post.traverse((m) => m.geometry && m.geometry !== UNIT && m.geometry.dispose()); F.post = null; }
}
