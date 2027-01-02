import * as T from "three";
import { REDUCED, V } from "../engine/boot.js";
import { S, Vox, cam, h2, simT, solid } from "../engine/three-setup.js";
import { surfAs } from "../engine/surfaces.js";
import { natOff, natOn } from "../engine/surfaces-nature.js";
import { player } from "../actors/people.js";
import { burst } from "../data/flows.js";
import { snd } from "../sound/sound.js";
import { cineDip } from "../ui/announce-queue.js";
import { CAVE, MH, mIdx } from "./land.js";
import { LUM, LUM0, L_ } from "./lights.js";
import { MORE } from "./more-hook.js";
import { fillHollows, hud, keep, kept, lamp, lantern, light, mix, nearWay, outing, raise, sign, soft, tone, way } from "./outings.js";
import { Glow, Lit, PICTURES, Rays, SHAPES, ceremony, clamp, out, playing, smooth, spray } from "./outings-finish.js";
import { play } from "./outings-sounds.js";
import { CELLS, LAKE, NESTS, SLEEP, STONES, cellAt, holds, route } from "./worms-plan.js";

/* ---------- the cave of the glow-worms (a trial: trial/trials/vers-luisants.ts) ----------
   Under the western mountains, where nothing lights the way but what lives on the walls. One wakes them nest by nest; each goes back to sleep unless the
   next is awake in time. Two ways round, a hall where they meet, and in its middle a bud that only opens when the whole cave is awake. */
const WAY = [[-104, 30], [-122, 34], [-142, 36], [-162, 39], [-182, 40]], BUD = [LAKE.x, LAKE.z];
const HUES = { E: "#58c8ff", A: "#62dcff", N: "#7f9dff", P: "#a58cff", S: "#4ff0c4", M: "#7af59a", H: "#62dcff" }, TINT = NESTS.map((n, i) => (i === 6 ? "#8fa4ff" : i === 7 ? "#5cf2b4" : HUES[n.of])), RIVER = NESTS.length;
const L = outing({
  id: "vers-luisants", name: "La grotte aux vers luisants", at: [-186, 40], r: 20, box: [-226, 8, -100, 72], flat: [[-226, 8, -178, 72]], seen: 110,
  taken: (x, z) => cellAt(x, z) !== null, felled: (x, z) => (x > -192 && x < -176 && z > 30 && z < 50) || nearWay(WAY, 3)(x, z),
  carve() { // rooms, not a bay: the mountain stays whole above, at least eight metres of it
    for (const [x, z, h] of CELLS) { const k = mIdx(x + 2, z + 2); CAVE.set(k, [h, Math.max(MH[k], h + 8, 12)]); MH[k] = 0; }
    const near = new Map(); for (let x = -194; x < -176; x += 4) for (let z = 26; z < 58; z += 4) near.set(mIdx(x, z), [x, z]); fillHollows(near, (x, z) => cellAt(x, z) !== null);
  },
  inside: (p) => cellAt(p.x, p.z) !== null, under: (p) => (cellAt(p.x, p.z) ? "stone" : null), hears: (p) => (cellAt(p.x, p.z) ? "cave" : null),
});
/** What there is to find here, in the shape of SECRETS. */
export const LAMP = { name: "La lampe du mineur", at: new T.Vector3(-218.3, 1, 26.5), r: 2.6, text: () => "Une lampe de mineur, éteinte depuis longtemps. Un ver luisant s'y est installé : elle éclaire de nouveau." };
const ROCK = ["#4a505c", "#434955", "#525966", "#4f5059", "#3f4550"];

export function* init() {
  const own = { name: L.name, col: "#6fb8e8", dose: 0.4, int: 0.05, warm: 0, min: 0.24, hem: 0.35 }; LUM.worms = own; LUM0.worms = { ...own }; MORE.deep.worms = [[0.02, 0.1, 0.17], 0.7, 0];
  yield* raise(L, function* (v, far, near) { vault(v); yield; mouth(v, far, near); yield; columns(v); yield; shore(v, near); yield; nests(v); yield; miner(v, near); yield; way(v, WAY, 1.3); yield; for (const [x, z] of [[-107.4, 33], [-124, 31.4], [-143, 38.6], [-161, 36.4], [-177.4, 43.6]]) lamp(L, v, x, z); });
  sign(L, -106.4, 27.8, "Les vers luisants", [-122, 34]); yield; worms(); yield; lake(); yield; bud(); yield; flies = new Glow(420, L.root); hearts(); yield; done = kept("worms").done === true; if (done) { lit.fill(true); front.fill(99); level.fill(1); open = 1; climb = 999; }
  L.offer = offer; L.note = note; L.step = step;
}

