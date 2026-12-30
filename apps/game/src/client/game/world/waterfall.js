import { T, rng } from "../engine/boot.js";
import { R, add, pixTex, simT } from "../engine/three-setup.js";
import { g4Run } from "../engine/grain-named-rules.js";
import { FXG, fxPut } from "../emotes/particles.js";
import { hides } from "../camera/camera.js";

/* ---------- the waterfall: strands of water against the cliff, in front of the whole mouth of the cave ----------
   The cliff is the plane x = -172, the mouth of the cave z -88 to -80, like the pond's cells at its foot: the water
   hides all of it, you find the cave by walking through (Léo, 27/12). Every strand is a shape of its own, closed on the rock by its sides. 32 points a metre, like the rest (12-zz-grain4.js).
   Two drawings slide down at two speeds: the body of the water, and the foam over it. Lit like the pond: it goes dark at night. */
const FALLS = { x: -172, z0: -88.125, z1: -79.875, top: 26.3, low: -0.5, body: null, foam: null, pool: null };
// every frame: the water falls, the foam runs off, drops leap from the foot (points of 85-emotes0-fx.js: no mesh)
let fallsC; let fallsDue = 0;
export function fallsTick(dt, near) {
  const F = FALLS; F.body.offset.y = (simT * 1.05) % 1; F.foam.offset.y = (simT * 1.45) % 1; F.pool.offset.x = -((simT * 0.11) % 1);
  if (!near) return;
  for (fallsDue = Math.min(6, fallsDue + dt * 46); fallsDue >= 1; fallsDue--) {
    const z = F.z0 + 0.2 + Math.random() * (F.z1 - F.z0 - 0.4), up = 1.4 + Math.random() * 2.2;
    fxPut(F.x + 0.45 + Math.random() * 0.4, F.low + 0.05, z, 0.3 + Math.random() * 1.3, up, (Math.random() - 0.5) * 0.9, fallsC[0], fallsC[1], 1 / 32, (2 * up) / 9, 9, 0, FXG.dot, 0);
  }
}

