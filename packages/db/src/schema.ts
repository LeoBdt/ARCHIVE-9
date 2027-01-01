import {
  ACTION_STATUSES,
  ACTION_TIERS,
  AI_CALL_STATUSES,
  AI_TASKS,
  COST_SOURCES,
  FACT_NATURES,
  SELF_STATE_SOURCES,
  SKILL_KINDS,
  type MeetingPlanItem,
  type MeetingTurn,
  type MessageReactions,
  type NameHistoryEntry,
  type SelfState,
  type UnitDay,
  type UnitId,
  type UnitNoteKind,
  type UnitNoteStatus,
  type UnitTaskKind,
  type UnitTaskOrigin,
  type UnitTaskStatus,
  type UnitTaskTarget,
} from "@archive-9/core";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const timestamptz = () => timestamp({ withTimezone: true });
const createdAt = () => timestamptz().notNull().defaultNow();

export const factNature = pgEnum("fact_nature", FACT_NATURES);
export const aiTask = pgEnum("ai_task", AI_TASKS);
export const aiCallStatus = pgEnum("ai_call_status", AI_CALL_STATUSES);
export const costSource = pgEnum("cost_source", COST_SOURCES);
export const actionTier = pgEnum("action_tier", ACTION_TIERS);
export const actionStatus = pgEnum("action_status", ACTION_STATUSES);
export const selfStateSource = pgEnum("self_state_source", SELF_STATE_SOURCES);
export const skillKind = pgEnum("skill_kind", SKILL_KINDS);

export const members = pgTable("members", {
  id: text().primaryKey(),
  username: text().notNull(),
  displayName: text(),
  nameHistory: jsonb().$type<NameHistoryEntry[]>().notNull().default([]),
  isBot: boolean().notNull().default(false),
  isKnownAiBot: boolean().notNull().default(false),
  /** The row holding the server's own profile, keyed by the guild ID. */
  isServer: boolean().notNull().default(false),
  /** On the server right now, kept by the bot: the site only lets these people in. */
  inGuild: boolean().notNull().default(false),
  /** Discord avatar hash, for the site's pictures. */
  avatar: text(),
  optedOutAt: timestamptz(),
  /** Asked for their DMs to stay out of its memory (/mp-prives). */
  dmPrivateAt: timestamptz(),
  /** Told once, in a first DM, that DMs are archived like the rest. */
  dmNoticeAt: timestamptz(),
  /** When the evening tidy last went through their dossier. */
  tidiedAt: timestamptz(),
  /** Last time they joined the server, seen live by the bot; le direct greets them. */
  joinedAt: timestamptz(),
  /** Fields of their card they hid on the site (« Masquer »). The bot still reads them. */
  hiddenFields: text().array().notNull().default(sql`'{}'::text[]`),
  firstSeenAt: createdAt(),
  lastSeenAt: createdAt(),
  /** Discord has no account behind this ID (Unknown User): a webhook posting as someone. Set by the bot, last column on purpose. */
  isWebhook: boolean().notNull().default(false),
});

export const messages = pgTable(
  "messages",
  {
    id: text().primaryKey(),
    guildId: text(),
    channelId: text().notNull(),
    authorId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    content: text().notNull(),
    replyToId: text(),
    mentionedIds: text().array().notNull().default(sql`'{}'::text[]`),
    reactions: jsonb().$type<MessageReactions>().notNull().default({}),
    createdAt: timestamptz().notNull(),
    editedAt: timestamptz(),
    analysedAt: timestamptz(),
  },
  (t) => [
    index().on(t.channelId, t.createdAt),
    index().on(t.authorId),
    index("messages_pending_analysis_idx").on(t.createdAt).where(sql`${t.analysedAt} is null`),
    index().on(t.createdAt),
  ],
);

/** The drawers facts are filed in: the starting ones, and those ARCHIVE-9 created. */
export const factCategories = pgTable("fact_categories", {
  key: text().primaryKey(),
  label: text().notNull(),
  color: text().notNull(),
  /** A drawer made for one person only; null for a drawer everyone shares. */
  memberId: text().references(() => members.id, { onDelete: "cascade" }),
  /** "system" for the starting drawers, "archive-9" for its own. */
  createdBy: text().notNull().default("system"),
  /** Why ARCHIVE-9 opened it. */
  reason: text(),
  createdAt: createdAt(),
});