/* --- the rock --- */
const roof = (x, z) => cellAt(x + 2, z + 2)?.[2] ?? 0;
function vault(v) {
  natOn("rock");
  for (const [x, z, h] of CELLS) {
    for (const [a, b, bit] of [[4, 0, 2], [-4, 0, 1], [0, 4, 32], [0, -4, 16]]) { const o = roof(x + a, z + b); if (o && o < h) v.box(x + a, o, z + b, 4, h - o, 4, "#434955", false, bit); }
    for (let i = 0; i < 8; i++) { const a = h2(x + i, z), b = h2(z - i, x + 3), s = 0.9 + h2(i, x + z) * 1.5, d = 0.3 + h2(x * 2 + i, z) * (h > 7 ? 1.2 : 0.6); soft(() => v.box(x + a * (4 - s), h - d, z + b * (4 - s), s, d + 0.1, s * (0.7 + b * 0.5), mix(ROCK, x + i, z))); }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!roof(x + dx * 4, z + dz * 4) && !(dx > 0 && x === -188)) for (let i = 0; i < 4; i += 2) for (let y = 0, k = 0; y < h; k++) { // a skirt of blocks, wider at the foot
      const t = 1.3 + h2(x + i, y + z) * 1.2, d = 0.15 + h2(z + i, y + x) * (y ? 0.35 : 0.5), px = dx ? (dx > 0 ? x + 4 - d : x) : x + i, pz = dz ? (dz > 0 ? z + 4 - d : z) : z + i;
      soft(() => v.box(px, y, pz, dx ? d : 2.02, Math.min(t, h - y) + 0.02, dz ? d : 2.02, tone(mix(ROCK, i + k, x), i, k + x, 0.1))); if (!y) solid(px, 0, pz, dx ? d : 2.02, 3, dz ? d : 2.02); y += t; }
  }
  // stones that hang, out of reach
  CELLS.forEach(([x, z, h], i) => { if (h < 6.5 || h2(i, 8) < 0.3) return; const a = x + 0.8 + h2(i, 31) * 2.4, b = z + 0.8 + h2(i, 33) * 2.4, l = Math.min(h - 4.4, 0.9 + h2(i, 35) * 2.6); for (let k = 0, w = 0.5 + l * 0.14; k < 4; k++, w *= 0.66) soft(() => v.box(a - w / 2, h - 0.2 - ((k + 1) * l) / 4, b - w / 2, w, l / 4 + 0.02, w, ROCK[k % 3])); });
  for (const [x, z, h] of [[-199.1, 46.9, 1.7], [-200, 47.3, 1], [-199.2, 33, 1.4], [-206.7, 21, 1.2], [-206.9, 59.2, 1.3], [-215.2, 52.7, 1.9], [-214.5, 52.5, 1], [-222.9, 33.2, 2.3], [-222.1, 32.8, 1.2], [-223, 46.9, 2], [-205, 33, 1.8], [-205, 47.2, 1.5]]) { for (let k = 0, w = 0.5 + h * 0.2; k < 4; k++, w *= 0.7) v.box(x - w / 2, (k * h) / 4, z - w / 2, w, h / 4 + 0.02, w, ROCK[k % 3]); solid(x - 0.3, 0, z - 0.3, 0.6, h, 0.6); }
  natOff();
}
// where one goes in: a lintel of fallen blocks, roots, the first lights that leak out
function mouth(v, far, near) {
  natOn("rock");
  for (const [x, y, z, w, h, d] of [[-184.4, 0, 34.5, 1.9, 2.6, 1.7], [-184.2, 2.5, 34.9, 1.4, 2.2, 1.3], [-184.5, 0, 43.8, 1.7, 3.1, 1.9], [-184.3, 3, 43.7, 1.3, 2.1, 1.5], [-184.6, 5, 35.2, 1.85, 1.2, 3.4], [-184.5, 5.3, 38.2, 1.9, 1.3, 3.1], [-184.6, 4.9, 41, 1.4, 1.5, 3.8], [-183.4, 0, 33.4, 1.4, 1.2, 1.5], [-182.9, 0, 45.4, 1.1, 0.9, 1.3]]) v.box(x, y, z, w, h, d, tone(mix(["#6c6f78", "#61656f", "#787a80"], x, z), x, y, 0.08));
  natOff(); natOn("bush"); for (let i = 0; i < 26; i++) { const z = 35.4 + h2(i, 5) * 9, l = 0.5 + h2(i, 7) * 1.5; soft(() => near.box(-182.95 - h2(i, 8) * 0.4, 5.9 - l, z, 0.16, l, 0.2, mix(["#3f6a33", "#4f7a3a", "#5a4a34"], i))); } natOff();
  lantern(L, far, near, -182.2, 2.2, 35.3, { top: 2.95, i: 14, d: 9 }); v.box(-182.6, 2.9, 35.2, 0.6, 0.14, 0.2, "#4a3526").box(-182.55, 0, 35.1, 0.22, 3, 0.22, "#5a4232");
}
// the northern room: pillars where the roof and the floor have met
const PILLARS = [[-209.4, 21.4, 7.9, 1.5], [-212.4, 18.4, 7.6, 1.3], [-213.4, 23.7, 8.6, 1.7], [-215.2, 24.2, 6.7, 1.1]];
function columns(v) { natOn("rock"); for (const [x, z, h, w] of PILLARS) { for (let y = 0, k = 0; y < h; y += 0.8, k++) { const u = y / h, r = w * (0.62 + 1.1 * (u - 0.5) ** 2 * 2) * (0.94 + h2(k, x) * 0.12); v.box(x - r / 2, y, z - r / 2, r, 0.82, r, tone(mix(ROCK, k, x), k, z, 0.1)); } solid(x - w * 0.4, 0, z - w * 0.4, w * 0.8, h, w * 0.8); } natOff(); }

