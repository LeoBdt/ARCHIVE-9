import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../client.ts";
import { balanceOf, costSources, lastOpenrouterSnapshot, openrouterDays, tokenPassOverview } from "./costs.ts";
import {
  aiUsage,
  decisions,
  factCategories,
  feedback,
  members,
  messages,
  profileFacts,
  profileSummaries,
  relationshipEvents,
  relationships,
  selfStateVersions,
  siteAdmins,
  skills,
} from "../schema.ts";
import { dmClosed } from "./journal.ts";
import { CLOSED_TEXT, closedFacts, hideReasons, opens } from "./private-dms.ts";
import { latestReleases } from "./releases.ts";
import { saveSelfState } from "./self-state.ts";

const DAY_MS = 24 * 60 * 60_000;
const memberName = sql<string>`coalesce(${members.displayName}, ${members.username})`;
/** People the site may show: not opted out, not the server row, and bots only when they are AI agents. */
const listed = and(isNull(members.optedOutAt), eq(members.isServer, false), or(eq(members.isBot, false), eq(members.isKnownAiBot, true)));
const currentFact = and(isNull(profileFacts.supersededBy), isNull(profileFacts.deletedAt));

/**
 * When a dossier last got or lost a fragment, over its rows of `profile_facts`. Not `updated_at`: a DM that says again what
 * was known moves it. Nor what went with someone's DMs, when they closed them.
 */
export const dossierChangedAt = sql<string | null>`greatest(max(${profileFacts.createdAt}), max(${profileFacts.deletedAt}) filter (where ${profileFacts.deletedBy} is distinct from 'mp-prives'))`;

const aliasesOf = (m: { username: string; displayName: string | null; nameHistory: { name: string }[] }) => {
  const name = m.displayName ?? m.username;
  return [...new Set([m.username, ...m.nameHistory.map((h) => h.name)])].filter((n) => n !== name);
};

/** Every profile, for the archives page: it searches and sorts on its own. */
export async function listDossiers(db: Database, query = "", limit = 400) {
  const q = query.trim().toLowerCase();
  const rows = await db
    .select({
      id: members.id,
      username: members.username,
      displayName: members.displayName,
      nameHistory: members.nameHistory,
      isBot: members.isBot,
      isWebhook: members.isWebhook,
      avatar: members.avatar,
      firstSeenAt: members.firstSeenAt,
      tagline: profileSummaries.tagline,
      affinity: relationships.affinity,
      trust: relationships.trust,
      facts: sql<number>`(select count(*)::int from profile_facts f where f.member_id = ${members.id} and f.superseded_by is null and f.deleted_at is null)`,
      messages: sql<number>`(select count(*)::int from messages m where m.author_id = ${members.id})`,
      changedAt: sql<string | null>`(select ${dossierChangedAt} from profile_facts where ${profileFacts.memberId} = ${members.id})`,
    })
    .from(members)
    .leftJoin(profileSummaries, eq(profileSummaries.memberId, members.id))
    .leftJoin(relationships, eq(relationships.memberId, members.id))
    .where(listed)
    .orderBy(asc(memberName))
    .limit(limit);
  const list = rows.map(({ username, displayName, nameHistory, ...r }) => ({ ...r, name: displayName ?? username, aliases: aliasesOf({ username, displayName, nameHistory }) }));
  return q ? list.filter((d) => [d.name, ...d.aliases].some((n) => n.toLowerCase().includes(q))) : list;
}

