import { AiRuntime, buildBio, CooldownTracker, createModelResolver, INITIAL_SELF_STATE } from "@archive-9/ai";
import { BUDGET_TASKS, modelLabel, PROVIDER_LABELS, UNIT_CAPS, UNIT_IDS, versionLabel, type UnitId } from "@archive-9/core";
import {
  aiCostSince,
  createDb,
  currentSelfState,
  ensureIntrospection,
  ensureServerProfile,
  ensureScreenRole,
  ensureVectorStore,
  ensureWebRole,
  pendingImages,
  ping,
  recordEvent,
  runMigrations,
  setInGuild,
  setUsageVersion,
  setAvatar,
  syncGuildMembers,
  writeBotState,
  type MemberInput,
} from "@archive-9/db";
import type { MoodIcon } from "@archive-9/core";
import { Client, Events, GatewayIntentBits, Partials, PermissionFlagsBits, type DMChannel, type Guild, type GuildMember, type NonThreadGuildBasedChannel, type PartialGuildMember } from "discord.js";
import { AtWork } from "./at-work.ts";
import { CatchUp } from "./catchup.ts";
import { COMMANDS, handleInteraction } from "./commands.ts";
import { parseEnv, routesFrom, unitTokens } from "./env.ts";
import { prepareGameUser } from "./game-user.ts";
import { startHealthServer } from "./health.ts";
import { Ingest } from "./ingest.ts";
import type { LearningDeps } from "./learning/analyse.ts";
import { startLearningJobs } from "./learning/jobs.ts";
import { createLogger, setProblemSink } from "./logger.ts";
import { Pipeline } from "./pipeline.ts";
import { Presence } from "./presence.ts";
import { recordRelease } from "./releases.ts";
import { startPortraits } from "./portraits.ts";
import { startRequestWorker } from "./requests.ts";
import { markWebhookDossiers, type WebhookDeps } from "./webhook-dossiers.ts";
import { passPauseWords, startCostChecks, TokenPassWatch } from "./costs.ts";
import { SettingsStore } from "./settings.ts";
import { SourceCode } from "./source.ts";
import { PageReader, pickEngine } from "./web.ts";
import { showFace } from "./discord/avatar.ts";
import { statusText, UnitAccounts } from "./units/accounts.ts";
import { UnitDesk } from "./units/desk.ts";
import { Meetings } from "./units/meeting.ts";
import { Orders } from "./units/orders.ts";
import { describePending } from "./vision.ts";
import { VoicePresence } from "./voice/presence.ts";
import { BEAT_MS, VoiceRooms } from "./voice/rooms.ts";
import { Speech } from "./voice/speech.ts";

const env = parseEnv();
const log = createLogger(env.LOG_LEVEL);
const version = versionLabel(env.GIT_SHA);
const startedAt = new Date();
log.info({ version }, "starting");

await runMigrations(env.DATABASE_URL);
log.info("migrations applied");

