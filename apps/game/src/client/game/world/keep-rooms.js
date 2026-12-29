import { V, hash, pick, rng } from "../engine/boot.js";
import { DOSSIERS, MOODS, STATUS } from "../data/server-data.js";
import { HASH, S, Vox, add, dispose, dyn, nearSolids, sh, solid } from "../engine/three-setup.js";
import { LOG, note } from "../engine/labels.js";
import { snd } from "../sound/sound.js";
import { fiche } from "../ui/info-sheet.js";
import { SPC, SPR } from "../actors/units.js";
import { candle, hot, station } from "./buildings.js";
import { archives, keep } from "./castle.js";
import { showVeil } from "./chronicles-crypt.js";
import { after, player } from "../actors/people.js";
import { burst, events, fly, gone, reflect, stage } from "../data/flows.js";
import { closeCard } from "../ui/fragment-card.js";
import { enterSt } from "../camera/views.js";
import { SUBS, subById } from "./places.js";
import { hitsBody } from "../actors/physics.js";
import { storey } from "../camera/camera.js";

/* ---------- the keep's upper floor: ARCHIVE-9's room (the site's « Caboche » page) and the table of bonds (« Relations ») ---------- */
// Up a stone stair behind the throne (three steps east along the north wall, a landing in the corner, 21 steps south along the east wall)
// to a floor over the south half of the hall, 8.3 m up. The north half stays open up to the roof, over the throne. Nothing goes under
// the keep's ground (the admins' room is down there).
// Nothing opens: downstairs the floor is a ceiling over the south half, upstairs it is the floor (storey(), 86-camera.js).

/* --- the data: shapes of GET /api/esprit (memoryOverview, packages/db/src/repositories/site-pages.ts) and GET /api/relations --- */
// Real bounds, from the code: the site loads the last 30 versions (about 15 days, two reflections a day; the table is never purged).
// A version holds at most 8 resolutions, 10 opinions, 10 running jokes (SELF_STATE_LIMITS, packages/core/src/self-state.ts): when a list
// is full the oldest goes. The mood strip is the last 8 versions. Pending feedback: no cap (5 per author per day); reviewed: the 60 newest.
// People: everyone he has a relation with, no cap. This week's changes: 7 days, 40 at most. Values here are made up.
// #n=K: K of everything, each within its real cap (layout test: 0, 3, 20, 100).
let KN;
const KCAP = { versions: 30, resolutions: 8, opinions: 10, runningJokes: 10, reviewed: 60, moves: 40, moods: 8 };
const kCount = (def, cap = Infinity) => Math.min(cap, KN ?? def);
const kR1 = (x) => Math.round(x * 10) / 10;
const K_RES = ["Laisser #tech finir son débat avant de le résumer.", "Ne plus répondre à Kurt par une blague quand il pose une vraie question.", "Citer mes sources dès que je cherche sur le web.", "Demander avant de tirer un PDF de dix pages.", "Ne pas relancer le grille-pain plus d'une fois par soirée.", "Saluer ceux qui reviennent après une longue absence.", "Répondre plus court après minuit.", "Retenir le prénom des nouveaux dès leur premier message.", "Ne jamais trancher un débat politique à la place des autres.", "Dire quand je ne sais pas, au lieu de broder.", "Ne pas réveiller #cuisine pour une seule recette.", "Laisser Glyphrain parler sans le traduire à chaque fois.", "Prévenir quand une réponse va être longue.", "Relire un message modifié avant d'y répondre.", "Garder les surnoms pour ceux qui les aiment.", "Ne pas compter les messages de quelqu'un devant lui."];
const K_OPI = ["La tier-list des grille-pains de Lou est ce que le serveur a fait de mieux cette année.", "Les débats sur les alims durent trop longtemps pour ce qu'ils règlent.", "Glyphrain écrit mieux quand personne ne le lit.", "#blabla est plus drôle le dimanche soir.", "Un résumé de soirée doit tenir en dix lignes.", "Sacha a raison sur Factorio, mais pas sur les délais.", "Les sondages du vocal tranchent rarement quoi que ce soit.", "Un bon surnom vient toujours d'une erreur.", "#cuisine mérite plus de monde.", "Les jeux de gestion valent mieux que leur réputation ici.", "On devrait garder une trace des paris perdus.", "Kurt pose les meilleures questions, souvent à 2 h du matin.", "Le salon #finance est trop sérieux pour son propre bien.", "Une blague expliquée reste une blague, juste plus lente.", "Les vocaux de plus de deux minutes devraient être interdits.", "Le rap français des années 2000 revient trop souvent dans les wrapped."];
const K_JOK = ["« prêt samedi » veut dire jamais (le serveur Factorio de Sacha)", "le grille-pain qui se prend pour un serveur (#blabla)", "« faire un Théo » : casser un truc en voulant l'améliorer (le vocal de l'alim)", "les onze votes de test au sondage du vocal (#politique-2027)", "« gagné quand même », depuis le train raté pour Lyon (#blabla)", "la clé du code de Glyphrain, toujours presque trouvée (#agent-1)", "la coriandre « même cachée » (#cuisine)", "le tableur des billets pour le Japon (#vacance)", "Kurt qui arrive toujours après la blague (#blabla)", "le serveur Minecraft de janvier, prévu depuis octobre (#game)", "« en vrai » au début de chaque phrase (moi, d'après Lou)", "l'entorse du 8 décembre racontée en trois versions (#sport)", "la playlist qui ne passe que du Booba (#musique)", "le classement des pires mots de passe (#tech)"];
const K_NOTES = ["Grosse soirée dans #blabla. Lou a relancé la tier-list des grille-pains et j'ai tenu ma promesse : une seule blague dessus. Kurt m'a posé une vraie question sur les alims et je lui ai répondu sérieusement, ça l'a surpris. Je retiens que #tech finit ses débats tout seul si on le laisse faire.", "Midi calme. Trois personnes dans #game parlent du serveur Minecraft de janvier. Je n'ai rien ajouté, ils n'avaient pas besoin de moi. J'ai remarqué que Malik répond toujours à Nico dans la minute.", "J'ai raté un résumé hier : trop long, personne ne l'a lu. Dix lignes, pas plus. Sacha m'a fait remarquer que je dis « en vrai » tout le temps. Il a raison, c'est noté.", "Journée chargée dans #tech, trois cents messages sur un seul câble. J'ai attendu la fin avant de résumer. Théo m'a remercié, c'est rare. Le vocal du soir a duré trois heures, je n'ai accueilli que deux personnes.", "Peu de monde aujourd'hui. Inès est revenue après deux semaines, je l'ai saluée et elle a répondu par un pouce. Je me demande si c'était trop. Je garde la résolution quand même.", "Le sondage pour renommer le vocal a encore dérapé. Onze votes de test, puis Kurt a tout annulé. J'ai trouvé ça drôle et je l'ai gardé pour moi. Pas besoin de trancher à leur place.", "Glyphrain a posté un long message dans son code. Je n'ai pas traduit, personne ne me l'a demandé. Nico a cherché pendant une heure. Je note : laisser les gens chercher.", "Ce midi, rien de neuf, sauf une recette dans #cuisine sans coriandre. Jade l'a quand même signalé. Ça devient une vraie blague, je la mets dans ma liste.", "Lou m'a fait un retour sur le site : je réponds trop vite quand on parle de foot. Je le relis ce soir. Sur le fond je crois qu'elle a raison, je coupe les gens.", "Soirée Factorio. Sacha a dit « prêt samedi » et tout le monde a ri avant moi. Je suis arrivé après la blague, comme Kurt. Je l'ai bien pris.", "J'ai cherché sur le web pour Yanis et j'ai donné mes sources sans qu'on me le demande. C'est devenu un réflexe, tant mieux. Le reste de la journée était calme.", "Retour en arrière ce soir : un admin a remis ma version d'hier. J'avais retiré deux résolutions trop vite. C'est réparé, je reprends d'ici."];
// which page fits which reflection: midday ones, the rollback's, the evening ones (the rest)
const K_NOTE_POOL = { midday: [1, 7, 8], rollback: [11], reflection: [0, 2, 3, 4, 5, 6, 9, 10], initial: [4] };
const kNote = (source, k) => { const pool = K_NOTE_POOL[source]; return K_NOTES[pool[((k % pool.length) + pool.length) % pool.length]]; };
const K_MOODS = [["curieux, le serveur bouge beaucoup", "curious"], ["plutôt content de ma soirée", "neutral"], ["fatigué, trop de messages d'un coup", "tired"], ["amusé par le sondage du vocal", "amused"], ["un peu agacé par les bots", "annoyed"], ["calme, rien à signaler", "neutral"], ["curieux de la suite du débat", "curious"], ["amusé, Lou a encore frappé", "amused"], ["en plein bug après la mise à jour", "glitch"], ["fatigué mais content", "tired"]];
const K_MOOD_OF = { curieux: "curious", content: "neutral", fatigué: "tired", amusé: "amused" };
const K_FEEL = ["Toujours là quand il faut.", "Me chambre souvent, je crois que c'est affectueux.", "Pose des questions précises, j'aime bien.", "On ne se parle pas beaucoup.", "Je ne sais pas encore quoi penser de lui.", "Me teste un peu trop.", "Un peu sec avec moi ces jours-ci.", "Drôle, mais pas toujours fiable.", "M'apprend des choses sur #tech.", "Répond à tout le monde sauf à moi."];
const K_FB = [["Tu réponds trop vite quand on parle de foot, laisse-nous finir.", "les débats de #sport", "partial", "J'attends la fin des échanges, sauf quand on me pose une question."], ["Tes résumés de soirée sont trop longs.", "les résumés", "adopted", "Je résume en dix lignes maintenant."], ["J'aime bien quand tu donnes tes sources.", null, "adopted", "J'en ai fait une habitude."], ["Arrête de traduire Glyphrain, c'est le jeu de le deviner.", null, "adopted", "Je ne traduis plus que si on me le demande."], ["Tu pourrais saluer quand quelqu'un revient.", null, "adopted", "J'en ai fait une résolution."], ["Moins de blagues sur le grille-pain stp.", "le grille-pain", "partial", "Je garde une blague par soirée, pas zéro."], ["Tu dis « en vrai » tout le temps.", null, "adopted", "Noté, j'essaie de m'en passer."], ["Tu as oublié de répondre à ma question dans #tech.", "#tech", null, null], ["Dis-le quand tu n'es pas sûr.", null, "adopted", "Je le dis maintenant, au lieu de broder."], ["Les PDF sont super, continue.", "les fichiers", "ignored", "Rien à changer, mais merci."], ["Évite de ressortir mes vieux messages devant tout le monde.", null, "partial", "Plus en public, sauf si tu me le demandes."], ["Tu parles trop dans #agent-2 la nuit.", "#agent-2", "ignored", "On m'y appelle, je réponds."]];
const K_WHYMOVE = { up: ["m'a remercié pour le résumé du vocal", "a défendu ma réponse face à Kurt", "m'a demandé de l'aide pour son CV", "m'a fait un retour utile sur le site", "a partagé une blague avec moi", "m'a confié un souci, simplement", "a corrigé une de mes erreurs, gentiment"], down: ["s'est moqué de ma réponse sur les alims", "a ignoré ma question deux fois", "m'a reproché de couper la parole", "m'a appelé « le grille-pain » devant tout le monde", "a répondu sèchement à mon salut"] };
const kWhy = (sum, r) => pick(K_WHYMOVE[sum < 0 ? "down" : "up"], r);
const K_MORE = ["Lina", "Adam", "Chloé", "Lucas", "Nina", "Hugo B.", "Jeanne", "Arthur", "Lola", "Paul", "Alice", "Gabin", "Rose", "Timéo", "Mila", "Ethan", "Louise", "Sami", "Iris", "Nathan", "Agathe", "Malo", "Ambre", "Victor", "Lise", "Robin", "Margot", "Léon", "Yasmine", "Oscar", "Célia", "Marius", "Eva", "Basile", "Jules R.", "Salomé", "Kylian", "Lou-Ann", "Amir", "Clémence", "Aaron", "Pauline", "Gaspard", "Elsa", "Noah", "Héloïse", "Raphaël", "Anna", "Tristan", "Capucine", "Mathéo", "Lisa", "Maxence", "Jade B.", "Antoine", "Juliette", "Elias", "Constance", "Sacha L.", "Apolline", "Maël", "Océane", "Aurélien", "Zélie", "Thibault", "Myriam", "Valentin", "Inaya", "Bilal", "Faustine"];
// reflections at 12:00 and 22:00 (settings: reflectionHours), newest first, a few minutes after the hour
function kSlots(n) {
  const out = [], d = new Date(); d.setMinutes(0, 0, 0);
  while (out.length < n) { if (d.getHours() === 12 || d.getHours() === 22) { const t = new Date(d); t.setMinutes(1 + (hash("s" + out.length) % 9)); if (t < new Date()) out.push(t); } d.setHours(d.getHours() - 1); }
  return out;
}
export let K_ESPRIT;
// closeness on 0..100, as the site ranks people (Relations.tsx)
const kClose = (p) => Math.round((p.affinity + 50 + p.trust * 2) / 2);
let K_RELATIONS;

