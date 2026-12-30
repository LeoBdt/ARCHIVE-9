import { $, T, short } from "../engine/boot.js";
import { OUT } from "./server-data.js";
import { HASH, S, hv } from "../engine/three-setup.js";
import { tmp } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { msgs } from "../world/buildings.js";
import { waiting } from "../world/castle.js";
import { after } from "../actors/people.js";
import { Y, nm, pileAt, trace } from "./flows.js";
import { nameOf } from "./live.js";
import { FOLLOW, follow, setCap } from "../camera/views.js";
import { html } from "../../ui/html.ts";

/* ---------- replies: what a letter answers, what answered it, and where it stands in its conversation ---------- */
// What counts as a reply, with the real tables (what the game knows of them: the messages that wait for the analysis, and those written since you came):
// - a Discord reply: messages.reply_to_id = the id of the message answered (one hop, copied from message.reference; it may point to a message
//   never stored or purged: then the chain stops there);
// - ARCHIVE-9's answer: the decision of the message (decisions.message_id, outcome replied) gives its run, and ai_usage.reply_message_ids of that
//   run lists every message it sent (part 1 is a Discord reply, the next parts are plain messages with no reply_to_id).
// Not a reply: the next message of the salon (that is the conversation), a mention, a reaction.
// A conversation is the real rule of « En attente » (packages/core conversations.ts): same salon, no silence longer than 15 min. A finite list.
// So a chain ends where nobody answered, and it only grows when someone really answers; you step along it yourself, one link at a time.
// Private salons and the DMs you may not read have no chain: nothing of them shows.
export const CONV_GAP_MS = 15 * 60000, MSGS = [], MSG_OF = new Map(); // MSG_OF: the same, by id
export const talkHm = (t) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const talkHms = (t) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" });
// the salon's open conversation, or a new one when its last message is older than the gap
function talkOf(b, at) {
  const cv = b.talk; if (cv?.list.length && at - cv.list.at(-1).at <= CONV_GAP_MS) return cv;
  return (b.talk = { b, list: [] });
}
function talkAdd(b, m) { const cv = talkOf(b, m.at); m.cv = cv; cv.list.push(m); cv.list.sort((x, y) => x.at - y.at); keep(m); return m; }
function keep(m) { MSGS.push(m); MSG_OF.set(m.id, m); if (m.reply) m.reply.kids.push(m); }
// a member writes (event « message »): a Discord reply when it answers a message the game knows
export function talkNew(b, who, e) {
  return MSG_OF.get(e.id) ?? talkAdd(b, { id: e.id, who, bot: false, at: Date.parse(e.at), b, reply: MSG_OF.get(e.replyTo) ?? null, kids: [], o: null });
}
// ARCHIVE-9's answer to a message: a Discord reply to it, in the same salon
export function talkAnswer(m, o, id) {
  const a = MSG_OF.get(id) ?? talkAdd(m.b, { id, who: "ARCHIVE-9", bot: true, at: Date.now(), b: m.b, reply: m, kids: [], o: null });
  a.o = o; if (!a.reply) { a.reply = m; m.kids.push(a); } return a;
}
// a conversation as the waiting room gives it (data/piles.js), with its texts: those known already keep their letter and their links
export function talkLoad(b, rows) {
  const cv = rows.map((r) => MSG_OF.get(r.id)?.cv).find(Boolean) ?? { b, list: [] };
  const list = rows.map((r) => {
    const m = MSG_OF.get(r.id) ?? { id: r.id, who: r.self ? "ARCHIVE-9" : nameOf(r.memberId) ?? r.name, bot: r.self, at: r.at, b, reply: null, kids: [], o: null, seed: true };
    if (!MSG_OF.has(r.id)) { m.reply = MSG_OF.get(r.replyTo) ?? null; keep(m); }
    m.at = r.at; m.text = r.text; if (m.cv !== cv) { if (m.cv) m.cv.list.splice(m.cv.list.indexOf(m), 1); m.cv = cv; cv.list.push(m); }
    return m;
  });
  cv.list.sort((x, y) => x.at - y.at); if (!b.talk?.list.length || cv.list.at(-1).at >= b.talk.list.at(-1).at) b.talk = cv;
  return list;
}
// a message written before the game opened has no letter left: it is shown where it was written (its author's place, else the salon)
export function restOf(m) {
  // its conversation's pile (« En attente » is one pile per conversation, 55-flows.js)
  const b = m.b, pile = [...waiting.convs.values()].find((c) => c.msgs.includes(m)), p = b.folk?.find((x) => x.userData.name === m.who), g = new T.Group();
  if (m.o && (m.o.parent || !pile)) return m.o;
  g.position.copy(pile ? pileAt(pile, 1.2) : p ? p.position : b.mid); if (!pile) g.position.y = 1.2;
  // a letter that reached its pile is gone from the scene: it rests on the pile with its whole story
  if (m.o) { g.userData = m.o.userData; return (m.o = g); }
  const out = OUT[m.dec]; // what it decided is only known of a message written since you came
  const who = m.bot ? "ARCHIVE-9" : m.who;
  g.userData = { kind: "letter", msg: m, tip: () => fiche(`Message de ${who}`, nm(b)), cap: () => html`Message de <span class=k>${who}</span> dans ${nm(b)}, à ${talkHm(m.at)}` };
  const tr = trace(g, "message", `Message de ${who}`, [["Auteur", who], ["Salon", nm(b)], ...(m.bot || !out ? [] : [["Décision", out.label]])], nm(b));
  tr.t.sent = talkHms(m.at); if (out) tr.t.tri = tr.t.sent; tr.r.sent = m.seed ? "écrit avant ton arrivée" : "écrit à " + talkHm(m.at); tr.r.tri = out?.label ?? ""; tr.branch = m.dec ?? null; tr.cur = "wait"; tr.r.wait = pile ? `pile de ${short(b.c?.name ?? b.bare)}, ${msgs(pile.n)}` : "pas encore analysé";
  // in its conversation's pile at the waiting room, else where it was written
  tr.end = pile ? `Dans la pile de ${short(b.c?.name ?? b.bare)} (conversation depuis ${talkHm(pile.firstAt)}), il attend la passe` : `Écrit dans ${nm(b)} à ${talkHm(m.at)}, il attend l'analyse`;
  return (m.o = g);
}
// the « Échange » block of the follow panel (65-views.js trackHtml), for a letter or an answer of a salon.
// Answers: the first REPLIES_SHOWN, then one button that shows the rest (a message can draw many answers; the panel never scrolls).
const REPLIES_SHOWN = 3;
export function chainHtml(o) {
  const m = o.userData.msg; if (!m) return "";
  const cv = m.cv, i = cv.list.indexOf(m), who = (x) => (x.bot ? "ARCHIVE-9" : x.who), at = (x) => `${who(x)} · ${talkHm(x.at)}`;
  const link = (x, key) => html`<button data-ln="${key}">${at(x)}</button>`, arrow = (x, key, t) => html`<button class="ar" data-ln="${key}"${x ? html` title="${at(x)}"` : " disabled"}>${t}</button>`;
  const kids = m.kids.length > REPLIES_SHOWN && !m.all ? m.kids.slice(0, REPLIES_SHOWN - 1) : m.kids;
  return html`${[html`<div class="chain">`,
    html`<p class="cv">${arrow(cv.list[i - 1], "prev", "‹")}<span>Conversation de ${short(m.b.c?.name ?? m.b.bare)}</span><b>${i + 1} sur ${cv.list.length}</b>${arrow(cv.list[i + 1], "next", "›")}</p>`,
    html`<p><span>Répond à</span><i>${m.reply ? link(m.reply, "up") : html`<em>aucun message</em>`}</i></p>`,
    html`<p><span>${m.kids.length > 1 ? `Réponses (${m.kids.length})` : "Réponse"}</span><i>${m.kids.length ? html`${kids.map((k) => link(k, "k" + m.kids.indexOf(k)))}${kids.length < m.kids.length ? html`<button data-ln="all">+ ${m.kids.length - kids.length}</button>` : ""}` : html`<em>aucune pour l'instant</em>`}</i></p></div>`]}`;
}
// where an answer is handed: to its author's place if they still sit in the salon (or stand by its door), else on the salon's table
export function handTo(b, who) {
  const p = b.folk?.find((x) => x.userData.name === who && x.visible), inDoor = b.door.clone().addScaledVector(b.out, -2.4).setY(Y);
  if (!p) return { p: null, pts: [inDoor, b.mid.clone().setY(1.1)] };
  const at = p.position.clone().add(tmp.set(0, 0, 1).applyQuaternion(p.quaternion).setY(0).setLength(p.userData.inside ? 0.75 : 0.45)).setY(p.userData.inside ? 1 : 1.3);
  return { p, pts: p.userData.inside ? [inDoor, at] : [at] };
}