/* --- the water: still, it shows the vault. A drawing of every light up there is kept, and the water looks it up where your eye would bounce --- */
const wet = (x, z) => { const a = (x - LAKE.x) / LAKE.rx, b = (z - LAKE.z) / LAKE.rz; return a * a + b * b < 1 && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.isle - 0.1; }, puddle = (x, z) => ((x + 211.2) / 2.5) ** 2 + ((z - 56.2) / 1.9) ** 2 < 1, soaked = (x, z) => wet(x, z) || puddle(x, z);
const water = []; for (let x = -222; x < -208; x += 0.5) for (let z = 34; z < 60; z += 0.5) if (soaked(x + 0.25, z + 0.25) && cellAt(x + 0.25, z + 0.25)) water.push([x, z]);
function shore(v, near) {
  natOn("rock");
  for (let x = -222.5; x < -207.5; x += 0.5) for (let z = 33.5; z < 60; z += 0.5) { const cx = x + 0.25, cz = z + 0.25; if (!soaked(cx, cz) && cellAt(cx, cz) && Math.hypot(cx - LAKE.x, cz - LAKE.z) > LAKE.isle && [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, b]) => soaked(cx + a, cz + b))) v.box(x, 0, z, 0.5, 0.15 + h2(x, z) * 0.1, 0.5, mix(ROCK, x * 2, z * 2)); }
  for (const [x, z] of STONES) { v.box(x - 0.5, 0, z - 0.5, 1, 0.22, 1, "#5c6270").box(x - 0.4, 0.22, z - 0.4, 0.8, 0.05, 0.8, "#6a7180"); solid(x - 0.5, 0, z - 0.5, 1, 0.27, 1); }
  for (let x = -2.25; x < 2.2; x += 0.5) for (let z = -2.25; z < 2.2; z += 0.5) { const d = Math.hypot(x + 0.25, z + 0.25); if (d < LAKE.isle) v.box(LAKE.x + x, 0, LAKE.z + z, 0.5, d > 1.6 ? 0.22 : 0.32, 0.5, mix(["#39404c", "#424957", "#3d4653"], x * 2, z * 2)); } solid(LAKE.x - 1.5, 0, LAKE.z - 1.5, 3, 0.32, 3);
  natOff(); natOn("bush"); for (let i = 0; i < 150; i++) { const c = CELLS[Math.floor(h2(i, 61) * CELLS.length)], x = c[0] + h2(i, 62) * 4, z = c[1] + h2(i, 63) * 4, s = 0.2 + h2(i, 64) * 0.4; if (!soaked(x, z)) near.box(x, 0, z, s, 0.04 + h2(i, 65) * 0.06, s, mix(["#24404a", "#2c4a4e", "#284636"], i)); } natOff();
}
const mute = (m, o = 0) => { m.renderOrder = o; m.castShadow = false; m.raycast = () => { /* the pointer goes through */ }; return m; };
const U = { lit: { value: new Float32Array(9) }, front: { value: new Float32Array(9) }, t: { value: 0 }, wave: { value: -99 }, all: { value: 1 }, hung: { value: 1 } }; // all: the whole cave at once · wave: metres from the bud · hung: how far the threads hang
const FAR = (d) => `min(250000.0 / (${d} * ${d}), 60000.0)`; // the picture keeps the distance in its alpha (look/glsl.js)
const VAULT = { x: -224, z: 16, w: 40, d: 48, px: 8 };
function lake() {
  const g = new T.BufferGeometry(), p = []; for (const [x, z] of water) for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) p.push(x + a * 0.5, 0.11, z + b * 0.5); g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  L.near.add(mute(new T.Mesh(g, new T.ShaderMaterial({ uniforms: { ...U, map: { value: ceiling }, tint: { value: TINT.map((c) => new T.Color(c)) } },
    vertexShader: "varying vec3 w; void main() { w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }",
    fragmentShader: `uniform sampler2D map; uniform float lit[9]; uniform float t, all, wave; uniform vec3 tint[8]; varying vec3 w;
      void main() {
        vec2 q = floor(w.xz * 8.0) / 8.0; vec3 d = normalize(w - cameraPosition); bool hall = w.z < 50.5; vec2 lo = hall ? vec2(-223.6, 32.4) : vec2(-215.6, 52.4), room = hall ? vec2(19.2) : vec2(11.2);
        float rip = sin(q.x * 3.1 + t * 0.9) * 0.10 + sin(q.y * 4.3 - t * 0.7 + q.x) * 0.08;
        vec2 hit = q + d.xz / max(0.16, -d.y) * 5.0 + rip, turn = mod(hit - lo, room * 2.0); hit = lo + min(turn, room * 2.0 - turn); // (the walls send it back: the whole room is in the water)
        vec2 uv = (hit - vec2(${VAULT.x}.0, ${VAULT.z}.0)) / vec2(${VAULT.w}.0, ${VAULT.d}.0);
        vec3 c = vec3(0.03, 0.07, 0.1); vec4 s = texture2D(map, vec2(uv.x, 1.0 - uv.y)); int n = int(s.r * 9.0 + 0.5) - 1; float in1 = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        float glance = 0.35 + 0.65 * pow(1.0 - max(0.0, -d.y), 2.0);
        if (n >= 0 && n < 8) { float far = distance(hit, vec2(${BUD[0]}.0, ${BUD[1]}.0)); c += tint[n] * s.g * in1 * glance * 2.6 * (lit[n] * all + 1.6 * exp(-abs(far - wave) * 0.5) + 0.03); }
        float mean = (lit[6] + lit[7]) * 0.5 * all; c += vec3(0.05, 0.15, 0.18) * mean * (0.6 + 0.4 * sin(q.x * 2.0 + q.y * 3.0 + t * 0.6));
        gl_FragColor = vec4(c, ${FAR("distance(w, cameraPosition)")}); }` })), 1));
}

