import { z } from "zod";

const blank = (v: unknown) => (v === "" ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  GAME_PORT: z.coerce.number().int().positive().default(8091),
  /** The only address whose pages may connect. */
  SITE_URL: z.url().transform((url) => new URL(url).origin),
  /** Shared with the site, which signs the tickets. */
  GAME_SECRET: z.string().min(32),
  /** Set by the trial's image only: this server answers at /jeu-essai, page included. */
  GAME_TRIAL: z.stringbool().default(false),
  /** The database, as archive9_game. Unset: nothing of a player is kept, their browser does it. */
  GAME_DATABASE_URL: z.preprocess(blank, z.url().optional()),
  /** The ROY service of Royaume Games, and the key it gave this game. Without both, the shop is closed and rewards wait. */
  ROY_API_URL: z.preprocess(blank, z.url({ protocol: /^https$/ }).optional()),
  // No space nor line break: a header refuses them, with the key in its words.
  ROY_API_KEY: z.preprocess(blank, z.string().regex(/^[\x21-\x7e]+$/, "not a key").optional()),
});

export type GameEnv = z.infer<typeof schema>;

export function parseGameEnv(source: Record<string, string | undefined> = process.env): GameEnv {
  const result = schema.safeParse(source);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  return result.data;
}
