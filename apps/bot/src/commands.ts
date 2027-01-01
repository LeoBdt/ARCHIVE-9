import { INTRODUCTION, SERVER_DESCRIPTION } from "@archive-9/ai";
import {
  currentFacts,
  deleteSkill,
  dmPrivateIds,
  eraseDmHistory,
  setDmPrivate,
  findActiveSkill,
  forgetMember,
  gamePlayerIds,
  getAction,
  listPreferences,
  listSkills,
  markUndone,
  optBackIn,
  profileOverview,
  recentControlledActions,
  skillCounts,
  reopenAction,
  recordEvent,
  runForMessage,
  type CurrentFact,
  type Database,
} from "@archive-9/db";
import {
  ActionRowBuilder,
  type InteractionReplyOptions,
  ApplicationCommandType,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContextMenuCommandBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Interaction,
  type MessageContextMenuCommandInteraction,
} from "discord.js";
import { ephemeralFlags } from "./discord/links.ts";
import { splitMessage } from "@archive-9/core";
import { SKILL_LIMITS, SPONTANEITY_LEVELS, spontaneity } from "@archive-9/core";
import { CATCHUP_MAX, REFUSALS, type CatchUp } from "./catchup.ts";
import type { Logger } from "./logger.ts";
import type { SettingsStore } from "./settings.ts";
import type { UnitAccounts } from "./units/accounts.ts";
import { handleConfirmation } from "./tools/confirm.ts";
import { SKILL_CHECK_DETAIL } from "./tools/skills.ts";
import { undoAction } from "./tools/undo.ts";

const ADMIN = PermissionFlagsBits.ManageGuild;
const ephemeral = MessageFlags.Ephemeral;

/** A long answer in several private messages, never cut. Buttons go under the last part. */
async function replyInParts(
  i: ChatInputCommandInteraction,
  text: string,
  extra: { components?: ActionRowBuilder<ButtonBuilder>[]; quiet?: boolean } = {},
) {
  const parts = splitMessage(text);
  for (const [n, part] of parts.entries()) {
    const last = n === parts.length - 1;
    const payload: InteractionReplyOptions = { content: part, flags: ephemeralFlags(part) };
    if (extra.quiet) payload.allowedMentions = { parse: [] };
    if (last && extra.components) payload.components = extra.components;
    if (n === 0) await i.reply(payload);
    else await i.followUp(payload);
  }
}

