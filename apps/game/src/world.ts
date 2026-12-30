import type { Look, Pet } from "@archive-9/game-protocol/look";
import { CLOSE, fromWire, TICK_MS, toWire, type PlayedEmote, type Pose, type ServerMessage, type WirePlayer } from "@archive-9/game-protocol/protocol";
import { ARRIVAL, HELD_MAX_S, RUN_SPEED, WARP_MS, WORLD } from "@archive-9/game-protocol/rules";
import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import type { Ticket } from "@archive-9/game-protocol/ticket";

/** Who still plays is asked again this often: someone who left the Discord server is out within two of these. */
export const RENEW_MS = 60_000;
/** The positions of the longest hold-up, sent on at once. */
const PATH_MAX = Math.ceil((HELD_MAX_S * 1000) / TICK_MS);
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
  /** Where they went since the last tick, and when, as their page says: all of it, a hold-up on the way would cut the corners. */
  path: { at: number; pose: Pose }[];
  /** Metres they may still cover, refilled as time passes. */
  reach: number;
  reachAt: number;
  /** When the game last moved them by itself. */
  warpAt: number;
  look: Look | null;
  pet: Pet | null;
  seat: number | null;
  emote: PlayedEmote | null;
  /** The last correction sent. */
  back: number;
  /** When their ticket was last checked. */
  checkedAt: number;
  asked: boolean;
}

/** Who is in the game and where, on the server's clock. Knows nothing of the network. */
export class World {
  readonly #players = new Map<number, Player>();
  readonly #left = new Map<string, Pick<Player, "pose" | "reach" | "reachAt" | "warpAt"> & { until: number }>();
  #nextId = 1;

  get size() {
    return this.#players.size;
  }

  /** Someone who may no longer play: every window of theirs closes. */
  expel(memberId: string): void {
    for (const player of this.#players.values()) if (player.memberId === memberId) player.link.close(CLOSE.expired);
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
    const pose = resumed?.pose ?? { ...ARRIVAL, heading: Math.PI, motion: "still" };
    // Coming back doesn't refill the run, nor the warp: reconnecting in a loop would be a way to fly across.
    const reach = resumed?.reach ?? RUN_SPEED * HELD_MAX_S;
    const player: Player = {
      id,
      memberId: ticket.memberId,
      name: ticket.name,
      link,
      pose,
      path: [],
      reach,
      reachAt: resumed?.reachAt ?? now,
      warpAt: resumed?.warpAt ?? -Infinity,
      look: null,
      pet: null,
      seat: null,
      emote: null,
      back: 0,
      checkedAt: now,
      asked: false,
    };
    send(player, { t: "welcome", id, now, pose: toWire(pose), players: [...this.#players.values()].map(wirePlayer) });
    this.#tell({ t: "join", player: wirePlayer(player) });
    this.#players.set(id, player);
    return player;
  }

  leave(player: Player, now: number): void {
    if (!this.#players.delete(player.id)) return;
    this.#left.set(player.memberId, { pose: { ...player.pose, motion: "still" }, reach: player.reach, reachAt: player.reachAt, warpAt: player.warpAt, until: now + RESUME_MS });
    this.#tell({ t: "leave", id: player.id });
  }

  receive(player: Player, message: Exclude<ClientMessage, { t: "renew" }>, now: number): void {
    switch (message.t) {
      case "ping":
        send(player, { t: "pong", at: message.at, now });
        break;
      case "move":
      case "warp":
        this.#move(player, message, now);
        break;
      // Whether they own what they wear, play or bring along isn't known here yet: any piece, emote or pet of the game's lists
      // goes through. The check comes with the discoveries (plan step 4) and the purse (plan step 6).
      case "look":
        player.look = message.look;
        this.#tell({ t: "look", id: player.id, look: message.look }, player);
        break;
      case "pet":
        player.pet = message.pet;
        this.#tell({ t: "pet", id: player.id, pet: message.pet }, player);
        break;
      case "emote":
        // The others work out how far it is from this: never in their future.
        player.emote = message.emote && { id: message.emote.id, at: Math.min(message.emote.at, now) };
        this.#tell({ t: "emote", id: player.id, emote: player.emote }, player);
        break;
      case "sit":
        this.#sit(player, message.seat);
        break;
    }
  }

  #move(player: Player, message: Extract<ClientMessage, { t: "move" | "warp" }>, now: number): void {
    // Sent before the correction reached the page.
    if (message.n !== player.back) return;
    const pose = fromWire(message.pose);
    // Moves held back by a slow network arrive together: that much running is let through at once.
    const most = RUN_SPEED * HELD_MAX_S;
    player.reach = Math.min(most, player.reach + ((now - player.reachAt) / 1000) * RUN_SPEED);
    player.reachAt = now;
    const distance = Math.hypot(pose.x - player.pose.x, pose.z - player.pose.z);
    // A centimetre more than the edge: positions are rounded to it.
    const outside = Math.hypot(pose.x, pose.z) > WORLD.radius + 0.01 || pose.y < WORLD.bottom || pose.y > WORLD.top;
    // A warp goes anywhere in the world, once a second. When the server knows the places (plan step 4), only to one of them.
    const refused = message.t === "warp" ? now - player.warpAt < WARP_MS : distance > player.reach;
    if (outside || refused) {
      player.back++;
      send(player, { t: "back", n: player.back, pose: toWire(player.pose) });
      return;
    }
    if (message.t === "warp") player.warpAt = now;
    else player.reach -= distance;
    player.pose = pose;
    // A page's reading of our clock is believed within what a slow network explains. A little ahead of ours, it still tells an even walk.
    const held = HELD_MAX_S * 1000;
    player.path.push({ at: Math.max(now - held, Math.min(now + held, message.at)), pose });
    if (player.path.length > PATH_MAX) player.path.shift();
  }

  /** The first to ask for a place has it. */
  #sit(player: Player, seat: number | null): void {
    const taken = seat !== null && [...this.#players.values()].some((p) => p !== player && p.seat === seat);
    player.seat = taken ? null : seat;
    const message: ServerMessage = { t: "sit", id: player.id, seat: player.seat };
    this.#tell(message, player);
    if (taken) send(player, message);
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
      for (const { at, pose } of player.path) moves.push([player.id, now - at, ...toWire(pose)]);
      player.path = [];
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

  #tell(message: ServerMessage, except?: Player): void {
    const text = JSON.stringify(message);
    for (const player of this.#players.values()) if (player !== except) player.link.send(text);
  }
}

function send(player: Player, message: ServerMessage): void {
  player.link.send(JSON.stringify(message));
}

const wirePlayer = ({ id, name, pose, look, pet, seat, emote }: Player): WirePlayer => ({ id, name, pose: toWire(pose), look, pet, seat, emote });
