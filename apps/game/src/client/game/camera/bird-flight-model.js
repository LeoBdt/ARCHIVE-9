import { T } from "../engine/boot.js";
import { Vox, h2, sh } from "../engine/three-setup.js";
import { g4Mat } from "../world/built-details.js";

/* ---------- the bird that carries you (88-zz-vol.js), redrawn at the game's grain: 32 points a metre, every edge on that grid ----------
   The scout's bird grown to carry someone: a white body, grey wings with dark fingers, a fanned tail, a hooked beak, feathered legs and
   four toes with claws, ARCHIVE-9's red ring on a leg.
   SAME PLACES AS BEFORE for what hangs on it: its origin is under its belly, you hang 2.5 m under it (your hands are at its claws, 0.4 m
   under the origin), its back is 1.1 m up (the pet that rides it: 89-shop.js, 0.35 × 3.2) and its head 0.8 m over its back (PET_BACK).
   The caller keeps the old scale (VOLB_S) on the group: the boxes are in a group scaled back, so they are in metres and the tiles keep their size.
   It moves on hinges: each wing in three (shoulder, elbow, wrist), the tail in three (it fans), the neck, two hips, two ankles.
   volBirdAt() says how it holds itself at a time of the trip, volBirdPose() sets the hinges: both are functions of the trip's time alone. */