const { db, client: sqlClient, close: closeDb } = createDb(env.DATABASE_URL);
// Warnings and errors reach the journal; the same one repeated within 5 minutes only once.
const lastProblem = new Map<string, number>();
setProblemSink((problem) => {
  const key = `${problem.message}|${problem.error ?? ""}`;
  const now = Date.now();
  if ((lastProblem.get(key) ?? 0) > now - 5 * 60_000) return;
  lastProblem.set(key, now);
  let context: unknown;
  try {
    context = JSON.parse(JSON.stringify(problem.context)) as unknown;
  } catch {
    context = {};
  }
  recordEvent(db, { kind: "error", summary: problem.message || (problem.error ?? "erreur"), data: { level: problem.level, error: problem.error, context } }).catch((err: unknown) => {
    console.error("journal: could not record a problem", err);
  });
});
// The search index needs pgvector; without it, search stays by words.
const vectors = await ensureVectorStore(sqlClient).catch((err: unknown) => {
  log.warn({ err }, "vector index unavailable");
  return false;
});
log.info({ vectors }, vectors ? "vector index ready" : "no pgvector: search by words only");
const embedding = vectors ? { apiKey: env.OPENROUTER_API_KEY, model: env.EMBEDDING_MODEL } : undefined;
if (env.WEB_DB_PASSWORD) {
  await ensureWebRole(sqlClient, env.WEB_DB_PASSWORD);
  log.info("site database user ready");
}
if (env.SCREEN_DB_PASSWORD) {
  await ensureScreenRole(sqlClient, env.SCREEN_DB_PASSWORD);
  log.info("screen database user ready");
}
if (env.GAME_DB_PASSWORD) await prepareGameUser(sqlClient, env.GAME_DB_PASSWORD, log);
// Its own code, read in conversations and during the evening investigation.
const source = new SourceCode({ repo: env.GITHUB_REPO, sha: env.GIT_SHA });
// The web: pages are read by its own code, searches go through the engine whose key is set.
const web = { engine: pickEngine({ engine: env.WEB_SEARCH_ENGINE, tavilyKey: env.TAVILY_API_KEY, exaKey: env.EXA_API_KEY }), reader: new PageReader() };
log.info({ engine: web.engine?.name ?? null }, "web access ready");
// Its own read-only window on its database; without it, only the curated health tools work.
const introspector = await ensureIntrospection(sqlClient, env.DATABASE_URL).then(
  (ready) => {
    log.info("introspection views ready");
    return ready;
  },
  (err: unknown) => {
    log.warn({ err }, "introspection views not created");
    return null;
  },
);
setUsageVersion(version);
const settings = await SettingsStore.load(db, { listenedChannelIds: env.LISTENED_CHANNEL_IDS });
const previousVersion = settings.value.botVersion?.label ?? null;
await settings.set("botVersion", { label: version, startedAt: startedAt.toISOString() }, null);
await recordEvent(db, {
  kind: "restart",
  summary: previousVersion && previousVersion !== version ? `Redémarrage sur la version ${version}` : `Redémarrage (${version})`,
  data: { version, previous: previousVersion },
});
await settings.useEnvBudgets({
  reply: env.REPLY_DAILY_BUDGET_USD,
  triage: env.TRIAGE_DAILY_BUDGET_USD,
  analysis: env.ANALYSIS_DAILY_BUDGET_USD,
  vision: env.VISION_DAILY_BUDGET_USD,
  voice: env.VOICE_DAILY_BUDGET_USD,
  web: env.WEB_DAILY_BUDGET_USD,
});
const knownAiBotIds = new Set(env.KNOWN_AI_BOT_IDS);

const routes = routesFrom(env);
const tokenPass = new TokenPassWatch();
const ai = new AiRuntime(
  routes,
  createModelResolver({
    openrouterApiKey: env.OPENROUTER_API_KEY,
    groqApiKey: env.GROQ_API_KEY,
    gatewayApiKey: env.AI_GATEWAY_API_KEY,
    openrouterProviderOrder: env.OPENROUTER_PROVIDER_ORDER,
    openrouterProviderIgnore: env.OPENROUTER_PROVIDER_IGNORE,
  }),
  new CooldownTracker(Date.now, {
    pass: tokenPass,
    // Each switch away from the pass goes to the journal, with what answers instead and until when.
    onPassPause: (id, reason, until, message) => {
      const chain = Object.values(routes).find((refs) => refs.some((r) => r.id === id)) ?? [];
      const next = chain[chain.findIndex((r) => r.id === id) + 1];
      const instead = next ? `${modelLabel(next.model)} chez ${PROVIDER_LABELS[next.provider] ?? next.provider}` : null;
      const tasks = Object.entries(routes).filter(([task, refs]) => task !== "embedding" && task !== "voice" && refs.some((r) => r.id === id)).map(([task]) => task);
      const reading = tokenPass.reading;
      safely("token pass pause", async () => {
        await recordEvent(db, {
          kind: "costs",
          summary: passPauseWords(reason, until, instead, env.BOT_TIMEZONE),
          data: {
            pass: reason,
            model: id,
            fallback: next?.id ?? null,
            until: until.toISOString(),
            tasks,
            error: message,
            window: reading && { usedUsd: reading.windowUsedUsd, limitUsd: reading.windowLimitUsd, startedAt: reading.windowStartedAt?.toISOString() ?? null, endsAt: reading.windowEndsAt?.toISOString() ?? null },
          },
        });
        await publishModels();
        await team?.desk.passGone({ reason, until, next: instead });
      });
    },
  }),
);