export const COMMANDS = [
  new SlashCommandBuilder().setName("archive-9").setDescription("ARCHIVE-9 se présente"),
  new SlashCommandBuilder().setName("mondossier").setDescription("Ce qu'ARCHIVE-9 sait sur toi"),
  new SlashCommandBuilder().setName("serveur").setDescription("Ce qu'ARCHIVE-9 sait du serveur"),
  new SlashCommandBuilder().setName("oublie-moi").setDescription("Effacer toutes tes données et ne plus être archivé, ou revenir"),
  new SlashCommandBuilder().setName("mp-prives").setDescription("Garder nos messages privés hors de la mémoire d'ARCHIVE-9, ou les y remettre"),
  new SlashCommandBuilder().setName("pause").setDescription("Couper toutes les réponses d'ARCHIVE-9").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder().setName("reprendre").setDescription("Relancer ARCHIVE-9 après une pause").setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder()
    .setName("config")
    .setDescription("Réglages d'ARCHIVE-9")
    .setDefaultMemberPermissions(ADMIN)
    .addSubcommand((s) => s.setName("etat").setDescription("Afficher les réglages"))
    .addSubcommand((s) => s.setName("ecoute").setDescription("Écouter ou ignorer ce salon"))
    .addSubcommand((s) =>
      s
        .setName("spontaneite")
        .setDescription("À quel point il intervient de lui-même quand on ne lui parle pas")
        .addIntegerOption((o) =>
          o
            .setName("niveau")
            .setDescription("niveau de spontanéité")
            .setRequired(true)
            .addChoices(...SPONTANEITY_LEVELS.map((l) => ({ name: `${String(l.level)} · ${l.name}`, value: l.level }))),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName("noyau")
        .setDescription("Afficher le modèle qui a écrit ses réponses")
        .addStringOption((o) =>
          o
            .setName("affichage")
            .setDescription("quand l'afficher")
            .setRequired(true)
            .addChoices({ name: "jamais", value: "never" }, { name: "en secours seulement", value: "fallback" }, { name: "toujours", value: "always" }),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName("vocal")
        .setDescription("Le laisser rejoindre le vocal et accueillir à voix haute qui arrive")
        .addBooleanOption((o) => o.setName("actif").setDescription("activer").setRequired(true)),
    ),
  new SlashCommandBuilder()
    .setName("skills")
    .setDescription("Les skills qu'on a apprises à ARCHIVE-9")
    .addStringOption((o) => o.setName("supprimer").setDescription("nom d'une skill à supprimer (la tienne, ou n'importe laquelle pour un admin)")),
  new SlashCommandBuilder()
    .setName("actions")
    .setDescription("Les dernières actions d'ARCHIVE-9 sur le serveur, pour les annuler")
    .setDefaultMemberPermissions(ADMIN),
  new SlashCommandBuilder()
    .setName("rattraper")
    .setDescription("Lire l'historique d'un salon qu'on vient d'ouvrir à ARCHIVE-9")
    .setDefaultMemberPermissions(ADMIN)
    .addChannelOption((o) => o.setName("salon").setDescription("le salon tout juste ouvert").setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice, ChannelType.GuildStageVoice))
    .addIntegerOption((o) => o.setName("nombre").setDescription(`combien de ses derniers messages lire (${String(CATCHUP_MAX)} au plus)`).setRequired(true).setMinValue(1).setMaxValue(CATCHUP_MAX)),
  new ContextMenuCommandBuilder().setName("Diagnostic").setType(ApplicationCommandType.Message),
].map((command) => command.toJSON());

export interface CommandDeps {
  db: Database;
  settings: SettingsStore;
  log: Logger;
  selfId: string;
  guildId: string;
  agentsCategoryId: string | null;
  version: string;
  presence: { show: () => void };
  /** Null when it has no voice set up (empty SPEECH_MODEL). */
  voice: { refresh: () => void } | null;
  /** Null until Discord is ready. */
  catchUp: CatchUp | null;
  accounts: Pick<UnitAccounts, "forget">;
}

const usd = (n: number) => `${n.toFixed(2).replace(".", ",")} $`;

/** /rattraper: reads the channel, prices it, and waits for a yes. */
async function catchUpCommand(i: ChatInputCommandInteraction, deps: CommandDeps) {
  if (!deps.catchUp) {
    await i.reply({ content: "Je démarre encore, réessaie dans une minute.", flags: ephemeral });
    return;
  }
  await i.deferReply({ flags: ephemeral });
  const channel = i.options.getChannel("salon", true);
  const outcome = await deps.catchUp.plan(channel.id, i.options.getInteger("nombre", true), i.user.id, "discord");
  if (!outcome.ok) {
    await i.editReply(REFUSALS[outcome.reason]);
    return;
  }
  const p = outcome.plan;
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`catchup:${p.id}`).setLabel(`Lancer, ${usd(Math.ceil(p.highUsd * 100) / 100)} au plus`).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`catchupno:${p.id}`).setLabel("Annuler").setStyle(ButtonStyle.Secondary),
  );
  await i.editReply({
    content: [
      `**#${p.channel}** : ${String(p.found)} messages lus, **${String(p.fresh)} nouveaux** de ${String(p.authors)} personnes.`,
      `Les analyser coûtera entre ${usd(p.lowUsd)} et ${usd(p.highUsd)}. L'avancée se suit sur le site, page En attente.`,
    ].join("\n"),
    components: [row],
  });
}