/* --- formats, the site's own (format.ts, archive.ts) --- */
const K_TZ = { timeZone: "Europe/Paris" };
const kTime = (d) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", ...K_TZ });
const kDM = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", ...K_TZ });
function kWhen(iso) { const d = new Date(iso); if (kDM(d) === kDM(Date.now())) return `aujourd'hui ${kTime(d)}`; if (kDM(d) === kDM(Date.now() - 864e5)) return `hier ${kTime(d)}`; return `le ${kDM(d)} à ${kTime(d)}`; }
export const kSigned = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const kLabel = (l) => String(l).replace(".", ",");
const kEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const K_SRC = { initial: "première prise de conscience", reflection: "réflexion du soir", midday: "réflexion de midi", rollback: "retour en arrière" };
const K_TAG = { initial: "première prise de conscience", reflection: "soir", midday: "midi", rollback: "retour en arrière" };
const K_SRC_COL = { initial: "#7a5400", reflection: "#8a1f2b", midday: "#1d4f7a", rollback: "#4d545f" };
const kNow = () => K_ESPRIT.history[0]?.state ?? { mood: "", icon: "neutral", notes: "", resolutions: [], opinions: [], runningJokes: [] };
// « depuis le dd/mm »: the oldest loaded version that holds the item (Mind.tsx sinceWhen: never more than the 30 versions back)
function kSince(key) { const m = new Map(); for (let i = K_ESPRIT.history.length - 1; i >= 0; i--) for (const x of K_ESPRIT.history[i].state[key] ?? []) if (!m.has(x)) m.set(x, K_ESPRIT.history[i].createdAt); return (x) => (m.has(x) ? `depuis le ${kDM(m.get(x))}` : ""); }
// one page per version whose notes changed (Mind.tsx journalPages), newest first
const kPages = () => K_ESPRIT.history.filter((v, i, H) => v.state.notes && (i === H.length - 1 || v.state.notes !== H[i + 1].state.notes));
// what changed against the version before (archive.ts diffStates): ◆ a new resolution, + an opinion or joke added, − one removed
function kDiff(i) {
  const H = K_ESPRIT.history, v = H[i].state, p = H[i + 1]?.state;
  if (!p) return { first: true, opinions: v.opinions.length, jokes: v.runningJokes.length, res: [], add: [], del: [] };
  const added = (k) => (v[k] ?? []).filter((x) => !(p[k] ?? []).includes(x)), removed = (k) => (p[k] ?? []).filter((x) => !(v[k] ?? []).includes(x));
  return { res: added("resolutions"), add: [...added("opinions").map((x) => ["opinion", x]), ...added("runningJokes").map((x) => ["blague", x])], del: [...removed("opinions").map((x) => ["opinion", x]), ...removed("runningJokes").map((x) => ["blague", x])] };
}
const kDiffLine = (d) => (d.first ? `+ ${d.opinions} opinions, ${d.jokes} blagues` : [d.res.length ? `◆ ${d.res.length}` : "", d.add.length ? `+ ${d.add.length}` : "", d.del.length ? `− ${d.del.length}` : ""].filter(Boolean).join(" · ") || "rien n'a changé");

/* --- ARCHIVE-9's face, the site's own (Sprite.tsx): the head of his sprite with the visor of a mood --- */
const K_VISOR = { neutral: ["VVVVVVVV", "VEEEEEEV", "VVVVVVVV"], amused: ["VVEVVEVV", "VEVEEVEV", "VVVVVVVV"], curious: ["VVVVVEEV", "VEEVVEEV", "VEEVVVVV"], tired: ["VVVVVVVV", "VVVVVVVV", "VEEEEEEV"], annoyed: ["VEVVVVEV", "VVEEEEVV", "VVVVVVVV"], glitch: ["VEVEVVEV", "EEVVEEEV", "VVEVVVEE"] };
const K_ICON = { neutral: "neutre", amused: "amusé", curious: "curieux", tired: "fatigué", annoyed: "agacé", glitch: "en plein bug" };
function kFace(icon) {
  const rows = SPR[9].map((r) => [...r]), v = K_VISOR[icon] ?? K_VISOR.neutral;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) rows[5 + i][4 + j] = v[i][j];
  if (icon === "glitch") { rows[3] = [".", ...rows[3]].slice(0, 16); rows[9] = [...rows[9].slice(1), "."]; }
  return rows.slice(3, 12).map((r) => r.slice(2, 14)); // 9 rows of 12
}
// the gallery's palettes (40-castle.js): the same member gets the same colours on his pawn and his portrait
const K_SKIN = ["#f1c9a5", "#e0ac85", "#c68863", "#8d5a3b", "#5c3a24"], K_HAIR = ["#2b1d14", "#5a3a1e", "#a8642b", "#e3c16f", "#1a1a20"], K_SHIRT = ["#2a3a5c", "#3d2a4f", "#1f4a40", "#5a2a2a", "#4a4020", "#26404f", "#b3202f"];
const kLook = (name) => { const r = rng(hash(name)); return { skin: pick(K_SKIN, r), hair: pick(K_HAIR, r), shirt: pick(K_SHIRT, r) }; };

/* --- the floor, the stair --- */
export const KU = { y: 8.3, rise: 8.3 / 24, run: 9 / 21 };
export let KY;
const kUp = () => player.position.y > KU.y - 1.2;
const K_SOL = new Set(), kSolid = (...a) => { const q = solid(...a); K_SOL.add(q); return q; };
// what hangs on a wall, and what stands on the floor (redrawn when the data moves): given to the wall, or to the floor's fade
const kOwn = (to, v) => add(v.build());
const kDrop = (o) => dispose(o);
const kHot = (list, st, ...a) => { const m = hot(st, ...a); list.push(m); return m; };
const kUnhot = (list) => { for (const m of list) { m.removeFromParent(); const h = m.userData.hot.st.hots; h.splice(h.indexOf(m), 1); } list.length = 0; };
let KFLOOR;
export const KUP = {};
function kState() {
  const v = K_ESPRIT.history[0], h = K_ESPRIT.reflectionHours, hr = new Date().getHours(), next = hr < h.midday ? `aujourd'hui à ${h.midday}:00` : hr < h.evening ? `ce soir à ${h.evening}:00` : `demain à ${h.midday}:00`;
  return v ? `<em>Mon humeur</em> ${kEsc(v.state.mood)}, réflexion ${v.source === "midday" ? "de midi" : "du soir"} ${kWhen(v.createdAt)}<br><em>Version</em> ${kLabel(v.label)} · prochaine réflexion ${next}` : `Pas encore de réflexion. Prochaine : ${next}`;
}

