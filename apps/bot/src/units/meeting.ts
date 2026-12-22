import { chairTurn, meetingPlan, meetingTurn, planLine, unitReflect, type AiRuntime, type PlanChoice, type PlanItem, type UsageRecord } from "@archive-9/ai";
import { doneSinceHour, localDayAndHour, taskWords, UNIT_NAMES, unitDetail, type MeetingPlanItem, type MeetingTurn, type UnitDay, type UnitId, type UnitNoteKind, type UnitTaskTarget } from "@archive-9/core";
import {
  activeUnitNotes,
  appendTurns,
  budgetSpent,
  closeStaleMeetings,
  departedSince,
  dossierOwners,
  dropUnitNote,
  everyMemberName,
  forgetInMeeting,
  lastEveningMeetingAt,
  openMeeting,
  proposedUnitNotes,
  readBotStateKey,
  recordAiUsage,
  recordEvent,
  savedMeeting,
  saveMeeting,
  staleSummaries,
  tidyQueue,
  unitCompany,
  unitDays,
  unitNoteRoom,
  unitPace,
  unreadChannels,
  writeBotState,
  writeUnitNote,
  type Database,
  type Departed,
  type UnitTask,
  type UnitTaskInput,
} from "@archive-9/db";
import type { Client } from "discord.js";
import type { AtWork } from "../at-work.ts";
import type { Logger } from "../logger.ts";
import type { SettingsStore } from "../settings.ts";
import { memberNamesIn } from "../web.ts";
import type { UnitAccounts } from "./accounts.ts";
import { DAY_MS, dayLines, mindOf } from "./minds.ts";

/** Its day, a reaction, an answer to what came back: with that the talk always ends, wherever the chief takes it. */
export const TURNS_PER_UNIT = 3;
const TEAM: readonly Member[] = [1, 2, 3, 4, 5, 6, 7, 8];

export interface MeetingsDeps {
  db: Database;
  ai: AiRuntime;
  log: Logger;
  settings: SettingsStore;
  /** Their profile on Discord follows what they wrote; nobody needs to be connected to meet. */
  accounts: Pick<UnitAccounts, "line" | "setBio" | "setLine">;
  /** To know the category of a channel, listened to as a whole or not. */
  discord: Client;
  selfId: string;
  guildId: string;
  timezone: string;
  version: string;
  /** Puts a line of the plan in the units' queue; null when the same one already waits there. */
  plan: (input: UnitTaskInput) => Promise<UnitTask | null>;
  atWork?: AtWork;
}

type Member = Exclude<UnitId, 9>;

/** A meeting under way. */
interface Live {
  id: string;
  /** Taken before the days were read: who leaves the archive from here on must go from what is held here. */
  since: Date;
  /** The evening's own, or one an admin called. */
  evening: boolean;
  days: UnitDay[];
  turns: MeetingTurn[];
  /** Said, but the database didn't answer: they go with the next one. */
  unsaved: MeetingTurn[];
  /** How many times each one spoke. */
  spoke: Map<Member, number>;
  /** Its model failed: it won't be asked again. */
  silent: Set<Member>;
  /** Who answers next, and what it was asked. */
  next: { unit: Member; asked: string | null } | null;
  chairDown: boolean;
}

/** Who is about to speak, for the site: null once the talk is over. */
export const MEETING_KEY = "meeting";
export interface MeetingState {
  id: string;
  next: UnitId | null;
}

export type HeldMeeting = { ok: true; meetingId: string } | { ok: false; reason: string };