export const VOLB = { beat: 13, tris: 0 }; // beat: 13 rad/s, two strokes a second: half the small bird's 16 Hz·rad look, a span five times wider
const VOLB_S = 3.2;
export function volBird() {
  const g = new T.Group(), m = new T.Group(); m.scale.setScalar(1 / VOLB_S); g.add(m);
  const W = "#e9e9ee", W2 = "#d4d4dd", G = "#bdbdc8", G2 = sh(G, 0.88), DK = sh(G, 0.72), TIP = "#3d3d49", NK = "#6f8f8a", BK = "#ff9b3d", BK2 = "#c9702a", FT = "#d9603a", CL = "#22222a";
  const tl = { [W]: "soft3", [W2]: "soft3", [NK]: "soft3", [G]: "feath3", [G2]: "feath3", [DK]: "feath3", [TIP]: "feath3" };
  const q = (n) => Math.round(n * 32) / 32;
  // a part: its boxes around its own hinge. B: a box · C: one centred on the bird's axis · M(s): one on the side s, x counted outwards
  const part = (parent, x, y, z, fn) => {
    const p = new T.Group(), v = new Vox(), B = (bx, by, bz, w, h, d, c) => v.box(q(bx), q(by), q(bz), q(w), q(h), q(d), c);
    p.position.set(x, y, z); g4Mat("betes", tl, () => fn(B, (w, by, bz, h, d, c) => B(-w / 2, by, bz, w, h, d, c), (s) => (a, by, bz, l, h, d, c) => B(s > 0 ? a : -a - l, by, bz, l, h, d, c)));
    p.add(v.build(false)); parent.add(p); return p;
  };
  // the body: a core, wider flanks, a paler belly, the breast in two steps, the rump, a grey saddle between the wings
  part(m, 0, 0, 0, (B, C) => {
    C(0.875, 0.125, -1.125, 0.96875, 1.875, W); C(1.0625, 0.3125, -0.90625, 0.625, 1.5, W); C(0.75, 0.03125, -0.90625, 0.09375, 1.4375, W2);
    C(0.8125, 0.1875, 0.75, 0.8125, 0.25, W); C(0.625, 0.34375, 1, 0.59375, 0.125, W2);
    C(0.75, 0.28125, -1.46875, 0.6875, 0.34375, W); C(0.5, 0.40625, -1.75, 0.46875, 0.28125, G);
    C(0.625, 1.09375, -0.96875, 0.03125, 1.3125, G);
  });
  // the neck and the head: a sheen on the neck, a ruff, a brow over each eye, a pale cere, a beak that hooks down
  const head = part(m, 0, 1, 0.71875, (B, C, M) => {
    C(0.5625, -0.125, -0.21875, 0.5625, 0.5, NK); C(0.6875, -0.0625, -0.28125, 0.15625, 0.625, W);
    C(0.625, 0.375, -0.09375, 0.59375, 0.6875, W); C(0.5, 0.96875, -0.03125, 0.0625, 0.5, W2);
    C(0.25, 0.6875, 0.59375, 0.09375, 0.09375, "#f3f0e7"); C(0.1875, 0.5, 0.59375, 0.1875, 0.28125, BK); C(0.125, 0.40625, 0.875, 0.21875, 0.09375, BK);
    C(0.0625, 0.3125, 0.90625, 0.09375, 0.0625, BK2); C(0.125, 0.4375, 0.59375, 0.0625, 0.1875, BK2);
    for (const s of [-1, 1]) { const b = M(s); b(0.3125, 0.78125, 0.25, 0.03125, 0.0625, 0.375, G2); b(0.3125, 0.625, 0.34375, 0.03125, 0.15625, 0.15625, BK); b(0.34375, 0.65625, 0.375, 0.03125, 0.09375, 0.09375, "#16161c"); }
  });
  // the tail: seven feathers, each with its dark band and its white end; three in the middle, two on each side that fan out
  const quill = (B, x, y, L) => { const a = q(L * 0.6), b = q(L * 0.85); B(x, y, -a, 0.15625, 0.03125, a, G); B(x, y, -b, 0.15625, 0.03125, b - a, TIP); B(x, y, -L, 0.15625, 0.03125, L - b, W); };
  const tail = [part(m, 0, 0.625, -1.71875, (B) => { for (const i of [-1, 0, 1]) quill(B, i * 0.1875 - 0.09375, -Math.abs(i) * 0.03125, i ? 1.09375 : 1.15625); })];
  for (const s of [-1, 1]) tail.push(part(m, s * 0.21875, 0.59375, -1.6875, (B) => { for (const j of [0, 1]) quill(B, s > 0 ? 0.0625 + j * 0.1875 : -0.21875 - j * 0.1875, -0.03125 - j * 0.03125, 1 - j * 0.125); }));
  // a wing: the arm and the forearm (a white leading edge on the bone, two rows of coverts, six flight feathers of uneven lengths with a pale
  // end), then the hand: seven fingers, each in two lengths that step back, dark at the end. hinge: where the next part turns
  const sleeve = (b, len, z0, r) => {
    b(0, -0.03125, z0 - 0.21875, len, 0.125, 0.21875, W); b(0, 0, z0 - 0.5, len, 0.09375, 0.28125, G); b(0.03125, 0.015625, z0 - 0.78125, len - 0.03125, 0.0625, 0.28125, G2);
    for (let i = 0, n = Math.round(len / 0.15625); i < n; i++) { const L = q(0.46875 + 0.15625 * h2(i * 3.1 + r, r * 7.7)); b(i * 0.15625 + 0.015625, 0.03125, z0 - 0.78125 - L + 0.09375, 0.125, 0.03125, L - 0.09375, DK); b(i * 0.15625 + 0.015625, 0.03125, z0 - 0.78125 - L, 0.125, 0.03125, 0.09375, G); }
  };
  const FING = [0.84375, 0.96875, 1, 0.96875, 0.875, 0.75, 0.625];
  g.userData.wings = [-1, 1].map((s) => {
    const sho = part(m, s * 0.4375, 0.90625, 0.1875, (B, C, M) => sleeve(M(s), 0.84375, 0.4375, 1 + s));
    const elb = part(sho, s * 0.84375, 0, 0, (B, C, M) => sleeve(M(s), 0.8125, 0.40625, 5 + s));
    const wri = part(elb, s * 0.8125, 0, 0, (B, C, M) => {
      const b = M(s); b(0, -0.015625, 0.0625, 0.34375, 0.109375, 0.28125, W); b(0, 0.015625, -0.28125, 0.40625, 0.078125, 0.34375, G);
      FING.forEach((L, k) => { const z = 0.21875 - k * 0.109375, h = q(L * 0.55); b(0.25, 0.03125, z, h, 0.03125, 0.09375, DK); b(0.25 + h, 0.03125, z - 0.03125, L - h, 0.03125, 0.09375, TIP); });
    });
    sho.userData.next = [elb, wri]; sho.userData.s = s; return sho;
  });
  // a leg: feathered to the knee, a scaled shank, three toes forward and one back, each with its claw; the red ring on the right one
  const legs = [-1, 1].map((s) => {
    const hip = part(m, s * 0.25, 0.21875, 0, (B) => { B(-0.125, -0.21875, -0.15625, 0.25, 0.3125, 0.3125, W2); B(-0.0625, -0.5, -0.0625, 0.125, 0.28125, 0.125, FT); if (s > 0) B(-0.09375, -0.40625, -0.09375, 0.1875, 0.0625, 0.1875, "#ff4757"); });
    const foot = part(hip, 0, -0.5, 0, (B) => {
      for (const i of [-1, 0, 1]) { B(i * 0.09375 - 0.03125, -0.0625, 0.03125, 0.0625, 0.0625, 0.25, FT); B(i * 0.09375 - 0.03125, -0.125, 0.28125, 0.0625, 0.09375, 0.0625, CL); }
      B(-0.03125, -0.0625, -0.1875, 0.0625, 0.0625, 0.1875, FT); B(-0.03125, -0.125, -0.25, 0.0625, 0.09375, 0.0625, CL);
    });
    hip.userData.foot = foot; return hip;
  });
  Object.assign(g.userData, { vol2: true, head, tail, legs });
  let n = 0; g.traverse((o) => { o.raycast = () => { /* the pointer goes through */ }; if (o.geometry) n += o.geometry.attributes.position.count / 3; }); VOLB.tris = n;
  return g;
}

