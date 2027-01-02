import { z } from "zod";
import { COLOR, PETS, PIECES, type Pet } from "./look.ts";
import { ARCHIVE_IDS, FOUND_KINDS, SECRET_IDS, type FoundKind } from "./places.ts";

// What the game keeps of a player, the same on every machine. The site reads it to the page, the game's server writes it.

export interface Found {
  kind: FoundKind;
  id: string;
  /** ISO, on the server's clock. */
  at: string;
}

const color = z.string().regex(COLOR);
export const lookSchema = z.strictObject({
  skin: color,
  hair: z.strictObject({ color, shape: z.enum(PIECES.hair), part: z.union([z.literal(1), z.literal(-1)]) }),
  beard: z.enum(PIECES.beard),
  beardColor: color.optional(),
  glasses: z.enum(PIECES.glasses),
  head: z.enum(PIECES.head),
  top: z.strictObject({ color, style: z.enum(PIECES.top) }),
  legs: z.enum(PIECES.legs),
  trousers: color,
  shoes: z.enum(PIECES.shoes),
  shoeColor: color,
  extra: z.enum(PIECES.extra),
  back: z.enum(PIECES.back),
  accent: color,
  accent2: color,
});

/** The faders of the mixing desk, from silent to half as loud again. */
export const FADERS = ["main", "music", "amb", "steps", "world", "emo", "wx", "ui", "cues"] as const;
const fader = z.number().min(0).max(1.5).optional();

/** The Options a player chooses. One the page didn't set yet is left out: the game's own default then holds. */
export const gameOptions = z.strictObject({
  /** A piece's name, "*" for all of them in turn, "" for none. */
  music: z.string().regex(/^(?:\*|[a-z0-9-]{0,40})$/).optional(),
  musicRate: z.enum(["rare", "normal", "often"]).optional(),
  amb: z.boolean().optional(),
  bots: z.boolean().optional(),
  smooth: z.boolean().optional(),
  grain: z.enum(["a", "b", "c", "bc"]).optional(),
  /** Seconds, and turns a second: the camera's three paces. */
  seeDelay: z.number().min(0).max(60).optional(),
  seeTurn: z.number().min(0).max(60).optional(),
  zoneCam: z.boolean().optional(),
  emoFlash: z.boolean().optional(),
  /** The figures under the clock: hidden, three of them, or the whole list. */
  stats: z.enum(["off", "line", "list"]).optional(),
  mix: z.strictObject(Object.fromEntries(FADERS.map((k) => [k, fader])) as Record<(typeof FADERS)[number], typeof fader>).optional(),
});
export type GameOptions = z.infer<typeof gameOptions>;

/** A profile picture's name at Discord, "a_" first when it moves. */
export const AVATAR = z.string().regex(/^(?:a_)?[0-9a-f]{1,64}$/);

const FINALES = ["secrets", "places", "archives"] as const;
/** What the page remembers of the visit itself. None of it opens anything. */
export const gameNotes = z.strictObject({
  /** The entry was played: the character is made. */
  entered: z.boolean(),
  /** Their answer about showing their picture to the model. Null: not asked. */
  photo: z.boolean().nullable(),
  /** The profile picture their character was settled on, by its Discord hash; "" for none. Absent: not known, from before it was kept. */
  avatar: AVATAR.or(z.literal("")).optional(),
  /** The finales already played, and when. */
  finales: z.partialRecord(z.enum(FINALES), z.iso.datetime()),
  /** How many pets they had when the key was last explained, or that they used it. */
  petKey: z.union([z.literal("used"), z.int().min(0).max(PETS.length)]).nullable(),
  /** Seconds played and metres walked. The server lets them grow no faster than time does. */
  playedS: z.number().min(0),
  walkedM: z.number().min(0),
});
export type GameNotes = z.infer<typeof gameNotes>;

/** GET /api/jeu/compte: null for what they never chose. */
export const gameAccount = z.strictObject({
  found: z.array(z.strictObject({ kind: z.enum(FOUND_KINDS), id: z.string(), at: z.iso.datetime() })),
  look: lookSchema.nullable(),
  /** The paid pieces that are theirs, "head:crown". */
  owned: z.array(z.string()).default([]),
  /** The pets and the emotes they bought. */
  pets: z.array(z.string()).default([]),
  emotes: z.array(z.string()).default([]),
  pet: z.enum(PETS).nullable(),
  options: gameOptions.nullable(),
  notes: gameNotes.nullable(),
});
export type GameAccount = z.infer<typeof gameAccount>;

/** A place's name in a message: the longest is a salon's, 26 characters. */
export const PLACE_ID = z.string().regex(/^[a-z0-9-]{1,40}$/);

/** The pets nobody sells: what must be found first. */
export const PET_NEEDS: Partial<Record<Pet, { kind: FoundKind; ids: readonly string[] }>> = {
  cle: { kind: "secret", ids: SECRET_IDS },
  mini9: { kind: "archive", ids: ARCHIVE_IDS },
};
