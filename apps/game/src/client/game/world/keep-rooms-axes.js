import { V } from "../engine/boot.js";
import { S } from "../engine/three-setup.js";
import { label } from "../engine/labels.js";
import { KB, KUP, KY, kDrawTable, kMap, kSigned, set_kDrawTable } from "./keep-rooms.js";



export function init() {
/* ---------- the table of links: what its axes are ----------
   The board is the site's own map (Relations.tsx): affinity across, trust in depth, the two red lines at affinity 0 and trust 25.
   At the station each side of the board says its end of the scale, and each red line its value: real values, redrawn with the table. */
{
  const at = () => S.st === KUP.table, L = ["aLo", "aHi", "tLo", "tHi", "a0", "t25"].map(() => label("", V(0, 0, 0), "axis", at, 30));
  const draw0 = kDrawTable;
  set_kDrawTable(function () { draw0(); axes(); });
  const axes = () => {
    const M = kMap(), y = KY + 0.95, xm = (KB.x0 + KB.x1) / 2, zm = (KB.z0 + KB.z1) / 2, has = (lo, v, hi) => v > lo && v < hi;
    // seen from the station (looking east): affinity grows to the right (z), trust away from you (x)
    const rows = [[`affinité ${kSigned(M.aLo)}`, xm, KB.z0 - 0.3, true], [`affinité ${kSigned(M.aHi)}`, xm, KB.z1 + 0.3, true], [`confiance ${M.tLo}`, KB.x0 - 0.25, zm, true], [`confiance ${M.tHi}`, KB.x1 + 0.25, zm, true],
      ["affinité 0", KB.x0 - 0.25, M.z(0), has(M.aLo, 0, M.aHi)], ["confiance 25", M.x(25), KB.z1 + 0.3, has(M.tLo, 25, M.tHi)]];
    // a red line's label sits at the near or right end of its line, one line of text under the label of that side
    rows.forEach(([text, x, z, on], i) => { const l = L[i]; l.set(text); l.pos.set(x, y - (i >= 4 ? 0.17 : 0), z); l.when = () => at() && on; });
  };
  axes(); // the table was drawn once before this file
}
}