/** The chains and the pass's pauses, for the site (Coûts et tokens, /admin). */
async function publishModels() {
  const pauses = ai.cooling().filter((c) => c.reason === "pass_window" || c.reason === "pass_month");
  await writeBotState(db, "models", {
    chains: ai.chains().filter((c) => c.task !== "embedding" && c.task !== "voice"),
    pauses: pauses.map((p) => ({ id: p.id, reason: p.reason, until: p.until.toISOString() })),
    publishedAt: new Date().toISOString(),
  });
}

// Who works on what, for « L'équipe ».
const atWork = new AtWork(db, log);
const vision = { db, ai, log, atWork, budget: () => settings.budgets().vision };

const discord = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction],
  allowedMentions: { parse: ["users"], repliedUser: true },
});

// ARCHIVE-1 to 8's own accounts, those whose token is set.
const accounts: UnitAccounts = new UnitAccounts({
  db,
  log,
  tokens: unitTokens(env),
  guildId: env.DISCORD_GUILD_ID,
  siteUrl: env.SITE_URL ?? null,
  onChange: () => {
    atWork.setAccounts(accounts.connected());
  },
});
/** Units that can't work now: their cap is spent, or the pause stops what they do. */
let out = new Set<UnitId>();
const showUnits = () => {
  const working = atWork.working();
  const names = {
    memberName: (id: string) => discord.guilds.cache.get(env.DISCORD_GUILD_ID)?.members.cache.get(id)?.displayName ?? null,
    channelName: (id: string) => settings.value.channelDirectory.find((c) => c.id === id && c.isPublic)?.name ?? null,
  };
  for (const unit of accounts.connected()) {
    const status = working.has(unit) ? "work" : out.has(unit) ? "out" : "free";
    accounts.show(unit, status, statusText(status, { ...atWork.doing(unit), ...names, line: accounts.line(unit) }));
  }
};
atWork.onChange(showUnits);
/** Triage, the web and voice only work when it answers. */
const STOPPED_BY_PAUSE: UnitId[] = [1, 5, 7];
async function checkUnits() {
  if (accounts.connected().length === 0) return;
  const since = new Date(Date.now() - 24 * 60 * 60_000);
  const budgets = settings.budgets();
  const spent = await Promise.all(
    UNIT_IDS.map(async (unit) => {
      const cap = UNIT_CAPS[unit];
      return cap?.stops && (await aiCostSince(db, BUDGET_TASKS[cap.key], since)) >= budgets[cap.key] ? [unit] : [];
    }),
  );
  out = new Set([...spent.flat(), ...(settings.value.paused ? STOPPED_BY_PAUSE : [])]);
  showUnits();
}

const ingest = new Ingest({ db, settings, knownAiBotIds, agentsCategoryId: env.AGENTS_CATEGORY_ID ?? null, isUnit: (id) => accounts.unitOf(id) !== null });
const presence = new Presence({ db, ai, log, settings, timezone: env.BOT_TIMEZONE, version });
const server = { id: env.DISCORD_GUILD_ID };
let pipeline: Pipeline | undefined;
/** What ARCHIVE-1 to 8 say and do, once connected to Discord. */
let team: { desk: UnitDesk; orders: Orders } | undefined;
let voice: VoicePresence | undefined;
let stopJobs: (() => void) | undefined;
let stopRequests: (() => void) | undefined;
let stopPortraits: (() => void) | undefined;
let stopCosts: (() => void) | undefined;
let catchUp: CatchUp | null = null;

const safely = (label: string, task: () => Promise<unknown>) => {
  task().catch((err: unknown) => {
    log.error({ err }, label);
  });
};

const voiceRooms = new VoiceRooms(db, log);
function sayVoiceRooms(beat = false) {
  const guild = discord.guilds.cache.get(env.DISCORD_GUILD_ID);
  if (guild) safely("voice rooms", () => voiceRooms.publish(guild, beat));
}
setInterval(() => {
  sayVoiceRooms(true);
}, BEAT_MS);

/** A login takes a second or two; past this, voice goes on without 7. */
const UNITS_WAIT_MS = 15_000;

