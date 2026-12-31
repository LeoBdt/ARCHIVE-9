import type { Look } from "@archive-9/game-protocol/look";
import { PORTRAIT_MODEL, PORTRAIT_PROMPT, portraitReply, readPortrait } from "@archive-9/game-protocol/portrait";
import { generateText, Output } from "ai";
import type { AiRuntime } from "./runtime.ts";
import { readStructured } from "./structured.ts";
import type { UsageRecord } from "./usage.ts";
import type { ImageFrame } from "./vision.ts";

/** One model's time to answer: the two DeepSeek ones and the download fit in the minute the page waits. */
const MODEL_TIMEOUT_MS = 20_000;

export interface PortraitOutcome {
  answer: ReturnType<typeof readPortrait>;
  usage: UsageRecord[];
}

/** Whether the game's character looks like its member's profile picture, or the one it proposes instead, in free pieces only. Past `until` nobody waits: no model gets it any more. */
export async function checkPortrait(ai: AiRuntime, picture: ImageFrame, code: Look, until: number): Promise<PortraitOutcome> {
  const read = (result: unknown) => {
    const reply = readStructured(result, portraitReply);
    return reply && readPortrait(reply, code);
  };
  const outcome = await ai.generate(
    "vision",
    ({ model, providerOptions }) =>
      generateText({
        model,
        instructions: PORTRAIT_PROMPT,
        messages: [{ role: "user", content: [{ type: "text", text: JSON.stringify(code) }, { type: "file", data: picture.data, mediaType: picture.mediaType }] }],
        output: Output.object({ schema: portraitReply }),
        providerOptions,
        maxRetries: 0,
        // As for any picture (vision.ts): the character's JSON takes 200 of them, the rest is for thinking.
        maxOutputTokens: 3_000,
        abortSignal: AbortSignal.timeout(Math.max(1, Math.min(MODEL_TIMEOUT_MS, until - Date.now()))),
      }),
    {
      estimatedTokens: 2_500,
      only: (ref) => PORTRAIT_MODEL.test(ref.model) && Date.now() < until,
      accept: (result) => read(result) !== null,
      // The model's own words describe someone's picture: they stay out of the call's record, which everyone may read.
      explain: () => "not the expected JSON",
    },
  );
  // Nor is what was sent and answered kept for the journal.
  const usage = outcome.usage.map((u) => ({ ...u, exchange: null }));
  return { answer: outcome.ok ? read(outcome.result) : null, usage };
}
