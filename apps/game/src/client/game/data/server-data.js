import { hash } from "../engine/boot.js";

/* ---------- data: shapes of the real tables, values made up (volumes of 20/12) ---------- */
export const BOTS = new Set(["Glyphrain", "Cum Slayer"]);
// [name, category, messages, last hour people, last hour bots, livelier than usual (90 d same hour), here in the last 45 min: [who, minutes since their last message], newest first]
// prod: /api/royaume (royaumeStats: channels[].n, lastHour, usual, here[].at)
export let CH;
export const PRIVATE = 3; // never named
// decisions of today, by outcome (table decisions)
export const DEC = { ignored: 912, silent: 64, replied: 158, reacted: 27, offline: 0 };
export const OUT = {
  ignored: { label: "ignoré", col: "#8d8d98", reasons: ["personne ne lui parle", "suite d'échange entre eux", "une blague entre eux, il reste dehors", "on parle de lui, pas à lui", "rien à ajouter"] },
  silent: { label: "lu sans réponse", col: "#e9e9ee", reasons: ["la question est déjà réglée", "lu, rien à ajouter d'utile"] },
  replied: { label: "répondu", col: "#ff4757", reasons: ["on lui parle", "mention", "dans AGENTS, il répond librement", "réponse à son message"] },
  reacted: { label: "réaction", col: "#f5d76e", reasons: ["une réaction suffit"] },
};
// dossiers with their fragments (profile_facts), drawers = categories
export const DRAWERS = [["Blagues internes", "#8a2a33"], ["Anecdotes", "#1d4f7a"], ["Goûts", "#1f6a45"], ["Travail", "#7a5400"], ["Liens", "#5a3a1e"], ["Projets", "#3d2a4f"], ["Santé", "#26404f"]];
// about thirty members have a dossier: a few talk a lot, most have a handful of fragments. In the order the dossiers were opened (a shelf keeps its place)
export let DOSSIERS;
// ai_usage of today by task; budgets = packages/core/src/budgets.ts defaults
export const TASKS = [
  { id: "triage", label: "tri", spent: 0.043, cap: 0.2, at: "tri" },
  { id: "reply", label: "réponses", spent: 0.31, cap: 1, at: "keep" },
  { id: "analysis", label: "analyse", spent: 0.046, cap: 0.1, at: "atelier" },
  { id: "vision", label: "images", spent: 0.012, cap: 0.1, at: "keep" },
  { id: "reflection", label: "réflexion", spent: 0.021, cap: null, at: "keep" },
  { id: "embedding", label: "vecteurs", spent: 0.002, cap: null, at: "atelier" },
];
export const PASS_CALLS = { n: 212 }; // Token Pass calls today: cost 0, the subscription pays
export const STEPS = ["purge", "vecteurs", "résumés", "analyse", "réflexion", "rangement"];
export const STATUS = ["Je relis la soirée de #blabla, il y a du lourd sur le sondage du vocal.", "Je range les dossiers de Nico et Lou, ils se ressemblent trop.", "Je compte les messages : record pas battu, mais pas loin.", "J'attends que #tech se calme pour lire leur débat sur les alims."];
export const MOODS = [["curieux", "#1d4f7a"], ["content", "#1f6a45"], ["fatigué", "#6b6b75"], ["amusé", "#7a5400"]];
export const SKILLS = { n: 23 };
export const WELL = { wish: 7, gap: 12 };
// extra data for the v3 rooms (same shapes as the site: skills, actions, files, voice, health)
export const SKILL_NAMES = ["météo", "tier-list", "rappel", "dé", "sondage-vocal", "résumé-soirée", "anniversaires", "traduction-glyphrain", "pile-ou-face", "citation-du-jour", "wrapped", "compte-à-rebours", "recette", "blague-du-grille-pain", "qui-est-en-vocal", "classement", "horoscope-bidon", "minuteur", "définition", "note-de-frais", "playlist", "quiz", "planning-raid"];
export const TOOLS = [["makeFile", 4], ["searchWeb", 11], ["createPoll", 2], ["renameChannel", 1], ["addReaction", 27], ["setReminder", 6]];
export const FILES = ["regles-du-vocal.pdf", "resume-soiree-19-12.pdf", "tier-list-grille-pains.pdf", "planning-raid.pdf"];
export const VOICE = [["Vocal 1", ["Lou", "Jade", "Kurt"]], ["Vocal 2", []]];
export const HEALTH = [["Discord", "connecté"], ["Base", "12 ms"], ["Modèles", "4 sur 4 répondent"]];
export const VERSIONS = [["cœur", "3.4 « Ambre »"], ["site", "2.9"], ["écran", "1.6"]];
export const TIDY = { move: 6, merge: 3, delete: 2 };
export const SEEN = { images: 9, web: 11, voice: 3 };
// the server's own history (messages, guild members, profile_facts, ai_usage)
export const SERVER = { first: "14 août 2026", busiest: ["7 décembre", 1904], members: 21, last: ["Élise", "17 décembre"], oldest: ["K7QX3M", "22 août"], spentAll: 41.87 };
// what the tidying removed for good (fact_operations: delete), oldest first
export const REMOVED = [["Q7M2XK", "3 nov."], ["B4T9WD", "3 nov."], ["H8R5NA", "9 nov."], ["Z2KD6P", "14 nov."], ["M5XW3T", "14 nov."], ["E9GJ7C", "21 nov."], ["T3NB8Y", "28 nov."], ["W6PH4R", "2 déc."], ["C8VL2M", "5 déc."], ["J4TQ9S", "9 déc."], ["R7DK5X", "12 déc."], ["N2WG8B", "16 déc."], ["Y5MC3H", "18 déc."], ["K9ZT6E", "19 déc."]];