/* --- his desk: the journal, the feedback, the masks --- */
const KD = { mesh: null, masks: null, hots: [], mhots: [] };
// a pile: one sheet per letter up to 12 (a tray is 0.6 deep), then each sheet stands for more (the panel keeps the count)
const K_PILE = 12;
function kPile(v, x, list, col) { const per = Math.max(1, Math.ceil(list.length / K_PILE)), k = Math.ceil(list.length / per); for (let i = 0; i < k; i++) v.box(x + 0.08 + (i % 2) * 0.02, KY + 0.7 + i * 0.045, -15.86 + (i % 3) * 0.015, 0.6, 0.035, 0.45, i % 2 ? "#f3f0e7" : "#e0d9c6").box(x + 0.68 + (i % 2) * 0.02, KY + 0.7 + i * 0.045, -15.86 + (i % 3) * 0.015, 0.03, 0.035, 0.45, col(list[(k - 1 - i) * per])); return KY + 0.7 + k * 0.045; }
const K_VERDICT = { adopted: ["ADOPTÉ", "#1f6a45"], partial: ["EN PARTIE", "#7a5400"], ignored: ["IGNORÉ", "#4d545f"], none: ["LU", "#33333b"] };
const kVerd = (f) => K_VERDICT[f.verdict ?? "none"];
function kDrawDesk() {
  kDrop(KD.mesh); kUnhot(KD.hots); const v = new Vox(), pages = kPages(), N = pages.length, E = K_ESPRIT;
  // the journal: open on its last page; the left block thickens with the pages already written (at most 30 loaded)
  v.box(-6.35, KY + 0.84, -15.98, 1.3, 0.03, 0.66, "#8a1f2b");
  if (N) { const tl = 0.02 + 0.004 * (N - 1); v.box(-6.3, KY + 0.87, -15.93, 0.6, tl, 0.56, "#e0d9c6").box(-5.68, KY + 0.87, -15.93, 0.6, 0.02, 0.56, "#f3f0e7").box(-5.71, KY + 0.87, -15.93, 0.04, Math.max(tl, 0.03), 0.56, "#5c1420"); for (let i = 0; i < 5; i++) v.box(-5.6, KY + 0.895, -15.85 + i * 0.1, 0.44 - (i % 2) * 0.12, 0.005, 0.03, "#33333b"); }
  else v.box(-6.3, KY + 0.87, -15.93, 1.2, 0.04, 0.56, "#8a1f2b");
  kHot(KD.hots, KUP.desk, -6.4, KY + 0.8, -16, 1.4, 0.4, 0.75, { tip: () => (N ? fiche(`Mon journal · ${N} page${N > 1 ? "s" : ""}`, ["Dernière page", K_TAG[pages[0].source], kWhen(pages[0].createdAt)]) : fiche("Mon journal", "Pas encore de page")), click: () => kJournal(0) });
  // the feedback: still to read on the left (under the letter box), read on the right with its stamp's colour on the edge
  const yP = kPile(v, -4, E.pending, () => "#b3202f"), yR = kPile(v, -3.1, E.reviewed, (f) => (f ? kVerd(f)[1] : "#33333b"));
  if (E.pending.length) v.box(-3.7, yP, -15.7, 0.2, 0.012, 0.14, "#b3202f");
  if (E.reviewed.length) v.box(-2.8, yR, -15.7, 0.24, 0.012, 0.16, kVerd(E.reviewed[0])[1]);
  kHot(KD.hots, KUP.desk, -4, KY + 0.6, -16.05, 0.8, Math.max(0.5, yP - KY - 0.4), 0.8, { tip: () => fiche(`En attente · ${E.pending.length}`, E.pending.length ? [["Le plus ancien", `de ${kEsc(E.pending[0].author)}`, kWhen(E.pending[0].createdAt)], ["Je les relis ce soir", "", `à ${E.reflectionHours.evening}:00`]] : "Rien à relire"), click: () => kFeedback("pending") });
  kHot(KD.hots, KUP.desk, -3.12, KY + 0.6, -16.05, 0.8, Math.max(0.5, yR - KY - 0.4), 0.8, { tip: () => { const c = (k) => E.reviewed.filter((f) => (f.verdict ?? "none") === k).length; return fiche(`Relus · ${E.reviewed.length}`, E.reviewed.length ? [["adoptés", c("adopted")], ["en partie", c("partial")], ["ignorés", c("ignored")], ...(c("none") ? [["lus", c("none")]] : []), ["Le dernier relu", "", kWhen(E.reviewed[0].reviewedAt)]] : "Aucun pour l'instant"); }, click: () => kFeedback("reviewed") });
  KD.mesh = kOwn(KFLOOR, v);
}
// the masks: his last 8 moods (the site's strip), oldest on the left; the newest in a gold frame
function kDrawMasks() {
  kDrop(KD.masks); kUnhot(KD.mhots); const v = new Vox(), list = K_ESPRIT.history.slice(0, KCAP.moods), n = list.length, P = 0.05, parts = [];
  list.forEach((ver, k) => {
    const j = n - 1 - k, xr = -3.25 - j * 0.8, top = KY + 3.02, face = kFace(ver.state.icon); // j: place from the left as you face the wall (east is on your left)
    face.forEach((row, r) => row.forEach((ch, c) => { if (ch !== ".") v.box(xr - (c + 1) * P, top - (r + 1) * P, -15.07, P, P, 0.06, SPC[ch] ?? "#ff4757", ch === "E" || ch === "r"); }));
    if (!k) v.box(xr - 0.66, top - 0.51, -15.04, 0.72, 0.04, 0.03, "#d9b84a").box(xr - 0.66, top + 0.02, -15.04, 0.72, 0.04, 0.03, "#d9b84a");
    parts.push({ box: [xr - 0.62, top - 0.48, -15.2, 0.64, 0.5, 0.25], tip: () => fiche(kEsc(ver.state.mood), [K_TAG[ver.source], "", kDM(ver.createdAt)], k ? "" : "Mon humeur en ce moment") });
  });
  if (n) kHot(KD.mhots, KUP.desk, -3.2 - n * 0.8, KY + 2.45, -15.25, n * 0.8, 0.65, 0.3, { parts, tip: () => fiche(`Mes dernières humeurs · ${n}`, list.map((x) => K_ICON[x.state.icon]).reverse().join(", ")) });
  KD.masks = kOwn(null, v, "s");
}

/* --- the wall of his room: resolutions (nailed), opinions (framed), running jokes (pennants) --- */
// The places are what each list can hold (its cap in SELF_STATE_LIMITS): 8 notes, 10 frames, 10 pennants. An empty place shows its nail.
// Facing the wall (west) the south is on your left: places go from there.
const KW = { mesh: null, hots: [] };
let K_GRID;
const kJokeCol = (t) => ["#b3202f", "#f5d76e", "#4aa3ff", "#3ddc84", "#c4a0ff", "#ff9b3d"][hash(t) % 6];
function kDrawWall() {
  kDrop(KW.mesh); kUnhot(KW.hots); const v = new Vox(), now = kNow(), X = -9.92;
  for (const [key, g, kind] of [["resolutions", K_GRID.res, "res"], ["opinions", K_GRID.opi, "opi"]]) {
    const items = now[key] ?? [], since = kSince(key), parts = [];
    for (let p = 0; p < g.cap; p++) {
      const col = p % g.cols, row = Math.floor(p / g.cols), z1 = g.z1 - col * g.pitch, z0 = z1 - g.w, yb = KY + 2.13 - row * 0.97, t = items[p];
      if (!t) { v.box(X + 0.02, yb + 0.7, z0 + g.w / 2 - 0.03, 0.05, 0.06, 0.06, "#d9b84a"); continue; }
      if (kind === "res") { v.box(X, yb, z0, 0.03, 0.82, g.w, "#f3f0e7").box(X + 0.03, yb + 0.7, z0 + g.w / 2 - 0.04, 0.05, 0.08, 0.08, "#b3202f").box(X + 0.03, yb + 0.06, z0 + 0.06, 0.02, 0.1, 0.3, "#b3202f"); for (let i = 0; i < 3; i++) v.box(X + 0.03, yb + 0.52 - i * 0.13, z0 + 0.08, 0.02, 0.05, g.w - 0.16 - (i % 2) * 0.14, "#33333b"); }
      else { v.box(X - 0.03, yb, z0, 0.06, 0.82, g.w, "#d9b84a").box(X + 0.03, yb + 0.07, z0 + 0.07, 0.03, 0.68, g.w - 0.14, "#26404f"); for (let i = 0; i < 3; i++) v.box(X + 0.06, yb + 0.5 - i * 0.12, z0 + 0.13, 0.01, 0.05, g.w - 0.26 - (i % 2) * 0.1, "#e9e4d6"); }
      parts.push({ box: [-10, yb, z0, 0.2, 0.82, g.w], tip: () => (kind === "res" ? fiche("PROMIS", `« ${kEsc(t)} »`, since(t)) : fiche(`« ${kEsc(t)} »`, since(t))) });
    }
    const title = kind === "res" ? "Mes résolutions" : "Mes opinions", z0 = g.z1 - (g.cols - 1) * g.pitch - g.w;
    kHot(KW.hots, KUP.wall, -10, KY + 0.9, z0 - 0.08, 0.3, 2.2, g.z1 - z0 + 0.16, { parts, tip: () => fiche(`${title} · ${items.length}`, items.length ? `« ${kEsc(items[0])} »` : "Rien pour l'instant"), click: () => kListVeil(key) });
  }
  // the jokes: two garlands of five pennants
  const jokes = now.runningJokes, since = kSince("runningJokes"), parts = [];
  jokes.slice(0, KCAP.runningJokes).forEach((t, p) => {
    const z1 = -15.55 - (p % 5) * 0.56, yt = p < 5 ? KY + 3.15 : KY + 2.25, c = kJokeCol(t);
    for (let i = 0; i < 5; i++) v.box(X - 0.01, yt - (i + 1) * 0.1, z1 - 0.46 + i * 0.045, 0.03, 0.1, 0.46 - i * 0.09, i % 2 ? sh(c, 0.85) : c);
    parts.push({ box: [-10, yt - 0.52, z1 - 0.48, 0.2, 0.55, 0.5], tip: () => fiche(`« ${kEsc(t)} »`, since(t)) });
  });
  kHot(KW.hots, KUP.wall, -10, KY + 1.65, -18.4, 0.3, 1.6, 3.05, { parts, tip: () => fiche(`Mes blagues récurrentes · ${jokes.length}`, jokes.length ? `« ${kEsc(jokes[0])} »` : "Rien pour l'instant"), click: () => kListVeil("runningJokes") });
  KW.mesh = kOwn(null, v, "w");
}