/** A Discord link to a source message, when it is still archived in a server channel. */
function sourceLink(guildId: string | null, channelId: string | null, messageId: string | null): string | null {
  if (!guildId || !channelId || !messageId) return null;
  // A welcome in voice has no message: the link opens the channel.
  return messageId.startsWith("voice:") ? `https://discord.com/channels/${guildId}/${channelId}` : `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

export async function listFactCategories(db: Database) {
  return db.select().from(factCategories).orderBy(asc(factCategories.createdAt), asc(factCategories.key));
}

/** Everything one profile page shows. Undefined when the member isn't listed. The server's own dossier shows too. */
export async function dossier(db: Database, memberId: string, viewerId: string | null = null) {
  const [member] = await db
    .select()
    .from(members)
    .where(and(eq(members.id, memberId), or(listed, eq(members.isServer, true))));
  if (!member) return undefined;
  const reporter = alias(members, "reporter");
  const source = alias(messages, "source");
  const since = new Date(Date.now() - 30 * DAY_MS);

  const [[summary], [relation], [counts], facts, moves, categories] = await Promise.all([
    db.select().from(profileSummaries).where(eq(profileSummaries.memberId, memberId)),
    db.select().from(relationships).where(eq(relationships.memberId, memberId)),
    db
      .select({ messages: sql<number>`count(*)::int` })
      .from(messages)
      .where(eq(messages.authorId, memberId)),
    db
      .select({
        id: profileFacts.id,
        category: profileFacts.category,
        nature: profileFacts.nature,
        confidence: profileFacts.confidence,
        content: profileFacts.content,
        reportedByName: sql<string | null>`coalesce(${reporter.displayName}, ${reporter.username})`,
        guildId: source.guildId,
        channelId: source.channelId,
        messageId: sql<string | null>`${profileFacts.sourceMessageIds}[1]`,
        archived: sql<boolean>`${source.id} is not null`,
        // How many messages it was read from: a deduction often needs several.
        sources: sql<number>`coalesce(cardinality(${profileFacts.sourceMessageIds}), 0)::int`,
        ref: profileFacts.ref,
        // Arrival order in the dossier, to sort by; never shown.
        number: profileFacts.number,
        createdAt: profileFacts.createdAt,
        // The member's (or an admin's) correction that produced this fact, if any.
        corrected: sql<{ id: string; at: string; by: string | null; reason: string; before: string } | null>`(
          select json_build_object('id', old.id, 'at', c.created_at, 'by', coalesce(b.display_name, b.username), 'reason', c.reason, 'before', old.content)
          from profile_facts old join fact_corrections c on c.fact_id = old.id left join members b on b.id = c.by
          where old.superseded_by = ${profileFacts.id} order by c.created_at desc limit 1)`,
      })
      .from(profileFacts)
      .leftJoin(reporter, eq(reporter.id, profileFacts.reportedBy))
      .leftJoin(source, eq(source.id, sql`${profileFacts.sourceMessageIds}[1]`))
      .where(and(eq(profileFacts.memberId, memberId), currentFact))
      .orderBy(desc(profileFacts.confidence), desc(profileFacts.createdAt)),
    db
      .select({
        affinityDelta: relationshipEvents.affinityDelta,
        trustDelta: relationshipEvents.trustDelta,
        reason: relationshipEvents.reason,
        sourceMessageId: relationshipEvents.sourceMessageId,
        createdAt: relationshipEvents.createdAt,
      })
      .from(relationshipEvents)
      .where(and(eq(relationshipEvents.memberId, memberId), gte(relationshipEvents.createdAt, since)))
      .orderBy(desc(relationshipEvents.createdAt)),
    listFactCategories(db),
  ]);

  const [closed, events] = await Promise.all([closedFacts(db, { ids: facts.flatMap((f) => f.corrected?.id ?? []) }), hideReasons(db, moves, viewerId)]);
  const correctedFor = (c: (typeof facts)[number]["corrected"]) => {
    if (!c) return null;
    const { id, ...shown } = c;
    return opens(closed.get(id), viewerId) ? shown : { ...shown, before: CLOSED_TEXT, reason: CLOSED_TEXT };
  };
  const name = member.displayName ?? member.username;
  return {
    id: member.id,
    name,
    aliases: aliasesOf(member),
    isBot: member.isBot,
    isWebhook: member.isWebhook,
    isServer: member.isServer,
    avatar: member.avatar,
    firstSeenAt: member.firstSeenAt,
    summary: summary?.summary ?? null,
    tagline: summary?.tagline ?? null,
    summaryAt: summary?.generatedAt ?? null,
    messages: counts?.messages ?? 0,
    relationship: relation
      ? { affinity: relation.affinity, trust: relation.trust, feeling: relation.feeling, howTheyTreatMe: relation.howTheyTreatMe }
      : null,
    facts: facts.map(({ guildId, channelId, messageId, archived, ...f }) => ({
      ...f,
      corrected: correctedFor(f.corrected),
      sourceMessageId: archived ? messageId : null,
      source: sourceLink(guildId, channelId, messageId),
    })),
    categories: categories
      .filter((c) => c.memberId === null || c.memberId === memberId)
      .map((c) => ({ key: c.key, label: c.label, color: c.color, createdBy: c.createdBy, createdAt: c.createdAt, personal: c.memberId !== null, reason: c.reason })),
    events,
    affinityHistory: affinityHistory(relation?.affinity ?? 0, events, 30),
    history: relationHistory({ affinity: relation?.affinity ?? 0, trust: relation?.trust ?? 50 }, events, 30),
    changedAt: facts.reduce<Date | null>((max, f) => (!max || f.createdAt > max ? f.createdAt : max), null),
  };
}

/** Affinity at the end of each of the last `days` days, rebuilt backwards from the current value. */
export function affinityHistory(current: number, events: { affinityDelta: number; createdAt: Date }[], days: number, now = Date.now()): number[] {
  return relationHistory({ affinity: current, trust: 0 }, events.map((e) => ({ ...e, trustDelta: 0 })), days, now).map((d) => d.affinity);
}

/** Affinity and trust at the end of each of the last `days` days, newest last. */
export function relationHistory(
  current: { affinity: number; trust: number },
  events: { affinityDelta: number; trustDelta: number; createdAt: Date }[],
  days: number,
  now = Date.now(),
): { day: string; affinity: number; trust: number }[] {
  const values: { day: string; affinity: number; trust: number }[] = [];
  let { affinity, trust } = current;
  for (let d = 0; d < days; d++) {
    const end = now - d * DAY_MS;
    values.unshift({ day: new Date(end).toISOString().slice(0, 10), affinity, trust });
    const start = end - DAY_MS;
    for (const e of events) {
      const t = e.createdAt.getTime();
      if (t > start && t <= end) {
        affinity -= e.affinityDelta;
        trust -= e.trustDelta;
      }
    }
  }
  return values;
}

/**
 * The archived message behind a fragment or an event, with two messages around it. Only
 * public channels show their content; a DM only to its own author.
 */
export async function messageContext(db: Database, messageId: string, viewerId: string, publicChannels: ReadonlySet<string>, channelNames: ReadonlyMap<string, string>) {
  const [target] = await db.select().from(messages).where(eq(messages.id, messageId));
  if (!target) return { found: false as const };
  const link = sourceLink(target.guildId, target.channelId, target.id);
  const channelName = target.guildId === null ? null : (channelNames.get(target.channelId) ?? null);
  const visible = target.guildId === null ? target.authorId === viewerId : publicChannels.has(target.channelId);
  const base = { found: true as const, isDm: target.guildId === null, channelName, link, at: target.createdAt };
  if (!visible) return { ...base, hidden: true as const, messages: [] };
  const around = (dir: "before" | "after") =>
    db
      .select({ id: messages.id, authorId: messages.authorId, content: messages.content, createdAt: messages.createdAt })
      .from(messages)
      .where(and(eq(messages.channelId, target.channelId), dir === "before" ? sql`${messages.createdAt} < ${target.createdAt.toISOString()}::timestamptz` : sql`${messages.createdAt} > ${target.createdAt.toISOString()}::timestamptz`))
      .orderBy(dir === "before" ? desc(messages.createdAt) : asc(messages.createdAt))
      .limit(2);
  const [before, after] = await Promise.all([around("before"), around("after")]);
  const list = [...before.reverse(), { id: target.id, authorId: target.authorId, content: target.content, createdAt: target.createdAt }, ...after];
  const names = await db
    .select({ id: members.id, name: memberName, optedOut: sql<boolean>`${members.optedOutAt} is not null` })
    .from(members)
    .where(inArray(members.id, [...new Set(list.map((m) => m.authorId))]));
  const byId = new Map(names.map((n) => [n.id, n]));
  return {
    ...base,
    hidden: false as const,
    messages: list
      .filter((m) => !byId.get(m.authorId)?.optedOut)
      .map((m) => ({ id: m.id, author: byId.get(m.authorId)?.name ?? "quelqu'un", content: m.content.slice(0, 600), at: m.createdAt, isTarget: m.id === target.id })),
  };
}

/** ARCHIVE-9's relationship with everyone listed, and what moved this week. */
export async function relationsOverview(db: Database, viewerId: string | null = null) {
  const since = new Date(Date.now() - 7 * DAY_MS);
  const iso = since.toISOString();
  const people = await db
    .select({
      id: members.id,
      name: memberName,
      isBot: members.isBot,
      avatar: members.avatar,
      affinity: relationships.affinity,
      trust: relationships.trust,
      feeling: relationships.feeling,
      week: sql<number>`coalesce((select sum(e.affinity_delta)::float8 from relationship_events e where e.member_id = ${members.id} and e.created_at >= ${iso}::timestamptz), 0)`,
      weekTrust: sql<number>`coalesce((select sum(e.trust_delta)::float8 from relationship_events e where e.member_id = ${members.id} and e.created_at >= ${iso}::timestamptz), 0)`,
      changedAt: relationships.updatedAt,
    })
    .from(relationships)
    .innerJoin(members, eq(members.id, relationships.memberId))
    .where(listed)
    .orderBy(desc(relationships.affinity));
  const moves = await db
    .select({
      memberId: relationshipEvents.memberId,
      name: memberName,
      avatar: members.avatar,
      affinityDelta: relationshipEvents.affinityDelta,
      trustDelta: relationshipEvents.trustDelta,
      reason: relationshipEvents.reason,
      sourceMessageId: relationshipEvents.sourceMessageId,
      createdAt: relationshipEvents.createdAt,
    })
    .from(relationshipEvents)
    .innerJoin(members, eq(members.id, relationshipEvents.memberId))
    .where(and(listed, gte(relationshipEvents.createdAt, since)))
    .orderBy(desc(relationshipEvents.createdAt))
    .limit(40);
  return { people, moves: await hideReasons(db, moves, viewerId) };
}

/** Two reflections a day: about 15 days. */
const MIND_VERSIONS = 30;

/** Its self state over time, the feedback it hasn't weighed yet, and what it decided about the rest. */
export async function memoryOverview(db: Database, versions = MIND_VERSIONS) {
  const [history, pending, reviewed] = await Promise.all([
    db
      .select({ version: selfStateVersions.version, label: selfStateVersions.label, state: selfStateVersions.state, source: selfStateVersions.source, createdAt: selfStateVersions.createdAt })
      .from(selfStateVersions)
      .orderBy(desc(selfStateVersions.version))
      .limit(versions),
    db
      .select({ id: feedback.id, author: memberName, content: feedback.content, about: feedback.about, source: feedback.source, createdAt: feedback.createdAt })
      .from(feedback)
      .innerJoin(members, eq(members.id, feedback.authorId))
      .where(and(isNull(feedback.reviewedAt), isNull(members.optedOutAt)))
      .orderBy(asc(feedback.createdAt)),
    db
      .select({
        id: feedback.id,
        author: memberName,
        content: feedback.content,
        about: feedback.about,
        source: feedback.source,
        verdict: feedback.verdict,
        verdictReason: feedback.verdictReason,
        reviewedLabel: feedback.reviewedLabel,
        reviewedAt: feedback.reviewedAt,
        createdAt: feedback.createdAt,
      })
      .from(feedback)
      .innerJoin(members, eq(members.id, feedback.authorId))
      .where(and(sql`${feedback.reviewedAt} is not null`, isNull(members.optedOutAt)))
      .orderBy(desc(feedback.reviewedAt))
      .limit(60),
  ]);
  return { history, pending, reviewed };
}

/** Every skill in use, with its author and scope. */
export async function skillsOverview(db: Database) {
  const scoped = alias(members, "scoped");
  return db
    .select({
      id: skills.id,
      name: skills.name,
      kind: skills.kind,
      triggers: skills.triggers,
      rule: skills.rule,
      authorId: skills.authorId,
      author: sql<string | null>`coalesce(${members.displayName}, ${members.username})`,
      channelId: skills.channelId,
      memberId: skills.memberId,
      memberName: sql<string | null>`coalesce(${scoped.displayName}, ${scoped.username})`,
      uses: skills.usageCount,
      lastUsedAt: skills.lastUsedAt,
      expiresAt: skills.expiresAt,
      createdAt: skills.createdAt,
      updatedAt: skills.updatedAt,
      revisions: sql<number>`(select count(*)::int from skill_revisions r where r.skill_id = ${skills.id})`,
    })
    .from(skills)
    .leftJoin(members, eq(members.id, skills.authorId))
    .leftJoin(scoped, eq(scoped.id, skills.memberId))
    .where(and(isNull(skills.deletedAt), sql`(${skills.expiresAt} is null or ${skills.expiresAt} > now())`))
    .orderBy(desc(skills.usageCount), desc(skills.createdAt));
}

/** Closes a skill from the site: its author or an admin. */
export async function closeSkill(db: Database, id: string, by: string, isAdmin: boolean): Promise<"ok" | "not_found" | "forbidden"> {
  const [skill] = await db.select({ authorId: skills.authorId }).from(skills).where(and(eq(skills.id, id), isNull(skills.deletedAt)));
  if (!skill) return "not_found";
  if (skill.authorId !== by && !isAdmin) return "forbidden";
  await db.update(skills).set({ deletedAt: sql`now()`, deletedBy: by }).where(eq(skills.id, id));
  return "ok";
}

/** Everything ARCHIVE-9 did or refused to do on the server, newest first. */
const author = alias(members, "author");
const authorName = sql<string>`coalesce(${author.displayName}, ${author.username}, 'quelqu''un')`;

/**
 * Failed AI calls of the last two days, grouped: same task, model and error within
 * 15 minutes. Each group says what came next (the next call of that task that worked).
 */
export async function errorJournal(db: Database) {
  const since = new Date(Date.now() - 2 * DAY_MS);
  const rows = await db
    .select({
      task: aiUsage.task,
      model: aiUsage.model,
      servedModel: aiUsage.servedModel,
      provider: sql<string>`coalesce(${aiUsage.upstreamProvider}, ${aiUsage.provider})`,
      status: aiUsage.status,
      error: aiUsage.error,
      fallbackReason: aiUsage.fallbackReason,
      detail: aiUsage.detail,
      durationMs: aiUsage.durationMs,
      inputTokens: aiUsage.inputTokens,
      outputTokens: aiUsage.outputTokens,
      reasoningTokens: aiUsage.reasoningTokens,
      createdAt: aiUsage.createdAt,
    })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, since))
    .orderBy(asc(aiUsage.createdAt));
  type Row = (typeof rows)[number];
  const shortError = (e: string | null) => (e ?? "").replace(/\d{3,}/g, "…").slice(0, 80);
  const groups: { task: string; model: string; error: string; from: Date; to: Date; attempts: Row[]; next: Row | null }[] = [];
  for (const row of rows) {
    if (row.status === "ok") {
      for (const g of groups) if (!g.next && g.task === row.task && row.createdAt > g.to) g.next = row;
      continue;
    }
    const key = shortError(row.error);
    const open = groups.find((g) => g.task === row.task && g.model === row.model && g.error === key && !g.next && row.createdAt.getTime() - g.to.getTime() < 15 * 60_000);
    if (open) {
      open.attempts.push(row);
      open.to = row.createdAt;
    } else groups.push({ task: row.task, model: row.model, error: key, from: row.createdAt, to: row.createdAt, attempts: [row], next: null });
  }
  return groups.reverse().slice(0, 60);
}

/** The last 30 days by task and model, most used first. */
export async function modelUsage(db: Database) {
  const since = new Date(Date.now() - 30 * DAY_MS);
  return db
    .select({
      task: aiUsage.task,
      model: aiUsage.model,
      provider: aiUsage.provider,
      calls: sql<number>`count(*)::int`,
      inputTokens: sql<number>`sum(${aiUsage.inputTokens})::bigint::float`,
      cachedInputTokens: sql<number>`sum(${aiUsage.cachedInputTokens})::bigint::float`,
      outputTokens: sql<number>`sum(${aiUsage.outputTokens})::bigint::float`,
      costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float`,
      passUsd: sql<number | null>`sum(${aiUsage.passDebitUsd})::float`,
      upstreams: sql<string[] | null>`array_remove(array_agg(distinct ${aiUsage.upstreamProvider}), null)`,
      medianMs: sql<number | null>`percentile_cont(0.5) within group (order by ${aiUsage.durationMs}) filter (where ${aiUsage.status} = 'ok')`,
      errors: sql<number>`count(*) filter (where ${aiUsage.status} <> 'ok')::int`,
      fallbacks: sql<number>`count(*) filter (where ${aiUsage.fallbackReason} is not null)::int`,
      served: sql<string[] | null>`array_remove(array_agg(distinct ${aiUsage.servedModel}), null)`,
    })
    .from(aiUsage)
    .where(gte(aiUsage.createdAt, since))
    .groupBy(aiUsage.task, aiUsage.model, aiUsage.provider)
    .orderBy(desc(sql`count(*)`));
}

