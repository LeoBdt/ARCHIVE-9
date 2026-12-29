import { REDUCED, T, V } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { HASH, S, cam, hv, scene } from "../engine/three-setup.js";
import { groundAt } from "../world/land.js";
import { secretNear } from "../world/surroundings.js";
import { after, movers, player, visitors } from "../actors/people.js";
import { mapOpen } from "../camera/views.js";
import { CHOICES, OPT } from "../ui/options.js";
import { CINE } from "../ui/announce-queue.js";
import { bookOpen } from "../world/places.js";
import { EMO_WALK, EMW, eEase, emoPlay } from "./emotes.js";
import { premFlash, premShake, premTick, set_premFlash, set_premShake, set_premTick } from "./premium.js";
import { ZM, zmCine, zmIn } from "./zone.js";
import { MAP_UP } from "./map.js";
import { SIT, seatNear } from "../actors/seats.js";
import { CAM } from "../camera/camera.js";

/* ---------- a zone emote's camera: it frames the whole show, wherever it is cast; the others get a key to watch it ---------- */
// The walk's camera looks down at you from 27 m and stops at walls: between two houses it sees nothing of a show 100 m up. So while a zone show runs its
// author's camera leaves the walk's place for a frame worked out from the show's REAL volume (`vol(s)` of each emote: its middle, how wide, from the lowest
// ground to its highest spark): it keeps the heading you had, looks down by the emote's own angle (more if the mountains are in the way), and backs off
// until every corner of the volume is in the picture (zcFrame). It never stands in the ground nor behind a ridge that hides the show's middle.
// The walk's camera is never touched: 86-camera.js still places it at every frame, and this one is blended over it (ZCAM.k, 0 to 1 in ZC_IN seconds),
// so giving it back is letting k go to 0. A drag, the mouse wheel or a move key: the camera is yours at once. Not with « reduce motion »;
// option « Lever la caméra pendant une émote de zone ».
// The others: whoever stands in the region of someone else's zone show, or anywhere for a map show, gets a key in the bottom line (R, « regarder »):
// the same frame for a zone show, the wide shot for a map show (zmCine), until it ends or until he moves or drags.
// #emocam with a zone emote: body[data-emocam] = { id, k, at (the camera), seen (the share of the volume's corners in the picture), pitch (degrees down) }.
// #emocam=off: the option off. #emoby=ID,dx,dz: the fake player Zoé is put dx,dz from you and casts ID. #emowatch: the watch key pressed for you 1.5 s in.
export const ZC_IN = 1.2; // s: up there when the first shell bursts, the veils rise, the first star falls (ZM_T: v1 1.2, rise 1, first 1)
const ZC_MARGIN = 0.9; // of the picture's half: the volume's corners stay a twentieth of the picture inside its edges
const ZC_LAND = 200; // m from the kingdom's middle: inside the mountains' rim (their crest is 215 m out)
const ZC_FAR = 1100; // m: the dome's far side from the land's edge (760 + 200), and a margin
const ZC_CLEAR = 6; // m over the ground under it, and over any ground between it and the show's middle
export let ZCAM;
let ZC_D;
let ZC_R;
let ZC_U;
let ZC_C;
let ZC_P;
let ZC_M;
// the frame: from the volume's 24 corners (12 around, low and high) and where you stand, the nearest place along the view's own line from which all are in the picture
function zcFrame(s) {
  const v = s.d.vol(s), Z = ZCAM, P = (Z.pts = []), tv = Math.tan((cam.fov * Math.PI) / 360) * ZC_MARGIN, th = tv * cam.aspect;
  for (let j = 0; j < 12; j++) { const a = (j / 12) * 6.2832; P.push(v.x + Math.cos(a) * v.r, v.y0, v.z + Math.sin(a) * v.r, v.x + Math.cos(a) * v.r, v.y1, v.z + Math.sin(a) * v.r); }
  const n = P.length; P.push(player.position.x, player.position.y, player.position.z);
  cam.getWorldDirection(ZC_D); const h = Math.hypot(ZC_D.x, ZC_D.z) || 1, fx = ZC_D.x / h, fz = ZC_D.z / h; ZC_C.set(v.x, (v.y0 + v.y1) / 2, v.z);
  // the flattest look first, and at each angle your own heading before the others (a sixth of a turn at a time). The camera stays over the land, inside the
  // mountains (ZC_LAND): from behind them the picture is their back and the haze. So a show as wide as a region is seen from high up, over its darkened ground
  search: for (let pitch = v.pitch; ; pitch += 0.1) for (const turn of [0, 1, -1, 2, -2, 3]) {
    const a = turn * 1.0472, hx = fx * Math.cos(a) - fz * Math.sin(a), hz = fx * Math.sin(a) + fz * Math.cos(a);
    ZC_D.set(hx * Math.cos(pitch), -Math.sin(pitch), hz * Math.cos(pitch)); ZC_R.set(-hz, 0, hx); ZC_U.crossVectors(ZC_R, ZC_D); let D = 0;
    for (let j = 0; j < P.length; j += 3) { ZC_P.set(P[j], P[j + 1], P[j + 2]).sub(ZC_C); const qz = ZC_P.dot(ZC_D); D = Math.max(D, Math.abs(ZC_P.dot(ZC_R)) / th - qz, Math.abs(ZC_P.dot(ZC_U)) / tv - qz); }
    Z.pos.copy(ZC_C).addScaledVector(ZC_D, -D); let ok = Z.pos.y > groundAt(Z.pos.x, Z.pos.z) + ZC_CLEAR && Math.hypot(Z.pos.x, Z.pos.z) < ZC_LAND;
    for (const u of [0.25, 0.5, 0.75]) { ZC_P.copy(Z.pos).lerp(ZC_C, u); if (groundAt(ZC_P.x, ZC_P.z) + ZC_CLEAR > ZC_P.y) ok = false; }
    if (ok || pitch > 1.35) { Z.pitch = pitch; Z.D = D; break search; } // 1.35: nearly from straight above
  }
  Z.q.setFromRotationMatrix(ZC_M.lookAt(Z.pos, ZC_P.copy(Z.pos).add(ZC_D), MAP_UP)); P.length = n; // you were only there to be kept in the picture
}
// the share of the volume's corners in the picture now
export function zcSeen() { const P = ZCAM.pts; let n = 0; for (let j = 0; j < P.length; j += 3) { ZC_P.set(P[j], P[j + 1], P[j + 2]).project(cam); if (Math.abs(ZC_P.x) <= 1 && Math.abs(ZC_P.y) <= 1 && ZC_P.z < 1) n++; } return P.length ? n / (P.length / 3) : 0; }
const zcFree = () => !REDUCED && !S.st && !S.tp && !S.follow && !S.intro && !S.room && !CINE.cur && CAM.pitch0 == null;
function zcTick(dt) {
  const Z = ZCAM, own = zwOwn(), mine = own && !own.d.map ? own : null;
  if (Z.watch && (!ZM.shows.has(Z.watch) || Z.watch.t > Z.watch.d.span - 1)) Z.watch = null; if (Z.offer && !ZM.shows.has(Z.offer)) Z.offer = null;
  const s = Z.watch ?? mine;
  if (s && Z.s !== s) { Z.s = s; Z.to = 0; if ((s === Z.watch || (OPT.zoneCam && !s.freed)) && zcFree()) { zcFrame(s); Z.to = 1; Z.yaw = S.yaw; Z.sp = S.pitch; Z.sd = S.dist; } }
  if (!s) { Z.s = null; Z.to = 0; }
  if (Z.to) {
    // your hand (a drag, the wheel), a step, a jump, a bench, a panel, another view, the show's last second: it goes back, and the show goes on.
    // It does not come up again by itself (freed): R does it
    if (S.yaw !== Z.yaw || S.pitch !== Z.sp || S.dist !== Z.sd || !zcFree() || s.t > s.d.span - 1 || SIT.q || mapOpen() || bookOpen() || EMO_WALK.some((k) => S.keys.has(k))) { Z.to = 0; s.freed = true; if (s === Z.watch) Z.watch = null; }
  }
  if (!zcFree()) Z.k = 0; else Z.k = Math.max(0, Math.min(1, Z.k + (Z.to ? dt : -dt) / ZC_IN));
  if (Z.k > 0) { const k = eEase(Z.k); cam.position.lerp(Z.pos, k); cam.quaternion.slerp(Z.q, k); cam.updateMatrixWorld(); }
  // from the land's far side the sky's dome (760 m around the kingdom's middle) is up to 960 m away: the view reaches that far while the frame holds
  const far = Z.k > 0 ? ZC_FAR : Z.far0; if (cam.far !== far) { cam.far = far; cam.updateProjectionMatrix(); }
  if (Z.log && Z.s) document.body.dataset.emocam = JSON.stringify({ id: Z.s.d.id, k: +Z.k.toFixed(2), at: cam.position.toArray().map((x) => Math.round(x)), seen: +zcSeen().toFixed(2), pitch: Math.round((Z.pitch * 180) / Math.PI), watch: !!Z.watch });
}
let _premTick5;

