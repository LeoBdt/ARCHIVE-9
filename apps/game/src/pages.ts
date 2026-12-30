import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import type { RequestListener } from "node:http";
import { extname, join } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

/** Where the site says, with a ticket in their name, that someone may no longer play. The proxy doesn't lead here. */
export const EXPEL_PATH = "/jeu-essai/out";

/** The page of a trial and its files, listed once at start-up: no address can reach anything else. The site decides who sees them. */
export async function trialPages(dir: string, expel: (ticket: string) => boolean = () => false): Promise<RequestListener> {
  const files = new Map<string, { file: string; size: number; type: string }>();
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const path = file.slice(dir.length).replaceAll("\\", "/");
    files.set(path === "/index.html" ? "/jeu-essai/" : `/jeu-essai${path}`, { file, size: (await stat(file)).size, type: TYPES[extname(file)] ?? "application/octet-stream" });
  }
  if (!files.has("/jeu-essai/")) throw new Error(`no page in ${dir}`);

  return (request, response) => {
    if (request.method === "POST" && request.url === EXPEL_PATH) {
      request.resume();
      response.writeHead(expel(request.headers.authorization ?? "") ? 204 : 404).end();
      return;
    }
    const found = request.method === "GET" ? files.get(request.url ?? "") : undefined;
    if (!found) {
      response.writeHead(404, { "Content-Type": "text/plain" }).end("not found");
      return;
    }
    // Music asks for the part it plays.
    const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "") ?? [];
    const start = Number(from ?? 0);
    const end = Math.min(to ? Number(to) : Infinity, found.size - 1);
    const part = from !== undefined && start <= end;
    response.writeHead(part ? 206 : 200, {
      "Content-Type": found.type,
      "Accept-Ranges": "bytes",
      "Content-Length": part ? end - start + 1 : found.size,
      ...(part && { "Content-Range": `bytes ${String(start)}-${String(end)}/${String(found.size)}` }),
    });
    const stream = createReadStream(found.file, part ? { start, end } : {});
    stream.on("error", () => response.destroy());
    response.on("close", () => stream.destroy());
    stream.pipe(response);
  };
}