export function init() {
// one step along the chain or the conversation: the camera goes to that message (its letter if it still travels, else where it lies)
$("#track").addEventListener("click", (e) => {
  const k = e.target.closest("[data-ln]")?.dataset.ln, m = S.follow?.userData.msg; if (!k || !m) return;
  if (k === "all") { m.all = true; FOLLOW.acc = 0; return; }
  const i = m.cv.list.indexOf(m), to = k === "up" ? m.reply : k === "prev" ? m.cv.list[i - 1] : k === "next" ? m.cv.list[i + 1] : m.kids[+k.slice(1)];
  if (!to) return; snd("metalClick", null, 0.4); const o = restOf(to); follow(o); setCap(o.userData.cap?.() ?? "");
});
// test hook (#chain&sim=N): just before the end of the simulation, follow a letter that answers something and got an answer from ARCHIVE-9
if (HASH.includes("chain") && hv("sim")) after(+hv("sim") - 0.2, () => { const m = MSGS.findLast((x) => !x.bot && x.reply && x.kids.some((k) => k.bot) && x.o) ?? MSGS.findLast((x) => x.kids.length && x.o) ?? MSGS.findLast((x) => x.reply); if (m) { const o = restOf(m); follow(o); setCap(o.userData.cap?.() ?? ""); } });
}
