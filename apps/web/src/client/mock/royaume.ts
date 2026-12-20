// The Royaume page on made-up data, with the real volumes of 20/12 (channel names and counts from the mockup).
import type { RoyaumeChannel, RoyaumeFragment, RoyaumePerson, RoyaumeRoom, RoyaumeStats } from "../api.ts";
import { dossier, SERVER_ID } from "./data.ts";

const NOW = Date.now();
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const day = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const who = (id: string, name: string, isBot = false): RoyaumePerson => ({ id, name, avatar: null, isBot });
const NICO = who("110", "Nico");
const THEO = who("118", "Théo");
const LOU = who("121", "Lou");
const JADE = who("119", "Jade");
const KURT = who("112", "Kurt");
const MALIK = who("122", "Malik");
const SACHA = who("113", "Sacha");
const INES = who("115", "Inès");
const BAST = who("116", "Bastien");
const YANIS = who("114", "Yanis");
const KIWI = who("130", "Kiwi", true);
const PIXOU = who("131", "Pixou", true);

// [id, name, category, topic, messages, bots' share, last hour, usual at this hour, last message (min ago), here]
type Row = [string, string, string | null, string | null, number, number, number, number, number, [RoyaumePerson, number][]];
const ROWS: Row[] = [
  ["c1", "🧠┃agent-1", "AGENTS", "Parlez aux agents ici. ARCHIVE-9 répond sans mention.", 8082, 0.82, 132, 140, 1, [[MALIK, 3], [KIWI, 2], [PIXOU, 9]]],
  ["c2", "🎯┃agent-2", "AGENTS", null, 4000, 0.85, 41, 30, 4, []],
  ["c3", "🚀┃agent-3", "AGENTS", null, 2296, 0.8, 9, 12, 22, []],
  ["c4", "🧑‍💻┃tech", "TEXTUEL", "Code, PC, galères de config.", 2277, 0.06, 46, 30, 2, [[NICO, 2], [THEO, 7]]],
  ["c5", "🖍️┃blabla", "TEXTUEL", null, 1181, 0.04, 63, 35, 1, [[LOU, 1], [JADE, 4], [KURT, 11]]],
  ["c6", "🍳┃cuisine", "TEXTUEL", "Vos recettes et vos ratés.", 444, 0.02, 0, 3, 60 * 24 * 7, []],
  ["c7", "📝┃reviews", "AGENTS", null, 276, 0.7, 0, 1, 60 * 24 * 8, []],
  ["c8", "🎵┃wrapped-2026", null, null, 252, 0.05, 0, 1, 60 * 24 * 3, []],
  ["c9", "🏋️┃sport", "TEXTUEL", null, 158, 0.03, 2, 2, 38, []],
  ["c10", "🗳️┃politique-2027", null, "Débats calmes. Promis.", 66, 0.02, 0, 0, 60 * 24 * 6, []],
  ["c11", "📸┃media", "TEXTUEL", null, 60, 0, 0, 0, 60 * 24 * 6, []],
  ["c12", "💰┃finance", "TEXTUEL", null, 50, 0.02, 0, 0, 60 * 24 * 2, []],
  ["c13", "🕹️┃game", "TEXTUEL", null, 35, 0, 7, 4, 14, [[SACHA, 14]]],
  ["c14", "vacances", "TEXTUEL", null, 34, 0, 0, 0, 60 * 24 * 20, []],
  ["c15", "✉️┃tier-list", "TEXTUEL", null, 17, 0, 0, 0, 60 * 24 * 14, []],
  ["c16", "💚┃santé", "TEXTUEL", null, 16, 0, 0, 0, 60 * 24 * 3, []],
  ["c17", "🎤┃musique", "TEXTUEL", null, 11, 0, 0, 0, 60 * 24 * 4, []],
];

const USUAL = [52, 46, 22, 8, 3, 2, 2, 5, 12, 24, 38, 48, 68, 50, 44, 46, 50, 55, 65, 70, 80, 90, 80, 50];
const TODAY = [70, 80, 40, 6, 2, 1, 1, 4, 8, 26, 42, 61, 91, 73, 55, 51, 61, 72, 76, 85, 97, 101, 59, 23];

function frags(): RoyaumeFragment[] {
  const d = dossier(SERVER_ID);
  return (d?.facts ?? []).map((f, i) => ({ ref: f.ref, content: f.content, category: f.category, createdAt: f.createdAt, channel: ROWS[i % 5]?.[1] ?? null }));
}