export function init() {
{
  const N = 256, M = 8, F = FALLS, r = rng(31), R_ = (k) => Math.floor(r() * k); // a drawing: 8 m in 256 texels
  const sheet = (draw) => { const t = pixTex(N, N, draw); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy()); return t; };
  // a stroke that falls: a core, a shorter edge beside it (its ends are ragged)
  const run = (c, x, y, w, h) => { g4Run(c, N, x, y, w, h); g4Run(c, N, x + w, y + 3 + R_(h >> 2), 1, h >> 1); if (w > 1) g4Run(c, N, x + R_(w), y - 3 - R_(6), 1, 8); };
  F.body = sheet((c) => {
    c.fillStyle = "#3f86b8"; c.fillRect(0, 0, N, N);
    for (let i = 0; i < 150; i++) { c.fillStyle = ["#3a7dae", "#4a92c4", "#35759f"][i % 3]; run(c, R_(N), R_(N), 3 + R_(6), 40 + R_(80)); }
    for (let i = 0; i < 260; i++) { c.fillStyle = ["#2a6a9c", "#5aa2d0", "#6fb2da"][i % 3]; run(c, R_(N), R_(N), 1 + R_(2), 16 + R_(56)); }
    for (let i = 0; i < 110; i++) { c.fillStyle = "#9fd0f0"; run(c, R_(N), R_(N), 1, 8 + R_(30)); }
  });
  F.foam = sheet((c) => {
    for (let i = 0; i < 70; i++) { c.fillStyle = i % 3 ? "#cfe6f6" : "#e9f4ff"; run(c, R_(N), R_(N), 1 + R_(3), 14 + R_(50)); }
    for (let i = 0; i < 130; i++) { c.fillStyle = "#e9f4ff"; g4Run(c, N, R_(N), R_(N), 1 + R_(2), 2 + R_(6)); }
  });
  // the strands, side by side: 0.375 to 1 m wide, 0.16 to 0.5 m thick, the thick ones towards the middle; two neighbours never share a front
  const S_ = []; for (let z = F.z0, was = 0; z < F.z1 - 0.01; ) {
    let w = (6 + R_(11)) / 16; if (F.z1 - z - w < 0.375) w = F.z1 - z;
    const mid = 1 - Math.abs((z + w / 2 - F.z0) / (F.z1 - F.z0) - 0.5) * 2; let d = (3 + R_(3) + Math.round(mid * 3)) / 16; if (Math.abs(d - was) < 0.05) d += d > 0.3 ? -0.125 : 0.125;
    S_.push([z, w, d, 0.94 + r() * 0.12]); was = d; z += w;
  }
  const strands = (lift) => {
    const p = [], n = [], u = [], c = [], y0 = F.low, y1 = F.top;
    const quad = (P, nn, U, k) => { for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...P[i]); n.push(...nn); u.push(...U[i]); c.push(k, k, k); } };
    S_.forEach(([z, w, d, k], i) => {
      const x0 = F.x, x1 = F.x + d + lift, a = z, b = z + w, V_ = (y) => y / M, o = i * 0.37; // o: each strand has its own piece of the drawing
      quad([[x1, y0, b], [x1, y0, a], [x1, y1, a], [x1, y1, b]], [1, 0, 0], [[b / M, V_(y0) + o], [a / M, V_(y0) + o], [a / M, V_(y1) + o], [b / M, V_(y1) + o]], k);
      const side = (zz, near) => { if (near >= d) return; const q = F.x + near + (near ? lift : 0); quad([[q, y0, zz], [x1, y0, zz], [x1, y1, zz], [q, y1, zz]], [1, 0, 0], [[(zz - q + x1) / M, V_(y0) + o], [zz / M, V_(y0) + o], [zz / M, V_(y1) + o], [(zz - q + x1) / M, V_(y1) + o]], k * 0.84); }; // (lit as the fronts are: a lantern on one side drew brown lines between the strands)
      side(b, S_[i + 1]?.[2] ?? 0); side(a, S_[i - 1]?.[2] ?? 0);
      quad([[x0, y1, b], [x1, y1, b], [x1, y1, a], [x0, y1, a]], [0, 1, 0], [[b / M, V_(y1 + d) + o], [b / M, V_(y1) + o], [a / M, V_(y1) + o], [a / M, V_(y1 + d) + o]], k * 1.08);
    });
    const g = new T.BufferGeometry(); for (const [name, arr, s] of [["position", p, 3], ["normal", n, 3], ["uv", u, 2], ["color", c, 3]]) g.setAttribute(name, new T.Float32BufferAttribute(arr, s)); return g;
  };
  const body = new T.MeshLambertMaterial({ map: F.body, vertexColors: true, side: T.DoubleSide, emissive: "#ffffff", emissiveMap: F.body, emissiveIntensity: 0.12 });
  const foam = new T.MeshLambertMaterial({ map: F.foam, vertexColors: true, alphaTest: 0.5, side: T.DoubleSide, emissive: "#ffffff", emissiveMap: F.foam, emissiveIntensity: 0.12 });
  add(new T.Mesh(strands(0), body)); add(new T.Mesh(strands(0.012), foam));
  hides([F.x, 0, F.z0, F.x + 0.6, 27, F.z1]);
  // the foam on the pond: it leaves the foot of the water and thins out within 2.6 m (the mask stays, the drawing slides away from the cliff)
  F.pool = sheet((c) => { for (let i = 0; i < 1500; i++) { c.fillStyle = i % 4 ? "#cfe6f6" : "#ffffff"; g4Run(c, N, R_(N), R_(N), 1 + R_(4), 2 + R_(9)); } });
  const W = 2.6, D = F.z1 - F.z0, mask = pixTex(84, 192, (c, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(y, h - 1 - y) / 24, k = 1.15 - x / w - Math.max(0, 1 - e) * 0.35 + (r() - 0.5) * 0.7; c.fillStyle = k > 0.45 ? "#fff" : "#000"; c.fillRect(x, y, 1, 1); } });
  mask.colorSpace = T.NoColorSpace;
  const g = new T.PlaneGeometry(W, D); g.rotateX(-Math.PI / 2); g.setAttribute("uv1", g.attributes.uv.clone()); { const q = g.attributes.uv; for (let i = 0; i < q.count; i++) q.setXY(i, (q.getX(i) * W) / M, (q.getY(i) * D) / M); } mask.channel = 1;
  const pm = add(new T.Mesh(g, new T.MeshLambertMaterial({ map: F.pool, alphaMap: mask, alphaTest: 0.5 }))); pm.position.set(F.x + W / 2, F.low + 0.02, (F.z0 + F.z1) / 2); pm.receiveShadow = true;
}
// every frame: the water falls, the foam runs off, drops leap from the foot (points of 85-emotes0-fx.js: no mesh)
fallsC = [new T.Color("#e9f4ff"), new T.Color("#9fd0f0")];
}
