import type { BudgetKey } from "./budgets.ts";
import type { AiTask } from "./domain.ts";
import { SPRITE_COLORS, spriteRows } from "./sprite.ts";

/** ARCHIVE-1 to 8 each do one of the jobs the bot already runs; ARCHIVE-9 answers, reflects and decides. */
export const UNIT_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type UnitId = (typeof UNIT_IDS)[number];

export const UNIT_NAMES: Record<UnitId, string> = {
  1: "Le Portier",
  2: "Le Greffier",
  3: "Le Concierge",
  4: "Le Portraitiste",
  5: "L'Éclaireur",
  6: "L'Imprimeur",
  7: "Le Crieur",
  8: "Le Mécano",
  9: "Le chef",
};

/** What each one does, as its Discord profile, its chief and the team tools say it. */
export const UNIT_ROLES: Record<UnitId, string> = {
  1: "trie chaque message (à qui il s'adresse), coupe les boucles entre bots, vérifie les skills proposées",
  2: "lit les conversations finies et en tire les fragments, chacun avec sa source",
  3: "range les dossiers chaque soir : doublons fusionnés, bruit jeté, phrases reformulées",
  4: "écrit le rapport et la carte de chaque dossier",
  5: "cherche sur le web et lit les pages",
  6: "regarde les images, lit les fichiers, fait les PDF et les CSV",
  7: "accueille à voix haute ceux qui arrivent en vocal",
  8: "suit les pannes, les modèles de secours et les versions, et explique pourquoi ARCHIVE-9 a fait quelque chose",
  9: "répond, réfléchit et décide",
};

/** Each unit's daily cap, and whether it stops once that's gone or goes on with free models. */
export const UNIT_CAPS: Partial<Record<UnitId, { key: BudgetKey; label: string; stops: boolean }>> = {
  1: { key: "triage", label: "Tri", stops: false },
  2: { key: "analysis", label: "Analyse", stops: true },
  4: { key: "analysis", label: "Avec l'analyse", stops: true },
  5: { key: "web", label: "Web", stops: true },
  6: { key: "vision", label: "Images et fichiers", stops: true },
  7: { key: "voice", label: "Voix", stops: true },
  9: { key: "reply", label: "Réponses", stops: false },
};

/** How a unit's own answer is marked in a call's detail. */
export const unitDetail = (unit: UnitId, what: string) => `unité ${String(unit)} · ${what}`;

/** Whose work a model or web call is, from its task and its detail. Null: the vectors, nobody's in particular. */
export function unitOfCall(task: AiTask, detail: string | null): UnitId | null {
  const d = detail ?? "";
  const own = /^unité ([1-9]) /.exec(d)?.[1];
  if (own) return Number(own) as UnitId;
  if (d.startsWith("vérification de skill") || d.startsWith("site : skill_")) return 1;
  if (d.startsWith("rangement ") || d.startsWith("site : fact_") || d === "site : cleanup") return 3;
  if (d.startsWith("dossier ") || d.startsWith("relecture ")) return 4;
  if (d.startsWith("changelog") || d.startsWith("screen lines")) return 8;
  switch (task) {
    case "triage":
      return 1;
    case "analysis":
      return 2;
    case "web":
      return 5;
    case "vision":
      return 6;
    case "voice":
      return 7;
    case "embedding":
      return null;
    default:
      return 9;
  }
}

export interface UnitCall {
  content: string;
  /** Everyone @mentioned, the author of the message replied to included when the reply pings. */
  mentionedIds: readonly string[];
  repliedToId: string | null;
  /** In the AGENTS category, a reply without a ping and a name at the start count too. */
  inAgents: boolean;
}