export function royaume(bots: boolean): RoyaumeStats {
  const k = bots ? 1 : 0.38;
  const hour = Number(new Date(NOW).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Paris" })) % 24;
  const channels: RoyaumeChannel[] = ROWS.map(([id, name, category, topic, n, share, lastHour, usual, last, here]) => ({
    id,
    name,
    category,
    topic,
    listened: true,
    n: bots ? n : Math.round(n * (1 - share)),
    lastHour: bots ? lastHour : Math.round(lastHour * (1 - share)),
    usual: bots ? usual : usual * (1 - share),
    lastAt: ago(last),
    here: here.filter(([p]) => bots || !p.isBot).map(([p, m]) => ({ ...p, at: ago(m) })),
  })).sort((a, b) => b.n - a.n);
  const all = frags();
  const jokes = all.filter((f) => f.category === "in_jokes");
  const pairs: [RoyaumePerson, RoyaumePerson, number, boolean][] = [
    [NICO, LOU, 412, true],
    [MALIK, INES, 288, false],
    [NICO, SACHA, 231, true],
    [LOU, JADE, 180, false],
    [THEO, YANIS, 142, false],
    [BAST, MALIK, 96, false],
    [INES, JADE, 71, true],
    [KURT, THEO, 64, false],
  ];
  const nico = dossier("110")?.facts.find((f) => f.category === "relationships");
  return {
    now: new Date(NOW).toISOString(),
    bots,
    hour,
    today: { n: Math.round(TODAY.slice(0, hour + 1).reduce((a, b) => a + b, 0) * k), people: bots ? 14 : 12 },
    record: { day: day(16).slice(0, 10), n: Math.round(1636 * k), people: 16 },
    hours: { today: TODAY.map((v, h) => (h <= hour ? Math.round(v * k) : 0)), usual: USUAL.map((v) => v * k) },
    channels,
    privateChannels: 3,
    members: { people: 46, bots: 18 },
    firstAt: day(265),
    pairs: (bots ? [[NICO, KIWI, 4034, false] as [RoyaumePerson, RoyaumePerson, number, boolean], ...pairs] : pairs).slice(0, 8).map(([a, b, n, known]) => ({ a, b, n: Math.round(n), link: known && nico ? { ref: nico.ref, content: nico.content, memberId: "110" } : null })),
    pairCount: 137,
    server: {
      id: SERVER_ID,
      name: "Le Royaume",
      facts: all.length,
      lastFactAt: ago(29),
      report: {
        text: "Le Royaume, c'est une bande d'amis d'école qui a gardé le serveur après le lycée, et qui s'en sert surtout la nuit : minuit et 1 h sont ses heures les plus vivantes, puis la pause de midi. On y parle code et galères de PC dans #tech, de tout et de rien dans #blabla, et depuis novembre surtout aux agents, dans la catégorie AGENTS. Les débats se terminent souvent en tier-list, et une tier-list se termine toujours en débat. L'humour est fait de blagues internes qui reviennent (le grille-pain de Bastien, le serveur Factorio « prêt samedi » depuis octobre), et d'essais réguliers pour me faire dire n'importe quoi. Le 4 décembre reste le jour le plus agité. On écrit vite, sans majuscules, avec beaucoup d'abréviations, et on se répond plus qu'on ne se mentionne. Peu de drames, beaucoup de taquineries, et une règle tacite : on ne parle pas dans FOCUS-ONLY-PAS-PARLER.",
        at: day(1),
        facts: all.length,
      },
      jokes: { total: jokes.length + 29, latest: jokes.slice(0, 5) },
      noted: all.slice(0, 5).map((f, i) => ({ ...f, createdAt: ago(29 + i * 140) })),
    },
    runningJokes: { list: ["Le serveur Factorio de Sacha, toujours pas prêt.", "Mon mariage avec un autre bot, que je n'ai jamais validé.", "Les vocaux renommés chaque semaine."], at: day(1) },
    status: "Je compte les fenêtres allumées. Il en manque à la cuisine.",
  };
}

export function royaumeRoom(id: string, bots: boolean): RoyaumeRoom | null {
  const row = ROWS.find((r) => r[0] === id);
  if (!row) return null;
  const n = bots ? row[4] : Math.round(row[4] * (1 - row[5]));
  const writers = [NICO, THEO, LOU, SACHA, INES].map((p, i) => ({ ...p, n: Math.round(n * ([0.31, 0.22, 0.14, 0.09, 0.05][i] ?? 0)) }));
  return { writers, fragments: frags().filter((f) => f.channel === row[1]) };
}