/* --- how it holds itself at t: { ph: where in the stroke, amp: how wide it beats (0: it glides), fold: wings drawn in (1: a stoop),
   dih: wings held up, tail: fanned (0-1), brake: body and tail against the air (0-1), head: it looks down (rad), legs: back (1), down (0), reaching (-1) } --- */
export function volBirdAt(t, D, o) {
  const st = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); }, tg = D.tg, tl = D.tl, q = o.q;
  const P = { ph: t * VOLB.beat, amp: 1, fold: 0, dih: 0.1, tail: 0.25, brake: 0, head: 0, legs: 0 };
  if (t < tg) {
    // it stoops, wings drawn in, then throws them open against the air for the last third of a second, claws forward
    const open = st(tg - 0.42, tg - 0.2, t); P.fold = 0.8 * (1 - open); P.amp = 0.1 + 0.9 * open; P.brake = open; P.tail = 0.25 + 0.75 * open; P.head = 0.55; P.legs = 1 - 2 * st(tg - 0.55, tg - 0.15, t);
  } else if (t < tl) {
    // it pulls you up with full strokes, then glides (two strokes in the middle of a long way), draws its wings in to come down, and brakes
    const climb = 1 - st(0.24, 0.4, q), down = st(0.7, 0.8, q) * (1 - st(0.86, 0.93, q)), flare = st(0.86, 0.95, q), mid = D.cruise > 2.6 ? Math.exp(-(((q - 0.55) / 0.045) ** 2)) : 0;
    P.amp = Math.max(climb, flare, 0.85 * mid, 0.08); P.fold = 0.5 * down; P.dih = 0.1 + 0.12 * (1 - P.amp); P.brake = Math.max(flare, 1 - st(tg, tg + 0.3, t)); P.tail = 0.25 + 0.75 * P.brake; P.head = 0.15 + 0.3 * flare;
    P.legs = -1 + st(tg, tg + 0.25, t);
  } else { const k = st(tl, tl + 0.5, t); P.legs = k; P.tail = 1 - 0.75 * k; P.brake = 1 - k; P.head = 0.3 * (1 - k); }
  return P;
}
export function volBirdPose(g, P) {
  const U = g.userData, sn = Math.sin(P.ph), cs = Math.cos(P.ph), A = P.amp, rise = Math.max(0, cs);
  for (const sho of U.wings) {
    const s = sho.userData.s, [elb, wri] = sho.userData.next;
    // the stroke runs out along the wing: the elbow a quarter of a turn late, the wrist later still; going up, the wing draws in and lets the air through
    sho.rotation.set(-0.22 * A * cs - 0.35 * P.brake, s * (0.3 * P.fold - 0.25 * P.brake), s * (P.dih + 0.62 * A * sn - 0.15 * P.fold));
    elb.rotation.set(0, s * (0.95 * P.fold + 0.3 * A * rise), s * (0.42 * A * Math.sin(P.ph - 0.9) - 0.1 * P.fold));
    wri.rotation.set(0, s * (1.05 * P.fold + 0.38 * A * rise), s * (0.5 * A * Math.sin(P.ph - 1.6) + 0.12 * (1 - A)));
  }
  U.head.rotation.x = P.head;
  U.tail[0].rotation.x = -0.55 * P.brake + 0.06 * A * sn; for (let i = 1; i < 3; i++) U.tail[i].rotation.set(-0.55 * P.brake + 0.06 * A * sn, (i === 1 ? 1 : -1) * (0.08 + 0.5 * P.tail), 0);
  for (const hip of U.legs) { hip.rotation.x = P.legs > 0 ? 1.15 * P.legs : 0.75 * P.legs; hip.userData.foot.rotation.x = P.legs > 0 ? 0.9 * P.legs : -0.55 * P.legs; }
}
