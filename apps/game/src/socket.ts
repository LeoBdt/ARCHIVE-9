import { Allowance } from "@archive-9/game-protocol/allowance";
import { CLOSE, PROTOCOL_VERSION, SUBPROTOCOL, TICK_MS, type ServerMessage } from "@archive-9/game-protocol/protocol";
import { readClientMessage } from "@archive-9/game-protocol/client-message";
import { LETTER_NEEDS, nothingOwned, PRICES, type Purse } from "@archive-9/game-protocol/shop";
import { SIGNS_BURST, SIGNS_PER_S } from "@archive-9/game-protocol/rules";
import { readTicket, UsedTickets } from "@archive-9/game-protocol/ticket";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { Accounts, type Account, type Store } from "./accounts.ts";
import type { Courses } from "./courses.ts";
import { Pulse } from "./pulse.ts";
import type { Roy } from "./roy.ts";
import { Till, type TillStore } from "./till.ts";
import { World, type Player } from "./world.ts";

export const SOCKET_PATH = "/jeu/ws";
/** A trial's, beside the real one. */
export const TRIAL_SOCKET_PATH = "/jeu-essai/ws";
/** The longest message is a look, 390 bytes with the longest name of every piece; every option set makes 335. */
export const MESSAGE_MAX_BYTES = 1_024;
/** A page sends 60 moves a second, and a few words. */
export const MESSAGES_PER_S = 120;
/** What a stalled network may deliver at once: 10 s of messages. */
export const MESSAGES_BURST = 1_200;
/** A page that no longer reads: past this, its connection is cut rather than kept in memory. */
export const BACKLOG_MAX_BYTES = 256 * 1024;
/** A connection silent for a whole one of these is dead. Under the 100 s Cloudflare allows. */
export const HEARTBEAT_MS = 15_000;
export const PLAYERS_MAX = 60;

/** What changes how someone looks to all the others, unlike a move: rarer, and each one is work for every page. */
const SIGNS = new Set(["look", "pet", "sit", "emote"]);
/** What asks the database or the ROY service something: the same pace, counted apart. */
const ASKS = new Set(["purse", "buy", "letter", "course"]);

export interface SocketDeps {
  /** Shared with the site, which signs the tickets. */
  secret: string;
  /** The site's address: no other page may connect. */
  origin: string;
  path?: string;
  /** Who finished each course last, held in memory: a trial's server only. */
  courses?: Courses;
  /** Where the accounts are kept. Without it, nothing of a player outlives their visit here. */
  store?: (Store & Partial<TillStore>) | undefined;
  /** The way to the ROY. Null or absent: the shop is closed, and rewards wait. */
  roy?: Roy | null;
  /** Milliseconds that never go back. */
  now?: () => number;
  /** Who left and why, and which pages of ours were turned away. */
  log?: (what: Record<string, unknown>, text: string) => void;
}

export interface GameSocket {
  readonly world: World;
  /** Closes the windows of the person a ticket names: how the site says that they may no longer play. False when it isn't one. */
  expel: (ticket: string) => boolean;
  /** Tells every page the server stops: they reconnect to the next one. */
  stop: () => void;
  /** Everything written, once nobody plays any more. */
  saved: () => Promise<void>;
  /** Cuts the ones that didn't leave. */
  cut: () => void;
}

/** For whoever nothing is kept of. */
const NO_PURSE: Purse = { shop: "closed", kept: false, balance: null, prices: PRICES, owned: nothingOwned(), moves: [] };

/** A store that keeps the movements too: the database always does, a test's may not. */
const sells = (store: SocketDeps["store"]): store is Store & TillStore => store?.order !== undefined;

/**
 * Lets people in at /jeu/ws, a ticket in hand. Any refusal is a plain 404, which the proxy
 * replaces with the site's own answer: from outside, the address doesn't exist.
 */
