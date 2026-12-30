import { createServer, type RequestListener, type Server } from "node:http";
import type { GameSocket } from "./socket.ts";

/** What a shutdown waits for before cutting what is still open. Docker kills the container after 10 s. */
export const SHUTDOWN_GRACE_MS = 5_000;

/** `pages`: what answers the rest, for a trial, which brings its own page. */
export function createGameServer(pages?: RequestListener): Server {
  return createServer((request, response) => {
    // Not new URL(): it throws on "//", and that would take the whole server down.
    const [path] = (request.url ?? "/").split("?");
    const found = request.method === "GET" && path === "/health";
    if (!found && pages) {
      pages(request, response);
      return;
    }
    response.writeHead(found ? 200 : 404, { "Content-Type": "text/plain" }).end(found ? "ok" : "not found");
  });
}

/** Stops taking connections and lets the ones in flight end. Resolves false if some had to be cut. */
export function closeGameServer(server: Server, socket?: GameSocket, graceMs = SHUTDOWN_GRACE_MS): Promise<boolean> {
  return new Promise((resolve) => {
    let clean = true;
    const timer = setTimeout(() => {
      clean = false;
      socket?.cut();
      server.closeAllConnections();
    }, graceMs);
    server.close(() => {
      clearTimeout(timer);
      resolve(clean);
    });
    socket?.stop();
  });
}
