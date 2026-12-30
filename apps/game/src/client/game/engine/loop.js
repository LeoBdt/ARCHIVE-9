import { SEW } from "../world/sewers-hook.js";
import { $, DBG, REDUCED, T, DEVTOOLS, V, pick } from "./boot.js";
import { UI2 } from "../ui2/state.js";
import { loadPaint, loadStep } from "../ui/loading-screen.js";
import { LOAD2 } from "../ui/loading2/switch.js";
import { OUT } from "../data/server-data.js";
import { HASH, R, S, SUN_DIR, UNIT, VIGNETTE, add, cam, dyn, ghost, hv, mesh, nearSolids, scene, simT, solids, sun, set_simT } from "./three-setup.js";
import { lavTickBees } from "../world/lavender.js";
import { placeLabels } from "./labels.js";
import { SFX, ear, earR, snd } from "../sound/sound.js";
import { RIM, groundAt, sludge, water } from "../world/land.js";
import { keyLineHtml } from "../ui/info-sheet.js";
import { units } from "../actors/units.js";
import { flamesTick } from "../world/flames.js";
import { buildings, flags, orbs, outdoor, riders, smokers, stations } from "../world/buildings.js";
import { EXT, PASS_EVERY, atelier, drawGauges, gaugeAt, keep, pass, printery, signLb, signs, spells, treasury, tri, set_gaugeAt } from "../world/castle.js";
import { engineTick } from "../world/engine-room.js";
import { FALL, boat, critters, sails } from "../world/surroundings.js";
import { fallsTick } from "../world/waterfall.js";
import { shopWorldTick } from "../shop/shop-building.js";
import { bodies, movers, player, stride, timers, visitors } from "../actors/people.js";
import { events, newMessage, runPass, sparks, stepMovers } from "../data/flows.js";
import { MOTES, clouds, lightRooms, moteBase, motes, roomLights, skyTick } from "../world/sky.js";
import { FOLLOW, FOV, crumb, drawPanel, enterRoom, enterSt, follow, followTick, mapOpen, mates, setCap, stView, unfollow } from "../camera/views.js";
import { toggleOpts } from "../ui/options.js";
import { ambTick, earAt } from "../sound/audio.js";
import { arrive, toggleBook, zoneTick } from "../world/places.js";
import { PLACES, TP, drawMap, teleport, toggleMap, tpTick } from "../ui/map.js";
import { MAP3 } from "../ui/map-relief.js";
import { emoLine, emoTick } from "../emotes/emotes.js";
import { PH, floorAt, high, hitsBody, moveP, stepSnd, surfaceAt } from "../actors/physics.js";
import { seatLine, seatTick } from "../actors/seats.js";
import { CAM, camFloor, camFoot, camFootEase, camRegime, camSolve, camWalk, camWish, ghostTick, occInit } from "../camera/camera.js";
import { FOND, fondTick } from "../ui/wardrobe-backdrop.js";
import { FOV_IN, camGlideFree, camStation } from "../camera/camera-rooms.js";
import { ARRIVE, arrivalCam, arrivalSetup, arrivalTick, loadDone } from "../camera/arrival.js";
import { deployTick } from "../world/deployment.js";
import { camGliding, roomFollow } from "../camera/glide.js";
import { doorFor } from "../world/doors.js";
import { shopCam, shopLine, shopTick } from "../shop/shop.js";
import { lifeStart } from "../world/town-life.js";
import { petKeyNew, petLine } from "../shop/pets-panel.js";
import { NET } from "../net/others.js";
import { camGlide } from "../camera/glide-sweep.js";
import { ONB } from "../onboarding/switch.js";
import { ENTRY } from "../entry/switch.js";
import { html, put, update } from "../../ui/html.ts";
import { LOOK } from "../look/hook.js";