// « ARCHIVE-5, … » or « hé archive 5 : … ». With a space, only what can't be a sentence: « archive 5 messages » is an order to file.
const CALLED = /^\s*(?:(?:hé|hey|eh|salut|yo|ok|dis|coucou|bonjour|bonsoir|merci)[\s,]+)?archive(?:-?([1-8])(?![\d-])|\s([1-8])(?=\s*(?:$|[,:;!?.])|\s+t(?:u\b|['’])))/i;

/** The units whose @mention is in a text, in order, each once. */
export function unitsTagged(content: string, accounts: ReadonlyMap<string, UnitId>): UnitId[] {
  return [...new Set([...content.matchAll(/<@!?(\d+)>/g)].flatMap((m) => accounts.get(m[1] ?? "") ?? []))];
}

/** The unit a message speaks to, among the connected accounts. ARCHIVE-9 answers when it is @mentioned too. */
export function unitCalled(call: UnitCall, accounts: ReadonlyMap<string, UnitId>, selfId: string): UnitId | null {
  if (accounts.size === 0 || call.mentionedIds.includes(selfId)) return null;
  const tagged = [...call.content.matchAll(/<@!?(\d+)>/g)].map((m) => m[1] ?? "").find((id) => accounts.has(id) && call.mentionedIds.includes(id));
  if (tagged) return accounts.get(tagged) ?? null;
  const replied = call.repliedToId ? accounts.get(call.repliedToId) : undefined;
  if (replied && call.repliedToId && (call.inAgents || call.mentionedIds.includes(call.repliedToId))) return replied;
  // Speaking to someone else, a name at the start is only a name.
  if (!call.inAgents || call.repliedToId || call.mentionedIds.length > 0) return null;
  const m = CALLED.exec(call.content);
  const named = Number(m?.[1] ?? m?.[2]);
  return [...accounts.values()].find((unit) => unit === named) ?? null;
}

/** Something a unit does right now, as the bot publishes it. Never what was said: only where, for whom and how much. */
export interface UnitJob {
  unit: UnitId;
  kind: "triage" | "reply" | "search" | "page" | "look" | "tidy" | "report" | "changelog";
  since: string;
  channelId?: string;
  /** Null for a DM. */
  guildId?: string | null;
  memberId?: string;
  /** Images and files looked at together. */
  count?: number;
  /** « 5 sur 12 ». */
  index?: number;
  of?: number;
}

/** Paper, wood and ink, on top of ARCHIVE-9's colours. */
export const UNIT_COLORS: Record<string, string> = { ...SPRITE_COLORS, p: "#e9e4d6", i: "#34343c" };

const BASE = spriteRows("neutral");
/** ARCHIVE-9's body with other rows, and another face from column `col` of rows 5 to 7. */
function unit(rows: Record<number, string>, visor: [string, string, string], col = 4): string[] {
  return BASE.map((row, i) => rows[i] ?? row).map((row, i) => {
    const face = visor[i - 5];
    return face ? row.slice(0, col) + face + row.slice(col + face.length) : row;
  });
}

const NARROW = "...wkVVVVVVkw...";
/** The nine as 16×16 sprites, one character per pixel ("." is empty). */
export const UNIT_SPRITES: Record<UnitId, string[]> = {
  1: unit(
    { 3: "....wwwwwwww....", 4: "...wkkkkkkkkw...", 5: NARROW, 6: NARROW, 7: NARROW, 8: "...wkkkkkkkkw...", 9: "...wkgkgkgkkw...", 10: "...wkkkkkkkkw...", 11: "....wwwwwwww....", 13: "......dddd......", 14: ".......dd......." },
    ["VVVVVV", "VVEEVV", "VVVVVV"],
    5,
  ),
  2: unit({ 0: "...............p", 1: ".......rr.....pp", 2: ".......ww....pp.", 3: "...wwwwwwwwwwd.." }, ["VEEEVEEV", "VVVVVVVV", "VEEVEEEV"]),
  3: unit(
    { 9: "..wwwwwwwwwwww..", 10: "..wppppppppppw..", 11: "..wpppprrppppw..", 12: "..wppppppppppw..", 13: "...wwwwwwwwww...", 14: "................", 15: ".....dddddd....." },
    ["VVVVVVVV", "VVEEEEVV", "VVVVVVVV"],
  ),
  4: unit({ 1: "...pp...rr......", 2: "...ww...ww......" }, ["VVVEEVVV", "VVEVVEVV", "VVVEEVVV"]),
  5: unit({ 0: ".....rrrrrr.....", 1: ".......ww.......", 13: "................", 14: "......dddd......" }, ["VEEVVEEV", "EVVEEVVE", "VEEVVEEV"]),
  6: unit(
    { 10: "..wkddddddddkw..", 11: "...wwppppppww...", 12: "....pppppppp....", 13: "....piipiiip....", 14: "....pppppppp....", 15: "....piiiipip...." },
    ["VEEVVEEV", "VEEVVEEV", "VVVVVVVV"],
  ),
  7: unit({ 4: "..wkkkkkkkkkkw.r", 5: "..wkVVVVVVVVkwr.", 6: "..wkVVVVVVVVkwr.", 7: "..wkVVVVVVVVkwr.", 8: "..wkkkkkkkkkkw.r" }, ["VEVVVVEV", "VVVVVVVV", "VVEEEEVV"]),
  8: unit({ 0: ".......rr.......", 1: "......rrrr......", 2: ".......rr......." }, ["VVVEVVVV", "EEEVVEEE", "VVVVEVVV"]),
  9: BASE,
};
