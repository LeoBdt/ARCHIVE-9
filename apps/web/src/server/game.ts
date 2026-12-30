import { signTicket } from "@archive-9/game-protocol/ticket";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Context, Env, Hono } from "hono";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface GameDeps {
  /** The game's built client, apart from the site's own files. Null in development, where Vite serves it. */
  dir: string | null;
  /** Shared with the game's server, which reads the tickets signed here. */
  secret: string;
  /** What happens in the game couldn't be read this time. */
  onError?: (err: unknown) => void;
  /** How often an open stream says something and checks its viewer again. */
  heartbeatMs?: number;
}

/**
 * The game's page and files, for those `mayPlay` lets in. For anyone else these routes step aside,
 * so each address answers exactly what an address that doesn't exist would.
 */
export function gamePages<E extends Env>(app: Hono<E>, dir: string, mayPlay: (c: Context) => Promise<boolean>): void {
  let html: string | null = null;
  app.on("GET", ["/jeu", "/jeu/"], async (c, next) => {
    if (!(await mayPlay(c))) {
      await next();
      return;
    }
    html ??= await readFile(join(dir, "index.html"), "utf8");
    c.header("Cache-Control", "no-store");
    return c.html(html);
  });

  const files = serveStatic({ root: dir, rewriteRequestPath: (path) => path.replace(/^\/jeu/, "") });
  app.get("/jeu/assets/*", async (c, next) => {
    if (!(await mayPlay(c))) {
      await next();
      return;
    }
    const file = await files(c, () => Promise.resolve());
    if (!file) {
      // The other container while an update runs: never kept, the file is there a moment later.
      c.header("Cache-Control", "no-store");
      return c.notFound();
    }
    // `private`: Cloudflare keeps no copy it could give to someone else.
    file.headers.set("Cache-Control", "private, max-age=31536000, immutable");
    return file;
  });
}

export function gameTicket(deps: GameDeps, member: { id: string; name: string; isOwner: boolean }): { ticket: string } {
  return { ticket: signTicket(deps.secret, { id: member.id, name: member.name, manyWindows: member.isOwner }) };
}
