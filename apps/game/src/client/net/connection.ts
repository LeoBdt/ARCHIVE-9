import { CLOSE, PROTOCOL_VERSION, SUBPROTOCOL, type ServerFigures, type ServerMessage } from "@archive-9/game-protocol/protocol";
import type { ClientMessage } from "@archive-9/game-protocol/client-message";

export type Status =
  | "connecting"
  | "playing"
  /** Cut: it tries again by itself. */
  | "lost"
  /** The account plays in another window. */
  | "elsewhere"
  /** This page is older than the server. */
  | "outdated"
  | "full"
  /** The site gives no ticket. */
  | "refused";

const PING_MS = 5_000;
const RETRY_MAX_MS = 10_000;
const RENEW_RETRY_MS = 5_000;
/** The site, then the game's server, each have this long to answer: as long as a ticket is good for. */
export const ANSWER_MS = 30_000;

export interface ConnectionDeps {
  onStatus: (status: Status) => void;
  onMessage: (message: ServerMessage) => void;
  /** The site's ticket, or null when it refuses. Throws when the site can't be reached. */
  askTicket?: () => Promise<string | null>;
  openSocket?: (ticket: string) => WebSocket;
}

/** What went through the connection since it is measured. The messages are plain ASCII but for the names: a letter counts for a byte. */
export interface Meter {
  received: number;
  sent: number;
  /** What the server last said of itself. */
  server: ServerFigures | null;
}