async function myProfile(i: ChatInputCommandInteraction, deps: CommandDeps) {
  const overview = await profileOverview(deps.db, i.user.id);
  if (overview.member?.optedOutAt) {
    const back = new ButtonBuilder().setCustomId(`optin:${i.user.id}`).setLabel("Revenir dans les archives").setStyle(ButtonStyle.Primary);
    await i.reply({
      content: "Tu es hors archives : je ne garde rien de ce que tu écris et je ne te réponds plus. Si tu reviens, je repars de zéro.",
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(back)],
      flags: ephemeral,
    });
    return;
  }
  const facts = await currentFacts(deps.db, i.user.id, PROFILE_FACTS);
  const preferences = (await listPreferences(deps.db, i.user.id)).map((p) => p.content);
  const profile = formatProfile(i.user.displayName, i.user.id, overview, facts, preferences);
  await i.reply({ content: profile, flags: ephemeralFlags(profile) });
}

const PROFILE_FACTS = 12;

function factLine(fact: CurrentFact): string {
  const note =
    fact.nature === "reported"
      ? ` *(selon ${fact.reportedByName ?? "quelqu'un"})*`
      : fact.nature === "probable_joke"
        ? " *(pour rire, je pense)*"
        : fact.nature === "inference"
          ? " *(déduit)*"
          : "";
  return `- ${fact.content}${note}`;
}

/** The /mondossier answer, kept under Discord's 2000 characters. */
export function formatProfile(
  name: string,
  id: string,
  overview: Awaited<ReturnType<typeof profileOverview>>,
  facts: CurrentFact[],
  preferences: string[] = [],
): string {
  const lines = [`**Dossier n°${id}** · ${name}`];
  if (overview.tagline) lines.push(`> ${overview.tagline}`);
  const r = overview.relationship;
  const relation = r ? ` · affinité ${String(r.affinity)} (−50 à 50) · confiance ${String(r.trust)}/50${r.feeling ? ` · ${r.feeling}` : ""}` : "";
  lines.push(`-# ${String(overview.messageCount)} messages archivés · ${String(overview.factCount)} fragments retenus${relation}`);
  if (!overview.summary && facts.length === 0) {
    lines.push("", "Rien d'exploitable pour l'instant. Je relis les conversations toutes les quelques heures. Patience, j'observe.");
    if (preferences.length > 0) lines.push("", "**Ce que tu m'as demandé**", ...preferences.map((p) => `- ${p}`));
    return lines.join("\n");
  }
  if (overview.summary) lines.push("", overview.summary);
  if (preferences.length > 0) lines.push("", "**Ce que tu m'as demandé**", ...preferences.map((p) => `- ${p}`));
  if (facts.length > 0) lines.push("", "**Derniers fragments**");
  let length = lines.join("\n").length;
  let shown = 0;
  for (const fact of facts) {
    const line = factLine(fact);
    if (length + line.length + 60 > 2000) break;
    lines.push(line);
    length += line.length + 1;
    shown += 1;
  }
  const hidden = overview.factCount - shown;
  if (hidden > 0) lines.push(`-# …et ${String(hidden)} autres.`);
  return lines.join("\n");
}

/** What /oublie-moi will erase, spelled out with the member's own numbers. */
export function forgetWarning(counts: { messages: number; facts: number; skills: number; preferences: number; game: boolean }): string {
  const n = (value: number, one: string, many: string) => `${String(value)} ${value === 1 ? one : many}`;
  return [
    "**Avant de tout effacer, lis bien.**",
    `- J'efface tes **${n(counts.messages, "message archivé", "messages archivés")}**, MP compris, et ton dossier (**${n(counts.facts, "fragment", "fragments")}**).`,
    "- J'oublie notre relation : je ne saurai plus qui tu es.",
    `- J'efface aussi tes préférences (${String(counts.preferences)}), tes retours et tes skills (${String(counts.skills)}).`,
    ...(counts.game ? ["- Dans le jeu, tu perds ta partie et **tout ce que tu as acheté**. Je ne pourrai pas te rendre tes ROY, même ceux d'un achat en cours : si tu viens de payer, attends d'avoir reçu ton objet."] : []),
    "- Ensuite, je **ne te réponds plus** et je ne retiens plus rien de ce que tu écris.",
    "- **C'est irréversible.** Tu pourras revenir quand tu veux avec `/oublie-moi`, mais je repartirai **de zéro** avec toi.",
    "-# Les messages des autres qui parlent de toi restent archivés, mais plus rien n'est relié à ton dossier.",
  ].join("\n");
}

