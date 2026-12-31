import { parseRoute, type ModelRef } from "@archive-9/ai";
import { UNIT_IDS, type UnitId } from "@archive-9/core";
import { z } from "zod";

const snowflake = z.string().regex(/^\d{17,20}$/, "expected a Discord ID");

const list = z
  .string()
  .default("")
  .transform((value) => value.split(",").map((item) => item.trim()).filter(Boolean));

const idList = list.pipe(z.array(snowflake));

const route = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value, ctx): ModelRef[] => {
      try {
        return parseRoute(value);
      } catch (error) {
        ctx.addIssue({ code: "custom", message: (error as Error).message });
        return z.NEVER;
      }
    });

/** A daily budget in USD; left empty in .env, it keeps its default instead of becoming 0. */
/** A daily cap in USD. Unset: the site's value or the default applies (see Réglages). */
const budget = () => z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().nonnegative().optional());

const secret = () => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().optional());

/** DeepSeek on Vercel's Token Pass, pinned to its 14 December snapshot: a new one changes nothing until a bench and a PR. */
const PASS = "gateway:deepseek/deepseek-v4.1-flash-1214";
const DEEPSEEK = "openrouter:deepseek/deepseek-v4.1-flash";

export const DEFAULT_ROUTES = {
  // Cerebras answers in ~0.4 s; DeepInfra is right too, but takes 7 to 15 s. The pass would add ~0.5 s to every message.
  triage: "openrouter:openai/gpt-oss-120b@cerebras|google-vertex|deepinfra,groq:openai/gpt-oss-20b",
  // The pass first; OpenRouter when its 5-hour window or its month is spent, or without AI_GATEWAY_API_KEY.
  reply: `${PASS},${DEEPSEEK},openrouter:openai/gpt-oss-120b,openrouter:openrouter/free`,
  analysis: `${PASS},${DEEPSEEK}`,
  reflection: `${PASS},${DEEPSEEK}`,
  vision: `${PASS},${DEEPSEEK},openrouter:google/gemini-3.1-flash-lite`,
};

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  HEALTH_PORT: z.coerce.number().int().positive().default(3001),
  BOT_TIMEZONE: z.string().default("Europe/Paris"),
  /** Set by the image build. */
  GIT_SHA: z.string().default("dev"),

  DATABASE_URL: z.url(),

  DISCORD_TOKEN: z.string().min(1),
  DISCORD_GUILD_ID: snowflake,
  /** ARCHIVE-1 to 8's own bot accounts. Each is optional: without its token, ARCHIVE-9 speaks for that unit. */
  ARCHIVE_1_TOKEN: secret(),
  ARCHIVE_2_TOKEN: secret(),
  ARCHIVE_3_TOKEN: secret(),
  ARCHIVE_4_TOKEN: secret(),
  ARCHIVE_5_TOKEN: secret(),
  ARCHIVE_6_TOKEN: secret(),
  ARCHIVE_7_TOKEN: secret(),
  ARCHIVE_8_TOKEN: secret(),
  KNOWN_AI_BOT_IDS: idList,
  BOT_ALIASES: list.default(["ARCHIVE-9", "ARCHIVE9", "archive 9", "A9"]),
  BOT_SOFT_ALIASES: list.default(["archive"]),
  LISTENED_CHANNEL_IDS: idList,
  /** The AGENTS category: free speech there, explicit @mentions and replies only elsewhere. */
  AGENTS_CATEGORY_ID: z.preprocess((v) => (v === "" ? undefined : v), snowflake.optional()),

  OPENROUTER_API_KEY: z.string().min(1),
  GROQ_API_KEY: z.string().min(1),
  /** Vercel AI Gateway key, restricted to the Token Pass. Unset: every `gateway:` link is skipped. */
  AI_GATEWAY_API_KEY: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  OPENROUTER_PROVIDER_ORDER: list.default(["deepinfra", "inference-net", "coreweave"]),
  /** Baidu serves DeepSeek but drops `tool_choice: required`, and costs twice as much. */
  OPENROUTER_PROVIDER_IGNORE: list.default(["baidu"]),
  AI_ROUTE_TRIAGE: route(DEFAULT_ROUTES.triage),
  AI_ROUTE_REPLY: route(DEFAULT_ROUTES.reply),
  AI_ROUTE_ANALYSIS: route(DEFAULT_ROUTES.analysis),
  AI_ROUTE_REFLECTION: route(DEFAULT_ROUTES.reflection),
  AI_ROUTE_VISION: route(DEFAULT_ROUTES.vision),
  /** OpenRouter embeddings model for the search index (1024 dimensions). */
  EMBEDDING_MODEL: z.string().default("baai/bge-m3"),

  ANALYSIS_DAILY_BUDGET_USD: budget(),
  /** Looking at images and reading files, over 24 h. */
  VISION_DAILY_BUDGET_USD: budget(),
  /** Past this over 24 h, only humans who mention or reply get an answer, from free models. */
  REPLY_DAILY_BUDGET_USD: budget(),
  TRIAGE_DAILY_BUDGET_USD: budget(),
  /** Its voice in voice channels (the text of a welcome counts as a reply). */
  VOICE_DAILY_BUDGET_USD: budget(),
  /** Web searches and pages read through the engine, over 24 h. */
  WEB_DAILY_BUDGET_USD: budget(),
  /** Which engine searches the web. Unset: the one whose key is set, Tavily first. No key: it reads links, never searches. */
  WEB_SEARCH_ENGINE: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["tavily", "exa"]).optional()),
  TAVILY_API_KEY: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  EXA_API_KEY: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  /** Password of the site's read-mostly Postgres user, created by the bot. Unset: no site. */
  WEB_DB_PASSWORD: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  /** Password of the desk screen's read-only Postgres user, created by the bot. Unset: no screen. */
  SCREEN_DB_PASSWORD: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  /** Password of the game server's Postgres user, created by the bot. Unset: the game keeps its players' progress in their browser. */
  GAME_DB_PASSWORD: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  /** The site's public address: in the bio, and given to the model to link it in full. */
  SITE_URL: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),
  /** The site's owner: one of its admins, who may query the bot's database through it. */
  SITE_OWNER_ID: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\d{17,20}$/).optional()),
  /** Its voice in voice channels, through OpenRouter, paid per character. Empty: it never joins voice. */
  SPEECH_MODEL: z.string().default("microsoft/mai-voice-2.1-flash"),
  SPEECH_VOICE: z.string().min(1).default("fr-FR-Marc:MAI-Voice-2.1-Flash"),
  /** Public repository: the changelog, and the code of the site and le direct (`myCode`). */
  GITHUB_REPO: z.string().regex(/^[\w.-]+\/[\w.-]+$/).default("LeoBdt/ARCHIVE-9"),
  /** Raw messages are deleted after this many days. Unset: kept forever. */
  MESSAGE_RETENTION_DAYS: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
});

