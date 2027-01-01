/* ---------- what an update does to the picture itself: one front that runs over the whole kingdom, whatever stands there ----------
   Worked out in the look's last pass (look/post.js), from the place of each pixel in the world: it climbs walls, enters rooms and crosses the sky,
   and costs no second drawing of anything. Everything is measured from the keep, where ARCHIVE-9 sits.
   upR: metres round the keep that keep their life · upA: how much the rest has lost it (0: nothing is done)
   upF: a line of light, its metres from the keep, its width, its strength · upC: its colour */
export const KEEP = [0, -27], REACH = 420; // (the mountains behind the south pass are 380 m from the keep; the top of the sky counts as the last)
export const U_ = { upR: { value: 0 }, upA: { value: 0 }, upF: { value: [0, 1, 0] }, upC: { value: [1, 1, 1] } };

// where a pixel is, in squares of half a metre: the front eats the world square by square. (0.13: no face lies on the edge of two)
const PLACE = `vec2 uq = vUv * 2.0 - 1.0; vec3 ud = normalize(lkZ + uq.x * lkX + uq.y * lkY); bool usky = c0.a > 620.0; vec3 up3 = lkO + ud * c0.a;
  vec3 ub = floor((up3 + 0.13) * 2.0); float uh = usky ? lkH(floor(ud.xz * 90.0 + ud.y * 37.0)) : lkH(ub.xz + ub.y * 17.0), um = usky ? mix(330.0, 412.0, clamp(ud.y * 1.4, 0.0, 1.0)) : distance(up3.xz, vec2(${KEEP[0].toFixed(1)}, ${KEEP[1].toFixed(1)}));
  um += (uh - 0.5) * (2.0 + 0.045 * um); float ua = upA * smoothstep(upR - 1.0, upR + 1.0, um), ug = dot(c, vec3(0.299, 0.587, 0.114));`;
const FRONT = "if (upF.z > 0.0) { float ue = abs(um - upF.x) / upF.y; c += upC * upF.z * (exp(-ue * ue * 3.0) * (0.55 + 0.45 * uh) + 0.10 * exp(-ue)); }";

const WAYS = {
  // the colours go, his red stays: what is far redder than anything else (banners, his screen, the diamonds) waits for him
  couleurs: `float ur = smoothstep(0.50, 0.66, 1.0 - max(c.g, c.b) / max(c.r, 0.02)) * smoothstep(0.10, 0.25, c.r);
    c = mix(c, mix(pow(ug, 0.88) * vec3(0.72, 0.80, 0.96), c * vec3(0.95, 0.85, 0.85), ur), ua);`,
  // the kingdom is a plan again: its volumes in blue, a line every metre on what is near, every four metres further
  plan: `vec3 un = usky ? vec3(0.0, 1.0, 0.0) : abs(normalize(cross(dFdx(up3), dFdy(up3)) + 1e-6)), uw = fwidth(up3) + 1e-4; float ul = 0.0, uf = 0.0;
    if (!usky) for (int i = 0; i < 3; i++) { float on = 1.0 - smoothstep(0.5, 0.8, un[i]), a = up3[i] + 0.02, e1 = abs(fract(a + 0.5) - 0.5), e4 = abs(fract(a * 0.25 + 0.5) - 0.5) * 4.0; ul = max(ul, on * (1.0 - smoothstep(0.6, 1.4, e1 / uw[i])) * (1.0 - smoothstep(0.06, 0.22, uw[i]))); uf = max(uf, on * (1.0 - smoothstep(0.8, 1.7, e4 / uw[i])) * (1.0 - smoothstep(0.25, 0.9, uw[i]))); }
    vec3 ubp = vec3(0.035, 0.085, 0.215) + pow(ug, 0.8) * vec3(0.20, 0.40, 0.66); ubp += vec3(0.42, 0.62, 0.80) * max(ul * 0.22, uf * 0.55); c = mix(c, ubp, ua);`,
};
export const passOf = (way) => ({
  uniforms: U_,
  pars: "uniform float upR, upA; uniform vec3 upF, upC;\n",
  code: `if (upA > 0.0 || upF.z > 0.0) { ${PLACE} ${WAYS[way] ?? WAYS.couleurs} ${FRONT} }`,
});
