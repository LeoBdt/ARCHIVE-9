import { createServer, type Server } from "node:http";

/** What a shutdown waits for before cutting what is still open. Docker kills the container after 10 s. */
export const SHUTDOWN_GRACE_MS = 5_000;

export function createGameServer(): Server {
  return createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://game");
    const found = request.method === "GET" && pathname === "/health";
    response.writeHead(found ? 200 : 404, { "Content-Type": "text/plain" }).end(found ? "ok" : "not found");
  });
}

/** Stops taking connections and lets the ones in flight end. Resolves false if some had to be cut. */
export function closeGameServer(server: Server, graceMs = SHUTDOWN_GRACE_MS): Promise<boolean> {
  return new Promise((resolve) => {
    let clean = true;
    const timer = setTimeout(() => {
      clean = false;
      server.closeAllConnections();
    }, graceMs);
    server.close(() => {
      clearTimeout(timer);
      resolve(clean);
    });
  });
}
