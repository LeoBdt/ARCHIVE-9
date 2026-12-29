import { Vox, add, solid } from "../engine/three-setup.js";



export function init() {
/* ---------- the two ways up: the Éclaireur's lookout (south-east tower) and the Crieur's balcony (over the gate) ---------- */
// Plain stairs, walked up like the keep's (a rise under 0.36 is climbed without jumping, 85-physics.js). Rails 7 high for the body (a jump lifts
// you 1.56, and lands up to 5 m further down a flight when you run: 4.4 lower) and 0.9 for the eye, on every side you could fall from.
{
  const v = new Vox(), wood = "#4a2f18", w2 = "#6b4527", dark = "#3a2a18", stoneC = ["#84848f", "#7a7a86"];
  // a tread: a slab once it clears your head, solid stone under that
  const tread = (x, z, w, d, top, k) => {
    const low = top <= 2.4, y0 = low ? 0 : top - 0.35;
    if (low) v.box(x, 0, z, w, top - 0.07, d, stoneC[k % 2]); else v.box(x, top - 0.2, z, w, 0.13, d, dark);
    v.box(x, top - 0.07, z, w, 0.07, d, low ? "#b4b4be" : k % 2 ? "#7a5a3a" : "#74552f"); solid(x, y0, z, w, top - y0, d);
  };
  const rail = (x, y, z, w, d) => { const X = w > d; v.box(x, y + 0.86, z, w, 0.1, d, w2); if (X) v.box(x + w / 2 - 0.05, y, z, 0.1, 0.86, d, wood); else v.box(x, y, z + d / 2 - 0.05, w, 0.86, 0.1, wood); solid(x, y, z, w, 7, d); };

  /* the lookout: 36 rises of 0.35 along the inside of the east wall, z 30 to 44, up to the tower's floor (12.6) */
  { const x0 = 48.4, w = 1.6, n = 36, r = 12.6 / n, t = 0.4, zEnd = 44;
    for (let k = 1; k < n; k++) {
      const z = zEnd - (n - k) * t, top = k * r; tread(x0, z, w, t, top, k);
      if (k > 2) rail(x0, top, z, 0.12, t);
      // the other side is the wall, 8 high: its handrail starts where you could step onto it, its stop runs all along (jumping down from above)
      if (top > 5.5) rail(x0 + w - 0.12, top, z, 0.12, t); else if (k > 2) solid(x0 + w - 0.12, top, z, 0.12, 7, t);
      // two stringers under the flight, and a frame of posts every 2.4 m
      if (top > 2.4) for (const x of [x0 + 0.1, x0 + w - 0.25]) v.box(x, top - 0.5, z, 0.15, 0.3, t, wood);
      if (top > 2.4 && k % 6 === 0) { for (const x of [x0 + 0.06, x0 + w - 0.28]) { v.box(x, 0, z, 0.22, top - 0.5, 0.22, wood); solid(x, 0, z, 0.22, top - 0.5, 0.22); } for (let y = 2.6; y < top - 1.2; y += 3) v.box(x0 + 0.06, y, z + 0.03, w - 0.12, 0.16, 0.16, w2); }
    }
    // the parapet: the merlons stop you all round, but where the stair comes up (x 48.4 to 50); a handrail closes the gaps between them
    const y = 12.6, X0 = 47.6, X1 = 56.4, Z0 = 43.6, Z1 = 52.4, T8 = 0.8;
    solid(X0, y, Z0, T8, 2, T8); solid(x0 + w, y, Z0, X1 - x0 - w, 2, T8); solid(X0, y, Z1 - T8, X1 - X0, 2, T8); solid(X0, y, Z0, T8, 2, Z1 - Z0); solid(X1 - T8, y, Z0, T8, 2, Z1 - Z0);
    v.box(x0 + w, y + 0.62, Z0 + 0.35, X1 - x0 - w, 0.12, 0.12, w2).box(X0, y + 0.62, Z1 - 0.47, X1 - X0, 0.12, 0.12, w2).box(X0 + 0.35, y + 0.62, Z0, 0.12, 0.12, Z1 - Z0, w2).box(X1 - 0.47, y + 0.62, Z0, 0.12, 0.12, Z1 - Z0, w2);
  }

  /* the balcony: 16 rises along the court side of the gate's east tower (z 41.4 to 43), a landing over the lane, the passage through the gatehouse */
  { const z0 = 41.4, d = 1.6, n = 16, y = 5.5, r = y / n, t = 0.42, xEnd = 4;
    for (let k = 1; k < n; k++) { const x = xEnd + (n - 1 - k) * t, top = k * r; tread(x, z0, t, d, top, k); if (k > 2) rail(x, top, z0, t, 0.12); if (top > 2.4) for (const z of [z0 + 0.1, z0 + d - 0.25]) v.box(x, top - 0.5, z, t, 0.3, 0.15, wood); if (k === 9 || k === 13) { v.box(x, 0, z0 + 0.06, 0.22, top - 0.5, 0.22, wood); solid(x, 0, z0 + 0.06, 0.22, top - 0.5, 0.22); } }
    // the landing hangs on the tower and the gatehouse by two brackets
    const lx = 2.2, lw = xEnd - lx; v.box(lx, y - 0.3, z0, lw, 0.22, 45 - z0, dark); for (let i = 0; i < 6; i++) v.box(lx, y - 0.08, z0 + i * 0.6, lw, 0.08, 0.6, i % 2 ? "#7a5a3a" : "#74552f"); solid(lx, y - 0.3, z0, lw, 0.3, 45 - z0);
    for (const z of [43.1, 44.5]) v.box(lx + 0.1, y - 0.6, z, lw + 0.1, 0.3, 0.25, wood).box(xEnd - 0.5, y - 1.2, z, 0.5, 0.6, 0.25, wood);
    for (let i = 0; i < 4; i++) rail(lx, y, z0 + i * 0.9, 0.12, 0.9); for (let i = 0; i < 2; i++) rail(lx + (i * lw) / 2, y, z0, lw / 2, 0.12);
    // the passage's floor and its two wooden door frames
    v.box(2.3, y - 0.3, 45, 1.6, 0.3, 5, dark); solid(2.3, y - 0.3, 45, 1.6, 0.3, 5);
    for (const z of [44.92, 49.94]) v.box(2.2, y, z, 0.14, 2.5, 0.14, wood).box(3.86, y, z, 0.14, 2.5, 0.14, wood).box(2.2, y + 2.5, z, 1.8, 0.18, 0.14, wood);
    // the balcony's floor and rail are solid too (the towers close its ends)
    solid(-3.6, y - 0.3, 50, 7.2, 0.3, 1.9); solid(-3.6, y, 51.66, 7.2, 2, 0.25);
  }
  add(v.build());
}
}
