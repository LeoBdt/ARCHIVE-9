import { scene } from "../engine/three-setup.js";
import { water } from "../world/land.js";
import { on } from "./state.js";
import { wearAs } from "./wear.js";

/* ---------- water: the moat, the lake, the pond, the brook (one material, the game's) ----------
   The game's picture of strokes that slides is replaced by a surface: turquoise over the banks and deep in the middle, ripples cut on the world's
   own pixels (an eighth of a metre) that tilt it, the sky in it (more as you look along it), the sun's path, the lamps' light drawn out towards you at
   night, a rim of foam that breathes along the bank, and a net of light on the shallow bed. */
export function initWater() {
  let mat = null; scene.traverse((o) => { if (o.material?.map === water) mat = o.material; }); if (!mat) return;
  wearAs(mat, (s, o) => {
    if (!on("eau")) return;
    s.fragmentShader = `uniform sampler2D lkShore; float lkWave(vec2 p) { return lkN(p * 0.55 + vec2(lkT * 0.28, lkT * 0.13)) * 0.6 + lkN(p * 1.35 - vec2(lkT * 0.42, lkT * -0.3)) * 0.4; }
      vec3 lkWn; float lkSo; vec2 lkWq;
      ` + s.fragmentShader.replace("#include <map_fragment>", `{ vec3 p = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition; lkWq = (floor(p.xz * 8.0) + 0.5) / 8.0; float s0 = texture2D(lkShore, lkWq / 512.0 + 0.5).r * 4.0, near = 1.0 - smoothstep(60.0, 160.0, length(vViewPosition));
        float a = lkWave(lkWq), b = lkWave(lkWq + vec2(0.25, 0.0)), c = lkWave(lkWq + vec2(0.0, 0.25)); lkWn = normalize(vec3((a - b) * 0.75 * near, 1.0, (a - c) * 0.75 * near)); lkSo = s0;
        vec3 deep = vec3(0.012, 0.10, 0.22), mid = vec3(0.02, 0.24, 0.36), shal = vec3(0.10, 0.50, 0.50); vec3 w = mix(shal, mix(mid, deep, smoothstep(1.6, 4.0, s0)), smoothstep(0.1, 1.9, s0 + (a - 0.5) * 0.7));
        // the net of light on the bed
        vec2 n1 = lkWq * 0.9 + vec2(lkT * 0.16, lkT * 0.09), n2 = lkWq * 1.15 - vec2(lkT * 0.12, -lkT * 0.14); float net = 1.0 - abs(lkN(n1) - lkN(n2)) * 6.0; net = step(0.72, net) * (1.0 - smoothstep(0.4, 2.6, s0)) * near;
        w += vec3(0.16, 0.26, 0.2) * net * (1.0 - lkNight * 0.8); w *= 0.92 + 0.16 * step(0.56, a);
        diffuseColor.rgb = w; }`);
    o.late = `{ vec3 v = normalize(lkAt - lkO), r = reflect(v, lkWn); r.y = abs(r.y); float fr = 0.05 + 0.85 * pow(1.0 - max(dot(-v, lkWn), 0.0), 4.0); vec3 sk = lkSky(r); sk *= 0.72 + 0.28 * step(0.0, r.y);
      lkC = mix(lkC, sk, clamp(fr, 0.0, 0.85)); float g = pow(max(dot(r, lkSunDir), 0.0), 260.0); lkC += lkSunGlow * step(0.32, g) * lkSunK * mix(5.0, 2.2, lkNight);
      // sparkles: a few of the surface's pixels catch the sun, never the same ones
      float sp = step(0.988, lkH(lkWq * 8.0 + floor(lkT * 5.0 + lkH(lkWq) * 9.0))) * smoothstep(0.5, 0.75, lkWave(lkWq * 1.3)); lkC += sp * lkSunK * (lkSunGlow * 1.4 + 0.15) * (1.0 - 0.6 * lkNight) * (1.0 - smoothstep(40.0, 110.0, lkDist));
      #if (NUM_POINT_LIGHTS > 0)
        if (lkNight > 0.05) for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 lp = transpose(mat3(viewMatrix)) * pointLights[i].position + cameraPosition, l = lp - lkAt; float d = length(l); l /= d; vec3 rr = r; rr.y *= 0.55; rr = normalize(rr); vec3 ll = normalize(vec3(l.x, l.y * 0.55, l.z)); lkC += pointLights[i].color * pow(max(dot(rr, ll), 0.0), 90.0) * 0.05 * lkNight * (1.0 - smoothstep(10.0, 34.0, d)); }
      #endif
      float br = 0.16 + 0.16 * sin(lkT * 0.9 + lkN(lkWq * 0.35) * 9.0) + 0.3 * (lkN(lkWq * 1.7 + lkT * 0.2) - 0.35), foam = step(lkSo, max(br, 0.06)), ring = step(abs(lkSo - 0.75 - 0.22 * sin(lkT * 0.7 + lkN(lkWq * 0.3) * 8.0)), 0.07) * step(0.52, lkN(lkWq * 1.1 + 9.0));
      vec3 fo = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(0.02)); lkC = mix(lkC, fo * vec3(0.72, 0.84, 0.86), clamp(foam * 0.85 + ring * 0.4, 0.0, 1.0)); }`;
  });
}
