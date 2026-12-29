import { boxCentres } from "../world/lights-halos.js";
import { $, T, DEVTOOLS, V } from "../engine/boot.js";
import { LOAD } from "../ui/loading-screen.js";
import { GLOW, HASH, LAMPS, R, S, SPILLS, WIN_DARK, WIN_LIT, cam, hv, scene, simT } from "../engine/three-setup.js";
import { placeLabels } from "../engine/labels.js";
import { AC, CUE_LIVE, CUE_WAIT, audioOn, roomAt } from "../sound/sound.js";
import { A9, fires } from "../world/castle.js";
import { SECRETS } from "../world/surroundings.js";
import { player, villagers } from "../actors/people.js";
import { SALONS, walkers } from "../actors/villagers.js";
import { AUDIO, MU, ambTick, nowS } from "../sound/audio.js";
import { ANN, ANN_GAP_MS, CINE, annBusy, finaleReplay, finalesSync, trackAt } from "../ui/announce-queue.js";
import { PROGRESS, SUBS, ZN, ZONES, showBanner, subById } from "../world/places.js";
import { FIN } from "../ui/banners.js";
import { FW, FX_SHOWS, finaleStep, fxLive } from "../world/finale-secrets.js";
import { LX, ROSE_AT, ROSE_R, lxDraw, lxT } from "../world/finale-places.js";
import { AX, AX_STEP, AX_T } from "../world/finale-archives.js";
import { haloSrc, halos } from "../world/lights.js";
import { floorAt } from "../actors/physics.js";
import { clk, frame, spin } from "../engine/loop.js";