discord.once(Events.ClientReady, (client) => {
  sayVoiceRooms();
  const unitsReady = accounts.start().catch((err: unknown) => {
    log.error({ err }, "units not started");
  });
  const learning: LearningDeps = {
    db,
    ai,
    log,
    selfId: client.user.id,
    timezone: env.BOT_TIMEZONE,
    channelName: (id: string) => {
      const channel = client.channels.cache.get(id);
      return channel && "name" in channel ? channel.name : null;
    },
    server,
    tidyDryRun: () => settings.value.tidyDryRun,
    seeImages: async (messageIds: string[]) => {
      await describePending(vision, await pendingImages(db, { messageIds }, 40));
    },
    onFace: (icon, why) => face(icon, why),
    onTidied: (report) => desk.tidied(report),
    onEveningDone: async () => {
      orders.kick();
      const held = await meetings.hold(null);
      if (!held.ok) log.info({ reason: held.reason }, "no evening meeting");
    },
    introspector,
    source,
    atWork,
  };
  const orders: Orders = new Orders({
    learning,
    client: sqlClient,
    settings,
    accounts,
    discord: client,
    guildId: env.DISCORD_GUILD_ID,
    agentsCategoryId: env.AGENTS_CATEGORY_ID ?? null,
    siteOwnerId: env.SITE_OWNER_ID ?? null,
    compose: (task, channelId) => desk.compose(task, channelId),
  });
  const desk: UnitDesk = new UnitDesk({
    db,
    ai,
    log,
    settings,
    accounts,
    orders,
    discord: client,
    selfId: client.user.id,
    guildId: env.DISCORD_GUILD_ID,
    agentsCategoryId: env.AGENTS_CATEGORY_ID ?? null,
    siteOwnerId: env.SITE_OWNER_ID ?? null,
    timezone: env.BOT_TIMEZONE,
    version,
    introspector,
    source,
    web,
    embedding,
    atWork,
  });
  const meetings = new Meetings({
    db,
    ai,
    log,
    settings,
    accounts,
    discord: client,
    selfId: client.user.id,
    guildId: env.DISCORD_GUILD_ID,
    timezone: env.BOT_TIMEZONE,
    version,
    plan: (input) => orders.plan(input),
    atWork,
  });
  team = { desk, orders };
  // The accounts connected, or this long gone by: nobody waits for one that can't.
  const unitsSeated = Promise.race([unitsReady, new Promise<void>((resolve) => setTimeout(resolve, UNITS_WAIT_MS))]);
  pipeline = new Pipeline({
    db,
    ai,
    settings,
    log,
    selfId: client.user.id,
    knownAiBotIds,
    aliases: env.BOT_ALIASES,
    softAliases: env.BOT_SOFT_ALIASES,
    timezone: env.BOT_TIMEZONE,
    server,
    agentsCategoryId: env.AGENTS_CATEGORY_ID ?? null,
    version,
    startedAt,
    siteUrl: env.SITE_URL ?? null,
    siteOwnerId: env.SITE_OWNER_ID ?? null,
    introspector,
    source,
    web,
    vision,
    embedding,
    atWork,
    units: { desk, accounts, orders, meetings },
  });
  presence.start(client);
  if (env.SPEECH_MODEL) {
    voice ??= new VoicePresence({
      db,
      ai,
      log,
      settings,
      guildId: env.DISCORD_GUILD_ID,
      selfId: client.user.id,
      timezone: env.BOT_TIMEZONE,
      version,
      crier: () => accounts.voiceSeat(),
      onSeat: (seated) => {
        atWork.mark(7, "voice", seated);
      },
      speech: new Speech({ apiKey: env.OPENROUTER_API_KEY, model: env.SPEECH_MODEL, voice: env.SPEECH_VOICE }),
    });
    // 7 takes the mic if its account connects; ARCHIVE-9 doesn't wait for it longer than that.
    void unitsSeated.then(() => voice?.start(client));
  }
  safely("bio", async () => {
    const bio = buildBio(version, env.SITE_URL);
    const application = await client.application.fetch();
    if (application.description === bio) return;
    await client.application.edit({ description: bio });
    await recordEvent(db, { kind: "bio", summary: "Bio mise à jour", data: { before: application.description, after: bio, why: "nouvelle version" } });
    log.info("bio updated");
  });
  const face = async (icon: MoodIcon, why?: string) => {
    const before = settings.value.avatarFace;
    if (before === icon) return;
    await showFace(client.user, icon);
    await settings.set("avatarFace", icon, null);
    await recordEvent(db, { kind: "avatar", summary: "Avatar et bannière changés", data: { before, after: icon, why: why ?? null } });
    log.info({ face: icon }, "avatar and banner updated");
  };
  // The face on Discord follows the current mood, from the start.
  safely("avatar", async () => {
    const icon = (await currentSelfState(db, INITIAL_SELF_STATE)).icon;
    if (icon) await face(icon);
  });
  stopJobs ??= startLearningJobs({ ...learning, client: sqlClient }, {
    analysisBudgetUsd: () => settings.budgets().analysis,
    reflectionHours: () => settings.value.reflectionHours,
    retentionDays: env.MESSAGE_RETENTION_DAYS,
    embedding,
  });
  // Tasks speak through the units: once they are there.
  void unitsSeated.then(() => orders.start());
  catchUp ??= new CatchUp({ learning, client: sqlClient, discord: client, ingest, settings });
  const webhookDeps: WebhookDeps = {
    db,
    log,
    selfId: client.user.id,
    fetchUser: (id) => client.users.fetch(id, { force: true }),
    isUnit: (id) => accounts.unitOf(id) !== null,
    ownerId: env.SITE_OWNER_ID ?? null,
  };
  void markWebhookDossiers(webhookDeps).catch((err: unknown) => {
    log.warn({ err }, "webhook check failed");
  });
  stopRequests ??= startRequestWorker({ ...learning, client: sqlClient, settings, catchUp, holdMeeting: (by) => meetings.hold(by), webhooks: webhookDeps });
  stopPortraits ??= startPortraits({ ...vision, client: sqlClient });
  stopCosts ??= startCostChecks({
    db,
    log,
    apiKey: env.OPENROUTER_API_KEY,
    gatewayKey: env.AI_GATEWAY_API_KEY,
    pass: tokenPass,
    pinnedModels: [...new Set(Object.values(routes).flatMap((refs) => refs.filter((r) => r.provider === "gateway").map((r) => r.model)))],
    timezone: env.BOT_TIMEZONE,
    onPassBack: () => {
      safely("models state", publishModels);
    },
  });
  safely("models state", publishModels);
  safely("release", () => recordRelease({ db, ai, log, atWork, repo: env.GITHUB_REPO, sha: env.GIT_SHA, onRelease: (release) => unitsSeated.then(() => desk.released(release)) }));
  safely("command registration", async () => {
    await registerCommands(await client.guilds.fetch(env.DISCORD_GUILD_ID));
  });
  log.info({ user: client.user.tag, listened: settings.value.listenedChannelIds.length }, "connected to Discord");
});

