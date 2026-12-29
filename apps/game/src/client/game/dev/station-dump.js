import { onceIn } from "../ui/loading-screen.js";
import { T, V } from "../engine/boot.js";
import { FACES, scene } from "../engine/three-setup.js";
import { POSTE, posteFlush } from "../world/stations.js";
import { stations } from "../world/buildings.js";
import { hk } from "../ui/pointing.js";



export function init() {
/* ---------- #postedump: the still boxes that stand around every « poste » (a tool for 84-zz-poste.js) ----------
   body[data-postedump]: per « poste », its box (the union of its hot parts) and every Vox box that touches it grown by 0.6 m, walls and floors left out. */
if (hk("postedump")) onceIn(() => {
  scene.updateMatrixWorld(true);
  const groups = []; scene.traverse((g) => { if (g.userData.vox && g.userData.bx) groups.push(g); });
  const out = {}, bb = new T.Box3(), one = new T.Box3();
  for (const st of stations) {
    bb.makeEmpty(); for (const m of st.hots) { if (!m.scale.x) continue; bb.union(one.setFromObject(m)); }
    if (bb.isEmpty()) bb.setFromCenterAndSize(st.look, V(2, 2, 2));
    const r = [bb.min.x - 0.6, bb.min.y - 1.4, bb.min.z - 0.6, bb.max.x + 0.6, bb.max.y + 0.6, bb.max.z + 0.6], rows = [];
    groups.forEach((g, gi) => {
      const o = g.matrixWorld.elements, turned = Math.abs(o[0] - 1) > 1e-6 || Math.abs(o[10] - 1) > 1e-6;
      for (const q of g.userData.bx) {
        const a = [q[0] + o[12], q[1] + o[13], q[2] + o[14], q[3] + o[12], q[4] + o[13], q[5] + o[14]];
        if (a[3] < r[0] || a[0] > r[3] || a[4] < r[1] || a[1] > r[4] || a[5] < r[2] || a[2] > r[5]) continue;
        if (Math.max(a[3] - a[0], a[5] - a[2]) > 9 || a[4] - a[1] > 5) continue;
        const m = g.children.find((c) => c.userData.key === q[6]), C = m?.geometry.attributes.color; let f = 0; while (f < 6 && !(q[9] & (1 << f))) f++;
        const s = q[6] === "a" ? FACES[f]?.[2] ?? 1 : 1, i = q[7] / 3, hex = C ? "#" + new T.Color(C.getX(i) / s, C.getY(i) / s, C.getZ(i) / s).getHexString() : "?";
        rows.push([...a.slice(0, 3).map((n) => +n.toFixed(3)), +(a[3] - a[0]).toFixed(3), +(a[4] - a[1]).toFixed(3), +(a[5] - a[2]).toFixed(3), hex, q[6], gi + (turned ? "t" : "")]);
      }
    });
    out[`${st.b?.name ?? "dehors"} : ${st.name}`] = { box: r.map((n) => +n.toFixed(2)), n: rows.length, rows };
  }
  document.body.dataset.postedump = JSON.stringify({ groups: groups.map((g) => g.userData.bx.length), st: out });
});
// #postecabs: where the families drew (body[data-postecabs]: per family, the first corner of each box it dressed), to look them up
if (hk("postecabs")) onceIn(() => { posteFlush(); document.body.dataset.postecabs = JSON.stringify(POSTE.log ?? []); });
}