/* --- the others: a key to watch someone else's show --- */
// called when a show starts (zmStart): offered to you if it is not yours, and, for a zone show, if you stand outdoors in its region
export function zwCast(s) { if (s.by === player) return; if (s.d.map || (zmIn(s, player) && !S.room)) ZCAM.offer = s; }
// (your own show first: the camera taken back, R frames it again, as often as you like, while it lasts; a map show once its wide shot has been seen)
const zwOwn = () => { for (const s of ZM.shows) if (s.by === player && (s.d.map || s.d.vol)) return s; return null; };
const zwCan = () => {
  if (!zcFree() || EMW.open || GATEKEEP.on || SIT.q || mapOpen() || bookOpen()) return null; const own = zwOwn(), ok = (s) => s && ZM.shows.has(s) && s.t < s.d.span - 2.5 && ZCAM.watch !== s && !s.cine;
  if (ok(own) && (own.d.map ? own.cined : !(ZCAM.to && ZCAM.s === own))) return own; const s = ZCAM.offer; return ok(s) && !EMW.on.has(player) ? s : null;
};
// (pressed on the walk: you stop to watch; the move key still down counts again once let go)
const ZW_DOWN = new Set();
function zwWatch() { const s = zwCan(); if (!s) return false; for (const k of EMO_WALK) if (S.keys.delete(k)) ZW_DOWN.add(k); if (s.d.map) return zmCine(s, s.d.span - 1.5); ZCAM.watch = s; ZCAM.s = null; return true; }
export const zwLine = () => { const s = zwCan(); if (s?.by === player) return S.near || seatNear() || secretNear() ? null /* (what is right here first; R works all the same) */ : `<kbd>R</kbd> revoir ${s.d.name}`; return s ? `<kbd>R</kbd> regarder ${s.d.name} de ${s.by.userData.name ?? "quelqu'un"}` : ZCAM.to ? "<kbd>Glisser</kbd> ou <kbd>ZQSD</kbd> reprendre la caméra" : null; };

