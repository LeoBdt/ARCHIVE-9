import { DEVTOOLS, hash } from "../engine/boot.js";
import { fromSnapshot } from "./snapshot.js";

/* ---------- data: what the world is built from. Filled by init() from the site's snapshot (snapshot.js) ---------- */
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
  ignored: { label: "ignoré", col: "#8d8d98" },
  silent: { label: "lu sans réponse", col: "#e9e9ee" },
  replied: { label: "répondu", col: "#ff4757" },
  reacted: { label: "réaction", col: "#f5d76e" },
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
export const STATUS = [""]; // what it says it does
export const MOODS = [["inconnue", "#6b6b75", "neutral"]]; // [mood, colour, face]
export let SKILLS; // n, permanent: how many are always on
export const WELL = { wish: 0, gap: 0 };
// extra data for the v3 rooms (same shapes as the site: skills, actions, files, voice, health)
export let SKILL_NAMES;
export let SKILL_IDS;
export const TOOLS = []; // [tool, how many times today]: those it uses most
export const FILES = []; // the last ones it made today, the newest last
export const TOOLS_SHOWN = 6; // the places on the table of orders
export let VOICE; // [name, who is there, how many when nobody says who]
export const HEALTH = []; // [what, its state in words]
export const VERSIONS = [];
export let RELEASES; // { kind, label, createdAt, changes } newest first: what the house of chronicles is furnished with
export let MIND; // the versions of its self state, its lists and the feedback, in counts: what the keep's upper floor is furnished with
export let BONDS; // people: { id, name, isBot, affinity, trust, week, weekTrust }; moves, the last 7 days: { memberId, name, affinityDelta, trustDelta, createdAt }
export let CHAINS; // by task: its models, { id, calls, fallbacks } over 30 days
export let PAUSES; // links the bot skips: { id, reason, until }
export let TOKEN_PASS;
export let COSTS; // whose replies cost most over 14 days: { name, costUsd, replies }
export const TIDY = { move: 0, merge: 0, delete: 0 }; // today
export const SEEN = { images: 0, web: 0, voice: 0, files: 0 }; // today
// the server's own history (messages, guild members, profile_facts, ai_usage)
export let SERVER; // first, last, busiest, oldest: ready to be read; firstAt: ms
export let BURIED; // what the tidying took out for good: { dryRun, newest: its rows, days: [{ day, count }], merges: { done, today, waiting }, waiting } (world/graveyard.js)
export let GUESTS; // the last things players found: { memberId, who, kind, id }, newest first; a secret has no id
export let MILES; // the steps its counts went past: { kind, value, at, big }, oldest first
export let REPLIES_STEP; // the replies of a day that make one more
export let BORN_AT; // ms: its first self state (null: not born yet)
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
// what is counted since midnight, and what is read again while you play
function counters(w) {
  ({ fallbacks: FALLBACKS, MIND, BONDS, PAUSES, TOKEN_PASS, COSTS, BURIED, GUESTS, MILES, REPLIES_STEP, BORN_AT } = w);
  SEEN.images = w.images; SEEN.voice = w.welcomes; SEEN.web = w.webSearches; SEEN.files = w.printed;
  Object.assign(TIDY, w.tidy); WELL.wish = w.notebook.wishes; WELL.gap = w.notebook.gaps; STATUS[0] = w.status; MOODS[0] = w.mood;
  FILES.splice(0, FILES.length, ...w.FILES); HEALTH.splice(0, HEALTH.length, ...w.HEALTH); VERSIONS.splice(0, VERSIONS.length, ...w.VERSIONS);
}
function fill(w) {
  ({ NAMES, SERVER_ID, at: READ_AT } = w);
  ({ CH, PEOPLE, BOTS, PRIVATE, TALKING, VOICE, DRAWERS, DRAWER_KEYS, DRAWER_OWNERS, DOSSIERS, DEC, TASKS, OTHER_TASKS, PASS_CALLS, SKILLS, SKILL_NAMES, SKILL_IDS, RELEASES, SERVER, CHAINS } = w);
  TOOLS.splice(0, TOOLS.length, ...w.TOOLS); counters(w);
}

/* --- the same, read again while you play: what holds a number keeps its object, since the world's pieces hold it too. Returns the reading --- */
export function readAgain(snapshot, kept) {
  const w = fromSnapshot(snapshot, kept);
  ({ NAMES, at: READ_AT } = w); counters(w);
  Object.assign(DEC, w.DEC); Object.assign(PASS_CALLS, w.PASS_CALLS); Object.assign(SKILLS, w.SKILLS); Object.assign(SERVER, w.SERVER);
  SKILL_NAMES.splice(0, SKILL_NAMES.length, ...w.SKILL_NAMES); SKILL_IDS.splice(0, SKILL_IDS.length, ...w.SKILL_IDS);
  for (const t of TASKS) { const n = w.TASKS.find((x) => x.id === t.id); t.spent = n?.spent ?? 0; t.cap = n?.cap ?? null; }
  for (const k in OTHER_TASKS) OTHER_TASKS[k] = w.OTHER_TASKS[k];
  // a tool keeps its place on the table, at 0 once the site no longer counts it: another one shows if there is room
  const read = new Map(w.TOOLS);
  for (const t of TOOLS) { t[1] = read.get(t[0]) ?? 0; read.delete(t[0]); }
  for (const [tool, n] of read) if (TOOLS.length < TOOLS_SHOWN) TOOLS.push([tool, n]);
  for (const v of VOICE) { const n = w.VOICE.find((x) => x[3] === v[3]); v[1].splice(0, v[1].length, ...(n?.[1] ?? [])); v[2] = n?.[2] ?? 0; }
  return w;
}
