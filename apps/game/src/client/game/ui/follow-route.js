import { kc } from "./info-sheet.js";
import { waiting } from "../world/castle.js";
import { IF_BRANCH, picto, unitName } from "../camera/views.js";
import { chainHtml } from "../data/replies.js";
import { portrait } from "./portraits.js";
import { DEP } from "../world/deployment.js";
import { html } from "../../ui/html.ts";

/* ---------- the follow panel's route: one line of steps, read from top to bottom (Léo, 28/12: « on distingue mal les étapes ») ----------
   What is done (a green tick), the step going on (the yellow block, the only big one), what is left (hollow squares). Same colours as the
   lamps over the workshop's benches: yellow at work, green done. Shapes differ too: the colour is never alone to say it.
   A step nobody can promise yet is dashed, with a « ? » and « pas encore décidé »; the count then gives both ends (« sur 5 ou 6 »).
   Checked by tools/suivi.mjs. */
// a step that only comes if the one before it gives something. An analysis may keep nothing (the analysis prompt: « Zéro, c'est très bien »)
const STEP_IF = { message: { frag: "si l'analyse en garde" } };
// the flows that go on once their thing has left the scene: a letter waits in its pile, the coin drops again onto its column
const GOES_ON = new Set(["message", "cost"]);
// while the bot restarts or the server is cut off, what was on its way stays where it is (deployTick, 88-deploy.js)
const heldWhy = () => (DEP.hold ? (DEP.mode === "outage" ? "Le serveur ne répond plus : tout attend sur place" : "Mise à jour en cours : tout attend sur place") : "");
// where a trace stands: its steps with their state (done, now, next), whether it is over, how many of the next ones are not decided
function routeOf(tr, live) {
  const all = tr.def.steps.filter((s) => !s[4] || tr.branch === null || s[4] === tr.branch), at = all.findIndex((s) => s[0] === tr.cur), over = !live && (at === all.length - 1 || !GOES_ON.has(tr.flow));
  // a step it did not go through is not on its way
  const steps = all.filter((s, i) => i >= at || tr.t[s[0]]).filter((s) => !over || tr.t[s[0]]), ci = steps.findIndex((s) => s[0] === tr.cur);
  const list = steps.map((s, i) => ({ s, st: i < ci || (over && i <= ci) ? "done" : i === ci ? "now" : "next", if: i <= ci ? "" : s[4] && tr.branch === null ? IF_BRANCH[s[4]] : STEP_IF[tr.flow]?.[s[0]] ?? "" }));
  return { list, ci, over, maybe: list.filter((x) => x.if).length };
}
export function routeHtml(o, hid) {
  const tr = o.userData.tr, live = !!o.parent, { list, ci, over, maybe } = routeOf(tr, live), n = list.length, val = (id) => { const v = tr.r[id]; return (typeof v === "function" ? v() : v) ?? ""; };
  const held = over ? "" : heldWhy(), facts = hid ? [...tr.facts, hid] : tr.facts, place = (s) => s[2] ?? tr.where ?? "";
  const who = (s) => (s[3] ? html`<b>${unitName(s[3])}</b>` : ""), line = (x) => html`<li class="${x.st}${x.if ? " if" : ""}">`;
  const row = (x) => { const [id, label] = x.s, r = val(id);
    if (x.st === "done" && !(over && list.indexOf(x) === ci)) return html`${line(x)}<time>${tr.t[id] ?? ""}</time><b>${label}</b>${r ? html`<p>${r}</p>` : ""}</li>`;
    if (x.st === "next") return html`${line(x)}<div class="nx"><b>${label}</b><span>${place(x.s)}</span></div>${x.if ? html`<p><strong>Pas encore décidé</strong> : ${x.if}</p>` : ""}</li>`;
    // (a result that keeps itself up to date, a pile that grows, says more than what was written when the letter was laid there)
    // the one big block: the step going on, or the last one once the way is over
    return html`<li class="now${over ? " fin" : held ? " held" : ""}"><div class="bar"><span>${over ? "Terminé" : held ? "À l'arrêt" : "Maintenant"}</span><time>${tr.t[id] ?? ""}</time></div><div class="in"><h3>${label}</h3>${held ? html`<p class="why">${held}</p>` : ""}${r ? html`<p>${r}</p>` : ""}${!live && tr.end && (over || (id === "wait" && typeof tr.r[id] !== "function")) ? html`<p>${tr.end}</p>` : ""}<div class="u">${x.s[3] ? html`<img src="${portrait(x.s[3])}" alt="">` : ""}<span>${place(x.s)}</span>${who(x.s)}</div></div></li>`; };
  const cap = (t) => html`<li class="cap">${t}</li>`, left = list.slice(ci + 1);
  const made = tr.made.map((m, i) => [m, i]).filter(([m]) => (m.pile ? waiting.convs.has(m.pile.id) : m.thing ? m.thing.parent && m.thing !== o : (m.st.on?.() ?? true)));
  return html`${[html`<div class="tk-h" data-css="--c:${tr.def.col}"><img src="${picto(tr.def)}" alt=""><div><small>${tr.def.name}</small><h2>${tr.title}</h2></div></div>`,
    facts.length ? html`<dl class="tk-d">${facts.map(([k, v]) => html`<div><dt>${k}</dt><dd${/en secours/.test(v) ? html` class="warn"` : ""}>${v}</dd></div>`)}</dl>` : "",
    html`<div class="tk-p"><div>${list.map((x) => html`<i class="${x.st}${x.if ? " if" : ""}"></i>`)}</div><span>${over ? `Terminé en ${n} étape${n > 1 ? "s" : ""}` : `Étape ${ci + 1} sur ${maybe ? `${n - maybe} ${maybe > 1 ? "à" : "ou"} ` : ""}${n}`}</span></div>`,
    html`<ol class="tk-s">${ci > 0 ? cap("Fait") : ""}${list.slice(0, ci).map(row)}${row(list[ci])}${left.length ? cap("Ensuite") : ""}${left.map(row)}</ol>`,
    html`${made.length ? html`<div class="tk-m made">${made.map(([m, i]) => html`<button data-m="${i}">${kc("Clic", "cy")}${m.label}</button>`)}</div>` : ""}${chainHtml(o)}`]}`;
}
