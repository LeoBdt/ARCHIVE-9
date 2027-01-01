import { DEVTOOLS, hash, pick, rng } from "../engine/boot.js";
import { BOTS, CH, CHAINS, DOSSIERS, DRAWER_KEYS, DRAWERS, NAMES, TASKS } from "../data/server-data.js";
import { S, hv, simT } from "../engine/three-setup.js";
import { LIVE, houseOf, nameOf, tell } from "../data/live.js";
import { salons } from "../data/flows.js";
import { CONV_GAP_MS } from "../data/replies.js";
import { PACKET_TOKENS, pass } from "../world/castle.js";
import { after } from "../actors/people.js";
import { MEMBERS, memberOf } from "../actors/member-looks.js";
import { strollersOf } from "../actors/villagers.js";
import { deployAuto } from "../world/deployment.js";
import { WHY_MERGED, WHY_REMOVED } from "../../dev/graves.ts";
import { REASONS, SAID, dayDecision, dayFragment, dayPacket, dayReflection, daySummary, dayTidy, dayTool, dayVoice, madeUpJournal } from "./made-up-day.js";

/* ---------- the life of a made-up server (development only): the design's own draws, told as the site tells the real one ---------- */
// It sends the events of packages/game-protocol/src/live.ts and gives the waiting room of GET /api/jeu/attente, so the world shows them by the
// very same way. A pass every 75 s stands for the bot's five minutes, a minute of calm for fifteen of silence.
// hashes: attente=vide | plein | N (the conversations at load)

/* --- what people write --- */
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
const REPLIES = ["Oui {w}, je l'ai noté. Je te le ressors quand tu veux.", "Hier soir vous avez surtout parlé du tunnel et de la sortie de samedi. Je t'en fais un résumé plus long si tu veux.", "Je ne suis pas sûr d'avoir compris, {w} : tu parles du site ou du bot ?", "C'est fait. Dis-moi si quelque chose cloche.", "Je m'en souviens : tu l'avais dit dans tech la semaine dernière.", "Bien vu {w}, je me suis trompé. Je corrige.", "Je te le garde pour jeudi soir.", "Avec plaisir, {w}."];
const line = (c, used, r) => {
  const n = c.name, key = Object.keys(CHAT).find((k) => k !== "any" && n.includes(k)) ?? (c.cat === "AGENTS" ? "agent" : "any");
  const seen = new Set(used.map((m) => m.text)), pool = CHAT_LONG[key] && r() < 0.16 ? CHAT_LONG[key] : CHAT[key];
  return pick([pool, CHAT[key], CHAT.any].map((l) => l.filter((t) => !seen.has(t))).find((l) => l.length) ?? pool, r);
};
const answer = (who, r) => pick(REPLIES, r).replace("{w}", who ?? "");
const weigh = (text) => Math.ceil((Math.min(text.length, 600) + 70) / 3);

const EVERY = 75, HUT = "d" + "0".repeat(16), SHUT = "p" + "0".repeat(16), HUT_OF = (name) => "d" + idOf(name).slice(-16), FIRST_ID = 900000000000000000n;
const iso = (at = Date.now()) => new Date(at).toISOString(), idOf = (name) => { for (const [id, n] of NAMES) if (n === name) return id; return null; };
let ids = 0n; const newId = () => String(FIRST_ID + ids++), newCode = () => "p" + (ids++).toString(16).padStart(16, "0");
// Over plain http (another machine of the house) the browser has no randomUUID.
const uuid = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (Math.random() * 16) >> (+c / 4)).toString(16));
const newRef = () => Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRTUVWXYZ2346789"[Math.floor(Math.random() * 29)]).join("");

