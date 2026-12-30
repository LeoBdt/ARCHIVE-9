import { DEVTOOLS, hash } from "../engine/boot.js";
import { fromSnapshot, removedList } from "./snapshot.js";

/* ---------- data: what the world is built from. Filled by init() from the site's snapshot (snapshot.js); what has a value here is still made up ---------- */
export let BOTS;
// everyone the site lists: { id, name, bot, inGuild, last: { c, ago } or null }
export let PEOPLE;
// { id, name, cat, n: messages, hp, hb: last hour people and bots, lively: livelier than usual (90 d same hour), here: in the last 45 min, newest first, ago: minutes since their last message, hereId: their ids }
// in the order they were first listened to
export let CH;
export let PRIVATE; // how many, never named
export let TALKING;
// decisions of today, by outcome (table decisions)
export let DEC;
export const OUT = {
  ignored: { label: "ignoré", col: "#8d8d98", reasons: ["personne ne lui parle", "suite d'échange entre eux", "une blague entre eux, il reste dehors", "on parle de lui, pas à lui", "rien à ajouter"] },
  silent: { label: "lu sans réponse", col: "#e9e9ee", reasons: ["la question est déjà réglée", "lu, rien à ajouter d'utile"] },
  replied: { label: "répondu", col: "#ff4757", reasons: ["on lui parle", "mention", "dans AGENTS, il répond librement", "réponse à son message"] },
  reacted: { label: "réaction", col: "#f5d76e", reasons: ["une réaction suffit"] },
};
// dossiers with their fragments (profile_facts), drawers = categories
export let DRAWERS;
export let DRAWER_KEYS; // their keys on the site, in the same order
export let DRAWER_OWNERS; // whose dossier each is in, when it is in one only; null: in all
// { id, name, changedAt: in ms, items: the drawer of each fragment }. The server's own first, then in the order they were opened (a shelf keeps its place)
export let DOSSIERS;
// ai_usage of the last 24 h by task, with its cap (null: none); at: where its coin comes from. OTHER_TASKS: those without a column
export let TASKS;
export let OTHER_TASKS;
export let PASS_CALLS; // Token Pass calls of the last 24 h: cost 0, the subscription pays
export const STEPS = ["purge", "vecteurs", "résumés", "analyse", "réflexion", "rangement"];
// the first of each is the one now, the others are the design's, for the development's made-up reflections. MOODS: [mood, colour, face]
export const STATUS = ["Je relis la soirée de #blabla, il y a du lourd sur le sondage du vocal.", "Je range les dossiers de Nico et Lou, ils se ressemblent trop.", "Je compte les messages : record pas battu, mais pas loin.", "J'attends que #tech se calme pour lire leur débat sur les alims."];
export const MOODS = [["curieux", "#1d4f7a", "curious"], ["content", "#1f6a45", "neutral"], ["fatigué", "#6b6b75", "tired"], ["amusé", "#7a5400", "amused"]];
export let SKILLS; // n, permanent: how many are always on
export const WELL = { wish: 0, gap: 0 };
// extra data for the v3 rooms (same shapes as the site: skills, actions, files, voice, health)
export let SKILL_NAMES;
export let SKILL_IDS;
export const TOOLS = [["makeFile", 4], ["searchWeb", 11], ["createPoll", 2], ["renameChannel", 1], ["addReaction", 27], ["setReminder", 6]];
export const FILES = ["regles-du-vocal.pdf", "resume-soiree-19-12.pdf", "tier-list-grille-pains.pdf", "planning-raid.pdf"];
export let VOICE; // [name, who is there, how many when nobody says who]
export const HEALTH = [["Discord", "connecté"], ["Base", "12 ms"], ["Modèles", "4 sur 4 répondent"]];
export let VERSIONS;
export let RELEASES; // { kind, label, createdAt, changes } newest first: what the house of chronicles is furnished with
export let MIND; // the versions of its self state, its lists and the feedback, in counts: what the keep's upper floor is furnished with
export let BONDS; // people: { id, name, isBot, affinity, trust, week, weekTrust }; moves, the last 7 days: { memberId, name, affinityDelta, trustDelta, createdAt }
export let CHAINS; // by task: its models, { id, calls, fallbacks } over 30 days
export let PAUSES; // links the bot skips: { id, reason, until }
export let TOKEN_PASS;
export let COSTS; // whose replies cost most over 14 days: { name, costUsd, replies }
export const TIDY = { move: 0, merge: 0, delete: 0 }; // today
export const SEEN = { images: 0, web: 0, voice: 0 }; // today
// the server's own history (messages, guild members, profile_facts, ai_usage)
export let SERVER; // first, last, busiest, oldest: ready to be read; firstAt: ms
// what the tidying removed for good (fact_operations: delete), oldest first: the count is real, not the refs nor the dates
const REMOVED_SAMPLE = [["Q7M2XK", "3 nov."], ["B4T9WD", "3 nov."], ["H8R5NA", "9 nov."], ["Z2KD6P", "14 nov."], ["M5XW3T", "14 nov."], ["E9GJ7C", "21 nov."], ["T3NB8Y", "28 nov."], ["W6PH4R", "2 déc."], ["C8VL2M", "5 déc."], ["J4TQ9S", "9 déc."], ["R7DK5X", "12 déc."], ["N2WG8B", "16 déc."], ["Y5MC3H", "18 déc."], ["K9ZT6E", "19 déc."]];
export let REMOVED;
export let FALLBACKS; // since midnight: { task, id, count, last: { at, why } }
export let NAMES; // everyone's name in the game, by id
// what someone's looks and habits are drawn from: their id, so that another name leaves them the same. A made-up server's are drawn from the names
export function seedOf(name) {
  if (DEVTOOLS.seed) return DEVTOOLS.seed(name); if (SEEDS.has(name)) return SEEDS.get(name);
  for (const [id, n] of NAMES) if (n === name) { SEEDS.set(name, hash(id)); return SEEDS.get(name); } return hash(name);
}
const SEEDS = new Map();
export let SERVER_ID; // the server's own dossier goes by it
export let READ_AT; // when the site worked all this out (ms)

