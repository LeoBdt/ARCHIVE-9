import { DRAWERS } from "../../data/server-data.js";
import { KINGDOM, parisDay } from "../../data/snapshot.js";
import { talkHm } from "../../data/replies.js";
import { fr } from "../../engine/boot.js";
import { OUT_ST } from "../../world/castle.js";
import { GY, GY_PLOTS, GY_RUN, GY_STATUS, gyDate, gyS } from "../../world/graveyard.js";
import { html } from "../../../ui/html.ts";
import { paint } from "../../ui2/art.js";
import { fiche } from "../info-sheet.js";

/* A removed fragment: what the site gives of it (packages/game-protocol, grave.ts), never what it said. Under the mouse, whose it was and why;
   once clicked, its card at the top of the panel, with its stone as it stands in the yard. */
const SHAPES = {
  nightly: ["......####......", "....##wwww##....", "...#wwwwwwww#...", "..#wwwwwwwwws#..", "..#wwwwwwwwws#..", "..#wwddddddws#..", "..#wwwwwwwwws#..", "..#wwddddwwws#..", "..#wwwwwwwwws#..", "..#wbbbbbbbbs#..", "..#wbbbbbbbbs#..", "..#wwwwwwwwws#..", "..#wwwwwwwwws#..", "..#wwwwwwwsss#..", ".##############.", "#ggegggeeggeggg#", "################"],
  cleanup: ["................", "................", "................", "................", "................", "...##########...", "..#wwwwwwwwww#..", "..#wbbbbbbbbs#..", "..#wbbbbbbbbs#..", "..#wwwwwwwwws#..", ".##############.", ".#wwwwwwwwwwss#.", ".#wwwwwwwwwwss#.", ".#wwwwwwwsssss#.", ".##############.", "#ggegggeeggeggg#", "################"],
  analysis: [".......##.......", "......#ww#......", ".....#wwws#.....", ".....#wwws#.....", ".....#wwws#.....", ".....#wwws#.....", ".....#bbbb#.....", ".....#bbbb#.....", ".....#wwws#.....", ".....#wdds#.....", ".....#wwws#.....", ".....#wdds#.....", "...###wwws###...", "...#wwwwwwss#...", ".##############.", "#ggegggeeggeggg#", "################"],
  site: ["................", "................", ".##############.", ".#pppppppppppP#.", ".#pbbbbbbbbbbP#.", ".#pbbbbbbbbbbP#.", ".#pppppppppppP#.", ".#pddddddddppP#.", ".#pppppppppppP#.", ".##############.", "......#pP#......", "......#pP#......", "......#pP#......", "......#pP#......", ".##############.", "#ggegggeeggeggg#", "################"],
};
const INK = { "#": "#0a0a0d", w: "#a9a9b8", s: "#7d7d8c", d: "#4d545f", g: "#35603a", e: "#5a4a32", p: "#8a5a2e", P: "#6b4527" };
const pics = new Map();
function stone(run, band) {
  const rows = SHAPES[run] ?? SHAPES.nightly, key = run + band;
  if (!pics.has(key)) pics.set(key, paint(16, rows.length, (dot) => rows.forEach((row, y) => [...row].forEach((c, x) => c !== "." && dot(x, y, c === "b" ? band : INK[c])))));
  return pics.get(key);
}

const whose = (o) => (o.who === KINGDOM ? "du dossier du Royaume" : `du dossier de ${o.who}`);
const bandOf = (o) => DRAWERS.find((d) => d[0] === o.drawer)?.[1] ?? "#c9a36a";
function when(at) {
  const day = parisDay(at);
  return day === parisDay(Date.now()) ? "aujourd'hui" : day === parisDay(Date.now() - 86400000) ? "hier" : `le ${gyDate(day)}`;
}
const refs = (l) => l.map((r) => `#${r}`).join(", ");
function says(o) {
  const wait = o.status === "planned";
  if (o.op === "merge") return wait ? `Pourrait absorber ${refs(o.merged)}` : `A absorbé ${refs(o.merged)} ${when(o.at)}`;
  return wait ? `Pourrait être retiré ${whose(o)}` : `Retiré ${whose(o)} ${when(o.at)}`;
}
const word = (o) => (o.op === "merge" ? "Fusion" : "Retrait") + (o.status === "planned" ? " en attente" : "");

const tip = (o) => fiche(`#${o.ref}`, { k: o.drawer ?? word(o), col: bandOf(o) }, says(o), o.why ? `Raison : ${o.why}` : null);
const sheet = (o) => html`<div class="tomb"><div class="tb-h"><img src="${stone(o.run, bandOf(o))}" alt=""><div><small>${word(o)}</small><h3>#${o.ref}</h3><p>${says(o)}</p></div></div>
<div class="tb-w"><small>Pourquoi</small><p>${o.why ?? "Cette raison n'est pas montrée ici : elle en dirait trop sur le fragment."}</p></div>
<dl><dt>Dossier</dt><dd>${o.who}</dd>${o.drawer ? html`<dt>Tiroir</dt><dd><i data-css="background:${bandOf(o)}"></i>${o.drawer}</dd>` : ""}<dt>Occasion</dt><dd>${GY_RUN[o.run] ?? GY_RUN.nightly}</dd><dt>État</dt><dd>${GY_STATUS[o.status]}</dd><dt>Date</dt><dd>${gyDate(parisDay(o.at))} à ${talkHm(o.at)}</dd></dl>
<p class="tb-n">Ce que disait le fragment n'est pas montré.</p></div>`;

// the graveyard draws its parts again when its rows change: each one is given its words the first time it is asked for
const told = new WeakSet();
function tell(item) {
  const parts = item.parts;
  item.parts = () => {
    const list = parts();
    for (const p of list) if (p.o && !told.has(p)) { told.add(p); p.tip = () => tip(p.o); p.sheet = () => sheet(p.o); }
    return list;
  };
}

export function startTombs() {
  for (const st of [OUT_ST.graves, OUT_ST.vaults, OUT_ST.digger]) for (const m of st.hots) { const item = m.userData.hot.item; if (item.parts) tell(item); }
  OUT_ST.graves.line = "Une tombe par fragment retiré d'un dossier. Clique une pierre pour savoir quand, et pourquoi.";
  OUT_ST.vaults.line = "Quand deux fragments disent la même chose, l'un absorbe l'autre. Clique une porte pour savoir lesquels.";
  OUT_ST.digger.line = "Une fosse ouverte attend l'accord d'un admin.";
  // its own name, already the panel's title
  const gate = OUT_ST.graves.hots.find((m) => !m.userData.hot.item.quiet).userData.hot.item;
  gate.tip = () => fiche("Depuis le début", [`fragment${gyS(GY.n.dead)} retiré${gyS(GY.n.dead)}`, fr(GY.n.dead)], [`en terre, sur ${GY_PLOTS.length} places`, fr(GY.n.yard)], GY.n.old ? ["à l'ossuaire", fr(GY.n.old)] : null);
}
