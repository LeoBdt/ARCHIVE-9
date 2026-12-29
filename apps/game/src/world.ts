import { CLOSE, fromWire, toWire, type Pose, type ServerMessage, type WirePlayer } from "@archive-9/game-protocol/protocol";
import { RUN_SPEED, WORLD } from "@archive-9/game-protocol/rules";
import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import type { Ticket } from "@archive-9/game-protocol/ticket";

/** Who still plays is asked again this often: someone who left the Discord server is out within two of these. */
export const RENEW_MS = 60_000;
/** Moves held back by a slow network arrive together: this many seconds of running are let through at once. */
export const SPEED_SLACK_S = 2;
/** Where someone stood is kept this long after they leave: a cut connection resumes on the spot. */
export const RESUME_MS = 5 * 60_000;

/** One player's connection, whatever carries it. */
export interface Link {
  send: (text: string) => void;
  close: (code: number) => void;
}

export interface Player {
  readonly id: number;
  readonly memberId: string;
  readonly name: string;
  readonly link: Link;
  pose: Pose;
  /** Moved since the last tick, and when, as their page says. */
  moved: boolean;
  movedAt: number;
  /** Metres they may still cover, refilled as time passes. */
  reach: number;
  reachAt: number;
  /** The last correction sent. */
  back: number;
  /** When their ticket was last checked. */
  checkedAt: number;
  asked: boolean;
}

/** Who is in the game and where, on the server's clock. Knows nothing of the network. */
export class World {
  readonly #players = new Map<number, Player>();
  readonly #left = new Map<string, { pose: Pose; reach: number; reachAt: number; until: number }>();
  #nextId = 1;

  get size() {
    return this.#players.size;
  }

  has(memberId: string): boolean {
    return [...this.#players.values()].some((p) => p.memberId === memberId);
  }

  enter(ticket: Ticket, link: Link, now: number): Player {
    const others = [...this.#players.values()].filter((p) => p.memberId === ticket.memberId);
    if (!ticket.manyWindows) {
      for (const old of others) {
        this.leave(old, now);
        old.link.close(CLOSE.elsewhere);
      }
    }
    const id = this.#nextId++;
    const seen = this.#left.get(ticket.memberId);
    this.#left.delete(ticket.memberId);
    const resumed = seen && seen.until > now ? seen : null;
    const pose = resumed?.pose ?? arrival(id);
    // Coming back doesn't refill the run: reconnecting in a loop would be a way to fly across.
    const reach = resumed?.reach ?? RUN_SPEED * SPEED_SLACK_S;
    const player: Player = { id, memberId: ticket.memberId, name: ticket.name, link, pose, moved: false, movedAt: now, reach, reachAt: resumed?.reachAt ?? now, back: 0, checkedAt: now, asked: false };
    send(player, { t: "welcome", id, now, pose: toWire(pose), players: [...this.#players.values()].map(wirePlayer) });
    this.#tell({ t: "join", player: wirePlayer(player) });
    this.#players.set(id, player);
    return player;
  }

  leave(player: Player, now: number): void {
    if (!this.#players.delete(player.id)) return;
    this.#left.set(player.memberId, { pose: { ...player.pose, motion: "still" }, reach: player.reach, reachAt: player.reachAt, until: now + RESUME_MS });
    this.#tell({ t: "leave", id: player.id });
  }

  receive(player: Player, message: Exclude<ClientMessage, { t: "renew" }>, now: number): void {
    if (message.t === "ping") {
      send(player, { t: "pong", at: message.at, now });
      return;
    }
    // Sent before the correction reached the page.
    if (message.n !== player.back) return;
    const pose = fromWire(message.pose);
    const most = RUN_SPEED * SPEED_SLACK_S;
    player.reach = Math.min(most, player.reach + ((now - player.reachAt) / 1000) * RUN_SPEED);
    player.reachAt = now;
    const distance = Math.hypot(pose.x - player.pose.x, pose.z - player.pose.z);
    const outside = Math.hypot(pose.x, pose.z) > WORLD.radius || pose.y < 0 || pose.y > WORLD.height;
    if (outside || distance > player.reach) {
      player.back++;
      send(player, { t: "back", n: player.back, pose: toWire(player.pose) });
      return;
    }
    player.reach -= distance;
    player.pose = pose;
    player.moved = true;
    // A page's reading of our clock is believed within what a slow network explains; past that, the move is from now.
    player.movedAt = message.at <= now && now - message.at <= SPEED_SLACK_S * 1000 ? message.at : now;
  }

  /** The site vouched for them again. */
  renew(player: Player, now: number): void {
    player.checkedAt = now;
    player.asked = false;
  }

  /** Sends who moved, asks for the tickets that get old, drops the ones that didn't come. */
  tick(now: number): void {
    const moves: Extract<ServerMessage, { t: "moves" }>["moves"] = [];
    for (const player of this.#players.values()) {
      if (player.moved) moves.push([player.id, Math.max(0, now - player.movedAt), ...toWire(player.pose)]);
      player.moved = false;
      if (now - player.checkedAt > 2 * RENEW_MS) {
        this.leave(player, now);
        player.link.close(CLOSE.expired);
      } else if (!player.asked && now - player.checkedAt > RENEW_MS) {
        player.asked = true;
        send(player, { t: "renew" });
      }
    }
    if (moves.length) this.#tell({ t: "moves", now, moves });
    for (const [memberId, { until }] of this.#left) if (until <= now) this.#left.delete(memberId);
  }

  #tell(message: ServerMessage): void {
    const text = JSON.stringify(message);
    for (const player of this.#players.values()) player.link.send(text);
  }
}

function send(player: Player, message: ServerMessage): void {
  player.link.send(JSON.stringify(message));
}

const wirePlayer = (player: Player): WirePlayer => ({ id: player.id, name: player.name, pose: toWire(player.pose) });

/** Newcomers stand in a circle, so two of them never overlap. */
function arrival(id: number): Pose {
  const angle = (id % 8) * (Math.PI / 4);
  return { x: Math.sin(angle) * 3, y: 0, z: Math.cos(angle) * 3, heading: angle, motion: "still" };
}
