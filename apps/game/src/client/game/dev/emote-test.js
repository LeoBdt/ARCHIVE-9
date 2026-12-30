import { REDUCED, T, V } from "../engine/boot.js";
import { GATEKEEP } from "../ui/loading-screen.js";
import { HASH, S, cam, cv, dispose, scene } from "../engine/three-setup.js";
import { SND, ear } from "../sound/sound.js";
import { groundAt } from "../world/land.js";
import { buildings, stations } from "../world/buildings.js";
import { movers, person, player, visitors } from "../actors/people.js";
import { sparks } from "../data/flows.js";
import { clouds, dome, sunDisc } from "../world/sky.js";
import { WXS } from "../world/weather.js";
import { OPT } from "../ui/options.js";
import { AUDIO, PREM_T, ZM_T } from "../sound/audio.js";
import { CINE, CINE_CUT } from "../ui/announce-queue.js";
import { HOLD, HOLD_S, holdStep } from "../ui/hold-to-skip.js";
import { FXSKY } from "../world/finale-secrets.js";
import { LPOOL, L_ } from "../world/lights.js";
import { EMOTES, EMW, EW, emoBeside, emoClose, emoEl, emoEnd, emoOpen, emoPlay, emoRig } from "../emotes/emotes.js";
import { FXP, FX_N, fxAlive, fxAt, fxCount } from "../emotes/particles.js";
import { PREM, PREMIUM, PREM_CAP, PREM_LIGHTS, PROX_SKY, emoPage, premAir } from "../emotes/premium.js";
import { ZC, ZM, ZM_CAP, ZM_EDGE, ZONE_EM, zmKill, zmNear, zmRefuse } from "../emotes/zone.js";
import { COL_EYE, COL_Z, DRG_FIRE, MAP_EM } from "../emotes/map.js";
import { ZCAM, ZC_IN, zcSeen, zwLine } from "../emotes/zone-camera.js";
import { seatPlaces, sitDown, standUp } from "../actors/seats.js";
import { arrivalEnd } from "../camera/arrival.js";
import { clk, frame, puffs } from "../engine/loop.js";