export function init() {
 // m over the ground under it, and over any ground between it and the show's middle
ZCAM = { s: null, k: 0, to: 0, pos: new T.Vector3(), q: new T.Quaternion(), pts: [], pitch: 0, yaw: 0, sp: 0, sd: 0, watch: null, offer: null, far0: cam.far, log: HASH.includes("emocam") };
OPT.zoneCam ??= true; if (hv("emocam") === "off") OPT.zoneCam = false; OPT.emoFlash ??= true;
CHOICES.push(["Lever la caméra pendant une émote de zone", "zoneCam", [[true, "Oui"], [false, "Non"]]]);
CHOICES.push(["Flashs et secousses des émotes", "emoFlash", [[true, "Oui"], [false, "Non"]]]);
// the screen's accents obey the option (the premium page's own, 85-emotes2-premium.js)
{ const f = premFlash, sh = premShake; set_premFlash((e, v, tint) => { if (OPT.emoFlash) f(e, v, tint); }); set_premShake((e, v) => { if (OPT.emoFlash) sh(e, v); }); }
ZC_D = new T.Vector3();
ZC_R = new T.Vector3();
ZC_U = new T.Vector3();
ZC_C = new T.Vector3();
ZC_P = new T.Vector3();
ZC_M = new T.Matrix4();
// from up there the day's haze would whiten the whole land (the fog is set for a walk: 150 to 560 m). For the time of each picture taken from the frame it
// is pushed back by as much as the camera stands off; nothing is kept: it is put back as soon as the picture is drawn
{ let n0 = 0, f0 = 0, on = false; const b = scene.onBeforeRender, a = scene.onAfterRender;
  scene.onBeforeRender = function (...x) { b.apply(this, x); if (ZCAM.k > 0 && scene.fog) { on = true; n0 = scene.fog.near; f0 = scene.fog.far; const k = eEase(ZCAM.k) * (ZCAM.D ?? 0); scene.fog.near = n0 + k; scene.fog.far = f0 + k * 2; } };
  scene.onAfterRender = function (...x) { if (on) { on = false; scene.fog.near = n0; scene.fog.far = f0; } a.apply(this, x); }; }
_premTick5 = premTick;
set_premTick((dt) => { _premTick5(dt); zcTick(dt); });
addEventListener("keydown", (e) => { if (e.repeat && ZW_DOWN.has(e.key.toLowerCase())) e.stopImmediatePropagation(); else ZW_DOWN.delete(e.key.toLowerCase()); }, true);
addEventListener("keyup", (e) => ZW_DOWN.delete(e.key.toLowerCase()), true);
addEventListener("keydown", (e) => { if (e.key.toLowerCase() !== "r" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "")) return; zwWatch(); });
// test hooks
after(0.5, () => {
  const by = hv("emoby"); if (!by) return; const [id, dx = 8, dz = 0] = by.split(","), v = visitors[0], at = player.position.clone().add(V(+dx, 0, +dz)); at.y = groundAt(at.x, at.z);
  v.position.copy(at); for (const m of movers) if (m.o === v && m.curve) { m.curve = new T.CatmullRomCurve3([at, m.curve.getPointAt(1)]); m.len = m.curve.getLength(); m.s = 0; }
  document.body.dataset.emoby = emoPlay(v, id, { sure: true }) ? `${v.userData.name} ${id}` : "refusé";
  if (HASH.includes("emowatch")) after(1.5, () => { document.body.dataset.emowatch = `${zwLine()} → ${zwWatch()}`; });
});
}