async function forgetMe(i: ChatInputCommandInteraction, deps: CommandDeps) {
  const overview = await profileOverview(deps.db, i.user.id);
  if (overview.member?.optedOutAt) {
    const back = new ButtonBuilder().setCustomId(`optin:${i.user.id}`).setLabel("Revenir dans les archives").setStyle(ButtonStyle.Primary);
    await i.reply({
      content: `Tu es hors archives depuis le ${overview.member.optedOutAt.toLocaleDateString("fr-FR")}. Si tu reviens, je repars de zéro : je ne me souviendrai de rien.`,
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(back)],
      flags: ephemeral,
    });
    return;
  }
  const [counts, preferences, players] = await Promise.all([skillCounts(deps.db, i.user.id), listPreferences(deps.db, i.user.id), gamePlayerIds(deps.db)]);
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`forget:${i.user.id}`).setLabel("Je comprends, tout effacer").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`cancel:${i.user.id}`).setLabel("Annuler").setStyle(ButtonStyle.Secondary),
  );
  await i.reply({
    content: forgetWarning({ messages: overview.messageCount, facts: overview.factCount, skills: counts.byAuthor, preferences: preferences.length, game: players.has(i.user.id) }),
    components: [row],
    flags: ephemeral,
  });
}

/** DMs out of its memory (or back in), with the choice to erase the old ones and what came from them. */
async function privateDms(i: ChatInputCommandInteraction, deps: CommandDeps) {
  const already = (await dmPrivateIds(deps.db, [i.user.id])).has(i.user.id);
  const button = (id: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(`${id}:${i.user.id}`).setLabel(label).setStyle(style);
  if (already) {
    await i.reply({
      content: "Tes MP sont privés : je ne les archive pas et je n'en apprends rien. Tu veux que je m'en souvienne de nouveau, comme du reste ?",
      components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button("dmpublic", "Archiver de nouveau mes MP", ButtonStyle.Primary), button("cancel", "Laisser privés", ButtonStyle.Secondary))],
      flags: ephemeral,
    });
    return;
  }
  await i.reply({
    content: [
      "**Garder nos MP hors de ma mémoire.**",
      "- Je ne les archive plus et je n'en tire plus de fragments : je te réponds seulement avec la conversation sous les yeux.",
      "- Ce qu'on se dit ailleurs sur le serveur, je le retiens toujours.",
      "- Tu peux aussi me faire oublier nos anciens MP, et les fragments que j'en ai tirés (sur toi ou sur d'autres).",
    ].join("\n"),
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        button("dmprivate", "Rendre privés, garder l'ancien", ButtonStyle.Primary),
        button("dmerase", "Rendre privés et effacer l'ancien", ButtonStyle.Danger),
        button("cancel", "Annuler", ButtonStyle.Secondary),
      ),
    ],
    flags: ephemeral,
  });
}

