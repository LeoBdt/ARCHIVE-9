import { z } from "zod";

const snowflake = z.string().regex(/^\d{17,20}$/, "expected a Discord ID");

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  PORT: z.coerce.number().int().positive().default(3000),
  BOT_TIMEZONE: z.string().default("Europe/Paris"),

  /** The site's own Postgres user, created by the bot. */
  DATABASE_URL: z.url(),
  SITE_URL: z.url(),
  /** Always admin, and the only one who names other admins. */
  SITE_OWNER_ID: snowflake,
  DISCORD_GUILD_ID: snowflake,
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_CLIENT_SECRET: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32),
  /** The screen's server on the internal network, relayed at /direct. */
  SCREEN_URL: z.url().default("http://screen:8090"),
  /** Shared with the game's server. Empty: the site has no game. */
  GAME_SECRET: z.union([z.literal("").transform(() => undefined), z.string().min(32)]).optional(),
  /** "on" when the game's server keeps the accounts in the database (compose sets both from GAME_DB_PASSWORD). Else each browser keeps its own. */
  GAME_SAVES: z.stringbool().default(false).catch(false),
  /** Shared with the game's trial (/jeu-essai). Anything unusable counts as none: a trial never stops the site. */
  GAME_TRIAL_SECRET: z.string().min(32).optional().catch(undefined),
  /** The trial's server on the internal network. */
  GAME_TRIAL_URL: z.url().default("http://game-essai:8091"),
});

export type WebEnv = z.infer<typeof schema>;

export function parseWebEnv(source: Record<string, string | undefined> = process.env): WebEnv {
  const result = schema.safeParse(source);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  const env = result.data;
  // With the same secret, a trial could let people into the real game.
  if (env.GAME_TRIAL_SECRET === env.GAME_SECRET) delete env.GAME_TRIAL_SECRET;
  return env;
}
