import { SAVES } from "../../net/saves.ts";
import { groundPoint } from "../world/land.js";
import { $, T, V } from "../engine/boot.js";
import { R, S, scene, simT } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { mapSay } from "./window-looks.js";
import { archives, atelier, keep, printery, spells, treasury, tri, waiting } from "../world/castle.js";
import { DOVE } from "../world/dovecote.js";
import { chronicles, vault } from "../world/chronicles-crypt.js";
import { salons } from "../data/flows.js";
import { leaveSt, mapOpen, unfollow } from "../camera/views.js";
import { OPT } from "./options.js";
import { PROGRESS, SUBS, landAt } from "../world/places.js";
import { MAP3 } from "./map-relief.js";
import { mapClean } from "../world/lights.js";
import { VOL } from "../camera/bird-flight.js";
import { landingAt } from "./map-landing-banner.js";

/* ---------- the map (M): every place by its name; a click takes you there once you have found the bird (46-dovecote.js) ---------- */
// with an account, the server lands nobody where they haven't been: this one does nothing then
const devFly = () => OPT.devFly && !SAVES.account;
export const birdFound = () => DOVE.secret.found || devFly();
// the bird only flies where you have already been on foot: the land AND the place (Léo, 27/12); a pin that is no place of its own goes by its land.
// The dev switch « voyage rapide » goes everywhere
// walk: a place made to be walked to (world/outings.js): its pin says where it is, the bird never lands there
export const birdKnows = (zone, sub, walk = false) => devFly() || (walk ? false : sub ? !!PROGRESS.subs[sub.id] : !!PROGRESS.zones[zone.id]);
const birdGoes = (pl) => birdKnows(landAt(groundPoint(pl[1].x, pl[1].z)), SUBS.find((s) => (pl[2] && s.b === pl[2]) || s.name === pl[0]), pl.walk);
export const BIRD_NO = "Il faut d'abord y aller à pied", BIRD_WALK = "L'oiseau ne s'y pose pas : on y va à pied";
export const mapLine = (pl) => (birdFound() ? (pl ? (birdGoes(pl) ? pl[0] : pl.walk ? BIRD_WALK : BIRD_NO) : "Clic sur un lieu pour y aller") : pl ? `${pl[0]} : il manque l'oiseau pour y voler` : "Il manque l'oiseau pour voyager d'ici");
export const front_ = (b) => b.door.clone().addScaledVector(b.out, 1.6);
export let PLACES;
export let mapc;
export const MW = 440;
// the map is the Royaume itself, seen from straight above: shot when you open it (again after 30 s, or when the sky changed), every roof back in place
export let MAP;
export function mapShot() {
  const back = mapClean(), buf = new Uint16Array(280 * 280 * 4);
  R.setRenderTarget(MAP.rt); R.render(scene, MAP.cam); R.readRenderTargetPixels(MAP.rt, 0, 0, 280, 280, buf); R.setRenderTarget(null);
  back();
  const cvs = MAP.img ?? document.createElement("canvas"); cvs.width = cvs.height = 280; const c = cvs.getContext("2d"), im = c.createImageData(280, 280), G = (h) => 255 * Math.min(1, T.DataUtils.fromHalfFloat(h)) ** (1 / 2.2);
  for (let y = 0; y < 280; y++) for (let x = 0; x < 280; x++) { const s = ((279 - y) * 280 + x) * 4, d = (y * 280 + x) * 4; im.data[d] = G(buf[s]); im.data[d + 1] = G(buf[s + 1]); im.data[d + 2] = G(buf[s + 2]); im.data[d + 3] = 255; }
  c.putImageData(im, 0, 0); MAP.img = cvs; MAP.at = simT; MAP.night = S.phase;
}
export function drawMap() {
  MAP3.draw(); // the relief model (80-zz-map3d.js)
}
// travelling from the map: the scout's pigeon dives, takes you by the shoulders, flies you over the roofs and lets go
export let TP;
export function teleport(to) {
  VOL.start(to); // flight 1 (88-zz-vol.js)
  if (S.tp) landingAt(to);
}
export function tpTick(dt) {
  VOL.tick(dt);
}
export function toggleMap() { const m = $("#map"), on = !mapOpen(); m.style.display = on ? "flex" : "none"; if (on) { MAP.hover = null; $("#map").classList.toggle("nobird", !birdFound()); mapSay(null); drawMap(); } snd(on ? "metalLatch" : "metalClick", null, 0.5); }
const placeAt = (e) => { const r = mapc.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * MW - MW / 2, z = ((e.clientY - r.top) / r.height) * MW - MW / 2; let best = null, bd = 1e9; for (const pl of PLACES) { const q = pl[2]?.mid ?? pl[1], d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = pl; } } return best; };

export function init() {
PLACES = [["La porte", V(0, 0, 66)], ...[tri, waiting, atelier, archives, treasury, keep, spells, printery].map((b) => [b.name, front_(b), b]), ["Les égouts", V(87, 0, 34.5)], ["Le puits", V(4, 0, 17)], ...salons().map((b) => [b.name, front_(b), b]), ["Le col du Sud", V(0, 0, 196)], ["Le moulin", V(-112, 0, 63)], ["Le lac", V(-96, 0, -17.8)], ["La ferme", V(84.5, 0, 142)], ["La cascade", V(-166, 0, -71)], [chronicles.name, front_(chronicles), chronicles], [vault.name, front_(vault), vault]];
mapc = $("#mapc"); mapc.width = mapc.height = 560;
// the map is the Royaume itself, seen from straight above: shot when you open it (again after 30 s, or when the sky changed), every roof back in place
MAP = { img: null, at: -99, night: null, hover: null, cam: new T.OrthographicCamera(-MW / 2, MW / 2, MW / 2, -MW / 2, 1, 900), rt: new T.WebGLRenderTarget(280, 280, { type: T.HalfFloatType }) }; // half floats: in 8 bits the dark tones of the night came out in bands
MAP.cam.position.set(0, 400, 0); MAP.cam.up.set(0, 0, -1); MAP.cam.lookAt(0, 0, 0);
// travelling from the map: the scout's pigeon dives, takes you by the shoulders, flies you over the roofs and lets go
TP = { focus: new T.Vector3(), dk: 0, dp: 0 };
$("#map").onclick = (e) => { if (e.target.id === "map") toggleMap(); };
mapc.onmousemove = (e) => { const pl = placeAt(e); if (pl !== MAP.hover) { MAP.hover = pl; drawMap(); } mapSay(pl); };
mapc.onclick = (e) => {
  const best = placeAt(e);
  if (!birdFound() || !birdGoes(best)) { mapSay(best, true); return snd("metalLatch", null, 0.5, 0.7); }
  if (S.st) leaveSt(); unfollow(); teleport(best[1]); toggleMap();
};
}