export function attachSocket(server: Server, { secret, origin, path: at = SOCKET_PATH, courses, store, roy = null, now = () => Math.round(performance.timeOrigin + performance.now()), log = () => undefined }: SocketDeps): GameSocket {
  const pulse = new Pulse(PLAYERS_MAX, now());
  const world = new World(() => pulse.figures);
  const accounts =
    store &&
    new Accounts(store, {
      failed: (err) => {
        log({ err }, "account not written, tried again");
      },
      stored: (account, found) => {
        world.confirm(account, found);
        owe(account.memberId, found);
      },
      gone: (memberId) => {
        world.forget(memberId, now());
        log({ players: world.size }, "account erased, player out");
      },
    });
  const till =
    accounts && sells(store)
      ? new Till({
          store,
          roy,
          log,
          now,
          here: (memberId) => accounts.here(memberId) !== null,
          changed: (memberId, purse) => {
            accounts.here(memberId)?.own(purse.owned);
            world.tell(memberId, { t: "purse", purse });
          },
        })
      : null;
  const owe = (memberId: string, found: readonly { kind: string; id: string }[]) => {
    const secrets = found.filter((f) => f.kind === "secret").map(({ id }) => ({ kind: "secret" as const, id }));
    if (secrets.length) pursue(till?.won(memberId, secrets));
  };
  /** Nobody waits for it, and nothing is lost: what isn't written now is at the next entry. */
  const pursue = (work: Promise<unknown> | undefined) => {
    work?.catch((err: unknown) => {
      log({ err }, "ROY not followed to the end");
    });
  };
  const showPurse = async (memberId: string, to: (message: ServerMessage) => void) => {
    if (!till) return;
    const purse = await till.purse(memberId);
    // Gone meanwhile: nothing of their ROY stays here.
    if (!accounts?.here(memberId)) till.forget(memberId);
    accounts?.here(memberId)?.own(purse.owned);
    to({ t: "purse", purse });
  };
  const used = new UsedTickets();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MESSAGE_MAX_BYTES, perMessageDeflate: false, handleProtocols: () => SUBPROTOCOL });
  const alive = new WeakSet<WebSocket>();

  /** Why we cut a connection ourselves: the page only sees that it dropped. */
  const cuts = new WeakMap<WebSocket, string>();
  const cutFor = (ws: WebSocket, why: string) => {
    cuts.set(ws, why);
    ws.terminate();
  };

  const enter = (request: IncomingMessage) => {
    const [path, query] = (request.url ?? "").split("?");
    if (path !== at || request.headers.origin !== origin) return null;
    const [name, raw = ""] = (request.headers["sec-websocket-protocol"] ?? "").split(",").map((part) => part.trim());
    const ticket = name === SUBPROTOCOL ? readTicket(secret, raw) : null;
    if (!ticket || !used.use(ticket)) {
      log({ why: ticket ? "ticket already used" : "ticket forged or too old" }, "turned away");
      return null;
    }
    return { ticket, version: new URLSearchParams(query).get("v") };
  };

  const refuse = (socket: Duplex) => {
    socket.on("error", () => undefined);
    // A request that goes on sending a body would otherwise keep the connection open.
    socket.once("finish", () => socket.destroy());
    socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  };

  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const entry = enter(request);
    if (!entry) {
      refuse(socket);
      return;
    }
    if (!accounts || entry.version !== String(PROTOCOL_VERSION)) {
      welcome(request, socket, head, entry, null);
      return;
    }
    const gone = () => undefined;
    socket.on("error", gone);
    accounts.open(entry.ticket.memberId, now()).then(
      (account) => {
        socket.off("error", gone);
        if (!socket.destroyed && !stopped) welcome(request, socket, head, entry, account);
        else {
          void accounts.close(account);
          socket.destroy();
        }
      },
      (err: unknown) => {
        // Their page tries again by itself. Letting them in without their game would lose what they do next.
        log({ err }, "turned away, account unread");
        refuse(socket);
      },
    );
  });

  function welcome(request: IncomingMessage, socket: Duplex, head: Buffer, entry: NonNullable<ReturnType<typeof enter>>, account: Account | null) {
    let left = false;
    const leave = () => {
      if (left || !account) return;
      left = true;
      void accounts?.close(account);
      if (!accounts?.here(account.memberId)) till?.forget(account.memberId);
    };
    // Also when the connection drops before it is one.
    socket.once("close", leave);
    sockets.handleUpgrade(request, socket, head, (ws) => {
      ws.on("error", () => undefined);
      if (entry.version !== String(PROTOCOL_VERSION)) {
        ws.close(CLOSE.outdated);
        log({ why: "old page", version: entry.version }, "turned away");
        return;
      }
      // Full, unless this window takes the place of another one.
      if (world.size >= PLAYERS_MAX && (entry.ticket.manyWindows || !world.has(entry.ticket.memberId))) {
        ws.close(CLOSE.full);
        log({ why: "full" }, "turned away");
        return;
      }
      const link = {
        send: (text: string) => {
          if (ws.bufferedAmount > BACKLOG_MAX_BYTES) cutFor(ws, "backlog");
          else ws.send(text);
        },
        close: (code: number) => {
          ws.close(code);
        },
      };
      const player = world.enter(entry.ticket, link, now(), account);
      log({ player: player.id, players: world.size }, "player in");
      for (const message of courses?.known() ?? []) link.send(JSON.stringify(message));
      alive.add(ws);
      ws.on("pong", () => alive.add(ws));
      ws.on("close", (code) => {
        world.leave(player, now());
        leave();
        log({ player: player.id, players: world.size, code, why: cuts.get(ws) }, "player out");
      });
      listen(ws, player, link.send);
      if (account?.kept) {
        // Every secret they have, and not only the new ones: the server may have stopped between a find and its reward.
        owe(account.memberId, account.toPage().found);
        pursue(
          showPurse(account.memberId, (message) => {
            world.tell(account.memberId, message);
          }),
        );
      } else link.send(JSON.stringify({ t: "purse", purse: NO_PURSE } satisfies ServerMessage));
    });
  }

  function listen(ws: WebSocket, player: Player, send: (text: string) => void) {
    const messages = new Allowance(MESSAGES_PER_S, MESSAGES_BURST, now());
    const signs = new Allowance(SIGNS_PER_S, SIGNS_BURST, now());
    const asks = new Allowance(SIGNS_PER_S, SIGNS_BURST, now());
    const answer = (message: ServerMessage) => {
      if (ws.readyState === ws.OPEN) send(JSON.stringify(message));
    };
    const { memberId } = player;
    ws.on("message", (data: Buffer, isBinary) => {
      if (ws.readyState !== ws.OPEN) return;
      const time = now();
      const message = messages.take(time) && !isBinary ? readClientMessage(data.toString()) : null;
      if (!message || (SIGNS.has(message.t) && !signs.take(time)) || (ASKS.has(message.t) && !asks.take(time))) {
        ws.close(CLOSE.misbehaved);
        return;
      }
      // Whoever asked to be forgotten has no purse: nothing could be kept of what they buy.
      const counter = player.account?.kept ? till : null;
      switch (message.t) {
        case "purse":
          if (counter) pursue(showPurse(memberId, answer));
          else answer({ t: "purse", purse: NO_PURSE });
          return;
        case "letter":
          // Not yet: nothing is answered, and their page asks again (net/purse.ts).
          if (!player.account?.has(LETTER_NEEDS.kind, LETTER_NEEDS.id)) return;
          pursue(counter?.won(memberId, [{ kind: "letter", id: "first" }]).then(() => showPurse(memberId, answer)));
          return;
        case "buy": {
          const { kind, id, price } = message;
          if (!counter) {
            answer({ t: "deal", kind, id, end: "closed" });
            return;
          }
          pursue(
            counter.buy(memberId, kind, id, price).then(async (end) => {
              await showPurse(memberId, answer).catch((err: unknown) => {
                log({ err }, "purse not read");
              });
              answer({ t: "deal", kind, id, end });
            }),
          );
          return;
        }
        case "course": {
          const news = courses?.hear(player, message, time);
          if (news) world.tellAll(news);
          return;
        }
        case "renew":
          break;
        default:
          if (world.receive(player, message, time)) void accounts?.write(memberId);
          return;
      }
      const ticket = readTicket(secret, message.ticket);
      if (ticket?.memberId === player.memberId && used.use(ticket)) world.renew(player, time);
    });
  }

  const ticking = setInterval(() => {
    const began = performance.now();
    world.tick(now());
    pulse.beat(performance.now() - began, now());
  }, TICK_MS);
  const beating = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.delete(ws)) cutFor(ws, "silent");
      else ws.ping();
    }
  }, HEARTBEAT_MS);

  const expel = (raw: string) => {
    const ticket = readTicket(secret, raw);
    if (!ticket || !used.use(ticket)) return false;
    world.expel(ticket.memberId);
    return true;
  };
  let stopped = false;
  const stop = () => {
    stopped = true;
    clearInterval(ticking);
    clearInterval(beating);
    for (const ws of sockets.clients) ws.close(1001);
  };
  const cut = () => {
    for (const ws of sockets.clients) ws.terminate();
  };
  const saved = async () => {
    await till?.stop();
    await accounts?.stop();
  };
  return { world, expel, stop, cut, saved };
}