/** Who looks at what the Journal holds, and the channels everyone may read. */
export interface DecisionReader {
  id: string;
  isAdmin: boolean;
  open: ReadonlySet<string>;
}

/** The decisions the Journal lets them read (`canRead`). The others show there with their cost and no name: counted for someone, they would name them. */
export const readableBy = ({ id, isAdmin, open }: DecisionReader) =>
  or(
    eq(decisions.authorId, id),
    isAdmin ? not(dmClosed) : and(isNotNull(decisions.guildId), inArray(decisions.channelId, [...open])),
  );

/** The 8 people whose replies cost most over 14 days, among those this reader may read. */
export async function costByPerson(db: Database, reader: DecisionReader) {
  return db
    .select({
      id: author.id,
      name: authorName,
      avatar: author.avatar,
      costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float`,
      replies: sql<number>`count(distinct ${decisions.id})::int`,
    })
    .from(decisions)
    .innerJoin(aiUsage, eq(aiUsage.runId, decisions.runId))
    .innerJoin(author, eq(author.id, decisions.authorId))
    .where(and(gte(decisions.createdAt, new Date(Date.now() - 14 * DAY_MS)), isNull(author.optedOutAt), readableBy(reader)))
    .groupBy(author.id, author.displayName, author.username, author.avatar)
    .orderBy(desc(sql`4`))
    .limit(8);
}

/** The system page: what it costs, by day, task, model and person, and its versions. */
export async function systemOverview(db: Database, reader: DecisionReader) {
  const month = new Date(Date.now() - 30 * DAY_MS);
  const day = new Date(Date.now() - DAY_MS);
  const [daily, byModel, byPerson, [last24], [speed], core, site, days, sources, snapshot] = await Promise.all([
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${aiUsage.createdAt} at time zone 'Europe/Paris'), 'YYYY-MM-DD')`,
        task: aiUsage.task,
        costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float`,
        calls: sql<number>`count(*)::int`,
        inputTokens: sql<number>`sum(${aiUsage.inputTokens})::int`,
        outputTokens: sql<number>`sum(${aiUsage.outputTokens})::int`,
        reasoningTokens: sql<number>`sum(${aiUsage.reasoningTokens})::int`,
        cachedInputTokens: sql<number>`sum(${aiUsage.cachedInputTokens})::int`,
        passDebitUsd: sql<number>`coalesce(sum(${aiUsage.passDebitUsd}), 0)::float`,
        errors: sql<number>`count(*) filter (where ${aiUsage.status} <> 'ok')::int`,
      })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, month))
      .groupBy(sql`1`, aiUsage.task)
      .orderBy(sql`1`),
    modelUsage(db),
    costByPerson(db, reader),
    db
      .select({
        costUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}), 0)::float`,
        replyCostUsd: sql<number>`coalesce(sum(${aiUsage.costUsd}) filter (where ${aiUsage.task} = 'reply'), 0)::float`,
        calls: sql<number>`count(*)::int`,
        errors: sql<number>`count(*) filter (where ${aiUsage.status} <> 'ok')::int`,
      })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, day)),
    db
      .select({
        median: sql<number | null>`percentile_cont(0.5) within group (order by ${aiUsage.durationMs})`,
        p95: sql<number | null>`percentile_cont(0.95) within group (order by ${aiUsage.durationMs})`,
      })
      .from(aiUsage)
      .where(and(eq(aiUsage.task, "reply"), eq(aiUsage.status, "ok"), gte(aiUsage.createdAt, day))),
    latestReleases(db, "core", 2),
    latestReleases(db, "site", 2),
    openrouterDays(db, 14),
    costSources(db, month),
    lastOpenrouterSnapshot(db),
  ]);
  const pass = await tokenPassOverview(db);
  return {
    openrouter: { days, sources, balanceUsd: balanceOf(snapshot), takenAt: snapshot?.takenAt.toISOString() ?? null },
    daily,
    byModel,
    byPerson,
    last24: last24 ?? { costUsd: 0, replyCostUsd: 0, calls: 0, errors: 0 },
    speed: speed ?? { median: null, p95: null },
    releases: { core, site },
    pass,
  };
}

