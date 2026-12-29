import { $, V, fr, hash, pick, rng, short } from "../engine/boot.js";
import { S, Vox, add, hv, simT, solid } from "../engine/three-setup.js";
import { label } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { figHole } from "../actors/figures.js";
import { F, buildings, hot, msgs, msgsFig, station } from "../world/buildings.js";
import { GAUGE, PACKET_TOKENS, PASS_EVERY, SLOTS_W, drawTables, mmss, pass, waiting } from "../world/castle.js";
import { showVeil } from "../world/chronicles-crypt.js";
import { MEMBERS, looks } from "../actors/member-looks.js";
import { after } from "../actors/people.js";
import { atTable, inRack, msgTokens, newPile, pileFor, salons, waitOrder } from "./flows.js";
import { closeCard } from "../ui/fragment-card.js";
import { follow, setCap } from "../camera/views.js";
import { MSGS, restOf, talkHm } from "./replies.js";
import { portrait } from "../ui/portraits.js";

/* ---------- « En attente »: what the messages say, the piles at load, and a pile opened (every one of its messages) ---------- */
// prod: GET /api/waiting conversations[] (apps/web/src/server/waiting.ts): where, hidden, people, firstAt, lastAt, count, tokens, plan, and
// messages [{ id, at, authorId, name, avatar, content }] only where the site shows them (an open salon, or an admin; a private one never).
// The route sends at most PENDING_READ = 1500 pending messages (then `more`): a pile lists what came, the prototype has them all.
export const pEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* --- the text of a message (made up; prod: messages.content). A few long ones: they are what fills a packet --- */
const CHAT = {
  agent: ["ARCHIVE-9 tu peux me résumer ce qui s'est dit hier soir ?", "archi tu te souviens de ce que je t'avais dit sur mon stage ?", "tu peux me refaire la liste des films qu'on a notés", "attends je relance, il a pas compris la question", "ok ça marche, merci", "c'est quoi la différence entre un fragment et un dossier chez toi ?", "tu peux me faire un PDF des règles du vocal", "archi t'en penses quoi de la tier-list de Lou", "il répond plus vite qu'hier non ?", "tu peux reformuler en plus court stp", "non c'était mardi, pas lundi", "parfait, garde-le en tête pour la prochaine fois"],
  tech: ["quelqu'un a déjà eu docker qui bouffe tout le disque ?", "j'ai migré sur debian 13, zéro souci pour l'instant", "le tunnel a sauté cette nuit, il est revenu tout seul", "vous utilisez quoi comme terminal ?", "rust c'est bien mais le compilo me déteste", "chez moi ça marche", "tu as vidé le cache avant ?", "regarde les logs du service, pas ceux du conteneur", "j'ai mis à jour node et plus rien ne build", "c'est un problème de droits sur le volume je pense", "pnpm ou npm ? je relance pas le débat", "merci, c'était bien ça"],
  blabla: ["qui est chaud pour un vocal ce soir ?", "j'ai vu un chat sur le toit de la boulangerie", "mdr", "non mais attends", "vous avez vu le dernier épisode ?", "j'ai faim", "on se fait un resto samedi ?", "il pleut encore, incroyable", "trop bien", "je suis là dans 10 min", "c'est qui qui avait ramené le gâteau la dernière fois ?", "bonne nuit tout le monde"],
  cuisine: ["recette de la semaine : dahl de lentilles au lait de coco", "vous mettez de la crème dans la carbonara ?", "j'ai raté mon pain, il a pas levé", "le secret c'est le beurre noisette", "quelqu'un a une recette de gratin qui marche ?"],
  sport: ["séance jambes ce matin, je marche plus", "quelqu'un pour un five jeudi ?", "j'ai couru 10 km sans m'arrêter", "le match d'hier était fou", "je reprends la muscu lundi"],
  game: ["quelqu'un sur la nouvelle saison ce soir ?", "j'ai enfin fini le boss", "le patch a cassé mon build", "on lance une partie à 21 h ?", "il est à combien en promo ?"],
  wrapped: ["mon wrapped est une honte", "trois heures du même album, j'assume", "c'est quoi votre artiste numéro un ?", "partagez vos captures"],
  musique: ["vous écoutez quoi en ce moment ?", "le nouvel album est trop bien", "concert le mois prochain, qui vient ?"],
  any: ["quelqu'un a vu ça ?", "ah oui pas bête", "je regarde ça tout à l'heure", "merci !", "pareil", "bonne question", "je sais pas trop", "on en reparle demain"],
};
const CHAT_LONG = {
  agent: ["Bon je te colle tout le contexte d'un coup. J'ai un script qui récupère les messages d'un salon, il les découpe par conversation (15 minutes de silence entre deux), puis il envoie chaque conversation à un modèle pour en tirer des faits. Le problème c'est que les conversations longues dépassent la limite et le modèle coupe la fin. Tu ferais comment pour découper sans perdre le fil, sachant que certaines réponses arrivent une heure après le message auquel elles répondent ?", "Je reprends ce qu'on disait hier : le site affiche les fragments de chaque dossier, mais quand deux fragments disent presque la même chose on voit les deux. Je voudrais que tu les fusionnes toi-même au rangement du soir, en gardant le plus récent et la date du plus ancien. Et si tu hésites, tu me demandes au lieu de choisir au hasard.", "Liste des trucs à faire avant vendredi : refaire la page d'attente, vérifier que les heures sont bien en heure de Paris, enlever le vieux bouton du menu, relire les textes du direct, et prévenir tout le monde dans blabla. Tu peux me la garder et me la ressortir jeudi soir ?"],
  tech: ["Pour ceux que ça intéresse, voilà ce que j'ai fait pour le serveur : Debian 13 propre, Docker avec les volumes sur le second disque, un tunnel pour ne rien ouvrir sur la box, et une sauvegarde de la base chaque nuit sur un autre disque. Ça tourne depuis trois semaines sans que je touche à rien. Le seul souci c'est la mise à jour du noyau qui a redémarré la machine en pleine nuit.", "J'ai trouvé le problème : le conteneur démarrait avant que la base soit prête, donc la première requête échouait et le service s'arrêtait sans rien dire. J'ai ajouté une attente sur la santé de la base et une relance automatique, et maintenant ça passe à chaque fois."],
};
// never twice the same line in one conversation (cv: the 67-replies.js conversation it goes in, the salon's open one by default)
export function chatLine(b, who, r = Math.random, cv = b.talk) {
  const n = b.c?.name ?? "", key = Object.keys(CHAT).find((k) => k !== "any" && n.includes(k)) ?? (b.c?.cat === "AGENTS" ? "agent" : "any");
  const used = new Set((cv?.list ?? []).map((m) => m.text)), pool = CHAT_LONG[key] && r() < 0.16 ? CHAT_LONG[key] : CHAT[key];
  const left = [pool, CHAT[key], CHAT.any].map((l) => l.filter((t) => !used.has(t))).find((l) => l.length) ?? pool;
  return pick(left, r);
}
// ARCHIVE-9's answers (prod: the message it sent, content). Kind first, in « je »
const REPLIES = ["Oui {w}, je l'ai noté. Je te le ressors quand tu veux.", "Hier soir vous avez surtout parlé du tunnel et de la sortie de samedi. Je t'en fais un résumé plus long si tu veux.", "Je ne suis pas sûr d'avoir compris, {w} : tu parles du site ou du bot ?", "C'est fait. Dis-moi si quelque chose cloche.", "Je m'en souviens : tu l'avais dit dans tech la semaine dernière.", "Bien vu {w}, je me suis trompé. Je corrige.", "Je te le garde pour jeudi soir.", "Avec plaisir, {w}."];
export const replyLine = (who, r = Math.random) => pick(REPLIES, r).replace("{w}", who ?? "");

