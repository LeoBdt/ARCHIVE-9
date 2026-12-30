import { EMW, EW } from "../emotes/emotes.js";
import { emoAcc, emoPage } from "../emotes/premium.js";
import { UI2 } from "./state.js";

/* The emote wheel's ring: forged slices lit from the top left, a studded rim, the slice you aim at in the page's colour. Drawn at half size, as before. */
const rgb = (h) => { const v = parseInt(h.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
const C = Object.fromEntries(Object.entries({ k: "#0a0a0d", ink: "#14141a", hi: "#3a3a46", lo: "#0d0d12", w: "#e9e9ee", s: "#a9a9b8", t: "#6b6b78", lock: "#101014", lock2: "#1a1a20", slate: "#1c1c24", stud: "#ff4757", studh: "#ff8a94" }).map(([k, v]) => [k, rgb(v)]));
const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
UI2.wheel = (c, LK) => {
  const { n, r0, r1 } = EW, N = emoPage().length, seg = (Math.PI * 2) / N, h = n / 2, im = c.createImageData(n, n), acc = rgb(emoAcc()), accH = mix(acc, [255, 255, 255], 0.45), accL = mix(acc, [0, 0, 0], 0.35);
  const dot = (x, y, v) => { const k = (y * n + x) * 4; im.data[k] = v[0]; im.data[k + 1] = v[1]; im.data[k + 2] = v[2]; im.data[k + 3] = 255; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x + 0.5 - h, dy = y + 0.5 - h, r = Math.hypot(dx, dy); if (r > r1 + 1) continue;
    const lit = -(dx + dy) / (r * 1.4142 || 1); // 1 towards the light
    // the rim: a line, the steel, a line
    if (r > r1 - 6) { dot(x, y, r > r1 - 0.5 || r < r1 - 4.6 ? C.k : lit > 0.35 ? C.w : lit > -0.45 ? C.s : C.t); continue; }
    // the disc in the middle
    if (r < r0 - 2) { const e = r > r0 - 3.4 ? C.k : r > r0 - 5 ? (EMW.pick < 0 ? acc : lit > 0 ? C.s : C.t) : r > r0 - 6.4 ? C.k : (x + y * 3) % 8 === 0 && x % 2 ? C.slate : C.ink; dot(x, y, e); continue; }
    const t = (Math.atan2(dx, -dy) + Math.PI * 2 + seg / 2) % (Math.PI * 2), a = t % seg, i = Math.floor(t / seg), side = r * Math.sin(Math.min(a, seg - a, Math.PI / 2));
    if (r < r0 || side < 1.2) { dot(x, y, C.k); continue; }
    const out = r > r1 - 8, inn = r < r0 + 1.6, wall = side < 2.8, on = i === EMW.pick, edge = out || inn || wall;
    if (edge) {
      // the bevel: which way this edge looks
      const m = i * seg, left = a < seg / 2, ang = out ? t - seg / 2 : inn ? t - seg / 2 + Math.PI : left ? m - seg / 2 - Math.PI / 2 : m + seg / 2 + Math.PI / 2, up = Math.cos(ang + Math.PI / 4) > 0;
      dot(x, y, on ? (up ? accH : accL) : LK[i] ? (up ? C.lock2 : C.lo) : up ? C.t : C.hi); continue;
    }
    dot(x, y, on ? (LK[i] ? C.hi : acc) : LK[i] ? ((x + y) % 6 < 2 ? C.lock2 : C.lock) : C.ink);
  }
  // a stud on the rim at each joint
  for (let i = 0; i < N; i++) { const a = (i + 0.5) * seg, sx = Math.round(h + Math.sin(a) * (r1 - 2.6)), sy = Math.round(h - Math.cos(a) * (r1 - 2.6)); for (let y = -3; y < 3; y++) for (let x = -3; x < 3; x++) if (sx + x >= 0 && sy + y >= 0 && sx + x < n && sy + y < n) dot(sx + x, sy + y, x === -3 || y === -3 || x === 2 || y === 2 ? C.k : x === -2 && y === -2 ? C.studh : x < 1 && y < 1 ? C.stud : accL.length ? rgb("#8a1f2b") : C.stud); }
  c.putImageData(im, 0, 0);
};
