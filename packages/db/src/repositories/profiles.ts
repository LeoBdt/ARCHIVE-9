import { and, count, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../client.ts";
import { aiExchanges, aiUsage, members, messages, profileFacts, profileSummaries, relationships, skills, factCorrections, feedback, memberPreferences, voiceWelcomes, decisions, botEvents, settingChanges, followUps, unitMeetings, unitNotes, unitTasks } from "../schema.ts";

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

/**
 * Erases everything ARCHIVE-9 knows about a member, including facts they reported about
 * others, and flags them as opted out so nothing new is stored.
 */
export async function forgetMember(db: Database, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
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
    await tx.delete(factCorrections).where(eq(factCorrections.memberId, memberId));
    await tx.delete(feedback).where(eq(feedback.authorId, memberId));
    await tx.delete(memberPreferences).where(eq(memberPreferences.memberId, memberId));
    await tx.delete(voiceWelcomes).where(eq(voiceWelcomes.memberId, memberId));
    await tx.delete(followUps).where(eq(followUps.memberId, memberId));
    // What the models read or wrote about them goes too: their replies' calls, and any exchange naming them.
    const [who] = await tx.select({ username: members.username, displayName: members.displayName }).from(members).where(eq(members.id, memberId));
    const names = [memberId, who?.username, who?.displayName].filter((n): n is string => typeof n === "string" && n.length >= 3);
    const like = (n: string) => `%${n.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const theirRuns = tx.select({ runId: decisions.runId }).from(decisions).where(eq(decisions.authorId, memberId));
    await tx.delete(aiExchanges).where(
      or(
        inArray(aiExchanges.usageId, tx.select({ id: aiUsage.id }).from(aiUsage).where(inArray(aiUsage.runId, theirRuns))),
        ...names.map((n) => sql`(${aiExchanges.request}::text ilike ${like(n)} or ${aiExchanges.steps}::text ilike ${like(n)})`),
      ),
    );
    // The units forget them too: their notes and tasks go, and what a meeting said of them.
    await tx.delete(unitNotes).where(or(eq(unitNotes.memberId, memberId), ...names.map((n) => ilike(unitNotes.content, like(n)))));
    await tx.delete(unitTasks).where(or(eq(unitTasks.askedBy, memberId), sql`${unitTasks.target}->>'memberId' = ${memberId}`, ...names.map((n) => sql`${unitTasks.target}->>'about' ilike ${like(n)}`)));
    await tx.delete(botEvents).where(and(eq(botEvents.kind, "unit_note"), or(...names.map((n) => sql`${botEvents.data}::text ilike ${like(n)}`))));
    const said = await tx.select().from(unitMeetings).where(or(...names.map((n) => sql`(${unitMeetings.turns}::text ilike ${like(n)} or ${unitMeetings.plan}::text ilike ${like(n)} or ${unitMeetings.days}::text ilike ${like(n)})`)));
    const named = (value: unknown) => names.some((n) => JSON.stringify(value).toLowerCase().includes(n.toLowerCase()));
    for (const m of said) {
      const days = m.days.map((d) => ({ ...d, signals: d.signals.filter((x) => !named(x)) }));
      await tx.update(unitMeetings).set({ turns: m.turns.filter((t) => !named(t)), plan: m.plan.filter((i) => !named(i)), days }).where(eq(unitMeetings.id, m.id));
    }
    // The journal keeps no trace of them: their decisions go, the events lose their name.
    await tx.delete(decisions).where(eq(decisions.authorId, memberId));
    await tx.update(botEvents).set({ memberId: null, data: {} }).where(eq(botEvents.memberId, memberId));
    await tx.update(settingChanges).set({ changedBy: null }).where(eq(settingChanges.changedBy, memberId));
    await tx.insert(botEvents).values({ kind: "access", summary: "Quelqu'un a utilisé /oublie-moi : son dossier est effacé." });
    await tx
      .update(skills)
      .set({ deletedAt: sql`now()`, deletedBy: memberId })
      .where(and(eq(skills.authorId, memberId), isNull(skills.deletedAt)));
    await tx
      .update(members)
      .set({ optedOutAt: sql`now()`, nameHistory: [] })
      .where(eq(members.id, memberId));
  });
}

export async function optBackIn(db: Database, memberId: string): Promise<void> {
  await db.update(members).set({ optedOutAt: null }).where(eq(members.id, memberId));
}
