/* ---------- the look's shader text, shared by every material (wear.js) and by the final picture (post.js) ---------- */
export const PARS = `
uniform float lkT, lkNight, lkStars, lkFogL, lkFogN, lkFogMax, lkMist, lkMistY, lkExp, lkSat, lkCon, lkGlow, lkWet, lkLampK, lkAo, lkWhite, lkOut, lkLit; uniform vec2 lkRes;
uniform vec3 lkO, lkX, lkY, lkZ, lkSkyZ, lkSkyM, lkSkyH, lkSunDir, lkSunGlow, lkDisc, lkFogC, lkLift, lkGain, lkBounce, lkRim, lkVolO, lkVolS;
float lkH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
uniform sampler2D lkNz; float lkN(vec2 p) { return textureLod(lkNz, p * 0.015625, 0.0).r; } // slow noise, 0..1, one step a unit: read from a picture (state.js), five times cheaper than worked out
// how far a thing is, as the full tier's picture keeps it (post.js): one over the square, so that the pixel of an edge, the mean of four samples, stays about as far as the NEAR thing. A mean of metres put it halfway to the hills, and the blur ate the smooth edges
float lkKeep(float d) { return min(250000.0 / (d * d), 60000.0); } float lkMetres(float a) { return 500.0 / sqrt(max(a, 0.2)); }
// the sky without its clouds, in a direction: three colours, and the glow around the sun or the moon
vec3 lkSky(vec3 d) { float e = max(d.y, 0.0), s = max(dot(d, lkSunDir), 0.0); vec3 c = mix(lkSkyH, lkSkyM, smoothstep(0.0, 0.26, e)); c = mix(c, lkSkyZ, smoothstep(0.16, 0.85, e));
  return c + lkSunGlow * (0.16 * pow(s, 5.0) + 0.34 * pow(s, 28.0)) * (1.0 - 0.6 * smoothstep(0.0, 0.7, e)); }
// what the air puts between you and a thing: farther is more, low ground holds more, and it takes the sun's colour when you look its way
vec4 lkAir(vec3 p, float dist) { vec3 d = (p - lkO) / max(dist, 0.01); float s = max(dot(d, lkSunDir), 0.0), f = 1.0 - exp(-max(dist - lkFogN, 0.0) / lkFogL);
  float low = lkMist * exp(-max(p.y, 0.0) / lkMistY) * (1.0 - exp(-max(dist - 14.0, 0.0) / 90.0)); f = min(lkFogMax, f + (1.0 - f) * low);
  return vec4(lkFogC + lkSunGlow * (0.1 * pow(s, 4.0) + 0.3 * pow(s, 16.0)), f); }
// the last touch, on light as it is (linear, no ceiling), out as the screen shows it: exposure, colour, a soft ceiling, then the curve.
// Under 0.7 a colour stays the one that was painted; over it the light rolls off to a warm white instead of being cut
vec3 lkGrade(vec3 c) { c = max(c, 0.0) * lkExp; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / max(mx, 1e-4);
  c = max(mix(vec3(l), c, 1.0 + (lkSat - 1.0) * (1.0 - 0.65 * sat)), 0.0); // the duller a colour, the more it is given
  c *= mix(lkLift, lkGain, smoothstep(0.0, 0.5, sqrt(l)));
  float p = max(c.r, max(c.g, c.b)); const float K = 0.62; if (p > K) { float q = 1.0 - (1.0 - K) * (1.0 - K) / (p + 1.0 - 2.0 * K); c *= q / p; c = mix(c, vec3(q) * vec3(1.0, 0.985, 0.95), 1.0 - 1.0 / (0.12 * (p - q) + 1.0)); }
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(0.41666)) - 0.055, step(0.0031308, c));
  return clamp(mix(c, c * c * (3.0 - 2.0 * c), lkCon), 0.0, 1.0); }
`;
// the 3D picture of the kingdom (volume.js): the lamps' light in rgb, how open the place is in a
export const VOL = `precision highp sampler3D; uniform sampler3D lkVol;
vec4 lkVolAt(vec3 p) { vec3 q = (p - lkVolO) / lkVolS; if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return vec4(0.0, 0.0, 0.0, 1.0); vec4 v = textureLod(lkVol, q, 0.0); return vec4(v.rgb * v.rgb * 4.0, v.a); }
`;