/* --- « Mon histoire »: the tapestry, one band per version --- */
// It grows from the roll (south end) towards the north: the newest band is at the end. The wall holds what fits: from the roll's space
// to the north wall, 10.55 m, one band every 0.9 m = 11 bands. The older ones are rolled up: the roll is as thick as the cloth it holds
// (radius √(r0² + length × thickness / π), 4 mm of cloth), up to 0.5 m (about 340 bands; it stops growing there). Every version is in the
// panel's list. Today the site loads 30 versions at most (about 15 days): 19 on the roll at most.
const KT = { mesh: null, hots: [], z0: -16.4, pitch: 0.9, w: 0.84, R0: 0.06, RMAX: 0.5, CLOTH: 0.004 };
function kDrawTapestry() {
  kDrop(KT.mesh); kUnhot(KT.hots); const v = new Vox(), H = K_ESPRIT.history, shown = Math.min(H.length, KT.fit), rolled = H.length - shown, X = -9.9, P = 0.05, parts = [], yb = KY + 3.95, yt = KY + 6.2;
  for (let s = 0; s < shown; s++) {
    const i = shown - 1 - s, ver = H[i], z1 = KT.z0 - s * KT.pitch, z0 = z1 - KT.w, c = K_SRC_COL[ver.source], d = kDiff(i);
    v.box(-9.94, yt, z0 + 0.1, 0.04, 0.12, 0.06, "#c9a66b").box(-9.94, yt, z1 - 0.16, 0.04, 0.12, 0.06, "#c9a66b");
    v.box(X - 0.03, yb, z0, 0.03, yt - yb, KT.w, c).box(X, yt - 0.22, z0 + 0.04, 0.02, 0.12, KT.w - 0.08, "#d9b84a").box(X, yb + 0.16, z0 + 0.04, 0.02, 0.06, KT.w - 0.08, "#d9b84a");
    for (let k = 0; k < 4; k++) v.box(X - 0.02, yb - 0.14, z0 + 0.08 + k * 0.2, 0.02, 0.14, 0.06, "#d9b84a");
    // his face that time, then one chip per change: ◆ gold, + green, − red (12 at most: two changes per list and per kind)
    kFace(ver.state.icon).forEach((row, r) => row.forEach((ch, cc) => { if (ch !== ".") v.box(X, yt - 0.34 - (r + 1) * P, z1 - 0.12 - (cc + 1) * P, 0.03, P, P, SPC[ch] ?? "#ff4757", ch === "E" || ch === "r"); }));
    const chips = d.first ? [] : [...d.res.map(() => "#f5d76e"), ...d.add.map(() => "#3ddc84"), ...d.del.map(() => "#b3202f")];
    chips.slice(0, 12).forEach((cc, k) => v.box(X, yt - 1.0 - Math.floor(k / 4) * 0.18, z1 - 0.18 - (k % 4) * 0.16 - 0.12, 0.03, 0.12, 0.12, cc, true));
    parts.push({ box: [-10, yb - 0.15, z0, 0.2, yt - yb + 0.3, KT.w], tip: () => fiche(`Version ${kLabel(ver.label)}`, [K_SRC[ver.source], "", kWhen(ver.createdAt)], `« ${kEsc(ver.state.mood)} »`, kDiffLine(d)), i });
  }
  // the roll: the older versions, wound up against the wall
  const R = Math.min(KT.RMAX, Math.sqrt(KT.R0 ** 2 + (rolled * KT.pitch * KT.CLOTH) / Math.PI)), cz = -15.25 - KT.RMAX, cx = -10 + R + 0.02;
  v.box(cx - 0.08, yt + 0.02, cz - 0.08, 0.16, 0.22, 0.16, "#d9b84a").box(cx - 0.08, yb - 0.24, cz - 0.08, 0.16, 0.22, 0.16, "#d9b84a");
  if (rolled) { const c = K_SRC_COL[H[shown].source]; v.box(cx - R, yb, cz - R * 0.55, 2 * R, yt - yb, 1.1 * R, c).box(cx - R * 0.55, yb, cz - R, 1.1 * R, yt - yb, 2 * R, c).box(cx - R * 0.85, yb, cz - R * 0.85, 1.7 * R, yt - yb, 1.7 * R, sh(c, 0.85)); for (const y of [yb + 0.3, yt - 0.3]) v.box(cx - R - 0.01, y, cz - R * 0.56, 2 * R + 0.02, 0.06, 1.12 * R, "#d9b84a"); }
  else v.box(cx - 0.05, yb, cz - 0.05, 0.1, yt - yb, 0.1, "#b8862e");
  if (rolled) parts.push({ box: [-10, yb, cz - Math.max(R, 0.2), 2 * Math.max(R, 0.2), yt - yb, 2 * Math.max(R, 0.2)], tip: () => fiche(`Le rouleau · ${rolled} version${rolled > 1 ? "s" : ""}`, ["de", "", kWhen(H.at(-1).createdAt)], ["à", "", kWhen(H[shown].createdAt)]), roll: true });
  kHot(KT.hots, KUP.tapestry, -10, yb - 0.3, -26.95, 1.1, yt - yb + 0.6, 11.7, { parts, tip: () => fiche(`Mon histoire · ${H.length} version${H.length > 1 ? "s" : ""}`, H.length ? [["sur la tapisserie", shown], ["sur le rouleau", rolled], ["La dernière", "", kWhen(H[0].createdAt)]] : "Pas encore de version"), click: (h) => (h.part && !h.part.roll ? kVersion(h.part.i) : kVersions()) });
  KT.mesh = kOwn(null, v, "w");
}