/* --- those who live there. One drawing for all: each has its nest, how far it is from it, and wakes when the light gets there --- */
let ceiling = null, many = 0;
function worms() {
  const at = [], size = [], info = [], col = [], c = new T.Color(), cv = document.createElement("canvas"), g = (cv.width = VAULT.w * VAULT.px, cv.height = VAULT.d * VAULT.px, cv.getContext("2d")); g.fillStyle = "#000"; g.fillRect(0, 0, cv.width, cv.height);
  const put = (x, y, z, w, h, d, nest, dist, hang, hue, k = 1) => { at.push(x, y, z); size.push(w, h, d); const r = h2(at.length, 3); info.push(nest, dist, r, hang); c.set(hue).multiplyScalar(k * (0.75 + r * 0.5)); col.push(c.r, c.g, c.b); };
  const nestOf = (of, x, z) => { let best = 0, far = 1e9; NESTS.forEach((n, i) => { const d = Math.hypot(n.at[0] - x, n.at[1] - z); if (n.of === of && d < far) { far = d; best = i; } }); return [best, far]; };
  CELLS.forEach(([x, z, h, of], ci) => {
    const big = h > 6.5; for (let i = 0; i < (big ? 34 : 20); i++) { // on the vault, most with a thread of silk under them
      const a = x + 0.15 + h2(ci, i + 100) * 3.7, b = z + 0.15 + h2(i, ci + 200) * 3.7, [n, d] = nestOf(of, a, b), y = h - 0.35 - h2(i, ci) * (big ? 1 : 0.5), l = (0.25 + h2(ci + 7, i) ** 2 * (big ? 2.1 : 0.9)) * (i % 4 ? 1 : 0);
      put(a, y, b, 0.13, 0.11, 0.13, n, d, 0, TINT[n], 1.5); if (l) put(a, y - l / 2, b, 0.035, l, 0.035, n, d, 1, TINT[n], 0.9);
      g.fillStyle = `rgb(${Math.round(((n + 1) / 9) * 255)},${140 + Math.floor(h2(i, ci) * 115)},0)`; g.fillRect(Math.round((a - VAULT.x) * VAULT.px) - 1, Math.round((b - VAULT.z) * VAULT.px) - 1, 2 + (i % 3 ? 0 : 1), 2 + (i % 3 ? 0 : 1));
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!roof(x + dx * 4, z + dz * 4) && !(dx > 0 && x === -188)) for (let i = 0; i < 30; i++) { // on the walls: in drifts, thicker higher up
      const q = i % 5, s = 0.15 + Math.min(3.7, Math.max(0, h2(ci + dx, q + 300 + dz) * 3.7 + (h2(i, ci) - 0.5) * 1.3)), y = Math.min(h - 0.5, 0.5 + Math.sqrt(h2(q, ci + 400 + dx)) * (h - 1.6) + (h2(ci, i + 9) - 0.5) * 1.2), a = dx ? x + 2 + dx * 1.46 : x + s, b = dz ? z + 2 + dz * 1.46 : z + s, [n, d] = nestOf(of, a, b), w = 0.035 + h2(i, 9) ** 2 * 0.08; put(a, y, b, dx ? 0.1 : w, w, dz ? 0.1 : w, n, d + y * 0.5, 0, TINT[n], 1.1); }
  });
  for (const [x, z, h, w] of PILLARS) for (let i = 0; i < 46; i++) { const y = 0.5 + (i / 46) * (h - 1), a = i * 0.62, r = w * (0.34 + 1.1 * (y / h - 0.5) ** 2), sx = Math.cos(a), sz = Math.sin(a), m = Math.max(Math.abs(sx), Math.abs(sz)); put(x + (sx / m) * r, y, z + (sz / m) * r, 0.1, 0.1, 0.1, 3, Math.hypot(x + 215, z - 20) + y * 0.4, 0, i % 5 ? TINT[3] : "#ff9ad8", 1.3); }
  river(put); many = at.length / 3;
  const m = new T.InstancedBufferGeometry().copy(new T.BoxGeometry(1, 1, 1)); m.instanceCount = many; for (const [n, a, k] of [["at", at, 3], ["size", size, 3], ["info", info, 4], ["tint", col, 3]]) m.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(a), k));
  const mesh = mute(new T.Mesh(m, new T.ShaderMaterial({ uniforms: U,
    vertexShader: `attribute vec3 at, size, tint; attribute vec4 info; uniform float lit[9]; uniform float front[9]; uniform float t, wave, all, hung; varying vec3 c; varying vec3 b;
      void main() {
        int n = int(info.x + 0.5); float on = lit[n] * smoothstep(0.0, 1.6, front[n] - info.y), crest = lit[n] * exp(-abs(front[n] - info.y) * 0.9) * 1.8, far = distance(at.xz, vec2(${BUD[0]}.0, ${BUD[1]}.0)) + at.y * 0.4;
        float burst = n < ${RIVER} ? exp(-abs(far - wave) * 0.45) * 2.4 : 0.0, breath = 0.78 + 0.22 * sin(t * (0.7 + info.z) + info.z * 40.0), sleep = n < ${RIVER} ? 0.035 * (0.5 + 0.5 * sin(t * 0.5 + info.z * 60.0)) : 0.0;
        float a = (on * (n < ${RIVER} ? all : 1.0) + crest) * breath + burst + sleep; c = tint * a; b = vec3(position.y + 0.5, info.w, distance(at, cameraPosition));
        vec3 s = size; vec3 p = at; if (info.w > 0.5) { float l = n >= 6 ? hung : 1.0; p.y -= size.y * (l - 1.0) * 0.5; s.y *= l; p.x += sin(t * 0.8 + info.z * 30.0) * 0.05 * (0.5 - position.y); } if (n == ${RIVER}) s *= step(0.01, a);
        gl_Position = projectionMatrix * viewMatrix * vec4(p + position * s, 1.0); }`,
    fragmentShader: `varying vec3 c; varying vec3 b; void main() { float k = b.y > 0.5 ? 0.25 + 1.5 * step(0.62, fract(b.x * 6.0)) * (1.2 - b.x) : 1.0; gl_FragColor = vec4(c * k, ${FAR("b.z")}); }` }))); mesh.frustumCulled = false; L.root.add(mesh); beings = mesh;
  ceiling = new T.CanvasTexture(cv); ceiling.magFilter = ceiling.minFilter = T.NearestFilter; ceiling.generateMipmaps = false;
}
let beings = null, longest = 1;
// what stays: a stream of light that climbs the mountain from the mouth, up each step of the rock
function river(put) {
  const top = (i, j) => { const k = mIdx(-182 - i * 4, 38 + j * 4); return CAVE.get(k)?.[1] ?? MH[k] ?? 0; };
  for (let s = 0; s < 9; s++) { let j = (s % 2) + (h2(s, 1) > 0.6 ? 1 : 0), d = 0, was = 6.4; for (let i = 1; i < 22; i++) {
    const h = top(i, j), x = -180 - i * 4, z = 36 + j * 4, lane = 0.4 + ((s * 0.37) % 1) * 3; if (!h) break; if (h < was - 0.5) break;
    for (let y = was; y < h; y += 0.55) { d += 0.55; const a = z + lane + Math.sin(y * 0.5 + s) * 0.55; put(x + 0.06, y + 0.3, a, 0.14, 0.4 + h2(y, s) * 0.3, 0.3 + h2(s, y) * 0.35, RIVER, d, 0, mix([HUES.A, HUES.N, HUES.S, "#9ff0ff"], s, Math.round(y)), 1.5); } // up its face
    const turn = h2(s, i + 20) > 0.66 ? (h2(i, s) > 0.5 ? 1 : -1) : 0; for (let u = 0; u < 4; u += 0.6) { d += 0.6; put(x - u - 0.2, h + 0.08, z + lane + (turn * u), 0.45, 0.16, 0.3 + h2(u, s + i) * 0.4, RIVER, d, 0, mix([HUES.A, HUES.N, HUES.S, "#9ff0ff"], s, i), 1.3); } // across its top
    j += turn; was = Math.max(h, was); longest = Math.max(longest, d); if (Math.abs(j) > 7) break;
  } }
}

