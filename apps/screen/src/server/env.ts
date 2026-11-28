import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  PORT: z.coerce.number().int().positive().default(8090),
  BOT_TIMEZONE: z.string().default("Europe/Paris"),
  /** The screen's own read-only Postgres user, created by the bot. */
  SCREEN_DATABASE_URL: z.url(),
});

export type ScreenEnv = z.infer<typeof schema>;

export function parseScreenEnv(source: Record<string, string | undefined> = process.env): ScreenEnv {
  const result = schema.safeParse(source);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  return result.data;
}