export const profileFacts = pgTable(
  "profile_facts",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Reference shown as #K7QX3M, drawn by the database, kept by every later version. */
    ref: text().notNull().default(sql`a9_fragment_ref()`),
    /** Arrival order in the dossier, kept by later versions, never shown. 0 lets the database pick (and draw a new reference). */
    number: integer().notNull().default(0),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    category: text()
      .notNull()
      .references(() => factCategories.key, { onUpdate: "cascade" }),
    content: text().notNull(),
    confidence: real().notNull(),
    nature: factNature().notNull(),
    sourceMessageIds: text().array().notNull().default(sql`'{}'::text[]`),
    reportedBy: text().references(() => members.id, { onDelete: "cascade" }),
    supersededBy: uuid().references((): AnyPgColumn => profileFacts.id, { onDelete: "set null" }),
    deletedAt: timestamptz(),
    /** A member's ID, "archive-9" (the tidy), "analysis" or "mp-prives". */
    deletedBy: text(),
    /** The reference of the fragment it was merged into, when a merge removed it. */
    mergedInto: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    check("profile_facts_confidence_range", sql`${t.confidence} between 0 and 1`),
    index("profile_facts_current_idx")
      .on(t.memberId)
      .where(sql`${t.supersededBy} is null and ${t.deletedAt} is null`),
    index().on(t.createdAt),
    uniqueIndex("profile_facts_ref_idx").on(t.ref).where(sql`${t.supersededBy} is null and ${t.deletedAt} is null`),
    index("profile_facts_ref_all_idx").on(t.ref),
    index().on(t.memberId, t.number),
    index("profile_facts_sources_idx").using("gin", t.sourceMessageIds),
  ],
);

/** Facts a member took off their own profile, with why: never learned again from scratch. */
export const factCorrections = pgTable(
  "fact_corrections",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    factId: uuid().references(() => profileFacts.id, { onDelete: "set null" }),
    /** The removed fact, kept as it was. */
    content: text().notNull(),
    /** The member's own version, when they corrected it instead of removing it. */
    newContent: text(),
    reason: text().notNull(),
    /** Where it was asked: "discord" or "site". */
    source: text().notNull(),
    /** Who did it, when it isn't the member (an admin on the site). */
    by: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.memberId, t.createdAt), index().on(t.factId)],
);

export const profileSummaries = pgTable("profile_summaries", {
  memberId: text()
    .primaryKey()
    .references(() => members.id, { onDelete: "cascade" }),
  summary: text().notNull(),
  /** One line in ARCHIVE-9's voice, shown to the member. */
  tagline: text(),
  factCount: integer().notNull(),
  model: text().notNull(),
  generatedAt: createdAt(),
  /** When the model last reread it against what was taken back since, and kept it. */
  checkedAt: timestamptz(),
  /** When the card's values were last written with it; null: never, to fill. */
  fieldsAt: timestamptz(),
});

/** The names of the card's fields: the six everyone has, and the lines ARCHIVE-9 created. */
export const profileFieldKeys = pgTable("profile_field_keys", {
  key: text().primaryKey(),
  label: text().notNull(),
  /** "system" for the six, "archive-9" for its own lines. */
  createdBy: text().notNull().default("system"),
  createdAt: createdAt(),
});

/**
 * The card's values, one row per value: a new value closes the one before (`supersededAt`),
 * so the site shows what came before and the card at any date.
 */
export const profileFields = pgTable(
  "profile_fields",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    key: text()
      .notNull()
      .references(() => profileFieldKeys.key, { onUpdate: "cascade" }),
    value: text().notNull(),
    /** A short precision next to the value (« Annecy le week-end »). */
    note: text(),
    /** The fragments it comes from, by identifier (#K7QX3M): links follow rewrites and merges. */
    factRefs: text().array().notNull().default(sql`'{}'::text[]`),
    unsure: boolean().notNull().default(false),
    /** When its newest fragment was first noted: « noté le ». */
    saidAt: timestamptz(),
    /** From when it holds, for the card at a date. */
    validFrom: timestamptz().notNull().defaultNow(),
    supersededAt: timestamptz(),
    /** "archive-9", or the member who wrote it on the site (the person or an admin). */
    setBy: text().notNull().default("archive-9"),
    /** Why, when someone corrected it. */
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("profile_fields_current_idx").on(t.memberId).where(sql`${t.supersededAt} is null`),
    uniqueIndex("profile_fields_one_current_idx").on(t.memberId, t.key).where(sql`${t.supersededAt} is null`),
    index().on(t.memberId, t.key, t.validFrom),
  ],
);

/** The lines ARCHIVE-9 added to someone's card, with why; a removed line keeps its row. */
export const memberExtraFields = pgTable(
  "member_extra_fields",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    key: text()
      .notNull()
      .references(() => profileFieldKeys.key, { onUpdate: "cascade" }),
    reason: text().notNull(),
    addedAt: createdAt(),
    removedAt: timestamptz(),
    removedReason: text(),
  },
  (t) => [uniqueIndex("member_extra_fields_live_idx").on(t.memberId, t.key).where(sql`${t.removedAt} is null`), index().on(t.memberId)],
);