export function init(snapshot) {
fill(fromSnapshot(snapshot));
}
function fill(w) {
({ NAMES, SERVER_ID, at: READ_AT, fallbacks: FALLBACKS } = w);
({ CH, PEOPLE, BOTS, PRIVATE, TALKING, VOICE, DRAWERS, DRAWER_KEYS, DRAWER_OWNERS, DOSSIERS, DEC, TASKS, OTHER_TASKS, PASS_CALLS, SKILLS, SKILL_NAMES, SKILL_IDS, VERSIONS, RELEASES, SERVER, MIND, BONDS, CHAINS, PAUSES, TOKEN_PASS, COSTS } = w);
REMOVED = removedList(w.removed, REMOVED_SAMPLE); SEEN.images = w.images; SEEN.voice = w.welcomes; SEEN.web = w.webSearches; Object.assign(TIDY, w.tidy); WELL.wish = w.notebook.wishes; WELL.gap = w.notebook.gaps; STATUS[0] = w.status; MOODS[0] = w.mood;
}

/* --- the same, read again while you play: what holds a number keeps its object, since the world's pieces hold it too. Returns the reading --- */
export function readAgain(snapshot, kept) {
  const w = fromSnapshot(snapshot, kept);
  ({ NAMES, at: READ_AT, fallbacks: FALLBACKS, MIND, BONDS, PAUSES, TOKEN_PASS, COSTS } = w);
  Object.assign(DEC, w.DEC); Object.assign(PASS_CALLS, w.PASS_CALLS); Object.assign(TIDY, w.tidy); Object.assign(SKILLS, w.SKILLS); Object.assign(SERVER, w.SERVER);
  SKILL_NAMES.splice(0, SKILL_NAMES.length, ...w.SKILL_NAMES); SKILL_IDS.splice(0, SKILL_IDS.length, ...w.SKILL_IDS);
  for (const t of TASKS) { const n = w.TASKS.find((x) => x.id === t.id); t.spent = n?.spent ?? 0; t.cap = n?.cap ?? null; }
  for (const k in OTHER_TASKS) OTHER_TASKS[k] = w.OTHER_TASKS[k];
  SEEN.images = w.images; SEEN.voice = w.welcomes; SEEN.web = w.webSearches; WELL.wish = w.notebook.wishes; WELL.gap = w.notebook.gaps; STATUS[0] = w.status; MOODS[0] = w.mood;
  return w;
}
