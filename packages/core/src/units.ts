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

/** Whose work a model or web call is, from its task and its detail. Null: the vectors, nobody's in particular. */
export function unitOfCall(task: AiTask, detail: string | null): UnitId | null {
  const d = detail ?? "";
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