export const relationships = pgTable(
  "relationships",
  {
    memberId: text()
      .primaryKey()
      .references(() => members.id, { onDelete: "cascade" }),
    affinity: numeric({ precision: 4, scale: 1, mode: "number" }).notNull().default(0),
    trust: numeric({ precision: 4, scale: 1, mode: "number" }).notNull().default(25),
    feeling: text(),
    howTheyTreatMe: text(),
    interactionCount: integer().notNull().default(0),
    introducedAt: timestamptz(),
    lastInteractionAt: timestamptz(),
    updatedAt: createdAt(),
  },
  (t) => [
    check("relationships_affinity_range", sql`${t.affinity} between -50 and 50`),
    check("relationships_trust_range", sql`${t.trust} between 0 and 50`),
  ],
);

export const relationshipEvents = pgTable(
  "relationship_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => relationships.memberId, { onDelete: "cascade" }),
    affinityDelta: numeric({ precision: 3, scale: 1, mode: "number" }).notNull(),
    trustDelta: numeric({ precision: 3, scale: 1, mode: "number" }).notNull(),
    reason: text().notNull(),
    sourceMessageId: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.memberId, t.createdAt)],
);

export const selfStateVersions = pgTable("self_state_versions", {
  version: integer().primaryKey().generatedAlwaysAsIdentity(),
  /** The number shown to people, in half steps: midday is N, the evening N,5. */
  label: numeric({ precision: 7, scale: 1, mode: "number" }).notNull(),
  state: jsonb().$type<SelfState>().notNull(),
  source: selfStateSource().notNull(),
  createdBy: text(),
  /** The reflection behind it: its model calls (`runId`) and why each change. */
  details: jsonb().$type<{ runId?: string; why?: { what: string; why: string }[] }>(),
  createdAt: createdAt(),
});

/** What members told ARCHIVE-9 about how it behaves. The evening reflection weighs it. */
export const feedback = pgTable(
  "feedback",
  {
    id: uuid().primaryKey().defaultRandom(),
    authorId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    content: text().notNull(),
    sourceMessageId: text(),
    createdAt: createdAt(),
    /** Read by a reflection: no longer shown in every reply. */
    reviewedAt: timestamptz(),
    /** What the reflection decided: adopted, partial or ignored, and why. */
    verdict: text(),
    verdictReason: text(),
    /** The version of itself that weighed it. */
    reviewedLabel: numeric({ precision: 7, scale: 1, mode: "number" }),
    /** "discord", or "site" for an admin's comment on its mind. */
    source: text().notNull().default("discord"),
    /** What it was about, for a comment from the site (« blague : … »). */
    about: text(),
  },
  (t) => [index().on(t.createdAt)],
);

/** How a member wants to be treated, asked by them: only used when they take part. */
export const memberPreferences = pgTable(
  "member_preferences",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    content: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.memberId)],
);

export const skills = pgTable(
  "skills",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    kind: skillKind().notNull(),
    /** Words spotted by the code in a message (triggered skills only). */
    triggers: text().array().notNull().default(sql`'{}'::text[]`),
    rule: text().notNull(),
    authorId: text().references(() => members.id, { onDelete: "set null" }),
    usageCount: integer().notNull().default(0),
    lastUsedAt: timestamptz(),
    /** A temporary skill stops applying after this. */
    expiresAt: timestamptz(),
    /** Scope: only in this channel, or only with this member. */
    channelId: text(),
    memberId: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
    deletedAt: timestamptz(),
    deletedBy: text(),
  },
  (t) => [uniqueIndex("skills_active_name_idx").on(sql`lower(${t.name})`).where(sql`${t.deletedAt} is null`)],
);

/** Earlier versions of a skill, kept when it is edited. */
export const skillRevisions = pgTable(
  "skill_revisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    skillId: uuid()
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    name: text().notNull(),
    kind: skillKind().notNull(),
    triggers: text().array().notNull().default(sql`'{}'::text[]`),
    rule: text().notNull(),
    channelId: text(),
    memberId: text(),
    /** Who replaced this version, and when. */
    editedBy: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.skillId, t.createdAt)],
);

