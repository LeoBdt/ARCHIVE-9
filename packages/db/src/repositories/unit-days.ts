import { LEARNING_NOTES, normaliseName, ofWhom, tallyTidy, taskWords, UNIT_MEMORY_CHARS, UNIT_NOTE_ROOM, unitOfCall, WITHHELD_MARK, type MeetingTurn, type UnitDay, type UnitId, type UnitNoteKind } from "@archive-9/core";
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../client.ts";
import { aiExchanges, aiUsage, botEvents, decisions, factCorrections, factOperations, feedback, members, messageImages, messages, profileFacts, releases, unitMeetings, unitNotes, unitTasks, type DecisionDetails } from "../schema.ts";
import { readSettings } from "./settings.ts";
import { endedUnitTasks, type UnitTask } from "./unit-life.ts";

type Unit = Exclude<UnitId, 9>;
const UNITS: Unit[] = [1, 2, 3, 4, 5, 6, 7, 8];

/** Speaking to it again within this time is a follow-up, as the pipeline counts it. */
const FOLLOW_UP = sql`interval '2 minutes'`;

const s = (n: number) => (n > 1 ? "s" : "");
const nameOf = sql<string>`coalesce(${members.displayName}, ${members.username})`;
const text = (value: unknown, key: string): string => {
  const v = typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
  return typeof v === "string" ? v : "";
};
const quote = (words: string) => `« ${words.trim().replace(/\s+/g, " ")} »`;

type Draft = Pick<UnitDay, "figures" | "signals">;

/** The channels everyone sees, by name. A thread isn't among them, nor a private channel of AGENTS: what is said there only counts. */
const publicChannels = async (db: Database) => new Map((await readSettings(db)).channelDirectory.filter((c) => c.isPublic).map((c) => [c.id, c.name]));

/** What several units read, asked once. */
function daySource(db: Database, since: Date) {
  const once = <T>(load: () => Promise<T>) => {
    let value: Promise<T> | undefined;
    return () => (value ??= load());
  };
  const channels = once(() => publicChannels(db));
  return {
    db,
    since,
    channels,
    calls: once(() =>
      db
        .select({ runId: aiUsage.runId, task: aiUsage.task, model: aiUsage.model, status: aiUsage.status, detail: aiUsage.detail, createdAt: aiUsage.createdAt })
        .from(aiUsage)
        .where(gte(aiUsage.createdAt, since))
        .orderBy(asc(aiUsage.createdAt)),
    ),
    decisions: once(async () => {
      const open = await channels();
      const rows = await db
        .select({
          runId: decisions.runId,
          messageId: decisions.messageId,
          channelId: decisions.channelId,
          channelName: decisions.channelName,
          guildId: decisions.guildId,
          authorId: decisions.authorId,
          // Null for someone never saved as a member.
          authorName: sql<string | null>`${nameOf}`,
          optedOutAt: members.optedOutAt,
          outcome: decisions.outcome,
          reason: decisions.reason,
          addressed: decisions.addressed,
          inAgents: decisions.inAgents,
          details: sql<DecisionDetails | null>`${decisions.details} - 'people' - 'memory' - 'skills' #- '{triage,transcript}'`,
        })
        .from(decisions)
        .leftJoin(members, eq(members.id, decisions.authorId))
        .where(gte(decisions.createdAt, since))
        .orderBy(asc(decisions.createdAt));
      // Who and where are only told of places everyone in the meeting sees; the rest is counted.
      return rows.map((d) => ({ ...d, open: d.guildId !== null && d.optedOutAt === null && open.has(d.channelId) }));
    }),
  };
}
type Source = ReturnType<typeof daySource>;

/** Names of these members, those who left the archive aside. */
async function namesOf(db: Database, ids: (string | null | undefined)[]): Promise<Map<string, { name: string; isServer: boolean }>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (wanted.length === 0) return new Map();
  const rows = await db.select({ id: members.id, name: nameOf, isServer: members.isServer }).from(members).where(and(inArray(members.id, wanted), isNull(members.optedOutAt)));
  return new Map(rows.map((r) => [r.id, r]));
}
const whose = (m: { name: string; isServer: boolean } | undefined) => ofWhom(!m || m.isServer ? null : m.name);

/** « de Lou », « du serveur », for these dossiers; those of people who left are missing. */
export async function dossierOwners(db: Database, ids: string[]): Promise<Map<string, string>> {
  return new Map([...(await namesOf(db, ids))].map(([id, m]) => [id, whose(m)]));
}

/** True when a fragment can be quoted in front of everyone: it has sources, all of them still there and in channels everyone sees. */
const quotable = (sources: SQL, open: ReadonlyMap<string, string>) =>
  sql<boolean>`(cardinality(${sources}) > 0 and not exists (select 1 from unnest(${sources}) as src(id) left join messages m on m.id = src.id
    where m.guild_id is null or m.channel_id not in (select jsonb_array_elements_text(${JSON.stringify([...open.keys()])}::jsonb)))) is true`;

// ---------------------------------------------------------------- one day per unit