/* --- the rack: the conversations that have no table yet ---
   0 waiting: tables and rack are empty. 1 to 6: a table each. More: the six oldest, read first, keep the tables, the next ones take a pigeonhole
   each, in the same order, with the same three gauges. The rack fills the free piece of the east wall, from the hourglass to the barrel (4.2 m)
   and as high as a member can read it (3.5 m): 7 columns of 0.6 m (a sheet is 0.35 wide, the gauges 0.2) and 6 rows of 0.5. Past those 42 the
   last pigeonhole holds the rest and says how many. The plate on top gives the count and opens the whole list. */
const RACK = { x: 46.35, z: 1.5, y: 0.45, d: 0.6, cols: 7, rows: 6, w: 0.6, h: 0.5 };
const rackCell = (k) => [RACK.x, RACK.y + (RACK.rows - 1 - Math.floor(k / RACK.cols)) * RACK.h, RACK.z + (k % RACK.cols) * RACK.w];
export function rackSpot(k) { const [x, y, z] = rackCell(Math.min(k, RACK.n - 1)); return V(x + 0.1, y + 0.3, z + 0.25); }
// what each pigeonhole holds: one conversation, or (the last one, when there are too many) all the others
const rackHold = () => { const L = inRack(); return L.length <= RACK.n ? L.map((cv) => [cv]) : [...L.slice(0, RACK.n - 1).map((cv) => [cv]), L.slice(RACK.n - 1)]; };
const sumN = (l) => l.reduce((s, c) => s + c.n, 0);
export function drawRack(v) {
  rackHold().forEach((l, k) => {
    const [x, y, z] = rackCell(k), n = Math.min(26, sumN(l)); // the same 26 sheets as on a table, thinner: a full pigeonhole
    figHole(v, x, y, z, n, k);
  });
}
export function rackGauges(v, left) {
  rackHold().forEach((l, k) => {
    if (l.length > 1) return; const [cv] = l, [x, y, z] = rackCell(k), H = RACK.h - 0.12;
    [Math.min(1, cv.tokens / PACKET_TOKENS), cv.quiet(), left].forEach((f, i) => { const zz = z + 0.39 + i * 0.065, fh = Math.max(0.02, Math.min(1, f) * H); v.box(x + 0.08, y + 0.01, zz, 0.05, fh, 0.05, GAUGE[i], true); if (fh < H) v.box(x + 0.08, y + 0.01 + fh, zz, 0.05, H - fh, 0.05, "#16161c"); for (const q of [0.25, 0.5, 0.75]) if (Math.abs(q * H - fh) > 0.01) v.box(x + 0.074, y + 0.01 + q * H - 0.004, zz + (q === 0.5 ? 0.01 : 0.025), 0.006, 0.008, q === 0.5 ? 0.04 : 0.025, q * H < fh ? "#1f2a2a" : "#b9b9c4", true, 2); });
  });
}