export const actionsLog = pgTable(
  "actions_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    tool: text().notNull(),
    tier: actionTier().notNull(),
    params: jsonb().$type<Record<string, unknown>>().notNull(),
    status: actionStatus().notNull(),
    refusalReason: text(),
    previousValue: jsonb().$type<Record<string, unknown>>(),
    requestedBy: text().references(() => members.id, { onDelete: "set null" }),
    sourceMessageId: text(),
    undoneAt: timestamptz(),
    undoneBy: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), index().on(t.tool, t.createdAt)],
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid().primaryKey().defaultRandom(),
    runId: uuid().notNull(),
    task: aiTask().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    /** The model that really answered, when a router picked it (openrouter/free…). */
    servedModel: text(),
    upstreamProvider: text(),
    fallbackReason: text(),
    inputTokens: integer().notNull().default(0),
    /** Part of the input read from the provider's cache. 0 on rows from before it was kept. */
    cachedInputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    reasoningTokens: integer().notNull().default(0),
    /** Real money. A Token Pass call costs 0 here: the subscription is a fixed cost of the month. */
    costUsd: numeric({ precision: 12, scale: 8, mode: "number" }),
    /** Null: nobody said what it cost (a call cut short, an old row). */
    costSource: costSource(),
    /** What a Token Pass call is worth at the public price. */
    passUsd: numeric({ precision: 12, scale: 8, mode: "number" }),
    /** What it took from the subscription, as Vercel counts the pass ($5 a month for the $5 pass). */
    passDebitUsd: numeric({ precision: 12, scale: 8, mode: "number" }),
    /** The pass value was checked afterwards with the gateway. */
    passExact: boolean().notNull().default(false),
    /** OpenRouter's ids for the call, one per step: its exact cost is asked for afterwards. */
    generationIds: text().array().notNull().default(sql`'{}'::text[]`),
    /** How many times OpenRouter was asked for the exact cost without an answer. */
    costChecks: smallint().notNull().default(0),
    durationMs: integer().notNull(),
    status: aiCallStatus().notNull(),
    error: text(),
    detail: text(),
    replyMessageIds: text().array().notNull().default(sql`'{}'::text[]`),
    /** Version of the bot that made the call (« Novahe (a1b2c3d) »). */
    version: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.createdAt),
    index().on(t.runId),
    index("ai_usage_reply_message_ids_idx").using("gin", t.replyMessageIds),
  ],
);

/** The gateway's own count of the Token Pass, read every hour and after a refusal. Amounts in USD of the subscription. */
export const tokenPassSnapshots = pgTable("token_pass_snapshots", {
  id: uuid().primaryKey().defaultRandom(),
  /** The month's allowance: $5 for the $5 pass ($100 at the public price). */
  grantedUsd: numeric({ precision: 14, scale: 8, mode: "number" }).notNull(),
  remainingUsd: numeric({ precision: 14, scale: 8, mode: "number" }).notNull(),
  /** End of the billing period, when the allowance comes back. */
  monthEndsAt: timestamp({ withTimezone: true }),
  /** The 5-hour window: its cap ($1, 20 % of the month), what it used, and its span. Null when none is open. */
  windowLimitUsd: numeric({ precision: 14, scale: 8, mode: "number" }),
  windowUsedUsd: numeric({ precision: 14, scale: 8, mode: "number" }),
  windowStartedAt: timestamp({ withTimezone: true }),
  windowEndsAt: timestamp({ withTimezone: true }),
  takenAt: createdAt(),
}, (t) => [index().on(t.takenAt)]);

/** OpenRouter's own count of what the key spent, taken every hour, to compare with ours. */
export const openrouterSnapshots = pgTable("openrouter_snapshots", {
  id: uuid().primaryKey().defaultRandom(),
  /** What the key spent since it was made, in USD. */
  keyUsageUsd: numeric({ precision: 14, scale: 8, mode: "number" }).notNull(),
  /** Credits bought and spent on the account, when the key may read them. */
  creditsUsd: numeric({ precision: 14, scale: 8, mode: "number" }),
  creditsUsedUsd: numeric({ precision: 14, scale: 8, mode: "number" }),
  takenAt: createdAt(),
}, (t) => [index().on(t.takenAt)]);

export const settings = pgTable("settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedBy: text(),
  updatedAt: createdAt(),
});

