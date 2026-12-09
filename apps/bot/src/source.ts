import { readdir, readFile, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { truncate } from "@archive-9/core";

/** The repository's root: /app in the image, where the code is exactly the version running. */
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** Not in the bot's image: read on GitHub, at the running commit. */
const ON_GITHUB = /^apps\/(web|screen)(\/|$)/;
const GITHUB_APPS = ["apps/web", "apps/screen"];
/** Written by the image build, since those files aren't there. */
const GITHUB_LIST = "apps/bot/github-files.txt";
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|css|html|sql|txt|ya?ml)$/;
// The site and le direct together are about 100 files.
const GITHUB_CACHE = 150;

export const CODE_LIMITS = { results: 30, files: 10, listed: 150, lines: 200, chars: 12_000, lineChars: 2_000, githubBytes: 256_000, githubMs: 6_000, githubSearch: 20 } as const;

/** A request it can't serve, said in French to the model. */
export class CodeRefusal extends Error {}

interface Index {
  /** The folders read from the image: apps/bot/src, each packages/<name>/src, docs. */
  roots: string[];
  local: Set<string>;
  github: Set<string>;
}

const readable = (path: string) => TEXT.test(path) && !/\.test\.tsx?$/.test(path);

/** A relative path inside the repository, or null when it could lead anywhere else. "" is the root. */
export function cleanPath(raw: string): string | null {
  const path = raw
    .trim()
    .replace(/^[`'"]+|[`'"]+$/g, "")
    .replace(/^(?:\/app\/|\.\/|\/)+/, "")
    .replace(/\/+$/, "");
  if (path === "") return "";
  if (!/^[\w.\-/]+$/.test(path)) return null;
  // No "..", no "." and no dotfile (.env, .git).
  return path.split("/").some((part) => part === "" || part.startsWith(".")) ? null : path;
}

/** "file.ts:42" or "file.ts:42-80", as search results read. */
export function splitLineRef(path: string): { path: string; from?: number; to?: number } {
  const match = /^(.+?):(\d+)(?:-(\d+))?$/.exec(path.trim());
  if (!match?.[1]) return { path };
  return { path: match[1], from: Number(match[2]), to: match[3] ? Number(match[3]) : undefined };
}

async function walk(root: string, dir: string, out: string[]): Promise<void> {
  const entries = await readdir(join(root, dir), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === "node_modules" || entry.name === "dist") continue;
    const path = `${dir}/${entry.name}`;
    // Links are skipped, never followed: one could point out of the source.
    if (entry.isDirectory()) await walk(root, path, out);
    else if (entry.isFile() && readable(path)) out.push(path);
  }
}

function splitLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

/** A line cut around what was found, so a long prompt line still shows the match. */
function snippet(line: string, at: number): string {
  const text = line.trim();
  if (text.length <= 200) return text;
  const start = Math.max(line.length - line.trimStart().length, at - 60);
  return `${start > 0 ? "…" : ""}${line.slice(start, start + 200).trim()}…`;
}

/** Lines holding the whole query (any case); when none do, lines holding each of its words. */
export function findInLines(files: { path: string; lines: string[] }[], query: string, max: number = CODE_LIMITS.results) {
  const phrase = query.trim().toLowerCase();
  const words = phrase.split(/\s+/).filter((w) => w.length > 1);
  const run = (at: (line: string) => number) => {
    const results: { file: string; line: number; text: string }[] = [];
    const byFile: { file: string; hits: number }[] = [];
    let found = 0;
    for (const file of files) {
      let hits = 0;
      file.lines.forEach((line, i) => {
        const index = at(line.toLowerCase());
        if (index < 0) return;
        hits += 1;
        if (results.length < max) results.push({ file: file.path, line: i + 1, text: snippet(line, index) });
      });
      if (hits > 0) byFile.push({ file: file.path, hits });
      found += hits;
    }
    // Where the rest is, when not everything fits.
    return { found, results, byFile: found > results.length ? byFile.slice(0, max) : undefined };
  };
  const exact = run((line) => line.indexOf(phrase));
  if (exact.found > 0 || words.length < 2) return { ...exact, allWords: false };
  return { ...run((line) => (words.every((w) => line.includes(w)) ? line.indexOf(words[0] ?? "") : -1)), allWords: true };
}

/** Up to 200 numbered lines from `from`, cut earlier when they get too long to read at once. */
export function lineWindow(lines: string[], start = 1, to?: number) {
  const from = Math.max(1, start);
  const total = lines.length;
  if (total === 0) return { from: 0, to: 0, total, text: "" };
  if (from > total) throw new CodeRefusal(`le fichier n'a que ${String(total)} lignes`);
  if (to !== undefined && to < from) throw new CodeRefusal("to doit venir après from");
  const last = Math.min(total, to ?? total, from + CODE_LIMITS.lines - 1);
  const rows: string[] = [];
  let chars = 0;
  let end = from - 1;
  for (let n = from; n <= last; n++) {
    const row = `${String(n)}| ${truncate(lines[n - 1] ?? "", CODE_LIMITS.lineChars)}`;
    if (rows.length > 0 && chars + row.length > CODE_LIMITS.chars) break;
    rows.push(row);
    chars += row.length + 1;
    end = n;
  }
  return { from, to: end, total, next: end < total ? end + 1 : undefined, text: rows.join("\n") };
}

/** Every file under a folder at once: walking it level by level used up its steps. */
export function listFolder(paths: Iterable<string>, folder: string) {
  const prefix = folder ? `${folder}/` : "";
  const files = [...paths]
    .filter((p) => p.startsWith(prefix))
    .map((p) => p.slice(prefix.length))
    .sort();
  if (files.length === 0) return null;
  return { files: files.slice(0, CODE_LIMITS.listed), more: files.length > CODE_LIMITS.listed ? files.length - CODE_LIMITS.listed : undefined };
}

/** Its own code goes in as data: a stray tag in it can't close the block early. */
const asData = (text: string) => `<donnees>\n${text.replaceAll("</donnees>", "<\\/donnees>")}\n</donnees>`;

async function readCapped(response: Response, max: number): Promise<string> {
  if (Number(response.headers.get("content-length") ?? 0) > max) {
    await response.body?.cancel();
    throw new CodeRefusal("fichier trop gros pour être lu");
  }
  const reader = (response.body as ReadableStream<Uint8Array> | null)?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new CodeRefusal("fichier trop gros pour être lu");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export interface CodeSearch {
  found: number;
  results: { file: string; line: number; text: string }[];
  /** Files whose path holds the query. */
  files: string[];
  allWords?: boolean;
  byFile?: { file: string; hits: number }[];
  source?: string;
  note?: string;
  notSearched?: string;
}

export interface SourceOptions {
  /** owner/name of the public repository. */
  repo: string;
  /** The commit the image was built from; "dev" locally. */
  sha: string;
  root?: string;
  fetch?: typeof fetch;
}

/** Reads its own source: from the image for the bot and packages, from GitHub for the site and le direct. */
export class SourceCode {
  readonly ref: string;
  readonly exact: boolean;
  private readonly repo: string;
  private readonly root: string;
  private readonly fetch: typeof fetch;
  private index: Promise<Index> | null = null;
  private realRoots: Promise<string[]> | null = null;
  private readonly local = new Map<string, string[]>();
  private readonly github = new Map<string, string[]>();

  constructor(options: SourceOptions) {
    this.repo = options.repo;
    this.root = options.root ?? ROOT;
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.exact = /^[0-9a-f]{7,40}$/i.test(options.sha);
    // Locally there's no commit to read: main is the closest.
    this.ref = this.exact ? options.sha.toLowerCase() : "main";
  }

  get version(): string {
    return this.exact ? this.ref.slice(0, 7) : "dev";
  }

  private get onGitHub(): string {
    return `GitHub (${this.ref.slice(0, 7)})`;
  }

  private files(): Promise<Index> {
    this.index ??= (async () => {
      const packages = await readdir(join(this.root, "packages"), { withFileTypes: true }).catch(() => []);
      const roots = ["apps/bot/src", ...packages.filter((p) => p.isDirectory() && !p.name.startsWith(".")).map((p) => `packages/${p.name}/src`).sort(), "docs"];
      const local: string[] = [];
      for (const root of roots) await walk(this.root, root, local);
      // packages/config has no src.
      const used = roots.filter((root) => local.some((p) => p.startsWith(`${root}/`)));
      return { roots: used, local: new Set(local), github: new Set(await this.githubFiles()) };
    })();
    return this.index;
  }

  private async githubFiles(): Promise<string[]> {
    const listed = await readFile(join(this.root, GITHUB_LIST), "utf8").catch(() => null);
    if (listed !== null) {
      return listed
        .split("\n")
        .map(cleanPath)
        .filter((p): p is string => p !== null && ON_GITHUB.test(p) && readable(p));
    }
    // From a checkout, the apps sit next to the bot.
    const out: string[] = [];
    for (const app of GITHUB_APPS) await walk(this.root, app, out);
    return out;
  }

  private clean(raw: string): string {
    const path = cleanPath(raw);
    if (path === null) throw new CodeRefusal("chemin refusé : un chemin relatif du dépôt, sans .. ni fichier caché (apps/bot/src/pipeline.ts)");
    return path;
  }

  /** The folders it reads, with how many files each holds. */
  async overview() {
    const index = await this.files();
    const count = (files: Set<string>, folder: string) => [...files].filter((p) => p.startsWith(`${folder}/`)).length;
    return {
      version: this.version,
      inImage: index.roots.map((folder) => ({ folder, files: count(index.local, folder) })),
      onGitHub: GITHUB_APPS.map((folder) => ({ folder, files: count(index.github, folder) })),
      note: this.exact ? undefined : "en dev : le site et le direct se lisent sur main, pas forcément la version qui tourne",
    };
  }

  /** Lines matching a query, in the whole image or under one folder or file. */
  async search(query: string, scope?: string): Promise<CodeSearch> {
    if (query.trim().length < 2) throw new CodeRefusal("cherche au moins deux caractères");
    const index = await this.files();
    const folder = scope?.trim() ? this.clean(scope) : "";
    const inScope = (p: string) => !folder || p === folder || p.startsWith(`${folder}/`);
    const needle = query.trim().toLowerCase();
    const named = [...index.local, ...index.github].filter((p) => inScope(p) && p.toLowerCase().includes(needle)).slice(0, CODE_LIMITS.files);

    if (ON_GITHUB.test(folder)) {
      // Each file is a request to GitHub: a small folder at most, not the whole site.
      const remote = [...index.github].filter(inScope);
      if (remote.length === 0 || remote.length > CODE_LIMITS.githubSearch) {
        const why = remote.length === 0 ? `rien sous ${folder}` : `${String(remote.length)} fichiers sous ${folder}`;
        return { found: 0, results: [], files: named, note: `${why} : sur GitHub, je cherche dans ${String(CODE_LIMITS.githubSearch)} fichiers au plus. Liste le dossier (path seul) et vise plus précis` };
      }
      const { files, failed } = await this.githubMany(remote);
      return { ...findInLines(files, query), files: named, source: this.onGitHub, note: failed > 0 ? `${String(failed)} fichiers pas lus, GitHub n'a pas répondu` : undefined };
    }

    const files = [...index.local].filter(inScope);
    if (files.length === 0 && named.length === 0) throw new CodeRefusal(`rien sous ${folder} : je cherche dans ${index.roots.join(", ")}`);
    const texts = await Promise.all(files.map(async (path) => ({ path, lines: await this.localLines(path) })));
    return {
      ...findInLines(texts, query),
      files: named,
      notSearched: folder ? undefined : "apps/web et apps/screen (sur GitHub) : seulement par nom de fichier ici ; cherche dedans avec path (un fichier ou un petit dossier)",
    };
  }

  /** A file (200 lines at most) or a folder's content. */
  async read(raw: string, from?: number, to?: number) {
    const path = this.clean(raw);
    const index = await this.files();
    if (index.local.has(path)) {
      const { text, ...window } = lineWindow(await this.localLines(path), from, to);
      return { path, source: "image", ...window, code: asData(text) };
    }
    if (index.github.has(path)) {
      const { text, ...window } = lineWindow(await this.githubLines(path), from, to);
      const note = this.exact ? undefined : "en dev : version de main, pas forcément celle qui tourne";
      return { path, source: this.onGitHub, note, ...window, code: asData(text) };
    }
    const listing = listFolder([...index.local, ...index.github], path);
    if (listing) return { path: path || ".", ...listing };
    throw new CodeRefusal(`pas dans mon code : je lis ${index.roots.join(", ")} dans mon image, et ${GITHUB_APPS.join(", ")} sur GitHub`);
  }

  private async localLines(path: string): Promise<string[]> {
    const cached = this.local.get(path);
    if (cached) return cached;
    // A file swapped for a link after the walk still can't lead out.
    const real = await realpath(join(this.root, path));
    const roots = await this.roots();
    if (!roots.some((root) => real.startsWith(`${root}${sep}`))) throw new CodeRefusal("ce fichier sort de mon code");
    const lines = splitLines(await readFile(real, "utf8"));
    this.local.set(path, lines);
    return lines;
  }

  private async roots(): Promise<string[]> {
    this.realRoots ??= this.files().then(async (index) => {
      const real = await Promise.all(index.roots.map((root) => realpath(join(this.root, root)).catch(() => null)));
      return real.filter((r): r is string => r !== null);
    });
    return this.realRoots;
  }

  private async githubMany(paths: string[]) {
    const files: { path: string; lines: string[] }[] = [];
    let failed = 0;
    let next = 0;
    await Promise.all(
      Array.from({ length: 5 }, async () => {
        for (let path = paths[next++]; path !== undefined; path = paths[next++]) {
          try {
            files.push({ path, lines: await this.githubLines(path) });
          } catch {
            failed += 1;
          }
        }
      }),
    );
    return { files: files.sort((a, b) => a.path.localeCompare(b.path)), failed };
  }

  private async githubLines(path: string): Promise<string[]> {
    const cached = this.github.get(path);
    if (cached) return cached;
    const url = `https://raw.githubusercontent.com/${this.repo}/${this.ref}/${path.split("/").map(encodeURIComponent).join("/")}`;
    let text: string;
    try {
      const response = await this.fetch(url, { redirect: "error", signal: AbortSignal.timeout(CODE_LIMITS.githubMs) });
      if (response.status === 404) {
        await response.body?.cancel();
        throw new CodeRefusal(`pas sur GitHub à ma version (${this.ref.slice(0, 7)})`);
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new CodeRefusal(`GitHub répond ${String(response.status)}, réessaie plus tard`);
      }
      text = await readCapped(response, CODE_LIMITS.githubBytes);
    } catch (error) {
      if (error instanceof CodeRefusal) throw error;
      throw new CodeRefusal("GitHub ne répond pas, réessaie plus tard");
    }
    const lines = splitLines(text);
    this.github.set(path, lines);
    if (this.github.size > GITHUB_CACHE) this.github.delete(this.github.keys().next().value ?? "");
    return lines;
  }
}
