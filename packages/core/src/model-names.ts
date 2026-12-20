/** Brand spellings the plain title case gets wrong. */
const WORDS: Record<string, string> = { deepseek: "DeepSeek", glm: "GLM", gpt: "GPT", qwen: "Qwen", llama: "Llama" };

/**
 * A model as people read it: `deepseek/deepseek-v4.1-flash-1214` → « DeepSeek V4.1 Flash -1214 ».
 * gpt-oss and OpenRouter's pickers keep their own names.
 */
export function modelLabel(model: string): string {
  if (model === "openrouter/free") return model;
  if (model.includes("gpt-oss")) return model.split("/").pop() ?? model;
  const name = model.split("/").pop() ?? model;
  const dated = /-(\d{4})$/.exec(name);
  const words = (dated ? name.slice(0, -5) : name).split("-").map((w) => WORDS[w] ?? (/^v\d/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)));
  return `${words.join(" ")}${dated ? ` -${dated[1] ?? ""}` : ""}`;
}

/** The provider as the site names it. */
export const PROVIDER_LABELS: Record<string, string> = { openrouter: "OpenRouter", groq: "Groq", gateway: "Token Pass" };

/** The model's version date (`-1214`) taken off: what Vercel lists its other snapshots under. */
export const undatedModel = (model: string) => model.replace(/-\d{4}$/, "");

/** A chain's link as the site writes it: `gateway:deepseek/deepseek-v4.1-flash-1214` → « DeepSeek V4.1 Flash -1214 · Token Pass ». */
export function routeLabel(id: string): string {
  const colon = id.indexOf(":");
  const provider = id.slice(0, colon);
  const [model = "", hosts] = id.slice(colon + 1).split("@");
  const first = hosts?.split("|")[0];
  const host = first ? ` (${first.charAt(0).toUpperCase()}${first.slice(1)})` : "";
  return `${modelLabel(model)} · ${PROVIDER_LABELS[provider] ?? provider}${host}`;
}