/** Guild commands disappear when the bot is removed: they are sent again when it comes back. */
async function registerCommands(guild: Guild) {
  await ensureServerProfile(db, guild.id, guild.name);
  await guild.commands.set(COMMANDS);
  log.info({ count: COMMANDS.length }, "commands registered");
  await publishChannels(guild);
  const all = await guild.members.fetch();
  await syncGuildMembers(db, [...all.values()].map((m) => memberInput(m)));
  log.info({ count: all.size }, "guild members synced");
}

/** The site names channels from this list; it has no access to Discord. */
async function publishChannels(guild: Guild) {
  const channels = await guild.channels.fetch();
  const list = [...channels.values()]
    .filter((c) => c?.isTextBased() && !c.isThread())
    .map((c) => ({
      id: c?.id ?? "",
      name: c?.name ?? "",
      category: c?.parent?.name ?? null,
      // The Discord topic, shown on the Royaume page.
      topic: (c && "topic" in c ? c.topic : null) ?? null,
      // A voice channel's own text chat: listened like any channel, shown apart on the site.
      voice: c?.isVoiceBased() ?? false,
      // Only public channels show their messages on the site.
      isPublic: c ? c.permissionsFor(guild.roles.everyone).has(PermissionFlagsBits.ViewChannel) : false,
    }));
  await settings.set("channelDirectory", list, null);
}

