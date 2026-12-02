import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  PORT: z.coerce.number().int().positive().default(8090),
  BOT_TIMEZONE: z.string().default("Europe/Paris"),
  /** The bot's budget for replies over 24 h: le direct warns at 80 % and when it is spent. */
  REPLY_DAILY_BUDGET_USD: z.coerce.number().nonnegative().default(1),
  /** The screen's own read-only Postgres user, created by the bot. */
  SCREEN_DATABASE_URL: z.url(),
  /** Health endpoints shown on the machine screen, as name=url pairs. */
  SCREEN_SERVICES: z.string().default("bot=http://bot:3001/health,web=http://web:3000/health"),
});

export type ScreenEnv = z.infer<typeof schema>;

export function parseScreenEnv(source: Record<string, string | undefined> = process.env): ScreenEnv {
  const result = schema.safeParse(source);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  return result.data;
}
