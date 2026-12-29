import { $, fr, hash } from "../engine/boot.js";
import { REMOVED, TIDY } from "../data/server-data.js";
import { S, Vox, add, h2, hv } from "../engine/three-setup.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { station } from "./buildings.js";
import { OUT_ST } from "./castle.js";
import { GRAVES, GY, GY_MONTH, GY_RUN, GY_STATUS, GY_T1, GY_WHY, gyAt, gyBox, gyDates, gyDay, gyHot, gyMock, gyS, gySolid, gyStone } from "./graveyard.js";
import { drawPanel, panelHtml, set_panelHtml } from "../camera/views.js";
import { overflows } from "../ui/pointing.js";
import { talkHm } from "../data/replies.js";
import { pEsc } from "../data/piles.js";
import { KEEPER_AT } from "../ui/portraits.js";

export const GR = { path: [], from: 0, to: 0, back: [], v: 0, key: null, tree: [], yard: new Set() };
// the months, the newest first; in each its days, the newest first; in each its fragments, the newest first
export function grTree() {
  const key = `${GRAVES.length} ${GRAVES.at(-1)?.id ?? ""} ${GY.key?.length ?? 0}`; if (key === GR.key) return GR.tree; GR.key = key;
  const M = new Map();
  for (const o of GRAVES) { const d = new Date(o.at), mk = d.getFullYear() * 12 + d.getMonth(); let m = M.get(mk); if (!m) M.set(mk, (m = { k: mk, n: 0, days: new Map() })); m.n++; let l = m.days.get(d.getDate()); if (!l) m.days.set(d.getDate(), (l = { d: d.getDate(), list: [] })); l.list.push(o); }
  GR.yard = new Set(GY.graves.map((p) => p.o).filter(Boolean));
  return (GR.tree = [...M.values()].sort((a, b) => b.k - a.k).map((m) => ({ k: m.k, n: m.n, days: [...m.days.values()].sort((a, b) => b.d - a.d).map((l) => ({ d: l.d, list: l.list.sort((a, b) => b.at - a.at) })) })));
}
const grMonth = (k) => `${GY_MONTH[k % 12]} ${Math.floor(k / 12)}`, grN = (n) => `${fr(n)} fragment${gyS(n)}`;
// where the book is open: [] the months, [month] its days, [month, day] its fragments. A place that is gone (the data changed) closes
export function grAt() {
  const T = grTree(), m = GR.path.length ? T.find((x) => x.k === GR.path[0]) : null, d = m && GR.path.length > 1 ? m.days.find((x) => x.d === GR.path[1]) : null;
  if ((GR.path.length && !m) || (GR.path.length > 1 && !d)) { GR.path = []; GR.from = 0; GR.back = []; return { T, list: T, lvl: 0 }; }
  return d ? { T, m, d, list: d.list, lvl: 2 } : m ? { T, m, list: m.days, lvl: 1 } : { T, list: T, lvl: 0 };
}
const grRow = (x, i, lvl) => lvl === 0 ? `<button type="button" class="lg-row gr-g" data-gr-open="${x.k}"><b>${grMonth(x.k)}</b><span class="c">${grN(x.n)}</span></button>`
  : lvl === 1 ? `<button type="button" class="lg-row gr-g" data-gr-open="${x.d}"><b>${gyDay(x.list[0].at)}</b><span class="c">${grN(x.list.length)}</span></button>`
  : `<div class="lg-row gr-f" data-gr-f="${i}"><time>${talkHm(x.at)}</time><span class="w"><b>#${x.ref}</b><small>dossier de ${pEsc(x.who)}${x.drawer ? ` · ${pEsc(x.drawer)}` : ""}</small><small>Raison : ${pEsc(x.why)}</small><small>${GY_RUN[x.run] ?? GY_RUN.nightly} · ${GY_STATUS[x.status]} · ${GR.yard.has(x) ? "en terre" : "à l'ossuaire"}</small></span></div>`;
function grGo(open, up, pg) {
  if (open != null) { GR.path.push(open); GR.from = 0; GR.back = []; }
  else if (up != null) { GR.path.length = up; GR.from = 0; GR.back = []; }
  else if (pg === "more") { GR.back.push(GR.from); GR.from = GR.to; } else GR.from = GR.back.pop() ?? 0;
  GR.v++; set_panelHtml(""); drawPanel();
}

