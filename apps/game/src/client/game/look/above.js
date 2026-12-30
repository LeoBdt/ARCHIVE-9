import * as T from "three";
import { R, scene } from "../engine/three-setup.js";
import { grassMat } from "../world/land.js";
import { bodies, movers, player, visitors } from "../actors/people.js";
import { units } from "../actors/units.js";
import { FALL_U } from "../world/weather-fall.js";
import { U } from "./state.js";

/* ---------- the colours of the kingdom seen from above, half a metre a cell ----------
   Its heights are known (the weather takes them for the rain, weather-fall.js: FALL_U.uTop); here are its colours, taken once the same way.
   Two things read it: the tall grass (where there is grass, of which green), and what the water and the puddles reflect (a wall, a tree, a mast:
   a ray walks over the heights and takes the colour of what it meets). In a: 1 where it is grass, 0.5 elsewhere, 0 nothing. */
const N = 1024, W = 512; let rt = null, stale = true;
export const staleAbove = () => { stale = true; };
export function aboveFrame() {
  if (!stale || !FALL_U.uTop.value) return; stale = false;
  rt ??= new T.WebGLRenderTarget(N, N, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: true });
  const off = [], moving = new Set([player, ...visitors, ...units, ...[...movers].map((m) => m.o), ...[...bodies].map(([o]) => o)]), hide = (o) => { if (o.visible) { o.visible = false; off.push(o); } }, swap = [];
  // the world's own boxes carry their colour on their corners; anything else (the shop, a statue, a cart) is taken in its material's one colour, or grass would grow through its roof
  const made = new Map(), mk = (key, a, c) => { let m = made.get(key); if (!m) made.set(key, (m = new T.ShaderMaterial({ blending: T.NoBlending, side: T.DoubleSide, vertexColors: !c, uniforms: { one: { value: c ?? null } }, vertexShader: `uniform vec3 one; varying vec3 vC; void main() { vC = ${c ? "one" : "color"}; vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
p = instanceMatrix * p;
#endif
gl_Position = projectionMatrix * modelViewMatrix * p; }`, fragmentShader: `varying vec3 vC; void main() { gl_FragColor = vec4(sqrt(vC), ${a}); }` }))); m.userData.own = true; return m; };
  scene.traverse((o) => { if (moving.has(o)) return hide(o); if (!o.isMesh && !o.isLine && !o.isPoints && !o.isSprite) return; const m = o.material;
    if (!o.isMesh || Array.isArray(m) || m.transparent || !m.colorWrite || m.userData.own || o.userData.look || o.userData.ghost) { swap.push([o, null, o.layers.mask]); o.layers.mask = 0; return; }
    swap.push([o, m]); o.material = m === grassMat ? mk("land", "1.0") : m.vertexColors && o.geometry.attributes.color ? mk("rest", "0.5") : mk(m.color?.getHex() ?? 0, "0.5", m.color?.clone() ?? new T.Color(0.2, 0.2, 0.2)); });
  const view = new T.OrthographicCamera(-W / 2, W / 2, W / 2, -W / 2, 1, 400), bg = scene.background, auto = R.shadowMap.autoUpdate, cc = R.getClearColor(new T.Color()), ca = R.getClearAlpha(), was = R.getRenderTarget();
  view.position.set(0, 300, 0); view.up.set(0, 0, 1); view.lookAt(0, 0, 0); view.scale.x = -1; view.updateMatrixWorld(); // row 0 is z = -256, as in the heights
  scene.background = null; R.shadowMap.autoUpdate = false; R.setClearColor(0, 0); R.setRenderTarget(rt); R.clear(); R.render(scene, view); R.setRenderTarget(was); R.setClearColor(cc, ca); scene.background = bg; R.shadowMap.autoUpdate = auto; R.shadowMap.needsUpdate = true;
  for (const [o, m, l] of swap) if (m) o.material = m; else o.layers.mask = l; for (const o of off) o.visible = true; for (const m of made.values()) m.dispose(); U.lkAbove.value = rt.texture; U.lkTop.value = FALL_U.uTop.value;
}
// height and kind, then colour and grass, of a place
export const ABOVE = `
#ifndef LK_ABOVE
#define LK_ABOVE
#ifndef LK_STEPS
#define LK_STEPS 12
#define LK_STRIDE 1.42
#endif
uniform sampler2D lkTop, lkAbove; vec2 lkTopAt(vec2 p) { return textureLod(lkTop, p / ${W}.0 + 0.5, 0.0).rg; } vec4 lkAboveAt(vec2 p) { vec4 c = textureLod(lkAbove, p / ${W}.0 + 0.5, 0.0); return vec4(c.rgb * c.rgb, c.a); }
// what a ray sent off by the water meets: twelve steps, each longer than the last (five longer ones in the light tier). rgb: its colour as it is lit, a: 1 when it met something
vec4 lkMirror(vec3 p, vec3 r, vec3 light) { float t = 0.35; r.y = max(r.y, 0.04); for (int i = 0; i < LK_STEPS; i++) { vec3 q = p + r * t; float h = lkTopAt(q.xz).x; if (h > q.y && h > p.y + 0.3) { vec4 c = lkAboveAt(q.xz); return vec4(c.rgb * light * 0.62, 1.0); } t *= LK_STRIDE; } return vec4(0.0); }
#endif
`;