async function doorman({ db, since, channels, calls, decisions: load }: Source): Promise<Draft> {
  const sorted = Map.groupBy((await calls()).filter((c) => c.task === "triage" && !c.detail?.startsWith("vérification de skill")), (c) => c.runId);
  const all = await load();
  const failed = [...sorted.values()].filter((list) => list.every((c) => c.status !== "ok")).length;
  const loops = all.filter((d) => d.reason === "bot_loop").length;
  const forMe = all.filter((d) => d.runId && sorted.has(d.runId) && d.addressed).length;
  const place = sql<string>`coalesce(${decisions.channelName}, 'salon')`;
  const base = { channelId: decisions.channelId, place, who: nameOf, why: decisions.reason, triage: sql<string | null>`${decisions.details} #>> '{triage,reason}'` };
  const human = and(gte(decisions.createdAt, since), isNotNull(decisions.guildId), eq(decisions.addressed, false), eq(members.isBot, false), isNull(members.optedOutAt), sql`${decisions.details} -> 'triage' is not null`);
  // Judged not for ARCHIVE-9, then its author had to call it by name.
  const missed = await db
    .select(base)
    .from(decisions)
    .innerJoin(members, eq(members.id, decisions.authorId))
    .where(
      and(
        human,
        eq(decisions.outcome, "silent"),
        sql`exists (select 1 from decisions n where n.author_id = ${decisions.authorId} and n.channel_id = ${decisions.channelId} and n.addressed and n.details -> 'triage' is null
          and n.outcome in ('replied', 'reacted', 'offline', 'silent') and n.created_at > ${decisions.createdAt} and n.created_at <= ${decisions.createdAt} + ${FOLLOW_UP})`,
      ),
    );
  // It spoke up on its own, and nothing came of it.
  const ignored = await db
    .select(base)
    .from(decisions)
    .innerJoin(members, eq(members.id, decisions.authorId))
    .where(
      and(
        human,
        eq(decisions.outcome, "replied"),
        sql`${decisions.createdAt} < now() - ${FOLLOW_UP}`,
        sql`exists (select 1 from ai_usage u join messages m on m.id = any(u.reply_message_ids) where u.run_id = ${decisions.runId})`,
        sql`not exists (select 1 from ai_usage u join messages m on m.id = any(u.reply_message_ids) and m.reactions <> '{}'::jsonb where u.run_id = ${decisions.runId})`,
        sql`not exists (select 1 from ai_usage u join messages m on m.reply_to_id = any(u.reply_message_ids) where u.run_id = ${decisions.runId})`,
        sql`not exists (select 1 from messages m join members a on a.id = m.author_id where m.channel_id = ${decisions.channelId} and not a.is_bot
          and m.created_at > ${decisions.createdAt} and m.created_at <= ${decisions.createdAt} + ${FOLLOW_UP})`,
      ),
    );
  const said = await db
    .select({ content: feedback.content, who: nameOf, source: feedback.source, channelId: messages.channelId })
    .from(feedback)
    .innerJoin(members, eq(members.id, feedback.authorId))
    .leftJoin(messages, eq(messages.id, feedback.sourceMessageId))
    .where(and(gte(feedback.createdAt, since), isNull(members.optedOutAt)))
    .orderBy(asc(feedback.createdAt));
  const open = await channels();
  // A message no longer there could have been private: left out.
  const seen = (d: { channelId: string | null }) => d.channelId !== null && open.has(d.channelId);
  const why = (d: { triage: string | null; why: string | null }) => (d.triage ?? d.why ? ` Raison du tri : ${quote(d.triage ?? d.why ?? "")}.` : "");
  return {
    figures: [
      { label: "messages triés", value: sorted.size },
      { label: "pour ARCHIVE-9", value: forMe },
      { label: "tris en panne", value: failed },
      { label: "messages ratés, rappelés ensuite", value: missed.length },
      { label: "interventions sans suite", value: ignored.length },
      { label: "boucles de bots coupées", value: loops },
    ],
    signals: [
      ...missed.filter(seen).map((d) => `Message de ${d.who} dans #${d.place} jugé pas pour ARCHIVE-9, et ${d.who} a dû l'appeler juste après.${why(d)}`),
      ...ignored.filter(seen).map((d) => `ARCHIVE-9 est intervenu dans #${d.place} : ni réaction, ni réponse.${why(d)}`),
      ...said.filter((f) => (f.source === "site" || seen(f)) && ABOUT_SPEAKING.test(f.content)).map((f) => `Retour de ${f.who} : ${quote(f.content)}`),
      ...(failed ? [`${String(failed)} message${s(failed)} que personne n'a pu trier : aucun modèle ne répondait.`] : []),
    ],
  };
}

/** Feedback about speaking up or staying silent, among the rest. */
const ABOUT_SPEAKING = /parl|tais|tait\b|taire|silen|r[ée]pon[ds]|interv|incrust|spam|ignor|coup\w* la parole|la ramène/i;

