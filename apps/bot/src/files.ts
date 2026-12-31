import { randomUUID } from "node:crypto";
import { Worker } from "node:worker_threads";
import { PRIVATE_DM_MARK } from "@archive-9/core";
import { readFileText } from "@archive-9/ai";
import { recordAiUsage, saveImageDescription, type PendingImage } from "@archive-9/db";
import type { VisionDeps } from "./vision.ts";

export const TEXT_MAX_BYTES = 200 * 1024;
export const PDF_MAX_BYTES = 5 * 1024 * 1024;
const PDF_MAX_PAGES = 50;
const PDF_TIMEOUT_MS = 20_000;
/** What the summary model gets of a long file: its start. */
const READ_CHARS = 30_000;

export type FileFormat = "text" | "pdf" | "audio" | "video" | "other";

const TEXT_EXTENSIONS = new Set(
  (
    "txt md markdown rst csv tsv json jsonl ndjson yaml yml toml ini cfg conf properties log xml html htm css scss sass less " +
    "js mjs cjs jsx ts mts cts tsx vue svelte py rb php java kt kts swift c h cpp cc hpp cs go rs lua dart scala r jl ex exs erl hs " +
    "sh bash zsh fish ps1 bat cmd sql graphql gql proto tex srt vtt ass diff patch gitignore dockerfile makefile"
  ).split(" "),
);
const TEXT_TYPES = new Set(["application/json", "application/xml", "application/javascript", "application/x-yaml", "application/yaml", "application/toml", "application/x-sh", "application/sql"]);
const AUDIO_EXTENSIONS = new Set("mp3 ogg oga opus wav flac m4a aac wma".split(" "));
const VIDEO_EXTENSIONS = new Set("mp4 mov webm mkv avi m4v wmv".split(" "));

/** What kind of file this is, from its name first: Discord labels a `.ts` file as video. */
export function fileFormat(name: string | null, contentType: string | null): FileFormat {
  const lower = (name ?? "").toLowerCase();
  const ext = lower.includes(".") ? (lower.split(".").pop() ?? "") : lower;
  const type = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (ext === "pdf" || type === "application/pdf") return "pdf";
  if (TEXT_EXTENSIONS.has(ext)) return "text";
  if (AUDIO_EXTENSIONS.has(ext) || type.startsWith("audio/")) return "audio";
  if (VIDEO_EXTENSIONS.has(ext) || type.startsWith("video/")) return "video";
  if (type.startsWith("text/") || TEXT_TYPES.has(type)) return "text";
  return "other";
}

function weight(bytes: number): string {
  return bytes < 1024 * 1024 ? `${String(Math.ceil(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}

/** Why a file won't be read, known before downloading it, or null when it can be. */
export function unreadable(format: FileFormat, bytes: number): string | null {
  if (format === "audio") return "audio";
  if (format === "video") return "vidéo";
  if (format === "other") return "format non lu";
  const max = format === "pdf" ? PDF_MAX_BYTES : TEXT_MAX_BYTES;
  return bytes > max ? `trop lourd (${weight(bytes)}, ${weight(max)} au plus)` : null;
}

/** Text in UTF-8, UTF-16 with its mark, or the old Windows encoding (CSV exports). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const text = new TextDecoder("utf-8").decode(bytes);
  if (text.includes("\0")) throw new Error("fichier binaire");
  const broken = text.split("�").length - 1;
  return broken > text.length / 100 ? new TextDecoder("windows-1252").decode(bytes) : text;
}

export interface LoadedFile {
  format: "text" | "pdf";
  /** The text, or its start when the file is long. */
  text: string;
  totalChars: number;
  pages?: number;
  pagesRead?: number;
}

const PDF_PROBLEMS: Record<string, string> = { PasswordException: "PDF protégé par un mot de passe" };

/** Reads a PDF's text in a worker thread, with its own memory cap and a time limit. */
export function pdfText(bytes: Uint8Array): Promise<{ text: string; totalChars: number; pages: number; pagesRead: number }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./pdf-worker.ts", import.meta.url), {
      workerData: { bytes, maxPages: PDF_MAX_PAGES, maxChars: READ_CHARS },
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const done = (fn: () => void) => {
      clearTimeout(timer);
      void worker.terminate();
      fn();
    };
    const timer = setTimeout(() => {
      done(() => {
        reject(new Error("PDF trop long à lire"));
      });
    }, PDF_TIMEOUT_MS);
    worker.once("message", (message: { ok: true; text: string; totalChars: number; pages: number; pagesRead: number } | { ok: false; name: string }) => {
      done(() => {
        if (message.ok) resolve(message);
        else reject(new Error(PDF_PROBLEMS[message.name] ?? "PDF illisible"));
      });
    });
    worker.once("error", () => {
      done(() => {
        reject(new Error("PDF illisible"));
      });
    });
    worker.once("exit", () => {
      done(() => {
        reject(new Error("PDF illisible"));
      });
    });
  });
}

/** Downloads a text or PDF file and gets its text. Throws with a short reason. */
export async function loadFile(url: string, name: string | null): Promise<LoadedFile> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`téléchargement impossible (${String(response.status)})`);
  const format = fileFormat(name, response.headers.get("content-type"));
  const declared = Number(response.headers.get("content-length") ?? 0);
  const before = unreadable(format, declared);
  if (before || (format !== "text" && format !== "pdf")) {
    await response.body?.cancel();
    throw new Error(before ?? "format non lu");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const after = unreadable(format, bytes.length);
  if (after) throw new Error(after);
  if (format === "pdf") {
    const pdf = await pdfText(bytes);
    if (!pdf.text) throw new Error("PDF sans texte (scanné ?)");
    return { format, ...pdf };
  }
  const text = decodeText(bytes).trim();
  if (!text) throw new Error("fichier vide");
  return { format, text: text.slice(0, READ_CHARS), totalChars: text.length };
}

/** How the journal files a call that looked at something: on its own, or with the answer it was for in a private DM, under the same rule. */
export const lookedAt = (detail: string, privateRun?: string) => (privateRun ? { runId: privateRun, detail: `${detail} · ${PRIVATE_DM_MARK}` } : { runId: randomUUID(), detail });

/**
 * Reads one file once, stores what it understood (or why it couldn't), and returns it.
 * `loaded` is the file already fetched, for the message being answered. `privateRun` is the run of an answer in a private DM: nothing is stored.
 */
export async function describeFile(deps: VisionDeps, file: PendingImage, { loaded, privateRun }: { loaded?: LoadedFile | undefined; privateRun?: string } = {}): Promise<string | null> {
  const store = privateRun === undefined;
  try {
    const content = loaded ?? (await loadFile(file.url, file.name));
    const outcome = await readFileText(deps.ai, { name: file.name ?? "sans nom", ...content, caption: file.content });
    const filed = lookedAt(`fichier ${content.format}`, privateRun);
    await recordAiUsage(deps.db, outcome.usage.map((u) => ({ ...u, ...filed })));
    if (store) await saveImageDescription(deps.db, file.id, { description: outcome.description, model: outcome.ref?.model ?? null, error: outcome.description ? null : "aucun modèle n'a pu le lire" });
    return outcome.description;
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 200) : "erreur inconnue";
    deps.log.debug({ fileId: file.id, reason }, "file not read");
    if (store) await saveImageDescription(deps.db, file.id, { description: null, model: null, error: reason });
    return null;
  }
}
