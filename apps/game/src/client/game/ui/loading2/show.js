import { Scene } from "./scene.js";
import { moment } from "./hour.js";
import { STEPS } from "./layout.js";
import { BUILD_S } from "./pace.js";
import { Pen, bayer, clamp, draws, mix, pen } from "./pixels.js";

/* ---------- the picture: ARCHIVE-9 in front of its archives, the kingdom taking shape behind its visor ----------
   Its own clock, its own canvas: it runs in a worker (worker.js), so it goes on while the page's thread builds the world. What it is told:
   which step runs, how much of that step's code has run, how many sounds are there. What shows never runs ahead of that; it only catches up. */
const K = { ink: "#0a0a0d", visor: "#16161c", shell: "#2b2b35", hi: "#3e3e4b", lo: "#1f1f28", line: "#e9e9ee", grey: "#6b6b78", red: "#ff4757", dark: "#5c1420", amber: "#ffc46b" };
const LEAVE_S = [0.42, 1.02]; // into the eye, then the picture falls apart over the world
const ease = (t) => t * t * (3 - 2 * t);

export class Show {
  constructor(canvas, { L, date, sky, still, full }) {
    this.cv = canvas; this.c = pen(canvas); this.sky = moment(new Date(date), sky); this.still = still; this.full = full;
    this.real = Object.fromEntries(STEPS.map((s) => [s, 0])); this.shown = { ...this.real }; this.snd = [0, 1, 0]; this.t0 = null; this.last = 0; this.over = {};
    this.look = [0, 0]; this.px = 0; this.py = 0; this.light = 0; this.wake = 0; this.eye = null; this.left = null; this.failed = false; this.isReady = false;
    this.size(L);
  }
  size(L) {
    this.L = L; if (this.cv.width !== L.W || this.cv.height !== L.H) { this.cv.width = L.W; this.cv.height = L.H; } this.c.imageSmoothingEnabled = false; this.eye = null;
    this.view = this.shot = null; this.scene = this.full || this.still ? new Scene(L, this.sky, this.full) : null; if (!this.full) { this.paintWall(); this.paintHead(); }
  }
  /* --- the archives behind: a drawer for each sound --- */
  paintWall() {
    const { W, H, head } = this.L, p = new Pen(W, H), dw = 19, dh = 12, r = draws(4); p.r(0, 0, W, H, "#101016"); this.drawers = [];
    const ox = Math.floor((W % dw) / 2) - dw, oy = Math.floor((H % dh) / 2) - dh, cx = head.x + head.w / 2, cy = head.y + head.h / 2;
    for (let j = 0; oy + j * dh < H; j++) for (let i = 0; ox + i * dw < W; i++) {
      const x = ox + i * dw, y = oy + j * dh; if (i % 4 === 0) p.r(x - 1, y, 2, dh, "#08080b");
      const tone = ["#1d1d26", "#20202a", "#1a1a23"][Math.floor(r() * 3)]; p.r(x + 2, y + 1, dw - 3, dh - 2, tone).r(x + 2, y + 1, dw - 3, 1, "#2c2c38").r(x + 2, y + dh - 2, dw - 3, 1, "#13131a"); p.r(x + 6, y + 4, 8, 3, "#3a3a46").r(x + 9, y + 8, 2, 1, "#4a4a56");
      const seen = x > -dw + 6 && x + 8 < W && (x + 4 < head.x - 2 || x + dw - 4 > head.x + head.w + 2 || y + 4 < head.y || y > head.y + head.h);
      if (seen && y > -4) this.drawers.push({ x, y, d: Math.hypot((x + 9 - cx) / head.w, (y - cy) / head.h) + r() * 0.35, at: null });
    }
    this.drawers.sort((a, b) => a.d - b.d); this.wall = p; this.openTo(true);
    // what the visor throws on the drawers, in steps
    const g = new Pen(W, H), col = mix(this.sky.sky[1], this.sky.sky[2], 0.5); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dx = Math.max(0, Math.abs(x - cx) - head.w / 2 + 8), dy = Math.max(0, Math.abs(y - cy) - head.h / 2 + 8), q = 1 - Math.hypot(dx, dy) / 78; if (q > 0) { g.c.fillStyle = col; g.c.globalAlpha = Math.ceil(q * 5) / 5; g.c.fillRect(x, y, 1, 1); } }
    this.glow = g.cv;
  }
  // the drawers that hold a sound that is there: a light inside, the label to be read. A sound that did not load leaves its own shut
  openTo(at_once) {
    const [n, of] = this.snd, want = Math.floor((this.drawers.length * n) / of), p = this.wall;
    for (let i = 0; i < want; i++) { const d = this.drawers[i]; if (d.at !== null) continue; d.at = at_once ? -9 : this.now + (i % 7) * 0.03; const { x, y } = d; p.r(x + 2, y + 1, 16, 10, "#2a2730").r(x + 2, y + 1, 16, 1, "#7a5630").r(x + 2, y + 10, 16, 1, "#1a181f").r(x + 6, y + 4, 8, 3, "#a89d84").r(x + 7, y + 5, 5, 1, "#5e5647").r(x + 9, y + 8, 2, 1, "#ffc46b"); }
  }
  /* --- the head --- */
  paintHead() {
    const { W, H, head: h, v, slot, m } = this.L, p = new Pen(W, H), b = (x, y, w, hh, c) => p.r(x, y, w, hh, c), cx = h.x + h.w / 2;
    // shoulders and neck
    const ny = h.y + h.h, sw = Math.min(W - 8, h.w * 0.74); b(cx - 34, ny, 68, 12, K.ink).r(cx - 32, ny, 64, 12, K.lo); for (let j = 2; j < 12; j += 3) b(cx - 32, ny + j, 64, 1, "#34343f");
    for (let j = 0; ny + 10 + j < H; j++) { const w = sw + Math.min(j, 6) * 4 - 24; b(cx - w / 2 - 2, ny + 10 + j, w + 4, 1, K.line).r(cx - w / 2, ny + 10 + j, w, 1, j < 1 ? K.line : j < 4 ? K.hi : K.shell); } b(cx - sw / 2 + 12, ny + 8, sw - 24, 2, K.line);
    const plate = (s, px, y, pw) => { if (s < 0) { for (let j = 0; j < 6; j++) b(px, y + 2 + j * 5, pw, 3, K.ink).r(px, y + 5 + j * 5, pw, 1, K.hi); } else { b(px, y + 1, pw, 26, K.grey).r(px + 1, y + 2, pw - 2, 24, K.lo); for (const [i, c] of [K.red, K.amber, "#3ddc84"].entries()) b(px + 5 + i * 9, y + 7, 5, 5, K.ink).r(px + 6 + i * 9, y + 8, 3, 3, mix(c, K.lo, 0.35)); b(px + 5, y + 17, pw - 10, 4, K.ink); for (let i = 0; i < (pw - 12) / 3; i++) b(px + 6 + i * 3, y + 18, 1, 2, "#8d8d98"); } };
    { const y = ny + 18, a = sw / 2 - 22; for (const s of [-1, 1]) { b(cx + s * a, y - 4, 2, H, K.ink).r(cx + s * a + (s < 0 ? -1 : 2), y - 4, 1, H, K.hi); // the arms
      const px = s < 0 ? cx - a + 8 : slot.x + slot.w + 8, pw = s < 0 ? slot.x - 8 - px : cx + a - 8 - px; if (pw < 16) continue; plate(s, px, y, pw); }
      // a narrow window: the paper takes the whole chest, they go under it
      const under = slot.y + this.L.ticket + 12; if (cx - a + 8 + 16 > slot.x - 8 && H - under > 50) { const pw = Math.min(46, a - 16); plate(-1, cx - a + 12, under, pw); plate(1, cx + a - 10 - pw, under, pw); } }
    // ears: two bolts, a red light in each
    for (const s of [-1, 1]) { const x = s < 0 ? h.x - 10 : h.x + h.w, y = v.y + v.h * 0.28, eh = v.h * 0.44, o = s < 0 ? 0 : 6; b(x - (s < 0 ? 2 : 0), y - 2, 12, eh + 4, K.line).r(x, y, 10, eh, K.shell).r(x, y, 10, 2, K.hi).r(x + o, y + 3, 4, eh - 6, K.lo); b(x + (s < 0 ? 5 : 2), y + 5, 3, eh - 10, K.ink); }
    // the shell, corners cut in steps
    const box = (x, y, w, hh, c, cut) => { b(x + cut, y, w - 2 * cut, hh, c); for (let i = 0; i < cut; i += 2) { const e = cut - i, bh = hh - 2 * e; b(x + i, y + e, 2, bh, c).r(x + w - i - 2, y + e, 2, bh, c); } };
    box(h.x - 2, h.y - 2, h.w + 4, h.h + 4, K.ink, 8); box(h.x, h.y, h.w, h.h, K.line, 6); box(h.x + 2, h.y + 2, h.w - 4, h.h - 4, K.shell, 4); b(h.x + 8, h.y + 2, h.w - 16, 2, K.hi).r(h.x + 6, h.y + h.h - 5, h.w - 12, 3, K.lo);
    p.dots(h.x + 4, h.y + h.h - 12, h.w - 8, 7, K.lo, 0.4); for (const x of [h.x + 7, h.x + h.w - 10]) for (const y of [h.y + 8, h.y + h.h - 13]) b(x, y, 3, 3, K.grey).r(x + 1, y + 1, 1, 1, K.ink);
    // the plate its name is on
    { const w = Math.min(h.w - 26, 172); b(cx - w / 2, h.y + 4, w, 12, K.grey).r(cx - w / 2 + 1, h.y + 5, w - 2, 11, K.ink); }
    // the antenna's stem
    b(cx - 7, h.y - 4, 14, 4, K.line).r(cx - 5, h.y - 2, 10, 4, K.grey).r(cx - 2, h.y - 10, 4, 7, K.line).r(cx - 1, h.y - 10, 2, 8, K.grey);
    // the visor's rim, the hole, the shine kept on the glass
    b(v.x - 4, v.y - 4, v.w + 8, v.h + 8, K.ink).r(v.x - 3, v.y - 3, v.w + 6, v.h + 6, K.grey).r(v.x - 3, v.y + v.h + 1, v.w + 6, 2, "#8d8d9c").r(v.x - 1, v.y - 1, v.w + 2, v.h + 2, K.ink); p.c.clearRect(v.x, v.y, v.w, v.h);
    for (const [x, y] of [[0, 0], [v.w - 2, 0], [0, v.h - 2], [v.w - 2, v.h - 2]]) b(v.x + x, v.y + y, 2, 2, K.ink); p.c.fillStyle = "#0a0a0d66"; p.c.fillRect(v.x, v.y, v.w, 2); p.c.fillRect(v.x, v.y + 2, 2, v.h - 2);
    // the mouth's plate and the slot the paper comes out of
    b(m.x + 2, m.y + 3, m.w - 4, m.h - 2, K.lo); b(slot.x - 3, slot.y - 2, slot.w + 6, 6, K.grey).r(slot.x - 2, slot.y - 1, slot.w + 4, 4, K.ink);
    this.head = p.cv;
  }
  tell(m) {
    if (m.k === "at") this.real[m.step] = Math.max(this.real[m.step], m.v);
    else if (m.k === "now") { this.cur = m.step; }
    else if (m.k === "snd") { this.snd = [m.n, m.of, m.lost]; this.real.sounds = (m.n + m.lost) / m.of; if (this.drawers) this.openTo(false); }
    else if (m.k === "look") this.look = [m.x, m.y];
    else if (m.k === "ready") this.isReady = true;
    else if (m.k === "heard") this.heardAt = this.now ?? 0;
    else if (m.k === "fail") this.failed = true;
    else if (m.k === "size") this.size(m.L);
    else if (m.k === "leave") { this.left = this.now; for (const s of STEPS) this.shown[s] = 1; this.light = 1; }
    else if (m.k === "skip" && this.left !== null) this.left = Math.min(this.left, this.now - LEAVE_S[0] - 0.4);
  }
  // one picture. Returns true once nothing of it is left on screen
  frame(ms) {
    this.t0 ??= ms; const now = (this.now = (ms - this.t0) / 1000), dt = Math.min(0.1, now - this.last), S = this.shown; this.last = now;
    // the robot first, alone: the page's thread may be busy for a second right after, and it has to be there by then. The kingdom is painted at the next picture
    if (!this.scene && this.seen) this.scene = new Scene(this.L, this.sky); this.seen = true;
    // each step shows once the one before it stands
    let free = true; for (const s of STEPS) { if (s === "sounds") { S[s] = this.real[s]; continue; } if (free) S[s] = this.still ? this.real[s] : Math.min(this.real[s], S[s] + (dt / BUILD_S) * (this.isReady ? 1.6 : 1)); if (S[s] < 1) free = false; }
    if (S.image >= 1) this.light = this.still ? 1 : Math.min(1, this.light + dt / 0.7);
    this.wake = this.still ? 1 : clamp(now / 0.5); this.px += (this.look[0] - this.px) * Math.min(1, dt * 5); this.py += (this.look[1] - this.py) * Math.min(1, dt * 5);
    if (this.left !== null) return this.leave(now);
    if (this.full) { this.scene.draw(this.c, now, S, this.light, this.px, this.still); return false; }
    this.front(this.c, now, true); return false;
  }
  front(c, now, scene) {
    const { L } = this, { v } = L, S = this.shown, open = S.engine >= 1 && this.scene ? (this.lid = this.still ? 1 : Math.min(1, (this.lid ?? 0) + 0.06)) : 0;
    c.drawImage(this.wall.cv, 0, 0); this.drawersMove(c, now);
    c.globalAlpha = (0.05 + 0.13 * clamp((S.engine + S.land + S.castle + S.around) / 4) + 0.1 * this.light) * (this.failed ? 0.3 : 1); c.drawImage(this.glow, 0, 0); c.globalAlpha = 1;
    if (scene) {
      c.save(); c.beginPath(); c.rect(v.x, v.y, v.w, v.h); c.clip(); c.fillStyle = K.ink; c.fillRect(v.x, v.y, v.w, v.h);
      if (open > 0 && !this.failed) { const h = Math.round((v.h * ease(open)) / 4) * 4; c.beginPath(); c.rect(v.x, v.y + (v.h - h) / 2, v.w, h); c.clip(); this.scene.draw(c, now, S, this.light, this.px, this.still); }
      c.restore(); c.save(); c.beginPath(); c.rect(v.x, v.y, v.w, v.h); c.clip(); this.drawEye(c, now); c.restore();
    }
    c.drawImage(this.head, 0, 0); this.headMoves(c, now);
  }
  // one drawer or two slide out and back while it works
  drawersMove(c, now) {
    if (this.still) return; for (const d of this.drawers) { if (d.at === null || d.at < -1) continue; const t = now - d.at; if (t > 0.5) { d.at = -9; continue; } if (t < 0) continue; const o = t < 0.1 ? 1 : t < 0.36 ? 2 : 1; c.fillStyle = "#ffe2a4"; c.fillRect(d.x + 2, d.y + 1, 16, 1 + o); c.fillStyle = "#e09a3e"; c.fillRect(d.x + 2, d.y + 1 + o, 16, 1); c.drawImage(this.wall.cv, d.x + 2, d.y + 2, 16, 9, d.x + 2, d.y + 2 + o, 16, 9); }
  }
  /* --- the eye: a wide slit in the dark, then a gaze over what is being built, then the eye of the keep --- */
  drawEye(c, now) {
    const { v } = this.L, S = this.shown, sc = this.scene; let to;
    if (this.failed) { this.eyeBroken(c, now); return; }
    if (S.engine < 1 || !sc) to = [v.x + v.w / 2 + this.look[0] * v.w * 0.1 + (this.still ? 0 : Math.sin(now * 1.9) * v.w * 0.13), v.y + v.h / 2 + this.look[1] * 3, v.w * 0.46, Math.round(v.h * 0.15)];
    else if (S.castle < 1) { const w = S.land < 1 ? Math.sin(now * 2.3) * v.w * 0.3 : Math.sin(now * 3.1) * 46 * sc.k; to = [sc.cx + (this.still ? 0 : w), v.y + v.h * 0.16, v.w * 0.13, Math.max(4, Math.round(v.h * 0.05))]; }
    else to = [sc.eye.x + sc.eye.w / 2 - Math.round(this.px * 3.1) + this.px * 1.6, sc.eye.y + sc.eye.h / 2, sc.eye.w * 0.68, Math.max(2, Math.round(sc.eye.h * 0.36))];
    const e = (this.eye ??= [...to]), q = this.still ? 1 : S.engine < 1 ? 0.12 : 0.16; if (!sc && S.engine >= 1) return; for (let i = 0; i < 4; i++) e[i] += (to[i] - e[i]) * q;
    const shut = this.still ? 0 : now - (this.heardAt ?? -9) < 0.12 || now % 4.3 < 0.09 || (now % 4.3 > 0.2 && now % 4.3 < 0.26), woke = clamp((now - 0.1) / 0.35), w = Math.round(e[2] * (S.engine < 1 && !this.still ? 0.25 + 0.75 * ease(woke) : 1)), h = shut ? 1 : Math.max(2, Math.round(e[3])), x = Math.round(e[0] - w / 2), y = Math.round(e[1] - h / 2);
    if (S.engine < 1) for (let j = -9; j < h + 9; j++) for (let i = -12; i < w + 12; i++) { const d = Math.hypot(Math.max(0, -i, i - w), Math.max(0, -j, j - h)); if (d > 0 && d < 12 && bayer(x + i, y + j) < 0.34 - d * 0.03) { c.fillStyle = K.dark; c.fillRect(x + i, y + j, 1, 1); } }
    else if (S.castle < 1) { // the gaze: what it falls on is what is being laid
      const hz = sc.hz + 4; for (let j = y + h + 1; j < hz; j++) { const s = w * (0.5 + (j - y) * 0.012); if ((j - Math.floor(now * 22)) % 4 === 0) { c.fillStyle = "#ff475799"; c.fillRect(Math.round(e[0] - s), j, Math.round(2 * s), 1); } else { c.fillStyle = "#ff47571f"; c.fillRect(Math.round(e[0] - s), j, Math.round(2 * s), 1); } }
      c.fillStyle = K.ink; c.fillRect(x - 2, y - 2, w + 4, h + 4);
    }
    c.fillStyle = K.red; c.fillRect(x, y, w, h); if (h > 5) { c.fillStyle = "#ff8a94"; c.fillRect(x + 2, y + 1, w - 4, 1); c.fillStyle = "#c22f40"; c.fillRect(x, y + h - 1, w, 1); }
  }
  // nothing will come: the visor is dark, two crosses where it looked
  eyeBroken(c, now) {
    const { v } = this.L, z = Math.max(2, Math.round(v.h / 26)), y = Math.round(v.y + v.h / 2 - z * 2.5); c.fillStyle = "#1c1c24"; for (let j = v.y + 1; j < v.y + v.h; j += 3) c.fillRect(v.x, j, v.w, 1);
    c.fillStyle = K.red; for (const s of [-1, 1]) { const x = Math.round(v.x + v.w / 2 + s * v.w * 0.17 - z * 2.5); for (let i = 0; i < 5; i++) { c.fillRect(x + i * z, y + i * z, z, z); c.fillRect(x + (4 - i) * z, y + i * z, z, z); } }
    if (!this.still && now % 3 < 0.12) { c.fillStyle = "#2b2b35"; c.fillRect(v.x, v.y + ((now * 900) % v.h), v.w, 2); }
  }
  headMoves(c, now) {
    const { head: h, v, m } = this.L, cx = h.x + h.w / 2, on = this.failed ? false : this.isReady || this.still || now % 1.1 < 0.62, R = (x, y, w, hh, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(hh)); };
    R(cx - 5, h.y - 15, 10, 7, K.line); R(cx - 4, h.y - 14, 8, 5, on ? K.red : K.dark); if (on) { R(cx - 3, h.y - 13, 2, 1, "#ffb0b8"); for (let j = -9; j < 14; j++) for (let i = -14; i < 14; i++) { const d = Math.hypot(i, (j - 2) * 1.2); if (d > 6 && d < 13 && bayer(i + 20, j + 20) < 0.36 - d * 0.025) R(cx + i, h.y - 14 + j, 1, 1, K.red); } }
    for (const s of [-1, 1]) { const eh = v.h * 0.44 - 10, q = Math.round(clamp(this.snd[0] / this.snd[1]) * eh); R(s < 0 ? h.x - 5 : h.x + h.w + 2, v.y + v.h * 0.28 + 5 + eh - q, 3, q, K.amber); }
    // the shine on the glass: two slanted strokes, one pixel in two
    for (let j = 3; j < v.h * 0.5; j++) for (const [o, w] of [[v.w - 26, 7], [v.w - 14, 3]]) { c.fillStyle = "#ffffff16"; c.fillRect(v.x + o - (j >> 1) * 2, v.y + j, w, 1); }
    // the mouth: a tooth a step, filled by what has run
    // ready: the voice, on either side of the way in
    if (this.isReady && !this.failed) { const bw = this.L.button * 21 / this.L.u, x1 = m.x + 5, x2 = cx - bw / 2 - 7, mid = m.y + 3 + (m.h - 2) / 2, n = Math.floor((x2 - x1) / 4); for (let i = 0; i < n; i++) { const a = this.still ? 0.4 + 0.4 * Math.sin(i * 0.9) : Math.abs(Math.sin(now * 2.1 + i * 0.55) * Math.sin(now * 0.9 - i * 0.21)), hh = 2 + 2 * Math.round(a * (m.h - 12) * 0.36); for (const x of [x2 - i * 4 - 2, m.x + m.w - (x2 - m.x) + i * 4]) R(x, mid - hh / 2, 2, hh, i > n * 0.66 ? K.grey : i > n * 0.33 ? "#a9a9b8" : K.line); } }
    if (this.isReady || this.failed) return; const n = STEPS.length, gap = 3, w = Math.floor((m.w - 8 - gap * (n - 1)) / n), x0 = Math.round(m.x + (m.w - (w * n + gap * (n - 1))) / 2), hh = Math.max(7, Math.round(m.h * 0.3)), at = STEPS.findIndex((s) => this.real[s] < 1);
    STEPS.forEach((s, i) => { const x = x0 + i * (w + gap), y = m.y + 5, r = this.real[s]; R(x, y, w, hh, K.line); R(x + 1, y + 1, w - 2, hh - 2, r >= 1 ? K.line : K.ink); if (r >= 1) { R(x + 1, y + hh - 2, w - 2, 1, "#a9a9b8"); return; }
      const cells = Math.max(3, Math.floor((w - 3) / 4)), cw = (w - 3) / cells, f = Math.floor(r * cells + 0.001), beat = Math.floor(now * 9) % (cells - f + 3);
      for (let q = 0; q < cells; q++) { const full = q < f, run = i === at && !this.still && q - f === beat; if (full || run || (i === at && q === f && (this.still || now % 0.6 < 0.36))) R(x + 2 + Math.round(q * cw), y + 2, Math.max(1, Math.round(cw) - 1), hh - 4, full ? (s === "sounds" ? K.amber : K.red) : run && q !== f ? K.dark : K.red); } });
  }
  /* --- the way in: the head grows past you, you go through its visor and the picture falls away in blocks, from the eye outwards --- */
  leave(now) {
    const { c, L } = this, { W, H, v } = L, t = now - this.left, [t1, t2] = LEAVE_S; if (t >= t2) { c.clearRect(0, 0, W, H); return true; }
    const fx = this.scene.eye.x + this.scene.eye.w / 2, fy = this.scene.eye.y + this.scene.eye.h / 2;
    if (!this.full && !this.shot) { const p = new Pen(W, H); this.front(p.c, now, false); p.c.clearRect(v.x, v.y, v.w, v.h); this.shot = p.cv; const q = new Pen(W, H); this.scene.draw(q.c, now, this.shown, 1, this.px, this.still); this.view = q.cv; }
    const z1 = 1 + 0.5 * ease(clamp(t / t1)) + 1.4 * clamp((t - t1 * 0.6) / (t2 - t1 * 0.6)) ** 2; // the kingdom comes closer
    c.imageSmoothingEnabled = false; const blow = (img, z, x, y) => c.drawImage(img, Math.round(x - x * z), Math.round(y - y * z), Math.round(W * z), Math.round(H * z));
    if (this.full) this.scene.draw(c, now, this.shown, 1, this.px, this.still); else blow(this.view, z1, fx, fy);
    const e = this.scene.eye, ew = e.w * 0.68 * z1, eh = Math.max(2, e.h * 0.36 * z1); c.fillStyle = K.red; c.fillRect(Math.round(fx - ew / 2), Math.round(fy - eh / 2), Math.round(ew), Math.round(eh));
    if (!this.full && t < t1) blow(this.shot, 1 + 5.5 * (t / t1) ** 2.4, v.x + v.w / 2, v.y + v.h / 2);
    if (t < t1 * 0.72) return false;
    const k = (t - t1 * 0.72) / (t2 - t1 * 0.72), B = 8, far = Math.hypot(W, H) / 2; for (let y = 0; y < H; y += B) for (let x = 0; x < W; x += B) { const d = (Math.hypot(x + 4 - fx, (y + 4 - fy) * 1.2) / far) * 0.86 + bayer(x / B, y / B) * 0.14, q = k * 1.12 - d; if (q > 0.07) c.clearRect(x, y, B, B); else if (q > 0.035) { c.fillStyle = K.red; c.fillRect(x, y, B, B); } else if (q > 0) { c.fillStyle = "#e9e4d6"; c.fillRect(x + 1, y + 1, B - 2, B - 2); } }
    return false;
  }
}
