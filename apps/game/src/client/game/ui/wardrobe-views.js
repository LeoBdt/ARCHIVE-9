import { REDUCED, T } from "../engine/boot.js";
import { UNIT, cam, scene, sh } from "../engine/three-setup.js";
import { figVox } from "../actors/figures.js";
import { GRAIN, grainOf } from "../actors/figures-grain.js";
import { WSLOTS } from "../actors/wear-pieces.js";
import { wearFigure } from "../actors/wear-figure.js";
import { wearAnimMove } from "../actors/wear-motion.js";
import { wearPlayerSkin } from "../actors/wear-player.js";
import { stride } from "../actors/people.js";
import { GARDE } from "./wardrobe-game.js";
import { frame } from "../engine/loop.js";
import { html } from "../../ui/html.ts";

/* ---------- the entry and the wardrobe: their 3D (the lit character of a screen, the small pictures of the pieces) ----------
   As on the validated page (choix/onboarding2/50-base.js): a renderer of its own with a clear ground, drawn then copied to each view's canvas,
   the same cameras and the same three lights from the front. It is made when the first screen opens, never before: the game alone has one.
   The characters are the game's (wearFigure, 32-wear-2-figure.js). One that is shown live also gets the grain layer's relief: that layer
   only works on what stands in the game's scene, so between two pictures the character waits there, 500 m under the ground, and comes
   into this file's own scene for the time of its picture. Its moving pieces are moved here (wearAnimMove). A small picture is drawn once,
   with the same drawing printed on it (GRAIN.print), so a face is the same everywhere.
   Nothing here may hold a frame (Léo, 28/12: « l'interface freeze à chaque étape »):
   - a live character outlives its screen: a step, a slot or a click rebuilds the screen's HTML, and the next view takes the same character
     back from a small pool, relief and all, instead of building it again;
   - the small pictures are drawn a few per frame, after the screen is shown (thumb() answers at once with an empty picture that is filled
     in when its turn comes), and kept;
   - warm(): the renderer, its shaders and a first character are made while the loading screen is up (a first visit) or when Options open. */
// the wardrobe's slots with what a view needs: cam (the framing of its pictures), back (shown from behind)
export let GARDE_SLOTS;
// the game's own frame is held (the entry, on black); asked from out here: in there « frame » is the views' own
const gardeHeld = () => !!frame.hold;
export let GARDE_VUES;

