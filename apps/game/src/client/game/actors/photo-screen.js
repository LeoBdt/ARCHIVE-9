import * as T from "three";
import { R, cam, scene } from "../engine/three-setup.js";
import { after } from "./people.js";
import { memberOf } from "./member-looks.js";
import { photoDone, photoOf } from "../../net/photos.ts";

/* ---------- the Discord picture of a bot who strolls, on the screen of its head (wear-figure.js draws the screen and the portrait it starts with) ---------- */
// It is asked for the first time the screen is drawn big enough, and the portrait stays until then. One picture on the card a bot, whatever the
// figures it goes through (it is made anew each time it sits at a table); freed when none of them is left.
const SIDE = 0.46, TICK = 0.25;
/** Under this many pixels a side, the picture and the portrait are the same few colours. */
const NEAR_PX = 8;

const shown = new Map(); // a bot's id -> { avatar, mat }
const live = new Set(); // the heads in the world: { g, id, drawn: the portrait, plane, seen }

export function photoHead(g) {
  const drawn = g.userData.screen, m = memberOf?.get(g.userData.name); if (!drawn || !m?.id) return;
  const head = { g, id: m.id, name: g.userData.name, drawn, plane: null, seen: false };
  // a figure is known once it is drawn: one made for a small picture never counts
  head.look = (r, s, camera) => { if (camera === cam) { head.seen = true; live.add(head); } };
  for (const o of drawn.children) o.onBeforeRender = head.look;
  const it = shown.get(m.id); if (it) { wear(head, it.mat); live.add(head); }
}
function wear(head, mat) {
  if (!head.plane) {
    const p = (head.plane = new T.Mesh(new T.PlaneGeometry(SIDE, SIDE), mat)); p.position.set(0, 0.28, 0.254); p.onBeforeRender = head.look; p.raycast = () => { /* the pointer goes through */ };
    head.drawn.parent.add(p);
  }
  head.plane.material = mat; head.plane.visible = true; head.drawn.visible = false;
}
function bare(head) { if (head.plane) head.plane.visible = false; head.drawn.visible = true; }

const inWorld = (o) => { while (o.parent) o = o.parent; return o === scene; };
const at = new T.Vector3(), size = new T.Vector2();
const near = (head) => (SIDE * R.getSize(size).y) / (2 * Math.tan((cam.fov * Math.PI) / 360) * head.drawn.getWorldPosition(at).distanceTo(cam.position)) >= NEAR_PX;

function free(id) { const it = shown.get(id); if (!it) return; shown.delete(id); it.mat.map.dispose(); it.mat.dispose(); }
function tick() {
  after(TICK, tick);
  const ids = new Map();
  for (const head of live) { if (!inWorld(head.g)) { live.delete(head); continue; } const l = ids.get(head.id); if (l) l.push(head); else ids.set(head.id, [head]); }
  for (const id of shown.keys()) if (!ids.has(id)) { free(id); photoDone(id); }
  for (const [id, heads] of ids) {
    // (the picture it has now: the snapshot is read again while you play)
    const m = memberOf.get(heads[0].name), avatar = m?.avatar ?? null, it = shown.get(id), seen = heads.some((h) => h.seen && near(h)); for (const h of heads) h.seen = false;
    if (it?.avatar === avatar) { for (const h of heads) if (!h.plane?.visible) wear(h, it.mat); continue; }
    if (avatar && !seen) continue;
    const photo = avatar ? photoOf(m) : null; if (photo === undefined) continue;
    if (!photo) { if (it) { heads.forEach(bare); free(id); } continue; }
    const map = new T.CanvasTexture(photo.canvas); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
    const mat = new T.MeshBasicMaterial({ map }); for (const h of heads) wear(h, mat);
    free(id); shown.set(id, { avatar, mat });
  }
}
export const photoStart = () => after(TICK, tick);
