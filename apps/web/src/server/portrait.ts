import { aiCostSince, askPortrait, portraitOf, portraitsCost, readSettings, schema, type BotSettings, type Database } from "@archive-9/db";
import { BUDGET_TASKS, type Budgets } from "@archive-9/core";
import { AVATAR, lookSchema } from "@archive-9/game-protocol/account";
import { PORTRAIT_SHARE, PORTRAIT_STATES, PORTRAIT_WAIT_MS, PORTRAITS_A_DAY, SUBJECTS, type PortraitAnswer, type PortraitAsk, type PortraitState } from "@archive-9/game-protocol/portrait";
import { eq } from "drizzle-orm";

// The game's page shows a profile picture to the model through here: it says who agreed, and to which picture. The bot, which has the
// key, does the rest (apps/bot/src/portraits.ts).

export interface PortraitDeps {
  db: Database;
  /** The caps in force. */
  caps: (settings: BotSettings) => Budgets;
}

const said = (state: PortraitAnswer["state"]): PortraitAnswer => ({ state, subject: null, says: null, look: null });

async function answerOf(db: Database, memberId: string, avatar: string): Promise<PortraitAnswer | null> {
  const last = await portraitOf(db, memberId, avatar, PORTRAIT_WAIT_MS);
  if (!last) return null;
  // What the bot does with it meanwhile, or why nothing left, is between the two of them.
  const state = last.status === "asking" ? "waiting" : (PORTRAIT_STATES.find((s) => s === last.status) ?? "down");
  const look = lookSchema.safeParse(last.look).data ?? null;
  // A character from another version, that the game no longer knows.
  if (state === "redo" && !look) return said("down");
  return { state, subject: SUBJECTS.find((s) => s === last.subject) ?? null, says: last.says, look };
}

/** Their picture, whether one can be sent now, and what was last said of it. */
export async function readPortraitState({ db, caps }: PortraitDeps, memberId: string): Promise<PortraitState> {
  const [member] = await db.select({ avatar: schema.members.avatar }).from(schema.members).where(eq(schema.members.id, memberId));
  const avatar = AVATAR.safeParse(member?.avatar).data ?? null;
  const [answer, settings, spent, theirs] = await Promise.all([avatar === null ? null : answerOf(db, memberId, avatar), readSettings(db), aiCostSince(db, BUDGET_TASKS.vision, new Date(Date.now() - 86_400_000)), portraitsCost(db)]);
  const cap = caps(settings).vision;
  return { avatar, cap: spent >= cap || theirs >= cap * PORTRAIT_SHARE, answer };
}

/** They agreed to show it. What was already answered is given back: nothing leaves twice. */
export async function askForPortrait(deps: PortraitDeps, memberId: string, { avatar, look }: PortraitAsk): Promise<PortraitState> {
  const before = await readPortraitState(deps, memberId);
  if (before.avatar === avatar) {
    if (before.answer && ["ok", "redo", "waiting"].includes(before.answer.state)) return before;
    if (before.cap) return { ...before, answer: said("cap") };
  }
  const asked = await askPortrait(deps.db, { memberId, avatar, code: look }, { waitMs: PORTRAIT_WAIT_MS, perDay: PORTRAITS_A_DAY });
  return { ...before, answer: asked === "asked" ? ((await answerOf(deps.db, memberId, avatar)) ?? said("down")) : said(asked) };
}
