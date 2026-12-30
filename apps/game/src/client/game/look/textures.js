import { MTILE_DEF, MTILE_GLSL } from "../engine/tiles.js";
import { grassMat } from "../world/land.js";
import { SURF_ROOM } from "../engine/surfaces.js";
import { U, full, on } from "./state.js";
import { L, drawTiles } from "./tiles.js";
import { ABOVE } from "./above.js";
import { ROOM } from "./rooms.js";
import { wearAs, wearVoxel } from "./wear.js";

/* ---------- textures: what the look lays on the world's surfaces ----------
   1. the tiles in colour (tiles.js), read by the game's own rule: same place, same blocks, same fading before the noise. A block takes a tone, and now
      a hue too: a wall is of a hundred stones, warm and cold, instead of one grey.
   2. what no tile can know, from where the place is: moss and damp at the foot of walls and in the corners (the 3D picture says how open they are),
      moss between the paving stones in patches, long streaks of rain on walls, beds of another colour in the cliffs, meadows that turn from blue to
      yellow green, flowers in the grass, trees that are not all of one green. Slow changes, metres wide: they are what is left to see from far. */
const reading = () => `precision highp sampler2DArray; uniform sampler2DArray lkTl, lkTlId; uniform vec4 lkTA[${MTILE_DEF.length}], lkTB[${MTILE_DEF.length}];
vec3 lkCh = vec3(1.0); float lkAl = 1.0, lkSeen = 0.0, lkRaw = 0.0; int lkLy = -1;
float tlHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float tile(int l, vec2 p, vec2 gx, vec2 gy) {
  vec4 A = lkTA[l], B = lkTB[l]; vec2 uv = p * A.x; float fl = float(l), la = length(gx), lb = length(gy), mpp = max(max(min(la, lb), max(la, lb) * 0.25), 1e-6), far = 1.0 - smoothstep(0.35, 0.9, max(la, lb) / B.y);
  lkSeen = smoothstep(0.7, 1.35, B.w / mpp); vec4 t = textureGrad(lkTl, vec3(uv, fl), gx * A.x, gy * A.x); vec3 c = mix(vec3(1.0), t.rgb * 2.0, lkSeen); lkRaw = t.a; lkAl = mix(0.8, t.a, lkSeen); lkLy = l;
  if (A.y + A.z > 0.0 && far > 0.0) { vec2 ib = floor(textureLod(lkTlId, vec3(uv, fl), 0.0).rg * 255.0 + 0.5);
    if (ib.x > 0.5) { float h = tlHash(vec3(floor(uv) - vec2(mod(ib.y, 2.0), floor(ib.y * 0.5)) + 17.0, ib.x)), h2 = fract(h * 61.7), h3 = fract(h * 173.3) * 2.0 - 1.0, tone = (floor(h * 5.0) - 2.0) * 0.5 * A.y;
      if (h2 > 0.88) { tone += (h2 > 0.95 ? 0.8 : -1.0) * A.z; h3 = h2 > 0.95 ? 1.6 : -1.6; }
      c *= mix(vec3(1.0), (1.0 + tone) * (1.0 + A.w * h3 * vec3(1.0, -0.1, -1.15)), far); } }
  float m = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-3); lkCh = c / m; return m;
}`;
// what is added once the tile is laid. q: the place on the face, cut on the tile's own texels. n: which way the face looks
const places = () => `{ vec3 p = lkTp, n = lkTn, q = (floor((p - n * 0.02) * 16.0) + 0.5) / 16.0; bool up = n.y > 0.5; vec2 f = up ? q.xz : vec2(abs(n.x) > 0.5 ? q.z : q.x, q.y); diffuseColor.rgb *= lkCh; float cl = 1.0 - lkVq.a, sky = 1.0 - smoothstep(0.8, 3.0, lkTopAt(p.xz + n.xz * 0.9).x - p.y); // (sky: nothing green grows in a cave)
#ifdef LK_VOXEL
  if (vSurf.z > -0.5 && vSurf.z < ${SURF_ROOM}.0 - 0.5 && lkOut > 0.5) { int l = int(vSurf.z + 0.5); bool wall = l == ${L.wall3} || l == ${L.keep3}, pave = l == ${L.flag2} || l == ${L.cob3}; float big = lkN(f * 0.13 + 7.0), mid = lkN(f * 0.45 + 3.0), h1 = lkH(floor(f * 16.0));
    if (wall || l == ${L.plas3}) {
      diffuseColor.rgb *= mix(vec3(0.90, 0.88, 0.95), vec3(1.08, 1.02, 0.93), smoothstep(0.25, 0.75, big));
      if (!up) { float s = lkN(vec2(f.x * 2.6, f.y * 0.16)) * lkN(vec2(f.x * 0.7 + 5.0, f.y * 0.09)); diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.3, 0.62, s);
        // the foot: earth, then damp, then moss that climbs higher where it is closed in and where the sun never comes
        float hgt = vSurfQ.x, k = lkN(vec2(f.x * 1.3, 2.0)) * 0.7 + lkH(vec2(floor(f.x * 8.0), 5.0)) * 0.3, reach = (0.25 + 1.1 * k + 0.35 * min(cl, 0.5) + (n.z < -0.5 ? 0.35 : 0.0)) * (wall ? 1.0 : 0.5);
        reach *= p.y < -0.5 ? 0.45 : 1.0; float a = hgt > -0.2 ? 1.0 - hgt / reach : 0.0; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.68, 0.66), clamp(a * 1.6, 0.0, 1.0));
        if (wall && a > 0.0 && a * 1.25 + (0.7 - lkAl) * 0.35 > h1 * 0.8 + mid * 0.45) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.225, 0.040) * (0.62 + 0.75 * h1) * mix(1.0, 1.5, step(0.86, h1)), 0.88); }
      else if (wall && mid + (0.6 - lkAl) * 0.3 > 0.66 + h1 * 0.2) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.25, 0.06) * (0.7 + 0.6 * h1), 0.7);
    } else if (pave) { diffuseColor.rgb *= mix(vec3(0.89, 0.90, 0.98), vec3(1.07, 1.02, 0.94), smoothstep(0.28, 0.72, big)) * (0.88 + 0.14 * mid);
      if (up && p.y > -1.0 && lkAl < 0.35 && (l == ${L.cob3} ? 0.0 : 0.08) + mid * 0.7 + min(cl, 0.4) * 0.4 > 0.52 + h1 * 0.25) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.24, 0.05) * (0.7 + 0.5 * h1), 0.8 * lkSeen); }
    else if (l == ${L.rtile2} || l == ${L.slate3} || l == ${L.thatch3}) { diffuseColor.rgb *= mix(vec3(0.86, 0.86, 0.97), vec3(1.12, 1.04, 0.92), smoothstep(0.25, 0.75, lkN(f * 0.3 + p.y * 0.2)));
      if (lkN(q.xz * 0.42 + q.y * 0.3 + 11.0) > 0.80 + h1 * 0.16 && l != ${L.thatch3}) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.23, 0.06) * (0.65 + 0.7 * h1), 0.6); }
    else if (l == ${L.wood3} || l == ${L.tim3}) diffuseColor.rgb *= mix(vec3(0.88, 0.88, 0.94), vec3(1.10, 1.03, 0.94), mid);
  }
  if (lkOut < 0.5 && vSurf.z > -0.5 && !(vSurf.z > ${SURF_ROOM}.0 - 0.5 && mod(vSurf.x + 0.4, 3.0) < 0.3125)) lkRoom(diffuseColor.rgb, p, n, int(vSurf.z + 0.5));
  if (vNsF > 0.5) { int k = int(vNsF + 0.5); float h1 = lkH(floor(f * 16.0) + floor(q.y));
    if (k == 1) { // rock: beds of another colour every few metres, tilted a little, then what grows on its ledges
      float bed = lkN(vec2(q.y * 0.42 + dot(q.xz, vec2(0.035, -0.02)), dot(q.xz, vec2(0.012, 0.017)))), wide = lkN(q.xz * 0.045 + q.y * 0.03); vec3 warm = vec3(1.20, 1.0, 0.86), cold = vec3(0.84, 0.95, 1.14);
      diffuseColor.rgb *= mix(cold, warm, smoothstep(0.3, 0.7, bed * 0.6 + wide * 0.4)) * (0.86 + 0.28 * bed);
      if (up && sky > 0.5 && lkN(q.xz * 0.35) * 0.8 + lkN(q.xz * 1.4) * 0.3 > 0.52 + h1 * 0.12) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.25, 0.05) * (0.7 + 0.6 * h1), 0.85);
      else if (!up && sky > 0.5 && lkN(vec2(f.x * 0.6, f.y * 0.12)) > 0.66 + h1 * 0.12) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.21, 0.06) * (0.7 + 0.5 * h1), 0.6);
    } else if (k == 11 || k == 12 || k == 4 || k == 5) { float t = lkN(p.xz * 0.16 + 2.0), y = lkN(p.xz * 0.5 + p.y * 0.4); // one tree is bluer, the next one yellower
      diffuseColor.rgb *= mix(vec3(0.80, 0.96, 1.10), vec3(1.22, 1.05, 0.80), smoothstep(0.25, 0.75, t)) * mix(vec3(0.90, 0.93, 0.98), vec3(1.10, 1.08, 1.0), y); if (up) diffuseColor.rgb *= vec3(1.12, 1.08, 0.94); }
    else if (k == 6 || k == 8) { diffuseColor.rgb *= lkMeadow(q.xz); }
    else if (k == 2) { diffuseColor.rgb *= mix(vec3(0.84, 0.92, 1.08), vec3(1.05, 1.02, 0.97), smoothstep(0.3, 0.7, lkN(q.xz * 0.12 + q.y * 0.3))) * (1.0 + 0.12 * step(0.97, h1)); } // snow: blue in the hollows, a grain that catches the light
    else if (k == 7) diffuseColor.rgb *= mix(vec3(0.86, 0.86, 0.90), vec3(1.10, 1.04, 0.96), lkN(q.xz * 0.35)); }
#endif
}`;
// the light tier's: the same places, the same colours, told by two slow noises instead of a dozen. What goes: the streaks of rain, the moss on roofs and on the tops of walls, the beds in the cliffs
const placesLight = () => `{ vec3 p = lkTp, n = lkTn, q = (floor((p - n * 0.02) * 16.0) + 0.5) / 16.0; bool up = n.y > 0.5; vec2 f = up ? q.xz : vec2(abs(n.x) > 0.5 ? q.z : q.x, q.y); diffuseColor.rgb *= lkCh; float h1 = lkH(floor(f * 16.0));
#ifdef LK_VOXEL
  if (lkOut < 0.5) { if (vSurf.z > -0.5 && !(vSurf.z > ${SURF_ROOM}.0 - 0.5 && mod(vSurf.x + 0.4, 3.0) < 0.3125)) lkRoom(diffuseColor.rgb, p, n, int(vSurf.z + 0.5)); }
  else { int l = vSurf.z > -0.5 && vSurf.z < ${SURF_ROOM}.0 - 0.5 ? int(vSurf.z + 0.5) : -1, k = int(vNsF + 0.5); float big = lkN((up ? f : f + p.y * 0.3) * 0.16 + 7.0); vec3 cold = vec3(0.89, 0.89, 0.97), warm = vec3(1.08, 1.02, 0.93);
    if (k == 0) diffuseColor.rgb *= mix(cold, warm, smoothstep(0.25, 0.75, big));
    if (l == ${L.wall3} || l == ${L.keep3}) { float a = up || vSurfQ.x < -0.2 ? 0.0 : 1.0 - vSurfQ.x / (0.3 + 1.3 * lkN(vec2(f.x * 1.3, 2.0))); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.68, 0.66), clamp(a * 1.6, 0.0, 1.0)); if (a * 1.25 > h1 * 0.8 + 0.22) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.225, 0.040) * (0.62 + 0.75 * h1), 0.88); }
    else if (l == ${L.flag2} && up && p.y > -1.0 && lkAl < 0.35 && big > 0.6 + h1 * 0.25) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.24, 0.05) * (0.7 + 0.5 * h1), 0.8 * lkSeen);
    else if (k == 1) { diffuseColor.rgb *= mix(vec3(0.84, 0.95, 1.14), vec3(1.20, 1.0, 0.86), smoothstep(0.3, 0.7, big)); if (up && p.y > -1.0 && lkN(q.xz * 0.35) > 0.55 + h1 * 0.15 && lkTopAt(p.xz).x < p.y + 0.8) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.25, 0.05) * (0.7 + 0.6 * h1), 0.85); }
    else if (k == 11 || k == 12 || k == 4 || k == 5) { diffuseColor.rgb *= mix(vec3(0.78, 0.95, 1.08), vec3(1.24, 1.07, 0.84), smoothstep(0.25, 0.75, lkN(p.xz * 0.16 + 2.0))); if (up) diffuseColor.rgb *= vec3(1.12, 1.08, 0.94); }
    else if (k == 6 || k == 8) diffuseColor.rgb *= lkMeadow(q.xz); }
#endif
}`;
const MEADOW = `vec3 lkMeadow(vec2 p) { float a = lkN(p * 0.055 + 3.0), b = lkN(p * 0.21 + 9.0); return mix(vec3(0.76, 0.98, 1.12), vec3(1.30, 1.06, 0.74), smoothstep(0.22, 0.78, a * 0.62 + b * 0.38)) * (0.90 + 0.2 * b); }
// a petal: white, yellow, pink or violet, by the patch it stands in
vec3 lkPetal(vec2 p, vec2 k) { float h = fract(lkN(p * 0.12) * 3.1 + lkH(k) * 0.34); return h < 0.3 ? vec3(0.95, 0.93, 0.86) : h < 0.55 ? vec3(1.0, 0.68, 0.08) : h < 0.78 ? vec3(0.95, 0.22, 0.36) : vec3(0.42, 0.26, 0.95); }
`;
const WHERE = "vec3 lkTp = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition, lkTn = transpose(mat3(viewMatrix)) * normalize(vNormal); ";
// (into the uniforms every material shares)
const tiles = () => { if (!U.lkTl.value) { const t = drawTiles(); for (const k in t) U[k].value = t[k].value; } };
export function initTextures() {
  const T_GLSL = reading(), PLACE = places(), PLACE_LIGHT = placesLight(); // (the tiles have their numbers once the world is built)
  wearVoxel((s, m, o) => { if (!on("textures") || !s.fragmentShader.includes(MTILE_GLSL)) return; tiles(); o.vq = true;
    s.fragmentShader = s.fragmentShader.replace(MTILE_GLSL, T_GLSL).replaceAll("uTlA", "lkTA").replaceAll("uTlB", "lkTB"); o.head = ABOVE + ROOM + MEADOW + (s.vertexShader.includes("attribute float surf") ? "#define LK_VOXEL\n" : ""); o.paint = WHERE + "lkVq = lkVolAt(lkTp + lkTn * 0.8);\n" + (full() ? PLACE : PLACE_LIGHT); });
  wearAs(grassMat, (s, o) => { if (!on("textures")) return; tiles(); o.vq = true; o.head = T_GLSL + "\n" + MEADOW; const f = s.fragmentShader, a = f.indexOf("{ vec2 gx = dFdx(vMapUv)"), b = f.indexOf("/ mpp)); }", a) + 10; if (a < 0) return;
    s.fragmentShader = f.slice(0, a) + `{ ${WHERE} lkVq = lkVolAt(lkTp + lkTn * 0.8); vec2 g = lkTp.xz, gx = dFdx(g), gy = dFdy(g), q = (floor(g * 16.0) + 0.5) / 16.0; float m = tile(${L.grass3}, g, gx, gy); diffuseColor.rgb *= 0.5 * m * lkCh * lkMeadow(q);
      if (lkRaw > 0.4 && lkSeen > 0.0 && lkN(q * 0.17 + 21.0) > 0.36) lkPt = vec4(lkPetal(q, floor(q * 16.0)), lkSeen); }` + f.slice(b); o.head += "vec4 lkPt = vec4(0.0);\n"; o.paint = "diffuseColor.rgb = mix(diffuseColor.rgb, lkPt.rgb * 0.9, lkPt.a);"; });
}
