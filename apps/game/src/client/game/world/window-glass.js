import { T } from "../engine/boot.js";
import { S, WIN_DARK, WIN_LIT } from "../engine/three-setup.js";
import { critters } from "./surroundings.js";
import { applySky, set_applySky } from "./sky.js";

/* ---------- the panes: glass you see through, by day and by night (decided 25/12) ----------
   Before, a pane was drawn opaque (its opacity was worked out but never given to the material) and, at night, a lit one was ADDED over the
   room: through it everything read 5 to 14 times brighter than it is, up to pure white (hash wincheck, tools: body[data-win]).
   Now: never added, always blended. Close by, a pane is a faint tint (GLASS_NEAR of its colour: at most 20 screen levels out of 255 over what
   is behind it, so a room and the street read the same through it as without it). Far away the rooms have no real lamp (the pool of lights
   goes to the nearest ones, 82-lights.js), so the pane takes over there: it goes up to the strength the sky gives it (userData.o, 60-sky.js:
   clear by day, warm for a lit room at night, dark blue for an unlit one) between GLASS_FADE[0] and [1] metres from the camera. */
const GLASS_NEAR = 0.1, GLASS_FADE = [14, 32];

export function init() {
 // 14 m: inside it a room is close enough to hold a real lamp; 32 m: past the 25 m the pool reaches
for (const m of [WIN_LIT, WIN_DARK]) {
  const inner = m.onBeforeCompile, far = (m.userData.far = { value: 0.3 });
  m.opacity = GLASS_NEAR;
  m.onBeforeCompile = (s, r) => {
    inner?.call(m, s, r); s.uniforms.uGlassFar = far;
    s.vertexShader = "varying float vGlassD;\n" + s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vGlassD = length(mvPosition.xyz);");
    s.fragmentShader = "varying float vGlassD; uniform float uGlassFar;\n" + s.fragmentShader.replace("#include <opaque_fragment>", `diffuseColor.a = max(diffuseColor.a, uGlassFar * smoothstep(${GLASS_FADE[0].toFixed(1)}, ${GLASS_FADE[1].toFixed(1)}, vGlassD));\n#include <opaque_fragment>`);
  };
  m.needsUpdate = true;
}
{
  const sky0 = applySky;
  set_applySky(function (l) { sky0(l); for (const m of [WIN_LIT, WIN_DARK]) m.blending = T.NormalBlending; });
}
// from inside a room every pane stays clear, the far ones too (the window at the other end of a hall is a view of the street, not a far lamp)
critters.push({ tick: () => { for (const m of [WIN_LIT, WIN_DARK]) m.userData.far.value = S.room ? 0 : m.userData.o ?? 0.3; } });
}