/* --- the conversations that wait: { id, room, list: [{ id, who, at, reply, text }], n, tokens, idle: since when nobody wrote (game clock) } --- */
const TALKS = [];
const open = (room, at) => TALKS.findLast((t) => t.room === room && at - t.lastAt <= CONV_GAP_MS);
function put(room, m, talk = open(room, m.at)) {
  const t = talk ?? { id: `${room}-${m.id}`, room, list: [], n: 0, tokens: 0, firstAt: m.at }; if (!TALKS.includes(t)) TALKS.push(t);
  if (m.text !== undefined) { t.list.push(m); t.list.sort((a, b) => a.at - b.at); } t.n++; t.tokens += m.text === undefined ? 40 + Math.floor(Math.random() * 90) : weigh(m.text);
  t.firstAt = Math.min(t.firstAt, m.at); t.lastAt = Math.max(t.lastAt ?? 0, m.at); t.idle = simT; return t;
}
const waitingNow = () => ({
  at: Date.now(), pass: passNow(),
  conversations: [...TALKS].sort((a, b) => a.firstAt - b.firstAt).map((t) => ({ id: t.id, room: t.room, firstAt: t.firstAt, lastAt: t.lastAt, count: t.n, tokens: t.tokens, messages: t.list.map((m) => ({ id: m.id, at: m.at, memberId: idOf(m.who), name: m.who, self: m.who === "ARCHIVE-9", replyTo: m.reply?.id ?? null, text: m.text })) })),
});
// what was said before you came: the last minutes of who is « here », and the last hour's count, spread over the time it covers
function before() {
  const now = Date.now(), ago = (min) => now - min * 60000, mode = hv("attente");
  const row = (who, at, reply, text) => ({ id: newId(), who, at, reply, text });
  const seed = (c, list, past = false) => { for (const m of list) if (m.who !== "ARCHIVE-9") { const a = list.find((x) => x.reply === m && x.who === "ARCHIVE-9"); SAID.push({ room: c.id, past, id: m.id, who: m.who, at: m.at, dec: a ? "replied" : undefined, text: m.text, sent: a?.text }); } list.sort((x, y) => x.at - y.at); const t = { id: `${c.id}-${list[0].id}`, room: c.id, list, n: list.length, tokens: list.reduce((s, m) => s + weigh(m.text), 0), firstAt: list[0].at, lastAt: list.at(-1).at }; t.idle = simT - (now - t.lastAt) / 15000; TALKS.push(t); };
  // in AGENTS it answers about half of what is said to it, within the minute
  const answers = (c, list, r) => { if (c.cat !== "AGENTS") return list; for (const m of [...list]) { if (r() > 0.5) continue; const at = Math.min(now - 5000, m.at + 20000 + r() * 50000); list.push(row("ARCHIVE-9", at, m, answer(m.who, r))); } return list; };
  const past = (c, rows, r) => { const list = []; for (const [who, at, text] of rows) { const prev = list.slice(-5).filter((m) => m.who !== who), reply = prev.length && r() < 0.25 ? pick(prev, r) : null; list.push(row(who, at, reply, text ?? line(c, list, r))); } return list; };
  if (mode === "vide") return;
  for (const c of CH) {
    const byAge = Object.entries(c.ago).filter(([n]) => !BOTS.has(n)).sort((x, y) => x[1] - y[1]), in_ = [];
    for (const [n, a] of byAge) { if ((in_.length ? a - in_.at(-1)[1] : a) > CONV_GAP_MS / 60000) break; in_.push([n, a]); }
    if (!in_.length) continue;
    const span = in_.at(-1)[1], r = rng(hash(c.name)), n = Math.max(in_.length, Math.round((c.hp * (span + 1)) / 60));
    // each one's last message at its age, the others before it (never after their author's last one)
    const times = [...in_.map(([w, a]) => [w, now - a * 60000]), ...Array.from({ length: n - in_.length }, () => { const [w, a] = pick(in_, r); return [w, now - (a + r() * (span - a)) * 60000]; })].sort((x, y) => x[1] - y[1]);
    const list = []; for (const [who, at] of times) { const prev = list.slice(-5).filter((m) => m.who !== who); list.push(row(who, at, prev.length && r() < 0.25 ? pick(prev, r) : null)); }
    const r2 = rng(hash(c.name) + 7); for (const m of list) m.text = line(c, list, r2); seed(c, answers(c, list, r2));
  }
  // tech: Bastien's last message is 21 min old, more than 15 min before the open conversation: his conversation is finished
  const find = (k) => CH.find((c) => c.name.includes(k)), tech = find("tech"), r5 = rng(5);
  if (tech) { const who = ["Bastien", "Théo", "Yanis"], rows = Array.from({ length: 12 }, (_, i) => [i === 11 ? "Bastien" : pick(who, r5), ago(50 - i * 2.6)]); seed(tech, past(tech, rows, r5), true); }
  // a private salon: only how many messages and how heavy
  if (CH.length) { const t = { id: `${SHUT}-${newCode()}`, room: SHUT, list: [], n: 14, tokens: 0, firstAt: ago(26), lastAt: ago(3), idle: simT - 12 }; for (let i = 0; i < t.n; i++) t.tokens += 40 + Math.floor(r5() * 90); TALKS.push(t); }
  // plein: more conversations than tables (the rack takes the others) and one that weighs a full packet
  if (mode === "plein") {
    const r = rng(11), a3 = find("agent-3");
    if (a3) seed(a3, answers(a3, past(a3, Array.from({ length: 64 }, (_, i) => [pick(["Malik", "Nico"], r), ago(40 - i * 0.6), i % 2 ? pick(CHAT_LONG.agent, r) : null]), r), r));
    for (const [k, people] of [["cuisine", ["Inès", "Zoé"]], ["sport", ["Sacha", "Tom"]], ["media", ["Camille", "Jade"]], ["finance", ["Malik", "Nico"]], ["vacance", ["Zoé", "Lou"]]]) {
      const c = find(k); if (!c) continue; const start = 45 + r() * 12, n = 3 + Math.floor(r() * 9); seed(c, past(c, Array.from({ length: n }, (_, i) => [pick(people, r), ago(start - i * 1.5)]), r));
    }
  }
  // N: exactly N conversations (0, 3, 6, 12, 40…)
  if (/^\d+$/.test(mode ?? "") && CH.length) {
    const r = rng(23), who = [...NAMES.values()].filter((n) => !BOTS.has(n)); TALKS.sort((a, b) => a.firstAt - b.firstAt).splice(+mode);
    for (let i = 0; TALKS.length < +mode; i++) { const c = CH[i % CH.length], n = 1 + Math.floor(r() ** 2 * 30), start = 4 + r() * 54, two = [pick(who, r), pick(who, r)]; seed(c, past(c, Array.from({ length: n }, (_, k) => [pick(two, r), ago(Math.max(0.2, start - k * 0.8))]), r)); }
  }
}

