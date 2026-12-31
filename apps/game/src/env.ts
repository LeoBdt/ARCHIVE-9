import { z } from "zod";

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
  GAME_DATABASE_URL: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),
});

export type GameEnv = z.infer<typeof schema>;

export function parseGameEnv(source: Record<string, string | undefined> = process.env): GameEnv {
  const result = schema.safeParse(source);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  return result.data;
}
