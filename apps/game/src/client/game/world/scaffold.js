import { T } from "../engine/boot.js";
import { Vox, add, h2 } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";

/* ---------- what the builders bring for an update: the scaffolding round each castle building, the crate of the new version ----------
   A mason's scaffold: one row of poles a metre from the wall, ledgers lashed to them, short beams from the ledger into the wall, boards on those.
   Boards and poles are 0.25 m at least: under that a box shows no grain (engine/surfaces.js). */
const POLE = ["#9a7443", "#8a6538", "#a67f4c"], BOARD = ["#b08a52", "#9c7844", "#bd9860", "#8d6b3c"], ROPE = "#b98f4f", ROPE2 = "#8f6a35", IRON = "#3b3a42", SHEET = ["#d9c392", "#cdb584"], OCHRE = ["#b9792f", "#ab6d28"], PAINT = ["#dba62e", "#2b2830"];
const LIFT = 4, BAY = 3.2; // metres between two decks, between two poles

// a set of boxes that all lean by the same angle, in a group turned by it: their grain follows them. at(u, y): a point of the world in it
function leaning(axis, r) {
  const v = new Vox(), c = Math.cos(r), s = Math.sin(r);
  return { v, at: (u, y) => (axis === "z" ? [u * c + y * s, -u * s + y * c] : [-y * s + u * c, y * c + u * s]), build: () => { const g = v.build(false); g.rotation[axis] = r; return g; } };
}