/* --- a call: which link of the chain answers. A link in pause or past the day's cap is skipped; now and then one fails and the next answers --- */
function call(task, cost) {
  const links = CHAINS[task] ?? [], t = TASKS.find((x) => x.id === task), capped = t?.cap && t.spent >= t.cap, free = (l) => l.id.startsWith("gateway:") || l.id.endsWith("openrouter/free");
  let i = capped ? Math.max(0, links.findIndex(free)) : 0, fallback = i > 0 ? "budget" : null; if (links[i + 1] && Math.random() < 0.05) { i++; fallback = "error"; }
  const link = links[i]?.id ?? "openrouter:made/up", viaPass = link.startsWith("gateway:"), c = { link, fallback, costUsd: viaPass ? 0 : cost, passUsd: viaPass ? cost / 10 : null };
  tell([{ kind: "call", at: iso(), task, ...c }]); return c;
}

/* --- someone writes, and what the bot decides about it --- */
// who can write in a salon right now: those at its table, and those who left it a moment ago
const writersOf = (b) => [...(b.guests ?? []), ...strollersOf(b)].filter((n) => (S.bots || !BOTS.has(n)) && !memberOf.get(n)?.playing);
function write() {
  // weighted by the last hour of each salon (people, plus bots if shown); sometimes in DM, which you may read or not
  if (Math.random() < 0.04) { const who = pick(MEMBERS.filter((x) => !x.bot))?.name; if (who) { const m = { id: newId(), who, at: Date.now(), reply: null, text: pick(CHAT.any) }, room = HUT_OF(who); put(room, m); tell([{ kind: "message", id: m.id, at: iso(m.at), room, memberId: idOf(who), name: null, replyTo: null }]); return void after(2, () => decide(m, room, null)); } }
  if (Math.random() < 0.04) { const id = newCode(), at = Date.now(); put(HUT, { id, at }); tell([{ kind: "message", id, at: iso(at), room: HUT, memberId: null, name: null, replyTo: null }]); return void after(2, () => decide({ id, at }, HUT, null)); }
  const list = salons().map((x) => [x, writersOf(x).length ? x.c.hp + (S.bots ? x.c.hb : 0) : 0]).filter(([, w]) => w > 0); let r = Math.random() * list.reduce((s, [, w]) => s + w, 0), b = null; for (const [x, w] of list) if ((r -= w) <= 0) { b = x; break; }
  const who = b && pick(writersOf(b)); if (!who) return;
  const c = b.c, at = Date.now(), t = open(c.id, at), recent = t ? t.list.slice(-6).filter((m) => m.who !== who) : [], a9 = recent.findLast((m) => m.who === "ARCHIVE-9" && m.reply?.who === who);
  const m = { id: newId(), who, at, reply: a9 && Math.random() < 0.6 ? a9 : recent.length && Math.random() < 0.3 ? pick(recent) : null, text: line(c, t?.list ?? [], Math.random) };
  put(c.id, m); tell([{ kind: "message", id: m.id, at: iso(at), room: c.id, memberId: idOf(who), name: who, replyTo: m.reply?.id ?? null }]); after(2 + Math.random() * 2, () => decide(m, c.id, c));
}
function decide(m, room, c) {
  const seen = !!c || !!m.who, r = Math.random(), toMe = m.reply?.who === "ARCHIVE-9";
  // a Discord reply to one of its own messages is spoken to it
  const outcome = toMe ? "replied" : c?.cat === "AGENTS" ? (r < 0.45 ? "replied" : r < 0.55 ? "silent" : r < 0.95 ? "ignored" : "reacted") : r < 0.8 ? "ignored" : r < 0.88 ? "silent" : r < 0.95 ? "replied" : "reacted";
  const tri = call("triage", 0.00004 + Math.random() * 0.00004); let reply = null;
  if (outcome === "replied") { const id = newId(); reply = { id: seen ? id : null, ...call("reply", 0.0015 + Math.random() * 0.002) }; reply.text = seen ? answer(m.who, Math.random) : undefined; put(room, { id, who: "ARCHIVE-9", at: Date.now(), reply: m, text: reply.text }); }
  const reason = toMe ? "réponse à son message" : pick(REASONS[outcome]), { text: sent, ...told } = reply ?? {};
  tell([{ kind: "decision", message: m.id, at: iso(), room, memberId: seen ? idOf(m.who) : null, outcome, reason: seen ? reason : null, reply: reply && (seen ? told : { ...told, link: null, fallback: null }) }]);
  dayDecision(houseOf(room), m, outcome, reason, tri, reply, sent);
}