// Site login (Better Auth). Discord gives only the identity: no real email, no OAuth token kept.
export const webUser = pgTable("web_user", {
  id: text().primaryKey(),
  name: text().notNull(),
  /** Placeholder built from the Discord ID: Better Auth needs one, the site never asks for it. */
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  discordId: text().notNull().unique(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const webSession = pgTable(
  "web_session",
  {
    id: text().primaryKey(),
    expiresAt: timestamptz().notNull(),
    token: text().notNull().unique(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => webUser.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const webAccount = pgTable("web_account", {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text()
    .notNull()
    .references(() => webUser.id, { onDelete: "cascade" }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: timestamptz(),
  refreshTokenExpiresAt: timestamptz(),
  scope: text(),
  password: text(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const webVerification = pgTable("web_verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamptz().notNull(),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

/** Site admins, chosen by the site owner (SITE_OWNER_ID), who is always one. */
export const siteAdmins = pgTable("site_admins", {
  memberId: text()
    .primaryKey()
    .references(() => members.id, { onDelete: "cascade" }),
  grantedBy: text().notNull(),
  createdAt: createdAt(),
});

/** What one kiosk changes from le direct's general settings, by section; a missing section follows them. */
export interface ScreenOverrides {
  rotation?: { key: string; seconds: number; on: boolean }[];
  music?: { on: boolean; music: number; effects: number; parts: Record<string, boolean> };
  night?: { start: number; end: number; mute: boolean; dim: boolean; sunrise: boolean };
  audience?: { machine: boolean; names: boolean };
  animations?: Record<string, { image: boolean; sound: boolean }>;
}

/** Kiosk keys for le direct: one in a screen's address signs it in. Only the hash is kept. */
export const screenKeys = pgTable("screen_keys", {
  id: uuid().primaryKey().defaultRandom(),
  memberId: text()
    .notNull()
    .references(() => members.id, { onDelete: "cascade" }),
  keyHash: text().notNull().unique(),
  /** The first characters, to tell keys apart in the list. */
  hint: text().notNull(),
  /** The screen it opens, as Admin names it (« Bureau »). */
  name: text().notNull(),
  settings: jsonb().$type<ScreenOverrides>().notNull().default({}),
  createdAt: createdAt(),
  lastUsedAt: timestamptz(),
});

export interface DecisionDetails {
  /** What it had in mind: relation with the author, skills, preferences, resolutions… */
  context?: string[];
  reasoning?: string | null;
  /** `input` and `output`: the tool's arguments and result, whole. */
  steps?: { tool: string; summary: string; input?: unknown; output?: unknown }[];
  /** What it sent, joined. */
  sent?: string | null;
  /** The triage that led here: what it read and how it reasoned. */
  triage?: {
    transcript: string;
    reasoning: string | null;
    addressed: boolean;
    interest: number;
    reason: string;
    model: string | null;
    fallbackReason: string | null;
    durationMs: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    /** Set when no model could judge: what each one tried or why it was skipped. */
    failed?: string | null;
  } | null;
  /** People it had in mind, to link their dossier and show the numbers. */
  people?: { id: string; name: string; affinity: number | null; trust: number | null; feeling: string | null }[];
  /** Skills given to the reply, to link them. */
  skills?: string[];
  /** Its short memory of the author (messages elsewhere lately) and its mood then. */
  memory?: { messages: number; places: string[]; mood: string };
  /** A DM of someone who made them private (/mp-prives): only they see it, admins included. */
  private?: boolean;
  /** The unit (1 to 8) that answered in its own name. */
  unit?: number;
}

/** Every message ARCHIVE-9 looked at, and what it decided. Kept forever. Feeds the journal. */
export const decisions = pgTable(
  "decisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    runId: uuid(),
    messageId: text().notNull(),
    channelId: text().notNull(),
    channelName: text(),
    guildId: text(),
    authorId: text().notNull(),
    /** ignored, silent, replied, reacted, offline, or unit (one of ARCHIVE-1 to 8 answered). */
    outcome: text().notNull(),
    reason: text(),
    addressed: boolean().notNull().default(false),
    inAgents: boolean().notNull().default(false),
    interest: smallint(),
    /** The message it reacted to, cut short. Empty for ignored ones. */
    content: text(),
    details: jsonb().$type<DecisionDetails>(),
    createdAt: createdAt(),
  },
  // run_id: the journal finds a day's decisions by the runs of that day.
  (t) => [index().on(t.createdAt), index().on(t.outcome, t.createdAt), index().on(t.runId)],
);

export interface RequestStep {
  at: string;
  /** step: what it does; say: what it tells you; error: what went wrong. */
  kind: "step" | "say" | "error";
  text: string;
}

/** Something asked from the site that ARCHIVE-9 handles itself, with each step shown live. */
export const siteRequests = pgTable(
  "site_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** fact_edit, fact_remove, mind_comment, skill_create or skill_edit. */
    kind: text().notNull(),
    requesterId: text().notNull(),
    /** The member, fact or skill it is about. */
    targetId: text(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    /** pending, running, done or failed. */
    status: text().notNull().default("pending"),
    steps: jsonb().$type<RequestStep[]>().notNull().default([]),
    result: jsonb().$type<Record<string, unknown>>(),
    costUsd: numeric({ precision: 12, scale: 8, mode: "number" }),
    createdAt: createdAt(),
    finishedAt: timestamptz(),
  },
  (t) => [index().on(t.status, t.createdAt), index().on(t.createdAt)],
);

export interface ReleaseItem {
  text: string;
  sha: string;
  /** new, changed, fixed or removed; older notes have none. */
  type?: "new" | "changed" | "fixed" | "removed";
}

/** A version of the bot (core), the site or le direct (screen), with what changed, written for the server. */
export const releases = pgTable(
  "releases",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(),
    /** « Mirys » for the core, « 1.2.0 » for the site and le direct. */
    label: text().notNull(),
    sha: text().notNull(),
    previousSha: text(),
    comment: text(),
    items: jsonb().$type<ReleaseItem[]>().notNull().default([]),
    commits: jsonb().$type<{ sha: string; title: string }[]>().notNull().default([]),
    /** What changed, in three short lines for le direct (32 characters at most). */
    screenLines: jsonb().$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("releases_kind_sha_idx").on(t.kind, t.sha), index().on(t.kind, t.createdAt)],
);

/** Where a deployment stands. The host's deploy script writes them; le direct plays them. */
export const DEPLOY_STEPS = ["pulled", "restarting", "up", "failed"] as const;
export type DeployStep = (typeof DEPLOY_STEPS)[number];

/** Each step of each deployment, written by the host as it goes. */
export const deploySteps = pgTable(
  "deploy_steps",
  {
    id: uuid().primaryKey().defaultRandom(),
    sha: text().notNull(),
    step: text().$type<DeployStep>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), check("deploy_steps_step_check", sql`${t.step} in ('pulled', 'restarting', 'up', 'failed')`)],
);

export interface FactOperationDetails {
  /** The fragment's text before, for a rewrite, a merge or a deletion. */
  before?: string;
  after?: string;
  from?: string;
  to?: string;
  /** Fragments folded into this one by a merge. */
  merged?: { id: string; ref: string; content: string }[];
  /** A drawer opened for this person. */
  drawer?: { key: string; label: string };
  /** A field or line of the card: what it holds, the fragments behind it (identifiers). */
  field?: { key: string; label: string; before?: string | null; after?: string | null; refs?: string[]; hidden?: boolean; by?: string };
}

/**
 * Everything the tidy did or wanted to do to fragments: moves, rewrites, merges, deletions,
 * personal drawers. In dry run, merges and deletions wait here as `planned`.
 */
export const factOperations = pgTable(
  "fact_operations",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    factId: uuid().references(() => profileFacts.id, { onDelete: "set null" }),
    /** move, rewrite, merge, delete, drawer, or a change of the card: field_add, field_set, field_remove, field_hide. */
    op: text().notNull(),
    /** done, planned, applied (a planned one, later), dismissed, or failed. */
    status: text().notNull(),
    reason: text().notNull(),
    details: jsonb().$type<FactOperationDetails>().notNull().default({}),
    /** nightly, cleanup (the one-shot big tidy) or analysis. */
    run: text().notNull(),
    createdAt: createdAt(),
    decidedAt: timestamptz(),
    decidedBy: text(),
  },
  (t) => [index().on(t.createdAt), index().on(t.status, t.createdAt), index().on(t.memberId)],
);

/** What ARCHIVE-9 understood of each image, GIF or file it saw, described once. */
export const messageImages = pgTable(
  "message_images",
  {
    /** The attachment ID, or the message ID and position for an embed. */
    id: text().primaryKey(),
    messageId: text()
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    url: text().notNull(),
    /** image, gif, embed (Tenor, Giphy…) or file (text, code, PDF, and the others it can't read yet). */
    kind: text().notNull(),
    name: text(),
    description: text(),
    model: text(),
    error: text(),
    createdAt: createdAt(),
    describedAt: timestamptz(),
  },
  (t) => [index().on(t.messageId), index("message_images_pending_idx").on(t.createdAt).where(sql`${t.describedAt} is null`)],
);

/**
 * Its notebook for its creator: what it lacks (gap) and what it would like to change in
 * itself (wish). The owner answers each note; it reads the answers in its evening reflection.
 */
export const capabilityGaps = pgTable(
  "capability_gaps",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** gap or wish. */
    kind: text().notNull().default("gap"),
    content: text().notNull(),
    /** What happened that showed it. */
    reason: text(),
    label: numeric({ precision: 7, scale: 1, mode: "number" }),
    /** reflection, or conversation when it noted it while talking. */
    source: text().notNull().default("reflection"),
    /** open, done, declined or later. */
    status: text().notNull().default("open"),
    answer: text(),
    answeredAt: timestamptz(),
    answeredBy: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), index().on(t.status)],
);

/** Who it welcomed in voice, and with which fragment: the same one is never read twice to the same person. */
export const voiceWelcomes = pgTable(
  "voice_welcomes",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The fragment read aloud; null for a plain hello. */
    factRef: text(),
    /** What it said, so the next welcomes take another shape. */
    said: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.memberId, t.createdAt)],
);

export interface ExchangeStep {
  text: string | null;
  reasoning: string | null;
  toolCalls: { tool: string; input: unknown }[];
  toolResults: { tool: string; output: unknown }[];
}

/** What a model received and gave back for one call, whole: the journal shows it as is. */
export const aiExchanges = pgTable("ai_exchanges", {
  usageId: uuid()
    .primaryKey()
    .references(() => aiUsage.id, { onDelete: "cascade" }),
  /** The request as sent to the provider: instructions, messages, tools. */
  request: jsonb(),
  /** What came back, step by step. */
  steps: jsonb().$type<ExchangeStep[]>().notNull().default([]),
  /** The provider's own answer when the call failed. */
  errorBody: text(),
});

/** Every change of a setting, from the site, Discord or ARCHIVE-9 itself. */
export const settingChanges = pgTable(
  "setting_changes",
  {
    id: uuid().primaryKey().defaultRandom(),
    key: text().notNull(),
    before: jsonb(),
    after: jsonb(),
    /** A member ID, or null for ARCHIVE-9 itself. */
    changedBy: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), index().on(t.key, t.createdAt)],
);

/**
 * Everything else the journal shows: restarts, errors, budgets, its status, bio and avatar,
 * fragments whose message was deleted, access changes, commands, le direct, voice, logins.
 */
export const botEvents = pgTable(
  "bot_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(),
    /** Who it is about, when someone. No foreign key: /oublie-moi leaves the event without a name. */
    memberId: text(),
    summary: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    /** Only admins see it (site logins). */
    adminOnly: boolean().notNull().default(false),
    /** A DM of someone who made them private: only they see it. */
    private: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), index().on(t.kind, t.createdAt), index().on(t.memberId)],
);