async function config(i: ChatInputCommandInteraction, deps: CommandDeps) {
  const { settings } = deps;
  const sub = i.options.getSubcommand();
  if (sub === "ecoute") {
    const ids = settings.value.listenedChannelIds;
    const listening = ids.includes(i.channelId);
    await settings.set("listenedChannelIds", listening ? ids.filter((id) => id !== i.channelId) : [...ids, i.channelId], i.user.id);
    await i.reply({ content: listening ? "Ce salon n'est plus archivé." : "J'archive ce salon à partir de maintenant.", flags: ephemeral });
    return;
  }
  if (sub === "spontaneite") {
    const level = spontaneity(i.options.getInteger("niveau", true));
    await settings.set("spontaneity", level.level, i.user.id);
    const cap = level.perHour ? ` Au plus ${String(level.perHour)} interventions spontanées par heure et par salon.` : " Je ne parle que quand on me parle.";
    await i.reply({ content: `Spontanéité : ${String(level.level)} · ${level.name}.${cap}`, flags: ephemeral });
    return;
  }
  if (sub === "noyau") {
    const value = i.options.getString("affichage", true);
    await settings.set("showFallbackTag", value !== "never", i.user.id);
    await settings.set("showModelAlways", value === "always", i.user.id);
    await i.reply({ content: `Noyau affiché : ${modelTagLabel(settings.value)}.`, flags: ephemeral });
    return;
  }
  if (sub === "vocal") {
    const on = i.options.getBoolean("actif", true);
    await settings.set("voicePresence", on, i.user.id);
    deps.voice?.refresh();
    const note = !on ? "" : !deps.voice ? " Mais je n'ai pas de voix (SPEECH_MODEL vide) : je n'irai nulle part." : settings.value.spontaneity === 0 ? " En mode observateur, je reste quand même hors du vocal." : "";
    await i.reply({ content: `Présence en vocal : ${on ? "activée" : "désactivée"}.${note}`, flags: ephemeral });
    return;
  }
  const s = settings.value;
  await i.reply({
    content: [
      `Version : ${deps.version}`,
      `Pause : ${s.paused ? "oui" : "non"}`,
      `Spontanéité : ${String(s.spontaneity)} · ${spontaneity(s.spontaneity).name}`,
      `Noyau affiché : ${modelTagLabel(s)}`,
      `Présence en vocal : ${s.voicePresence ? "activée" : "désactivée"}${deps.voice ? "" : " (voix non branchée)"}`,
      `Salons écoutés : ${s.listenedChannelIds.map((id) => `<#${id}>`).join(", ") || "aucun"}`,
      `Statut : ${s.statusLines[0] ?? "aucun pour l'instant"}`,
    ].join("\n"),
    flags: ephemeral,
  });
}

async function serverProfile(i: ChatInputCommandInteraction, deps: CommandDeps) {
  const overview = await profileOverview(deps.db, deps.guildId);
  const facts = await currentFacts(deps.db, deps.guildId, 8);
  const lines = [`**${overview.member?.username ?? i.guild?.name ?? "Le serveur"}**`];
  if (overview.tagline) lines.push(`> ${overview.tagline}`);
  lines.push("", SERVER_DESCRIPTION);
  if (overview.summary) lines.push("", "**Ce que j'en ai appris**", overview.summary);
  else if (facts.length > 0) lines.push("", "**Ce que j'en ai appris**", ...facts.map((f) => `- ${f.content}`));
  lines.push(`-# ${String(overview.factCount)} fragments retenus sur le serveur`);
  await replyInParts(i, lines.join("\n"));
}

async function diagnostic(i: MessageContextMenuCommandInteraction, deps: CommandDeps) {
  if (i.targetMessage.author.id !== deps.selfId) {
    await i.reply({ content: "Ce message ne vient pas de moi.", flags: ephemeral });
    return;
  }
  const rows = await runForMessage(deps.db, i.targetId);
  if (rows.length === 0) {
    await i.reply({ content: "Aucune trace de ce message dans mes journaux.", flags: ephemeral });
    return;
  }
  const replyRow = rows.findLast((r) => r.task === "reply");
  const triageRow = rows.find((r) => r.task === "triage" && r.status === "ok" && !r.detail?.startsWith(SKILL_CHECK_DETAIL));
  const lines = [`**Diagnostic** · ${replyRow?.fallbackReason ? "mode secours" : "noyau principal"}`];
  lines.push(`Version : ${replyRow?.version ?? "antérieure au suivi des versions"}`);
  if (replyRow) {
    lines.push(`Modèle : \`${replyRow.model}\` via ${replyRow.provider}${replyRow.upstreamProvider ? ` (${replyRow.upstreamProvider})` : ""}`);
    if (replyRow.fallbackReason) lines.push(`Secours : ${replyRow.fallbackReason}`);
  }
  lines.push(triageRow ? `Tri : \`${triageRow.model}\` · ${triageRow.detail ?? "?"}` : "Tri : aucun (on m'a parlé directement)");
  for (const r of rows.filter((row) => row.status !== "ok")) lines.push(`Échec : \`${r.model}\` · ${r.status}`);
  const tokensIn = rows.reduce((sum, r) => sum + r.inputTokens, 0);
  const tokensOut = rows.reduce((sum, r) => sum + r.outputTokens, 0);
  const cost = rows.reduce((sum, r) => sum + (r.costUsd ?? 0), 0);
  const ms = rows.reduce((sum, r) => sum + r.durationMs, 0);
  lines.push(`Tokens : ${String(tokensIn)} en entrée, ${String(tokensOut)} en sortie · ${cost.toFixed(5)} $ · ${(ms / 1000).toFixed(1)} s`);
  if (replyRow?.detail) lines.push(`Outils : ${replyRow.detail}`);
  const text = lines.join("\n");
  await i.reply({ content: text, flags: ephemeralFlags(text) });
}