/* --- a pile opened: every message, oldest first, a page at a time ---
   A page is what fits on the screen (measured: rows are added until the card would pass 86 % of the window), so nothing scrolls inside the card and
   no text is cut. The newest page first, like the site (which shows the last 5, then the rest). Each line follows its message (67-replies.js restOf). */
const PILE_KIND = { done: ["FINIE", "#1f6a45"], open: ["EN COURS", "#7a5400"], full: ["UN PAQUET PLEIN", "#8a4a1e"] };
const pileKind = (cv) => (cv.quiet() >= 1 ? "done" : cv.tokens >= PACKET_TOKENS ? "full" : "open");
const pileWho = (m) => (m.bot ? "ARCHIVE-9" : m.who);
const pilePeople = (cv) => [...new Set(cv.msgs.map(pileWho))];
export function pileFace(m) { const u = m.bot ? portrait(9) : looks(m.who)?.url; return u ? `<img class="fc" src="${u}" alt="">` : `<i class="fc">${pEsc(pileWho(m)[0] ?? "?")}</i>`; }
// one card, paged by measure: head, then rows [start, end) of n; `again(end, ends)` opens another page (ends: the pages after it, for « d'après »)
function pagedVeil({ head, n, noun, row, click, end, ends, again, back }) {
  showVeil(`${back ? `<button class="back">${back[0]}</button>` : ""}${head}<div class="meta pg"><span>${noun} 0000 à 0000 sur 0000</span></div><div class="pl"></div><div class="nav"><button data-k="old">‹ D'avant</button><button data-k="new">D'après ›</button></div>`, (el) => {
    const card = el.querySelector(".card"), list = el.querySelector(".pl"), nav = el.querySelector(".nav"); card.classList.add("fit");
    if (back) el.querySelector(".back").onclick = back[1];
    let start = end;
    while (start > 0) { list.insertAdjacentHTML("afterbegin", row(start - 1)); if (card.scrollHeight > card.clientHeight + 1 && start < end) { list.firstElementChild.remove(); break; } start--; }
    if (start === 0 && end === n) { nav.remove(); el.querySelector(".pg").remove(); }
    else {
      el.querySelector(".pg span").textContent = `${noun} ${fr(start + 1)} à ${fr(end)} sur ${fr(n)}`;
      const [old, nw] = nav.querySelectorAll("button"); old.style.visibility = start > 0 ? "" : "hidden"; nw.style.visibility = end < n ? "" : "hidden";
      old.onclick = () => again(start, [...ends, end]); nw.onclick = () => again(ends.at(-1), ends.slice(0, -1));
    }
    list.querySelectorAll("[data-i]").forEach((x) => (x.onclick = () => click(+x.dataset.i)));
  });
}
export function pileCard(cv, end = cv.msgs.length, ends = [], back = null) {
  const [chip, col] = PILE_KIND[pileKind(cv)], live = waiting.convs.has(cv.id), left = pass.step ? "en cours" : "dans " + mmss(pass.next - simT);
  const head = `<span class="dr" style="background:${live ? col : "#33333b"}">${live ? chip : "ANALYSÉE"}</span><h2>${cv.hidden ? "Un salon privé" : pEsc(short(cv.where))}</h2>`
    + (cv.hidden ? "" : `<div class="meta"><span>${pilePeople(cv).map(pEsc).join(", ")}</span></div>`)
    + `<div class="meta"><span>${msgs(cv.n)}</span><span>${fr(cv.tokens)} / ${fr(PACKET_TOKENS)} tokens</span><span>${cv.firstAt === cv.lastAt ? `à ${talkHm(cv.firstAt)}` : `de ${talkHm(cv.firstAt)} à ${talkHm(cv.lastAt)}`}</span></div>`
    + (live ? `<div class="meta"><span>silence ${Math.round(cv.quiet() * 15)} / 15 min</span><span>passe ${left}</span></div>` : "");
  if (cv.hidden) return showVeil(`${back ? `<button class="back">${back[0]}</button>` : ""}${head}<p class="hid">${msgs(cv.n)} : je n'en montre que le nombre.</p>`, (el) => back && (el.querySelector(".back").onclick = back[1]));
  const L = cv.msgs;
  pagedVeil({ head, n: L.length, noun: "messages", end, ends, back,
    row: (i) => { const m = L[i]; return `<button class="row pm" data-i="${i}"><time>${talkHm(m.at)}</time>${pileFace(m)}<span class="w"><b>${pEsc(pileWho(m))}</b>${m.text ? pEsc(m.text) : "(sans texte)"}</span><i class="go">Suivre</i></button>`; },
    click: (i) => { closeCard(); snd("metalClick", null, 0.4); const o = restOf(L[i]); follow(o); setCap(o.userData.cap?.() ?? ""); },
    again: (e, es) => pileCard(cv, e, es, back) });
}
// the rack's plate: the list of what it holds, each one opens its pile
function overCard(list, end = list.length, ends = []) {
  const all = list.reduce((s, c) => s + c.n, 0), me = () => overCard(list, end, ends);
  pagedVeil({ head: `<h2>${list.length} conversation${list.length > 1 ? "s" : ""} au casier</h2><div class="meta"><span>${msgs(all)}</span><span>${fr(list.reduce((s, c) => s + c.tokens, 0))} tokens</span></div>`, n: list.length, noun: "conversations", end, ends,
    row: (i) => { const c = list[i]; return `<button class="row" data-i="${i}"><b>${c.hidden ? "Un salon privé" : pEsc(short(c.where))}</b> · ${msgs(c.n)} · ${fr(c.tokens)} tokens<small>${c.firstAt === c.lastAt ? `à ${talkHm(c.firstAt)}` : `de ${talkHm(c.firstAt)} à ${talkHm(c.lastAt)}`}${c.hidden ? "" : " · " + pilePeople(c).map(pEsc).join(", ")}</small></button>`; },
    click: (i) => pileCard(list[i], undefined, [], ["Le casier", me]),
    again: (e, es) => overCard(list, e, es) });
}

