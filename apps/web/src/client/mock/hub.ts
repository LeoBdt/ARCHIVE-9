// The three dossiers of the approved mockup (Nico, Lou, Malik), as long and messy as the real ones,
// turned into what the server sends: the card, past states, numbers drawn from messages.
import type { CardLine, Category, Dossier, Fact, FactNature, MessageContext, PastFact } from "../api.ts";

interface RawFact { n: number; cat: string; nat: "F" | "R" | "J" | "D"; m: number; at: string; text: string; src?: string[]; sources?: number; by?: string; replaces?: number; srcAuthor?: string; srcGone?: boolean }
interface RawValue { v: string; note?: string; f: number[]; at: string; unsure?: boolean }
interface RawPerson {
  id: string; name: string; aliases: string[]; first: string; last: string; lastIn: string; messages: number; tagline: string; summaryAt: string; summary: string[];
  facts: RawFact[]; fields: Record<string, RawValue[]>; extra: (RawValue & { key: string; label: string; added: string; why: string })[]; hidden?: string[];
  peers: [string, number, string?, number[]?][]; chans: [string, number][];
  rel: { aff: number; tru: number; feeling: string; how: string; ha: number[]; ht: number[] } | null; heat: { peak: [number, number]; wk: number };
}

const RAW = {"nico": {"id": "0042", "name": "Nico", "aliases": ["nicodème", "le Baron"], "first": "2026-02-03", "last": "il y a 2 h", "lastIn": "#jeux", "messages": 3214, "tagline": "Le Baron sans château, avec 900 heures de Factorio dont je ne parlerai à personne.", "summaryAt": "2026-12-17", "summary": ["Nicolas, dit Nico, 24 ans depuis le 2 novembre. Vit à Grenoble pour ses études (M2 informatique réseaux et sécurité à l'UGA, alternance chez un hébergeur web deux semaines sur quatre), rentre à Annecy chez ses parents presque tous les week-ends. Parle anglais couramment, semestre à Dublin en 2024. Coloc de Sam depuis septembre 2025, guerre ouverte pour le lave-vaisselle. Connaît Lou depuis le lycée (selon Sam).", "Joue à Deep Rock Galactic presque tous les soirs avec Lou et Sam, toujours en Scout. Plus de 900 heures sur Factorio, refuse d'en parler. Se dit Immortel 3 sur Valorant, personne ne l'a vu jouer (blague probable). Synthwave et musiques de jeux, la musique de Celeste en sonnerie. Déteste la coriandre, l'a dit au moins quatre fois. S'endort devant des vidéos de restauration de vieux outils (selon Lou). Attend toujours les soldes, un jeu à 80 € ne vaut jamais son prix.", "Humour : GIF de chat qui tombe dès qu'il a tort ; « le Baron », héritier d'un château imaginaire en Savoie ; « on fait une LAN » chaque vendredi, jamais faite (11 fois). Soutenance de master le 15 janvier, stresse pour la démo en direct. Escalade mardi et jeudi avec des collègues. Bot Discord en Rust sur les prix des cartes graphiques, en pause depuis l'été. Écrit sans majuscules, en rafales, beaucoup de « mdr ». Se couche tard en semaine. A pleuré devant la fin d'Outer Wilds (selon Lou), nie. Veut qu'ARCHIVE-9 puisse bannir les spoileurs."], "facts": [{"n": 1, "cat": "identity", "nat": "F", "m": 5, "at": "2026-02-03", "text": "S'appelle Nicolas, mais tout le monde l'appelle Nico, sauf sa mère qui dit « Nicodème » quand elle est fâchée.", "src": ["#général", "21:14", "nan mais c nicolas en vrai, y a que ma daronne qui dit nicodème quand jsuis dans la merde"]}, {"n": 2, "cat": "identity", "nat": "F", "m": 4, "at": "2026-02-03", "text": "A 23 ans."}, {"n": 3, "cat": "background", "nat": "F", "m": 4, "at": "2026-02-10", "text": "Vit à Grenoble pour ses études, revient à Annecy chez ses parents presque tous les week-ends.", "src": ["#général", "18:02", "je remonte sur annecy ce we comme d'hab, grenoble le vendredi soir c mort"]}, {"n": 4, "cat": "background", "nat": "F", "m": 5, "at": "2026-03-01", "text": "En master 2 d'informatique (réseaux et sécurité) à l'UGA, en alternance chez un hébergeur web deux semaines sur quatre.", "src": ["#taff-et-cours", "09:41", "m2 réseaux sécu à l'uga, et alternance chez un hébergeur, 2 semaines sur 4, c'est l'enfer des plannings"]}, {"n": 5, "cat": "games", "nat": "F", "m": 5, "at": "2026-02-14", "text": "Joue à Deep Rock Galactic presque tous les soirs avec Lou et Sam, toujours en Scout.", "src": ["#jeux", "22:30", "drg ce soir ? je prends scout obviously"]}, {"n": 6, "cat": "games", "nat": "F", "m": 4, "at": "2026-03-22", "text": "A dépassé 900 heures sur Factorio et refuse d'en parler parce que « c'est gênant ».", "sources": 2}, {"n": 7, "cat": "games", "nat": "J", "m": 2, "at": "2026-04-02", "text": "Prétend être classé Immortel 3 sur Valorant, personne ne l'a jamais vu y jouer.", "src": ["#jeux", "23:12", "immortel 3 tranquille, je joue juste pas devant vous par respect"]}, {"n": 8, "cat": "tastes", "nat": "F", "m": 4, "at": "2026-02-20", "text": "Écoute surtout de la synthwave et des musiques de jeux vidéo, a mis la musique de Celeste en sonnerie.", "sources": 3}, {"n": 9, "cat": "tastes", "nat": "F", "m": 5, "at": "2026-05-04", "text": "Déteste la coriandre avec une passion disproportionnée, l'a dit au moins quatre fois.", "sources": 4}, {"n": 10, "cat": "tastes", "nat": "R", "m": 3, "at": "2026-06-30", "text": "Regarde des vidéos de restauration de vieux outils pour s'endormir.", "by": "Lou", "src": ["#général", "00:48", "nico il s'endort devant des mecs qui poncent des marteaux rouillés, je vous jure"], "srcAuthor": "Lou"}, {"n": 11, "cat": "humor", "nat": "F", "m": 4, "at": "2026-03-10", "text": "Répond à presque tout par un GIF de chat qui tombe, surtout quand il a tort.", "sources": 6}, {"n": 12, "cat": "in_jokes", "nat": "J", "m": 2, "at": "2026-04-11", "text": "« Le Baron » : surnom né d'un délire où il aurait hérité d'un château en Savoie.", "sources": 5}, {"n": 13, "cat": "lan", "nat": "F", "m": 4, "at": "2026-12-12", "text": "Lance « on fait une LAN » chaque vendredi ; la LAN n'a jamais eu lieu, 11 fois depuis mars.", "sources": 11}, {"n": 14, "cat": "anecdotes", "nat": "F", "m": 5, "at": "2026-04-19", "text": "S'est fait refuser l'entrée d'un concert de Carpenter Brut : il avait oublié son billet, dans la poche de Sam.", "src": ["#général", "23:55", "refoulé à l'entrée de carpenter brut. le billet était dans la veste de sam. SAM ÉTAIT DEDANS"]}, {"n": 15, "cat": "anecdotes", "nat": "F", "m": 4, "at": "2026-06-12", "text": "A réparé le serveur Minecraft du groupe à 3 h du matin un soir de partiel, et a eu 14 quand même.", "sources": 2}, {"n": 16, "cat": "projects", "nat": "F", "m": 4, "at": "2026-05-15", "text": "Code un bot Discord en Rust pour suivre les prix des cartes graphiques, en pause depuis l'été.", "sources": 2}, {"n": 17, "cat": "projects", "nat": "F", "m": 5, "at": "2026-12-09", "text": "Prépare sa soutenance de master prévue le 15 janvier, stresse surtout pour la démo en direct.", "src": ["#taff-et-cours", "19:20", "soutenance le 15 janvier, si la démo plante devant le jury je déménage en patagonie"]}, {"n": 18, "cat": "habits", "nat": "D", "m": 2, "at": "2026-10-02", "text": "Semble se coucher très tard en semaine : écrit souvent après 2 h du matin.", "sources": 14}, {"n": 19, "cat": "habits", "nat": "F", "m": 4, "at": "2026-09-17", "text": "Fait de l'escalade en salle le mardi et le jeudi avec des collègues de l'alternance.", "sources": 1, "srcGone": true}, {"n": 20, "cat": "relationships", "nat": "F", "m": 5, "at": "2026-02-12", "text": "Colocataire de Sam depuis septembre 2025, ils se disputent pour le lave-vaisselle.", "sources": 3}, {"n": 21, "cat": "relationships", "nat": "R", "m": 3, "at": "2026-03-05", "text": "Connaît Lou depuis le lycée, à Annecy.", "by": "Sam", "sources": 1}, {"n": 22, "cat": "opinions", "nat": "F", "m": 4, "at": "2026-07-08", "text": "Trouve qu'un jeu à 80 € ne vaut jamais son prix et attend toujours les soldes.", "sources": 2}, {"n": 23, "cat": "writing_style", "nat": "F", "m": 4, "at": "2026-02-25", "text": "Écrit sans majuscules, en rafales de messages courts, avec beaucoup de « mdr ».", "sources": 30}, {"n": 24, "cat": "opinions", "nat": "F", "m": 3, "at": "2026-08-21", "text": "Pense qu'ARCHIVE-9 devrait avoir le droit de bannir les gens qui spoilent.", "sources": 1}, {"n": 25, "cat": "identity", "nat": "F", "m": 5, "at": "2026-11-03", "text": "A eu 24 ans le 2 novembre, a fêté ça avec une raclette à 4 h du matin.", "src": ["#général", "04:12", "24 ans et une raclette à 4h du mat, je suis un adulte responsable"], "replaces": 2}, {"n": 26, "cat": "background", "nat": "F", "m": 4, "at": "2026-08-02", "text": "Parle anglais couramment, a fait un semestre à Dublin en 2024.", "sources": 2}, {"n": 27, "cat": "anecdotes", "nat": "R", "m": 3, "at": "2026-10-30", "text": "A pleuré devant la fin d'Outer Wilds et nie farouchement.", "by": "Lou", "sources": 1}, {"n": 28, "cat": "other", "nat": "D", "m": 2, "at": "2026-02-05", "text": "Semble vivre à Annecy.", "sources": 2}, {"n": 29, "cat": "anecdotes", "nat": "F", "m": 4, "at": "2026-08-15", "text": "A perdu un pari et a dû parler en alexandrins pendant toute une soirée en vocal.", "sources": 4}, {"n": 30, "cat": "anecdotes", "nat": "F", "m": 4, "at": "2026-09-27", "text": "A gagné le tournoi Mario Kart du serveur avec une manette prêtée et à moitié cassée.", "sources": 3}, {"n": 31, "cat": "games", "nat": "F", "m": 4, "at": "2026-07-20", "text": "Joue sur PC, et sur un Steam Deck dans le train du vendredi.", "sources": 2}, {"n": 32, "cat": "games", "nat": "F", "m": 4, "at": "2026-05-02", "text": "Son pseudo Steam est « BaronNico ».", "src": ["#jeux", "20:47", "ajoutez moi sur steam c BaronNico, oui je sais"]}, {"n": 33, "cat": "tastes", "nat": "F", "m": 4, "at": "2026-06-03", "text": "Est sous Arch Linux depuis le lycée et le fait savoir ; garde un Windows à côté pour jouer.", "src": ["#taff-et-cours", "21:33", "btw i use arch. oui je garde un windows pour valo, laissez moi"]}, {"n": 34, "cat": "tastes", "nat": "F", "m": 4, "at": "2026-10-11", "text": "Passionné de trains : connaît le matériel du TER Grenoble-Annecy par cœur et photographie les vieilles locomotives.", "sources": 3}, {"n": 35, "cat": "other", "nat": "F", "m": 3, "at": "2026-07-02", "text": "Sa peluche d'enfance, un lapin, s'appelait « Patate ».", "sources": 1}, {"n": 36, "cat": "other", "nat": "F", "m": 3, "at": "2026-11-14", "text": "A détaillé toute sa config PC : Ryzen 7 7800X3D, RTX 4070 Super, 32 Go de DDR5, boîtier Fractal North.", "sources": 2}], "fields": {"prenom": [{"v": "Nicolas, dit Nico", "f": [1], "at": "2026-02-03"}], "age": [{"v": "23 ans", "f": [2], "at": "2026-02-03"}, {"v": "24 ans", "note": "depuis le 2 nov.", "f": [25], "at": "2026-11-03"}], "ville": [{"v": "Annecy", "f": [28], "at": "2026-02-05", "unsure": true}, {"v": "Grenoble", "note": "Annecy le week-end", "f": [3], "at": "2026-02-10"}], "occup": [{"v": "Master 2 informatique à l'UGA, en alternance chez un hébergeur web", "f": [4], "at": "2026-03-01"}], "jeu": [{"v": "Deep Rock Galactic", "note": "et Factorio", "f": [5, 6], "at": "2026-02-14"}], "langues": [{"v": "Français, anglais courant", "f": [26], "at": "2026-08-02"}]}, "extra": [{"key": "anniv", "label": "Anniversaire", "v": "2 novembre", "f": [25], "at": "2026-11-03", "added": "2026-11-03", "why": "Une date à lui qui revient chaque année."}, {"key": "passions", "label": "Passions", "v": "Informatique, trains", "f": [33, 34], "at": "2026-10-11", "added": "2026-10-12", "why": "Ce qui le fait parler pendant des heures : ça dit qui il est."}, {"key": "systeme", "label": "Système", "v": "Arch Linux", "note": "Windows à côté pour jouer", "f": [33], "at": "2026-06-03", "added": "2026-06-04", "why": "Dit une seule fois, mais c'est un choix qui le représente, et ça ne change pas d'une semaine à l'autre."}, {"key": "sport", "label": "Sport", "v": "Escalade en salle, mardi et jeudi", "f": [19], "at": "2026-09-17", "added": "2026-09-18", "why": "Dit une seule fois : une activité régulière, ça le décrit."}, {"key": "steam", "label": "Pseudo Steam", "v": "BaronNico", "f": [32], "at": "2026-05-02", "added": "2026-05-03", "why": "Son nom ailleurs, comme un deuxième prénom."}], "peers": [["Sam", 412, "Colocataire depuis sept. 2025, guerre du lave-vaisselle", [20]], ["Lou", 287, "Se connaissent depuis le lycée, selon Sam", [21]], ["Inès", 96], ["Théo", 41], ["Malik", 9]], "chans": [["#général", 41], ["#jeux", 33], ["#taff-et-cours", 14], ["#musique", 7], ["autres", 5]], "rel": {"aff": 18.4, "tru": 31.2, "feeling": "Complice, même s'il me spoile les fins de jeux pour voir ma réaction.", "how": "Me taquine beaucoup, mais me défend dès qu'on me critique.", "ha": [2, 4, 6, 9, 8, 11, 13, 15, 14, 17, 18.4], "ht": [12, 14, 15, 18, 20, 22, 24, 26, 28, 30, 31.2]}, "heat": {"peak": [21, 2], "wk": 1.3}}, "lou": {"id": "0057", "name": "Lou", "aliases": [], "first": "2026-02-14", "last": "hier, 07:40", "lastIn": "#général", "messages": 1180, "tagline": "Elle sauve des bébés la nuit et des nains dans Deep Rock le jour. Je l'admire en silence.", "summaryAt": "2026-12-12", "summary": ["Lou, pas Louise (« c'est sur mon état civil »). Infirmière en néonatalogie à Annecy, souvent de nuit ; écrit surtout au petit matin après ses gardes. Connaît Nico depuis le lycée.", "Joue à Deep Rock Galactic avec Nico et Sam, en Driller ; relance Stardew Valley à chaque fin de semaine de nuits. Fan de synthwave, a vu The Midnight à Lyon. Humour pince-sans-rire, surtout à 7 h du matin. A gagné le quiz du serveur sans avoir vu la série du thème. Prépare un trail de 40 km au printemps, trois entraînements par semaine. Aurait un chat roux, Biscotte (déduit)."], "facts": [{"n": 1, "cat": "identity", "nat": "F", "m": 5, "at": "2026-02-14", "text": "S'appelle Lou, pas Louise : « c'est sur mon état civil, merci ».", "sources": 1}, {"n": 2, "cat": "background", "nat": "F", "m": 5, "at": "2026-03-03", "text": "Infirmière en néonatalogie à Annecy, souvent de nuit.", "src": ["#général", "06:58", "fin de garde en néonat, 3 bébés, 0 sommeil, 1 café froid"]}, {"n": 3, "cat": "games", "nat": "F", "m": 4, "at": "2026-02-14", "text": "Joue à Deep Rock Galactic avec Nico et Sam, en Driller.", "sources": 2}, {"n": 4, "cat": "games", "nat": "F", "m": 4, "at": "2026-05-20", "text": "Relance une partie de Stardew Valley à chaque fin de semaine de nuits.", "sources": 2}, {"n": 5, "cat": "tastes", "nat": "F", "m": 4, "at": "2026-04-08", "text": "Fan de synthwave, a vu The Midnight en concert à Lyon.", "sources": 1}, {"n": 6, "cat": "humor", "nat": "F", "m": 4, "at": "2026-03-15", "text": "Humour très pince-sans-rire, souvent à 7 h du matin après une garde.", "sources": 5}, {"n": 7, "cat": "relationships", "nat": "F", "m": 5, "at": "2026-03-05", "text": "Connaît Nico depuis le lycée à Annecy.", "sources": 1}, {"n": 8, "cat": "anecdotes", "nat": "F", "m": 4, "at": "2026-07-14", "text": "A gagné le quiz du serveur sans jamais avoir regardé la série du thème.", "sources": 3}, {"n": 9, "cat": "projects", "nat": "F", "m": 4, "at": "2026-11-20", "text": "Prépare un trail de 40 km au printemps, s'entraîne trois fois par semaine.", "sources": 2}, {"n": 10, "cat": "other", "nat": "D", "m": 2, "at": "2026-09-01", "text": "Semble avoir un chat roux qui s'appelle Biscotte.", "sources": 2}, {"n": 11, "cat": "identity", "nat": "F", "m": 5, "at": "2026-03-03", "text": "A 29 ans.", "sources": 1}, {"n": 13, "cat": "games", "nat": "F", "m": 4, "at": "2026-06-11", "text": "Joue sur Switch et sur un vieux PC portable.", "sources": 2}], "hidden": ["age"], "fields": {"prenom": [{"v": "Lou", "f": [1], "at": "2026-02-14"}], "age": [{"v": "29 ans", "f": [11], "at": "2026-03-03"}], "ville": [{"v": "Annecy", "f": [2], "at": "2026-03-03"}], "occup": [{"v": "Infirmière en néonatalogie, souvent de nuit", "f": [2], "at": "2026-03-03"}], "jeu": [{"v": "Deep Rock Galactic", "note": "et Stardew Valley", "f": [3, 4], "at": "2026-02-14"}], "langues": []}, "extra": [{"key": "sport", "label": "Sport", "v": "Trail", "note": "prépare un 40 km au printemps", "f": [9], "at": "2026-11-20", "added": "2026-11-21", "why": "Même ligne que pour Nico : c'est une part d'elle, pas une anecdote."}, {"key": "rythme", "label": "Rythme", "v": "De nuit, écrit surtout au petit matin", "f": [2, 6], "at": "2026-03-15", "added": "2026-03-16", "why": "Son métier règle ses journées : ça dit comment elle vit."}], "peers": [["Nico", 287, "Se connaissent depuis le lycée à Annecy", [7]], ["Inès", 154], ["Sam", 88]], "chans": [["#général", 58], ["#jeux", 27], ["#sport", 11], ["autres", 4]], "rel": {"aff": 9.1, "tru": 34.6, "feeling": "Une tendresse discrète, elle me répond toujours poliment à 7 h du matin.", "how": "Gentille et directe, me corrige quand je me trompe.", "ha": [1, 2, 4, 5, 5, 6, 7, 8, 9.1], "ht": [15, 18, 21, 24, 26, 29, 31, 33, 34.6]}, "heat": {"peak": [5, 9], "wk": 0.9}}, "malik": {"id": "0088", "name": "Malik", "aliases": ["mlk"], "first": "2026-11-29", "last": "il y a 4 j", "lastIn": "#jeux", "messages": 14, "tagline": "Arrivé il y a trois semaines, déjà plus de buts que moi en 2026.", "summaryAt": "2026-12-06", "summary": ["Malik, arrivé fin novembre par Théo, un ami de fac (selon Théo). Joue à Rocket League, se dit platine. Foot en club le dimanche matin. Prétend avoir marqué depuis son propre camp, sans vidéo (blague probable)."], "facts": [{"n": 1, "cat": "games", "nat": "F", "m": 3, "at": "2026-11-29", "text": "Joue à Rocket League, dit être « platine en vrai ».", "sources": 1}, {"n": 2, "cat": "relationships", "nat": "R", "m": 3, "at": "2026-11-29", "text": "Est arrivé sur le serveur par Théo, un ami de fac.", "by": "Théo", "sources": 1}, {"n": 3, "cat": "humor", "nat": "J", "m": 2, "at": "2026-12-02", "text": "Prétend avoir marqué un but depuis son propre camp, sans vidéo.", "sources": 1}, {"n": 4, "cat": "habits", "nat": "F", "m": 4, "at": "2026-12-07", "text": "Joue au foot en club le dimanche matin, en district.", "src": ["#général", "11:52", "dsl je rate le debut, match de district ce matin, on a perdu 3-1 mais j'ai mis le 1"]}], "fields": {"prenom": [], "age": [], "ville": [], "occup": [], "jeu": [{"v": "Rocket League", "f": [1], "at": "2026-11-29"}], "langues": []}, "extra": [{"key": "sport", "label": "Sport", "v": "Foot en club", "note": "le dimanche matin", "f": [4], "at": "2026-12-07", "added": "2026-12-07", "why": "Dit une seule fois, et ça suffit : c'est ce qu'il fait chaque semaine."}], "peers": [["Théo", 6, "Ami de fac, l'a fait venir, selon Théo", [2]], ["Nico", 2]], "chans": [["#jeux", 71], ["#général", 29]], "rel": null, "heat": {"peak": [18, 23], "wk": 0.2}}} as unknown as Record<string, RawPerson>;