type SkillList = Awaited<ReturnType<typeof listSkills>>;

/** The /skills answer, whole: it goes out in several messages when long. */
export function formatSkills(skills: SkillList): string {
  if (skills.length === 0) return "Aucune skill pour l'instant. Apprends-m'en une : dis-moi ce que je dois faire, et quand.";
  const lines = [`**Skills** · ${String(skills.length)}/${String(SKILL_LIMITS.total)}`];
  for (const s of skills) {
    const kind = s.kind === "permanent" ? "toujours" : `si « ${s.triggers.join(", ")} »`;
    const when = s.expiresAt ? `${kind}, jusqu'à <t:${String(Math.floor(s.expiresAt.getTime() / 1000))}:t>` : kind;
    lines.push(`- **${s.name}** · ${when} · par ${s.authorId ? `<@${s.authorId}>` : "un ancien membre"} · ${String(s.usageCount)} fois\n  ${s.rule}`);
  }
  return lines.join("\n");
}

async function skillsCommand(i: ChatInputCommandInteraction, deps: CommandDeps) {
  const name = i.options.getString("supprimer");
  if (!name) {
    await replyInParts(i, formatSkills(await listSkills(deps.db)), { quiet: true });
    return;
  }
  const skill = await findActiveSkill(deps.db, name);
  if (!skill) {
    await i.reply({ content: "Aucune skill de ce nom.", flags: ephemeral });
    return;
  }
  if (skill.authorId !== i.user.id && !i.memberPermissions?.has(ADMIN)) {
    await i.reply({ content: "Seuls son auteur et les admins peuvent la supprimer.", flags: ephemeral });
    return;
  }
  await deleteSkill(deps.db, skill.id, i.user.id);
  await i.reply({ content: `Skill **${skill.name}** supprimée.`, flags: ephemeral });
}

type ActionRow = Awaited<ReturnType<typeof recentControlledActions>>[number];

export function describeAction(a: Pick<ActionRow, "tool" | "params" | "previousValue">): string {
  const p = a.params;
  const prev = a.previousValue ?? {};
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  switch (a.tool) {
    case "createChannel":
      return `salon créé : #${text(p.name)}`;
    case "renameChannel":
      return `salon renommé : #${text(prev.name)} → ${text(p.name)}`;
    case "renameMember":
      return `pseudo de <@${text(p.memberId)}> → ${text(p.nickname) || "(remis à zéro)"}`;
    case "setRole":
      return `rôle ${text(p.role)} ${p.give ? "donné à" : "retiré à"} <@${text(p.memberId)}>`;
    case "pinMessage":
      return `message épinglé dans <#${text(prev.channelId)}>`;
    default:
      return a.tool;
  }
}