export function scaffold(b) {
  const v = new Vox(), g = new T.Group(), x0 = b.x0 - 1, z0 = b.z0 - 1, H = b.h + 1.2, lifts = []; for (let y = LIFT; y < H - 0.4; y += LIFT) lifts.push(y);
  const top = lifts.at(-1) ?? 0, lx = b.w + 2, lz = b.d + 2, wood = (fn) => surfAs(v, "wood", fn);
  // the four sides. put(u along it, height, n in from the poles' line, its three sizes)
  const sides = [["x", 1, lx], ["x", -1, lx], ["z", 1, lz], ["z", -1, lz]].map(([ax, face, len], k) => {
    // the door's side: as many bays as leaves no pole in the doorway, and nothing across it (door: how far along, null elsewhere)
    const door = b.door && "snew"[k] === b.side ? (ax === "x" ? b.door.x - x0 : b.door.z - z0) : null, clear = (q) => Math.abs(((door / len) * q) % 1 - 0.5) / q, m = Math.max(2, Math.round(len / BAY)), n = door === null ? m : [m, m + 1, Math.max(2, m - 1)].reduce((a, q) => (clear(q) < clear(a) - 0.01 ? q : a)), bay = len / n, far = (ax === "x" ? z0 + lz : x0 + lx), near = ax === "x" ? z0 : x0, o = ax === "x" ? x0 : z0;
    const across = (i, t) => (face > 0 ? far - i - t : near + i);
    const put = (u, y, i, l, h, t, col, glow) => (ax === "x" ? v.box(o + u, y, across(i, t), l, h, t, col, glow) : v.box(across(i, t), y, o + u, t, h, l, col, glow));
    return { k, ax, len, n, bay, o, across, put, free: (u, l) => door === null || u + l < door - 2.1 || u > door + 2.1, r: (i, y, s = 0) => h2(i * 3.7 + k * 41 + b.x0, y * 1.3 + s * 17 + b.z0) };
  });
  // a lashing: turns of rope round the pole and what crosses it there (y: the foot of that piece, n: how far out it stands)
  const lash = (S, u, y, n = -0.38, h = 0.25) => { for (const a of [-0.17, -0.05, 0.07]) S.put(u + a, y - 0.03, n - 0.04, 0.09, h + 0.06, 0.22 - n, a === -0.05 ? ROPE2 : ROPE); S.put(u - 0.18, y + h + 0.03, -0.18, 0.36, 0.08, 0.36, ROPE); };
  for (const S of sides) {
    const ends = S.ax === "x", climb = ends ? (S.k ? S.n - 2 : 1) : -9, { bay, n, len, put, r } = S;
    for (let i = ends ? 0 : 1; i <= n - (ends ? 0 : 1); i++) {
      const u = i * bay, tall = H - 0.1 + r(i, 0) * 0.5;
      // a pole on its sole plate, in lengths spliced with rope
      wood(() => { put(u - 0.14, 0.1, -0.14, 0.28, tall - 0.1, 0.28, POLE[(i + S.k) % 3]); put(u - 0.35, 0, -0.3, 0.7, 0.12, 0.6, "#6b4f2c"); });
      for (const y of lifts) { wood(() => put(u + 0.15, y - 0.14, -0.42, 0.25, 0.25, 1.6, POLE[(i + 1) % 3])); lash(S, u, y - 0.13); if (y + 2 < H) lash(S, u, y + 1.62); }
      lash(S, u, 1.62);
      // a storm lantern every other pole, hung on its bracket
      if (ends && i % 2 === 0) for (const y of top > LIFT ? [2.6, top + 1.5] : [2.6]) if (y + 0.9 < tall) { put(u - 0.04, y + 0.72, -0.62, 0.08, 0.08, 0.5, IRON); put(u - 0.02, y + 0.5, -0.6, 0.04, 0.24, 0.04, IRON); put(u - 0.15, y + 0.42, -0.73, 0.3, 0.08, 0.3, IRON); put(u - 0.09, y + 0.08, -0.67, 0.18, 0.34, 0.18, "#ffc46a", true); for (const a of [-0.14, 0.1]) for (const c of [-0.72, -0.48]) put(u + a, y + 0.06, c, 0.04, 0.38, 0.04, IRON); put(u - 0.15, y, -0.73, 0.3, 0.08, 0.3, IRON); }
    }
    for (const y of [2, ...lifts.flatMap((l) => (l + 2 < H ? [l, l + 2] : [l]))]) wood(() => put(-0.35, y - 0.13 - (y % LIFT ? 0 : 0.25), -0.38, len + 0.7, 0.25, 0.25, POLE[(y / 2 + S.k) % 3]));
    for (const [j, y] of lifts.entries()) for (let i = 0; i < n; i++) {
      const u = i * bay, hatch = i === climb + (j % 2);
      // three boards a bay, each of its own length and shade; the ladder comes up where two are missing
      wood(() => { for (let q = hatch ? 2 : 0; q < 3; q++) { const a = (r(i, y, q) - 0.5) * 0.3; put(u - 0.1 + a, y + 0.12 + q * 0.012, 0.16 + q * 0.28, bay + 0.2, 0.1, 0.26, BOARD[Math.floor(r(i, y, q + 4) * 4)]); } put(u, y + 0.2, -0.24, bay, 0.26, 0.08, BOARD[(i + j) % 4]); if (y !== top || !ends) put(u - 0.05, y + 1.05, -0.24, bay + 0.1, 0.25, 0.1, BOARD[(i * 2 + j) % 4]); });
      // what they left up there: cut stones, a bucket
      if (!hatch && r(i, y, 9) > 0.84) surfAs(v, "stone", () => { put(u + 0.9, y + 0.24, 0.3, 0.7, 0.34, 0.5, "#8d8d98"); put(u + 1.65, y + 0.24, 0.34, 0.6, 0.34, 0.46, "#7c7c88"); put(u + 1.2, y + 0.58, 0.32, 0.66, 0.3, 0.46, "#989aa4"); });
      // a canvas against the wind, tied to the ledgers above and below: its folds are strips, its foot uneven
      if (y + LIFT < H && !hatch && (i - j - 1 - S.k + 9) % 3 && r(i, y, 11) > 0.72) { const C = r(i, y, 12) > 0.6 ? OCHRE : SHEET, w = (bay - 0.2) / 6; surfAs(v, "cloth", () => { for (let q = 0; q < 6; q++) { const foot = r(i, y, 20 + q) * 0.22; put(u + 0.1 + q * w, y + 0.34 + foot, -0.46 - (q % 2) * 0.06 - (q === 2 || q === 3 ? 0.04 : 0), w, LIFT - 0.55 - foot, 0.07, C[q % 2]); } put(u + 0.06, y + LIFT - 0.3, -0.56, bay - 0.12, 0.25, 0.2, C[1]); }); for (let q = 0; q < 4; q++) put(u + 0.3 + (q * (bay - 0.7)) / 3, y + LIFT - 0.42, -0.58, 0.07, 0.42, 0.24, ROPE); }
    }
    // the painted boards that say "works": at the foot and along the top deck
    if (ends) for (const y of [0.9, ...(top ? [top + 1.03] : [])]) for (let u = 0; u < len - 0.25; u += 0.5) if (y > 1 || S.free(u, 0.5)) wood(() => put(u, y, -0.26, 0.5, 0.3, 0.1, PAINT[Math.round(u * 2) % 2]));
  }
  // braces across one bay in three, a step further on each lift; ladders from deck to deck
  for (const S of sides) {
    const { ax, bay, n, o, k } = S, a = Math.atan2(LIFT, bay), L = leaning(ax === "x" ? "z" : "x", ax === "x" ? a : -a), long = Math.hypot(LIFT, bay) + 0.5, z = S.across(-0.5, 0.12);
    surfAs(L.v, "wood", () => { for (const [j, y] of [0, ...lifts].entries()) for (let i = (j + k) % 3; i < n; i += 3) { if (y + LIFT > H || (!y && !S.free(i * bay, bay))) continue; const [u, h] = L.at(o + i * bay, y + 0.1); if (ax === "x") L.v.box(u - 0.2, h - 0.13, z, long, 0.25, 0.12, POLE[1]); else L.v.box(z, h - 0.13, u - 0.2, 0.12, 0.25, long, POLE[1]); } });
    g.add(L.build());
  }
  const L = leaning("z", -0.26), tall = (LIFT + 1.1) / Math.cos(0.26);
  for (const S of sides.slice(0, 2)) for (const [j, y] of lifts.entries()) {
    const i = (S.k ? S.n - 2 : 1) + (j % 2), from = y - LIFT + (j ? 0.24 : 0), [u, h] = L.at(S.o + i * S.bay + 0.75, from), z = S.across(0.14, 0.56);
    surfAs(L.v, "wood", () => { for (const q of [0, 0.46]) L.v.box(u - 0.13, h, z + q, 0.26, tall, 0.1, "#7a5832"); }); for (let q = 0.35; q < tall - 0.1; q += 0.36) L.v.box(u - 0.05, h + q, z + 0.1, 0.1, 0.08, 0.36, "#b8935a");
  }
  g.add(L.build());
  // the hoist on the front: a beam lashed to a pole's head, its wheel, the rope and the stones it lifts
  const S = sides[0], u = Math.min(S.n - 1, 3) * S.bay, c = u - 0.28, y = H - 0.75, out = -1.9, low = H * 0.4;
  wood(() => { S.put(c - 0.14, y, -2.3, 0.28, 0.28, 3.4, POLE[1]); S.put(c - 0.6, low, out - 0.5, 1.2, 0.12, 1, BOARD[1]); }); S.put(u - 0.48, y - 0.04, -0.2, 0.66, 0.36, 0.12, ROPE); S.put(u - 0.48, y - 0.04, 0.02, 0.66, 0.36, 0.12, ROPE2);
  S.put(c - 0.06, y - 0.6, out - 0.06, 0.12, 0.62, 0.12, IRON); for (const [a, r] of [[-0.1, 0.34], [-0.04, 0.44], [0.06, 0.34]]) S.put(c + a, y - 0.3 - r / 2, out - r / 2, a ? 0.05 : 0.08, r, r, a === -0.04 ? "#7a5832" : IRON);
  S.put(c - 0.03, low + 1, out - 0.25, 0.06, y - 1.3 - low, 0.06, ROPE); S.put(c - 0.03, 0, out + 0.19, 0.06, y - 0.3, 0.06, ROPE2); S.put(c - 0.3, 0, out - 0.05, 0.6, 0.1, 0.5, ROPE2);
  S.put(c - 0.07, low + 0.86, out - 0.29, 0.14, 0.2, 0.14, IRON); S.put(c - 0.56, low + 0.8, out - 0.26, 1.12, 0.08, 0.08, IRON); for (const a of [-0.56, 0.49]) { S.put(c + a, low + 0.8, out - 0.46, 0.07, 0.07, 0.92, IRON); for (const q of [-0.46, 0.39]) S.put(c + a, low + 0.1, out + q, 0.07, 0.72, 0.07, ROPE); }
  surfAs(v, "stone", () => { S.put(c - 0.44, low + 0.12, out - 0.36, 0.84, 0.34, 0.72, "#8d8d98"); S.put(c - 0.3, low + 0.46, out - 0.28, 0.56, 0.24, 0.5, "#7c7c88"); });
  g.add(v.build(false)); const wrap = new T.Group(); wrap.add(g); add(wrap); g.visible = false;
  return { b, inner: g, H: H + 0.4 };
}