/** What ARCHIVE-9 holds in memory and the site shows live on « En attente »: next runs, queues, pauses. */
export const botState = pgTable("bot_state", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: createdAt(),
});

/** Something to ask someone about once a date has passed, brought up the next time they write. Not a fragment. */
export const followUps = pgTable(
  "follow_ups",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    about: text().notNull(),
    dueAt: timestamptz().notNull(),
    expiresAt: timestamptz().notNull(),
    sourceMessageId: text(),
    /** Born in a DM: only brought up in DMs. */
    private: boolean().notNull().default(false),
    /** open, asked, expired or dismissed. */
    status: text().notNull().default("open"),
    /** The reply where it asked. */
    askedIn: text(),
    askedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.memberId, t.status), index().on(t.createdAt)],
);

/** What ARCHIVE-1 to 8 have to do: a member's order, or a line of the evening's plan. Kept once done. */
export const unitTasks = pgTable(
  "unit_tasks",
  {
    id: uuid().primaryKey().defaultRandom(),
    unit: smallint().$type<UnitId>().notNull(),
    kind: text().$type<UnitTaskKind>().notNull(),
    target: jsonb().$type<UnitTaskTarget>().notNull().default({}),
    origin: text().$type<UnitTaskOrigin>().notNull(),
    /** Why, as the plan says it. */
    why: text(),
    /** The member who asked, and where: told there when it starts and when it ends. */
    askedBy: text(),
    channelId: text(),
    messageId: text(),
    /** Asked in DM: only they see it. */
    private: boolean().notNull().default(false),
    meetingId: uuid(),
    status: text().$type<UnitTaskStatus>().notNull().default("waiting"),
    dueAt: timestamptz().notNull().defaultNow(),
    startedAt: timestamptz(),
    endedAt: timestamptz(),
    /** What came out of it, or why it failed. */
    result: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.status, t.dueAt), index().on(t.unit, t.createdAt)],
);