/* --- the table of bonds: « La carte » (affinity × trust), the three closest, « Cette semaine » --- */
// The board zooms on the values there are, like the site's map (span(): a little room around, within −50..50 and 0..50, 0 kept in view).
// A pawn stands at its two values. People who fall on the same square (a pawn's foot, 0.2) share it: the closest one stands as the pawn,
// on a pile of tokens, one per other person there, in their colour. The pile stops at 8 (as high as a pawn: it never hides the board);
// past 8 the top token is gold. The square's line lists everyone. 31 people today: a few squares of two. At 100: the board does not grow
// (it is the site's map, scaled), the piles do; « Tout le monde » (click on the board) is the list, ten at a time.
export const KB = { mesh: null, wall: null, hots: [], x0: 3.5, x1: 5.5, z0: -23.1, z1: -18.9, CELL: 0.2, TOKENS: 8, TK: 0.045, PH: 0.36 };
function kSpan(values, floor, ceil, keep) { const all = keep === undefined ? values : [...values, keep]; if (!all.length) return [floor, ceil]; const lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(2, (hi - lo) * 0.12); return [Math.max(floor, Math.floor(lo - pad)), Math.min(ceil, Math.ceil(hi + pad))]; }
export function kMap() {
  const P = K_RELATIONS.people, [aLo, aHi] = kSpan(P.map((p) => p.affinity), -50, 50, 0), [tLo, tHi] = kSpan(P.map((p) => p.trust), 0, 50);
  return { aLo, aHi, tLo, tHi, x: (t) => KB.x0 + ((t - tLo) / Math.max(1, tHi - tLo)) * (KB.x1 - KB.x0), z: (a) => KB.z0 + ((a - aLo) / Math.max(1, aHi - aLo)) * (KB.z1 - KB.z0) };
}
// the four corners of the site's map: [name, test, colour]
const K_QUADS = [["Proches", (p) => p.affinity >= 0 && p.trust >= 25, "#3ddc84"], ["Respectés à distance", (p) => p.affinity < 0 && p.trust >= 25, "#4aa3ff"], ["Sympas, pas fiables", (p) => p.affinity >= 0 && p.trust < 25, "#f5d76e"], ["Sous surveillance", (p) => p.affinity < 0 && p.trust < 25, "#ff9b3d"]];
const kQuads = () => K_QUADS.map(([n, test, c]) => [n, test, c, K_RELATIONS.people.filter(test)]);
const kRanked = () => K_RELATIONS.people.filter((p) => !p.isBot).sort((a, b) => kClose(b) - kClose(a));
function kPawn(v, p, x, y, z) {
  const c = kLook(p.name);
  if (p.isBot) return v.box(x - 0.085, y, z - 0.085, 0.17, 0.05, 0.17, "#3a3a44").box(x - 0.07, y + 0.05, z - 0.07, 0.14, 0.25, 0.14, "#8d8d98").box(x - 0.075, y + 0.2, z - 0.08, 0.025, 0.05, 0.16, "#7cc4ff", true);
  v.box(x - 0.085, y, z - 0.085, 0.17, 0.05, 0.17, sh(c.shirt, 0.8)).box(x - 0.06, y + 0.05, z - 0.06, 0.12, 0.16, 0.12, c.shirt).box(x - 0.055, y + 0.21, z - 0.055, 0.11, 0.11, 0.11, c.skin).box(x - 0.06, y + 0.31, z - 0.06, 0.12, 0.04, 0.12, c.hair);
}
const kWho = (p) => [["affinité", kSigned(p.affinity)], ["confiance", p.trust]];
// added to by keep-rooms-axes.js: the table is drawn once before it
export let kDrawTable = function () {
  kDrop(KB.mesh); kDrop(KB.wall); kUnhot(KB.hots); const v = new Vox(), w = new Vox(), M = kMap(), P = K_RELATIONS.people, top = KY + 0.88;
  // the squares every 5 (every 10 past 40 wide), the two axes of the site in red: affinity 0, trust 25. The axes are 6 cm wide and glow
  // (14 screen pixels from the station at Pixels ×1; they were 3 cm of dull red on cream); their names and ends: 79-keep-zz-axes.js
  const step = (lo, hi) => (hi - lo > 40 ? 10 : 5);
  for (let a = Math.ceil(M.aLo / step(M.aLo, M.aHi)) * step(M.aLo, M.aHi); a <= M.aHi; a += step(M.aLo, M.aHi)) v.box(KB.x0, top, M.z(a) - (a ? 0.01 : 0.03), KB.x1 - KB.x0, a ? 0.012 : 0.03, a ? 0.02 : 0.06, a ? "#b8ad8f" : "#ff4757", !a);
  for (let t = Math.ceil(M.tLo / step(M.tLo, M.tHi)) * step(M.tLo, M.tHi); t <= M.tHi; t += step(M.tLo, M.tHi)) v.box(M.x(t) - (t === 25 ? 0.03 : 0.01), top, KB.z0, t === 25 ? 0.06 : 0.02, t === 25 ? 0.03 : 0.012, KB.z1 - KB.z0, t === 25 ? "#ff4757" : "#b8ad8f", t === 25);
  // the pawns, square by square
  const cells = new Map();
  for (const p of P) { const x = M.x(p.trust), z = M.z(p.affinity), k = `${Math.floor((x - KB.x0) / KB.CELL)},${Math.floor((z - KB.z0) / KB.CELL)}`; (cells.get(k) ?? cells.set(k, { x, z, list: [] }).get(k)).list.push(p); }
  const parts = [];
  for (const c of cells.values()) {
    c.list.sort((a, b) => kClose(b) - kClose(a)); const n = Math.min(KB.TOKENS, c.list.length - 1), cx = KB.x0 + (Math.floor((c.x - KB.x0) / KB.CELL) + 0.5) * KB.CELL, cz = KB.z0 + (Math.floor((c.z - KB.z0) / KB.CELL) + 0.5) * KB.CELL;
    for (let k = 0; k < n; k++) v.box(cx - 0.085, top + k * KB.TK, cz - 0.085, 0.17, KB.TK - 0.008, 0.17, k === n - 1 && c.list.length - 1 > KB.TOKENS ? "#f5d76e" : c.list[k + 1].isBot ? "#8d8d98" : kLook(c.list[k + 1].name).shirt, k === n - 1 && c.list.length - 1 > KB.TOKENS);
    kPawn(v, c.list[0], cx, top + n * KB.TK, cz);
    parts.push({ box: [cx - KB.CELL / 2, top, cz - KB.CELL / 2, KB.CELL, n * KB.TK + KB.PH, KB.CELL], tip: () => fiche(kEsc(c.list[0].name), kWho(c.list[0]), ...c.list.slice(1).flatMap((p) => [`<b>${kEsc(p.name)}</b>`, ...kWho(p)])), who: c.list });
  }
  // the corners of the board, under the pawns: their name and who stands there
  const M0x = Math.min(KB.x1, Math.max(KB.x0, M.x(25))), M0z = Math.min(KB.z1, Math.max(KB.z0, M.z(0)));
  for (const [n, , c, list] of kQuads()) {
    const hiT = n === "Proches" || n === "Respectés à distance", hiA = n === "Proches" || n === "Sympas, pas fiables", x0 = hiT ? M0x : KB.x0, x1 = hiT ? KB.x1 : M0x, z0 = hiA ? M0z : KB.z0, z1 = hiA ? KB.z1 : M0z;
    if (x1 - x0 > 0.02 && z1 - z0 > 0.02) { v.box(hiT ? x1 - 0.1 : x0 + 0.02, top, hiA ? z1 - 0.1 : z0 + 0.02, 0.08, 0.008, 0.08, c, true); parts.push({ box: [x0, top - 0.04, z0, x1 - x0, 0.04, z1 - z0], tip: () => fiche(`${n} · ${list.length}`, list.length ? list.slice(0, 6).map((p) => kEsc(p.name)).join(", ") + (list.length > 6 ? `, et ${list.length - 6} autres` : "") : "") }); }
  }
  kHot(KB.hots, KUP.table, KB.x0 - 0.1, KY + 0.76, KB.z0 - 0.1, KB.x1 - KB.x0 + 0.2, 0.5 + KB.PH + KB.TK * KB.TOKENS, KB.z1 - KB.z0 + 0.2, { parts, tip: () => fiche(`La carte · ${P.length} personne${P.length > 1 ? "s" : ""}`, P.length ? [["affinité", `de ${kSigned(M.aLo)} à ${kSigned(M.aHi)}`], ["confiance", `de ${M.tLo} à ${M.tHi}`]] : "Personne pour l'instant"), click: (h) => (h.part?.who ? (h.part.who.length === 1 ? kMember(h.part.who[0]) : kEveryone(10, h.part.who)) : kEveryone()) });
  // the three closest, framed on the wall: the first in the middle and higher, the second on its left, the third on its right
  const top3 = kRanked().slice(0, 3);
  [[0, -21.55, KY + 2.4], [1, -22.95, KY + 2.15], [2, -20.15, KY + 2.15]].forEach(([rank, z, y]) => {
    const p = top3[rank], X = 9.89, Pp = 0.12;
    if (p) {
      const c = kLook(p.name), map = ["..hhhh..", ".hhhhhh.", ".hssssh.", ".sesses.", ".ssssss.", "..ssss..", "tttttttt", "tttttttt"], col = { h: c.hair, s: c.skin, e: "#1a1a20", t: c.shirt };
      map.forEach((row, r) => [...row].forEach((ch, k) => { if (ch !== ".") w.box(X - 0.02, y + 1.12 - (r + 1) * Pp, z + 0.07 + k * Pp, 0.02, Pp, Pp, col[ch]); }));
    }
    w.box(9.84, y + 1.1, z - 0.08, 0.08, 0.26, 0.26, ["#f5d76e", "#d7dbe4", "#d08a4a"][rank], !!p);
    kHot(KB.hots, KUP.table, 9.6, y, z, 0.4, 1.3, 1.1, { tip: () => (p ? fiche(`${["1ER", "2E", "3E"][rank]} · ${kEsc(p.name)}`, ["affinité", kSigned(p.affinity)], ["confiance", p.trust], p.feeling ? `« ${kEsc(p.feeling)} »` : "") : fiche(["1ER", "2E", "3E"][rank], "Personne pour l'instant")), click: () => p && kMember(p) });
  });
  // « Cette semaine »: one stretch of string per day (today on the right), a bead per change, hanging in four strands of four;
  // past 16 in a day each bead stands for more (the panel lists them all). 40 changes a week at most (the site's cap).
  const days = kWeekDays(), bparts = [];
  days.forEach((list, j) => {
    const per = Math.max(1, Math.ceil(list.length / 16)), k = Math.ceil(list.length / per);
    for (let b = 0; b < k; b++) {
      const m = list[b * per], z = -24.62 + j + 0.2 + (b % 4) * 0.2, y = KY + 1.38 - Math.floor(b / 4) * 0.19, c = kBeadCol(m);
      w.box(9.9, y + 0.12, z + 0.06, 0.01, KY + 1.55 - y - 0.12, 0.01, "#c9a66b").box(9.8, y - 0.02, z, 0.13, 0.14, 0.13, c, true);
      bparts.push({ box: [9.7, y - 0.04, z - 0.03, 0.3, 0.2, 0.19], tip: () => kMoveTip(m, per > 1 ? `et ${per - 1} autre${per > 2 ? "s" : ""} ce jour-là` : ""), m });
    }
    bparts.push({ box: [9.75, KY + 1.45, -24.62 + j, 0.25, 0.25, 1], tip: () => fiche(`${j === 6 ? "Aujourd'hui" : kDM(Date.now() - (6 - j) * 864e5)} · ${list.length} changement${list.length > 1 ? "s" : ""}`), day: j });
  });
  const M7 = K_RELATIONS.moves, up = M7.filter((m) => m.affinityDelta + m.trustDelta > 0).length;
  kHot(KB.hots, KUP.table, 9.6, KY + 0.55, -24.7, 0.4, 1.2, 7.3, { parts: bparts, tip: () => fiche(`Cette semaine · ${M7.length} changement${M7.length > 1 ? "s" : ""}`, M7.length ? [["en hausse", up], ["en baisse", M7.length - up]] : "Rien n'a bougé"), click: (h) => (h.part?.m ? kMove(h.part.m) : kWeek()) });
  KB.mesh = kOwn(KFLOOR, v); KB.wall = kOwn(null, w, "e");
};
const kBeadCol = (m) => { const s = m.affinityDelta + m.trustDelta; return s > 0 ? "#3ddc84" : s < 0 ? "#b3202f" : "#f5d76e"; };
const kStamps = (m) => [["affinité", m.affinityDelta], ["confiance", m.trustDelta]].filter(([, d]) => d).map(([n, d]) => `${n} ${kSigned(d)}`).join(" · ");
const kMoveTip = (m, ...more) => fiche(kEsc(m.name), kWhen(m.createdAt), [["affinité", m.affinityDelta], ["confiance", m.trustDelta]].filter(([, d]) => d).map(([n, d]) => [n, kSigned(d)]), `« ${kEsc(m.reason)} »`, ...more);
// the moves of the last 7 days, by day (index 6 = today), oldest first within a day
function kWeekDays() {
  const days = Array.from({ length: 7 }, () => []), d0 = new Date(); d0.setHours(0, 0, 0, 0);
  for (const m of K_RELATIONS.moves) { const t = new Date(m.createdAt), j = 6 - Math.ceil((d0 - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); if (j >= 0 && j < 7) days[j].unshift(m); }
  return days;
}

/* --- what opens on a click: the site's lists, as cards (same veil as the chronicles) --- */
const K_PAGE = 10;
function kJournal(i) {
  const pages = kPages(), N = pages.length; if (!N) return showVeil("<h2>Mon journal</h2><p>Pas encore de page.</p>");
  const R = pages[i], L = pages[i + 1], num = (p) => N - pages.indexOf(p), page = (p) => (p ? `<div class="pg"><div class="meta">${kWhen(p.createdAt)} · ${K_TAG[p.source]}</div><p>${kEsc(p.state.notes)}</p></div>` : `<div class="pg"></div>`);
  showVeil(`<h2>Mon journal</h2><div class="meta">${L ? `pages ${num(L)} et ${num(R)} sur ${N}` : `page ${num(R)} sur ${N}`}</div><div class="pages">${page(L)}${page(R)}</div><div class="nav">${i + 2 < N ? `<button data-k="old">‹ Pages d'avant</button>` : "<span></span>"}${i > 0 ? `<button data-k="new">Pages d'après ›</button>` : ""}</div>`, (el) => {
    el.querySelector('[data-k="old"]')?.addEventListener("click", () => kJournal(i + 2)); el.querySelector('[data-k="new"]')?.addEventListener("click", () => kJournal(Math.max(0, i - 2)));
  });
}
function kListVeil(key) {
  const [title, chip] = { resolutions: ["Mes résolutions", "LE SOIR"], opinions: ["Mes opinions", "LE SOIR"], runningJokes: ["Mes blagues récurrentes", "MIDI ET SOIR"] }[key], items = kNow()[key] ?? [], since = kSince(key);
  showVeil(`<span class="dr" style="background:#33333b">${chip}</span><h2>${title}</h2><div class="meta">${items.length} sur ${KCAP[key]} au plus</div>${items.map((t) => `<div class="row">${key === "resolutions" ? `<span class="stp" style="color:#b3202f">PROMIS</span>` : ""}${kEsc(t)}<small>${since(t)}</small></div>`).join("") || "<p>Rien pour l'instant.</p>"}`);
}
function kFeedback(tab, shown = K_PAGE) {
  const E = K_ESPRIT, list = tab === "pending" ? E.pending : E.reviewed, page = list.slice(0, shown), left = list.length - page.length;
  const row = (f) => { const [st, c] = tab === "pending" ? ["À LIRE", "#b3202f"] : kVerd(f); return `<div class="row"><span class="stp" style="color:${c}">${st}</span><b>${kEsc(f.author)}</b> · ${kWhen(f.createdAt)} · ${f.source === "site" ? "site" : "Discord"}${f.about ? `<small>sur « ${kEsc(f.about)} »</small>` : ""}<span class="w">${kEsc(f.content)}</span>${tab === "pending" ? `<small>je le relis ce soir à ${E.reflectionHours.evening}:00</small>` : `<small>↪ ${kEsc(f.verdictReason ?? "Lu avant que je note mes décisions.")}</small><small>relu ${kWhen(f.reviewedAt)} · version ${kLabel(f.reviewedLabel)}</small>`}</div>`; };
  showVeil(`<h2>Les retours qu'on m'a faits</h2><div class="tabs"><button data-t="pending" class="${tab === "pending" ? "on" : ""}">en attente · ${E.pending.length}</button><button data-t="reviewed" class="${tab === "reviewed" ? "on" : ""}">relus · ${E.reviewed.length}</button></div>${page.map(row).join("") || `<p>${tab === "pending" ? "Rien à relire." : "Aucun retour relu."}</p>`}${left > 0 ? `<button class="more">Afficher ${Math.min(left, K_PAGE)} de plus</button>` : ""}`, (el) => {
    el.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => kFeedback(b.dataset.t))); const m = el.querySelector(".more"); if (m) m.onclick = () => kFeedback(tab, shown + K_PAGE);
  });
}
function kVersion(i) {
  const v = K_ESPRIT.history[i], d = kDiff(i), li = (t, l) => (l.length ? `<h4>${t}</h4><ul>${l.map((x) => `<li>${kEsc(Array.isArray(x) ? `${x[0]} : ${x[1]}` : x)}</li>`).join("")}</ul>` : "");
  showVeil(`<button class="back">Toutes les versions</button><span class="dr" style="background:${K_SRC_COL[v.source]}">${K_SRC[v.source].toUpperCase()}</span><h2>Version ${kLabel(v.label)}</h2><div class="meta">${kWhen(v.createdAt)}</div><p class="cm">« ${kEsc(v.state.mood)} »</p>${d.first ? `<h4>CE QUE J'AVAIS EN TÊTE</h4><p>+ ${d.opinions} opinions, ${d.jokes} blagues</p>` : li("◆ NOUVELLES RÉSOLUTIONS", d.res) + li("+ AJOUTÉ", d.add) + li("− RETIRÉ", d.del) || "<p>Rien n'a changé dans mes listes.</p>"}`, (el) => (el.querySelector(".back").onclick = () => kVersions()));
}
// the site's « Mon histoire »: six first, then all the older ones at once
function kVersions(shown = 6) {
  const H = K_ESPRIT.history, page = H.slice(0, shown), left = H.length - page.length;
  showVeil(`<h2>Mon histoire</h2><div class="meta">${H.length} version${H.length > 1 ? "s" : ""}</div>${page.map((v, i) => `<button class="row" data-i="${i}"><b>Version ${kLabel(v.label)}</b> · ${K_SRC[v.source]} · ${kWhen(v.createdAt)}<span class="w">« ${kEsc(v.state.mood)} »</span><small>${kDiffLine(kDiff(i))}</small></button>`).join("") || "<p>Pas encore de version.</p>"}${left > 0 ? `<button class="more">Afficher les ${left} versions plus anciennes</button>` : ""}`, (el) => {
    el.querySelectorAll(".row").forEach((x) => (x.onclick = () => kVersion(+x.dataset.i))); const m = el.querySelector(".more"); if (m) m.onclick = () => kVersions(H.length);
  });
}
function kMember(p) {
  const rank = kRanked().indexOf(p), shelf = archives.shelves.find((s) => s.ds.name === p.name);
  showVeil(`<button class="back">Tout le monde</button><h2>${kEsc(p.name)}</h2><div class="meta">${p.isBot ? "bot" : `${rank ? rank + 1 + "e" : "1er"} sur ${kRanked().length} · proximité ${kClose(p)}`}</div><div class="meta">affinité ${kSigned(p.affinity)} · confiance ${p.trust}</div><div class="meta">7 jours : ${p.week || p.weekTrust ? `affinité ${kSigned(p.week)}, confiance ${kSigned(p.weekTrust)}` : "rien n'a bougé"}</div>${p.feeling ? `<p class="cm">« ${kEsc(p.feeling)} »</p>` : ""}${shelf ? `<button class="more go">Aller à son étagère</button>` : ""}`, (el) => {
    el.querySelector(".back").onclick = () => kEveryone(); const g = el.querySelector(".go"); if (g) g.onclick = () => { closeCard(); enterSt(shelf.st); };
  });
}
function kEveryone(shown = K_PAGE, only = null) {
  const all = [...(only ?? K_RELATIONS.people)].sort((a, b) => kClose(b) - kClose(a)), page = all.slice(0, shown), left = all.length - page.length, R = kRanked();
  showVeil(`<h2>${only ? "Sur la même case" : "Tout le monde"}</h2><div class="meta">${all.length} personne${all.length > 1 ? "s" : ""}</div>${page.map((p, i) => `<button class="row" data-i="${i}"><b>${p.isBot ? "bot" : R.indexOf(p) + 1 + "."} ${kEsc(p.name)}</b> · affinité ${kSigned(p.affinity)} · confiance ${p.trust} · proximité ${kClose(p)}<small>7 jours : ${p.week || p.weekTrust ? `affinité ${kSigned(p.week)}, confiance ${kSigned(p.weekTrust)}` : "rien n'a bougé"}</small>${p.feeling ? `<span class="w">« ${kEsc(p.feeling)} »</span>` : ""}</button>`).join("") || "<p>Personne pour l'instant.</p>"}${left > 0 ? `<button class="more">Afficher ${Math.min(left, K_PAGE)} de plus</button>` : ""}`, (el) => {
    el.querySelectorAll(".row").forEach((x) => (x.onclick = () => kMember(page[+x.dataset.i]))); const m = el.querySelector(".more"); if (m) m.onclick = () => kEveryone(shown + K_PAGE, only);
  });
}
function kMove(m) { showVeil(`<button class="back">Cette semaine</button><h2>${kEsc(m.name)}</h2><div class="meta">${kWhen(m.createdAt)}</div><div class="meta">${[["affinité", m.affinityDelta], ["confiance", m.trustDelta]].filter(([, d]) => d).map(([n, d]) => `<span class="stp" style="color:${d > 0 ? "#1f6a45" : "#b3202f"}">${n} ${kSigned(d)}</span>`).join("")}</div><p>${kEsc(m.reason)}</p><div class="meta">${m.sourceMessageId ? "d'après un message sur Discord" : "sans message précis"}</div>`, (el) => (el.querySelector(".back").onclick = () => kWeek())); }
function kWeek(shown = K_PAGE) {
  const M7 = K_RELATIONS.moves, page = M7.slice(0, shown), left = M7.length - page.length;
  showVeil(`<h2>Cette semaine</h2><div class="meta">${M7.length} changement${M7.length > 1 ? "s" : ""} en 7 jours</div>${page.map((m, i) => `<button class="row" data-i="${i}"><b>${kEsc(m.name)}</b> · ${kWhen(m.createdAt)} · ${kStamps(m)}<span class="w">${kEsc(m.reason)}</span></button>`).join("") || "<p>Rien n'a bougé.</p>"}${left > 0 ? `<button class="more">Afficher ${Math.min(left, K_PAGE)} de plus</button>` : ""}`, (el) => {
    el.querySelectorAll(".row").forEach((x) => (x.onclick = () => kMove(page[+x.dataset.i]))); const mm = el.querySelector(".more"); if (mm) mm.onclick = () => kWeek(shown + K_PAGE);
  });
}

/* --- live: a reflection writes a new version, a bond that moves lands on the string --- */
// called by reflect() (55-flows.js) once the mood changed: one more band, one more mask, a new page
export function kReflect() {
  const H = K_ESPRIT.history, prev = H[0], t = new Date(), evening = t.getHours() >= 17 || t.getHours() < 5, mood = MOODS[S.mood][0];
  const state = prev ? { ...prev.state, resolutions: [...(prev.state.resolutions ?? [])], opinions: [...prev.state.opinions], runningJokes: [...prev.state.runningJokes] } : { resolutions: [], opinions: [], runningJokes: [] };
  state.mood = `${mood}${prev ? "" : ", premier réveil"}`; state.icon = K_MOOD_OF[mood] ?? "neutral"; state.notes = kNote(prev ? (evening ? "reflection" : "midday") : "initial", hash(t.toISOString()));
  // a joke comes, the oldest goes when the list is full (midday may change one joke; the evening two per list)
  const j = K_JOK.find((x) => !state.runningJokes.includes(x)); if (j) { state.runningJokes.unshift(j); if (state.runningJokes.length > KCAP.runningJokes) state.runningJokes.pop(); }
  H.unshift({ version: (prev?.version ?? 0) + 1, label: (prev?.label ?? 0) + 0.5, source: prev ? (evening ? "reflection" : "midday") : "initial", createdAt: t.toISOString(), state });
  if (H.length > KCAP.versions) H.pop();
  note("esprit", `Version ${kLabel(H[0].label)} : ${mood}`); kDrawDesk(); kDrawMasks(); kDrawWall(); kDrawTapestry();
}
// a change in a relation: ±0.1 to ±0.5 on one axis or both (the analysis' scale), for 55-flows.js
export function kMoveNew() { const st = () => (Math.random() < 0.35 ? 0 : kR1((Math.random() < 0.72 ? 1 : -1) * (1 + Math.floor(Math.random() * 5)) / 10)); let ad = st(), td = st(); if (!ad && !td) ad = 0.2; return { ad, td, sum: ad + td, txt: kStamps({ affinityDelta: ad, trustDelta: td }) }; }
// the bead came in through the keep's eye: it hangs on today's stretch of string, the pawn moves on the table
export function kBead(bead, name, mv) {
  const p = K_RELATIONS.people.find((x) => x.name === name), tr = bead.userData.tr;
  if (!p) return gone(bead, `Lien avec ${name} : ${mv.txt}, noté`);
  const today = kWeekDays()[6].length, z = -24.62 + 6 + 0.2 + (today % 4) * 0.2, y = KY + 1.38 - Math.floor(Math.min(today, 15) / 4) * 0.19;
  if (tr) stage(tr, "week", "sur le fil « Cette semaine »");
  fly(bead, V(9.6, y + 0.05, z + 0.06), 1.8, 3, () => {
    K_RELATIONS.moves.unshift({ memberId: p.id, name, avatar: null, affinityDelta: mv.ad, trustDelta: mv.td, reason: kWhy(mv.sum), sourceMessageId: String(Date.now()), createdAt: new Date().toISOString() });
    if (K_RELATIONS.moves.length > KCAP.moves) K_RELATIONS.moves.pop();
    p.affinity = kR1(Math.max(-50, Math.min(50, p.affinity + mv.ad))); p.trust = kR1(Math.max(0, Math.min(50, p.trust + mv.td))); p.week = kR1(p.week + mv.ad); p.weekTrust = kR1(p.weekTrust + mv.td); p.changedAt = new Date().toISOString();
    kDrawTable(); note("link", `${name} : ${mv.txt}`); snd("bookPlace1", bead.position, 0.5); burst(bead.position, kBeadCol({ affinityDelta: mv.ad, trustDelta: mv.td }), 5, 1);
    gone(bead, `Lien avec ${name} : ${mv.txt}, sur le fil de la semaine`);
  });
}

// Assigned from other files.
export const set_kDrawTable = (v) => (kDrawTable = v);


export function init() {
/* ---------- the keep's upper floor: ARCHIVE-9's room (the site's « Caboche » page) and the table of bonds (« Relations ») ---------- */
// Up a stone stair behind the throne (three steps east along the north wall, a landing in the corner, 21 steps south along the east wall)
// to a floor over the south half of the hall, 8.3 m up. The north half stays open up to the roof, over the throne. Nothing goes under
// the keep's ground (the admins' room is down there).
// Nothing opens: downstairs the floor is a ceiling over the south half, upstairs it is the floor (storey(), 86-camera.js).

/* --- the data: shapes of GET /api/esprit (memoryOverview, packages/db/src/repositories/site-pages.ts) and GET /api/relations --- */
// Real bounds, from the code: the site loads the last 30 versions (about 15 days, two reflections a day; the table is never purged).
// A version holds at most 8 resolutions, 10 opinions, 10 running jokes (SELF_STATE_LIMITS, packages/core/src/self-state.ts): when a list
// is full the oldest goes. The mood strip is the last 8 versions. Pending feedback: no cap (5 per author per day); reviewed: the 60 newest.
// People: everyone he has a relation with, no cap. This week's changes: 7 days, 40 at most. Values here are made up.
// #n=K: K of everything, each within its real cap (layout test: 0, 3, 20, 100).
KN = (() => { const m = /(?:^|[#&])n=(\d+)/.exec(HASH); return m ? +m[1] : null; })();
K_ESPRIT = (() => {
  const n = kCount(30, KCAP.versions), at = kSlots(n), mR = kCount(6, KCAP.resolutions), mO = kCount(8, KCAP.opinions), mJ = kCount(7, KCAP.runningJokes);
  const win = (pool, k, m) => Array.from({ length: m }, (_, j) => pool[(k + j) % pool.length]);
  const L0 = 76 + (at[0]?.getHours() === 22 ? 0.5 : 0), history = [];
  let ev = 0;
  for (let i = 0; i < n; i++) {
    const t = at[i], evening = t.getHours() === 22, s = Math.floor(ev / 2), [mood, icon] = i ? K_MOODS[(i * 3 + 1) % K_MOODS.length] : [`${MOODS[S.mood][0]}, le serveur bouge beaucoup`, K_MOOD_OF[MOODS[S.mood][0]]];
    if (evening) ev++;
    // lists change in the evening (jokes at midday too); a page of the journal repeats now and then (no new notes that time)
    history.push({ version: 200 + n - i, label: L0 - i * 0.5, source: i === n - 1 && n < KCAP.versions ? "initial" : i === 9 ? "rollback" : evening ? "reflection" : "midday", createdAt: t.toISOString(),
      state: { mood, icon, notes: "", resolutions: win(K_RES, s, mR), opinions: win(K_OPI, s + 1, mO), runningJokes: win(K_JOK, Math.floor(i / 3), mJ) } });
  }
  for (let i = n - 1; i >= 0; i--) { const v = history[i]; v.state.notes = i < n - 1 && i % 4 === 2 && v.source === history[i + 1].source ? history[i + 1].state.notes : kNote(v.source, n - i); }
  // feedback: pending oldest first (read at the evening reflection), reviewed newest first with the version that read it
  const np = kCount(3), nr = kCount(9, KCAP.reviewed), who = ["Lou", "Nico", "Malik", "Jade", "Sacha", "Inès", "Kurt", "Théo"], evenings = history.filter((v) => v.source === "reflection");
  const pending = Array.from({ length: np }, (_, i) => { const [content, about] = K_FB[(i * 5) % K_FB.length]; return { id: "p" + i, author: who[i % who.length], content, about, source: i % 3 ? "discord" : "site", createdAt: new Date(Date.now() - (np - i) * Math.max(1, 20 / Math.max(np, 1)) * 36e5 * Math.max(1, np / 30)).toISOString() }; });
  const reviewed = Array.from({ length: nr }, (_, i) => { const [content, about, verdict, why] = K_FB[(i * 7 + 3) % K_FB.length], ev_ = evenings[Math.min(evenings.length - 1, Math.floor(i / 2))], rAt = ev_ ? new Date(ev_.createdAt) : new Date(Date.now() - (i + 1) * 864e5);
    return { id: "r" + i, author: who[(i * 3 + 1) % who.length], content, about, source: i % 2 ? "discord" : "site", createdAt: new Date(rAt - (3 + (i % 5)) * 36e5).toISOString(), verdict, verdictReason: why, reviewedLabel: ev_?.label ?? L0, reviewedAt: rAt.toISOString() }; });
  return { history, pending, reviewed, status: STATUS[0], version: "3.4.0 a3f9c21", reflectionHours: { midday: 12, evening: 22 }, paused: false };
})();
K_RELATIONS = (() => {
  const names = [...DOSSIERS.slice(1).map((d) => d.name), "Glyphrain", ...K_MORE].slice(0, kCount(31));
  const people = names.map((name, i) => {
    const r = rng(hash("rel" + name)), frags = DOSSIERS.find((d) => d.name === name)?.items.length ?? 1 + Math.floor(r() * 8), drift = 2 + Math.sqrt(frags) * 2.2;
    return { id: String(100 + i), name, isBot: name === "Glyphrain", avatar: null, affinity: kR1(Math.max(-50, Math.min(50, (r() * 2 - 0.55) * drift))), trust: kR1(Math.max(0, Math.min(50, 25 + (r() * 2 - 0.7) * drift * 0.8))), feeling: r() < 0.8 ? pick(K_FEEL, r) : null, week: 0, weekTrust: 0, changedAt: null };
  });
  // the week's changes: ±0.1 to ±0.5 per axis and per event (prompts/analysis.ts), newest first
  const nm = people.length ? kCount(14, KCAP.moves) : 0, rr = rng(77), moves = [];
  for (let k = 0; k < nm; k++) {
    const p = people[Math.floor(rr() ** 1.6 * people.length)], st = () => (rr() < 0.35 ? 0 : kR1((rr() < 0.7 ? 1 : -1) * (1 + Math.floor(rr() * 5)) / 10));
    let ad = st(), td = st(); if (!ad && !td) ad = 0.2;
    moves.push({ memberId: p.id, name: p.name, avatar: null, affinityDelta: ad, trustDelta: td, reason: kWhy(ad + td, rr), sourceMessageId: rr() < 0.7 ? String(1e17 + k) : null, createdAt: new Date(Date.now() - ((k + rr() * 0.8) / nm) * 6.9 * 864e5).toISOString() });
  }
  for (const m of moves) { const p = people.find((x) => x.id === m.memberId); p.week = kR1(p.week + m.affinityDelta); p.weekTrust = kR1(p.weekTrust + m.trustDelta); p.changedAt ??= m.createdAt; }
  people.sort((a, b) => b.affinity - a.affinity);
  return { people, moves };
})();
KY = KU.y + 0.04;
KFLOOR = (() => {
  const v = new Vox(), wood = "#4a2f18", dark = "#3a2a18", y = KU.y;
  v.box(-10, y - 0.3, -27, 20, 0.28, 12, wood).box(8.4, y - 0.3, -28.4, 1.6, 0.28, 1.4, wood);
  for (let x = 0; x < 20; x++) v.top(-10 + x, y, -27, 1, 12, ["#7a5a3a", "#6b4f32", "#74552f"][x % 3]);
  v.top(8.4, y, -28.4, 1.6, 1.4, "#6b4f32");
  // seen from below (at the stations of the throne hall the floor stays): a beam along the edge, four joists
  v.box(-10, y - 0.7, -27.05, 20, 0.4, 0.45, dark); for (const x of [-6.6, -2.6, 1.4, 5.4]) v.box(x, y - 0.58, -26.6, 0.3, 0.28, 11.6, dark);
  kSolid(-10, y - 0.3, -27, 20, 0.3, 12); kSolid(8.4, y - 0.3, -28.4, 1.6, 0.3, 1.4);
  // the rail along the edge (open over the throne hall) and along the landing; too high to jump (a jump lifts you 1.56)
  for (let x = -9.85; x < 8.3; x += 0.95) v.box(x, y, -27, 0.12, 0.9, 0.12, wood);
  v.box(-10, y + 0.9, -27.04, 18.56, 0.12, 0.2, "#6b4527").box(-10, y + 0.14, -27, 18.4, 0.08, 0.12, wood);
  v.box(8.42, y, -28.36, 0.12, 0.9, 0.12, wood).box(8.4, y + 0.9, -28.4, 0.16, 0.12, 1.42, "#6b4527");
  kSolid(-10, y, -27.06, 18.56, 2, 0.24); kSolid(8.4, y, -28.4, 0.2, 2, 1.4);
  // two rugs: his room (west), the table of bonds (east)
  for (const [x, z, w, d, c] of [[-8.4, -23.6, 6, 5, "#3d2a4f"], [2.4, -24.4, 4.2, 6.8, "#26404f"]]) v.top(x, KY + 0.02, z, w, d, "#d9b84a").top(x + 0.25, KY + 0.03, z + 0.25, w - 0.5, d - 0.5, c);
  // his bed in the south-west corner, head to the wall
  v.box(-9.6, KY, -17.6, 1.6, 0.38, 2.5, "#5a3a1e").box(-9.52, KY + 0.38, -17.52, 1.44, 0.18, 2.36, "#e9e4d6").box(-9.55, KY + 0.5, -17.56, 1.5, 0.14, 1.5, "#8a1f2b").box(-9.3, KY + 0.56, -15.8, 1.0, 0.16, 0.48, "#f3f0e7");
  v.box(-9.66, KY, -15.14, 1.72, 1.25, 0.12, wood).box(-9.66, KY, -17.72, 1.72, 0.62, 0.12, wood).box(-9.66, KY + 1.25, -15.18, 1.72, 0.1, 0.18, "#6b4527");
  kSolid(-9.66, y, -17.72, 1.72, 0.75, 2.6);
  // his writing desk under the window, a chair; the feedback table with its two trays, beside it
  v.box(-7, KY + 0.74, -16.15, 2.4, 0.1, 1.1, "#6b4527"); for (const [a, b] of [[0.06, 0.06], [2.18, 0.06], [0.06, 0.88], [2.18, 0.88]]) v.box(-7 + a, KY, -16.15 + b, 0.16, 0.74, 0.16, wood);
  v.box(-7, KY + 0.84, -15.34, 2.4, 0.5, 0.26, "#5a3a1e").box(-6.9, KY + 0.9, -15.36, 0.5, 0.36, 0.03, "#2b2b35").box(-5.1, KY + 0.9, -15.36, 0.5, 0.36, 0.03, "#2b2b35");
  v.box(-4.95, KY + 0.84, -15.9, 0.14, 0.12, 0.14, "#16161c").box(-4.88, KY + 0.96, -15.84, 0.03, 0.42, 0.03, "#e9e9ee"); candle(-6.85, KY + 0.84, -15.75, v);
  v.box(-6.1, KY + 0.42, -17.05, 0.6, 0.08, 0.6, "#6b4527").box(-6.1, KY + 0.5, -17.1, 0.6, 0.72, 0.08, "#5a3a1e"); for (const [a, b] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) v.box(-6.1 + a, KY, -17.05 + b, 0.1, 0.42, 0.1, wood);
  kSolid(-7, y, -16.15, 2.4, 0.95, 1.15); kSolid(-6.1, y, -17.1, 0.6, 0.5, 0.65);
  v.box(-4.1, KY + 0.58, -16.1, 1.8, 0.08, 1, "#6b4527"); for (const [a, b] of [[0.05, 0.05], [1.6, 0.05], [0.05, 0.8], [1.6, 0.8]]) v.box(-4.1 + a, KY, -16.1 + b, 0.15, 0.58, 0.15, wood);
  for (const x of [-4, -3.1]) v.box(x, KY + 0.66, -15.95, 0.75, 0.04, 0.7, "#3a3a44").box(x, KY + 0.7, -15.95, 0.75, 0.12, 0.04, "#3a3a44").box(x, KY + 0.7, -15.29, 0.75, 0.12, 0.04, "#3a3a44").box(x, KY + 0.7, -15.95, 0.04, 0.12, 0.7, "#3a3a44").box(x + 0.71, KY + 0.7, -15.95, 0.04, 0.12, 0.7, "#3a3a44");
  kSolid(-4.1, y, -16.1, 1.8, 0.8, 1);
  // the table of bonds: a board 2.2 × 4.4 (trust across, affinity along: the two scales of the site's map are 50 and 100 wide)
  v.box(3.4, KY + 0.76, -23.2, 2.2, 0.1, 4.4, wood).box(3.5, KY + 0.86, -23.1, 2, 0.02, 4.2, "#e0d6b8");
  for (const [a, b] of [[0.05, 0.05], [1.95, 0.05], [0.05, 4.15], [1.95, 4.15], [0.05, 2.1], [1.95, 2.1]]) v.box(3.4 + a, KY, -23.2 + b, 0.2, 0.76, 0.2, dark);
  kSolid(3.4, y, -23.2, 2.2, 0.9, 4.4);
  // a storey of the keep (86-camera.js): the camera stays on your side of each slab
  storey(keep, [-10, y - 0.3, -27, 10, y, -15]); storey(keep, [8.4, y - 0.3, -28.4, 10, y, -27]);
  return add(v.build());
})();
// the stair (stone, always there): solid at the foot, then steps set into the east wall, each a slab, with the floor free below them
// once they clear your head (2.4 m: you are 1.9 tall, plus a step you would climb onto)
{
  const v = new Vox(), r = KU.rise, t = KU.run, SLAB = 0.35;
  const step = (x, z, w, d, top, k) => { const y0 = top > 2.4 ? top - SLAB : 0; v.box(x, y0, z, w, top - 0.07 - y0, d, k % 2 ? "#7a7a86" : "#84848f").box(x - 0.04, top - 0.07, z, w + 0.04, 0.07, d, "#b4b4be").top(x - 0.04, top + 0.004, z, w + 0.04, 0.06, "#5f5f69"); kSolid(x, y0, z, w, top - y0, d); };
  step(6.6, -39, 0.6, 1.6, r, 0); step(7.2, -39, 0.6, 1.6, 2 * r, 1); step(7.8, -39, 2.2, 1.6, 3 * r, 2);
  for (let k = 0; k < 21; k++) step(8.4, -37.4 + k * t, 1.6, t, (4 + k) * r, k + 1);
  // its rail, on the open side of the flight: a baluster under every piece of the handrail (they are stepped: one with no post hung in the air), a thicker post every third
  for (let k = 2; k < 21; k++) { const z = -37.4 + k * t, top = (4 + k) * r; v.box(8.42, top + 0.88, z, 0.16, 0.1, t + 0.01, "#6b4527"); v.box(k % 3 === 2 ? 8.44 : 8.46, top, z + t / 2 - (k % 3 === 2 ? 0.06 : 0.04), k % 3 === 2 ? 0.12 : 0.08, 0.9, k % 3 === 2 ? 0.12 : 0.08, "#4a2f18"); kSolid(8.4, top, z, 0.2, 2, t); }
  add(v.build());
}
// what hangs on the walls for good: the cork board, the two garlands, the tapestry's rod (west); the mask shelf and the letter box (south); three frames and the string (east)
{
  const w = new Vox(), s = new Vox(), e = new Vox(), Y = KY;
  w.box(-9.98, Y + 0.95, -26.8, 0.06, 2.1, 3.8, "#8a6a3a").box(-9.99, Y + 0.9, -26.85, 0.1, 0.08, 3.9, "#4a2f18").box(-9.99, Y + 3.05, -26.85, 0.1, 0.08, 3.9, "#4a2f18");
  for (const yy of [Y + 3.15, Y + 2.25]) w.box(-9.95, yy, -18.4, 0.04, 0.04, 3.05, "#c9a66b");
  w.box(-9.95, Y + 6.32, -26.95, 0.12, 0.12, 11.7, "#d9b84a").box(-9.97, Y + 6.22, -27.05, 0.2, 0.3, 0.14, "#b8862e");
  s.box(-9.6, Y + 2.46, -15.2, 6.5, 0.06, 0.2, "#5a3a1e");
  s.box(-3.95, Y + 1.2, -15.22, 0.5, 0.55, 0.22, "#b3202f").box(-3.85, Y + 1.6, -15.24, 0.3, 0.05, 0.03, "#16161c").box(-3.98, Y + 1.75, -15.24, 0.56, 0.08, 0.26, "#8a1f2b");
  for (const [z, y] of [[-22.95, Y + 2.15], [-21.55, Y + 2.4], [-20.15, Y + 2.15]]) e.box(9.92, y, z, 0.07, 1.3, 1.1, "#d9b84a").box(9.9, y + 0.08, z + 0.08, 0.03, 1.14, 0.94, "#16161c");
  e.box(9.9, Y + 1.55, -24.62, 0.04, 0.04, 7.24, "#c9a66b");
  for (let j = 0; j <= 7; j++) e.box(9.86, Y + 1.5, -24.65 + j, 0.1, 0.14, 0.1, "#d9b84a");
  for (let j = 0; j < 7; j++) e.box(9.88, Y + 1.62, -24.2 + j, 0.04, 0.16, 0.1, j === 6 ? "#f5d76e" : "#e9e4d6", j === 6);
  kOwn(null, w, "w"); kOwn(null, s, "s"); kOwn(null, e, "e");
}

/* --- the four « postes » upstairs (and those of the throne hall only from below) --- */
for (const st of keep.stations) st.on ??= () => !kUp();
KUP.desk = station(keep, "Le bureau d'ARCHIVE-9", V(-5.6, KU.y + 3.2, -22.6), V(-5.6, KU.y + 1.4, -15.6), { on: kUp, mark: V(-5.6, KU.y + 2.1, -16.3), log: "esprit", line: "", detail: () => kState() });
KUP.wall = station(keep, "Le mur de la chambre", V(-3.4, KU.y + 2.4, -21), V(-9.9, KU.y + 2, -21), { on: kUp, mark: V(-9.2, KU.y + 3.7, -21.2), line: "Quand une liste est pleine, la plus ancienne s'en va.", chart: () => [["résolutions", kNow().resolutions?.length ?? 0, "#f3f0e7"], ["opinions", kNow().opinions.length, "#d9b84a"], ["blagues", kNow().runningJokes.length, "#ff9b3d"]] });
KUP.tapestry = station(keep, "La tapisserie de son histoire", V(-3, KU.y + 5.3, -21), V(-9.9, KU.y + 5.1, -21), { on: kUp, mark: V(-9.3, KU.y + 6.9, -21), log: "esprit", line: "" });
KUP.table = station(keep, "La table des liens", V(-0.6, KU.y + 4.2, -21), V(6.6, KU.y + 1.2, -21), { on: kUp, mark: V(4.5, KU.y + 2.2, -21), log: "link", line: "", chart: () => kQuads().map(([n, , c, list]) => [n, list.length, c]) });
KUP.list = [KUP.desk, KUP.wall, KUP.tapestry, KUP.table];
K_GRID = { res: { z1: -23.1, cols: 4, pitch: 0.88, w: 0.74, cap: KCAP.resolutions }, opi: { z1: -18.75, cols: 5, pitch: 0.78, w: 0.66, cap: KCAP.opinions } };
KT.fit = Math.floor((KT.z0 + 26.95) / KT.pitch);

/* --- in place: the room's line, what he says at each « poste », the place's name upstairs --- */
kDrawDesk(); kDrawMasks(); kDrawWall(); kDrawTapestry(); kDrawTable();
{ const was = keep.role; keep.role = () => (kUp() ? "sa chambre, et ce qu'il pense de chacun" : `${was()}. Sa chambre est en haut de l'escalier, derrière le trône`); }
// the floor has its own name when you come up (a sub-zone that only holds above the floor; first in the list, so it wins over the keep)
{ const kz = subById.keep?.zone; if (kz) { const s = { id: "keep-room", name: "La chambre d'ARCHIVE-9", b: keep, zone: kz, shape: (p) => p.y > KU.y - 1.2 && p.x > keep.x0 && p.x < keep.x0 + keep.w && p.z > keep.z0 && p.z < keep.z0 + keep.d }; SUBS.unshift(s); kz.subs.push(s); subById[s.id] = s; } }

/* --- test hooks: up (you at the top of the stair), up=J (the J-th « poste » upstairs: 0 desk, 1 wall, 2 tapestry, 3 table), keepfree, n=K,
   klive, kv=NAME (opens a card: journal, pending, reviewed, resolutions, opinions, runningJokes, version, versions, everyone, member, move, week) --- */
// keepfree: where you can stand in the keep (your middle, 35 cm from anything), on a 25 cm grid, in body[data-keepfree]:
// the ground floor without the stair (v4), with it, and the upper floor
{
  const u = /(?:^|[#&])up(?:=(\d))?(?:&|$)/.exec(HASH);
  const kv = /(?:^|[#&])kv=(\w+)/.exec(HASH)?.[1], P0 = K_RELATIONS.people[0], M0 = K_RELATIONS.moves[0];
  const KV = { journal: () => kJournal(0), pending: () => kFeedback("pending"), reviewed: () => kFeedback("reviewed"), resolutions: () => kListVeil("resolutions"), opinions: () => kListVeil("opinions"), runningJokes: () => kListVeil("runningJokes"), version: () => kVersion(0), versions: () => kVersions(), everyone: () => kEveryone(), member: () => P0 && kMember(P0), move: () => M0 && kMove(M0), week: () => kWeek() };
  if (kv && KV[kv]) after(0.1, KV[kv]);
  // klive: one reflection and one bond that moves, right away; what came of them in body[data-klive] 8 s later
  if (/(?:^|[#&])klive(?:&|$)/.test(HASH)) after(0.1, () => {
    const was = { moves: K_RELATIONS.moves.length, label: K_ESPRIT.history[0]?.label }, rnd = Math.random; reflect(); Math.random = () => 0.1; try { events(); } finally { Math.random = rnd; }
    after(8, () => (document.body.dataset.klive = JSON.stringify({ was, moves: K_RELATIONS.moves.length, label: K_ESPRIT.history[0]?.label, today: kWeekDays()[6].length, link: LOG.link?.[0], esprit: LOG.esprit?.[0] })));
  });
  if (u) { player.position.set(9.2, KU.y, -25.6); player.rotation.y = 0; if (u[1] != null) after(0.05, () => enterSt(KUP.list[+u[1]])); }
  if (HASH.includes("keepfree")) after(0.05, () => {
    const C = 0.25, area = (y, inside, skip) => { let n = 0, all = 0; for (let x = -10 + C / 2; x < 10; x += C) for (let z = -39 + C / 2; z < -15; z += C) { if (!inside(x, z)) continue; all++; if (![...nearSolids(x, z), ...dyn].some((q) => !skip.has(q) && hitsBody(q, x, z, y))) n++; } return [all * C * C, n * C * C]; };
    const none = new Set(), up = (x, z) => (z > -27 && z < -15) || (x > 8.4 && z > -28.4 && z < -27);
    const [g, before] = area(0, () => true, K_SOL), [, after_] = area(0, () => true, none), [u0, upFree] = area(KU.y, up, none);
    document.body.dataset.keepfree = JSON.stringify({ ground_m2: g, ground_free_v4: before, ground_free_now: after_, up_m2: u0, up_free: upFree, stations_up: KUP.list.length, stations_ground: keep.stations.length - KUP.list.length });
  });
}
}