/* ---------- test hooks of the 25/12 feedback (numbers in body data attributes; nothing is saved) ---------- */
// what part of an object shows on screen: its outline alone (layer 1 on a flat backdrop), then the picture with and without it. A pixel of the
// outline counts when the object changes it and no interface box lies over it. Returns [share seen, outline's pixels at full screen size]
const SEENPX = { rt: null, buf: [null, null, null], w: 480, h: 300 };
function seenSnap(i) {
  const X = SEENPX; X.rt ??= new T.WebGLRenderTarget(X.w, X.h); X.buf[i] ??= new Uint8Array(X.w * X.h * 4);
  R.setRenderTarget(X.rt); R.render(scene, cam); R.readRenderTargetPixels(X.rt, 0, 0, X.w, X.h, X.buf[i]); R.setRenderTarget(null); return X.buf[i];
}
function seenShare(g, boxes = []) {
  const X = SEENPX, bg = scene.background, was = g.visible, n = X.w * X.h;
  g.visible = true; g.traverse((m) => m.layers.enable(1)); cam.layers.set(1); scene.background = new T.Color("#ff00ff");
  const a = seenSnap(0); g.visible = false; const b = seenSnap(1); g.visible = true;
  cam.layers.set(0); g.traverse((m) => m.layers.disable(1)); scene.background = bg;
  const mask = new Uint8Array(n); let all = 0; for (let i = 0; i < n; i++) if (a[i * 4] !== b[i * 4] || a[i * 4 + 1] !== b[i * 4 + 1] || a[i * 4 + 2] !== b[i * 4 + 2]) { mask[i] = 1; all++; }
  const on = seenSnap(0); g.visible = false; const off = seenSnap(1); g.visible = was;
  let seen = 0;
  for (let i = 0; i < n; i++) {
    if (!mask[i] || Math.abs(on[i * 4] - off[i * 4]) + Math.abs(on[i * 4 + 1] - off[i * 4 + 1]) + Math.abs(on[i * 4 + 2] - off[i * 4 + 2]) < 12) continue;
    const x = ((i % X.w) + 0.5) / X.w * innerWidth, y = (1 - (Math.floor(i / X.w) + 0.5) / X.h) * innerHeight;
    if (!boxes.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) seen++;
  }
  return [all ? +(seen / all).toFixed(2) : 0, Math.round(all * (innerWidth / X.w) * (innerHeight / X.h))];
}
// hfcheck: how much fine noise the picture holds (what shimmers when the camera moves). The frame is drawn at the window's size and each
// pixel compared with the mean of its four neighbours (luma, 0..255); body[data-hf] = the mean over the picture and over a 8 × 5 grid of cells.
// With bn=places&bt=5000 it measures the chart's view from above; compare with surf=off, nat=off.
function hfMeasure() {
  const w = innerWidth, h = innerHeight, rt = new T.WebGLRenderTarget(w, h), px = new Uint8Array(w * h * 4);
  R.setRenderTarget(rt); R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, w, h, px); R.setRenderTarget(null); rt.dispose();
  const L = new Float32Array(w * h); for (let i = 0; i < w * h; i++) L[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
  const GX = 8, GY = 5, sum = new Float64Array(GX * GY), n = new Uint32Array(GX * GY); let all = 0, cnt = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, d = Math.abs(L[i] - (L[i - 1] + L[i + 1] + L[i - w] + L[i + w]) / 4), c = Math.floor(((h - 1 - y) / h) * GY) * GX + Math.floor((x / w) * GX); sum[c] += d; n[c]++; all += d; cnt++; }
  return { all: +(all / cnt).toFixed(2), cells: Array.from({ length: GY }, (_, j) => Array.from({ length: GX }, (_, i) => +(sum[j * GX + i] / n[j * GX + i]).toFixed(1))) };
}
// wincheck: a lit window of a channel house and one of a castle room, seen from 5 m outside looking in and from 2.5 m inside looking out.
// The mean screen luminance (0..255) of the middle of a quarter of the pane, drawn without the glass (direct) and with it, and their ratio.
// body[data-win] (run it with jour and with nuit)
function winLum(from, to) {
  const w = 160, h = 100, rt = (winLum.rt ??= new T.WebGLRenderTarget(w, h)), px = new Uint8Array(w * h * 4), c = cam.clone(); c.fov = 15; c.updateProjectionMatrix(); c.position.copy(from); c.lookAt(to); c.updateMatrixWorld();
  R.setRenderTarget(rt); R.render(scene, c); R.readRenderTargetPixels(rt, 0, 0, w, h, px); R.setRenderTarget(null);
  let s = 0, n = 0, hi = 0; for (let y = h / 2 - 4; y < h / 2 + 4; y++) for (let x = w / 2 - 4; x < w / 2 + 4; x++) { const i = (y * w + x) * 4, l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; s += l; n++; hi = Math.max(hi, px[i], px[i + 1], px[i + 2]); }
  return [Math.round(s / n), hi];
}
function haloMeasure() {
  const glass = boxCentres(LAMPS), glow = boxCentres(GLOW), flames = fires.map((f) => new T.Box3().setFromObject(f).getCenter(new T.Vector3())), out = {}, P = halos.a;
  haloSrc.forEach((s, i) => {
    const kind = s.post ? "post" : s.fl ? "fire" : "torch", at = new T.Vector3(P.getX(i), P.getY(i), P.getZ(i)), pool = kind === "post" ? glass : kind === "fire" ? flames : [...glow, ...flames];
    if (at.y < -900) { (out[kind] ??= { n: 0, d: [], worst: null }).noHalo = (out[kind].noHalo ?? 0) + 1; return; } // nothing burns there: no halo
    let best = 1e9, to = null; for (const c of pool) { const d = c.distanceTo(at); if (d < best) { best = d; to = c; } }
    const o = (out[kind] ??= { n: 0, d: [], worst: null }); o.n++; o.d.push(best); if (!o.worst || best > o.worst[0]) o.worst = [+best.toFixed(2), at.toArray().map((v) => +v.toFixed(1)), to ? to.toArray().map((v) => +v.toFixed(1)) : null];
  });
  for (const o of Object.values(out)) { if (!o.d.length) { delete o.d; continue; } o.d.sort((a, b) => a - b); o.median = +o.d[o.d.length >> 1].toFixed(2); o.max = +o.d[o.d.length - 1].toFixed(2); o.over = o.d.filter((d) => d > 0.3).length; delete o.d; }
  return out;
}