// Settings changed from the site reach the running bot within 30 seconds.
let wasPaused = settings.value.paused;
setInterval(() => {
  void settings.reload().then(() => {
    // Tasks held by the pause start again with it over.
    if (wasPaused && !settings.value.paused) team?.orders.kick();
    wasPaused = settings.value.paused;
    presence.show();
    voice?.refresh();
  });
  safely("units state", checkUnits);
}, 30_000);

function memberInput(m: GuildMember | PartialGuildMember): MemberInput {
  return { id: m.id, username: m.user.username, displayName: m.displayName, isBot: m.user.bot, isKnownAiBot: knownAiBotIds.has(m.id), avatar: m.user.avatar };
}

// Who is on the server decides who may open the site.
discord.on(Events.GuildMemberAdd, (m) => {
  if (m.guild.id === env.DISCORD_GUILD_ID) safely("member add", () => setInGuild(db, memberInput(m), true, true));
});
// Another picture shows at once on the site, and the game asks about it.
discord.on(Events.UserUpdate, (before, user) => {
  if (before.avatar !== user.avatar) safely("member avatar", () => setAvatar(db, user.id, user.avatar));
});
discord.on(Events.GuildMemberRemove, (m) => {
  if (m.guild.id === env.DISCORD_GUILD_ID) safely("member remove", () => setInGuild(db, memberInput(m), false));
});

discord.on(Events.VoiceStateUpdate, (before, after) => {
  voice?.onVoiceState(before, after);
  if (after.guild.id === env.DISCORD_GUILD_ID) sayVoiceRooms();
});
// Back from a cut, people may have moved without a word.
for (const back of [Events.ShardReady, Events.ShardResume] as const) {
  discord.on(back, () => {
    sayVoiceRooms();
  });
}

discord.on(Events.GuildCreate, (guild) => {
  if (guild.id === env.DISCORD_GUILD_ID) safely("command registration", () => registerCommands(guild));
});

// A channel renamed, created or given a new topic reaches the site's channel list.
const channelsChanged = (channel: DMChannel | NonThreadGuildBasedChannel) => {
  if (!channel.isDMBased() && channel.guild.id === env.DISCORD_GUILD_ID) safely("channel list", () => publishChannels(channel.guild));
};
discord.on(Events.ChannelCreate, channelsChanged);
discord.on(Events.ChannelUpdate, (_old, channel) => {
  channelsChanged(channel);
  // It may have turned private.
  if (channel.isVoiceBased()) sayVoiceRooms();
});
discord.on(Events.ChannelDelete, channelsChanged);

discord.on(Events.MessageCreate, (message) => {
  safely("message", async () => {
    await ingest.onCreate(message);
    await pipeline?.handle(message);
  });
});
discord.on(Events.MessageUpdate, (_old, message) => {
  safely("message update", () => ingest.onUpdate(message));
});
discord.on(Events.MessageDelete, (message) => {
  safely("message delete", () => ingest.onDelete([message.id]));
});
discord.on(Events.MessageBulkDelete, (messages) => {
  safely("bulk delete", () => ingest.onDelete([...messages.keys()]));
});
discord.on(Events.MessageReactionAdd, (reaction) => {
  safely("reaction", () => ingest.onReaction(reaction));
});
discord.on(Events.MessageReactionRemove, (reaction) => {
  safely("reaction", () => ingest.onReaction(reaction));
});
discord.on(Events.InteractionCreate, (interaction) => {
  if (!discord.user) return;
  safely("interaction", () => handleInteraction(interaction, { db, settings, log, selfId: discord.user?.id ?? "", guildId: env.DISCORD_GUILD_ID, agentsCategoryId: env.AGENTS_CATEGORY_ID ?? null, version, presence, voice: voice ?? null, catchUp, accounts }));
});

const health = startHealthServer(env.HEALTH_PORT, async () => {
  if (!discord.isReady()) return false;
  await ping(db);
  return true;
});

await discord.login(env.DISCORD_TOKEN);

async function shutdown(signal: string) {
  log.info({ signal }, "shutting down");
  pipeline?.stop();
  team?.orders.stop();
  voice?.stop();
  presence.stop();
  stopJobs?.();
  stopRequests?.();
  stopPortraits?.();
  stopCosts?.();
  health.close();
  await accounts.stop();
  await discord.destroy();
  await voiceRooms.stop();
  await introspector?.close();
  await closeDb();
  process.exit(0);
}

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));
