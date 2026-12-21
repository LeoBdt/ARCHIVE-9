import { createActionTools } from "./actions.ts";
import { createCodeTools } from "./code.ts";
import type { ToolContext } from "./context.ts";
import { createFeedbackTools } from "./feedback.ts";
import { createFreeTools } from "./free.ts";
import { createHealthTools } from "./health.ts";
import { createMemoryTools } from "./memory.ts";
import { createProfileTools } from "./profile.ts";
import { createSkillTools } from "./skills.ts";
import { createTeamTools } from "./team.ts";
import { createWebTools } from "./web.ts";

export type { ToolContext } from "./context.ts";

/** Every tool beyond speaking, always given so the definitions stay identical and cached. */
export function createReplyTools(ctx: ToolContext) {
  return { ...createFreeTools(ctx), ...createMemoryTools(ctx), ...createHealthTools(ctx), ...createCodeTools(ctx), ...createTeamTools(ctx), ...createWebTools(ctx), ...createProfileTools(ctx), ...createFeedbackTools(ctx), ...createSkillTools(ctx), ...createActionTools(ctx) };
}
