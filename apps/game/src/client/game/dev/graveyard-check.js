import { onceIn } from "../ui/loading-screen.js";
import { $ } from "../engine/boot.js";
import { S, cam, hv } from "../engine/three-setup.js";
import { outdoor } from "../world/buildings.js";
import { OUT_ST } from "../world/castle.js";
import { GY, gyAt, gySync, removed } from "../world/graveyard.js";
import { GR, grAt, grTree } from "../world/graveyard-register.js";
import { player } from "../actors/people.js";
import { BOX, drawPanel, enterSt, leaveSt, stBox, set_panelHtml } from "../camera/views.js";
import { hk, overflows } from "../ui/pointing.js";
import { keeperOf } from "../ui/portraits.js";
import { SITE } from "../../net/site.ts";



export function init() {
/* ---------- test hook: #grcheck = the graveyard's register, turned page by page (body[data-gyreg]; 46-zz-graves.js) ----------
   view: where the « poste »'s camera looks (centre, distance, yaw, pitch) and the box it frames ·
   removed / yard / ossuary: every fragment removed, those with a stone, those in a niche (yard + ossuary = removed wanted) · months, days,
   maxDay: what the register holds · ost: the « poste »'s number for #ost= · then the book turned to its end at each level (the months;
   the days of the fullest month; the fragments of the fullest day) and through EVERY day (`all`): pages, rows = lines shown in all,
   over = pages where the panel would scroll, cut = lines wider than their box (both 0 wanted). all.rows = removed wanted: nobody is dropped. */
if (hk("grcheck")) onceIn(async () => {
  const out = {};
  try {
    gySync(); const st = OUT_ST.register, el = $("#panel"); enterSt(st);
    out.view = { c: S.sc.toArray().map((v) => +v.toFixed(1)), d: +S.sd.toFixed(1), yaw: +S.sy.toFixed(2), pitch: +S.sp.toFixed(2), box: [...stBox(st).min.toArray(), ...BOX.max.toArray()].map((v) => +v.toFixed(1)), hots: st.hots.length };
    const T = grTree(), days = T.flatMap((m) => m.days.map((d) => [m, d])), big = (l, f) => l.reduce((a, b) => (f(b) > f(a) ? b : a), l[0]);
    const turn = async (path) => { const day = path[1] && days.find(([, d]) => d.d === path[1])[1]; if (day) await SITE.graves(day.d, day.n).settled(); const r = { pages: 0, rows: 0, over: 0, cut: 0, first: 0 }; Object.assign(GR, { path, from: 0, back: [] }); for (; r.pages < 5000;) { GR.v++; set_panelHtml(""); drawPanel(); r.pages++; const n = el.querySelectorAll(".lg-rows > .lg-row").length; r.rows += n; r.first ||= n; if (overflows(el)) r.over++; r.cut += [...el.querySelectorAll(".lg-rows *, .gr-path *, .gr-h *")].filter((x) => x.scrollWidth > x.clientWidth + 1).length; if (GR.to >= grAt().list.length) break; GR.back.push(GR.from); GR.from = GR.to; } return r; };
    Object.assign(out, { removed: removed(), yard: GY.n.yard, ossuary: GY.n.old, months: T.length, days: days.length, maxDay: days.length ? Math.max(...days.map(([, d]) => d.n)) : 0, ost: outdoor.indexOf(st), keeper: keeperOf(st), panel: [el.clientWidth, el.clientHeight] });
    out.levelMonths = await turn([]); out.none = el.querySelector(".lg-none")?.textContent ?? null;
    if (T.length) { const m = big(T, (x) => x.days.length), [dm, d] = big(days, ([, x]) => x.n); out.levelDays = await turn([m.k]); out.levelDay = await turn([dm.k, d.d]); }
    const all = { pages: 0, rows: 0, over: 0, cut: 0 }; for (const [m, d] of days) { const r = await turn([m.k, d.d]); for (const k in all) all[k] += r[k]; } out.all = all; out.gy = document.body.dataset.gy;
    leaveSt(false);
  } catch (e) { out.err = e.message + " " + (e.stack ?? "").split("\n")[1]; }
  document.body.dataset.gyreg = JSON.stringify(out);
});
// #gr=1|2 (a picture of the register): the « poste » entered once the game runs, the camera set where it will stand (no flight to wait for)
if (hv("gr") && !hk("grcheck")) onceIn(() => { const p = gyAt(8.4, 0, 5); player.position.copy(p); enterSt(OUT_ST.register); S.stCut = 3; const c = Math.cos(S.sp) * S.sd; cam.position.set(S.sc.x + Math.sin(S.sy) * c, S.sc.y + Math.sin(S.sp) * S.sd, S.sc.z + Math.cos(S.sy) * c); S.tr = 0; });
}