/* --- the nests: pods of silk, a heart that beats even asleep --- */
const PODS = [[0, 0, 0.62], [-0.42, 0.3, 0.42], [0.45, 0.22, 0.46], [-0.3, -0.4, 0.4], [0.34, -0.42, 0.36], [0.02, 0.58, 0.36], [0.72, -0.14, 0.26], [-0.7, -0.08, 0.28]];
function nests(v) {
  v.auto = false; NESTS.forEach(({ at: [x, z], out: [a, b] }, i) => { surfAs(v, "cloth", () => PODS.forEach(([s, y, w], k) => { const px = x - a * 0.3 + b * s, pz = z - b * 0.3 + a * s, d = w * 0.8; for (const [q, h] of [[1, 0.7], [0.74, 1]]) v.box(px - (b ? w * q : d * h) / 2, 1.45 + y - (w * h) / 2, pz - (b ? d * h : w * q) / 2, b ? w * q : d * h, w * h, b ? d * h : w * q, tone(k % 2 ? "#9fb0c0" : "#b6c4d0", k, i, 0.06)); }));
    solid(x - 0.55, 0.6, z - 0.55, 1.1, 1.7, 1.1); light(L, x + a * 1.6, 2, z + b * 1.6, 30, i > 5 ? 17 : 12, TINT[i], () => level[i] * U.all.value); }); v.auto = true;
  light(L, -211, 7.5, 38, 30, 18, "#8fc8ff", () => level[6] * 0.7 * U.all.value); light(L, -215.8, 6.4, 45, 26, 16, "#7af0d0", () => level[7] * 0.7 * U.all.value); light(L, BUD[0], 2.4, BUD[1], 46, 20, "#ffdc9a", () => heart);
}
// what beats in them: an egg of light in each pod; one in the bud, with the light it sends up once it is open; one in the miner's lamp
let eggs = null, core = null, shaft = null; const HEARTS = 5;
function hearts() {
  eggs = new Lit(L.root, NESTS.length * HEARTS, SHAPES.egg(), PICTURES.egg(), { glow: 1.7, asleep: "#1b2630", halo: 1.5 }); core = new Lit(L.root, 1, SHAPES.egg(), PICTURES.egg(), { glow: 2.1, halo: 5 }); shaft = new Rays(2, L.root);
  const m = new Lit(L.near, 1, new T.BoxGeometry(0.22, 0.32, 0.2), PICTURES.flame(), { glow: 1.6, halo: 1.6 }); m.put(0, LAMP.at.x, 0.86, LAMP.at.z).shine(0, 1, "#c8f58a", 0.5).end();
}
/* --- the bud: eight petals around a light --- */
let petals = [], open = 0, heart = 0;
function bud() {
  for (let i = 0; i < 16; i++) { const o = new T.Group(), v = new Vox(), inner = i > 7, n = inner ? 7 : 8; v.auto = false; surfAs(v, "cloth", () => { for (let k = 0; k < n; k++) { const u = k / n, w = 0.62 * Math.sin(0.5 + u * 2.5) * (inner ? 0.8 : 1); v.box(-w / 2, k * 0.26, -0.05 - Math.sin(u * 3.1) * 0.26, w, 0.28, 0.09, tone(inner ? mix(["#ffe4c0", "#ffd2b0"], k) : mix(["#7a86c8", "#8d9be0", "#6a74b4"], k, i), k, i, 0.05)).box(-0.04, k * 0.26, -0.065 - Math.sin(u * 3.1) * 0.26, 0.08, 0.27, 0.03, inner ? "#ffcf7a" : "#9fe8ff", true); } });
    o.add(v.build()); const g = new T.Group(); g.add(o); g.position.set(BUD[0], 0.55, BUD[1]); g.rotation.y = (i % 8) * (Math.PI / 4) + (inner ? Math.PI / 8 : 0); o.position.z = -(inner ? 0.28 : 0.42); L.root.add(g); petals.push({ o, inner, i }); }
  const v = new Vox(); natOn("bush"); for (let i = 0; i < 9; i++) { const a = i * 0.7, r = 0.5 + h2(i, 3) * 0.5; v.box(BUD[0] + Math.cos(a) * r - 0.2, 0.3, BUD[1] + Math.sin(a) * r - 0.2, 0.4, 0.16 + h2(i, 4) * 0.2, 0.4, mix(["#2e5a50", "#366a58"], i)); } natOff(); v.box(BUD[0] - 0.3, 0.3, BUD[1] - 0.3, 0.6, 0.4, 0.6, "#e8b860"); L.root.add(v.build()); solid(BUD[0] - 0.6, 0.3, BUD[1] - 0.6, 1.2, 2.2, 1.2);
}