export function init() {
// axcheck: the nine ARCHIVE's finale stopped at five moments; per moment, for A1..A8 then A9: the share of each that shows.
// body[data-axcheck] = { t: [[share, px] x 9], ... , min: the least share of all }
setTimeout(async () => {
  if (!HASH.includes("axcheck")) return;
  const out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)); let min = 1;
  for (const t of [AX_T.first + 4 * AX_STEP + 0.5, AX_T.turn, AX_T.chord - 0.2, AX_T.chord + 2, AX_T.back - 0.6]) {
    finaleReplay("archives", t); await wait(400);
    const bars = innerHeight * 0.09, boxes = [{ left: 0, right: innerWidth, top: 0, bottom: bars }, { left: 0, right: innerWidth, top: innerHeight - bars, bottom: innerHeight }, ...[...AX.el.querySelectorAll(".row,.fin")].filter((e) => e.offsetParent !== null || e.getClientRects().length).map((e) => e.getBoundingClientRect())];
    const row = [...AX.us.map((o) => (o.u.visible ? seenShare(o.u, boxes) : null)), seenShare(A9[9], boxes)];
    out[t.toFixed(1)] = row; for (const r of row) if (r) min = Math.min(min, r[0]);
  }
  out.min = min; document.body.dataset.axcheck = JSON.stringify(out);
}, 1500);
// skiptest: each finale is started with a place's announcement waiting behind it, then cut by a key at a given second (places at 1.5 s and
// after its signing, the nine at 3 s, the secrets at 5 s). body[data-skiptest] = per cut: ms until the cutscene let go (cine), ms until the
// next announcement showed (next: expected = what the cut show still owes + ANN_GAP_MS), the cues still sounding or waiting 300 ms after the
// cut (live, wait), the seconds the music stays ducked, and what was left on (S.intro, the show's own flag) one second later
setTimeout(async () => {
  if (!HASH.includes("skiptest")) return;
  const out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms)), pump = () => { const now = performance.now(); finaleStep(now); for (const f of FX_SHOWS) f(now); }, until = async (fn, max = 20000) => { const t0 = performance.now(); while (!fn() && performance.now() - t0 < max) { await wait(25); pump(); } return Math.round(performance.now() - t0); };
  audioOn?.(); await until(() => LOAD.done && simT > 1.5, 30000);
  for (const [id, at] of [["places", 1.5], ["places", lxT().sign + 1], ["archives", 3], ["secrets", 5]]) {
    const show = { places: LX, archives: AX, secrets: FW }[id]; let n0 = 0;
    await until(() => !annBusy(), 12000);
    finaleReplay(id); showBanner("sub-first", subById.mill ?? SUBS[0], true);
    // headless time runs faster than the frames: the show is put at its second `at` and stepped by hand, with the clock the queue's timers use
    await until(() => CINE.cur === show, 5000); show.t0 = performance.now() - at * 1000; pump();
    const live0 = CUE_LIVE.size + CUE_WAIT.size, t1 = +show.t.toFixed(2); n0 = ANN.log.length; CINE.cur?.skip?.(); const hushed = CUE_LIVE.size + CUE_WAIT.size; const t0 = performance.now();
    const cine = await until(() => !CINE.cur && !S.intro);
    const next = await until(() => ANN.log.slice(n0).some((l) => l.startsWith("show:sub"))) + cine;
    const owes = id === "secrets" ? FW.ms - Math.max(at, FIN.lock - 0.05) * 1000 : 300;
    await wait(Math.max(0, 300 - (performance.now() - t0)));
    const r = { id, at: +at.toFixed(1), cine, next, expected: Math.round(owes + ANN_GAP_MS), t: t1, before: live0, hushed, err: DEVTOOLS.fault ?? "", fx: fxLive, duck: +Math.max(0, MU.duckUntil - nowS()).toFixed(1), ac: AC?.state ?? "none" };
    await wait(1000); r.left = { intro: !!S.intro, on: !!show.on, bodyIntro: document.body.classList.contains("intro"), cur: ANN.cur?.kind ?? null, q: ANN.q.length };
    out.push(r); document.body.dataset.skiptest = JSON.stringify(out);
    await until(() => !annBusy(), 12000); await wait(600);
  }
  document.body.dataset.skiptest = JSON.stringify(out) + " done";
}, 1500);
// the page is loaded, the hash's own hooks have run and a few frames were drawn (headless time runs ahead of the frames)
setTimeout(async () => { if (!HASH.includes("hfcheck")) return; await new Promise((r) => setTimeout(r, 2500));
  // the chart stopped at its second (bn=places&bt=): placed by hand, headless frames are too few to wait for
  if (LX.on && LX.frozen != null) { const p = trackAt(LX.keys, LX.t); cam.position.set(p[0], p[1], p[2]); cam.lookAt(p[3], p[4], p[5]); cam.updateMatrixWorld(); lxDraw(LX.t); }
  const near = cam.near, a = hfMeasure(); let b = null; if (hv("hfnear")) { cam.near = +hv("hfnear"); cam.updateProjectionMatrix(); b = hfMeasure(); cam.near = near; cam.updateProjectionMatrix(); } document.body.dataset.hf = JSON.stringify({ cam: cam.position.toArray().map(Math.round), near, ...a, withNear: b }); }, 100);