/* --- the pass: six steps, the analysis in packets --- */
const PASS = { step: null, done: [], packet: null, reading: [], n: 0, next: 25 };
const passNow = () => ({ kind: "pass", next: iso(Date.now() + (PASS.next - simT) * 1000), tickMs: EVERY * 1000, step: PASS.step, done: PASS.done, packet: PASS.packet, reading: PASS.reading });
const said = () => tell([passNow()]);
// it takes fragments from the shelves and files them in seven drawers: a server with less has no pass
const holds = () => DRAWERS.length >= 7 && DOSSIERS.filter((d) => d.items.length > 3).length > 3;
function run() {
  PASS.n++; PASS.done = []; const evening = PASS.n % 2 === 0;
  const steps = [["purge", 2, true], ["vecteurs", 3, true], ["résumés", 3, Math.random() < 0.6], ["analyse", 0, true], ["réflexion", 4, evening], ["rangement", 0, evening]];
  const next = () => {
    const s = steps.shift(); if (!s) { PASS.step = null; PASS.next = simT + EVERY; return said(); }
    const [step, dur, work] = s, end = (worked = work) => { PASS.done.push({ step, worked }); next(); }; PASS.step = step; said();
    if (step === "analyse") return analyse(end);
    if (work && step === "vecteurs") call("embedding", 0.0002);
    if (work && step === "résumés") { const d = pick(DOSSIERS.slice(1)); tell([{ kind: "summary", at: iso(), memberId: d.id }]); daySummary(d.name); }
    if (work && step === "réflexion") reflect();
    if (work && step === "rangement") return tidy(end);
    after(work ? dur : 0.8, () => end());
  };
  next();
}
function analyse(end) {
  const taken = [...TALKS].sort((a, b) => a.firstAt - b.firstAt).filter((t) => simT - t.idle >= 60 || t.tokens >= PACKET_TOKENS); if (!taken.length) return after(0.8, () => end(false));
  const of = Math.min(3, Math.max(1, Math.ceil(taken.reduce((s, t) => s + t.tokens, 0) / PACKET_TOKENS))); let p = 0, led = null;
  const packet = () => {
    if (p >= of) { PASS.packet = null; PASS.reading = []; return end(true); }
    const mine = taken.filter((_, j) => j % of === p); PASS.packet = { index: ++p, of }; PASS.reading = mine.map((t) => ({ room: t.room, from: iso(t.firstAt), to: iso(t.lastAt) })); said(); led = dayPacket(led, mine.reduce((k, t) => k + t.n, 0), call("analysis", 0.004 + Math.random() * 0.006));
    after(7, () => {
      const kept = mine.flatMap((t) => Array.from({ length: Math.max(1, Math.round(t.n / 10)) }, () => ({ kind: "fragment", at: iso(), ref: newRef(), memberId: (Math.random() < 0.3 ? DOSSIERS[0] : pick(DOSSIERS.slice(1))).id, drawer: DRAWER_KEYS[Math.floor(Math.random() * 7)], room: /^[pd]/.test(t.room) ? null : t.room })));
      tell(kept); for (const f of kept) dayFragment(led, f.ref, DOSSIERS.find((d) => d.id === f.memberId).name, DRAWERS[DRAWER_KEYS.indexOf(f.drawer)][0]);
      for (const t of mine) TALKS.splice(TALKS.indexOf(t), 1); after(1.5, packet);
    });
  };
  packet();
}
function tidy(end) {
  const ops = ["move", "merge", "delete"], one = () => {
    const op = ops.shift(); if (!op) return end();
    const ds = pick(DOSSIERS.filter((d) => d.items.length > 3)), dr = ds.items.at(-1), to = op === "move" ? (dr + 1 + Math.floor(Math.random() * 6)) % 7 : null, ref = newRef(); const grave = op === "move" ? null : { id: uuid(), op, status: "done", run: "nightly", at: iso(), ref, memberId: ds.id, drawer: DRAWER_KEYS[dr], reason: pick(op === "merge" ? WHY_MERGED : WHY_REMOVED), merged: op === "merge" ? [newRef()] : [] };
    tell([{ kind: "tidy", at: iso(), op, memberId: ds.id, drawer: DRAWER_KEYS[dr], to: to === null ? null : DRAWER_KEYS[to], ref, grave }]); after(6, one);
    dayTidy(ds.name, op === "move" ? `#${ref} déplacé de ${DRAWERS[dr][0]} vers ${DRAWERS[to][0]}` : op === "merge" ? `#${grave.merged[0]} fusionné dans #${ref}` : `#${ref} retiré`);
  }; one();
}

