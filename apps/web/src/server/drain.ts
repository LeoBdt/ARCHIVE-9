import type { MiddlewareHandler } from "hono";
import type { Server } from "node:http";

/** What a shutdown waits for before cutting the requests still running. */
export const SHUTDOWN_GRACE_MS = 30_000;

/**
 * The site's open streams, so a shutdown can close them at once: the pages reconnect,
 * through the proxy, to the instance that stays.
 */
export interface Drain {
  readonly draining: boolean;
  /** Registers a stream's closer; returns what to call when the stream ends by itself. */
  track: (close: () => void) => () => void;
  /** From now on, new streams are refused and open ones are closed. */
  start: () => void;
}

export function createDrain(): Drain {
  const open = new Set<() => void>();
  let draining = false;
  return {
    get draining() {
      return draining;
    },
    track: (close) => {
      if (draining) {
        close();
        return () => undefined;
      }
      open.add(close);
      return () => open.delete(close);
    },
    start: () => {
      draining = true;
      for (const close of open) close();
      open.clear();
    },
  };
}

/** Shutting down, no connection is kept for a next request: it goes to the instance that stays. */
export function closeWhenDraining(drain: Drain): MiddlewareHandler {
  return async (c, next) => {
    await next();
    if (drain.draining) c.header("Connection", "close");
  };
}

/**
 * Stops taking connections, lets the requests in flight finish, closes the streams,
 * and cuts whatever is still open after `graceMs`. Resolves true if everything ended in time.
 */
export function closeServer(server: Server, drain: Drain, graceMs = SHUTDOWN_GRACE_MS): Promise<boolean> {
  return new Promise((resolve) => {
    // A closed stream leaves its socket kept alive: let it go as soon as it is idle.
    const idle = setInterval(() => {
      server.closeIdleConnections();
    }, 500);
    const timer = setTimeout(() => {
      clearInterval(idle);
      server.closeAllConnections();
      resolve(false);
    }, graceMs);
    server.close(() => {
      clearInterval(idle);
      clearTimeout(timer);
      resolve(true);
    });
    drain.start();
    server.closeIdleConnections();
  });
}