export type Env = z.infer<typeof schema>;

/** Without the gateway's key its links are dropped; a chain left empty is a mistake in the routes. */
function reachable(env: Env, task: string, refs: ModelRef[]): ModelRef[] {
  const kept = env.AI_GATEWAY_API_KEY ? refs : refs.filter((r) => r.provider !== "gateway");
  if (kept.length === 0) throw new Error(`The ${task} route has only gateway models and AI_GATEWAY_API_KEY is not set`);
  return kept;
}

/** Every task's chain. Embeddings go through their own client, so they share the analysis entry here. */
export function routesFrom(env: Env) {
  return {
    triage: reachable(env, "triage", env.AI_ROUTE_TRIAGE),
    reply: reachable(env, "reply", env.AI_ROUTE_REPLY),
    analysis: reachable(env, "analysis", env.AI_ROUTE_ANALYSIS),
    reflection: reachable(env, "reflection", env.AI_ROUTE_REFLECTION),
    vision: reachable(env, "vision", env.AI_ROUTE_VISION),
    embedding: reachable(env, "analysis", env.AI_ROUTE_ANALYSIS),
    // Kept for the cost history of the voice test; nothing uses it now.
    voice: reachable(env, "triage", env.AI_ROUTE_TRIAGE),
  };
}

/** The units' tokens that are set. The same token twice would connect one bot twice: refused at start. */
export function unitTokens(env: Env): Map<UnitId, string> {
  const tokens = new Map<UnitId, string>();
  for (const unit of UNIT_IDS) {
    if (unit === 9) continue;
    const token = env[`ARCHIVE_${unit}_TOKEN`];
    if (!token) continue;
    if (token === env.DISCORD_TOKEN) throw new Error(`ARCHIVE_${String(unit)}_TOKEN is ARCHIVE-9's own token (DISCORD_TOKEN)`);
    const twin = [...tokens].find(([, t]) => t === token);
    if (twin) throw new Error(`ARCHIVE_${String(unit)}_TOKEN and ARCHIVE_${String(twin[0])}_TOKEN are the same token`);
    tokens.set(unit, token);
  }
  return tokens;
}

export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
