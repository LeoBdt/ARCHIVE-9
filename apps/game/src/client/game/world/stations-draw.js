import { onceIn } from "../ui/loading-screen.js";
import { V } from "../engine/boot.js";
import { add, scene } from "../engine/three-setup.js";
import { figFights } from "../actors/figures.js";
import { POSTE, posteBarrel, posteBookcase, posteCandle, posteChest, posteCrate, posteFlush, posteLamp, posteRegs, posteScroll, posteVox, posteWad } from "./stations.js";
import { stations } from "./buildings.js";
import { critters } from "./surroundings.js";
import { hk } from "../ui/pointing.js";



export function init() {
/* ---------- the « postes » drawn (32-zz-poste.js): laid once everything is furnished, then whenever something is built again ---------- */
// what was drawn by hand, one mesh per place (no shadow of its own: small things on a piece of furniture that has one)
  for (const [name, v] of POSTE.hand) if (v.bx) { const g = add(v.build(false)); g.userData.poste = name; if (!POSTE.keep) { delete g.userData.bx; delete g.userData.vox; } }
  POSTE.marks.push([63, -3, 22, 80, 0, 34, "heap"]); // the sewers' heap (posteWad, drawn again as it grows)
  posteFlush(); critters.push({ tick: posteFlush });
// #postestat: what the families drew. body[data-postestat]: per family, the boxes, triangles and meshes added, and the « postes » that got
// something (a box of detail or a thing drawn by hand inside the box of their hot parts) out of all of them; the ones that got nothing are named
if (hk("postestat")) onceIn(() => {
  posteFlush(); scene.updateMatrixWorld(true);
  const done = POSTE.marks.map((m) => m.slice(0, 6));
  for (const { o, g } of POSTE.ovs) { const e = g.matrixWorld.elements; for (const q of o.bx) done.push([q[0] + e[12], q[1] + e[13], q[2] + e[14], q[3] + e[12], q[4] + e[13], q[5] + e[14]]); }
  const none = [], few = []; let got = 0;
  for (const { st, q } of posteRegs()) { const n = done.filter((b) => b[0] < q[3] && b[3] > q[0] && b[1] < q[4] && b[4] > q[1] && b[2] < q[5] && b[5] > q[2]).length, nm = `${st.b?.name ?? "dehors"} : ${st.name}`; if (n) { got++; if (n < 6) few.push(`${nm} (${n})`); } else none.push(nm); }
  document.body.dataset.postestat = JSON.stringify({ families: POSTE.n, boxes: POSTE.boxes, tris: POSTE.tris, meshes: POSTE.groups, hand: [...POSTE.hand].map(([k, v]) => `${k} ${v.bx?.length ?? 0}`), postes: stations.length, with: got, none, few });
});
// #postecheck: faces that fight inside what this lot draws (figFights, 31-figures.js): every mesh of detail, the things drawn by hand, and one
// of each builder (a lamp post on each of its four sides, bookcases both ways, a candle, a wad, scrolls, the stamp). body[data-postecheck]: 0 wanted
if (hk("postecheck")) onceIn(() => {
  posteFlush(); const bad = [], see = (name, v) => { if (v.bx) for (const f of figFights(v)) bad.push(name + " : " + f); }; let n = 0, boxes = 0;
  for (const { o, g } of POSTE.ovs) { see("détail " + (g.children[0]?.userData.b?.name ?? "") + " " + o.bx[0].slice(0, 3).map((x) => +x.toFixed(1)), o); n++; boxes += o.bx.length; }
  for (const [name, v] of POSTE.hand) { see("main " + name, v); n++; }
  if (POSTE.stampVox) { see("tampon", POSTE.stampVox); n++; }
  for (const [x, z] of [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 1], [6, 1], [7, 2]]) { const v = posteVox(true); posteLamp((...a) => v.box(...a), x * 3.37, 0, z * 5.11); see("lampadaire " + x, v); n++; }
  for (const [along, face] of [["x", 1], ["x", -1], ["z", 1], ["z", -1]]) { const v = posteVox(); posteBookcase(v, 500, 500, 5, along, face, 2.6); see("bibliothèque " + along + face, v); n++; }
  { const v = posteVox(); posteCandle(v, 0, 1, 0); for (let i = 0; i < 4; i++) posteWad(v, 2 + i, 0, 0, i); posteChest(v, 20, 0); posteBarrel(v, 24, 0); posteCrate(v, 28, 0, 1, 0); posteCrate(v, 28.1, 0.2, 0.7, 1); posteCrate(v, 32, 0, 0.8, 0); for (const f of [1, -1]) for (const w of [0.128, 0.05]) posteScroll(v, { p: V(8 + f + w * 9, 1, 0) }, w, f, "#4aa3ff"); see("bougie, boulettes, rouleaux, coffre, tonneau, caisses", v); n++; }
  document.body.dataset.postecheck = `${n} maillages regardés, ${boxes} boîtes de détail | faces qui se battent ${bad.length}${bad.length ? " : " + [...new Set(bad)].slice(0, 40).join(" ; ") : ""}`;
});
}