/** The crate of the new version: boards on a frame, iron at its corners, the two colours of the works painted round it, and a light inside that shows between the boards. */
export function crate() {
  const v = new Vox(), R = 1.44, H = 2.5, wood = (fn) => surfAs(v, "wood", fn), F = "#6b4a28";
  // the same on its four sides: u along the side, n out from the crate's core
  const side = (k) => (u, y, n, l, h, t, col, glow) => { const q = R - 0.16 + n; return k < 2 ? v.box(k ? -u - l : u, y, k ? -q - t : q, l, h, t, col, glow) : v.box(k === 2 ? q : -q - t, y, k === 2 ? -u - l : u, t, h, l, col, glow); };
  v.box(-1.27, 0.34, -1.27, 2.54, 1.96, 2.54, "#ffb52e", true);
  wood(() => { for (const x of [-1.2, -0.15, 0.9]) v.box(x, 0, -1.5, 0.3, 0.2, 3, "#5a3d20"); v.box(-1.4, 0.2, -1.4, 2.8, 0.14, 2.8, F); });
  for (let k = 0; k < 4; k++) { const put = side(k);
    wood(() => {
      for (let i = 0; i < 7; i++) put(-1.26 + i * 0.362, 0.3, -0.06, 0.3, 2.02, 0.08 + h2(i, k) * 0.05, BOARD[Math.floor(h2(i * 3, k + 7) * 4)]);
      put(-1.44, 0.2, 0.06, 2.88, 0.28, 0.12, F); put(-1.44, 2.1, 0.06, 2.88, 0.28, 0.12, F); for (const u of [-1.44, 1.16]) put(u, 0.48, 0.06, 0.28, 1.62, 0.1, F);
      for (let i = 0; i < 8; i++) put(-1.16 + i * 0.29, 1.08, 0.06, 0.29, 0.44, 0.07, PAINT[i % 2]); // (painted on a board of their own)
    });
    for (const u of [-1.46, 1.08]) for (const y of [0.18, 2.02]) { put(u, y, 0.1, 0.38, 0.38, 0.11, IRON); for (const [a, c] of [[0.06, 0.06], [0.26, 0.06], [0.06, 0.26], [0.26, 0.26]]) put(u + a, y + c, 0.2, 0.06, 0.06, 0.04, "#8c8a96"); }
    for (const a of [-0.36, 0.28]) put(a, 1.78, 0.03, 0.08, 0.08, 0.2, IRON); put(-0.36, 1.62, 0.19, 0.72, 0.1, 0.08, ROPE); for (const a of [-0.36, 0.28]) put(a, 1.66, 0.19, 0.08, 0.2, 0.08, ROPE);
  }
  // the lid: boards, two battens, the two straps and the ring it hung from
  wood(() => { for (let i = 0; i < 8; i++) v.box(-1.5 + i * 0.376, H - 0.14, -1.5, 0.36, 0.13 + h2(i, 5) * 0.03, 3, BOARD[Math.floor(h2(i, 9) * 4)]); for (const z of [-1.1, 0.8]) v.box(-1.46, H, z, 2.92, 0.12, 0.3, F); });
  v.box(-0.07, H, -1.52, 0.14, 0.05, 3.04, IRON).box(-0.2, H + 0.02, -0.2, 0.4, 0.08, 0.4, IRON); for (const x of [-0.16, 0.08]) v.box(x, H + 0.1, -0.05, 0.08, 0.24, 0.1, "#8c8a96"); v.box(-0.16, H + 0.3, -0.05, 0.32, 0.08, 0.1, "#8c8a96");
  return v.build();
}
