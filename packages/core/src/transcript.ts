import { neutraliseForgedPrefixes, truncate } from "./content.ts";
import { resolveMentions } from "./directory.ts";
import type { MessageReactions } from "./domain.ts";

export interface TranscriptMessage {
  id: string;
  authorId: string;
  authorName: string;
  authorIsBot: boolean;
  isSelf: boolean;
  content: string;
  replyToId: string | null;
  /** Author of the replied-to message, when known. */
  replyToAuthorName?: string | null;
  replyToIsSelf?: boolean;
  reactions?: MessageReactions;
  /** What its images show, as ARCHIVE-9 understood them. */
  images?: string[];
  files?: TranscriptFile[];
  createdAt: Date;
}

/** A file posted with a message (text, code, PDF…). */
export interface TranscriptFile {
  /** The attachment ID. */
  id: string;
  name: string;
  /** What ARCHIVE-9 understood of it, or its whole text in « » when it is short. */
  summary: string | null;
  /** Why it wasn't read. Both null: not read yet. */
  problem: string | null;
  /** Its text, given for the message being answered. */
  text?: string;
}

const FILE_SUMMARY_MAX = 600;

function fileNote(file: TranscriptFile, textMax: number): string {
  const flat = (s: string) => neutraliseForgedPrefixes(s.replace(/\s*\n\s*/g, " ⏎ "));
  const name = `fichier « ${truncate(flat(file.name), 120)} »`;
  const about = file.summary ? `${name} : ${truncate(flat(file.summary), FILE_SUMMARY_MAX)}` : file.problem ? `${name}, pas lu : ${flat(file.problem)}` : `${name}, pas encore lu`;
  return file.text ? ` [${about} ⏎ texte : ${cut(flat(file.text), textMax)}]` : ` [${about}]`;
}

export interface TranscriptOptions {
  /** Other messages are cut past this length; the ones being judged or answered are not. */
  maxContentLength?: number;
  /** Cut for the messages being judged or answered, 4000 by default: they are read whole. */
  targetMaxContentLength?: number;
  targetId?: string;
  /** Several messages judged at once, marked « ◀ cible 1 », « ◀ cible 2 »… */
  targetIds?: readonly string[];
  /** Other messages addressed to ARCHIVE-9 that still wait for their answer. */
  waitingIds?: readonly string[];
  /** Times are shown in this zone. Defaults to UTC. */
  timeZone?: string;
  /** How ARCHIVE-9's own lines are labelled. */
  selfLabel?: string;
  /** Member names by ID, to show `<@123…>` tags as `@Name`. */
  names?: ReadonlyMap<string, string>;
  /** Lines added under a message, by its ID: what became of the fragments drawn from it. */
  notes?: ReadonlyMap<string, readonly string[]>;
}

const clocks = new Map<string, Intl.DateTimeFormat>();

/** Cuts a long message and says so, so the model knows the hole is ours, not the author's. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}… [+${String(text.length - max)} caractères non montrés ici]`;
}

function time(date: Date, timeZone: string): string {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    clocks.set(timeZone, clock);
  }
  return clock.format(date);
}

function formatReactions(reactions: MessageReactions | undefined): string {
  const entries = Object.entries(reactions ?? {}).filter(([, count]) => count > 0);
  return entries.length ? ` [${entries.map(([emoji, count]) => `${emoji}×${String(count)}`).join(" ")}]` : "";
}

/**
 * Renders messages as `[Name (ID 123)] : text` lines, oldest first. The prefix is added
 * here and any copy of it inside a message is neutralised, so the ID is always trustworthy.
 */
export function formatTranscript(messages: readonly TranscriptMessage[], options: TranscriptOptions = {}): string {
  const max = options.maxContentLength ?? 400;
  const targetMax = Math.max(max, options.targetMaxContentLength ?? 4000);
  const timeZone = options.timeZone ?? "UTC";
  const selfLabel = options.selfLabel ?? "ARCHIVE-9 (toi)";
  return [...messages]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((m) => {
      const who = m.isSelf ? selfLabel : `${m.authorName}${m.authorIsBot ? " [bot]" : ""}`;
      const reply = !m.replyToId
        ? ""
        : m.replyToIsSelf
          ? " ↪ à toi"
          : ` ↪ à ${m.replyToAuthorName ?? "un message plus ancien"}`;
      const n = options.targetIds?.indexOf(m.id) ?? -1;
      const target =
        m.id === options.targetId ? "  ◀ message cible" : n >= 0 ? `  ◀ cible ${String(n + 1)}` : options.waitingIds?.includes(m.id) ? "  ◀ t'attend aussi" : "";
      const text = options.names ? resolveMentions(m.content, options.names) : m.content;
      const body = cut(neutraliseForgedPrefixes(text.replace(/\s*\n\s*/g, " ⏎ ")), target ? targetMax : max);
      const images = (m.images ?? []).map((d) => ` [image : ${truncate(neutraliseForgedPrefixes(d.replace(/\s*\n\s*/g, " ")), 400)}]`).join("");
      const files = (m.files ?? []).map((f) => fileNote(f, targetMax)).join("");
      const notes = (options.notes?.get(m.id) ?? []).map((n) => `\n    ↳ fragment ${neutraliseForgedPrefixes(n.replace(/\s*\n\s*/g, " "))}`).join("");
      return `${time(m.createdAt, timeZone)} #${m.id}${reply} [${who} (ID ${m.authorId})] : ${body}${images}${files}${formatReactions(m.reactions)}${target}${notes}`;
    })
    .join("\n");
}