/* ---------- loop ---------- */
// The browser's own time for a frame, the same distance apart at each picture. When its code starts varies by a whole frame on a busy machine:
// timed by that, an even walk is drawn uneven
class FrameClock { was = performance.now(); getDelta(now = performance.now()) { const d = Math.max(0, now - this.was) / 1000; this.was = Math.max(this.was, now); return d; } }
export let clk;
export let msgAcc = 0, evAcc = 6, lineHtml = null;
export let camTarget;
let wantPos;
export let wantLook;
export let curLook;
export let base;
export const puffs = new Set();
let puffMat;
export function puff(p, color = null, s = 0.8) { const m = new T.Mesh(UNIT, puffMat.clone()); if (color) m.material.color.set(color); m.scale.setScalar(s); m.position.copy(p); add(m); puffs.add(m); }
// orb glow of AGENTS towers livelier than usual
export let orbMeshes; // the houses' own life: sites, new names, shutters (89-town-life.js)
export function setLine(text) {
  // it always ends with the key that shows what can be clicked
  const line = S.tp || S.intro ? text : html`${text}${text ? " " : ""}<kbd>Alt</kbd> ce qui se clique`;
  if (String(line) === lineHtml) return; lineHtml = String(line); const el = $("#line"), h = keyLineHtml(line); el.style.display = h ? "flex" : "none"; put(el, h); // one pastille a key (29-fiche.js)
}
export function frame(now = performance.now()) {
  if (frame.hold) { frame.held = true; return; } // the entry is up, on black: the world waits (87-garde-3-jeu.js starts it again)
  // the entry is up over the pass: a picture every frame.slow ms (87-garde-4-fond.js)
  if (frame.slow) { const n = performance.now(); if (n - (frame.last ?? 0) < frame.slow) return void requestAnimationFrame(frame); frame.last = n; }
  const dt = Math.min(0.1, clk.getDelta(now)); set_simT(simT + (dt));
  for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= simT) { const t = timers.splice(i, 1)[0]; t.fn(); }
  // live: a message every ~1.4 s, an event every ~9 s, a pass when it is due
  if ((msgAcc -= dt) <= 0) { msgAcc = 0.6 + Math.random() * 1.6; newMessage(); }
  if ((evAcc -= dt) <= 0) { evAcc = 6 + Math.random() * 8; events(); }
  if (!pass.step && simT >= pass.next) runPass();
  stepMovers(dt);
  // player (frozen while you look at a « poste »)
  const k = S.keys, wet = surfaceAt(player.position) === "water", run = (k.has("shift") ? 15 : 8) * (wet ? 0.55 : 1);
  let moving = false;
  const f = (k.has("z") || k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
  const sd0 = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("q") || k.has("a") || k.has("arrowleft") ? 1 : 0), sd = sd0;
  if (S.tp) tpTick(dt);
  else if (S.intro) arrivalTick(dt);
  else if (!S.st && !mapOpen() && !NET.frozen && !seatTick(f || sd || k.has(" "))) {
    const yaw = camWalk(f || sd, f * 3 + sd, dt), before = player.position.clone();
    if (f || sd) {
      unfollow(); S.moved = true;
      const dx = -Math.sin(yaw) * f + Math.cos(yaw) * sd, dz = -Math.cos(yaw) * f - Math.sin(yaw) * sd, l = Math.hypot(dx, dz);
      moveP((dx / l) * run * dt, (dz / l) * run * dt); player.rotation.y = Math.atan2(dx, dz); moving = true;
    }
    if (k.has(" ") && PH.ground) { PH.vy = 9; PH.ground = false; }
    // a step is judged from where your feet were before gravity pulled this frame: slow frames climb the same steps as fast ones
    const y0 = player.position.y; PH.vy -= 26 * dt; player.position.y += PH.vy * dt;
    const fl = floorAt(player.position.x, player.position.z, PH.ground ? y0 : player.position.y);
    if (player.position.y <= fl) { player.position.y = fl; if (PH.vy < -6) stepSnd(player.position, null, 0.4, 0.8); PH.vy = 0; PH.ground = true; } else if (player.position.y > fl + 0.05) PH.ground = false;
    S.ph = (S.ph ?? 0) + dt * (moving ? 6 + run * 0.55 : 0);
    if (PH.ground) stride(player, S.ph, moving ? 1 : 0); else { const L = player.userData.limbs; L[0].rotation.x = 0.6; L[1].rotation.x = -0.3; L[2].rotation.x = L[3].rotation.x = -2.4; }
    { const r = Math.hypot(player.position.x, player.position.z); if (r > RIM) { player.position.x *= RIM / r; player.position.z *= RIM / r; } }
    { const foot = Math.floor(S.ph / Math.PI); if (moving && PH.ground && foot !== PH.foot && before.distanceTo(player.position) > 0.001) { stepSnd(player.position, null, 0.2); if (wet && !REDUCED) puff(player.position.clone().setY(SEW.live && player.position.y < -14 ? -14.35 : groundAt(player.position.x, player.position.z) < -2 ? -2.4 : -0.5), "#9fd0f0", 0.3); } PH.foot = foot; }
    for (const v of visitors) { const u = v.userData; u.last ??= v.position.clone(); if ((u.walked = (u.walked ?? 0) + u.last.distanceTo(v.position)) > 1.7) { u.walked = 0; stepSnd(v.position, v.position, 0.3); } u.last.copy(v.position); }
  }
  NET.tick?.(dt, now); // the other players: where they are, and where you are for them (net/others.js)
  // a followed thing that reached its end keeps the camera where it ended, with its last word on the panel, until you leave
  followTick(dt);
  if (S.follow?.parent) setCap(S.follow.userData.cap?.() ?? "");
  // which room: where you are (or where the thing you follow is). The camera is in it with you (86-camera.js)
  const tgt = S.follow ? FOLLOW.pos : player.position;
  const inside = S.tp ? null : buildings.find((b) => !b.closed && tgt.x > b.x0 && tgt.x < b.x0 + b.w && tgt.z > b.z0 && tgt.z < b.z0 + b.d) ?? null;
  if (inside !== S.room) {
    S.room = inside; crumb();
  }
  S.sign = null; if (!S.room) { let bd = 26; for (const b of buildings) { const d = Math.hypot(b.door.x - player.position.x, b.door.z - player.position.z); if (d < bd) { bd = d; S.sign = b; } } if (S.sign) { signLb.pos.copy(S.sign.door).setY(Math.min(S.sign.h, 7) + 1.2); update(signLb.el, html`<b>${S.sign.name}</b><span>${S.sign.role()}</span>`); } }
  S.near = S.room ? null : buildings.find((b) => !b.closed && Math.hypot(b.door.x - player.position.x, b.door.z - player.position.z) < 4.5) ?? null;
  // camera: a « poste » up close, or around you; in a room it stays in the room (never inside a wall)
  S.tr = Math.max(0, (S.tr ?? 0) - dt);
  if (S.st) {
    const st = S.st;
    if (st.view === "scope") {
      // a spyglass: you stay at its eye, look around inside its cone and zoom; nothing else moves
      wantPos.copy(st.eye); wantLook.set(st.eye.x + Math.sin(S.sy) * Math.cos(S.sp) * 100, st.eye.y + Math.sin(S.sp) * 100, st.eye.z + Math.cos(S.sy) * Math.cos(S.sp) * 100);
    } else {
      // a « poste »: you turn around what it holds, zoom, and slide sideways with the keys; the camera stays in its room
      if (f || sd) { S.so.x += (-Math.sin(S.sy) * f + Math.cos(S.sy) * sd) * dt * 5; S.so.z += (-Math.cos(S.sy) * f - Math.sin(S.sy) * sd) * dt * 5; S.so.clampLength(0, Math.max(5, S.sd0)); }
      wantLook.copy(S.sc).add(S.so);
      wantPos.set(wantLook.x + Math.sin(S.sy) * Math.cos(S.sp) * S.sd, Math.max(st.b?.cam?.under ? -1e9 : 0.5, wantLook.y + Math.sin(S.sp) * S.sd), wantLook.z + Math.cos(S.sy) * Math.cos(S.sp) * S.sd);
      if (st.b) camStation(st.b, wantLook, wantPos);
    }
    base.copy(st.look);
  } else {
    // one camera everywhere: it turns around you and glides (86-camera.js says what it gives way to). It looks at the floor you stand on: a jump does not move it
    if (S.tp) camTarget.lerp(TP.focus, 1 - Math.exp(-dt * 10));
    else { const foot = camFootEase(camFoot(tgt, !!S.follow || PH.ground), dt) + 1.5, kx = 1 - Math.exp(-dt * (S.tr > 0 ? 6 : 12)); camTarget.x += (tgt.x - camTarget.x) * kx; camTarget.z += (tgt.z - camTarget.z) * kx; camTarget.y += (foot - camTarget.y) * (1 - Math.exp(-dt * (CAM.soft || CAM.b || CAM.vol ? 8 : 14))); }
    base.copy(S.room ? S.room.mid : camTarget); wantLook.copy(camTarget);
    {
    camRegime(tgt); roomFollow(dt); const ease = 1 - Math.exp(-dt * 14), want = camWish();
    S.cy += (S.yaw - S.cy) * ease; S.cp += (S.pitch - S.cp) * ease; S.cd += (want - S.cd) * (1 - Math.exp(-dt * 6));
    const cp = S.tp ? Math.min(1.42, Math.max(0.12, S.cp + TP.dp)) : S.cp, cd = S.tp ? Math.max(6, S.cd + TP.dk) : S.cd;
    // the one place that says where it stands: camSolve
    const [ray, cd2] = camSolve(camTarget, S.cy, cp, cd, dt); S.ray = ray;
    wantPos.set(CAM.at.x + ray[0] * cd2, CAM.at.y + ray[1] * cd2, CAM.at.z + ray[2] * cd2); if (!CAM.b && !CAM.pass) wantPos.y = Math.max(wantPos.y, camFloor(wantPos.x, wantPos.z));
    }
  }
  if (S.intro) arrivalCam(wantPos, wantLook);
  camGlide(wantPos, wantLook, dt);
  ONB.cam?.(wantPos, wantLook, dt); // onboarding/
  ENTRY.cam?.(wantPos, wantLook, dt); // entry/hello.js
  shopCam(wantPos, wantLook, dt); // a section of the shop looked at (89-shop.js)
  // (a « poste » opened by the address, #st #ost #gr: the camera is there at once. Eased, a capture drawn a few frames after loading showed it on
  // its way: the register's lectern from above its paved floor, the camera at 56, 20, 2 for #ost=14)
  const kk = S.st && S.stCut > 0 ? (S.stCut--, 1) : S.st ? 1 - Math.exp(-dt * 7) : S.tr > 0 ? 1 - Math.exp(-dt * 8) : 1;

  // with the roofs on a glide that would cross a wall or a roof is a cut (87-rooms.js)
  if (kk < 1 && !S.intro && !camGlideFree(cam.position, wantPos)) { cam.position.copy(wantPos); curLook.copy(wantLook); }
  // gliding to a « poste » or back: the camera rises fast and comes down late, so it passes over the low walls, not through them
  if (S.tr > 0 && kk < 1) { const p = cam.position, ky = 1 - Math.exp(-dt * (wantPos.y < p.y ? 3.5 : 13)); p.x += (wantPos.x - p.x) * kk; p.z += (wantPos.z - p.z) * kk; p.y += (wantPos.y - p.y) * ky; }
  else cam.position.lerp(wantPos, kk);
  curLook.lerp(wantLook, kk); cam.lookAt(curLook);
  { const to = S.tp?.fov ?? (S.st ? S.fov : CAM.b || CAM.out ? FOV_IN : FOV); if (Math.abs(cam.fov - to) > 0.01) { cam.fov += (to - cam.fov) * (1 - Math.exp(-dt * 10)); cam.updateProjectionMatrix(); } }
  cam.updateMatrixWorld();
  ghostTick();
  // doors open for whoever comes close
  shopWorldTick(dt); shopTick(dt); // 46-zz-shop.js, 89-shop.js
  for (const b of buildings) {
    const L = b.leaf; if (!L) continue;
    const nearDoor = (p) => Math.abs(p.x - b.door.x) + Math.abs(p.z - b.door.z) < 5.5; // (the camera's own way through: wide)
    const who = doorFor(b, L, dt);
    // (and it stays open while the camera stands in its swing, inside: a leaf never sweeps through it)
    // (and while the camera has still to follow you through it, either way: a leaf shut behind you would cost it its glide)
    const open = !!who || (L.open && (CAM.b === b) !== (S.room === b) && nearDoor(player.position)) || (L.open && CAM.b === b && (nearDoor(cam.position) || camGliding() /* (nor shuts before a camera on its way in, 88-follow-glide.js) */));
    // it swings away from whoever comes: inwards before someone outside, outwards before someone inside. Chosen as it starts, kept until it is shut
    if (open && L.k < 0.05) L.way = (who.x - L.mid.x) * b.out.x + (who.z - L.mid.z) * b.out.z > 0 ? -1 : 1;
    if (open !== L.open) { L.open = open; L.at.thru = true; snd(open ? SFX.open : SFX.close, L.at, 0.7); }
    L.k += ((open ? 1 : 0) - L.k) * (1 - Math.exp(-dt * (open ? 9 : 5))); L.g.rotation.y = L.rot + L.sgn * L.way * 1.45 * L.k;
    // a letter comes: the flap swings away from it, then falls back
    let mail = 0; if (L.k < 0.3) for (const m of movers) { const p = m.o.position; if (m.curve && m.o.userData.kind && Math.abs(p.x - L.mid.x) + Math.abs(p.z - L.mid.z) < 2.6) { mail = (p.x - L.mid.x) * L.nx + (p.z - L.mid.z) * L.nz > 0 ? 1 : -1; break; } }
    if (mail && !L.mail) { L.ms = mail; snd("bookFlip2", L.at, 0.3, 1.4); } L.mail = !!mail;
    L.fk += ((mail ? 1 : 0) - L.fk) * (1 - Math.exp(-dt * (mail ? 26 : 6))); L.flap.rotation.x = L.ms * 1.35 * L.fk;
    { const a = L.rot + (L.k > 0.3 ? L.sgn * L.way * 1.45 : 0), x1 = L.hx + Math.cos(a) * L.DW, z1 = L.hz - Math.sin(a) * L.DW; L.q[0] = Math.min(L.hx, x1) - 0.1; L.q[3] = Math.max(L.hx, x1) + 0.1; L.q[2] = Math.min(L.hz, z1) - 0.1; L.q[5] = Math.max(L.hz, z1) + 0.1; }
  }
  for (const [o, q] of bodies) { const p = o.position; q[0] = p.x - 0.4; q[1] = p.y; q[2] = p.z - 0.4; q[3] = p.x + 0.4; q[4] = p.y + 1.9; q[5] = p.z + 0.4; }
  if (S.room === tri && !REDUCED) { const s = simT - (tri.stampAt ?? -9) - 0.12; if (s > 0 && s < 0.16) cam.position.y += Math.sin(s * 80) * 0.05; }
  ear.copy(S.st ? (S.st.view === "scope" ? wantPos : wantLook) : earAt()); earR.setFromMatrixColumn(cam.matrixWorld, 0);
  // the sun follows you, so shadows stay sharp where you look
  base.set(Math.round(base.x), 0, Math.round(base.z)); sun.position.copy(base).add(SUN_DIR); sun.target.position.copy(base);
  skyTick(dt);
  // one line at the bottom: what you follow, or what you can do right here
  setLine(S.tp ? "" : shopLine() ? shopLine() : emoLine() ? emoLine() : S.follow ? html`${S.follow.userData.tr ? "" : html`<span>${S.cap ?? ""}</span>`}<kbd>Glisser</kbd> tourner <kbd>Molette</kbd> zoomer <kbd>Échap</kbd> revenir à moi` : S.st?.view === "scope" ? html`<kbd>Glisser</kbd> regarder <kbd>Molette</kbd> zoomer <kbd>Échap</kbd> revenir` : S.st ? html`<kbd>Glisser</kbd> tourner <kbd>Molette</kbd> zoomer <kbd>ZQSD</kbd> glisser${S.st.b && mates(S.st).length > 1 ? html` <kbd>Tab</kbd> poste suivant` : ""} <kbd>Échap</kbd> revenir` : seatLine() ? seatLine() : S.room ? html`<span class=k>${S.room.name}</span>${S.room.kind === "salon" ? ` : ${S.room.role()}` : ""} <kbd>Clic</kbd> un losange rouge <kbd>B</kbd> émotes${petLine()} <kbd>Échap</kbd> sortir` : S.near ? html`<kbd>E</kbd> entrer : ${S.near.name}` : !S.moved ? html`<kbd>ZQSD</kbd> marcher <kbd>Glisser</kbd> tourner <kbd>Clic</kbd> suivre ce qui bouge <kbd>M</kbd> la carte <kbd>B</kbd> émotes${petLine()}` : petKeyNew() ? petLine() : "");
  // little life
  const anim = !REDUCED;
  for (const u of units) { const d = u.userData, busy = simT - (d.busyAt ?? -9) < 1.6; d.body.position.y = anim ? Math.sin(simT * (busy ? 9 : 2) + d.ph) * d.px * (busy ? 1.2 : 0.7) : 0; d.eyes.visible = !anim || Math.sin(simT * 1.3 + d.ph * 3) > -0.96; }
  if (anim) {
    const rd = simT - (keep.readAt ?? -9); keep.a9.userData.eyes.visible = rd < 2 ? Math.sin(simT * 22) > -0.3 : keep.a9.userData.eyes.visible; keep.a9.scale.setScalar(1 + (rd < 0.4 ? Math.sin((rd / 0.4) * Math.PI) * 0.04 : 0));
    keep.eye.visible = Math.sin(simT * 1.3) > -0.97;
    { const st = simT - (tri.stampAt ?? -9), up = 2.3, dn = tri.stampDn ?? 1.44, u = (st - 0.24) / 0.36; tri.stamp.position.y = st < 0 || st > 0.6 ? up : st < 0.12 ? up - (up - dn) * (st / 0.12) ** 2 : st < 0.24 ? dn : dn + (up - dn) * u * u * (3 - 2 * u); }
    { const st = simT - (printery.pressAt ?? -9); printery.platen.position.y = st < 1.2 ? 2.1 - 0.95 * Math.sin((st / 1.2) * Math.PI) : 2.1; }
    signs.forEach((s, i) => (s.rotation.x = Math.sin(simT * 1.6 + i * 1.3) * 0.07));
    EXT.spin += dt * (0.5 + 5 * Math.max(0, 1 - (simT - (treasury.paidAt ?? -9)) / 1.5)); EXT.cogM.rotation.z = EXT.spin;
    if (pass.step) EXT.spinA += dt * 2.2; EXT.cogA.rotation.z = EXT.spinA;
    EXT.lamps.forEach((g, i) => { const u = g.userData, last = u.k === tri.lastOut, f = last ? Math.max(0, 1 - (simT - tri.outAt) / 0.9) : 0; u.core.scale.set(0.46, 0.56, 0.46).multiplyScalar(1 + 0.7 * f); u.core.material.color.set(OUT[u.k].col).multiplyScalar(last ? 1 : 0.3); g.rotation.x = Math.sin(simT * 1.5 + i) * 0.05; });
    EXT.hand.rotation.x = -(pass.step ? simT * 6 : (1 - Math.max(0, pass.next - simT) / PASS_EVERY) * Math.PI * 2);
    EXT.sheets.forEach((s, i) => (s.rotation.x = Math.sin(simT * 1.8 + i) * 0.16));
    EXT.shards.forEach((m, i) => { const a = simT * 0.9 + i * 2.094; m.position.set(-40 + Math.cos(a) * 1.6, EXT.orb.position.y + Math.sin(simT * 1.3 + i) * 0.3, 28 + Math.sin(a) * 1.6); m.rotation.y = a; });
    if (pass.step && Math.random() < dt * 5) puff(EXT.chimney);
    if (Math.random() < dt * (0.5 + 8 * Math.max(0, 1 - (simT - (treasury.paidAt ?? -9)) / 1.5)) ) puff(EXT.stack, "#e9e9ee", 0.9);
    EXT.orb.position.y = spells.h + spells.roofH + 1.4 + Math.sin(simT * 1.7) * 0.25; EXT.orb.rotation.y = simT * 1.2; EXT.orb.scale.setScalar(0.9 * (1 + 0.9 * Math.max(0, 1 - (simT - (spells.newAt ?? -9)) / 1.2)));
    if (pass.step && Math.random() < dt * 3) puff(V(-31, atelier.h + atelier.roofH, -4));
    treasury.wheel.rotation.x = simT * 0.8; spells.orb.position.y = 1.75 + Math.sin(simT * 2) * 0.12; spells.orb.rotation.y = simT;
    flamesTick();
    flags.forEach((f, i) => (f.rotation.y = Math.sin(simT * 2.2 + i) * 0.3));
    keep.moodFlags.forEach((m, i) => (m.rotation.z = Math.sin(simT * 1.4 + i) * 0.02));
    orbMeshes.forEach((m, i) => { m.rotation.y = simT * 0.8; if (m.userData.lively) m.position.y += Math.sin(simT * 2 + i) * 0.004; });
    if (Math.random() < dt * 2.5 * smokers.length) puff(pick(smokers));
    water.offset.set(simT * 0.02, simT * 0.012); sludge.offset.set(simT * 0.008, Math.sin(simT * 0.3) * 0.02);
    for (const c of critters) c.tick(dt);
    sails.rotation.z = simT * 0.5; lavTickBees(dt); fallsTick(dt, player.position.distanceToSquared(FALL) < 8100); boat.position.y = -0.6 + Math.sin(simT * 1.1) * 0.03; boat.rotation.z = Math.sin(simT * 0.8) * 0.03;
    if (!SEW.on && Math.random() < dt * 1.2) puff(V(67 + Math.random() * 14, -2.3, 23.5 + Math.random() * 9), "#9bb04a", 0.35);
    clouds.forEach((c) => { c.position.x += c.userData.v * dt; if (c.position.x > 340) c.position.x = -340; });
    const mp = motes.geometry.attributes.position;
    for (let i = 0; i < MOTES; i++) { const m = moteBase[i], x = m[0] + Math.sin(simT * 0.4 * m[4] + m[3]) * 3 + simT * 0.3 * m[4], z = m[2] + Math.cos(simT * 0.3 * m[4] + m[3] * 2) * 3; mp.setXYZ(i, base.x + ((((x - base.x) % 70) + 70) % 70) - 35, m[1] + Math.sin(simT * 0.7 + m[3]) * 0.6, base.z + ((((z - base.z) % 70) + 70) % 70) - 35); }
    mp.needsUpdate = true;
  }
  engineTick(dt); deployTick(dt); emoTick(dt); ONB.tick?.(dt);
  for (const p of puffs) { p.position.y += dt * 1.2; p.position.x += dt * 0.6; p.scale.multiplyScalar(1 + dt * 0.4); p.material.opacity -= dt * 0.22; if (p.material.opacity <= 0) { p.removeFromParent(); puffs.delete(p); } }
  for (const s of sparks) { s.userData.v.y -= 9 * dt; s.position.addScaledVector(s.userData.v, dt); if ((s.userData.life -= dt) <= 0) { s.removeFromParent(); sparks.delete(s); } }
  // the red diamonds: only in the room you are in (or outdoors, close by), never while you look at a « poste »
  for (const st of stations) { const m = st.marker; m.visible = !VIGNETTE && !S.follow && (st.on?.() ?? true) && (S.st ? st !== S.st && !!st.b && st.b === S.st.b : st.b ? st.b === S.room : !S.room && m.position.distanceTo(player.position) < 70); if (m.visible) { m.position.y = st.my + Math.sin(simT * 2.4 + st.my) * 0.12; m.rotation.y = simT * 1.5; } }
  UI2.markers?.(dt); // [ui2]
  if (simT - gaugeAt > 0.5) { set_gaugeAt(simT); drawGauges(); drawPanel(); lightRooms(); ambTick(); }
  if (!S.intro) zoneTick(dt);
  for (const l of roomLights) l.intensity += (l.userData.to - l.intensity) * (1 - Math.exp(-dt * 4));
  if (mapOpen() && Math.floor(simT * 2) !== Math.floor((simT - dt) * 2)) drawMap();
  { const d = new Date(); $("#clockt").textContent = d.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }); $("#clock").textContent = d.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long" }) + ", Paris"; }
  if (DBG) $("#clock").textContent = (DEVTOOLS.fault ?? "") + " " + document.title;
  if (DBG && !DEVTOOLS.fault) document.title = `cam ${cam.position.toArray().map((x) => x.toFixed(1))} p ${player.position.toArray().map((x) => x.toFixed(2))} room ${S.room?.name} st ${S.st?.name} n ${movers.size} solids ${solids.length} tris ${R.info.render.triangles}`;
  if (frame.noDraw) return;
  if (FOND.k > 0) { fondTick(dt); if (LOOK.draw) LOOK.draw(dt); else R.render(scene, cam); FOND.tris = R.info.render.triangles; } else
  if (LOOK.draw) LOOK.draw(dt); else // the new look, when it is asked for (look/)
  R.render(scene, cam);
  placeLabels();
  requestAnimationFrame(frame);
}