const label = (unit: UnitId) => `ARCHIVE-${String(unit)}, ${UNIT_NAMES[unit]}`;
const plural = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n > 1 ? many : one}`;
const NO_PLAN = "Pas de plan particulier pour demain : chacun reprend son travail habituel.";

/** The instant the clock of this time zone shows `time` on `day` (`2026-12-23`). */
export function localTime(day: string, time: string, timezone: string): Date {
  const wanted = new Date(`${day}T${time}:00Z`).getTime();
  let at = wanted;
  // Twice: the first guess may fall on the other side of a clock change.
  for (let i = 0; i < 2; i++) {
    const shown = new Date(at).toLocaleString("sv-SE", { timeZone: timezone }).replace(" ", "T");
    at += wanted - new Date(`${shown}Z`).getTime();
  }
  return new Date(at);
}

/** « now » or HH:MM tomorrow, as a date. An evening meeting that runs past midnight still means the coming day. */
export function planDate(at: string, now: Date, timezone: string, eveningHour: number | null): Date {
  if (at === "now") return now;
  const today = localDayAndHour(now, timezone);
  const day = new Date(`${today.day}T00:00:00Z`);
  if (eveningHour === null || today.hour >= eveningHour) day.setUTCDate(day.getUTCDate() + 1);
  return localTime(day.toISOString().slice(0, 10), at, timezone);
}

/** Days on the calendar between two dates: from one evening to the next it is 1, a few minutes early or not. */
export function daysBetween(from: Date, to: Date, timezone: string): number {
  const day = (d: Date) => Date.parse(`${localDayAndHour(d, timezone).day}T00:00:00Z`);
  return Math.max(0, Math.round((day(to) - day(from)) / DAY_MS));
}

/**
 * The team's meetings, held here and read live on the site: ARCHIVE-9 gives the word, each unit speaks
 * from its own day, colleagues answer each other. Then the plan for tomorrow, and each one alone
 * decides what it keeps. Nothing of it goes to Discord, where the eight keep answering meanwhile.
 */
export class Meetings {
  private readonly deps: MeetingsDeps;
  private readonly ready: Promise<void>;
  /** Taken before anything else, so two calls never open two meetings. */
  private busy = false;
  private ending: Promise<void> = Promise.resolve();

  constructor(deps: MeetingsDeps) {
    this.deps = deps;
    // What a restart cut short is over, and nobody is about to speak there.
    this.ready = closeStaleMeetings(deps.db).then(
      async (n) => {
        if (n === 0) return;
        deps.log.info({ meetings: n }, "meetings cut by a restart closed");
        const left = await readBotStateKey<MeetingState>(deps.db, MEETING_KEY).catch(() => null);
        if (left) await this.announce(left.id, null);
      },
      (err: unknown) => {
        deps.log.warn({ err }, "stale meetings not closed");
      },
    );
  }

  /** Once the current meeting is over, notes included. */
  idle(): Promise<void> {
    return this.ending;
  }

  /** Opens a meeting, for an admin or for the evening (null). Answers once it is open; the talk goes on alone. */
  async hold(calledBy: string | null): Promise<HeldMeeting> {
    if (this.busy) return { ok: false, reason: "l'équipe est déjà en réunion" };
    this.busy = true;
    try {
      await this.ready;
      const reason = await this.refusal(calledBy);
      const since = new Date();
      const days = reason ? [] : await unitDays(this.deps.db, new Date(Date.now() - DAY_MS));
      const problem = reason ?? (days.some((d) => dayLines(d).length > 0) ? null : "personne n'a rien à raconter aujourd'hui");
      if (problem) {
        this.busy = false;
        return { ok: false, reason: problem };
      }
      // None is live: one whose end couldn't be saved would stay « en direct » until a restart.
      await closeStaleMeetings(this.deps.db);
      const { id } = await openMeeting(this.deps.db, { calledBy, days });
      this.deps.log.info({ meetingId: id, evening: calledBy === null }, "meeting opened");
      const live: Live = { id, since, evening: calledBy === null, days, turns: [], unsaved: [], spoke: new Map(), silent: new Set(), next: null, chairDown: false };
      this.seat(true);
      this.ending = this.run(live)
        .catch(async (err: unknown) => {
          this.deps.log.error({ err, meetingId: id }, "meeting failed");
          await this.announce(id, null);
          await saveMeeting(this.deps.db, id, { status: "stopped" });
        })
        .catch(() => undefined)
        .then(async () => {
          await forgetInMeeting(this.deps.db, id, await departedSince(this.deps.db, since));
        })
        .catch((err: unknown) => {
          this.deps.log.error({ err, meetingId: id }, "meeting not cleared of who left");
        })
        .finally(() => {
          this.seat(false);
          this.busy = false;
        });
      return { ok: true, meetingId: id };
    } catch (err) {
      this.busy = false;
      this.deps.log.error({ err }, "meeting not opened");
      return { ok: false, reason: "la réunion n'a pas pu s'ouvrir, le détail est dans le Journal" };
    }
  }

  private async refusal(calledBy: string | null): Promise<string | null> {
    const { db, settings, timezone } = this.deps;
    if (settings.value.paused) return "tout est en pause";
    if (calledBy === null && doneSinceHour(new Date(), await lastEveningMeetingAt(db), timezone, settings.value.reflectionHours.evening)) return "la réunion du soir a déjà eu lieu";
    return null;
  }

  // ---------------------------------------------------------------- who may speak

  private able(live: Live): Member[] {
    return TEAM.filter((unit) => !live.silent.has(unit) && (live.spoke.get(unit) ?? 0) < TURNS_PER_UNIT);
  }

  /** Something happened in their day, and they haven't said a word yet. */
  private due(live: Live): Member[] {
    return this.able(live).filter((unit) => !live.spoke.has(unit) && live.days.some((d) => d.unit === unit && dayLines(d).length > 0));
  }

  // ---------------------------------------------------------------- the talk

  private async run(live: Live): Promise<void> {
    const { log, settings } = this.deps;
    // Asked again each time: it can change during any call.
    const paused = () => settings.value.paused;
    while (!paused()) {
      const next: Live["next"] = live.next ?? (await this.chair(live));
      live.next = null;
      if (!next) break;
      // Paused while the chief spoke: nobody answers.
      if (!paused()) await this.turn(live, next.unit, next.asked);
    }
    const spoke = [...live.spoke.keys()];
    if (paused()) return this.finish(live, "stopped", []);
    if (spoke.length === 0) {
      await this.add(live, 9, "Personne n'a pu parler, aucun modèle ne répond. On remet ça à la prochaine fois.");
      return this.finish(live, "stopped", []);
    }
    await this.finish(live, "done", await this.plan(live));
    for (const unit of spoke) {
      if (paused()) return;
      // One that fails keeps what it had; the others still get their turn.
      await this.reflect(live, unit).catch((err: unknown) => {
        log.warn({ err, unit, meetingId: live.id }, "unit kept nothing of the meeting");
      });
    }
  }

  /** ARCHIVE-9 opens or reacts and gives the word, or closes: null then. */
  private async chair(live: Live): Promise<Live["next"]> {
    const due = this.due(live);
    const able = this.able(live);
    const opening = live.turns.length === 0 && live.spoke.size + live.silent.size === 0;
    // As long as someone can speak, the chief decides: press, put two face to face, or close.
    const mustClose = able.length === 0;
    if (!live.chairDown) {
      await this.announce(live.id, 9);
      try {
        await this.forget(live);
        const outcome = await chairTurn(
          this.deps.ai,
          { now: new Date(), timezone: this.deps.timezone, days: live.days, transcript: this.transcript(live), spoken: able.filter((u) => live.spoke.has(u)), left: able.filter((u) => !live.spoke.has(u)), mustClose, opening },
          { freeOnly: await this.capSpent() },
        );
        await this.saveUsage(live.id, outcome.usage, 9);
        if (outcome.ok) {
          const { say } = outcome;
          const chosen = mustClose || outcome.close ? undefined : able.find((u) => u === outcome.next);
          // Closing before everyone who had something spoke: not yet.
          if (!chosen && due[0]) return { unit: due[0], asked: null };
          if (say) await this.add(live, 9, say);
          return chosen ? { unit: chosen, asked: say ? `${label(9)} : ${say}` : null } : null;
        }
      } catch (err) {
        this.deps.log.warn({ err, meetingId: live.id }, "chief's turn failed");
      }
      live.chairDown = true;
    }
    // Without its chief, the talk goes on in order, between two lines of the code's.
    if (opening && due[0]) {
      const say = `On fait le point sur la journée. ${label(due[0])}, tu commences.`;
      await this.add(live, 9, say);
      return { unit: due[0], asked: `${label(9)} : ${say}` };
    }
    if (due[0]) return { unit: due[0], asked: null };
    if (live.spoke.size > 0) await this.add(live, 9, "On s'arrête là pour cette fois, chacun a dit ce qu'il avait à dire.");
    return null;
  }

  /** One unit speaks, and whoever it asks something answers next. */
  private async turn(live: Live, unit: Member, asked: string | null): Promise<void> {
    const { db, ai, log, accounts, timezone } = this.deps;
    await this.announce(live.id, unit);
    try {
      const mind = await mindOf({ db, timezone, accounts }, unit);
      const gone = await this.forget(live);
      const outcome = await meetingTurn(
        ai,
        { unit, mind, day: live.days.find((d) => d.unit === unit) ?? null, now: new Date(), timezone, transcript: this.transcript(live), asked: asked && gone.named(asked) ? null : asked, canAsk: this.able(live).filter((u) => u !== unit) },
        { freeOnly: await this.capSpent() },
      );
      await this.saveUsage(live.id, outcome.usage, unit);
      if (!outcome.ok) {
        live.silent.add(unit);
        return;
      }
      live.spoke.set(unit, (live.spoke.get(unit) ?? 0) + 1);
      await this.add(live, unit, outcome.say);
      const to = this.able(live).find((u) => u === outcome.to);
      if (to) live.next = { unit: to, asked: `${label(unit)} : ${outcome.say}` };
    } catch (err) {
      log.warn({ err, unit, meetingId: live.id }, "unit skipped in the meeting");
      live.silent.add(unit);
    }
  }

  // ---------------------------------------------------------------- the plan

  /** What can really be done tomorrow: the model picks among these, and never writes an ID. */
  private async choices(): Promise<(PlanChoice & { target: UnitTaskTarget })[]> {
    const { db, settings, selfId, discord, guildId } = this.deps;
    const [unread, tidy, stale] = await Promise.all([unreadChannels(db), tidyQueue(db, 0, selfId), staleSummaries(db)]);
    const owners = await dossierOwners(db, [...new Set([...tidy.changed, ...stale])]);
    const categoryOf = (id: string) => discord.guilds.cache.get(guildId)?.channels.cache.get(id)?.parentId ?? null;
    // The plan is told in front of everyone: private channels are left to the normal passes.
    const open = new Map(settings.value.channelDirectory.filter((c) => c.isPublic).map((c) => [c.id, c.name]));
    return [
      ...unread.flatMap(({ channelId, count }) => {
        const channel = open.get(channelId);
        return channel && settings.isListened(channelId, categoryOf(channelId)) ? [{ id: `read:${channelId}`, unit: 2 as const, kind: "read_channel" as const, label: `${taskWords("read_channel", { channel })}, ${plural(count, "message")} à lire`, target: { channelId } }] : [];
      }),
      ...tidy.changed.flatMap((memberId) => (owners.has(memberId) ? [{ id: `tidy:${memberId}`, unit: 3 as const, kind: "tidy_dossier" as const, label: taskWords("tidy_dossier", { whose: owners.get(memberId) }), target: { memberId } }] : [])),
      ...stale.flatMap((memberId) => (owners.has(memberId) ? [{ id: `report:${memberId}`, unit: 4 as const, kind: "rewrite_report" as const, label: taskWords("rewrite_report", { whose: owners.get(memberId) }), target: { memberId } }] : [])),
      { id: "health", unit: 8 as const, kind: "health_check" as const, label: taskWords("health_check", {}), target: {} },
    ];
  }

  private async plan(live: Live): Promise<MeetingPlanItem[]> {
    const { db, ai, log, timezone, settings } = this.deps;
    const plan: MeetingPlanItem[] = [];
    await this.announce(live.id, 9);
    try {
      const choices = await this.choices();
      await this.forget(live);
      const outcome = await meetingPlan(ai, { now: new Date(), timezone, transcript: this.transcript(live), days: live.days, choices }, { freeOnly: await this.capSpent() });
      await this.saveUsage(live.id, outcome.usage, 9);
      if (!outcome.ok) {
        await this.add(live, 9, NO_PLAN);
        return [];
      }
      const names = await everyMemberName(db);
      const gone = await this.forget(live);
      const now = new Date();
      const kept: PlanItem[] = [];
      let refusedSearch = false;
      for (const item of outcome.items) {
        const choice = choices.find((c) => c.id === item.choiceId);
        // Same rule as its web tool: a member's name never leaves for a search engine.
        if (!choice && item.kind === "web_search" && memberNamesIn(item.about ?? "", names).length > 0) {
          refusedSearch = true;
          continue;
        }
        if (!choice && !item.about) continue;
        const target = choice?.target ?? { about: item.about ?? "" };
        if (gone.named(`${target.memberId ?? ""} ${target.about ?? ""} ${item.why}`)) continue;
        const dueAt = planDate(item.at, now, timezone, live.evening ? settings.value.reflectionHours.evening : null);
        try {
          const task = await this.deps.plan({ unit: item.unit, kind: item.kind, target, origin: "meeting", why: item.why, meetingId: live.id, dueAt });
          // Already waiting there: nothing new to announce, nor to follow here.
          if (!task) continue;
          plan.push({ unit: item.unit, kind: item.kind, target, why: item.why, dueAt: dueAt.toISOString(), taskId: task.id });
          kept.push(item);
        } catch (err) {
          log.warn({ err, meetingId: live.id, kind: item.kind }, "planned task not saved");
        }
      }
      // What it announces is what was really kept.
      await this.add(live, 9, kept.length === outcome.items.length ? outcome.say : kept.length ? planLine(kept, choices) : NO_PLAN);
      if (refusedSearch) await this.add(live, 5, "La recherche sur quelqu'un du serveur, je ne la fais pas : on ne cherche jamais un membre sur le web.");
    } catch (err) {
      log.warn({ err, meetingId: live.id }, "meeting plan cut short");
    }
    return plan;
  }

  // ---------------------------------------------------------------- after the talk

  /** Alone, a unit decides what it keeps: its notes, its bio, the line under its name. */
  private async reflect(live: Live, unit: Member): Promise<void> {
    const { db, ai, log, accounts, timezone } = this.deps;
    const now = new Date();
    const readable = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: timezone, day: "2-digit", month: "2-digit" });
    await this.forget(live);
    const day = live.days.find((d) => d.unit === unit) ?? null;
    const [mind, notes, room, people, pace, pending] = await Promise.all([
      mindOf({ db, timezone, accounts }, unit),
      activeUnitNotes(db, unit),
      unitNoteRoom(db, unit),
      unitCompany(db, unit, new Date(now.getTime() - DAY_MS)),
      unitPace(db, unit),
      proposedUnitNotes(db, unit),
    ]);
    const still = pace.self ?? pace.first;
    const outcome = await unitReflect(
      ai,
      {
        unit,
        mind,
        day,
        now,
        timezone,
        transcript: this.transcript(live),
        notes: notes.map((n) => ({ id: n.id, kind: n.kind, content: n.content, since: readable(n.createdAt) })),
        room,
        people,
        pending: pending.map((n) => ({ content: n.content, since: readable(n.createdAt) })),
        selfStill: still ? daysBetween(still, now, timezone) : 0,
      },
      { freeOnly: await this.capSpent() },
    );
    await this.saveUsage(live.id, outcome.usage, unit);
    if (!outcome.ok) return;
    // The model's answer holds one self and one method change at most; a second meeting the same day adds none.
    const settled = new Set<UnitNoteKind>((["self", "method"] as const).filter((kind) => pace[kind] && daysBetween(pace[kind], now, timezone) === 0));
    const kindOf = new Map(notes.map((n) => [n.id, n.kind]));
    const kept = outcome.notes.filter((n) => !settled.has(n.kind));
    // First, so what comes after them fits.
    for (const id of outcome.drop) if (!settled.has(kindOf.get(id) ?? "memory")) await dropUnitNote(db, unit, id);
    // Someone may have asked to be forgotten since the meeting started.
    const gone = await departedSince(db, live.since);
    for (const note of kept) {
      if (gone.named(`${note.memberId ?? ""} ${note.content} ${note.reason}`)) continue;
      // Its numbers are what the next days are compared with; its sentences could name someone long after they left.
      const written = await writeUnitNote(db, { unit, ...note, meetingId: live.id, before: note.kind === "method" && day ? { ...day, signals: [] } : null });
      if (!written.ok) log.info({ unit, kind: note.kind, reason: written.reason }, "unit note refused");
    }
    if (!gone.named(outcome.bio)) await accounts.setBio(unit, outcome.bio);
    if (!gone.named(outcome.status)) await accounts.setLine(unit, outcome.status);
  }

  private async finish(live: Live, status: "done" | "stopped", plan: MeetingPlanItem[]): Promise<void> {
    const { db, log } = this.deps;
    await this.announce(live.id, null);
    await this.forget(live, plan);
    await this.saveTurns(live);
    await saveMeeting(db, live.id, { status, plan });
    const turns = live.turns.length;
    await recordEvent(db, {
      kind: "unit_meeting",
      summary: `Réunion de l'équipe${status === "stopped" ? " arrêtée" : ""} : ${plural(turns, "prise de parole", "prises de parole")}, ${plan.length ? plural(plan.length, "tâche prévue", "tâches prévues") : "aucune tâche prévue"}`,
      data: { meetingId: live.id, turns, plan: plan.length, status },
    }).catch((err: unknown) => {
      // It took place all the same.
      log.warn({ err, meetingId: live.id }, "meeting not told in the journal");
    });
    log.info({ meetingId: live.id, status, turns, plan: plan.length }, "meeting over");
  }

  // ---------------------------------------------------------------- words and records

  private transcript(live: Live): string {
    return live.turns.map((t) => `${label(t.unit)} : ${t.text}`).join("\n");
  }

  /** Saved at once: the site shows it live. */
  private async add(live: Live, unit: UnitId, text: string): Promise<void> {
    try {
      if ((await this.forget(live)).named(text)) return;
      const turn = { unit, text, at: new Date().toISOString() };
      live.turns.push(turn);
      live.unsaved.push(turn);
      await this.saveTurns(live);
    } catch (err) {
      this.deps.log.warn({ err, meetingId: live.id }, "meeting turn not saved");
    }
  }

  private async saveTurns(live: Live): Promise<void> {
    if (live.unsaved.length === 0) return;
    await appendTurns(this.deps.db, live.id, live.unsaved);
    live.unsaved = [];
  }

  /** Someone used /oublie-moi since it opened: what is held here is read again without them. Before each prompt and each save. */
  private async forget(live: Live, plan: MeetingPlanItem[] = []): Promise<Departed> {
    const gone = await departedSince(this.deps.db, live.since);
    if (gone.ids.length === 0) return gone;
    const saved = await savedMeeting(this.deps.db, live.id);
    live.unsaved = live.unsaved.filter((t) => !gone.named(t.text));
    live.turns = [...(saved?.turns ?? []).filter((t) => !gone.named(t.text)), ...live.unsaved];
    live.days = (saved?.days ?? []).map((d) => ({ ...d, signals: d.signals.filter((x) => !gone.named(x)) }));
    const kept = plan.filter((i) => !gone.named(`${i.target.memberId ?? ""} ${i.target.about ?? ""} ${i.why}`));
    plan.splice(0, plan.length, ...kept);
    return gone;
  }

  /** Said before each model call: the site shows who is about to speak. */
  private async announce(id: string, next: UnitId | null): Promise<void> {
    await writeBotState(this.deps.db, MEETING_KEY, { id, next } satisfies MeetingState).catch((err: unknown) => {
      this.deps.log.warn({ err, meetingId: id }, "next speaker not published");
    });
  }

  /** « en réunion », under everyone's name. */
  private seat(on: boolean): void {
    for (const unit of TEAM) this.deps.atWork?.mark(unit, `meeting:${String(unit)}`, on, { kind: "meeting" });
  }

  private capSpent(): Promise<boolean> {
    return budgetSpent(this.deps.db, "reply", this.deps.settings.budgets().reply);
  }

  private async saveUsage(runId: string, usage: UsageRecord[], unit: UnitId): Promise<void> {
    await recordAiUsage(this.deps.db, usage.map((u) => ({ ...u, runId, detail: unitDetail(unit, "réunion"), version: this.deps.version }))).catch((err: unknown) => {
      this.deps.log.warn({ err }, "could not record meeting usage");
    });
  }
}