// BASE_URL is where the page lives (vite.config.ts): a trial asks for its own ticket and joins its own server.
async function siteTicket(): Promise<string | null> {
  const response = await fetch(`/api${import.meta.env.BASE_URL}ticket`, { method: "POST" });
  if (response.status === 401 || response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error(`ticket: ${response.status}`);
  return ((await response.json()) as { ticket: string }).ticket;
}

function siteSocket(ticket: string): WebSocket {
  const url = new URL(`${import.meta.env.BASE_URL}ws?v=${PROTOCOL_VERSION}`, location.href);
  url.protocol = url.protocol.replace("http", "ws");
  return new WebSocket(url, [SUBPROTOCOL, ticket]);
}

/** Keeps the page in the game: gets a ticket, connects, and starts again when the connection drops. */
export class Connection {
  readonly #deps: Required<ConnectionDeps>;
  #socket: WebSocket | null = null;
  #tries = 0;
  #unanswered = false;
  /** Goes up at each start and stop: a ticket asked for before that is no longer wanted. */
  #attempt = 0;
  /** The next try, or the end of the wait for an answer. */
  #timer: ReturnType<typeof setTimeout> | undefined;
  #pings: ReturnType<typeof setInterval> | undefined;
  #playing = false;
  /** This server answers a ping that asks for its figures. */
  #tells = false;
  #meter: Meter | null = null;
  #cuts = 0;

  constructor(deps: ConnectionDeps) {
    this.#deps = { askTicket: siteTicket, openSocket: siteSocket, ...deps };
  }

  /** Null while nobody looks: nothing is counted then, nor asked of the server. */
  get meter(): Readonly<Meter> | null {
    return this.#meter;
  }

  /** Times the game was cut since the page opened. */
  get cuts(): number {
    return this.#cuts;
  }

  measure(on: boolean): void {
    if (on === (this.#meter !== null)) return;
    this.#meter = on ? { received: 0, sent: 0, server: null } : null;
    // Its first figures now, unless a ping is already on its way: two would look like a network gone silent.
    if (on && this.#playing && !this.#unanswered) this.#beat();
  }

  /** Also what « Reprendre ici » does: the last window to connect takes over. */
  start(): void {
    clearTimeout(this.#timer);
    this.#attempt++;
    this.#deps.onStatus("connecting");
    void this.#connect();
  }

  /** Leaves, without trying again until start(). */
  stop(): void {
    clearTimeout(this.#timer);
    clearInterval(this.#pings);
    this.#attempt++;
    this.#unanswered = this.#playing = false;
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }

  /** False when it didn't leave. Moves don't queue behind others: the next one replaces them. */
  send(message: ClientMessage): boolean {
    if (this.#socket?.readyState !== 1 || (message.t === "move" && this.#socket.bufferedAmount > 0)) return false;
    const text = JSON.stringify(message);
    this.#socket.send(text);
    if (this.#meter) this.#meter.sent += text.length;
    return true;
  }

  /** A request that never ends counts as one that failed. */
  async #ask(): Promise<string | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("ticket: no answer"));
      }, ANSWER_MS);
    });
    try {
      return await Promise.race([this.#deps.askTicket(), late]);
    } finally {
      clearTimeout(timer);
    }
  }

  async #connect(): Promise<void> {
    const attempt = this.#attempt;
    let ticket: string | null;
    try {
      ticket = await this.#ask();
    } catch {
      if (attempt === this.#attempt) this.#retry();
      return;
    }
    if (attempt !== this.#attempt) return;
    if (!ticket) {
      this.#deps.onStatus("refused");
      return;
    }
    const socket = this.#deps.openSocket(ticket);
    this.#socket = socket;
    socket.onmessage = (event) => {
      if (socket !== this.#socket) return;
      const text = String(event.data);
      if (this.#meter) this.#meter.received += text.length;
      this.#receive(JSON.parse(text) as ServerMessage);
    };
    socket.onclose = (event) => {
      this.#closed(socket, event.code);
    };
    this.#timer = setTimeout(() => {
      this.#closed(socket, 1006);
      socket.close();
    }, ANSWER_MS);
  }

  #receive(message: ServerMessage): void {
    if (message.t === "welcome") {
      clearTimeout(this.#timer);
      this.#tries = 0;
      this.#playing = true;
      this.#tells = message.figures === true;
      this.#deps.onStatus("playing");
      this.#beat();
    }
    if (message.t === "pong") {
      this.#unanswered = false;
      if (this.#meter && message.figures) this.#meter.server = message.figures;
    }
    if (message.t === "renew") void this.#renew();
    this.#deps.onMessage(message);
  }

  /** A ping now, and the next ones from there. */
  #beat(): void {
    clearInterval(this.#pings);
    this.#ping();
    this.#pings = setInterval(() => {
      this.#ping();
    }, PING_MS);
  }

  /** The last ping never came back: the network went away without closing anything. */
  #ping(): void {
    const socket = this.#socket;
    if (!socket) return;
    if (this.#unanswered) {
      // close() waits for the other side, which is gone.
      this.#closed(socket, 1006);
      socket.close();
      return;
    }
    this.#unanswered = true;
    this.send({ t: "ping", at: performance.now(), ...(this.#meter && this.#tells && { figures: true }) });
  }

  /** Tries until the site answers: the server waits a minute. When the site refuses, the server cuts and #connect says why. */
  async #renew(): Promise<void> {
    const socket = this.#socket;
    while (socket && socket === this.#socket) {
      try {
        const ticket = await this.#ask();
        if (ticket && socket === this.#socket) this.send({ t: "renew", ticket });
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, RENEW_RETRY_MS));
      }
    }
  }

  #closed(socket: WebSocket, code: number): void {
    if (socket !== this.#socket) return;
    this.#socket = null;
    this.#unanswered = false;
    const cut = this.#playing;
    this.#playing = false;
    if (this.#meter) this.#meter.server = null;
    clearInterval(this.#pings);
    clearTimeout(this.#timer);
    if (code === CLOSE.elsewhere) this.#deps.onStatus("elsewhere");
    else if (code === CLOSE.outdated) this.#deps.onStatus("outdated");
    else if (code === CLOSE.full) this.#deps.onStatus("full");
    else {
      if (cut) this.#cuts++;
      this.#retry();
    }
  }

  /** 1 s, 2 s, 4 s… up to 10 s, spread out so a restart doesn't bring everyone back at once. */
  #retry(): void {
    this.#deps.onStatus("lost");
    const delay = Math.min(RETRY_MAX_MS, 1_000 * 2 ** this.#tries++);
    this.#timer = setTimeout(() => void this.#connect(), delay * (0.5 + Math.random() / 2));
  }
}