export function init() {
RACK.n = RACK.cols * RACK.rows; RACK.W = RACK.cols * RACK.w; RACK.H = RACK.rows * RACK.h;
{
  const { x, z, y, d, W, H, cols, rows, w, h } = RACK, v = new Vox(), wood = "#5a3a1e", dark = "#3a2a18";
  v.box(x + d - 0.06, y, z, 0.06, H, W, dark).box(x, F, z - 0.08, d, y + H - F + 0.08, 0.08, wood).box(x, F, z + W, d, y + H - F + 0.08, 0.08, wood);
  for (let r = 0; r <= rows; r++) v.box(x, y + r * h - 0.04, z, d - 0.06, 0.05, W, r === rows ? wood : "#6b4527");
  for (let c = 1; c < cols; c++) v.box(x + 0.04, y, z + c * w - 0.02, d - 0.1, H, 0.04, "#6b4527");
  v.box(x + 0.06, y + H + 0.06, z + W / 2 - 0.8, 0.08, 0.3, 1.6, "#d9b84a"); add(v.build()); solid(x, 0, z - 0.08, d, y + H, W + 0.16);
}
waiting.rack = station(waiting, "Le casier des conversations", V(41, 3.4, 3.6), V(46.6, 2, 3.6), { mark: V(46.4, 4.5, 3.6), on: () => inRack().length > 0, line: "",
  // seen whole, its two uprights and its plate too, from the lowest board up (under it the tables of the room stand before its feet)
  clear: () => [RACK.x, RACK.y - 0.04, RACK.z - 0.08, RACK.x + RACK.d, RACK.y + RACK.H + 0.36, RACK.z + RACK.W + 0.08] });
hot(waiting.rack, RACK.x + 0.02, RACK.y + RACK.H + 0.04, RACK.z + RACK.W / 2 - 0.84, 0.14, 0.34, 1.68, { verb: "Voir la liste", click: () => overCard(inRack()), tip: () => { const l = inRack(); return fiche(`${l.length} conversation${l.length > 1 ? "s" : ""} au casier`, msgsFig(sumN(l)), ["tokens", fr(l.reduce((s, c) => s + c.tokens, 0))]); } });
hot(waiting.rack, RACK.x, RACK.y, RACK.z, RACK.d, RACK.H, RACK.W, { quiet: true, tip: () => fiche("Les cases"),
  verb: (h) => (h.part?.hold.length > 1 ? "Voir la liste" : "Lire ses messages"), click: (h) => { const l = h.part?.hold; if (l) { if (l.length > 1) overCard(l); else pileCard(l[0]); } },
  parts: () => rackHold().map((hold, k) => { const [x, y, z] = rackCell(k), [cv] = hold; return { hold, box: [x - 0.02, y, z + 0.02, 0.5, RACK.h - 0.05, RACK.w - 0.04], tip: () => (hold.length > 1 ? fiche(`${hold.length} conversations de plus`, msgsFig(sumN(hold))) : fiche(cv.where, [...msgsFig(cv.n, " depuis"), talkHm(cv.firstAt)], { g: ["Poids", `${Math.round(Math.min(1, cv.tokens / PACKET_TOKENS) * 100)} % d'un paquet`, Math.min(1, cv.tokens / PACKET_TOKENS), GAUGE[0]] }, { g: ["Calme", cv.quiet() >= 1 ? "oui, plus personne n'écrit" : "pas encore, on y parle", cv.quiet(), GAUGE[1]] }, { g: ["Passe", pass.step ? "en cours" : "dans " + mmss(pass.next - simT), pass.step ? 1 : 1 - Math.max(0, pass.next - simT) / PASS_EVERY, GAUGE[2]] })) }; }) });
// the count on its plate, read from anywhere in the room
waiting.rackLb = label("", V(RACK.x - 0.05, RACK.y + RACK.H + 0.12, RACK.z + RACK.W / 2), "", () => S.room === waiting && (!S.st || S.st === waiting.rack) && inRack().length > 0, 40);

/* --- the piles at load: the conversation still open in each salon (67-replies.js), the one that just ended in tech, a private one ---
   Prototype time: the gauge of calm counts 60 s for the 15 min of silence (55-flows.js quiet), so a message n ms old is n / 15000 s of calm. */
{
  const now = Date.now(), ago = (min) => now - min * 60000, mode = hv("attente"), calm = (at) => (now - at) / 15000;
  // a 67-replies.js conversation that is not the salon's open one (it ended earlier): same message shape, also in MSGS
  const pastTalk = (b, rows, r) => { const cv = { b, list: [] }; for (const [who, at, text] of rows) { const prev = cv.list.slice(-5).filter((m) => m.who !== who); const m = { who, bot: false, at, b, reply: prev.length && r() < 0.25 ? pick(prev, r) : null, kids: [], o: null, seed: true, cv, text: text ?? chatLine(b, who, r, cv) }; if (m.reply) m.reply.kids.push(m); cv.list.push(m); MSGS.push(m); } return cv; };
  // in AGENTS it answers about half of what is said to it, within the minute
  const answers = (cv, r) => { if (cv.b.c?.cat !== "AGENTS") return; for (const m of [...cv.list]) { if (m.bot || r() > 0.5) continue; const at = Math.min(now - 5000, m.at + 20000 + r() * 50000), a = { who: "ARCHIVE-9", bot: true, at, b: cv.b, reply: m, kids: [], o: null, seed: true, cv, text: replyLine(m.who, r) }; m.dec = "replied"; m.kids.push(a); cv.list.push(a); MSGS.push(a); } cv.list.sort((x, y) => x.at - y.at); };
  const fill = (cv, list) => { for (const m of list) { cv.msgs.push(m); cv.tokens += msgTokens(m.text); } cv.n = cv.msgs.length; cv.firstAt = list[0].at; cv.lastAt = list.at(-1).at; cv.last = simT - calm(cv.lastAt); };
  const seed = (b, talk) => { const cv = pileFor(b, talk.list[0]); fill(cv, talk.list); return cv; };
  if (mode !== "vide") {
    for (const b of salons()) { if (!b.talk) continue; const r = rng(hash(b.c.name) + 7); for (const m of b.talk.list) m.text ??= chatLine(b, m.who, r); answers(b.talk, r); seed(b, b.talk); }
    // tech: Bastien's last message is 21 min old (CH), more than 15 min before the open conversation: his conversation is finished
    const tech = salons().find((b) => b.c.name.includes("tech")), r = rng(5);
    if (tech) { const who = ["Bastien", "Théo", "Yanis"], rows = Array.from({ length: 12 }, (_, i) => [i === 11 ? "Bastien" : pick(who, r), ago(50 - i * 2.6)]); seed(tech, pastTalk(tech, rows, r)); }
    // a private salon: only how many messages and how heavy (tokens of text never shown)
    const pb = buildings.find((x) => x.kind === "private");
    if (pb) { const cv = newPile("salon privé", pb, true, ago(26)); cv.n = 14; for (let i = 0; i < cv.n; i++) cv.tokens += 40 + Math.floor(r() * 90); cv.lastAt = ago(3); cv.last = simT - calm(cv.lastAt); pb.ptalk = { at: cv.lastAt, id: cv.id }; }
  }
  // #attente=plein: more conversations than tables (the rack takes the others) and one that weighs a full packet
  if (mode === "plein") {
    const r = rng(11), sal = (k) => salons().find((b) => b.c.name.includes(k));
    // agent-3 has no open conversation (only a bot wrote there): a long one still going, past a packet
    const a3 = sal("agent-3"); if (a3) { const rows = Array.from({ length: 64 }, (_, i) => [pick(["Malik", "Nico"], r), ago(40 - i * 0.6), i % 2 ? pick(CHAT_LONG.agent, r) : null]); const cv = pastTalk(a3, rows, r); answers(cv, r); a3.talk = cv; seed(a3, cv); }
    for (const [k, people] of [["cuisine", ["Inès", "Zoé"]], ["sport", ["Sacha", "Tom"]], ["media", ["Camille", "Jade"]], ["finance", ["Malik", "Nico"]], ["vacance", ["Zoé", "Lou"]]]) {
      const b = sal(k); if (!b) continue; const start = 45 + r() * 12, n = 3 + Math.floor(r() * 9);
      seed(b, pastTalk(b, Array.from({ length: n }, (_, i) => [pick(people, r), ago(start - i * 1.5)]), r));
    }
  }
  // #attente=N: exactly N conversations at load (0, 3, 6, 12, 40…)
  if (/^\d+$/.test(mode ?? "")) {
    const r = rng(23), all = salons(), who = MEMBERS.filter((m) => !m.bot).map((m) => m.name);
    for (const cv of waitOrder().slice(+mode)) waiting.convs.delete(cv.id);
    for (let i = 0; waiting.convs.size < +mode; i++) { const b = all[i % all.length], n = 1 + Math.floor(r() ** 2 * 30), start = 4 + r() * 54, two = [pick(who, r), pick(who, r)]; seed(b, pastTalk(b, Array.from({ length: n }, (_, k) => [pick(two, r), ago(Math.max(0.2, start - k * 0.8))]), r)); }
  }
  drawTables();
}
// test hook (#pile=K[&sim=S]): after S s (or 0.5 s), open the pile of the K-th conversation (0-5 on the tables, then in the rack), or the rack's list
// (pile=casier); <body data-pile> = the tables, the rack, then what the card shows and its height
if (hv("pile")) after((+hv("sim") || 0.5) - 0.1, () => {
  const k = hv("pile"), L = waitOrder(), say = (x) => (x ? `${short(x.where)}:${x.n}:${x.tokens}:${pileKind(x)}` : "-");
  document.body.dataset.pile = `${SLOTS_W.map((_, i) => say(atTable(i))).join(" | ")} || casier ${inRack().length} en ${rackHold().length} cases`;
  if (k === "casier") { if (!inRack().length) return; overCard(inRack()); } else if (L[+k]) pileCard(L[+k]); else return;
  const c = $("#veil .card"); document.body.dataset.pile += ` || rows ${c.querySelectorAll("[data-i]").length} ${c.querySelector(".pg")?.textContent ?? "all"} card ${c.offsetHeight}/${innerHeight} sh ${c.scrollHeight} ch ${c.clientHeight} scroll ${c.scrollHeight > c.clientHeight + 1 ? "OVER" : "ok"}`;
});
}