/** What members corrected or took off since then; a fragment not everyone could read the source of only counts. */
async function correctionsSince({ db, since, channels }: Source) {
  const open = await channels();
  return db
    .select({
      ref: profileFacts.ref,
      who: nameOf,
      memberId: factCorrections.memberId,
      by: factCorrections.by,
      before: factCorrections.content,
      after: factCorrections.newContent,
      reason: factCorrections.reason,
      open: quotable(sql`${profileFacts.sourceMessageIds}`, open),
      // Its wording came from the tidy.
      tidied: sql<string | null>`(select o.op from fact_operations o where o.fact_id = ${profileFacts.id} and o.op in ('rewrite', 'merge') and o.status in ('done', 'applied') and o.run in ('nightly', 'cleanup') order by o.created_at desc limit 1)`,
    })
    .from(factCorrections)
    .innerJoin(members, eq(members.id, factCorrections.memberId))
    .leftJoin(profileFacts, eq(profileFacts.id, factCorrections.factId))
    .where(and(gte(factCorrections.createdAt, since), isNull(members.optedOutAt)))
    .orderBy(desc(factCorrections.createdAt));
}

function correctionWords(c: Awaited<ReturnType<typeof correctionsSince>>[number]): string {
  const by = c.by && c.by !== c.memberId ? "un admin" : c.who;
  const what = c.after === null ? `retiré par ${by}` : c.after === c.before ? `reclassé par ${by}` : `corrigé par ${by}`;
  return `${c.ref ? `#${c.ref}` : "Un fragment"} de ${c.who} ${what} : ${quote(c.before)}${c.after !== null && c.after !== c.before ? ` devient ${quote(c.after)}` : ""}. Raison : ${quote(c.reason)}.`;
}

async function clerk(source: Source): Promise<Draft> {
  const { db, since, calls } = source;
  const own = (await calls()).filter((c) => unitOfCall(c.task, c.detail) === 2);
  const ok = own.filter((c) => c.status === "ok");
  const noted = (note: string) => own.filter((c) => c.status !== "ok" && c.detail?.includes(note)).length;
  const lost = noted(LEARNING_NOTES.pendingUntil) + noted(LEARNING_NOTES.pendingNextPass);
  const cut = noted(LEARNING_NOTES.cutInTwo);
  const withheld = ok.reduce((n, c) => n + (Number.parseInt(c.detail?.split(" · ").find((p) => p.includes(WITHHELD_MARK)) ?? "", 10) || 0), 0);
  const corrections = await correctionsSince(source);
  const [facts] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(profileFacts)
    // A new version (rewrite, merge, correction) isn't something learned.
    .where(and(gte(profileFacts.createdAt, since), sql`not exists (select 1 from profile_facts p where p.superseded_by = ${profileFacts.id})`));
  return {
    figures: [
      { label: "messages lus", value: ok.reduce((n, c) => n + (Number.parseInt(c.detail ?? "", 10) || 0), 0) },
      { label: "fragments notés", value: facts?.n ?? 0 },
      { label: "fragments corrigés ou retirés par des membres", value: corrections.length },
      { label: "lectures ratées", value: lost },
      { label: "infos écartées pour sécurité", value: withheld },
    ],
    signals: [
      ...corrections.filter((c) => c.open).map(correctionWords),
      ...(lost ? [`${String(lost)} lecture${s(lost)} ratée${s(lost)} : les messages ont été remis en attente.`] : []),
      ...(cut ? [`${String(cut)} paquet${s(cut)} coupé${s(cut)} en deux : la réponse du modèle était inutilisable.`] : []),
    ],
  };
}

const OP_WORDS: Record<string, string> = { move: "déplacement", rewrite: "reformulation", merge: "fusion", delete: "suppression", drawer: "nouveau tiroir", field_add: "ligne de carte ajoutée", field_remove: "ligne de carte retirée" };