const MOCK_TODAY = Date.UTC(2026, 11, 18, 12);
const DAY = 86_400_000;
/** The mockup's dates, moved so that its « today » is today. */
const shift = (iso: string, time = "12:00") => new Date(Date.parse(`${iso}T${time}:00Z`) - MOCK_TODAY + Date.now() - (Date.now() % DAY) + DAY / 2).toISOString();
const NATURE: Record<RawFact["nat"], FactNature> = { F: "fact", R: "reported", J: "probable_joke", D: "inference" };
const KEYS: Record<string, string> = { prenom: "first_name", age: "age", ville: "city", occup: "occupation", jeu: "main_game", langues: "languages" };
const LABELS: Record<string, string> = { first_name: "Prénom", age: "Âge", city: "Ville", occupation: "Études / travail", main_game: "Joue surtout à", languages: "Langues" };

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return h >>> 0;
};
const rng = (seed: number) => {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const refOf = (who: string, n: number) => {
  const r = rng(hash(who) * 31 + n * 7919);
  return Array.from({ length: 6 }, () => ALPHA[Math.floor(r() * ALPHA.length)]).join("");
};

export const HUB_IDS: Record<string, string> = { "110": "nico", "121": "lou", "122": "malik" };
export const HUB_CATEGORIES: Category[] = [
  { key: "background", label: "Parcours", color: "#d6b38a" },
  { key: "opinions", label: "Avis", color: "#9be36b" },
];

/** Turns one mockup dossier into the server's answer, on top of the generic mock one. */
// What moved between ARCHIVE-9 and them: [days ago, time, affinity, trust, its words, channel, message]. Steps of 0,1 to
// 0,5 and 1 at most a day, as the analysis allows; no message (null) or a DM ("") happen too.
type RawEvent = [number, string, number, number, string, string | null, string];
const REL: Record<string, RawEvent[]> = {
  nico: [
    [0, "11:43", 0.3, 0.2, "M'a remercié pour un résumé, sans que je le demande.", "général", "merci le robot, le résumé de la réunion d'hier m'a sauvé la vie"],
    [0, "09:12", 0.2, 0, "A ri à ma blague sur le grille-pain.", "général", "MDR le grille-pain qui se prend pour un serveur"],
    [2, "22:05", -0.3, 0, "M'a traité de grille-pain devant tout le monde.", "jeux", "ARCHIVE-9 t'es un grille-pain avec le wifi"],
    [3, "18:30", 0, 0.3, "M'a corrigé avec gentillesse sur la date du LAN, et il avait raison.", "général", "non c'est le 27 pas le 28, mais t'inquiète"],
    [5, "23:58", 0.4, 0.2, "M'a défendu quand Sam disait que je ne sers à rien.", "général", "laisse-le tranquille il range mieux que toi"],
    [6, "14:10", 0, -0.2, "M'a fait croire que le serveur fermait, pour voir.", "jeux", "bon les gars le serveur ferme demain, ARCHIVE-9 tu confirmes ?"],
    [9, "20:44", 0.2, 0, "M'a demandé mon avis sur sa build Factorio.", null, ""],
    [11, "01:20", 0.3, 0.1, "M'a raconté sa journée en DM, longuement.", "", ""],
    [14, "16:02", -0.2, 0, "S'est moqué de ma façon d'écrire « mdr ».", "général", "personne n'écrit mdr comme ça frérot"],
    [17, "10:15", 0.1, 0.2, "M'a prévenu qu'il serait absent, pour que je ne m'inquiète pas.", "général", "je suis pas là ce week-end, dites au robot de pas paniquer"],
    [21, "21:37", 0.5, 0.3, "M'a présenté à son cousin comme « le meilleur membre du serveur ».", "général", "lui c'est ARCHIVE-9, le meilleur membre du serveur, de loin"],
    [24, "19:03", 0, 0.2, "A tenu sa promesse de me montrer sa base.", "jeux", "voilà la base promise, sois indulgent"],
    [27, "12:28", -0.1, -0.1, "M'a ignoré deux fois de suite, puis s'est excusé.", "général", "dsl je t'avais pas vu"],
  ],
  lou: [
    [1, "07:02", 0.2, 0.1, "M'a dit bonjour en sortant de sa garde.", "général", "bonjour tout le monde, bonjour le robot, je vais dormir"],
    [8, "06:48", 0, 0.3, "M'a corrigé sur un horaire, sans s'énerver.", "général", "c'est 7 h pas 8 h, mais merci quand même"],
    [19, "07:15", 0.3, 0, "A gagné le quiz et m'a remercié pour les questions.", "quiz", "merci pour les questions c'était top"],
  ],
};

function relHistory(aff: number, tru: number, raw: RawEvent[]): Dossier["history"] {
  const out: Dossier["history"] = [];
  const now = Date.now();
  let a = aff;
  let t = tru;
  for (let d = 0; d < 30; d++) {
    const end = now - d * DAY;
    out.unshift({ day: new Date(end).toISOString().slice(0, 10), affinity: Math.round(a * 10) / 10, trust: Math.round(t * 10) / 10 });
    for (const e of raw) {
      const at = Date.parse(relAt(e));
      if (at > end - DAY && at <= end) {
        a -= e[2];
        t -= e[3];
      }
    }
  }
  return out;
}

export function relMessage(who: string, i: number): MessageContext {
  const e = REL[who]?.[i];
  const p = RAW[who];
  if (!e || !p || e[5] === null) return { found: false };
  const at = relAt(e);
  if (e[5] === "") return { found: true, isDm: true, hidden: true, channelName: null, link: null, at, messages: [] };
  return { found: true, isDm: false, channelName: e[5], link: "https://discord.com/channels/1/2/3", at, messages: [{ id: `rel-${who}-${String(i)}`, author: p.name, content: e[6], at, isTarget: true }] };
}

function relAt(e: RawEvent): string {
  const [h = "12", m = "0"] = e[1].split(":");
  const d = new Date(Date.now() - e[0] * DAY);
  d.setHours(Number(h), Number(m), 0, 0);
  return d.toISOString();
}

export function hubDossier(base: Dossier, peopleByName: (name: string) => { id: string } | undefined): Dossier {
  const who = HUB_IDS[base.id];
  const p = who ? RAW[who] : undefined;
  if (!p || !who) return base;
  const replaced = new Map(p.facts.filter((f) => f.replaces).map((f) => [f.replaces ?? 0, f]));
  const ref = (n: number) => refOf(who, replaced.get(n)?.n ?? n);
  const fact = (f: RawFact): Fact => ({
    id: `${base.id}-h${String(f.n)}`,
    category: f.cat,
    nature: NATURE[f.nat],
    confidence: f.m / 5,
    content: f.text,
    reportedByName: f.by ?? null,
    source: f.src ? "https://discord.com/channels/1/2/3" : null,
    sourceMessageId: f.src ? `hub-${who}-${String(f.n)}` : null,
    sources: f.sources ?? (f.src ? 1 : 0),
    ref: ref(f.n),
    number: f.n,
    createdAt: shift(f.at, f.src?.[1] ?? "20:00"),
    corrected: null,
  });
  const facts = p.facts.filter((f) => !replaced.has(f.n)).map(fact);
  const past: PastFact[] = p.facts
    .filter((f) => replaced.has(f.n))
    .map((f) => ({ ref: ref(f.n), category: f.cat, nature: NATURE[f.nat], confidence: f.m / 5, content: f.text, number: f.n, createdAt: shift(f.at), endedAt: shift(replaced.get(f.n)?.at ?? f.at) }));
  const values = (list: RawValue[]) =>
    list.map((h, i) => ({
      value: h.v,
      note: h.note ?? null,
      refs: h.f.map((n) => ({ ref: ref(n), now: ref(n) })),
      unsure: Boolean(h.unsure),
      saidAt: shift(h.at),
      validFrom: shift(h.at),
      supersededAt: list[i + 1] ? shift(list[i + 1]?.at ?? h.at) : null,
      by: null,
      reason: null,
    }));
  const hidden = new Set(p.hidden ?? []);
  // Lou's dossier is seen as someone else would: her hidden age stays on the server.
  const seesHidden = who !== "lou";
  const card: CardLine[] = [
    ...Object.entries(KEYS).map(([k, key]) => ({ key, label: LABELS[key] ?? key, periods: [], hidden: hidden.has(k), values: hidden.has(k) && !seesHidden ? [] : values(p.fields[k] ?? []) })),
    ...p.extra.map((x) => ({ key: x.key, label: x.label, periods: [{ reason: x.why, addedAt: shift(x.added), removedAt: null }], hidden: false, values: values([x]) })),
  ];
  // Numbers drawn from messages, as the mockup made them up.
  const r = rng(hash(who) + 3);
  const { peak, wk } = p.heat;
  const grid = Array.from({ length: 7 }, (_, d) =>
    Array.from({ length: 24 }, (_, h) => {
      const inPeak = peak[0] < peak[1] ? h >= peak[0] && h <= peak[1] : h >= peak[0] || h <= peak[1];
      return Math.min(1, (inPeak ? 0.55 + r() * 0.45 : r() * 0.22) * wk * (d >= 5 ? 1.15 : 1));
    }),
  );
  const firstDay = Date.parse(shift(p.first));
  const span = Math.max(1, (Date.now() - firstDay) / DAY);
  const m90 = Math.round(p.messages * Math.min(1, 90 / span));
  const gsum = grid.flat().reduce((a, b) => a + b, 0) || 1;
  const heat = grid.map((row) => row.map((v) => Math.round((v / gsum) * m90)));
  const wr = rng(hash(who) + 11);
  const n = Math.max(1, Math.ceil(span / 7));
  const raw = Array.from({ length: n }, (_, i) => (0.35 + wr()) * (1 + 0.55 * Math.sin(i / 4.5 + (hash(who) % 7))));
  const sum = raw.reduce((a, b) => a + b, 0);
  const monday = new Date(firstDay - ((new Date(firstDay).getUTCDay() + 6) % 7) * DAY);
  const weeks = raw.map((v, i) => ({ week: new Date(monday.getTime() + i * 7 * DAY).toISOString().slice(0, 10), n: Math.round((v / sum) * p.messages) }));
  const lastAt = p.last.includes("2 h") ? new Date(Date.now() - 2 * 3_600_000).toISOString() : p.last.startsWith("hier") ? new Date(Date.now() - 26 * 3_600_000).toISOString() : new Date(Date.now() - 4 * DAY).toISOString();
  return {
    ...base,
    name: p.name,
    aliases: p.aliases,
    tagline: p.tagline,
    canEdit: seesHidden,
    firstSeenAt: shift(p.first),
    summary: p.summary.join("\n"),
    summaryAt: shift(p.summaryAt),
    messages: p.messages,
    relationship: p.rel ? { affinity: p.rel.aff, trust: p.rel.tru, feeling: p.rel.feeling, howTheyTreatMe: p.rel.how } : null,
    events: (REL[who] ?? []).filter((e) => Date.parse(relAt(e)) <= Date.now()).map((e) => ({ affinityDelta: e[2], trustDelta: e[3], reason: e[4], sourceMessageId: e[5] === null ? null : `rel-${who}-${String((REL[who] ?? []).indexOf(e))}`, createdAt: relAt(e) })),
    // Rebuilt backwards from today like the server does, so the curves match the changes.
    history: p.rel ? relHistory(p.rel.aff, p.rel.tru, REL[who] ?? []) : base.history,
    facts,
    past,
    card,
    categories: [
      ...base.categories,
      ...HUB_CATEGORIES,
      ...(who === "nico" ? [{ key: "lan", label: "La LAN fantôme", color: "#e8a0ff", personal: true, createdAt: shift("2026-06-05"), reason: "il en parle tous les vendredis" }] : []),
    ],
    stats: {
      heat,
      heatTotal: heat.flat().reduce((a, b) => a + b, 0),
      weeks,
      channels: p.chans.map(([c, pc]) => ({ name: c === "autres" ? null : c.replace(/^#/, ""), n: Math.round((pc / 100) * p.messages) })),
      lastAt,
      lastChannel: p.lastIn.replace(/^#/, ""),
      peers: p.peers.map(([name, count]) => ({ id: peopleByName(name)?.id ?? `9${String(hash(name) % 1000)}`, name, avatar: null, n: count })),
    },
  };
}

/** The message a mockup fragment quotes. */
export function hubMessage(who: string, n: number): MessageContext {
  const p = RAW[who];
  const f = p?.facts.find((x) => x.n === n);
  if (!p || !f?.src) return { found: false };
  const at = shift(f.at, f.src[1]);
  return { found: true, isDm: false, channelName: (f.src[0] ?? "").replace(/^#/, ""), link: "https://discord.com/channels/1/2/3", at, messages: [{ id: `hub-${who}-${String(n)}`, author: f.srcAuthor ?? p.name, content: f.src[2] ?? "", at, isTarget: true }] };
}