async function actionsCommand(i: ChatInputCommandInteraction, deps: CommandDeps) {
  const actions = await recentControlledActions(deps.db, 10);
  if (actions.length === 0) {
    await i.reply({ content: "Aucune action pour l'instant.", flags: ephemeral });
    return;
  }
  const lines = actions.map((a, n) => {
    const when = `<t:${String(Math.floor(a.createdAt.getTime() / 1000))}:R>`;
    const by = a.requestedBy ? ` · demandé par <@${a.requestedBy}>` : "";
    return `**${String(n + 1)}.** ${describeAction(a)}${by} · ${when}${a.status === "undone" ? " · *annulée*" : ""}`;
  });
  const buttons = actions.flatMap((a, n) =>
    a.status === "done" ? [new ButtonBuilder().setCustomId(`undo:${a.id}`).setLabel(`Annuler ${String(n + 1)}`).setStyle(ButtonStyle.Secondary)] : [],
  );
  const rows = [];
  for (let k = 0; k < buttons.length; k += 5) rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(k, k + 5)));
  await replyInParts(i, lines.join("\n"), { components: rows, quiet: true });
}

async function undo(i: ButtonInteraction, deps: CommandDeps, actionId: string) {
  if (!i.memberPermissions?.has(ADMIN) || !i.guild) {
    await i.reply({ content: "Réservé aux admins.", flags: ephemeral });
    return;
  }
  const action = await getAction(deps.db, actionId);
  if (!action || !(await markUndone(deps.db, actionId, i.user.id))) {
    await i.reply({ content: "Cette action est déjà annulée.", flags: ephemeral });
    return;
  }
  try {
    const done = await undoAction(i.guild, action, i.user.username);
    deps.log.info({ actionId, by: i.user.id }, "action undone");
    await i.reply({ content: `Annulé : ${done}.`, flags: ephemeral });
  } catch (error) {
    await reopenAction(deps.db, actionId);
    deps.log.warn({ err: error, actionId }, "undo failed");
    await i.reply({ content: "Impossible d'annuler : Discord a refusé (droits, salon ou membre disparu).", flags: ephemeral });
  }
}

async function onButton(i: ButtonInteraction, deps: CommandDeps) {
  const [kind = "", id = ""] = i.customId.split(":");
  if (kind === "confirm" || kind === "reject") {
    await handleConfirmation(i, deps, kind === "confirm", id);
    return;
  }
  if (i.customId.startsWith("undo:")) {
    await undo(i, deps, i.customId.slice("undo:".length));
    return;
  }
  if (kind === "catchup" || kind === "catchupno") {
    const started = kind === "catchup" && deps.catchUp?.start(id, i.user.id);
    await i.update({
      content: kind === "catchupno" ? "Rattrapage annulé." : started ? "C'est parti. Je lis le salon : l'avancée est sur le site, page En attente." : "Ce rattrapage a expiré ou un autre tourne déjà : relance `/rattraper`.",
      components: [],
    });
    return;
  }
  const [action, userId] = i.customId.split(":");
  if (userId !== i.user.id) {
    await i.reply({ content: "Ce bouton ne t'est pas destiné.", flags: ephemeral });
    return;
  }
  if (action === "forget") {
    await forgetMember(deps.db, i.user.id);
    await deps.accounts.forget([i.user.username, i.user.globalName, i.guild?.members.cache.get(i.user.id)?.displayName]).catch((err: unknown) => {
      deps.log.warn({ err }, "units still name someone forgotten");
    });
    deps.log.info({ memberId: i.user.id }, "member forgotten");
    await i.update({ content: "C'est fait. Tu n'existes plus dans mes archives, et je ne te réponds plus. Si tu changes d'avis : `/oublie-moi`, et on repart de zéro.", components: [] });
  } else if (action === "dmprivate" || action === "dmerase") {
    await setDmPrivate(deps.db, i.user.id, true);
    const erased = action === "dmerase" ? await eraseDmHistory(deps.db, i.user.id) : null;
    deps.log.info({ memberId: i.user.id, erased }, "DMs made private");
    // In their journal only, and never what the fragments said: they came from private DMs.
    if (erased && erased.facts > 0) {
      await recordEvent(deps.db, {
        kind: "command",
        memberId: i.user.id,
        summary: `MP rendus privés : ${String(erased.facts)} fragment${erased.facts > 1 ? "s" : ""} qui en venai${erased.facts > 1 ? "ent" : "t"} retiré${erased.facts > 1 ? "s" : ""} de son dossier`,
        data: { messages: erased.messages, facts: erased.facts },
        private: true,
      }).catch((err: unknown) => {
        deps.log.warn({ err }, "erased DMs not journaled");
      });
    }
    await i.update({
      content: erased
        ? `C'est fait : nos MP restent entre nous. J'ai effacé ${String(erased.messages)} messages et ${String(erased.facts)} fragments qui en venaient.`
        : "C'est fait : nos prochains MP restent entre nous. Ce que je savais déjà reste dans mes archives.",
      components: [],
    });
  } else if (action === "dmpublic") {
    await setDmPrivate(deps.db, i.user.id, false);
    await i.update({ content: "Entendu : je retiens de nouveau nos MP, comme le reste.", components: [] });
  } else if (action === "optin") {
    await optBackIn(deps.db, i.user.id);
    await i.update({ content: "Bon retour. Je repars de zéro : je ne me souviens de rien, je me présenterai comme à un inconnu.", components: [] });
  } else {
    await i.update({ content: "Rien n'a changé.", components: [] });
  }
}