async function janitor(source: Source): Promise<Draft> {
  const { db, since, calls, channels } = source;
  const tidy = inArray(factOperations.run, ["nightly", "cleanup"]);
  const done = await db
    .select({ op: factOperations.op, status: factOperations.status, merged: sql<number>`coalesce(jsonb_array_length(${factOperations.details} -> 'merged'), 0)::int` })
    .from(factOperations)
    .where(and(tidy, gte(factOperations.createdAt, since)));
  const settled = await db
    .select({ op: factOperations.op, status: factOperations.status, reason: factOperations.reason, details: factOperations.details, who: nameOf, ref: profileFacts.ref, open: quotable(sql`${profileFacts.sourceMessageIds}`, await channels()) })
    .from(factOperations)
    .innerJoin(members, eq(members.id, factOperations.memberId))
    .leftJoin(profileFacts, eq(profileFacts.id, factOperations.factId))
    .where(and(tidy, gte(factOperations.decidedAt, since), inArray(factOperations.status, ["dismissed", "failed", "applied"]), ne(factOperations.decidedBy, "expired"), isNull(members.optedOutAt)));
  const refused = settled.filter((o) => o.status === "dismissed");
  const accepted = settled.filter((o) => o.status === "applied");
  const redone = (await correctionsSince(source)).filter((c) => c.tidied !== null);
  const [read] = await db.select({ n: sql<number>`count(*)::int` }).from(members).where(gte(members.tidiedAt, since));
  const failed = (await calls()).filter((c) => c.status !== "ok" && c.detail?.startsWith("rangement ") && c.detail.includes(LEARNING_NOTES.tidyNextEvening)).length;
  const t = tallyTidy(done);
  return {
    figures: [
      { label: "dossiers rangés", value: read?.n ?? 0 },
      { label: "fragments en moins", value: t.removed },
      { label: "fragments changés de tiroir", value: t.moved },
      { label: "fragments reformulés", value: t.rewritten },
      { label: "tiroirs ouverts", value: t.drawers },
      { label: "lignes de carte ajoutées", value: t.lines },
      { label: "propositions qui attendent un admin", value: t.waiting },
      { label: "propositions acceptées", value: accepted.length },
      { label: "propositions refusées", value: refused.length },
      { label: "morceaux ratés", value: failed },
    ],
    signals: [
      ...refused.filter((o) => o.open).map((o) => `Refusé par un admin : ${OP_WORDS[o.op] ?? o.op}${o.ref ? ` de #${o.ref}` : ""}, dossier de ${o.who}${o.details.before ? `, ${quote(o.details.before)}` : ""}. Le motif du rangement était : ${quote(o.reason)}.`),
      ...redone.filter((c) => c.open).map((c) => `${c.tidied === "merge" ? "Fusionné" : "Reformulé"} au rangement, puis repris : ${correctionWords(c)}`),
      ...(failed ? [`${String(failed)} morceau${failed > 1 ? "x" : ""} de dossier raté${s(failed)}, à reprendre au prochain rangement.`] : []),
    ],
  };
}

async function portraitist({ db, since, calls }: Source): Promise<Draft> {
  const own = (await calls()).filter((c) => unitOfCall(c.task, c.detail) === 4);
  const reports = own.filter((c) => c.detail?.startsWith("dossier "));
  const written = reports.filter((c) => c.status === "ok");
  // A model that failed before another one wrote it isn't a report missed.
  const missed = [...Map.groupBy(reports, (c) => `${c.runId} ${c.detail ?? ""}`).values()].filter((list) => list.every((c) => c.status !== "ok")).length;
  const reread = own.flatMap((c) => {
    const [head = "", verdict, ...why] = (c.detail ?? "").split(" · ");
    return c.status === "ok" && head.startsWith("relecture ") && verdict === "à refaire" ? [{ memberId: head.slice("relecture ".length), why: why.join(" · ") }] : [];
  });
  const card = await db
    .select({ who: nameOf, details: factOperations.details, reason: factOperations.reason })
    .from(factOperations)
    .innerJoin(members, eq(members.id, factOperations.memberId))
    .where(and(gte(factOperations.createdAt, since), eq(factOperations.op, "field_set"), isNull(members.optedOutAt)));
  const byPeople = card.filter((o) => typeof o.details.field?.by === "string");
  const names = await namesOf(db, reread.map((r) => r.memberId));
  return {
    figures: [
      { label: "rapports écrits", value: written.length },
      { label: "lignes de carte changées", value: card.length - byPeople.length },
      { label: "rapports relus et refaits parce qu'ils étaient faux", value: reread.length },
      { label: "lignes de carte corrigées par des membres", value: byPeople.length },
      { label: "rapports ratés", value: missed },
    ],
    signals: [
      ...reread.flatMap((r) => (names.has(r.memberId) ? [`Rapport ${whose(names.get(r.memberId))} relu et refait${r.why ? ` : ${r.why}` : ", il disait encore quelque chose de faux"}`] : [])),
      ...byPeople.map((o) => `Carte de ${o.who} corrigée à la main, ${o.details.field?.label ?? "une ligne"} : ${o.details.field?.before ? `${quote(o.details.field.before)} devient ` : ""}${quote(o.details.field?.after ?? "rien")}.`),
      ...(missed ? [`${String(missed)} rapport${s(missed)} pas écrit${s(missed)} : aucun modèle n'a rendu quelque chose d'utilisable.`] : []),
    ],
  };
}

async function scout({ calls, decisions: load }: Source): Promise<Draft> {
  const web = (await calls()).filter((c) => c.task === "web");
  const steps = (await load()).flatMap((d) => (d.details?.steps ?? []).map((step) => ({ ...step, open: d.open, who: d.authorName })));
  const pages = steps.filter((x) => x.tool === "readPage");
  const refusal = (x: { output?: unknown }) => text(x.output, "refused");
  const found = (x: { output?: unknown }) => text(x.output, "results").match(/^\d+\. .*\nhttps?:/gm)?.length ?? 0;
  const outings = steps.filter((x) => x.open && (x.tool === "searchWeb" || x.tool === "readPage"));
  const host = (url: string) => URL.parse(url)?.hostname.replace(/^www\./, "") ?? url;
  const bad: string[] = [];
  const good: string[] = [];
  for (const x of outings) {
    const what = x.tool === "searchWeb" ? `Recherche ${quote(text(x.input, "query") || x.summary)}` : `Page de ${host(text(x.input, "url") || x.summary)}`;
    const no = refusal(x);
    if (no) bad.push(`${what} : ${no}`);
    else if (x.tool === "searchWeb" && found(x) === 0) bad.push(`${what} : aucun résultat.`);
    else good.push(`${what}, pour ${x.who ?? "quelqu'un"} : ${x.tool === "searchWeb" ? `${String(found(x))} résultat${s(found(x))}` : "lue"}.`);
  }
  return {
    figures: [
      { label: "recherches", value: web.filter((c) => c.detail === "searchWeb").length },
      { label: "pages lues", value: pages.filter((x) => !refusal(x)).length },
      { label: "sorties sans résultat", value: steps.filter((x) => (x.tool === "searchWeb" && (refusal(x) !== "" || found(x) === 0)) || (x.tool === "readPage" && refusal(x) !== "")).length },
      { label: "pannes du moteur de recherche", value: web.filter((c) => c.status !== "ok").length },
    ],
    signals: [...bad, ...good],
  };
}

async function printer({ db, since, channels, decisions: load }: Source): Promise<Draft> {
  const open = await channels();
  const seen = await db
    .select({ kind: messageImages.kind, name: messageImages.name, error: messageImages.error, ok: sql<boolean>`${messageImages.description} is not null`, channelId: messages.channelId, guildId: messages.guildId, who: nameOf, optedOutAt: members.optedOutAt })
    .from(messageImages)
    .innerJoin(messages, eq(messages.id, messageImages.messageId))
    .innerJoin(members, eq(members.id, messages.authorId))
    .where(gte(messageImages.describedAt, since));
  const made = (await load()).flatMap((d) => (d.details?.steps ?? []).filter((x) => x.tool === "makeFile").map((x) => ({ file: text(x.output, "file"), refused: text(x.output, "refused"), open: d.open, who: d.authorName ?? "quelqu'un" })));
  const images = seen.filter((x) => x.kind !== "file");
  const files = seen.filter((x) => x.kind === "file");
  const failed = seen.filter((x) => !x.ok);
  const told = failed.filter((x) => x.guildId !== null && open.has(x.channelId) && x.optedOutAt === null);
  return {
    figures: [
      { label: "images et GIF regardés", value: images.filter((x) => x.ok).length },
      { label: "fichiers lus", value: files.filter((x) => x.ok).length },
      { label: "images ou fichiers illisibles", value: failed.length },
      { label: "fichiers tirés", value: made.filter((m) => m.file).length },
    ],
    signals: [
      ...told.map((x) => `${x.kind === "file" ? `Fichier ${x.name ?? "sans nom"}` : "Image"} de ${x.who} illisible${x.error ? ` : ${x.error}` : ""}.`),
      ...made.filter((m) => m.open && m.refused).map((m) => `Fichier demandé par ${m.who} pas tiré : ${m.refused}`),
      ...made.filter((m) => m.open && m.file).map((m) => `${m.file} tiré pour ${m.who}.`),
    ],
  };
}

async function crier({ decisions: load }: Source): Promise<Draft> {
  const all = (await load()).filter((d) => d.messageId.startsWith("voice:"));
  const said = all.filter((d) => d.outcome === "replied");
  const mute = all.filter((d) => d.outcome !== "replied");
  const people = [...new Set(said.filter((d) => d.open).map((d) => d.authorName ?? "quelqu'un"))];
  return {
    figures: [
      { label: "accueils en vocal", value: said.length },
      { label: "personnes accueillies", value: new Set(said.map((d) => d.authorId)).size },
      { label: "accueils restés sans voix", value: mute.length },
    ],
    signals: [...mute.filter((d) => d.open && d.reason).map((d) => `${d.reason ?? ""}.`), ...(people.length ? [`Accueillis en vocal : ${people.join(", ")}.`] : [])],
  };
}

const SIDES: Record<string, string> = { core: "bot", site: "site", screen: "direct" };

async function mechanic({ db, since, calls }: Source): Promise<Draft> {
  const runs = [...Map.groupBy(await calls(), (c) => c.runId).values()];
  const rescued = runs.filter((list) => list.some((c) => c.status !== "ok") && list.at(-1)?.status === "ok");
  const lost = runs.filter((list) => list.every((c) => c.status !== "ok"));
  const slips = Map.groupBy(rescued.flat().filter((c) => c.status !== "ok"), (c) => `${c.model}${c.status === "rate_limited" ? ", trop sollicité" : ""}`);
  const events = await db
    .select({ kind: botEvents.kind, summary: botEvents.summary, n: sql<number>`count(*)::int` })
    .from(botEvents)
    .where(and(gte(botEvents.createdAt, since), inArray(botEvents.kind, ["error", "restart"]), eq(botEvents.adminOnly, false), eq(botEvents.private, false)))
    .groupBy(botEvents.kind, botEvents.summary)
    .orderBy(sql`count(*) desc`);
  const errors = events.filter((e) => e.kind === "error");
  const versions = await db.select({ kind: releases.kind, label: releases.label }).from(releases).where(gte(releases.createdAt, since)).orderBy(asc(releases.createdAt));
  const times = (n: number) => (n > 1 ? ` (${String(n)} fois)` : "");
  return {
    figures: [
      { label: "erreurs", value: errors.reduce((n, e) => n + e.n, 0) },
      { label: "pannes rattrapées par un autre modèle", value: rescued.length },
      { label: "appels perdus, aucun modèle n'a répondu", value: lost.length },
      { label: "redémarrages", value: events.filter((e) => e.kind === "restart").reduce((n, e) => n + e.n, 0) },
      { label: "nouvelles versions", value: versions.length },
    ],
    signals: [
      ...errors.map((e) => `Erreur${times(e.n)} : ${e.summary}`),
      ...[...slips].map(([model, list]) => `${model}, a lâché${times(list.length)} : un autre modèle a pris le relais.`),
      ...versions.map((v) => `Nouvelle version du ${SIDES[v.kind] ?? v.kind} : ${v.label}.`),
    ],
  };
}

const DAYS: Record<Unit, (source: Source) => Promise<Draft>> = { 1: doorman, 2: clerk, 3: janitor, 4: portraitist, 5: scout, 6: printer, 7: crier, 8: mechanic };

// ---------------------------------------------------------------- tasks and talk

/** Tasks in words, for everyone to read: those asked in or about a place not everyone sees are left out, and those of someone who left the archive. */
export async function describeTasks(db: Database, tasks: UnitTask[]): Promise<{ task: UnitTask; what: string; askedBy: string | null }[]> {
  if (tasks.length === 0) return [];
  const [names, channels] = await Promise.all([namesOf(db, tasks.flatMap((t) => [t.target.memberId, t.askedBy])), publicChannels(db)]);
  const hidden = (id: string | null | undefined) => Boolean(id) && !channels.has(id ?? "");
  return tasks.flatMap((task) => {
    const { memberId, channelId, about } = task.target;
    if (task.private || hidden(task.channelId) || hidden(channelId) || (memberId && !names.has(memberId)) || (task.askedBy && !names.has(task.askedBy))) return [];
    const what = taskWords(task.kind, { whose: memberId ? whose(names.get(memberId)) : undefined, channel: channelId ? channels.get(channelId) : null, about });
    return [{ task, what, askedBy: task.askedBy ? (names.get(task.askedBy)?.name ?? null) : null }];
  });
}

/**
 * What each of its methods changed: the numbers of the day it wrote it against today's. After a day
 * at least: sooner, it would be compared with itself.
 */
async function methodResults(db: Database, unit: UnitId, figures: UnitDay["figures"]): Promise<string[]> {
  const rows = await db
    .select({ content: unitNotes.content, before: unitNotes.before, days: sql<number>`floor(extract(epoch from now() - coalesce(${unitNotes.decidedAt}, ${unitNotes.createdAt})) / 86400)::int` })
    .from(unitNotes)
    .where(and(eq(unitNotes.unit, unit), eq(unitNotes.kind, "method"), eq(unitNotes.status, "active"), isNotNull(unitNotes.before)))
    .orderBy(asc(unitNotes.createdAt));
  return rows.flatMap(({ content, before, days }) => {
    if (days < 1) return [];
    const changes = figures.flatMap(({ label, value }) => {
      const then = before?.figures.find((f) => f.label === label)?.value;
      return then === undefined || (then === 0 && value === 0) ? [] : [`${label} ${String(then)}, puis ${String(value)}`];
    });
    return changes.length ? [`Méthode ${quote(content)}, en place depuis ${String(days)} jour${s(days)}. Le jour où elle a été écrite, puis aujourd'hui : ${changes.join(" ; ")}.`] : [];
  });
}

/** Whether a text says one of these names, whole and whatever its case or accents. Under three letters, it would match half of French. */
function namedAmong(names: readonly string[]): (text: string) => boolean {
  const known = names.map(normaliseName).filter((n) => n.length >= 3);
  return (text) => {
    const words = ` ${normaliseName(text)} `;
    return known.some((n) => words.includes(` ${n} `));
  };
}

/** Whether a text names someone who used /oublie-moi. */
export async function namesForgotten(db: Database): Promise<(text: string) => boolean> {
  const gone = await db.select({ username: members.username, displayName: members.displayName }).from(members).where(isNotNull(members.optedOutAt));
  return namedAmong(gone.flatMap((m) => [m.username, m.displayName ?? ""]));
}

const ENDED: Partial<Record<UnitTask["status"], string>> = { done: "Tâche faite", failed: "Tâche ratée", cancelled: "Tâche annulée" };

/** Whole lines only, the first ones first, up to what its memory weighs: its day never outweighs who it is. */
function fitting(signals: string[]): string[] {
  const kept: string[] = [];
  let used = 0;
  for (const line of signals) {
    if (used + line.length > UNIT_MEMORY_CHARS) break;
    used += line.length;
    kept.push(line);
  }
  const left = signals.length - kept.length;
  return left ? [...kept, `Et ${String(left)} autre${s(left)} du même genre.`] : kept;
}

/**
 * Each unit's day since then, from real rows: its numbers, then what went wrong, then what went
 * well. Nothing of a DM or a private channel but a count, and no one who left the archive.
 */
export async function unitDays(db: Database, since: Date, units: readonly UnitId[] = UNITS): Promise<UnitDay[]> {
  const source = daySource(db, since);
  const all = await endedUnitTasks(db, since);
  const ended = await describeTasks(db, all);
  // Someone who left could still be named in a reason or an error.
  const named = await namesForgotten(db);
  const result: UnitDay[] = [];
  for (const unit of UNITS.filter((u) => units.includes(u))) {
    const own = await DAYS[unit](source);
    const talks = (await source.decisions()).filter((d) => d.outcome === "unit" && d.details?.unit === unit);
    const answered = talks.filter((d) => d.details?.sent);
    const mute = talks.filter((d) => d.reason === "aucun modèle disponible").length;
    const people = [...Map.groupBy(talks.filter((d) => d.open), (d) => d.authorName ?? "quelqu'un")].map(([who, list]) => `${who}${list.length > 1 ? ` (${String(list.length)} messages)` : ""}`);
    const tasks = ended.filter((t) => t.task.unit === unit);
    const order: UnitTask["status"][] = ["failed", "cancelled", "done"];
    // The private ones count too, without a word about them.
    const count = (status: UnitTask["status"]) => all.filter((t) => t.unit === unit && t.status === status).length;
    const figures = [
      ...own.figures,
      { label: "réponses données quand on lui parle", value: answered.length },
      { label: "tâches faites", value: count("done") },
      { label: "tâches ratées", value: count("failed") },
    ];
    result.push({
      unit,
      figures,
      signals: fitting(
        [
          ...(await methodResults(db, unit, figures)),
          ...order.flatMap((status) => tasks.filter((t) => t.task.status === status)).map((t) => `${ENDED[t.task.status] ?? ""}${t.askedBy ? `, demandée par ${t.askedBy}` : ""} : ${t.what}.${t.task.result ? ` ${t.task.result}` : ""}`),
          ...own.signals,
          ...(mute ? [`${String(mute)} message${s(mute)} resté${s(mute)} sans réponse de sa part : aucun modèle disponible.`] : []),
          ...(people.length ? [`On lui a parlé : ${people.join(", ")}.`] : []),
        ].filter((line) => !named(line)),
      ),
    });
  }
  return result;
}

// ---------------------------------------------------------------- what the meeting and the units' minds need

/** The last times this person and this unit spoke, oldest first, where everyone sees it and out of `exceptChannelId`. */
export async function exchangesWithUnit(db: Database, unit: UnitId, memberId: string, options: { exceptChannelId?: string | null; limit: number }): Promise<{ at: Date; said: string; answered: string | null }[]> {
  const open = [...(await publicChannels(db)).keys()];
  const rows = await db
    .select({ at: decisions.createdAt, said: decisions.content, answered: sql<string | null>`${decisions.details} ->> 'sent'` })
    .from(decisions)
    .where(
      and(
        eq(decisions.authorId, memberId),
        eq(decisions.outcome, "unit"),
        sql`${decisions.details} ->> 'unit' = ${String(unit)}`,
        isNotNull(decisions.guildId),
        inArray(decisions.channelId, open),
        options.exceptChannelId ? ne(decisions.channelId, options.exceptChannelId) : undefined,
      ),
    )
    .orderBy(desc(decisions.createdAt))
    .limit(options.limit);
  return rows.reverse().map((r) => ({ at: r.at, said: r.said ?? "", answered: r.answered }));
}

/** Who spoke with this unit since then where everyone sees it: the ones it may keep a note about. */
export async function unitCompany(db: Database, unit: UnitId, since: Date): Promise<{ id: string; name: string }[]> {
  return db
    .selectDistinct({ id: members.id, name: nameOf })
    .from(decisions)
    .innerJoin(members, eq(members.id, decisions.authorId))
    .where(and(gte(decisions.createdAt, since), eq(decisions.outcome, "unit"), sql`${decisions.details} ->> 'unit' = ${String(unit)}`, isNotNull(decisions.guildId), inArray(decisions.channelId, [...(await publicChannels(db)).keys()]), isNull(members.optedOutAt), eq(members.isBot, false)));
}

/** Characters left in a unit's notes; a method that waits for an admin holds its place. */
export async function unitNoteRoom(db: Database, unit: UnitId): Promise<Record<UnitNoteKind, number>> {
  const rows = await db
    .select({ kind: unitNotes.kind, used: sql<number>`sum(length(${unitNotes.content}))::int` })
    .from(unitNotes)
    .where(and(eq(unitNotes.unit, unit), inArray(unitNotes.status, ["active", "proposed"])))
    .groupBy(unitNotes.kind);
  const left = (kind: UnitNoteKind) => Math.max(0, UNIT_NOTE_ROOM[kind] - (rows.find((r) => r.kind === kind)?.used ?? 0));
  return { memory: left("memory"), self: left("self"), method: left("method") };
}

/** Who left the archive while something was going on, and whether a text names one of them. */
export interface Departed {
  ids: string[];
  names: string[];
  named: (text: string) => boolean;
}

export async function departedSince(db: Database, since: Date): Promise<Departed> {
  const rows = await db.select({ id: members.id, username: members.username, displayName: members.displayName }).from(members).where(gte(members.optedOutAt, since));
  const ids = rows.map((m) => m.id);
  const names = rows.flatMap((m) => [m.username, m.displayName ?? ""]).filter((n) => n.length >= 3);
  const byName = namedAmong(names);
  return { ids, names, named: (text) => ids.some((id) => text.includes(id)) || byName(text) };
}

/** Adds what was just said after the rest, never writing the rest again: what /oublie-moi took out of it stays out. */
export async function appendTurns(db: Database, meetingId: string, turns: MeetingTurn[]): Promise<void> {
  await db.update(unitMeetings).set({ turns: sql`${unitMeetings.turns} || ${JSON.stringify(turns)}::jsonb` }).where(eq(unitMeetings.id, meetingId));
}

/** A meeting as it is saved now. */
export async function savedMeeting(db: Database, meetingId: string): Promise<{ turns: MeetingTurn[]; days: UnitDay[] } | null> {
  const [row] = await db.select({ turns: unitMeetings.turns, days: unitMeetings.days }).from(unitMeetings).where(eq(unitMeetings.id, meetingId));
  return row ?? null;
}

/**
 * Last pass over a meeting once nothing more is written: what was being written while someone left
 * the archive goes too. After it, /oublie-moi finds everything by itself.
 */
export async function forgetInMeeting(db: Database, meetingId: string, { ids, names, named }: Departed): Promise<void> {
  if (ids.length === 0) return;
  await db.transaction(async (tx) => {
    const [meeting] = await tx.select().from(unitMeetings).where(eq(unitMeetings.id, meetingId)).for("update");
    if (meeting) {
      await tx
        .update(unitMeetings)
        .set({
          turns: meeting.turns.filter((t) => !named(t.text)),
          plan: meeting.plan.filter((i) => !named(`${i.target.memberId ?? ""} ${i.target.about ?? ""} ${i.why}`)),
          days: meeting.days.map((d) => ({ ...d, signals: d.signals.filter((x) => !named(x)) })),
        })
        .where(eq(unitMeetings.id, meetingId));
    }
    const notes = (await tx.select().from(unitNotes).where(eq(unitNotes.meetingId, meetingId))).filter((n) => named(`${n.memberId ?? ""} ${n.content} ${n.reason ?? ""}`));
    for (const { id } of notes) {
      await tx.delete(unitNotes).where(eq(unitNotes.id, id));
      await tx.delete(botEvents).where(and(eq(botEvents.kind, "unit_note"), sql`${botEvents.data} ->> 'noteId' = ${id}`));
    }
    const tasks = (await tx.select().from(unitTasks).where(eq(unitTasks.meetingId, meetingId))).filter((t) => named(`${t.target.memberId ?? ""} ${t.target.about ?? ""} ${t.why ?? ""}`));
    if (tasks.length > 0) await tx.delete(unitTasks).where(inArray(unitTasks.id, tasks.map((t) => t.id)));
    // What the models read and answered, whole.
    const like = (n: string) => `%${n.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const texts = [...ids, ...names].flatMap((n) => [ilike(sql`${aiExchanges.request}::text`, like(n)), ilike(sql`${aiExchanges.steps}::text`, like(n))]);
    await tx.delete(aiExchanges).where(and(inArray(aiExchanges.usageId, tx.select({ id: aiUsage.id }).from(aiUsage).where(eq(aiUsage.runId, meetingId))), or(...texts)));
  });
}

/**
 * How it has been changing: when it last wrote or dropped a self or a method note itself, and since
 * when it could have (its first note, or the first meeting).
 */
export async function unitPace(db: Database, unit: UnitId): Promise<{ self: Date | null; method: Date | null; first: Date | null }> {
  // An admin taking a note away isn't its own change.
  const rows = await db
    .select({ kind: unitNotes.kind, createdAt: unitNotes.createdAt, endedAt: unitNotes.endedAt, decidedBy: unitNotes.decidedBy })
    .from(unitNotes)
    .where(eq(unitNotes.unit, unit));
  const [meeting] = await db.select({ at: unitMeetings.startedAt }).from(unitMeetings).orderBy(asc(unitMeetings.startedAt)).limit(1);
  const times = (list: (Date | null | undefined)[]) => list.flatMap((d) => (d ? [d.getTime()] : []));
  const last = (kind: UnitNoteKind) => {
    const all = times(rows.filter((r) => r.kind === kind).flatMap((r) => [r.createdAt, r.decidedBy ? null : r.endedAt]));
    return all.length ? new Date(Math.max(...all)) : null;
  };
  const firsts = times([...rows.map((r) => r.createdAt), meeting?.at]);
  return { self: last("self"), method: last("method"), first: firsts.length ? new Date(Math.min(...firsts)) : null };
}

/** When the last evening meeting started, whatever became of it. */
export async function lastEveningMeetingAt(db: Database): Promise<Date | null> {
  const [row] = await db.select({ at: unitMeetings.startedAt }).from(unitMeetings).where(isNull(unitMeetings.calledBy)).orderBy(desc(unitMeetings.startedAt)).limit(1);
  return row?.at ?? null;
}

/** Channels with messages the analysis hasn't read, the fullest first. */
export async function unreadChannels(db: Database): Promise<{ channelId: string; count: number }[]> {
  return db
    .select({ channelId: messages.channelId, count: sql<number>`count(*)::int` })
    .from(messages)
    .where(and(isNull(messages.analysedAt), isNotNull(messages.guildId)))
    .groupBy(messages.channelId)
    .orderBy(sql`count(*) desc`);
}

/** Every name a human member goes by, those who left included: none of them is ever searched on the web. */
export async function everyMemberName(db: Database): Promise<string[]> {
  const rows = await db.select({ username: members.username, displayName: members.displayName, history: members.nameHistory }).from(members).where(and(eq(members.isBot, false), eq(members.isServer, false)));
  return [...new Set(rows.flatMap((m) => [m.username, m.displayName ?? "", ...m.history.map((h) => h.name)]).filter(Boolean))];
}