/* --- a reflection is a new snapshot: another mood, another line, one more version --- */
const LINES = [["content", "neutral"], ["fatigué", "tired"], ["amusé", "amused"], ["curieux", "curious"]], STATUS = ["Je range les dossiers de Nico et Lou, ils se ressemblent trop.", "Je compte les messages : record pas battu, mais pas loin.", "J'attends que #tech se calme pour lire leur débat sur les alims.", "Je relis la soirée de #blabla, il y a du lourd sur le sondage du vocal."];
let world, turn = 0;
function reflect() {
  const paid = call("reflection", 0.004); const [mood, moodIcon] = LINES[turn % 4], top = world.mind.versions[0], evening = new Date().getHours() >= 17;
  world = { ...world, bot: { ...world.bot, mood, moodIcon, status: STATUS[turn++ % 4] }, mind: { ...world.mind, versions: [{ version: (top?.version ?? 0) + 1, label: (top?.label ?? 0) + 0.5, source: top ? (evening ? "reflection" : "midday") : "initial", at: iso(), icon: moodIcon, page: true, changes: top ? { resolutions: 0, added: 1, removed: 0 } : null }, ...world.mind.versions].slice(0, 30) } };
  tell([{ kind: "world", at: iso() }]); after(1, () => dayReflection(paid));
}