/* --- what a miner left behind the pillars --- */
function miner(v, near) {
  const [x, , z] = LAMP.at.toArray(); surfAs(v, "wood", () => { v.box(x - 0.45, 0, z - 0.4, 0.9, 0.62, 0.8, "#6b4a30"); for (const a of [-0.42, 0.32]) v.box(x + a, -0.01, z - 0.43, 0.1, 0.65, 0.86, "#4f3622"); v.box(x + 0.2, 0, z - 0.85, 0.1, 1.5, 0.1, "#8a6a4a"); v.box(-212.9, 0, 27.3, 0.3, 3.2, 0.3, "#5a4232").box(-215.4, 0, 27.3, 0.3, 3.2, 0.3, "#5a4232").box(-215.6, 3.1, 27.2, 3.2, 0.34, 0.5, "#6b4a30"); });
  near.box(x - 0.13, 1.36, z - 0.87, 0.8, 0.1, 0.14, "#7c838e").box(x + 0.63, 1.3, z - 0.85, 0.16, 0.08, 0.1, "#9aa2ae"); near.box(x - 0.2, 0.62, z - 0.16, 0.4, 0.07, 0.34, "#8a6a3a").box(x - 0.17, 1.02, z - 0.13, 0.34, 0.1, 0.28, "#a8803e").box(x - 0.08, 1.12, z - 0.05, 0.16, 0.1, 0.12, "#8a6a3a"); for (const [a, b] of [[-0.18, -0.14], [0.13, -0.14], [-0.18, 0.1], [0.13, 0.1]]) near.box(x + a, 0.68, z + b, 0.05, 0.36, 0.05, "#a8803e");
  light(L, x, 1.3, z - 0.3, 8, 5, "#c8f58a", "always");
}

/* --- waking them --- */
const lit = NESTS.map(() => false), left = NESTS.map(() => 0), level = new Float32Array(9), front = new Float32Array(9); let done = false, show = null, flies = null, climb = 0, said = 0, hint = 0, trails = [];
const count = () => lit.filter(Boolean).length;
function wake(i) {
  lit[i] = true; left[i] = SLEEP; front[i] = 0; const n = NESTS[i], k = kept("worms"); play("nest", null, 0.55, 0.84 + i * 0.045); burst(V(n.at[0] + n.out[0] * 0.6, 1.5, n.at[1] + n.out[1] * 0.6), TINT[i], 16, 2.2); if (!k.taught) { k.taught = true; keep(); hint = 9; }
  for (const to of n.next) if (!lit[to]) trails.push({ line: route(i, to), t: 0, col: TINT[to] });
  if (count() === NESTS.length) play("rung", null, 0.3, 0.7);
}
const nearNest = (p) => NESTS.findIndex((n) => Math.hypot(p.x - n.at[0], p.z - n.at[1]) < 2.1);
function offer() {
  const p = player.position; if (show) return null; const i = nearNest(p); if (i >= 0 && !lit[i]) return { text: "réveiller le nid", run: () => wake(i) };
  if (Math.hypot(p.x - BUD[0], p.z - BUD[1]) < 2.3) { if (count() === NESTS.length && (!done || open < 1)) return { text: "ouvrir la fleur", run: bloom }; if (done && open >= 1) return { text: "laisser la grotte se rendormir", run: rest }; }
  if (!kept("worms").lamp && p.distanceTo(LAMP.at) < LAMP.r) return { text: "regarder la vieille lampe", run: () => { kept("worms").lamp = true; keep(); said = 9; snd("bookFlip2", null, 0.5); burst(LAMP.at.clone(), "#d8ff8a", 14, 2); } }; return null;
}
function note() { if (said > 0) return LAMP.text(); if (show) return null; const p = player.position; if (hint > 0) return "Ce nid se rendormira, sauf si le suivant est réveillé à temps. Suis les lueurs."; if (Math.hypot(p.x - BUD[0], p.z - BUD[1]) < 2.6 && count() < NESTS.length) return "La fleur reste fermée tant qu'un nid dort encore."; return null; }
function rest() { lit.fill(false); open = 0.999; closing = true; play("drowse", null, 0.5); }
let closing = false;