// Assigned from other files.
export const set_msgAcc = (v) => (msgAcc = v);
export const set_evAcc = (v) => (evAcc = v);
// headless Chrome draws very few frames while its clock runs ahead: a check runs the game's own frames itself, without drawing (as #introt does)
export function spin(seconds) { const real = clk.getDelta, was = frame.noDraw; clk.getDelta = () => 0.05; frame.noDraw = true; for (let i = 0; i < seconds * 20; i++) frame(); clk.getDelta = real; frame.noDraw = was; }

export async function init() {
/* ---------- loop ---------- */
clk = new FrameClock();
camTarget = player.position.clone().setY(1.5);
wantPos = new T.Vector3();
wantLook = new T.Vector3();
curLook = camTarget.clone();
base = new T.Vector3();
cam.position.set(0, 26, 120);
puffMat = new T.MeshBasicMaterial({ color: "#d9cfb6", transparent: true, opacity: 0.7 });
// orb glow of AGENTS towers livelier than usual
orbMeshes = orbs.map(({ c, p }) => { const m = mesh(1.1, 1.1, 1.1, c.lively ? "#c4a0ff" : "#3d2a4f", true); m.position.copy(p); m.userData.lively = c.lively; riders.push(m); return add(m); });
lifeStart();
document.addEventListener("visibilitychange", () => clk.getDelta());
occInit(); ghost(player);
// follow=FLOW follows the newest moving thing of that flow (message, reply, fragment, cost, tidy, file, web, tool, skill, link, well, member, ignored, analysis)
// stcheck lists the camera of every « poste » in body[data-stcheck]
// test hooks in the hash, joined by &: jour nuit sim=N go=K tp=K at=x,z[,y] probe=dx,dz room=K st=J ost=J keys=z yaw= pitch= dist= map vignette dbg dev reset book opts zone=Nom[&first] (keys are whole words: dist= is not st=)
if (VIGNETTE) { Object.assign(S, { yaw: 0.5, pitch: 0.5, dist: 100 }); player.position.set(0, 0, 40); }
{ const g = hv("go"); if (g) player.position.copy(PLACES[+g][1]); const a = hv("at"); if (a) { const [x, z, y] = a.split(",").map(Number); player.position.set(x, y ?? groundAt(x, z), z); } const t = hv("tp"); if (t) teleport(PLACES[+t][1]); const r = hv("room"); if (r) enterRoom(PLACES[+r][2]); }
{ const k = hv("keys"); if (k) [...k].forEach((c) => S.keys.add(c)); for (const n of ["yaw", "pitch", "dist"]) { const v = hv(n); if (v) S[n] = +v; } S.cd = S.dist; S.cy = S.yaw; S.cp = S.pitch; }
{ const m = hv("sim"); if (m) { const real = clk.getDelta; for (let i = 0; i < +m * 20; i++) { clk.getDelta = () => 0.05; frame.noDraw = true; frame(); } clk.getDelta = real; frame.noDraw = false; } }
{ const s = hv("st"); if (s && S.room) enterSt(S.room.stations[+s]); const o = hv("ost"); if (o) enterSt(outdoor[+o]); if (S.st) S.stCut = 3; if (HASH.includes("map")) toggleMap(); }
// probe=dx,dz: what would stop you if you stepped that way (read it in body[data-probe])
{ const pr = hv("probe"); if (pr) { const [dx, dz] = pr.split(",").map(Number), q = player.position, x = q.x + dx, z = q.z + dz; document.body.dataset.probe = JSON.stringify({ at: q.toArray().map((n) => +n.toFixed(2)), ground: groundAt(x, z), high: high(x, z, q.y), hits: [...nearSolids(x, z), ...dyn].filter((s) => hitsBody(s, x, z, q.y)).map((s) => s.map((n) => +n.toFixed(2))) }); } }
// stcheck: where the camera of every « poste » would stand (read it in body[data-stcheck]: room, name, distance, pitch, `in` or SHORT + the distance its room leaves it)
if (HASH.includes("stcheck")) document.body.dataset.stcheck = stations.filter((st) => st.view !== "scope").map((st) => { const v = stView(st), p = V(v.c.x + Math.sin(v.sy) * Math.cos(v.sp) * v.sd, v.c.y + Math.sin(v.sp) * v.sd, v.c.z + Math.cos(v.sy) * Math.cos(v.sp) * v.sd), k = st.b ? camStation(st.b, v.c, p) : 1; return `${st.b?.name ?? "dehors"}|${st.name}|d${v.sd.toFixed(1)}|p${v.sp.toFixed(2)}|${k > 0.99 ? "in" : `SHORT ${(k * v.sd).toFixed(1)}`}`; }).join(" ;; ");
{ const fl = hv("follow"); if (fl) { let o = null; scene.traverse((x) => { if (x.userData.tr?.flow === fl) o = x; }); if (o) follow(o); } }
if (HASH.includes("book")) toggleBook();
if (HASH.includes("opts")) toggleOpts();
if (hv("zone")) arrive(hv("zone"), HASH.includes("first"));
if (hv("sim") && !HASH.includes("raw")) { for (let i = 0; i < 40; i++) { clk.getDelta = () => 0.05; frame.noDraw = true; frame(); } clk.getDelta = FrameClock.prototype.getDelta.bind(clk); frame.noDraw = false; }
// no test hook: you arrive by the gate of the south pass (88-arrival.js); the first frame is the last line of the loading screen
DEVTOOLS.pre?.(); // the tools look at the world here, before its first frame
arrivalSetup(); loadStep("image"); await loadPaint();
// (#warm: as for a player, with test hooks)
{ const warm = ARRIVE.plays || /[#&]warm/.test(HASH); if (warm) MAP3.warm.send(); frame(); LOAD2.at("image", 0.9); if (warm) { await loadPaint(); MAP3.warm.make(); } }
loadStep(null); loadDone();
}