// someone comes into the first voice channel, or leaves it
function inVoice(memberId, there) {
  world = { ...world, voice: { ...world.voice, channels: world.voice.channels.map((c, i) => (i ? c : { ...c, members: [...c.members.filter((m) => m !== memberId), ...(there ? [memberId] : [])] })) } };
  tell([{ kind: "voiceRooms", at: iso(), rooms: world.voice.channels.map((c) => ({ channelId: c.id, members: c.members })) }]);
}

/* --- everything else, one every ten seconds or so --- */
const COMING = ["Noa", "Lina", "Gabin", "Ambre", "Timéo", "Romy"], FILES = ["regles-du-vocal.pdf", "resume-soiree-19-12.pdf", "tier-list-grille-pains.pdf", "planning-raid.pdf"];
function other() {
  const r = Math.random(), at = iso(), sal = pick(salons().filter((b) => b.c.here.length)) ?? pick(salons().filter((b) => !b.c.shut)); if (!sal) return; const room = sal.c.id;
  // the analysis' scale: ±0.1 to ±0.5 on affinity, trust or both
  const st = () => (Math.random() < 0.35 ? 0 : Math.round((Math.random() < 0.72 ? 1 : -1) * (1 + Math.floor(Math.random() * 5))) / 10);
  if (r < 0.22) { const m = pick(MEMBERS.filter((x) => x.id && (S.bots || !x.bot))), affinity = st(), trust = st(); if (m) tell([{ kind: "relation", at, memberId: m.id, affinity: affinity || trust ? affinity : 0.2, trust }]); }
  else if (r < 0.34) { const file = pick(FILES); tell([{ kind: "tool", at, tool: "makeFile", file, room }]); dayTool("makeFile", file); }
  else if (r < 0.46) { tell([{ kind: "tool", at, tool: "searchWeb", file: null, room }]); dayTool("searchWeb"); }
  else if (r < 0.56) { const tool = pick(["createPoll", "renameChannel", "addReaction", "setReminder"]); tell([{ kind: "tool", at, tool, file: null, room }]); dayTool(tool); }
  else if (r < 0.66) tell([{ kind: "skill", at, skillId: uuid(), name: pick(["resume-de-soiree", "tier-list", "recette-express"]), memberId: idOf(pick(["Lou", "Nico", "Sacha"])) }]);
  else if (r < 0.76) tell([{ kind: "gap", at, wish: Math.random() < 0.4 }]);
  else if (r < 0.84) deployAuto(); // #autodeploy plays one now and then
  else if (r < 0.92) { const memberId = idOf(pick(["Sacha", "Malik", "Inès"])); if (memberId) { inVoice(memberId, true); after(90, () => inVoice(memberId, false)); tell([{ kind: "voice", at, memberId, channelId: world.voice.channels[0]?.id ?? newId() }]); dayVoice(nameOf(memberId)); } }
  else { const name = COMING.find((x) => !memberOf.has(x) && idOf(x) === null); if (name) tell([{ kind: "member", at, memberId: newId(), name, avatar: null, isBot: false }]); }
}

export function init(snapshot) {
  if (LIVE.source) return; // ?monde=site: the real one
  DEVTOOLS.seed = hash;
  world = snapshot; LIVE.journal = madeUpJournal;
  // the game's clock, not the wall's: #sim runs ahead
  Object.defineProperty(pass, "next", { get: () => PASS.next, set: (v) => { PASS.next = v; } });
  LIVE.waiting = () => { before(); return waitingNow(); };
  LIVE.source = { world: () => Promise.resolve(world), waiting: () => Promise.resolve(waitingNow()), listen: () => { /* it tells by itself */ } };
  let msg = 0, ev = 6;
  LIVE.tick = (dt) => {
    if ((msg -= dt) <= 0) { msg = 0.6 + Math.random() * 1.6; write(); }
    if ((ev -= dt) <= 0) { ev = 6 + Math.random() * 8; other(); }
    if (!PASS.step && simT >= PASS.next && holds()) run();
  };
  // nothing moves for the bot while it is away (world/deployment.js)
  LIVE.hold = (dt) => { msg = Math.max(msg, 0.5); ev = Math.max(ev, 0.5); PASS.next += dt; };
}