/* --- the finish. The cave holds its breath, the bud opens, and what comes out of it runs over the vault, then out of the mouth and up the mountain, where it stays --- */
const B = { hit: 2, rise: 3.4, cut: 6, climb: 6.4, sign: 8.6, len: 12.6 };
function bloom() {
  const k = kept("worms"), first = !k.done; k.done = true; keep(); closing = false;
  if (REDUCED) { done = true; open = 1; climb = 999; play("vault", null, 0.5); return; }
  const [x, z] = BUD, eye = [-163, 15, 62];
  show = ceremony({ len: B.len, draw: finish, done: () => { show = null; done = true; open = 1; climb = 999; U.all.value = 1; U.wave.value = -99; U.hung.value = 1.7; },
    keys: [[1, x + 5.4, 2.1, z - 3.4, x, 1.5, z], [B.hit, x + 4.6, 1.9, z - 2.8, x, 1.7, z], [3.4, x + 5.6, 2, z - 4.6, x, 4.6, z + 0.6], ...[0.03, 0.02].map((q) => [B.cut - q, x + 6.6, 1.9, z + 1.6, x - 1, 7.6, z - 0.4]), ...[0, 0.01].map((q) => [B.cut + q, ...eye, -184, 7, 44]), [7.4, -160, 16, 61, -186, 13, 47], [9.6, -138, 19, 62, -198, 24, 57], [B.len, -131, 20, 63, -200, 25, 59]],
    cues: [[0, () => play("gather", null, 0.4)], [B.hit, () => { play("wake", null, 0.5); play("vault", null, 0.6); }], [B.rise, () => play("nest", null, 0.4, 1.3)], [B.cut - 0.25, () => cineDip()], [B.climb, () => play("crown", null, 0.5)]],
    sign: { at: B.sign, title: "La grotte est éveillée", counts: [[`${NESTS.length} / ${NESTS.length}`, "nids"], ["1", "fleur"]], date: "", say: first ? "Sa lumière grimpe maintenant sur la montagne. Elle y restera." : "Sa lumière grimpe toujours sur la montagne." } });
}
function finish(t) {
  U.all.value = t < B.hit ? 1 - smooth(t / (B.hit - 0.2)) * 0.97 : smooth((t - B.hit - 0.3) / 1.6) * 1.15; U.wave.value = t < B.hit ? -99 : (t - B.hit) * 11; U.hung.value = 1 + 0.7 * smooth((t - B.hit - 0.4) / 2.4);
  open = t < B.hit ? 0.04 * Math.sin(t * 22) * (t / B.hit) + 0.03 : 0.03 + 0.97 * out((t - B.hit) / 1.5); heart = t < B.hit ? 0.25 * smooth(t) : 1 + 1.8 * Math.exp(-(t - B.hit) * 1.3); climb = Math.max(0, t - B.climb) * (longest / 3.4);
}
const gold = ["#ffe2a0", "#ffffff", HUES.A, HUES.S, HUES.N];
function sparks(t) {
  const [x, z] = BUD; if (t < B.cut) {
    if (t < B.hit) for (let i = 0; i < 80; i++) { const u = (t - h2(i, 51) * 1.1) / 0.85; if (u < 0 || u > 1) continue; const a = h2(i, 52) * 6.283 + u * 2, r = (2 + h2(i, 53) * 5) * (1 - u) ** 1.4; flies.put(x + Math.cos(a) * r, 1.5 + h2(i, 54) * 7 * (1 - u), z + Math.sin(a) * r, 0.07, 0.07, 0.07 + 0.3 * u * (1 - u), TINT[i % 8], -a, 0.3); }
    spray(flies, t, B.hit, x, 1.7, z, 90, 9, 4.4, gold, 7);
    for (let i = 0; i < 220; i++) { const u = (t - B.hit - 0.3 - h2(i, 11) * 1.6) / 2.6; if (u < 0 || u > 1) continue; const a = i * 2.4 + u * 7, r = 0.3 + 3.4 * Math.sin(u * 2.4) * (0.4 + h2(i, 12) * 0.6), s = 0.1 * Math.sin(Math.min(1, u * 6) * 1.57) * (1 - u ** 6); flies.put(x + Math.cos(a) * r, 1.6 + u * (7 + h2(i, 13) * 2.5), z + Math.sin(a) * r, s, s, s, gold[i % 5], a, 0.25); } // they go up, in a spiral
  } else for (let i = 0; i < 260; i++) { // out of the mouth, up along the rock, then wherever they like
    const u = (t - B.cut - h2(i, 21) * 2.6) / 3.2; if (u < 0 || u > 1) continue; const e = out(u), a = h2(i, 22) * 6.283, r = 1 + e * (4 + h2(i, 23) * 9), s = (0.16 + h2(i, 24) * 0.16) * (1 - u ** 4); flies.put(-181 + e * 7 + Math.cos(a + u * 3) * r * 0.5, 2.6 + e * (8 + h2(i, 25) * 20), 40 + Math.sin(a + u * 3) * r, s, s, s, gold[i % 5], a, 0.2); }
}
const along = (line, d) => { for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= l) return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]; d -= l; } return null; };
function step(dt) {
  const t = show && playing() === show ? show.t : null; if (t !== null) show.step(); const p = player.position, here = !S.follow && cellAt(p.x, p.z) !== null && p.y < 6, seen = Math.hypot(cam.position.x + 205, cam.position.z - 40) < 75; if (said > 0) said -= dt; if (hint > 0) hint -= dt;
  const dark = here && (t === null || t < B.cut); if (dark) L_.force = "worms"; else if (L_.force === "worms") L_.force = null;
  NESTS.forEach((n, i) => { if (lit[i] && t === null) { if (holds(lit, i)) left[i] = SLEEP; else if ((left[i] -= dt) <= 0) { lit[i] = false; play("drowse", null, here ? 0.35 : 0); } } level[i] += ((lit[i] ? (left[i] < 5 ? 0.55 + 0.45 * Math.sin(simT * 7) : 1) : 0) - level[i]) * (1 - Math.exp(-dt * (lit[i] ? 9 : 1.6))); if (lit[i]) front[i] = Math.min(99, front[i] + 14 * dt); });
  if (closing) { open -= dt * 0.5; if (open <= 0) { open = 0; closing = false; } } if (t === null) heart = open * 0.4 + (count() === 8 && !open ? 0.3 + 0.15 * Math.sin(simT * 3) : 0); if (t === null && U.hung.value > 1 && count() < 8) U.hung.value = Math.max(1, U.hung.value - dt * 0.3); else if (t === null && done && open >= 1) U.hung.value = 1.7;
  const k = count() / NESTS.length; LUM.worms.int = 0.05 + 0.1 * k; LUM.worms.min = 0.24 + 0.16 * k;
  beings.visible = seen || climb > 0; level[RIVER] = climb > 0 ? 1 : 0; front[RIVER] = climb; U.lit.value.set(level); U.front.value.set(front); U.t.value = REDUCED ? 0 : simT % 1000;
  for (const { o, inner, i } of petals) { const a = clamp(open * 1.15 - (i % 8) * 0.018); o.rotation.x = -(inner ? 0.72 : 1.16) * a + 0.1 * (1 - a) + (REDUCED ? 0 : Math.sin(simT * 0.9 + i) * 0.02 * a); o.scale.setScalar(0.94 + 0.16 * a); }
  flies.begin(); if (t !== null) sparks(t); if (seen && (t === null || t < B.cut)) {
    NESTS.forEach((n, i) => { const beat = Math.max(0, Math.sin(simT * 2.1 + i)) ** 8 + 0.35 * Math.max(0, Math.sin(simT * 2.1 + i - 0.7)) ** 8, k = Math.max(lit[i] ? 0.5 + 0.6 * level[i] : 0, 0.16 + 0.3 * beat); for (let j = 0; j < HEARTS; j++) { const [a, y, w] = PODS[j], q = w * (0.72 + 0.08 * beat + 0.1 * level[i]); eggs.put(i * HEARTS + j, n.at[0] + n.out[0] * w * 0.1 + n.out[1] * a, 1.45 + y, n.at[1] + n.out[1] * w * 0.1 + n.out[0] * a, j, q, q * 1.15, q).shine(i * HEARTS + j, k * U.all.value, TINT[i], 0.55); } }); eggs.end();
    core.put(0, BUD[0], 1.3 + 0.06 * Math.sin(simT * 1.4), BUD[1], simT * 0.5, 0.2 + 0.5 * clamp(open), 0.3 + 0.7 * clamp(open)).shine(0, clamp(open) + heart * 0.4, "#ffe2a0", 0.5).end();
    if (open > 0.05) { for (let i = 0; i < 26; i++) { const u = (h2(i, 71) + simT * (0.04 + h2(i, 72) * 0.04)) % 1, a = h2(i, 73) * 6.283 + simT * 0.3, s = 0.07 * Math.sin(u * 3.14) * open; flies.put(BUD[0] + Math.cos(a) * (0.4 + u * 2.4), 1.2 + u * 5, BUD[1] + Math.sin(a) * (0.4 + u * 2.4), s, s, s, gold[i % 5], a, 0.2); } }
    for (const q of trails) { q.t += dt; let gone = true; for (let i = 0; i < 9; i++) { const at = along(q.line, Math.max(0, q.t * 7.5 - i * 0.55)); if (!at) continue; gone = false; const s = 0.15 - i * 0.013; flies.put(at[0] + Math.sin(q.t * 5 + i) * 0.16, 1.5 + Math.sin(q.t * 3.1 + i * 0.5) * 0.25, at[1] + Math.cos(q.t * 4 + i) * 0.16, s, s, s, q.col, 0, 0.35); } q.gone = gone; } trails = trails.filter((q) => !q.gone);
  } flies.end(); shaft.begin(simT); if (seen && open > 0.3 && (t === null || t < B.cut)) { const k = (open - 0.3) / 0.7; shaft.put(BUD[0], 1.4, BUD[1], 0.55, 8.6 * k, "#ffd98a", 0.5 * k); shaft.put(BUD[0], 1.2, BUD[1], 1.7, 7 * k, "#8fe8ff", 0.2 * k); } shaft.end();
  const soon = NESTS.reduce((m, n, i) => (lit[i] && !holds(lit, i) ? Math.min(m, left[i]) : m), 99); hud(here && !show && !(done && count() === 8) && count() > 0 ? [["Nids éveillés", `${count()} / ${NESTS.length}`], ...(soon < 99 ? [["Rendort dans", `${Math.ceil(soon)} s`]] : [])] : null);
}