/** Members the owner can name admin, with who already is. */
export async function accessList(db: Database) {
  return db
    .select({ id: members.id, name: memberName, username: members.username, avatar: members.avatar, isAdmin: sql<boolean>`exists (select 1 from site_admins a where a.member_id = members.id)` })
    .from(members)
    .where(and(isNull(members.optedOutAt), eq(members.isServer, false), eq(members.isBot, false), eq(members.inGuild, true)))
    .orderBy(asc(memberName));
}

export async function revokeSiteAdmin(db: Database, memberId: string): Promise<void> {
  await db.delete(siteAdmins).where(eq(siteAdmins.memberId, memberId));
}

/** Puts an older self state back, as a new version: the history keeps everything. */
export async function rollbackSelfState(db: Database, version: number, by: string): Promise<number | null> {
  const [old] = await db.select({ state: selfStateVersions.state }).from(selfStateVersions).where(eq(selfStateVersions.version, version));
  if (!old) return null;
  return (await saveSelfState(db, old.state, "rollback", by)).version;
}

/** Display names for the tags found in texts, so `<@123>` reads as `@Tom`. */
export async function namesFor(db: Database, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: members.id, name: memberName }).from(members).where(inArray(members.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** A fragment as the dossier page shows it, current or an older state, with when it stopped being true. */
export interface DossierVersion {
  ref: string;
  category: string;
  nature: string;
  confidence: number;
  content: string;
  number: number;
  createdAt: Date;
  /** When it was replaced, merged or taken away by ARCHIVE-9. */
  endedAt: Date;
}

/**
 * The fragments that existed before, for the dossier at a date: older versions, merged ones and
 * those ARCHIVE-9 took away. What a person or an admin removed never comes back, even in the past.
 */
export async function dossierPast(db: Database, memberId: string, viewerId: string | null = null): Promise<DossierVersion[]> {
  const all = await db
    .select({
      id: profileFacts.id,
      ref: profileFacts.ref,
      category: profileFacts.category,
      nature: profileFacts.nature,
      confidence: profileFacts.confidence,
      content: profileFacts.content,
      number: profileFacts.number,
      createdAt: profileFacts.createdAt,
      endedAt: sql<Date>`coalesce(${profileFacts.deletedAt}, ${profileFacts.updatedAt})`.mapWith(profileFacts.createdAt),
    })
    .from(profileFacts)
    .where(
      and(
        eq(profileFacts.memberId, memberId),
        or(
          and(sql`${profileFacts.supersededBy} is not null`, isNull(profileFacts.deletedAt)),
          and(sql`${profileFacts.deletedAt} is not null`, inArray(profileFacts.deletedBy, ["archive-9", "analysis"])),
        ),
      ),
    )
    .orderBy(asc(profileFacts.createdAt));
  const rows = all.filter((r) => r.endedAt > r.createdAt);
  const closed = await closedFacts(db, { ids: rows.map((r) => r.id) });
  return rows.flatMap(({ id, ...r }) => (opens(closed.get(id), viewerId) ? [r] : []));
}

/** What the dossier page draws from the messages, at each opening: no model, no nightly job. */
export interface DossierStats {
  /** Messages in the last 90 days, by weekday (0 = Monday) and hour, in the server's time. */
  heat: number[][];
  heatTotal: number;
  /** Messages per week since the first one, oldest first (Monday of the week). */
  weeks: { week: string; n: number }[];
  /** Where they write, public channels by name, the rest together. */
  channels: { name: string | null; n: number }[];
  lastAt: Date | null;
  lastChannel: string | null;
  /** The people they exchange with most in 90 days: replies and mentions, both ways. */
  peers: { id: string; name: string; avatar: string | null; n: number }[];
}

export const STATS_DAYS = 90;

export async function dossierStats(
  db: Database,
  memberId: string,
  opts: { timezone: string; publicChannels: ReadonlySet<string>; channelNames: ReadonlyMap<string, string> },
): Promise<DossierStats> {
  const tz = opts.timezone;
  const since = new Date(Date.now() - STATS_DAYS * DAY_MS).toISOString();
  const guild = sql`m.author_id = ${memberId} and m.guild_id is not null`;
  const [heatRows, weekRows, channelRows, lastRows, peerRows] = await Promise.all([
    db.execute<{ d: number; h: number; n: number }>(sql`
      select (extract(isodow from m.created_at at time zone ${tz})::int - 1) as d, extract(hour from m.created_at at time zone ${tz})::int as h, count(*)::int as n
      from messages m where ${guild} and m.created_at >= ${since}::timestamptz group by 1, 2`),
    db.execute<{ week: string; n: number }>(sql`
      select to_char(date_trunc('week', m.created_at at time zone ${tz}), 'YYYY-MM-DD') as week, count(*)::int as n
      from messages m where ${guild} group by 1 order by 1`),
    db.execute<{ channel: string; n: number }>(sql`
      select m.channel_id as channel, count(*)::int as n from messages m where ${guild} group by 1 order by 2 desc`),
    db.execute<{ channel: string; at: Date }>(sql`
      select m.channel_id as channel, m.created_at as at from messages m where ${guild} order by m.created_at desc limit 1`),
    db.execute<{ peer: string; n: number }>(sql`
      with mine as (
        select m.id, m.reply_to_id, m.mentioned_ids from messages m where ${guild} and m.created_at >= ${since}::timestamptz
      ), links as (
        select t.author_id as peer from mine join messages t on t.id = mine.reply_to_id
        union all
        select r.author_id from messages r join messages t on t.id = r.reply_to_id
          where t.author_id = ${memberId} and r.guild_id is not null and r.created_at >= ${since}::timestamptz
        union all
        select unnest(mine.mentioned_ids) from mine
        union all
        select o.author_id from messages o where ${memberId} = any(o.mentioned_ids) and o.guild_id is not null and o.created_at >= ${since}::timestamptz
      )
      select peer, count(*)::int as n from links where peer <> ${memberId} group by peer order by n desc limit 20`),
  ]);
  const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  let heatTotal = 0;
  for (const r of heatRows) {
    const row = heat[r.d];
    if (row) row[r.h] = r.n;
    heatTotal += r.n;
  }
  // Every week from the first to now, empty ones too.
  const weeks: { week: string; n: number }[] = [];
  const byWeek = new Map(weekRows.map((r) => [r.week, r.n]));
  const first = weekRows[0]?.week;
  if (first) {
    const end = Date.now();
    for (let t = Date.parse(`${first}T12:00:00Z`); t <= end; t += 7 * DAY_MS) {
      const week = new Date(t).toISOString().slice(0, 10);
      weeks.push({ week, n: byWeek.get(week) ?? 0 });
    }
  }
  const named = new Map<string | null, number>();
  for (const r of channelRows) {
    const name = opts.publicChannels.has(r.channel) ? (opts.channelNames.get(r.channel) ?? null) : null;
    named.set(name, (named.get(name) ?? 0) + r.n);
  }
  const channels = [...named].map(([name, n]) => ({ name, n })).sort((a, b) => Number(a.name === null) - Number(b.name === null) || b.n - a.n);
  const last = lastRows[0];
  const ids = peerRows.map((r) => r.peer);
  const people = ids.length
    ? await db
        .select({ id: members.id, name: memberName, avatar: members.avatar })
        .from(members)
        .where(and(inArray(members.id, ids), listed))
    : [];
  const peers = peerRows.flatMap((r) => {
    const p = people.find((x) => x.id === r.peer);
    return p ? [{ ...p, n: r.n }] : [];
  });
  return {
    heat,
    heatTotal,
    weeks,
    channels,
    lastAt: last ? new Date(last.at) : null,
    lastChannel: last && opts.publicChannels.has(last.channel) ? (opts.channelNames.get(last.channel) ?? null) : null,
    peers: peers.slice(0, 8),
  };
}