// rosecheck: every place counted as known in memory (nothing saved), then what a load does (finalesSync). body[data-rose] = is the rose there,
// its height, the lowest and highest ground under it, and the gap between its base and that highest point
setTimeout(() => {
  if (!HASH.includes("rosecheck")) return;
  ZN.dry = true; const stamp = new Date().toISOString(); for (const z of ZONES) PROGRESS.zones[z.id] ??= stamp; for (const s of SUBS) PROGRESS.subs[s.id] ??= stamp;
  finalesSync(); let lo = 1e9, hi = -1e9;
  for (let x = -ROSE_R; x <= ROSE_R; x += 0.25) for (let z = -ROSE_R; z <= ROSE_R; z += 0.25) { const f = floorAt(ROSE_AT.x + x, ROSE_AT.z + z, 2); lo = Math.min(lo, f); hi = Math.max(hi, f); }
  document.body.dataset.rose = JSON.stringify({ there: !!LX.rose?.visible, y: +ROSE_AT.y.toFixed(3), groundMin: +lo.toFixed(3), groundMax: +hi.toFixed(3), overCobbles: +(ROSE_AT.y - hi - 0.08).toFixed(3), was: "base at 0, top at 0.06 to 0.09: inside the cobbles (0.08)" });
}, 1500);
// secretkey=N: you are put on secret N (1..). body[data-secretkey] = after 1.5 s standing there: is it found (must be false) and what the bottom
// line offers; then the key E is pressed: is it found, and what the queue announced
setTimeout(async () => {
  if (hv("secretkey") == null) return;
  const s = SECRETS[(+hv("secretkey") || 1) - 1], wait = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = performance.now();
  ZN.dry = true; await wait(1200); spin(0.3); player.position.copy(s.at); spin(1.5);
  const out = { secret: s.name, standing: { found: s.found, line: $("#line")?.textContent ?? document.querySelector(".bc")?.textContent ?? "" } };
  dispatchEvent(new KeyboardEvent("keydown", { key: "e", code: "KeyE", bubbles: true })); dispatchEvent(new KeyboardEvent("keyup", { key: "e", code: "KeyE", bubbles: true }));
  out.afterKey = { found: s.found, ann: ANN.cur?.kind ?? null, log: ANN.log.slice(-3) };
  document.body.dataset.secretkey = JSON.stringify(out);
}, 800);
// bedcheck: 3 s of the game where the hash put you, then the beds of the place as the desk would play them, in dB (body[data-beds]; needs snd)
setTimeout(() => {
  if (!HASH.includes("bedcheck")) return;
  spin(3); ambTick(); const a = JSON.parse(document.body.dataset.audio ?? "{}");
  document.body.dataset.beds = JSON.stringify({ keys: a.keys, night: S.isNight, dB: Object.fromEntries(Object.entries(a.beds ?? {}).map(([k, g]) => [k, +(20 * Math.log10(g) + (AUDIO.mean[k] ?? -20)).toFixed(1)])) });
}, 1500);
setTimeout(() => {
  if (!HASH.includes("wincheck")) return;
  const out = { night: S.isNight, opacity: [WIN_LIT.opacity, WIN_DARK.opacity], blending: WIN_LIT.blending === T.AdditiveBlending ? "additive" : "normal" };
  const owner = (s) => { const p = s.X ? V(s.a + s.ww / 2, s.y + 0.5, s.o - s.out * 1.5) : V(s.o - s.out * 1.5, s.y + 0.5, s.a + s.ww / 2); return roomAt(p); };
  const pickWin = (test) => SPILLS.find((s) => { const b = owner(s); return b && test(b); });
  for (const [name, s] of [["house", pickWin((b) => b.kind === "salon")], ["castle", pickWin((b) => b.kind !== "salon" && b.kind !== "private" && Math.abs(b.mid.x) < 60 && Math.abs(b.mid.z) < 60)]]) {
    if (!s) { out[name] = null; continue; }
    const C = s.X ? V(s.a + s.ww / 4, s.y + 0.28, s.o) : V(s.o, s.y + 0.28, s.a + s.ww / 4), // a quarter of the pane: clear of its cross
      n = s.X ? V(0, 0, s.out) : V(s.out, 0, 0), at = (k) => C.clone().addScaledVector(n, k);
    player.position.copy(at(5)).setY(0); spin(1.5);
    const row = { room: owner(s)?.name ?? owner(s)?.kind };
    for (const [dir, from, to] of [["in", at(5), at(-3)], ["out", at(-2.5), at(10)]]) {
      WIN_LIT.visible = WIN_DARK.visible = false; const a = winLum(from, to); WIN_LIT.visible = WIN_DARK.visible = true; const b = winLum(from, to);
      row[dir] = { direct: a[0], glass: b[0], ratio: +(b[0] / Math.max(1, a[0])).toFixed(2), peak: b[1] };
    }
    out[name] = row;
  }
  document.body.dataset.win = JSON.stringify(out);
}, 1500);
// perfcheck: 3 s of the game, then what a frame costs: its logic alone (60 frames not drawn) and a whole frame drawn (8 frames, the GPU's
// work waited for). body[data-perf] = { walkers, figures shown, logicMs, frameMs, tris }. With salons=80&vn=N: a big server's people
setTimeout(() => {
  if (!HASH.includes("perfcheck")) return;
  spin(3); const gl = R.getContext(), real = clk.getDelta; clk.getDelta = () => 0.05;
  frame.noDraw = true; let t0 = performance.now(); for (let i = 0; i < 60; i++) frame(); const logic = (performance.now() - t0) / 60;
  frame.noDraw = false; frame(); gl.finish(); t0 = performance.now(); for (let i = 0; i < 8; i++) { frame(); gl.finish(); } const whole = (performance.now() - t0) / 8;
  clk.getDelta = real;
  document.body.dataset.perf = JSON.stringify({ walkers: walkers.size, shown: villagers.filter((v) => v.parent && v.visible).length, salons: SALONS.length, logicMs: +logic.toFixed(2), frameMs: +whole.toFixed(1), tris: R.info.render.triangles, calls: R.info.render.calls });
}, 1500);
setTimeout(() => { if (HASH.includes("halocheck")) document.body.dataset.halo = JSON.stringify(haloMeasure()); }, 1500);

// axlabels: where the six labels of the links table land on screen at its station
if (HASH.includes("axlabels")) setTimeout(() => { try { spin(1); placeLabels(); } catch (e) { document.body.dataset.axlabels = "ERR " + e.message; return; } document.body.dataset.axlabels = [...document.querySelectorAll(".lb.axis")].map((e) => { const r = e.getBoundingClientRect(); return `${e.textContent}@${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}${getComputedStyle(e).display === "none" || e.hidden ? "(off)" : ""}`; }).join(" | "); }, 3000);
}