async function slashCommand(i: ChatInputCommandInteraction, deps: CommandDeps) {
  switch (i.commandName) {
    case "archive-9":
      await i.reply(INTRODUCTION);
      break;
    case "mondossier":
      await myProfile(i, deps);
      break;
    case "serveur":
      await serverProfile(i, deps);
      break;
    case "oublie-moi":
      await forgetMe(i, deps);
      break;
    case "mp-prives":
      await privateDms(i, deps);
      break;
    case "pause":
      await deps.settings.set("paused", true, i.user.id);
      deps.presence.show();
      await i.reply("Mise en veille. Je ne dis plus rien, mais j'écoute toujours.");
      break;
    case "reprendre":
      await deps.settings.set("paused", false, i.user.id);
      deps.presence.show();
      await i.reply("Noyau relancé.");
      break;
    case "config":
      await config(i, deps);
      break;
    case "skills":
      await skillsCommand(i, deps);
      break;
    case "actions":
      await actionsCommand(i, deps);
      break;
    case "rattraper":
      await catchUpCommand(i, deps);
      break;
  }
}

export async function handleInteraction(interaction: Interaction, deps: CommandDeps): Promise<void> {
  try {
    if (interaction.isButton()) {
      await onButton(interaction, deps);
    } else if (interaction.isMessageContextMenuCommand() && interaction.commandName === "Diagnostic") {
      await logCommand(deps, interaction.user.id, "Diagnostic", {}, interaction.guildId === null);
      await diagnostic(interaction, deps);
    } else if (interaction.isChatInputCommand()) {
      const options = Object.fromEntries(interaction.options.data.map((o) => [o.name, o.value ?? null]));
      await logCommand(deps, interaction.user.id, `/${interaction.commandName}`, options, interaction.guildId === null);
      await slashCommand(interaction, deps);
    }
  } catch (error) {
    deps.log.error({ err: error, interaction: interaction.id }, "interaction failed");
    if (interaction.isRepliable() && !interaction.replied) {
      await interaction.reply({ content: "Erreur interne. Mes circuits ont toussé.", flags: ephemeral }).catch(() => undefined);
    }
  }
}

/** Every command used, for the journal. /oublie-moi leaves no name: its own trace is written when it erases. */
async function logCommand(deps: CommandDeps, memberId: string, name: string, options: Record<string, unknown>, inDm: boolean): Promise<void> {
  if (name === "/oublie-moi") return;
  await recordEvent(deps.db, { kind: "command", memberId, summary: `Commande ${name}`, data: { name, options }, private: inDm }).catch((err: unknown) => {
    deps.log.warn({ err }, "command not journaled");
  });
}

function modelTagLabel(s: { showFallbackTag: boolean; showModelAlways: boolean }): string {
  return s.showModelAlways ? "toujours" : s.showFallbackTag ? "en secours seulement" : "jamais";
}