/* ---------- emote test (#emotetest): the twenty-three played through the real keys, read body[data-emotetest]; fails must be 0 ---------- */
function emoTest() {
  if (S.intro) arrivalEnd(); const real = clk.getDelta, out = {}, bad = [], run = (s) => { for (let i = 0; i < s * 30; i++) frame(); }; frame.noDraw = true; clk.getDelta = () => 1 / 30;
  const key = (type, k, code) => dispatchEvent(new KeyboardEvent(type, { key: k, code: code ?? "", bubbles: true })), move = (x, y) => cv.dispatchEvent(new PointerEvent("pointermove", { movementX: x, movementY: y, clientX: 700, clientY: 400, bubbles: true }));
  const ok = (name, v) => { if (!v) bad.push(name); return v ? 1 : 0; }, now = () => EMW.on.get(player)?.d.id ?? null, still = () => { const r = player.userData.rig; return [r.rig, r.torso, r.arm, r.lamp, r.l0, r.l1].every((o) => Math.abs(o.rotation.x) + Math.abs(o.rotation.y) + Math.abs(o.rotation.z) < 1e-6) && r.rig.position.y === 0; };
  run(1);
  EMOTES.forEach((d, i) => {
    const a = (i * Math.PI) / 4, at = player.position.clone(), yaw = S.yaw, o = (out[d.id] = {}); let far = 0, bits = 0;
    key("keydown", "b"); cv.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })); move(Math.sin(a) * 150, -Math.cos(a) * 150); run(0.2); o.wheel = ok(d.id + " wheel", EMW.open && EMW.pick === i && S.yaw === yaw && !S.follow && !S.st); key("keyup", "b");
    o.started = ok(d.id + " started", now() === d.id && !EMW.open);
    for (let k = 0; k < 60; k++) { frame(); const r = player.userData.rig; far = Math.max(far, Math.abs(r.arm.rotation.x) + Math.abs(r.arm.rotation.z) + Math.abs(r.lamp.rotation.x) + Math.abs(r.lamp.rotation.z)); bits = Math.max(bits, EMW.fx.size); }
    o.moves = +far.toFixed(2); o.bits = bits; ok(d.id + " moves", far > 0.5); ok(d.id + " effect", bits > 0 || REDUCED); o.sound = ok(d.id + " sound", AUDIO.emotes[d.id].every(([n]) => SND[n] && n in AUDIO.mean)); ok(d.id + " in place", player.position.distanceTo(at) < 0.01);
    if (d.len) { run(d.len + 5); o.looped = ok(d.id + " looped", now() === d.id); } else { run(d.dur - 1.5); o.ended = ok(d.id + " ended", now() === null && still()); key("keydown", "b"); key("keydown", "&", `Digit${i + 1}`); key("keyup", "b"); run(0.3); ok(d.id + " by its digit", now() === d.id); }
    const p0 = player.position.clone(); key("keydown", i % 2 ? "s" : "z"); run(0.2); o.cancelled = ok(d.id + " cancelled", now() === null && player.position.distanceTo(p0) > 0.3); key("keyup", i % 2 ? "s" : "z"); run(0.1); ok(d.id + " at rest", still());
  });
  // the premium page: reached by E (then A and Tab, then kept: the wheel reopens where it was last used). Each is played whole (what it takes is seen: real lights, the sky's
  // light, the canvas filter, his size, whether he is seen), ends clean, then is played again and cut at `cut` seconds, in the phase named by `mid`: all of it must be given back
  const lent = () => LPOOL.filter((l) => l.userData.prem).length, rigP = () => player.userData.rig.rig, clean = () => still() && rigP().scale.x === 1 && rigP().scale.y === 1 && rigP().visible && cv.style.filter === "" && !lent() && !PREM.fall.size;
  const CUT = { bal: [5, () => lent() === 3 && L_.ext.k < 0.9], geant: [4, () => rigP().scale.y > 2], baleine: [6, () => L_.ext.k < 0.9 && lent() === 2], orgue: [5, () => lent() === 3 && (REDUCED || PREM.objs.size > 0)], temps: [4, () => cv.style.filter !== "" && lent() === 3],
    trou: [5.5, () => REDUCED || !rigP().visible], nuee: [4.5, () => REDUCED || !rigP().visible] };
  PREMIUM.forEach((d, i) => {
    const a = (i * Math.PI) / 4, at = player.position.clone(), o = (out[d.id] = {}), rig = rigP(); let far = 0, bits = 0, top = 0, big = 1, lights = 0, dark = 1, grey = 0, hid = 0, objs = 0, kmax = 1, dose = 0;
    key("keydown", "b"); if (i === 0) key("keydown", "e"); if (i === 1) { key("keydown", "a"); key("keydown", "Tab"); } cv.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })); move(Math.sin(a) * 150, -Math.cos(a) * 150); run(0.2);
    o.wheel = ok(d.id + " wheel", EMW.open && EMW.page === 1 && EMW.pick === i && emoEl.classList.contains("prem")); key("keyup", "b"); o.started = ok(d.id + " started", now() === d.id && !EMW.open);
    for (let k = 0; k < (d.dur - 0.4) * 30; k++) { frame(); const r = player.userData.rig; far = Math.max(far, Math.abs(r.arm.rotation.x) + Math.abs(r.arm.rotation.z) + Math.abs(r.lamp.rotation.x) + Math.abs(r.lamp.rotation.z)); bits = Math.max(bits, EMW.fx.size); top = Math.max(top, rig.position.y);
      big = Math.max(big, rig.scale.y); lights = Math.max(lights, lent()); dark = Math.min(dark, L_.ext.k); kmax = Math.max(kmax, L_.ext.k); dose = Math.max(dose, PREM.sky[1]); if (cv.style.filter) grey++; if (!rig.visible) hid++; objs = Math.max(objs, PREM.objs.size); }
    o.moves = +far.toFixed(2); o.bits = bits; o.top = +top.toFixed(1); ok(d.id + " moves", far > 0.5); ok(d.id + " effect", bits > 0 || REDUCED); ok(d.id + " under the cap", bits <= PREM_CAP); if (!d.stop || d.up) ok(d.id + " leaves the ground", top > 1);
    if (d.stop) { Object.assign(o, { big: +big.toFixed(1), lights, dark: +dark.toFixed(2), grey, hid, objs }); ok(d.id + " real lights", lights >= 2 && lights <= PREM_LIGHTS); ok(d.id + " things", objs > 0 || REDUCED); }
    o.sky = [+dark.toFixed(2), +kmax.toFixed(2), +dose.toFixed(2)]; ok(d.id + " sky within the proximity bound", dark >= PROX_SKY[0] - 1e-6 && kmax <= PROX_SKY[1] + 1e-6 && dose <= PROX_SKY[2] + 1e-6); // the sky's light: lowest k, highest k, highest dose of tint
    o.sound = ok(d.id + " sound", AUDIO.emotes[d.id].length >= 3 && AUDIO.emotes[d.id].every(([n]) => SND[n] && n in AUDIO.mean)); ok(d.id + " in place", player.position.distanceTo(at) < 0.01);
    run(0.8); o.ended = ok(d.id + " ended", now() === null && clean()); run(2.5); ok(d.id + " sky back", L_.ext.k === 1 && !PREM.lit);
    key("keydown", "b"); key("keydown", "&", `Digit${i + 1}`); key("keyup", "b"); run(0.3); ok(d.id + " by its digit", now() === d.id);
    if (d.stop) { run(CUT[d.id][0] - 0.3); o.phase = ok(d.id + " phase", now() === d.id && CUT[d.id][1]()); } else for (let k = 0; k < 150 && rig.position.y < 1; k++) frame();
    o.cutAt = +rig.position.y.toFixed(1);
    const p0 = player.position.clone(); key("keydown", i % 2 ? "s" : "z"); run(0.2); o.cancelled = ok(d.id + " cancelled", now() === null && player.position.distanceTo(p0) > 0.3); key("keyup", i % 2 ? "s" : "z"); run(0.8); o.restored = ok(d.id + " back on his feet", clean() && (!d.stop || !PREM.objs.size));
    run(2.5); ok(d.id + " sky back after the cut", L_.ext.k === 1 && !PREM.lit);
  });
  ok("the page hidden ends it", (() => { emoPlay(player, "temps", { sure: true }); run(3); const was = cv.style.filter; Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; run(0.2); return was !== "" && now() === null && clean(); })()); run(3);
  key("keydown", "b"); cv.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true })); ok("wheel turns the page", EMW.page === 0); key("keydown", "Escape"); key("keyup", "b"); run(3); // (those who cheered the last landing are done)
  // under a ceiling the height is what the room leaves
  { const b = buildings.find((x) => !x.closed && x.h), q = { position: V(b.x0 + b.w / 2, 0, b.z0 + b.d / 2) }; out.roomAir = +premAir(q).toFixed(1); out.roomH = b.h; ok("capped indoors", out.roomAir < b.h - 2); out.openAir = +premAir(player).toFixed(1); }
  key("keydown", "b"); move(20, 0); key("keyup", "b"); ok("dead centre", now() === null && !EMW.open);
  key("keydown", "b"); move(150, 0); key("keydown", "Escape"); key("keyup", "b"); ok("escape", now() === null && !EMW.open);
  key("keydown", "b"); key("keydown", "z"); ok("no walk under the wheel", !S.keys.has("z")); key("keydown", "Escape"); key("keyup", "z"); key("keyup", "b");
  S.st = stations[0]; key("keydown", "b"); ok("not at a poste", !EMW.open); S.st = null;
  { const q = seatPlaces()[0], who = q.who; sitDown(q); key("keydown", "b"); ok("not on a bench", !EMW.open); standUp(); q.who = who; }
  // the answers: both fake players join, stand still for it, then walk on
  emoBeside(); emoPlay(player, "gigue", { sure: true }); run(2); const V_ = visitors.map((v) => EMW.on.get(v)), at = visitors.map((v) => v.position.clone()); ok("joined", V_.every((e) => e?.answer && e.lead?.p === player)); run(1); ok("stood still", visitors.every((v, i) => v.position.distanceTo(at[i]) < 0.01)); run(9); ok("went on", visitors.every((v) => !EMW.on.has(v)) && [...movers].filter((m) => visitors.includes(m.o)).every((m) => m.speed > 0)); emoEnd(player);
  // the new shows' neighbours: they dance at the ball, look up at the whale, are caught mid-step when the time stops (and stand still), and are let go when it is cut
  for (const [id, re, wait] of [["bal", "bal", 3], ["baleine", "ciel", 3], ["temps", "fige", 3]]) {
    run(3); emoBeside(); run(0.1); emoPlay(player, id, { sure: true }); run(wait); const at = visitors.map((v) => v.position.clone()); const E = EMW.on.get(player); ok(id + " neighbours", E.mode === re && E.t < E.modeEnd && visitors.every((v) => EMW.on.get(v)?.show === E) && visitors.some((v) => Math.abs(v.userData.rig.arm.rotation.x) + Math.abs(v.userData.rig.arm.rotation.z) > 0.3)); run(0.5); ok(id + " neighbours held", visitors.every((v, i) => v.position.distanceTo(at[i]) < 0.01));
    emoEnd(player); run(0.3); ok(id + " neighbours let go", visitors.every((v) => !EMW.on.get(v)?.d.re) && clean()); run(1); ok(id + " neighbours walk on", [...movers].filter((m) => visitors.includes(m.o)).every((m) => m.speed > 0));
  }
  { run(3); emoBeside(); run(0.1); emoPlay(player, "geant", { sure: true }); run(PREM_T.geant.s1 + 0.15); out.hops = PREM.hops.size; ok("geant neighbours hop", PREM.hops.size > 0); emoEnd(player); run(2); }
  // each label inside its slice: the four corners of its box between the two rings and the two sides
  for (const pg of [0, 1]) { EMW.used = pg; emoOpen(); { const c = emoEl.querySelector("canvas").getBoundingClientRect(), cx = c.x + EW.n, cy = c.y + EW.n; emoEl.querySelectorAll("b").forEach((el, i) => { const q = el.getBoundingClientRect(); ok("label " + emoPage()[i].name, q.width > 0 && [[q.left, q.top], [q.right, q.top], [q.left, q.bottom], [q.right, q.bottom]].every(([x, y]) => { const r = Math.hypot(x - cx, y - cy) / 2, a = Math.atan2(x - cx, cy - y) - (i * Math.PI) / 4; return r > EW.r0 && r < EW.r1 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < Math.PI / 8; })); }); } emoClose(false); }
  // the zone and map pages (85-emotes3-zone.js, 85-emotes4-map.js): each one played whole from the wheel (its phases reached, its bits under the cap), then all it took is back: the sky's
  // light, the hour's look, the lamps, the camera within 1 cm, the scene's own children. Then again and cut: a zone emote by a move key; a map emote's wide shot by a key (the show goes on), the show by the page hidden
  {
    const sig = () => `${S.isNight} ${L_.lamp.toFixed(3)} ${L_.ext.k} ${L_.base.hemiI.toFixed(3)} ${L_.base.sunI.toFixed(3)} ${L_.base.fogF.toFixed(1)} ${scene.background.getHexString()} ${lent()} ${FXSKY.k} ${sunDisc.visible}`;
    const kids = () => ZM.box.children.length, world = () => scene.children.length - puffs.size - sparks.size, phases = (x) => Object.keys(x.d.T).filter((k) => k !== "dur" && typeof x.d.T[k] === "number" && !x.ph[k]);
    const holdKeyTest = (k) => { key("keydown", k); holdStep(HOLD_S * 0.8); const early = CINE.cur; holdStep(HOLD_S * 0.21); key("keyup", k); return !!early; }, stop = (p) => { emoEnd(p); for (const x of [...ZM.shows]) if (x.by === p) zmKill(x, true); };
    const hide = () => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; };
    const wheel = (pg, i, n) => { const a = (i * Math.PI * 2) / n; EMW.used = pg; key("keydown", "b"); cv.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })); move(Math.sin(a) * 150, -Math.cos(a) * 150); run(0.2); const v = EMW.open && EMW.page === pg && EMW.pick === i && emoEl.dataset.pg === String(pg) && [...emoEl.querySelectorAll("b")].filter((el) => el.style.display !== "none").length === n; key("keyup", "b"); run(0.1); return v; };
    // from the way in, where nothing stands in the way, under a weather that stays (it follows the mood, and the mood moves: the hour's look would drift by itself)
    const hand0 = WXS.hand; WXS.hand = "clair"; player.position.set(0, groundAt(0, 63), 63); run(12); const sig0 = sig(), kids0 = kids(), world0 = world(), cam0 = cam.position.clone(); out.sig = sig0;
    const back = (id, camToo = true) => { ok(id + " sky and lamps back", sig() === sig0 && !PREM.lit && dome.material.color.r === 1); ok(id + " nothing left in the scene", kids() === kids0 && !ZM.shows.size && !fxCount() && !FXP.pts.visible); (out.world ??= []).push(world() - world0); if (sig() !== sig0) (out.sigs ??= []).push(id + " " + sig()); if (camToo) ok(id + " camera back", cam.position.distanceTo(cam0) < 0.01 && !CINE.cur && !S.intro); };
    // what of a show is in the picture: a point of the world inside the camera's view; the flying bits, the vertices of a mesh, the instances of an instanced mesh
    const pv = new T.Vector3(), inV = (x, y, z) => { pv.set(x, y, z).project(cam); return Math.abs(pv.x) < 1 && Math.abs(pv.y) < 1 && pv.z < 1; };
    const bitsIn = (x) => { let n = 0, all = 0; for (let j = 0; j < FX_N; j += 8) if (FXP.own[j] === x && fxAlive(j)) { const q = fxAt(j); all++; if (inV(q[0], q[1], q[2])) n++; } return [n, all]; }; // one point in eight
    const instIn = (m) => { const M = m.instanceMatrix.array; let n = 0; for (let j = 0; j < m.count; j++) if (inV(M[j * 16 + 12], M[j * 16 + 13], M[j * 16 + 14])) n++; return n / m.count; };
    const vertIn = (m) => { const P = m.geometry.attributes.position; let n = 0; for (let j = 0; j < P.count; j++) if (inV(P.getX(j), P.getY(j), P.getZ(j))) n++; return n / P.count; };
    const sound = (d) => ok(d.id + " sound", Object.values(AUDIO.zm[d.id]).every(([n]) => SND[n] && n in AUDIO.mean));
    ZONE_EM.forEach((d, i) => {
      const o = (out[d.id] = {}); let bits = 0, dark = 1, lights = 0, folk = 0; const pt0 = S.pitch, dt0 = S.dist, yaw0 = S.yaw; let kmax = 0, vol = 0, high = 0, seen = 0, all = 0, veil = 0, sky = 1, ring = 0, hops = 0;
      o.wheel = ok(d.id + " wheel", wheel(2, i, ZONE_EM.length)); const x = [...ZM.shows][0]; o.started = ok(d.id + " started", now() === d.id && x?.d === d && !!x.area); if (!x) return;
      for (let k = 0; k < (d.span - 0.5) * 30; k++) { frame(); if (k % 3 === 0) bits = Math.max(bits, fxCount(x)); dark = Math.min(dark, L_.ext.k); lights = Math.max(lights, lent()); folk = Math.max(folk, x.folk.size); kmax = Math.max(kmax, ZCAM.k); if (ZCAM.k === 1) { vol = Math.max(vol, zcSeen()); high = Math.max(high, cam.position.y - player.position.y); } hops = Math.max(hops, PREM.hops.size); sky = Math.min(sky, dome.material.color.r); if (x.waves?.some((w) => w.m.visible && w.m.material.opacity > 0.5)) ring++; if (k % 6 === 0 && ZCAM.k === 1) { const [a, b] = bitsIn(x); seen += a; all += b; } if (x.rib) veil = Math.max(veil, Math.min(...x.rib.map((R) => (R.m.material.opacity > 0.5 ? vertIn(R.m) : 0)))); }
      o.seen = +(seen / Math.max(1, all)).toFixed(2); o.dome = +sky.toFixed(2); o.waves = ring; o.hops = hops; if (d.id === "onde") ok("onde rings on the ground", ring > 60); if (d.id !== "feu") ok(d.id + " a wave runs", ring > 20); if (x.rib) o.veil = +veil.toFixed(2); // the share of its bits in the picture over the whole show; the least seen veil of the aurora at its best
      // the camera: [pitch, top of the view in degrees over the horizon, distance] before, at its highest, after; the tilt in degrees. Raised for a show in the sky, never past his feet, back to the degree
      if (i === 0) { const e0 = ear.clone(); ear.set(x.area.cx + x.area.r + ZM_EDGE + 1, 0, x.area.cz); ok("a zone's light stays in the zone", zmNear(x, ZM_EDGE) === 0 && zmNear(x) > 0.8); ear.copy(e0); }
      Object.assign(o, { cells: x.area.cells.length, r: Math.round(x.area.r), bits, dark: +dark.toFixed(2), lights, folk, lamps: x.ph.lamps, missed: phases(x) });
      ok(d.id + " phases", !phases(x).length); ok(d.id + " bits", (bits > 20 || REDUCED) && bits <= ZM_CAP); ok(d.id + " darkens", dark < 0.9); ok(d.id + " real lights", lights >= 1 && lights <= PREM_LIGHTS); ok(d.id + " in place", player.position.distanceTo(x.at) < 0.01); sound(d);
      run(1.2); o.ended = ok(d.id + " ended", now() === null && !ZM.shows.size && still()); run(4); back(d.id);
      // the camera: it reached its frame, every corner of the show's volume was in the picture, and the walk's own pitch, distance and heading were never touched
      o.cam = { vol: +vol.toFixed(2), high: Math.round(high), pitch: Math.round((ZCAM.pitch * 180) / Math.PI) }; o.mid = [Math.round(x.area.cx), Math.round(x.area.cz)]; ok(d.id + " walk camera untouched, frame given back", S.pitch === pt0 && S.dist === dt0 && S.yaw === yaw0 && ZCAM.k === 0);
      if (!REDUCED) ok(d.id + " camera frames the whole show", kmax === 1 && vol === 1 && high > 20);
      key("keydown", "b"); key("keydown", "&", `Digit${i + 1}`); key("keyup", "b"); run(4); ok(d.id + " by its digit", now() === d.id && ZM.shows.size === 1);
      const p0 = player.position.clone(), mk = i % 2 ? "s" : "z"; key("keydown", mk); run(0.2); o.cut = `${now()} ${ZM.shows.size} ${player.position.distanceTo(p0).toFixed(2)}`; o.cancelled = ok(d.id + " a step stops the gesture, not the show", now() === null && ZM.shows.size === 1 && player.position.distanceTo(p0) > 0.3); key("keyup", mk); run(ZC_IN + 0.2);
      if (!REDUCED) { ok(d.id + " camera given back, R offered", ZCAM.k === 0 && /revoir/.test(zwLine() ?? "")); key("keydown", "r"); key("keyup", "r"); run(ZC_IN + 0.2); ok(d.id + " R frames it again", ZCAM.k === 1 && zcSeen() === 1); key("keydown", " "); run(0.1); key("keyup", " "); run(ZC_IN + 0.2); ok(d.id + " a jump gives it back, the show goes on", ZCAM.k === 0 && ZM.shows.size === 1); }
      hide(); player.position.copy(p0); run(4); back(d.id + " cut");
    });
    // the player's hand on the camera during a zone emote (a real drag of 50 px): it is his at once, the emote goes on, nothing is given back; with the option off the camera is never moved
    if (!REDUCED) {
      const p0 = S.pitch, ptr = (type, y) => cv.dispatchEvent(new PointerEvent(type, { clientX: 700, clientY: y, pointerId: 1, bubbles: true }));
      emoPlay(player, "aurore", { sure: true }); run(3); const up = ZCAM.k; ptr("pointerdown", 400); ptr("pointermove", 450); ptr("pointerup", 450); run(0.1); const his = S.pitch; run(ZC_IN + 0.2);
      out.hand = [up, +his.toFixed(2), ZCAM.k]; ok("a drag takes the camera", up === 1 && Math.abs(his - p0 - 0.2) < 1e-9 && ZCAM.k === 0 && ZCAM.to === 0 && now() === "aurore");
      stop(player); run(3); ok("and keeps what he set", S.pitch === his); S.pitch = p0; run(4);
      OPT.zoneCam = false; emoPlay(player, "aurore", { sure: true }); run(3); ok("option off: the camera is not moved", ZCAM.k === 0 && ZCAM.to === 0); stop(player); OPT.zoneCam = true; run(4);
      // the flash and the shake obey their option
      OPT.emoFlash = false; emoPlay(player, "onde", { sure: true }); let fl = 0; for (let k = 0; k < 150; k++) { frame(); fl = Math.max(fl, PREM.flash, PREM.shake); } ok("option off: no flash, no shake", fl < 1e-3); stop(player); OPT.emoFlash = true; run(4);
    }
    // its author walks under a roof in the middle of a zone show: the show goes on; another of his takes its place
    { const b = buildings.find((x) => !x.closed && x.h), p0 = player.position.clone(); emoPlay(player, "feu", { sure: true }); run(6); const x = [...ZM.shows][0]; player.position.set(b.x0 + b.w / 2, 0, b.z0 + b.d / 2); run(0.3); ok("a room entered stops the gesture, not the show", ZM.shows.has(x) && now() === null); player.position.copy(p0); run(1); emoPlay(player, "salut", { sure: true }); run(0.5); ok("another gesture leaves it", ZM.shows.has(x) && now() === "salut"); emoPlay(player, "onde", { sure: true }); run(0.5); ok("another show takes its place", !ZM.shows.has(x) && ZM.shows.size === 1 && x.snds.length === 0); hide(); run(5); back("feu room"); }
    // someone else's show: the key to watch it is offered, gives the same frame, and a step gives the camera back
    if (!REDUCED) { emoBeside(); run(0.1); const v = visitors[0]; emoPlay(v, "aurore", { sure: true }); run(1); const line = zwLine(); dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); run(ZC_IN + 0.3); out.watch = [String(line), ZCAM.k, +zcSeen().toFixed(2)];
      ok("watch key offered and raises the camera", /<kbd>R<\/kbd> regarder Aurore de /.test(line ?? "") && ZCAM.k === 1 && zcSeen() === 1 && ZCAM.watch?.by === v); const p1 = player.position.clone(); key("keydown", "z"); run(0.1); key("keyup", "z"); run(ZC_IN + 0.2); ok("a step gives it back", ZCAM.k === 0 && !ZCAM.watch && ZM.shows.size === 1); stop(v); player.position.copy(p1); run(5); }
    { const b = buildings.find((x) => !x.closed && x.h), q = { position: V(b.x0 + b.w / 2, 0, b.z0 + b.d / 2) }; ok("refused indoors", !!zmRefuse(q, ZONE_EM[0]) && !!zmRefuse(q, MAP_EM[0]) && !zmRefuse(player, ZONE_EM[0])); }
    { emoBeside(); run(0.1); const v = visitors[0]; emoPlay(v, "onde", { sure: true }); run(1); ok("a fake player's zone emote", ZM.shows.size === 1 && [...ZM.shows][0].by === v); stop(v); run(0.3); ok("and its end", !ZM.shows.size); run(4); }
    const cam1 = cam.position.clone(), kids1 = kids(), backM = (id) => { ok(id + " sky and lamps back", sig() === sig0 && !PREM.lit); (out.world ??= []).push(world() - world0); if (sig() !== sig0) (out.sigs ??= []).push(id + " " + sig()); ok(id + " nothing left in the scene", kids() === kids1 && !ZM.shows.size && !fxCount()); ok(id + " camera back", cam.position.distanceTo(cam1) < 0.01 && !CINE.cur && !S.intro); };
    MAP_EM.forEach((d, i) => {
      const o = (out[d.id] = {}); let bits = 0, night = 0, cine = 0, far = 0, folk = 0, beam = 0; const see = {}, sn = {}, ray = new T.Ray(), bx = new T.Box3(), tally = (k, v) => { see[k] = (see[k] ?? 0) + v; sn[k] = (sn[k] ?? 0) + 1; };
      o.wheel = ok(d.id + " wheel", wheel(3, i, MAP_EM.length)); const x = ZM.map; o.started = ok(d.id + " started", now() === d.id && x?.d === d); if (!x) return;
      for (let k = 0; k < (d.span - 0.5) * 30; k++) { frame(); if (k % 3 === 0) bits = Math.max(bits, fxCount(x)); night = Math.max(night, FXSKY.k); if (CINE.cur === ZC) { cine++; far = Math.max(far, cam.position.distanceTo(cam1)); } folk = Math.max(folk, x.folk.size); if (x.beam?.visible && x.beam.scale.y > 50) beam++;
        // during the wide shot: is the thing in the picture? (the moon, the colossus' blocks, its beam's two ends, the dragon's head, its fire)
        if (CINE.cur === ZC && x.t - ZC.t0 > CINE_CUT) { if (x.moon?.visible) tally("moon", inV(...x.moon.position.toArray()) ? 1 : 0);
          // at the full, a cloud on the line from the wide shot's camera to the disc would hide it: the share of those frames with one there
          if (x.moon && x.cor.material.opacity > 0.5) { ray.set(cam.position, x.dir); tally("cloud", clouds.some((c) => c.children.some((m) => ray.intersectsBox(bx.setFromObject(m)))) ? 1 : 0); } if (x.col?.visible) tally("body", instIn(x.col)); if (x.beam?.visible) { tally("eye", inV(0, COL_EYE, COL_Z + 2) ? 1 : 0); tally("hit", inV(...x.hit) ? 1 : 0); }
          if (x.body?.visible) tally("head", inV(x.head[0], x.head[1], x.head[2]) ? 1 : 0); if (d.id === "dragon" && d.T.fire.some((f) => x.t >= f + 0.5 && x.t < f + DRG_FIRE)) { const [a, b] = bitsIn(x); tally("fire", b ? a / b : 0); } } }
      o.see = Object.fromEntries(Object.keys(see).map((k) => [k, +(see[k] / sn[k]).toFixed(2)])); // share of the wide shot's frames (or of the thing) in the picture
      if (d.id === "colosse") o.beam = ok("colosse beam", beam > 100); if (d.id === "dragon") ok("dragon breathes three times", Object.keys(x.ph).filter((k) => k.startsWith("fire")).length === 3);
      Object.assign(o, { bits, night: +night.toFixed(2), shot: +(cine / 30).toFixed(1), far: Math.round(far), folk, missed: phases(x), fires: Object.keys(x.ph).filter((k) => k.startsWith("fire")).length });
      ok(d.id + " phases", !phases(x).length); ok(d.id + " night", night > 0.6); ok(d.id + " wide shot", REDUCED || (cine > 60 && far > 30)); ok(d.id + " bits", (bits > 20 || REDUCED) && bits <= ZM_CAP); sound(d); ok(d.id + " shot over, show on", !CINE.cur && ZM.map === x);
      run(1.2); o.ended = ok(d.id + " ended", !ZM.map && !ZM.shows.size); run(4); backM(d.id);
      emoPlay(player, d.id, { sure: true }); run(d.T.shot[0] + 1.5); const y = ZM.map; ok(d.id + " shot again", REDUCED || CINE.cur === ZC); key("keydown", "x"); holdStep(0.1); key("keyup", "x"); holdStep(0.2); ok(d.id + " a tap does not skip", REDUCED || (CINE.cur === ZC && HOLD.k === 0)); ok(d.id + " held to the end only", holdKeyTest("x")); run(0.1); o.skipped = ok(d.id + " shot skipped, show goes on", !CINE.cur && !S.intro && !!y && ZM.map === y);
      ok(d.id + " one at a time", !!zmRefuse(player, d)); run(2.5); ok(d.id + " camera back after the skip", cam.position.distanceTo(cam1) < 0.01);
      hide(); run(0.2); ok(d.id + " the page hidden ends it", !ZM.shows.size && FXSKY.k === 0); run(4); backM(d.id + " cut");
    });
    { emoBeside(); run(0.1); const v = visitors[0], T_ = ZM_T.dragon; emoPlay(v, "dragon", { sure: true }); run(T_.shot[0] + 1); ok("a fake player's map emote, no shot for me", ZM.map?.by === v && !CINE.cur);
      if (!REDUCED) { const line = zwLine(); dispatchEvent(new KeyboardEvent("keydown", { key: "r", bubbles: true })); run(1); ok("watch key gives the wide shot", /regarder Dragon de /.test(line ?? "") && CINE.cur === ZC); holdKeyTest("x"); run(1.5); ok("and a key held leaves it", !CINE.cur && !!ZM.map); } hide(); run(4); ok("and its end", sig() === sig0 && !ZM.shows.size); }
    WXS.hand = hand0;
  }
  { // the neck (Léo saw the paving between a head and a shoulder): over every outfit the cut loses no triangle (it adds the neck's twelve), and for seven
    // head poses no ray aimed, from 33 directions round and above, at a point inside the torso's top or the neck's core goes through or meets an inside face first
    let lost = 0, holes = 0, backs = 0, rays = 0; const combos = new Set(), POSES = [[0, 0, 0], [0.5, 0, 0], [-0.6, 0, 0], [0, 0, 0.4], [0, 0, -0.4], [0.3, 0.8, 0.2], [-0.4, -0.9, -0.3]], TG = [], DIR = [[0, 1, 0]];
    for (const x of [-0.28, -0.14, 0, 0.14, 0.28]) for (const z of [-0.14, 0, 0.14]) TG.push([x, 1.37, z]); TG.push([0, 1.46, 0], [0.1, 1.44, 0], [-0.1, 1.44, 0], [0, 1.44, 0.08], [0, 1.44, -0.08]);
    for (const el of [-0.35, 0.17, 0.7, 1.22]) for (let k = 0; k < 8; k++) DIR.push([Math.cos(el) * Math.cos(k * 0.785 + 0.2), Math.sin(el), Math.cos(el) * Math.sin(k * 0.785 + 0.2)]);
    const count = (p) => { let n = 0; p.traverse((m) => { if (m.isMesh && !m.userData.ghost) n += m.geometry.attributes.position.count / 3; }); return n; }, v = new T.Vector3();
    for (let i = 0; i < 160; i++) { const p = person("cou " + i), key = Object.values(p.userData.fig).join(""); if (combos.has(key)) { dispose(p); continue; } combos.add(key);
      const n0 = count(p), r = emoRig(p); if (count(p) !== n0 + 12) lost++;
      for (const q of POSES) { r.head.rotation.set(q[0], q[1], q[2]); p.updateMatrixWorld(true); const W = [];
        p.traverse((m) => { if (!m.isMesh || m.userData.ghost) return; const P = m.geometry.attributes.position; for (let j = 0; j < P.count; j++) { v.fromBufferAttribute(P, j).applyMatrix4(m.matrixWorld); W.push(v.x, v.y, v.z); } });
        for (const t of TG) for (const d of DIR) { // from 3 m out, towards the point: the nearest face met, and which side of it
          const ox = t[0] + d[0] * 3, oy = t[1] + d[1] * 3, oz = t[2] + d[2] * 3, dx = -d[0], dy = -d[1], dz = -d[2]; let best = 9, face = 0; rays++;
          for (let j = 0; j < W.length; j += 9) { const e1x = W[j + 3] - W[j], e1y = W[j + 4] - W[j + 1], e1z = W[j + 5] - W[j + 2], e2x = W[j + 6] - W[j], e2y = W[j + 7] - W[j + 1], e2z = W[j + 8] - W[j + 2];
            const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
            const tx = ox - W[j], ty = oy - W[j + 1], tz = oz - W[j + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
            const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (dx * qx + dy * qy + dz * qz) / det; if (w < 0 || u + w > 1) continue;
            const at = (e2x * qx + e2y * qy + e2z * qz) / det; if (at <= 0 || at > best + 1e-6 || (at > best - 1e-6 && face > 0)) continue; best = Math.min(best, at); face = det > 0 ? 1 : -1; } // det > 0: its outer side
          if (best > 3 + 1e-4) holes++; else if (face < 0) backs++; } }
      dispose(p); }
    out.neck = { outfits: combos.size, rays, lost, holes, backs }; ok("neck: no triangle lost by the cut", !lost); ok("neck: no ray through the shoulders", !holes); ok("neck: no inside face seen", !backs); }
  run(3); ok("nothing left", !EMW.on.size && !EMW.fx.size && !PREM.objs.size && !PREM.fall.size && !PREM.hops.size); out.bad = bad; out.fails = bad.length; document.body.dataset.emotetest = JSON.stringify(out); clk.getDelta = real; frame.noDraw = false;
}

export function init() {
// the keys are kept from the game until the loading screen is gone (GATEKEEP, 88-arrival.js)
if (HASH.includes("emotetest")) { const go = setInterval(() => { if (GATEKEEP.on) return; clearInterval(go); emoTest(); }, 100); }
}