/** What each unit remembers, and how it chose to work. A change makes a new note: the old one stays, dropped. */
export const unitNotes = pgTable(
  "unit_notes",
  {
    id: uuid().primaryKey().defaultRandom(),
    unit: smallint().$type<UnitId>().notNull(),
    kind: text().$type<UnitNoteKind>().notNull(),
    content: text().notNull(),
    /** What happened that made it write this. */
    reason: text(),
    /** Whom it is about, when someone: goes with /oublie-moi. */
    memberId: text(),
    status: text().$type<UnitNoteStatus>().notNull().default("active"),
    /** The note this one takes the place of. */
    replaces: uuid(),
    meetingId: uuid(),
    /** A method: its day when it was adopted, to compare. */
    before: jsonb().$type<UnitDay>(),
    decidedAt: timestamptz(),
    /** A member ID (an admin), or null for the unit itself. */
    decidedBy: text(),
    endedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.unit, t.status), index().on(t.memberId)],
);

/** The team's evening meetings, held here and read on the site: who said what, what the chief decided. */
export const unitMeetings = pgTable(
  "unit_meetings",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** The member who called it; null for the evening's. */
    calledBy: text(),
    days: jsonb().$type<UnitDay[]>().notNull().default([]),
    turns: jsonb().$type<MeetingTurn[]>().notNull().default([]),
    plan: jsonb().$type<MeetingPlanItem[]>().notNull().default([]),
    /** running, done or stopped (a restart, no model left). */
    status: text().notNull().default("running"),
    startedAt: createdAt(),
    endedAt: timestamptz(),
  },
  (t) => [index().on(t.startedAt)],
);

