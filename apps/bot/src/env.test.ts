import { describe, expect, it } from "vitest";
import { parseEnv, routesFrom, unitTokens } from "./env.ts";

const base = {
  DATABASE_URL: "postgres://user:pass@localhost:5432/archive9",
  DISCORD_TOKEN: "token",
  DISCORD_GUILD_ID: "123456789012345678",
  OPENROUTER_API_KEY: "or",
  GROQ_API_KEY: "gq",
};

describe("parseEnv", () => {
  it("applies defaults", () => {
    const env = parseEnv(base);
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.HEALTH_PORT).toBe(3001);
    expect(env.KNOWN_AI_BOT_IDS).toEqual([]);
    expect(env.BOT_ALIASES).toContain("ARCHIVE-9");
    expect(env.AI_ROUTE_REPLY.map((ref) => ref.id)).toEqual([
      "gateway:deepseek/deepseek-v4.1-flash-1214",
      "openrouter:deepseek/deepseek-v4.1-flash",
      "openrouter:openai/gpt-oss-120b",
      "openrouter:openrouter/free",
    ]);
    expect(env).toMatchObject({ GITHUB_REPO: "LeoBdt/ARCHIVE-9" });
    expect(env.MESSAGE_RETENTION_DAYS).toBeUndefined();
    expect(parseEnv({ ...base, MESSAGE_RETENTION_DAYS: "" }).MESSAGE_RETENTION_DAYS).toBeUndefined();
    expect(parseEnv({ ...base, MESSAGE_RETENTION_DAYS: "90" }).MESSAGE_RETENTION_DAYS).toBe(90);
    expect(env.ANALYSIS_DAILY_BUDGET_USD).toBeUndefined();
    expect(env.SITE_URL).toBeUndefined();
  });

  it("leaves a budget unset when its line is left empty", () => {
    expect(parseEnv({ ...base, TRIAGE_DAILY_BUDGET_USD: "", REPLY_DAILY_BUDGET_USD: "" })).toMatchObject({ TRIAGE_DAILY_BUDGET_USD: undefined, REPLY_DAILY_BUDGET_USD: undefined });
    expect(parseEnv({ ...base, TRIAGE_DAILY_BUDGET_USD: "0" }).TRIAGE_DAILY_BUDGET_USD).toBe(0);
  });

  it("validates the learning settings", () => {
    expect(parseEnv({ ...base, SITE_URL: "https://archives.example.org", ANALYSIS_DAILY_BUDGET_USD: "0.5" })).toMatchObject({ SITE_URL: "https://archives.example.org", ANALYSIS_DAILY_BUDGET_USD: 0.5 });
    expect(() => parseEnv({ ...base, SITE_URL: "pas une adresse" })).toThrow(/SITE_URL/);
  });

  it("reads the AGENTS category and the reply budget", () => {
    expect(parseEnv({ ...base, AGENTS_CATEGORY_ID: "1574094410830844105", REPLY_DAILY_BUDGET_USD: "2.5" })).toMatchObject({
      AGENTS_CATEGORY_ID: "1574094410830844105",
      REPLY_DAILY_BUDGET_USD: 2.5,
    });
    expect(parseEnv({ ...base, AGENTS_CATEGORY_ID: "" }).AGENTS_CATEGORY_ID).toBeUndefined();
    expect(parseEnv(base).REPLY_DAILY_BUDGET_USD).toBeUndefined();
    expect(parseEnv({ ...base, VOICE_DAILY_BUDGET_USD: "0.5" }).VOICE_DAILY_BUDGET_USD).toBe(0.5);
  });

  it("splits and trims ID lists", () => {
    const env = parseEnv({ ...base, KNOWN_AI_BOT_IDS: "123456789012345678, 876543210987654321," });
    expect(env.KNOWN_AI_BOT_IDS).toEqual(["123456789012345678", "876543210987654321"]);
  });

  it("rejects a malformed Discord ID", () => {
    expect(() => parseEnv({ ...base, KNOWN_AI_BOT_IDS: "not-an-id" })).toThrow(/KNOWN_AI_BOT_IDS/);
  });

  it("rejects an invalid route", () => {
    expect(() => parseEnv({ ...base, AI_ROUTE_TRIAGE: "gemini:flash" })).toThrow(/AI_ROUTE_TRIAGE/);
  });

  it("reports missing required variables", () => {
    expect(() => parseEnv({})).toThrow(/DISCORD_TOKEN/);
  });

  it("skips the gateway's links without its key", () => {
    const route = { AI_ROUTE_REPLY: "gateway:zai/glm-5.3,openrouter:deepseek/deepseek-v4.1-flash" };
    expect(routesFrom(parseEnv({ ...base, ...route })).reply.map((r) => r.id)).toEqual(["openrouter:deepseek/deepseek-v4.1-flash"]);
    expect(routesFrom(parseEnv({ ...base, ...route, AI_GATEWAY_API_KEY: "vck" })).reply.map((r) => r.id)).toEqual(["gateway:zai/glm-5.3", "openrouter:deepseek/deepseek-v4.1-flash"]);
    expect(() => routesFrom(parseEnv({ ...base, AI_ROUTE_REFLECTION: "gateway:zai/glm-5.3" }))).toThrow(/reflection/);
  });
});

describe("unitTokens", () => {
  it("keeps the tokens that are set, each once", () => {
    expect([...unitTokens(parseEnv({ ...base, ARCHIVE_1_TOKEN: "", ARCHIVE_5_TOKEN: " five " }))]).toEqual([[5, "five"]]);
    expect(unitTokens(parseEnv(base)).size).toBe(0);
  });

  it("never connects the same bot twice", () => {
    expect(() => unitTokens(parseEnv({ ...base, ARCHIVE_5_TOKEN: "token" }))).toThrow(/ARCHIVE_5_TOKEN/);
    expect(() => unitTokens(parseEnv({ ...base, ARCHIVE_5_TOKEN: "x", ARCHIVE_6_TOKEN: "x" }))).toThrow(/ARCHIVE_6_TOKEN and ARCHIVE_5_TOKEN/);
  });
});