export function init() {
/* ---------- the graveyard at prod's volumes (Léo, 26/12: « en prod on retire parfois des dizaines de fragments par jour ») ----------
   WHAT WAS THERE (46-graveyard.js, not changed): the yard's plots (GY_PLOTS: 50) take the newest removals, a stone each; everything older goes to the
   ossuary, a niche per month with its count. At thirty removals a day the yard is a day and a half, and a fragment that left it was a number
   in a niche: nobody could find it again.
   WHAT THIS ADDS: the register of removals, an open book on a stone lectern at the east end of the ossuary, and its « poste ». It names
   EVERY fragment removed since the beginning, those of the yard too: by month, then by day, then one by one (hour, #ref, whose dossier,
   drawer, reason, pass, status, and where it rests: in the ground or at the ossuary). So nothing is ever dropped, whatever the number:
   0 (it says so), a few, thirty a day, thousands. The yard and the three « postes » keep their look.
   Lists: a page is what the panel holds in this window (lines are added until the next would not fit, as the day's ledger does, 81-ledger.js):
   « Afficher plus » / « Revenir », nothing scrolls, no text is cut.
   PROD: the months and the days with their counts are one GROUP BY on fact_operations (op delete, status done or applied); the lines of a
   day are fetched when that day is opened (the Journal's own rows). Nothing here needs every row at once.
   Hashes: graves=N (how many were removed; same as tombes=N), gravesday=R (R a day on average, the newest today: N then says how far back
   they go), gr=1|2 (the register opened on its newest month, on its newest day), grcheck (body[data-gyreg]: the numbers, and every page
   of the register turned). */
{
  const N = hv("graves"), R = hv("gravesday");
  if (N != null || R != null) {
    const n = Math.max(0, Math.floor(+(N ?? hv("tombes") ?? REMOVED.length) || 0)), rate = R != null ? Math.max(0, +R || 0) : 0, at = [];
    // R a day: each day takes 0.4 to 1.6 times R (a quiet day, a big tidy), a minute apart before the evening's pass, back from today
    if (rate > 0) for (let d = 0; at.length < n && d < 36500; d++) { const x = rate * (0.4 + 1.2 * h2(d, 61)), k = Math.min(n - at.length, Math.floor(x) + (h2(d, 7) < x % 1 ? 1 : 0)); for (let i = 0; i < k; i++) at.push(GY_T1 - d * 86400000 - i * 60000); }
    else at.push(...gyDates(n, Math.min(n, TIDY.delete), 61));
    at.sort((a, b) => a - b);
    GY.ops = GY.ops.filter((o) => o.op !== "delete"); at.forEach((t, i) => GY.ops.push({ ...gyMock("delete", i, t), why: GY_WHY[hash("why" + i) % GY_WHY.length] })); // (gyMock's own draw gives every stone the first reason)
    GRAVES.length = 0; GRAVES.push(...GY.ops.filter((o) => o.op === "delete")); GY.key = null;
  }
}
// the lectern: a stone foot, a post, a desk of dark wood, the book open on it (its pages towards the yard)
{
  const v = new Vox(), x = 7.95, z = 2.4;
  gyStone(v, x + 0.1, 0, z + 0.05, 0.7, 0.14, 0.6, "#6b6b75", 17); gyBox(v, x + 0.34, 0.14, z + 0.24, 0.22, 0.9, 0.22, "#4d545f"); gyBox(v, x, 1.04, z, 0.9, 0.1, 0.7, "#4a2f18"); gyBox(v, x, 1.14, z, 0.9, 0.06, 0.06, "#6b4527");
  gyBox(v, x + 0.05, 1.14, z + 0.1, 0.8, 0.04, 0.56, "#8a1f2b"); gyBox(v, x + 0.08, 1.18, z + 0.13, 0.36, 0.05, 0.5, "#d6cfba"); gyBox(v, x + 0.46, 1.18, z + 0.13, 0.36, 0.05, 0.5, "#d6cfba"); gyBox(v, x + 0.44, 1.18, z + 0.13, 0.02, 0.035, 0.5, "#8a8474");
  // lines of ink, and the ribbon
  for (let i = 0; i < 5; i++) for (const a of [0.11, 0.49]) gyBox(v, x + a, 1.231, z + 0.2 + i * 0.08, 0.3 - ((i * 7) % 3) * 0.05, 0.002, 0.02, "#55555e");
  gyBox(v, x + 0.6, 1.232, z + 0.1, 0.05, 0.004, 0.66, "#b3202f");
  add(v.build()); gySolid(x, 0, z, 0.9, 1.25, 0.7);
}
OUT_ST.register = station(null, "Le registre des retraits", gyAt(8.4, 2.7, 6.4), gyAt(8.4, 1.2, 2.75), { mark: gyAt(8.4, 2.5, 2.75), line: "", leave: () => Object.assign(GR, { path: [], from: 0, back: [] }) });
gyHot(OUT_ST.register, 7.9, 0, 2.35, 1, 1.35, 0.8, { quiet: true, tip: () => fiche("Le registre des retraits", GRAVES.length ? [`fragment${gyS(GRAVES.length)} retiré${gyS(GRAVES.length)} depuis le début`, fr(GRAVES.length)] : "Aucun fragment retiré depuis le début") });
setTimeout(() => { KEEPER_AT["Le registre des retraits"] = 3; }, 0); // ARCHIVE-3 keeps it, as the rest of the graveyard (78-say.js is read after this file)
document.head.appendChild(Object.assign(document.createElement("style"), { textContent: `#panel .gr-path{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline;margin:0;padding:7px 13px 2px;font:12px "JetBrains Mono",monospace}
#panel .gr-path button{background:none;border:0;padding:0;color:#ff6b78;text-decoration:underline;font:inherit;cursor:pointer}
#panel .gr-h{display:flex;justify-content:space-between;gap:12px;align-items:baseline;margin:0;padding:5px 13px 7px;font:13px "JetBrains Mono",monospace}
#panel .lg-row.gr-g{grid-template-columns:1fr auto}
#panel .lg-row.gr-f{grid-template-columns:44px 1fr;cursor:default;box-sizing:border-box}
#panel .lg-row.gr-f:hover{background:none;box-shadow:none}` }));
OUT_ST.register.sheet = () => {
  const { m, d, lvl } = grAt(), all = GRAVES.length;
  const path = lvl ? `<div class="gr-path"><button type="button" data-gr-up="0">Tous les mois</button><span>›</span>${lvl > 1 ? `<button type="button" data-gr-up="1">${grMonth(m.k)}</button><span>›</span><b>${gyDay(d.list[0].at)}</b>` : `<b>${grMonth(m.k)}</b>`}</div>` : "";
  const n = lvl === 2 ? d.list.length : lvl ? m.n : all, head = all ? `<div class="gr-h"><b>${lvl === 2 ? `Retirés le ${gyDay(d.list[0].at)}` : lvl ? `Retirés en ${grMonth(m.k).toLowerCase()}` : "Retirés depuis le début"}</b><span>${grN(n)}</span></div>` : "";
  return `<div class="lg gr" data-v="${GR.v} ${GR.key} ${GR.path} ${GR.from} ${innerWidth} ${innerHeight}">${path}${head}<div class="lg-rows"></div><div class="lg-nav"></div></div>`;
};
OUT_ST.register.fill = (el) => {
  const box = el.querySelector(".lg-rows"), nav = el.querySelector(".lg-nav"), { list: L, lvl } = grAt();
  if (!L.length) { nav.remove(); box.innerHTML = `<p class="lg-none">Aucun fragment retiré depuis le début.</p>`; return; }
  const say = (to) => { nav.innerHTML = `${GR.from ? `<button type="button" data-pg="back">Revenir</button>` : ""}<span>${fr(GR.from + 1)} à ${fr(to)} sur ${fr(L.length)}</span>${to < L.length ? `<button type="button" data-pg="more">Afficher plus</button>` : ""}`; };
  GR.from = Math.min(GR.from, L.length - 1); say(GR.from + 1); let i = GR.from;
  for (; i < L.length; i++) { box.insertAdjacentHTML("beforeend", grRow(L[i], i, lvl)); if (i > GR.from && overflows(el)) { box.lastElementChild.remove(); break; } }
  GR.to = i; say(i);
};
$("#panel").addEventListener("click", (e) => {
  if (S.st !== OUT_ST.register) return; const o = e.target.closest("[data-gr-open]"), u = e.target.closest("[data-gr-up]"), p = e.target.closest("[data-pg]"); if (!o && !u && !p) return;
  snd("bookFlip2", null, 0.4); grGo(o ? +o.dataset.grOpen : null, u ? +u.dataset.grUp : null, p?.dataset.pg);
});
// #gr=1|2: the book opened on its newest month, on its newest day (for a picture; #ost= opens the « poste »)
{ const g = +(hv("gr") ?? 0), T = g ? grTree() : []; if (T[0]) GR.path = g > 1 ? [T[0].k, T[0].days[0].d] : [T[0].k]; }
}