export function init() {
// [name, category, messages, last hour people, last hour bots, livelier than usual (90 d same hour), here in the last 45 min: [who, minutes since their last message], newest first]
// prod: /api/royaume (royaumeStats: channels[].n, lastHour, usual, here[].at)
CH = [
  ["🧠┃agent-1", "AGENTS", 8082, 9, 31, 1, [["Nico", 1], ["Glyphrain", 2], ["Lou", 9]]],
  ["🎯┃agent-2", "AGENTS", 4000, 3, 12, 0, [["Malik", 4], ["Glyphrain", 4]]],
  ["🚀┃agent-3", "AGENTS", 2296, 0, 4, 0, [["Cum Slayer", 12]]],
  ["🧑‍💻┃tech", "TEXTUEL", 2277, 14, 0, 1, [["Théo", 0], ["Yanis", 3], ["Bastien", 21]]],
  ["🖍️┃blabla", "TEXTUEL", 1181, 11, 1, 1, [["Lou", 2], ["Jade", 2], ["Kurt", 6], ["Inès", 33]]],
  ["🍳┃cuisine", "TEXTUEL", 444, 0, 0, 0, []],
  ["📝┃reviews", "AGENTS", 276, 0, 0, 0, []],
  ["🎵┃wrapped-2026", null, 252, 2, 0, 0, [["Camille", 8]]],
  ["🏋️┃sport", "TEXTUEL", 158, 1, 0, 0, [["Sacha", 38]]],
  ["🗳️┃politique-2027", null, 66, 0, 0, 0, []],
  ["📸┃media", "TEXTUEL", 60, 0, 0, 0, []],
  ["💰┃finance", "TEXTUEL", 50, 0, 0, 0, []],
  ["🕹️┃game", "TEXTUEL", 35, 3, 0, 1, [["Sacha", 5], ["Malik", 11]]],
  ["🌞┃vacance", "TEXTUEL", 34, 0, 0, 0, []],
  ["✉️┃tier-list", "TEXTUEL", 17, 0, 0, 0, []],
  ["💚┃santé", "TEXTUEL", 16, 0, 0, 0, []],
  ["🎤┃musique", "TEXTUEL", 11, 0, 0, 0, []],
].map(([name, cat, n, hp, hb, lively, here]) => ({ name, cat, n, hp, hb, lively, here: here.map((x) => x[0]), ago: Object.fromEntries(here) }));
// about thirty members have a dossier: a few talk a lot, most have a handful of fragments. In the order the dossiers were opened (a shelf keeps its place)
DOSSIERS = [["Le Royaume", 312], ["Nico", 71], ["Lou", 58], ["Malik", 44], ["Inès", 37], ["Sacha", 31], ["Jade", 24], ["Théo", 22], ["Kurt", 19], ["Yanis", 15], ["Camille", 12], ["Léa", 11], ["Hugo", 9], ["Maëlle", 9], ["Enzo", 8], ["Clara", 7], ["Tom", 6], ["Noé", 6], ["Sarah", 5], ["Jules", 5], ["Manon", 4], ["Axel", 4], ["Zoé", 3], ["Rayan", 3], ["Emma", 3], ["Loris", 2], ["Anaïs", 2], ["Bastien", 2], ["Élise", 1], ["Mathis", 1], ["Romane", 1]].map(([name, n]) => ({ name, items: Array.from({ length: n }, (_, i) => (hash(name + i) % 7)) }));
}
