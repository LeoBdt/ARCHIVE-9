import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  GAME_PORT: z.coerce.number().int().positive().default(8091),
});

export type GameEnv = z.infer<typeof schema>;

export function parseGameEnv(source: Record<string, string | undefined> = process.env): GameEnv {
  const result = schema.safeParse(source);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  return result.data;
}