/** Who came into the game, and what it keeps of them. A row appears the first time they connect. */
export const gamePlayers = pgTable("game_players", {
  memberId: text()
    .primaryKey()
    .references(() => members.id, { onDelete: "cascade" }),
  firstPlayedAt: createdAt(),
  /** The character they wear, the pet beside them, their Options, what the page remembers: checked by the game's server (game-protocol/account.ts). */
  look: jsonb(),
  pet: text(),
  options: jsonb(),
  notes: jsonb(),
  /** Where they last stood. */
  pose: jsonb(),
});

/** What each player found, once each: lands, places, secrets, units. */
export const gameDiscoveries = pgTable(
  "game_discoveries",
  {
    memberId: text()
      .notNull()
      .references(() => gamePlayers.memberId, { onDelete: "cascade" }),
    kind: text().notNull(),
    placeId: text().notNull(),
    foundAt: timestamptz().notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.kind, t.placeId] })],
);

/** What each player owns: pieces, emotes, pets. Filled when the payment is applied (`game_moves`). */
export const gameItems = pgTable(
  "game_items",
  {
    memberId: text()
      .notNull()
      .references(() => gamePlayers.memberId, { onDelete: "cascade" }),
    kind: text().notNull(),
    itemId: text().notNull(),
    gotAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.kind, t.itemId] })],
);

/**
 * Each purchase and each reward of the game, written before the ROY service is asked. `id` is the transaction's own number there: sent
 * again with it, a movement is applied once. Nothing is given before it is `applied`.
 */
export const gameMoves = pgTable(
  "game_moves",
  {
    id: uuid().primaryKey(),
    memberId: text()
      .notNull()
      .references(() => gamePlayers.memberId, { onDelete: "cascade" }),
    /** purchase (the member pays the bank) or reward (the bank pays the member). */
    way: text().notNull(),
    /** What is bought (piece, emote, pet) or what is paid for (secret, letter). */
    kind: text().notNull(),
    itemId: text().notNull(),
    amount: integer().notNull(),
    /** pending, applied or refused. A reward is never refused: it stays due. */
    status: text().notNull().default("pending"),
    /** Why it waits (answer, bank, cap), or why it was refused. */
    why: text(),
    tries: integer().notNull().default(0),
    createdAt: createdAt(),
    /** The last time it left without a certain answer: it may have been applied. Null when it surely wasn't. */
    sentAt: timestamptz(),
    /** Not sent again before this. Also what keeps two servers from sending it at once. */
    nextAt: timestamptz().notNull().defaultNow(),
    settledAt: timestamptz(),
  },
  (t) => [
    check("game_moves_amount", sql`${t.amount} > 0`),
    // The two indexes below go by these words: another one would escape them.
    check("game_moves_way", sql`${t.way} in ('purchase', 'reward')`),
    check("game_moves_status", sql`${t.status} in ('pending', 'applied', 'refused')`),
    // One reward per member and per secret, whatever happens to it.
    uniqueIndex("game_moves_one_reward").on(t.memberId, t.kind, t.itemId).where(sql`${t.way} = 'reward'`),
    // One purchase of a thing at a time, and none once it is paid: a double click finds the first.
    uniqueIndex("game_moves_one_purchase").on(t.memberId, t.kind, t.itemId).where(sql`${t.way} = 'purchase' and ${t.status} <> 'refused'`),
    index("game_moves_due").on(t.nextAt).where(sql`${t.status} = 'pending'`),
  ],
);

/**
 * What the game sent out in rewards, by the hour (UTC), to hold its daily sum. It names nobody, so an erasure leaves it: the bank has paid
 * all the same. One that surely wasn't paid is taken off.
 */
export const gamePaidOut = pgTable("game_paid_out", { hour: timestamptz().primaryKey(), amount: integer().notNull() });

/**
 * Someone agreed to show their profile picture to the model: the site asks, the bot answers. The picture itself is never kept.
 * Their last answer stays, the others go after a day.
 */
export const gamePortraits = pgTable(
  "game_portraits",
  {
    id: uuid().primaryKey().defaultRandom(),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** The picture they agreed to show, by its Discord hash. */
    avatar: text().notNull(),
    /** waiting, asking (the bot has it), ok, redo, down, unsent (no model had it) or cap (packages/game-protocol/src/portrait.ts). */
    status: text().notNull().default("waiting"),
    /** The character the page made of it, then the model's. */
    code: jsonb().notNull(),
    look: jsonb(),
    subject: text(),
    says: text(),
    costUsd: numeric({ precision: 12, scale: 8, mode: "number" }).notNull().default(0),
    askedAt: createdAt(),
  },
  (t) => [index().on(t.askedAt), uniqueIndex("game_portraits_one_waiting").on(t.memberId).where(sql`${t.status} in ('waiting', 'asking')`)],
);
