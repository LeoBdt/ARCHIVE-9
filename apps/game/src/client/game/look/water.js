import { scene } from "../engine/three-setup.js";
import { water } from "../world/land.js";
import { ABOVE } from "./above.js";
import { MIRROR, mirrorHide } from "./mirror.js";
import { wearAs } from "./wear.js";

/* ---------- water: the moat, the lake, the pond, the brook (one material, the game's) ----------
   The game's picture of strokes that slides is replaced by a surface: turquoise over the banks and deep in the middle, ripples cut on the world's
   own pixels (an eighth of a metre) that tilt it, the sky in it (more as you look along it), the sun's path, the lamps' light drawn out towards you at
   night, a rim of foam that breathes along the bank, and a net of light on the shallow bed. */
export function initWater() {
  // the waterfall: its drawing keeps falling; sheets of white run down it, it is paler where it breaks and at its foot, and the sky shows in it
  scene.traverse((o) => { const m = o.material; if (!m?.emissiveMap || m.emissiveIntensity !== 0.12 || m.side !== 2) return; wearAs(m, (s, w) => { 
    w.late = `{ vec3 q = floor(lkAt * 8.0) / 8.0; float y = q.y + lkT * 9.0, a = lkN(vec2(q.z * 1.7 + q.x, y * 0.22)) * 0.6 + lkN(vec2(q.z * 4.1, y * 0.5)) * 0.4, foot = 1.0 - smoothstep(0.0, 5.0, q.y), wh = clamp(step(0.55, a) * 0.42 + step(0.68, a) * 0.3 + foot * step(0.38, a) * 0.6, 0.0, 0.92);
      vec3 li = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(0.03)); lkC = mix(lkC * vec3(0.8, 1.25, 1.2) + lkSkyM * 0.10, li * vec3(0.80, 0.93, 1.0) * 0.95 + lkSkyH * 0.08, wh); }`; }); });
  // the pool under the well: it keeps its slow strokes, and holds the room over them (mirror.js), more as you look along it
  scene.traverse((o) => { if (!o.userData.wellWater) return; mirrorHide.push(o); wearAs(o.material, (s, w) => {
    s.fragmentShader = MIRROR + "float lkWellW(vec2 p) { return lkN(p * 0.8 + vec2(lkT * 0.16, lkT * 0.09)) * 0.6 + lkN(p * 2.1 - vec2(lkT * 0.22, lkT * -0.17)) * 0.4; }\n" + s.fragmentShader;
    w.late = `{ vec2 q = (floor(lkAt.xz * 12.0) + 0.5) / 12.0; float a = lkWellW(q), b = lkWellW(q + vec2(0.2, 0.0)), c = lkWellW(q + vec2(0.0, 0.2)); vec3 v = normalize(lkAt - lkO), n = normalize(vec3((a - b) * 0.35, 1.0, (a - c) * 0.35));
      float fr = 0.20 + 0.72 * pow(1.0 - max(dot(-v, n), 0.0), 2.2); vec4 m = lkMirAt(vec3(q.x, lkAt.y, q.y), n, 0.35); lkC = mix(lkC, m.rgb, m.a * fr); gl_FragColor.a = mix(gl_FragColor.a, 1.0, m.a * fr); }`; }); });
  let mat = null; scene.traverse((o) => { if (o.material?.map === water) { mat = o.material; mirrorHide.push(o); } }); if (!mat) return;
  wearAs(mat, (s, o) => {
    o.def.push("LK_DIM 0.22"); // (deep water keeps little of the light that falls in it)
    s.fragmentShader = ABOVE + MIRROR + `uniform sampler2D lkShore; float lkWave(vec2 p) { return lkN(p * 0.55 + vec2(lkT * 0.28, lkT * 0.13)) * 0.6 + lkN(p * 1.35 - vec2(lkT * 0.42, lkT * -0.3)) * 0.4; }
      vec3 lkWn; float lkSo; vec2 lkWq;
      ` + s.fragmentShader.replace("#include <map_fragment>", `{ vec3 p = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition; lkWq = (floor(p.xz * 8.0) + 0.5) / 8.0; float s0 = texture2D(lkShore, lkWq / 512.0 + 0.5).r * 4.0, near = 1.0 - smoothstep(60.0, 160.0, length(vViewPosition));
        float a = lkWave(lkWq), b = lkWave(lkWq + vec2(0.25, 0.0)), c = lkWave(lkWq + vec2(0.0, 0.25)); lkWn = normalize(vec3((a - b) * 0.5 * near, 1.0, (a - c) * 0.5 * near)); lkSo = s0;
        vec3 deep = vec3(0.012, 0.10, 0.22), mid = vec3(0.02, 0.24, 0.36), shal = vec3(0.10, 0.50, 0.50); vec3 w = mix(shal, mix(mid, deep, smoothstep(1.6, 4.0, s0)), smoothstep(0.1, 1.9, s0 + (a - 0.5) * 0.7));
        // the net of light on the bed
        vec2 n1 = lkWq * 0.9 + vec2(lkT * 0.16, lkT * 0.09), n2 = lkWq * 1.15 - vec2(lkT * 0.12, -lkT * 0.14); float net = 1.0 - abs(lkN(n1) - lkN(n2)) * 6.0; net = step(0.72, net) * (1.0 - smoothstep(0.4, 2.6, s0)) * near;
        w += vec3(0.16, 0.26, 0.2) * net * (1.0 - lkNight * 0.8); w *= 0.92 + 0.16 * step(0.56, a);
        diffuseColor.rgb = w; }`);
    o.late = `{ vec3 v = normalize(lkAt - lkO), r = reflect(v, lkWn); r.y = abs(r.y); float fr = 0.12 + 0.80 * pow(1.0 - max(dot(-v, lkWn), 0.0), 2.6); vec3 sk = lkSky(r); vec4 mi = lkMirOn > 0.5 ? vec4(0.0) : lkMirror(vec3(lkWq.x, lkAt.y, lkWq.y), normalize(vec3(r.x, r.y * 0.8 + 0.02, r.z)), (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(0.03))); sk = mix(sk * 0.86, mi.rgb, mi.a); vec4 pm = lkMirAt(lkAt, lkWn, 0.22); sk = mix(sk, pm.rgb * vec3(0.90, 0.97, 1.0), pm.a);
      lkC = mix(lkC, sk, clamp(fr, 0.0, 0.85)); float g = pow(max(dot(r, lkSunDir), 0.0), 260.0); lkC += lkSunGlow * step(0.32, g) * lkSunK * mix(5.0, 2.2, lkNight);
      // sparkles: a few of the surface's pixels catch the sun, never the same ones
      float sp = step(0.988, lkH(lkWq * 8.0 + floor(lkT * 5.0 + lkH(lkWq) * 9.0))) * smoothstep(0.5, 0.75, lkWave(lkWq * 1.3)); lkC += sp * lkSunK * (lkSunGlow * 1.4 + 0.15) * (1.0 - 0.6 * lkNight) * (1.0 - smoothstep(40.0, 110.0, lkDist));
      #if (NUM_POINT_LIGHTS > 0)
        // a lamp on water at night: a narrow streak that comes to you, as wide as the ripples tilt it, cut by them
        if (lkNight > 0.05) { float cut = smoothstep(0.30, 0.62, lkWave(lkWq * 1.6)) * 0.10 * lkNight; if (cut > 0.0) for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 lp = transpose(mat3(viewMatrix)) * pointLights[i].position + cameraPosition, l = lp - lkAt; float d = length(l), side = dot(normalize(l.xz), vec2(-v.z, v.x) / max(length(v.xz), 1e-3)) + lkWn.x * 0.5 + lkWn.z * 0.4, up = l.y / d - max(r.y, 0.0), ahead = step(0.0, dot(l.xz, v.xz));
          lkC += pointLights[i].color * LKW * ahead * exp(-side * side * 700.0) * exp(-up * up * 9.0) * cut * (1.0 - smoothstep(10.0, 40.0, d)); } }
      #endif
      float br = 0.16 + 0.16 * sin(lkT * 0.9 + lkN(lkWq * 0.35) * 9.0) + 0.3 * (lkN(lkWq * 1.7 + lkT * 0.2) - 0.35), foam = step(lkSo, max(br, 0.06)), ring = step(abs(lkSo - 0.75 - 0.22 * sin(lkT * 0.7 + lkN(lkWq * 0.3) * 8.0)), 0.07) * step(0.52, lkN(lkWq * 1.1 + 9.0));
      vec3 fo = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(0.02)); lkC = mix(lkC, fo * vec3(0.72, 0.84, 0.86), clamp(foam * 0.85 + ring * 0.4, 0.0, 1.0)); }`;
  });
}
