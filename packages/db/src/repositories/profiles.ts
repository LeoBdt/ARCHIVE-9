import { and, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { readBotStateKey, writeBotState } from "./events.ts";
import { forgetTester } from "./settings.ts";
import { aiExchanges, aiUsage, members, messages, profileFacts, profileSummaries, relationships, skills, factCorrections, feedback, memberPreferences, voiceWelcomes, decisions, botEvents, settingChanges, followUps, gamePlayers, gamePortraits, unitMeetings, unitNotes, unitTasks } from "../schema.ts";

export async function profileOverview(db: Database, memberId: string) {
  const [[member], [facts], [msgs], [summary], [relation]] = await Promise.all([
    db.select().from(members).where(eq(members.id, memberId)),
    db
      .select({ n: count() })
      .from(profileFacts)
      .where(and(eq(profileFacts.memberId, memberId), isNull(profileFacts.supersededBy), isNull(profileFacts.deletedAt))),
    db.select({ n: count() }).from(messages).where(eq(messages.authorId, memberId)),
    db.select().from(profileSummaries).where(eq(profileSummaries.memberId, memberId)),
    db.select().from(relationships).where(eq(relationships.memberId, memberId)),
  ]);
  return {
    member,
    factCount: facts?.n ?? 0,
    messageCount: msgs?.n ?? 0,
    summary: summary?.summary ?? null,
    tagline: summary?.tagline ?? null,
    relationship: relation ?? null,
  };
}

/** Who did something, once they asked to be forgotten: no one's ID. Null would say the unit, or the evening, did it. */
export const FORGOTTEN = "0";

/** True for anything holding this ID, or one of these words, however deep. */
function mentions(id: string, words: string[]): (value: unknown) => boolean {
  const plain = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
  const wanted = [...new Set(words.map(plain))].filter(Boolean);
  const holds = (value: unknown): boolean => {
    if (typeof value === "string") return value === id || wanted.some((w) => plain(value).includes(w));
    return typeof value === "object" && value !== null && Object.values(value).some(holds);
  };
  return holds;
}

/**
 * Erases everything ARCHIVE-9 knows about a member, including facts they reported about
 * others, and flags them as opted out so nothing new is stored.
 */
export async function forgetMember(db: Database, memberId: string, how: { webhook?: boolean } = {}): Promise<void> {
  await db.transaction(async (tx) => {
    // Whatever is being written about them elsewhere waits, then finds them gone (the game's server lets someone in: game-store.ts).
    await tx.select({ id: members.id }).from(members).where(eq(members.id, memberId)).for("update");
    // Read before it goes: a unit may have quoted it word for word, without their name. A single word is no quote.
    const facts = await tx.select({ content: profileFacts.content }).from(profileFacts).where(or(eq(profileFacts.memberId, memberId), eq(profileFacts.reportedBy, memberId)));
    const fixes = await tx.select({ content: factCorrections.content, after: factCorrections.newContent, reason: factCorrections.reason }).from(factCorrections).where(eq(factCorrections.memberId, memberId));
    const said = await tx.select({ content: feedback.content }).from(feedback).where(eq(feedback.authorId, memberId));
    const quotes = [...facts.map((f) => f.content), ...fixes.flatMap((f) => [f.content, f.after ?? "", f.reason]), ...said.map((f) => f.content)].filter((q) => /\S\s+\S/.test(q));
    // Their DM channels go entirely, ARCHIVE-9's answers included.
    const dms = await tx
      .selectDistinct({ channelId: messages.channelId })
      .from(messages)
      .where(and(eq(messages.authorId, memberId), isNull(messages.guildId)));
    if (dms.length > 0) await tx.delete(messages).where(inArray(messages.channelId, dms.map((dm) => dm.channelId)));
    await tx.delete(messages).where(eq(messages.authorId, memberId));
    await tx.delete(profileFacts).where(or(eq(profileFacts.memberId, memberId), eq(profileFacts.reportedBy, memberId)));
    await tx.delete(profileSummaries).where(eq(profileSummaries.memberId, memberId));
    await tx.delete(relationships).where(eq(relationships.memberId, memberId));
    await forgetTester(tx, memberId);
    await tx.delete(factCorrections).where(eq(factCorrections.memberId, memberId));
    await tx.delete(feedback).where(eq(feedback.authorId, memberId));
    await tx.delete(memberPreferences).where(eq(memberPreferences.memberId, memberId));
    await tx.delete(voiceWelcomes).where(eq(voiceWelcomes.memberId, memberId));
    await tx.delete(followUps).where(eq(followUps.memberId, memberId));
    // Their game: the discoveries and the objects go with it.
    await tx.delete(gamePlayers).where(eq(gamePlayers.memberId, memberId));
    await tx.delete(gamePortraits).where(eq(gamePortraits.memberId, memberId));
    // What the models read or wrote about them goes too: their replies' calls, and any exchange naming them.
    const [who] = await tx.select({ username: members.username, displayName: members.displayName }).from(members).where(eq(members.id, memberId));
    // A webhook wears a real member's name: only its ID points at it, or their data would go with it.
    const names = (how.webhook ? [memberId] : [memberId, who?.username, who?.displayName]).filter((n): n is string => typeof n === "string" && n.length >= 3);
    const like = (n: string) => `%${n.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const theirRuns = tx.select({ runId: decisions.runId }).from(decisions).where(eq(decisions.authorId, memberId));
    await tx.delete(aiExchanges).where(
      or(
        inArray(aiExchanges.usageId, tx.select({ id: aiUsage.id }).from(aiUsage).where(inArray(aiUsage.runId, theirRuns))),
        ...names.map((n) => sql`(${aiExchanges.request}::text ilike ${like(n)} or ${aiExchanges.steps}::text ilike ${like(n)})`),
      ),
    );
    // The units forget them too: notes and tasks about them go, the others lose the words that name or quote them.
    const about = mentions(memberId, [...names, ...quotes]);
    const goneNotes: string[] = [];
    for (const n of await tx.select().from(unitNotes)) {
      if (n.memberId === memberId || about(n.content)) goneNotes.push(n.id);
      else if (about(n.reason) || about(n.before)) await tx.update(unitNotes).set({ reason: about(n.reason) ? null : n.reason, before: n.before && { ...n.before, signals: n.before.signals.filter((x) => !about(x)) } }).where(eq(unitNotes.id, n.id));
    }
    if (goneNotes.length) await tx.delete(unitNotes).where(inArray(unitNotes.id, goneNotes));
    await tx.update(unitNotes).set({ decidedBy: FORGOTTEN }).where(eq(unitNotes.decidedBy, memberId));

    const goneTasks: string[] = [];
    for (const t of await tx.select().from(unitTasks)) {
      if (t.askedBy === memberId || about(t.target)) goneTasks.push(t.id);
      else if (about(t.why) || about(t.result)) await tx.update(unitTasks).set({ why: about(t.why) ? null : t.why, result: about(t.result) ? null : t.result }).where(eq(unitTasks.id, t.id));
    }
    if (goneTasks.length) await tx.delete(unitTasks).where(inArray(unitTasks.id, goneTasks));

    for (const m of await tx.select().from(unitMeetings)) {
      const called = m.calledBy === memberId;
      if (!called && !about([m.turns, m.plan, m.days])) continue;
      const days = m.days.map((d) => ({ ...d, signals: d.signals.filter((x) => !about(x)) }));
      await tx.update(unitMeetings).set({ calledBy: called ? FORGOTTEN : m.calledBy, turns: m.turns.filter((t) => !about(t)), plan: m.plan.filter((i) => !about(i)), days }).where(eq(unitMeetings.id, m.id));
    }

    // Their rows in the journal: an order they gave, or someone else gave about them, goes with its task.
    for (const e of await tx.select({ id: botEvents.id, data: botEvents.data }).from(botEvents).where(inArray(botEvents.kind, ["unit_note", "unit_order"]))) {
      const { reason, ...rest } = e.data;
      if (goneNotes.includes(String(rest.noteId)) || goneTasks.includes(String(rest.taskId)) || about(rest)) await tx.delete(botEvents).where(eq(botEvents.id, e.id));
      else if (about(reason)) await tx.update(botEvents).set({ data: { ...rest, reason: null } }).where(eq(botEvents.id, e.id));
    }
    const seated = await readBotStateKey<{ at: string; rooms: { channelId: string; members: string[] }[] }>(tx, "voice_rooms");
    if (seated?.rooms.some((r) => r.members.includes(memberId))) await writeBotState(tx, "voice_rooms", { ...seated, rooms: seated.rooms.map((r) => ({ ...r, members: r.members.filter((id) => id !== memberId) })) });
    // The journal keeps no trace of them: their decisions go, the events lose their name.
    await tx.delete(decisions).where(eq(decisions.authorId, memberId));
    await tx.update(botEvents).set({ memberId: null, data: {} }).where(eq(botEvents.memberId, memberId));
    await tx.update(settingChanges).set({ changedBy: null }).where(eq(settingChanges.changedBy, memberId));
    // A webhook's dossier is deleted by the owner from the site, who journals it themselves.
    if (!how.webhook) await tx.insert(botEvents).values({ kind: "access", summary: "Quelqu'un a utilisé /oublie-moi : son dossier est effacé." });
    await tx
      .update(skills)
      .set({ deletedAt: sql`now()`, deletedBy: memberId })
      .where(and(eq(skills.authorId, memberId), isNull(skills.deletedAt)));
    if (how.webhook) await tx.delete(members).where(eq(members.id, memberId));
    else await tx.update(members).set({ optedOutAt: sql`now()`, nameHistory: [] }).where(eq(members.id, memberId));
  });
}

/** What deleting a webhook's dossier takes with it, for the confirmation and the journal line. */
export async function webhookDossierWeight(db: Database, memberId: string): Promise<{ messages: number; facts: number; elsewhere: number; name: string | null }> {
  const [row] = await db
    .select({
      name: sql<string | null>`(select coalesce(display_name, username) from members where id = ${memberId})`,
      messages: sql<number>`(select count(*)::int from messages where author_id = ${memberId})`,
      facts: sql<number>`(select count(*)::int from profile_facts where member_id = ${memberId} or reported_by = ${memberId})`,
      elsewhere: sql<number>`(select count(*)::int from profile_facts where reported_by = ${memberId} and member_id <> ${memberId})`,
    })
    .from(sql`(select 1) one`);
  return row ?? { messages: 0, facts: 0, elsewhere: 0, name: null };
}

/** Candidates for the webhook check: bots the site lists that were never checked. Units and the bot itself are left to the caller. */
export async function unverifiedBots(db: Database): Promise<string[]> {
  const rows = await db.select({ id: members.id }).from(members).where(and(eq(members.isBot, true), eq(members.isWebhook, false), eq(members.isServer, false)));
  return rows.map((r) => r.id);
}

export async function markWebhook(db: Database, memberId: string): Promise<void> {
  await db.update(members).set({ isWebhook: true }).where(eq(members.id, memberId));
}

export async function isWebhookDossier(db: Database, memberId: string): Promise<boolean> {
  const [m] = await db.select({ w: members.isWebhook }).from(members).where(eq(members.id, memberId));
  return m?.w === true;
}

export async function optBackIn(db: Database, memberId: string): Promise<void> {
  await db.update(members).set({ optedOutAt: null }).where(eq(members.id, memberId));
}
