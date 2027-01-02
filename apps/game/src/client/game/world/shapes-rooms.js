import { R, Vox, cam, onTop, scene } from "../engine/three-setup.js";
import { surfAs, surfGuess } from "../engine/surfaces.js";
import { FM, fmCount, fmQuietly, fmRaw } from "./shapes.js";
import { F, buildings } from "./buildings.js";
import { fmFace, fmIndex, fmOn, fmPlain, fmRuns, fmVol } from "./shapes-placed.js";
import { hk } from "../ui/pointing.js";

/* ---------- the rooms' walls in relief (13-zz-formes.js): what 12-surfaces.js draws flat on a hall's inner walls stands proud of them ----------
   The same places as the shader's (surfShade): a post where mod(u + 0.4, 3) < 0.3125 along the wall, a stone foot up to 1.125 m, a rail up to 1.25 m.
   Proud by 0.125 m (the posts, as on the choice page), a texel (the rail), half a texel (the foot): under the 0.35 m your body keeps from a wall,
   so nobody's feet reach them and no floor is lost. Laid once every « poste » is furnished, and only where nothing else is: a shelf, a chart,
   a notice, a window, a door and a storey's floor cut them (fmIndex). */
function fmRoom(b, free) {
  const H = b.fmHall; if (!H || H.door === null || surfGuess(H.wall) === "wood" || b.airy) return;
  const { x0, z0, w, d, h } = b, pale = surfGuess(H.wall) === "plaster", v = new Vox(), top = h - 0.2;
  const Fs = { n: fmFace(0, 1, z0 + 1, x0 + 1, x0 + w - 1), s: fmFace(0, -1, z0 + d - 1, x0 + 1, x0 + w - 1), w: fmFace(2, 1, x0 + 1, z0 + 1, z0 + d - 1), e: fmFace(2, -1, x0 + w - 1, z0 + 1, z0 + d - 1) };
  fmRaw(() => { for (const s of ["n", "s", "w", "e"]) {
    const F = Fs[s], X = F.ax === 0, mid = X ? x0 + w / 2 : z0 + d / 2;
    // the holes of this wall: its windows, and its doorway with its frame
    const holes = b.wins.filter((q) => q.s === s).map((q) => [q.a - 0.16, q.a + q.ww + 0.16, q.y - 0.15, q.y + q.hh + 0.01]); if (s === H.door) holes.push([mid - H.DW / 2 - 0.31, mid + H.DW / 2 + 0.31, 0, H.DH + 0.31]);
    const holed = (y0, y1) => (a, e) => holes.some((q) => a < q[1] && e > q[0] && y0 < q[3] && y1 > q[2]);
    surfAs(v, "keep", () => { for (const [a, e] of fmRuns(free, F, F.a0, F.a1, F_ + 0.01, 1.125, 0, 0.03125, 0.25, holed(0, 1.125))) { fmOn(v, F, a, e, F_, 1.125, 0, 0.03125, pale ? "#93939c" : H.wall, 8); fmCount("room feet"); } });
    fmPlain(v, () => { for (const [a, e] of fmRuns(free, F, F.a0, F.a1, 1.125, 1.25, 0, 0.0625, 0.25, holed(1.125, 1.25))) { fmOn(v, F, a, e, 1.125, 1.25, 0, 0.0625, "#5a3a1e"); fmCount("room rails"); } });
    // a post, in pieces up the wall: each quarter of a metre that is free
    surfAs(v, "timber", () => { for (let k = Math.ceil((F.a0 + 0.4) / 3); k * 3 - 0.0875 <= F.a1; k++) {
      const a = k * 3 - 0.4, e = a + 0.3125; if (a < F.a0) continue; let from = null;
      for (let y = F_; ; y += 0.25) {
        const end = y >= top - 0.02, y1 = Math.min(top, y + 0.25), ok = !end && free(fmVol(F, a - 0.02, e + 0.02, y + 0.01, y1 - 0.01, 0.01, 0.2)) && !holed(y, y1)(a, e);
        if (ok && from === null) from = y;
        if (!ok && from !== null) { const to = Math.min(y, top); if (to - from >= 0.5) { fmOn(v, F, a, e, from, to, 0, 0.125, "#4a2f18"); fmCount("room posts"); } from = null; }
        if (end) break;
      }
    } });
  } });
  if (!v.q.a) return; v.bx = null; { const g = onTop(b, v).children.at(-1); g.userData.fm = true; g.traverse((m) => (m.castShadow = false)); } fmCount("rooms");
}
let F_;

export function* init() {
F_ = F; // the floor's level inside (35-buildings.js)
yield* fmQuietly((function* () { const free = fmIndex(); for (const b of buildings) { fmRoom(b, free); yield; } })());
// #formestat: what was laid, and what a frame draws (body[data-formes])
if (hk("formestat")) setTimeout(() => {
  let tris = 0, meshes = 0; scene.traverse((m) => { if (m.isMesh && m.parent?.userData.fm) { tris += m.geometry.attributes.position.count / 3; meshes++; } });
  R.info.autoReset = false; R.info.reset(); R.render(scene, cam); const calls = R.info.render.calls, drawn = R.info.render.triangles; R.info.autoReset = true;
  document.body.dataset.formes = JSON.stringify({ ...FM.n, shapeTris: tris, shapeMeshes: meshes, calls, drawn, shown: FM.lods.filter((l) => l.levels[0].object.visible).length });
}, 4000);
}