export function init() {
/* ---------- the entry and the wardrobe: their 3D (the lit character of a screen, the small pictures of the pieces) ----------
   As on the validated page (choix/onboarding2/50-base.js): a renderer of its own with a clear ground, drawn then copied to each view's canvas,
   the same cameras and the same three lights from the front. It is made when the first screen opens, never before: the game alone has one.
   The characters are the game's (wearFigure, 32-wear-2-figure.js). One that is shown live also gets the grain layer's relief: that layer
   only works on what stands in the game's scene, so between two pictures the character waits there, 500 m under the ground, and comes
   into this file's own scene for the time of its picture. Its moving pieces are moved here (wearAnimMove). A small picture is drawn once,
   with the same drawing printed on it (GRAIN.print), so a face is the same everywhere.
   Nothing here may hold a frame (Léo, 28/12: « l'interface freeze à chaque étape »):
   - a live character outlives its screen: a step, a slot or a click rebuilds the screen's HTML, and the next view takes the same character
     back from a small pool, relief and all, instead of building it again;
   - the small pictures are drawn a few per frame, after the screen is shown (thumb() answers at once with an empty picture that is filled
     in when its turn comes), and kept;
   - warm(): the renderer, its shaders and a first character are made while the loading screen is up (a first visit) or when Options open. */
// the wardrobe's slots with what a view needs: cam (the framing of its pictures), back (shown from behind)
GARDE_SLOTS = WSLOTS.map((sl) => ({ ...sl, cam: { hair: "head", beard: "head", glasses: "head", head: "head", top: "torso", legs: "legs", shoes: "legs", extra: "torso", back: "torso" }[sl.id], back: sl.id === "back" }));
GARDE_VUES = (() => {
  const DPR = Math.min(2, Math.max(1, Math.round(devicePixelRatio || 1)));
  // the biggest view of the two screens is 380 × 440 CSS px (the entry's character); 680: the page's own size, kept
  let RW = 680 * DPR, RH = 680 * DPR;
  // a view larger than that (entry/, on a large window): the renderer grows to it, once
  const grow = (w, h) => { if (w <= RW && h <= RH) return; RW = Math.max(RW, w); RH = Math.max(RH, h); R2.setSize(RW, RH, false); };
  let R2 = null, park = null, running = false;
  // the longest each kind of work took since the last reset, ms (the test hook reads it: body[data-gperf], 87-garde-3-jeu.js)
  const PERF = { take: 0, draw: 0, thumb: 0, pump: 0, frame: 0 }, clock = (k, t0) => { PERF[k] = Math.max(PERF[k], performance.now() - t0); };
  const r2 = () => { if (!R2) { R2 = new T.WebGLRenderer({ canvas: document.createElement("canvas"), antialias: true, alpha: true, powerPreference: "low-power" }); R2.setPixelRatio(1); R2.setSize(RW, RH, false); R2.setClearColor(0x000000, 0); park = new T.Group(); park.position.y = -500; scene.add(park); } return R2; };
  // [fov, camera x y z, look at x y z]
  const CAMS = { body: [28, 0, 1.4, 6.3, 0, 0.93, 0], duo: [28, 0, 1.5, 6.7, 0, 1.06, 0], head: [28, 0, 1.85, 3.3, 0, 1.72, 0], torso: [28, 0, 1.3, 3.6, 0, 1.12, 0], legs: [28, 0, 0.75, 3.5, 0, 0.45, 0] };
  // « head+1.3 »: the same view, 1.3 times nearer
  const camOf = (key, aspect) => { const [name, near] = key.split("+"), [fov, x, y, z, lx, ly, lz] = CAMS[name]; const c = new T.PerspectiveCamera(fov, aspect, 0.5, 80); if (near) { c.zoom = +near; c.updateProjectionMatrix(); } c.position.set(x, y, z); c.lookAt(lx, ly, lz); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert(); return c; };
  const lit = () => { const sc = new T.Scene(); sc.add(new T.HemisphereLight(0xffffff, 0x445533, 1.1)); const sun = new T.DirectionalLight(0xffffff, 1.6); sun.position.set(3, 6, 5); sc.add(sun); sc.add(new T.AmbientLight(0xffffff, 0.35)); return sc; };
  function mkFig(s, plinth, live) {
    const holder = new T.Group(), fig = wearFigure(s);
    if (live) grainOf(fig); else GRAIN.print(fig);
    holder.add(fig);
    // on the booth's meadow the character stands on its own shadow, no plinth
    if (plinth === "ground") holder.add(figVox().box(-0.5, -0.03, -0.32, 1, 0.02, 0.64, "#4f7d38").build());
    else if (plinth) holder.add(figVox().box(-0.6, -0.14, -0.6, 1.2, 0.14, 1.2, plinth).box(-0.68, -0.2, -0.68, 1.36, 0.06, 1.36, sh(plinth, 0.7)).build());
    return { holder, fig };
  }
  // a live figure leaves the game's scene: the grain layer frees what it made for it; the rest is the boxes' own geometry
  // The pool: the live characters of the screen that has just been replaced, by skin and plinth. 4: the most two screens in a row show
  // (two on the entry's widest step, one in the wardrobe, and the one a change of skin has just left).
  const POOL = new Map();
  const take = (s, plinth) => { const k = JSON.stringify(s) + "|" + plinth, f = POOL.get(k); if (f) { POOL.delete(k); return f; } const t0 = performance.now(), n = mkFig(s, plinth, true); n.key = k; clock("take", t0); return n; };
  const give = (f) => {
    if (!f.key || POOL.has(f.key)) return drop(f);
    f.holder.position.set(0, 0, 0); f.holder.rotation.set(0, 0, 0); f.fig.userData.limbs?.[3].rotation.set(0, 0, 0); park.add(f.holder); POOL.set(f.key, f);
    if (POOL.size > 4) { const [k0, f0] = POOL.entries().next().value; POOL.delete(k0); drop(f0); }
  };
  const sweep = () => { for (const v of VIEWS) if (!v.cv.isConnected) { for (const f of v.figs) give(f); VIEWS.delete(v); } };
  // the screens are closed: nothing is kept in the game's scene
  const rest = () => { sweep(); for (const f of POOL.values()) drop(f); POOL.clear(); };
  const drop = (f) => { f.holder.removeFromParent(); const g = f.fig.userData.grain; if (g) { GRAIN.free(g, true); GRAIN.live.delete(g); } f.holder.traverse((o) => o.geometry !== UNIT && o.geometry?.dispose()); };
  const blit = (ctx, w, h) => { ctx.clearRect(0, 0, w, h); ctx.drawImage(R2.domElement, 0, RH - h, w, h, 0, 0, w, h); };
  const VIEWS = new Set();
  // the wave: the arm goes up beside the head, not out (Léo, 27/12)
  const WAVE = [2.05, 0.28];
  const cvs = (name, w, h, cls = "") => html`<canvas class="v3 ${cls}" data-v="${name}" width="${w * DPR}" height="${h * DPR}" data-css="width:${w}px;height:${h}px"></canvas>`;
  // The character faces the player and sways a little. Drag turns it, double click lets it go.
  // a live view on the canvas data-v=name of host. figs: [{ s: skin, x }]. o: cam, plinth, drag, yaw (fixed), walk, wave, hop, spin
  function v3(host, name, figs, o = {}) {
    const cv = host.querySelector(`canvas[data-v="${name}"]`); if (!cv) return null;
    // entry/ brings its own: o.scene (what the character stands in), o.camera (moved by o.frame, each picture), o.turn (how it stands)
    r2(); grow(cv.width, cv.height); sweep(); const sc = o.scene ?? lit(), cam2 = o.camera ?? camOf(o.cam ?? "body", cv.width / cv.height);
    const v = { cv, ctx: cv.getContext("2d"), figs: [], o, yaw: o.yaw ?? null, t0: performance.now() / 1000 };
    v.set = (list) => {
      for (const f of v.figs) give(f);
      v.figs = list.map((d) => { const f = take(d.s, o.plinth); f.holder.position.x = d.x ?? 0; park.add(f.holder); return f; });
      v.draw(performance.now() / 1000);
    };
    v.draw = (t) => {
      const dt = t - v.t0, t0 = performance.now();
      v.figs.forEach((f, j) => { f.holder.rotation.y = v.yaw ?? (o.spin ? dt * 1.6 : o.turn ? o.turn(t, j) : 0.3 + 0.45 * Math.sin(t * 0.7 + j)); stride(f.fig, t * 5 + j, o.walk ?? 0.3);
        // a new screen: the character hops once (two small jumps, 0.5 s), nothing else moves
        if (o.hop) { const k = dt - j * 0.08; f.holder.position.y = k > 0 && k < 0.5 ? Math.abs(Math.sin(k * Math.PI * 4)) * 0.16 * (1 - k * 2) : 0; }
        // a wave of the right arm: 2 s every 6 s, starting when the view opens
        if (o.wave) { const k = (t - v.t0) % 6, L = f.fig.userData.limbs; if (L) L[3].rotation.z = k < 2 ? WAVE[0] + Math.sin(k * 10) * WAVE[1] : 0; }
        if (!REDUCED) for (const a of f.fig.userData.wanim) wearAnimMove(a, t);
        sc.add(f.holder); });
      o.frame?.(v, t);
      R2.setViewport(0, 0, cv.width, cv.height); R2.render(sc, cam2); blit(v.ctx, cv.width, cv.height);
      for (const f of v.figs) park.add(f.holder);
      clock("draw", t0);
    };
    VIEWS.add(v); v.set(figs);
    if (!running) { running = true; requestAnimationFrame(frame); }
    return v;
  }
  // drag on a view turns its character (the events come from the gate, 87-garde-3-jeu.js)
  let drag = null;
  function pointer(e, target) {
    if (e.type === "pointerdown") { const v = [...VIEWS].find((x) => x.cv === target && x.o.drag); if (v) drag = { v, x0: e.clientX, y0: v.yaw ?? v.figs[0]?.holder.rotation.y ?? 0 }; }
    else if (e.type === "pointermove") { if (drag) drag.v.yaw = drag.y0 + (e.clientX - drag.x0) * 0.012; }
    else if (e.type === "pointerup" || e.type === "pointercancel") drag = null;
    else if (e.type === "dblclick") { const v = [...VIEWS].find((x) => x.cv === target && x.o.drag); if (v) v.yaw = null; }
  }
  /* A still picture of a character (tiles, lists): drawn once, kept (a blob: URL). A tile weighs a few kB: 700 of them stay under a few MB.
     thumb() always answers at once with a URL for an <img src>. A picture not drawn yet gets an empty one (a transparent GIF with a number
     after « # »), and waits in a line; the line is drawn a few per frame, the newest screen's first. When a picture is ready every
     <img> that carries its empty URL (in the page and in the entry's own root) gets the real one, and the window hears « garde-thumb »
     with detail { was, url }, for whoever put the URL somewhere else. Asked again later, the same picture is the real URL at once. */
  const TH = new Map(), TQ = []; let lane = "", thIdle = false, thScene = null, thN = 0, thPass = 0, thOpen = false, thRun = false;
  const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  function thumb(s, key, w, h, cam = "body", yaw = 0.5) {
    // (700: the wardrobe and the shop for one look are 220 pictures, for three looks 660)
    const k = [key, w, h, cam, yaw, GRAIN.mode() === "a"].join("|"); let u = TH.get(k);
    if (u) { const j = !lane && u.startsWith(BLANK) && TQ.find((q) => q.k === k && q.lane); if (j) { j.lane = ""; j.pass = pass(); TQ.push(...TQ.splice(TQ.indexOf(j), 1)); turn(); } return u; } // (asked ahead, wanted now)
    if (TH.size > 700) { TH.clear(); for (const j of TQ) TH.set(j.k, j.u); }
    u = BLANK + "#" + ++thN; TH.set(k, u); TQ.push({ k, u, s: JSON.parse(JSON.stringify(s)), w, h, cam, yaw, lane, pass: lane ? 0 : pass() }); turn();
    return u;
  }
  // all that is asked in one go (one screen being written) is one pass
  const pass = () => { if (!thOpen) { thOpen = true; thPass++; queueMicrotask(() => (thOpen = false)); } return thPass; };
  const turn = () => {
    if (!thRun && TQ.some((j) => !j.lane)) { thRun = true; requestAnimationFrame(thPump); }
    if (!thIdle && TQ.some((j) => j.lane)) { thIdle = true; idle(thAhead); }
  };
  /* The pictures of a screen that is not open yet, asked by `ask` (it calls thumb()): one at a time, when the browser has nothing to do, a tenth of a second
     apart at most when it never rests. Asked again under the same name, those of the time before that were not drawn are forgotten. */
  const idle = (f) => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 100 }) : setTimeout(f, 50));
  function ahead(name, ask) { for (let i = TQ.length - 1; i >= 0; i--) if (TQ[i].lane === name) { TH.delete(TQ[i].k); TQ.splice(i, 1); } lane = name; try { ask(); } finally { lane = ""; } }
  function thAhead() { const i = thRun ? -1 : TQ.findIndex((j) => j.lane); if (i >= 0) thDraw(TQ.splice(i, 1)[0]); thIdle = false; turn(); }
  function thDraw(j) {
    const t0 = performance.now(); r2(); thScene ??= lit();
    const f = mkFig(j.s, null, false); f.holder.rotation.y = j.yaw; thScene.add(f.holder);
    const W = j.w * DPR, H = j.h * DPR; R2.setViewport(0, 0, W, H); R2.render(thScene, camOf(j.cam, j.w / j.h));
    // The picture leaves the renderer as a bitmap and becomes a file in the browser's own time: nothing here waits for the graphics card
    // (reading pixels back at once, toDataURL or a copy to a small canvas, holds this frame until the card has finished the world's).
    createImageBitmap(R2.domElement, 0, RH - H, W, H).then((bm) => {
      const cv = document.createElement("canvas"); cv.width = W; cv.height = H; cv.getContext("bitmaprenderer").transferFromImageBitmap(bm);
      cv.toBlob((b) => {
        const url = URL.createObjectURL(b);
        if (TH.get(j.k) === j.u) TH.set(j.k, url);
        for (const root of [document, GARDE.root]) if (root) for (const im of root.querySelectorAll(`img[src="${j.u}"]`)) im.src = url;
        dispatchEvent(new CustomEvent("garde-thumb", { detail: { was: j.u, url } }));
      });
    });
    drop(f);
    clock("thumb", t0);
  }
  // 6 ms of pictures a frame (a third of a frame at 60 a second), one at least; the newest pass first, in the order it was asked
  function thPump() {
    const t0 = performance.now();
    const next = () => { let at = -1; for (let i = 0; i < TQ.length; i++) if (!TQ[i].lane && (at < 0 || TQ[i].pass > TQ[at].pass)) at = i; return at; };
    let i = next(); while (i >= 0) { thDraw(TQ.splice(i, 1)[0]); i = next(); if (performance.now() - t0 > 6) break; }
    clock("pump", t0); if (i >= 0) requestAnimationFrame(thPump); else { thRun = false; turn(); }
  }
  // Before the first screen: the renderer, the shaders of a flat character and of one with its relief (the player's own, which then waits
  // in the pool: the wardrobe opens on it). The relief comes from the grain layer over the next frames: it is drawn here as it comes.
  let warmed = false;
  function warm() {
    if (warmed) return; warmed = true; r2(); thScene ??= lit();
    const live = take(wearPlayerSkin(), "ground"), c = camOf("body", 1); let n = 0;
    thumb(wearPlayerSkin(), "warm", 16, 16); // a first small picture, by the same road as the others
    const sc = lit(), step = () => {
      if (!live.key || VIEWS.size) return give(live); // a screen opened meanwhile: it draws for itself
      sc.add(live.holder); R2.setViewport(0, 0, 16, 16); R2.render(sc, c); park.add(live.holder);
      // 90 frames at most: the relief of one figure is built in a few (4 ms a frame, 31-zz-grain.js)
      if (++n < 90 && !live.fig.userData.grain?.D) requestAnimationFrame(step); else give(live);
    };
    park.add(live.holder); requestAnimationFrame(step);
  }
  function frame(now) {
    const t = now / 1000, t0 = performance.now();
    sweep();
    // on black the game's own frame is held: the grain layer, which builds the characters' relief from it, is turned by hand
    if (gardeHeld()) GRAIN.tick(cam);
    for (const v of VIEWS) {
      const r = v.cv.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
      v.draw(t);
    }
    clock("frame", t0); if (VIEWS.size) requestAnimationFrame(frame); else running = false;
  }
  return { DPR, cvs, v3, thumb, ahead, VIEWS, pointer, warm, rest, PERF };
})();
}
