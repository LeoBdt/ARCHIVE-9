import { Allowance } from "@archive-9/game-protocol/allowance";
import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { toLook, type Emote, type Look, type Pet } from "@archive-9/game-protocol/look";
import { fromWire, TICK_MS, toWire, type PlayedEmote, type Pose, type ServerMessage, type WirePlayer } from "@archive-9/game-protocol/protocol";
import { SIGNS_PER_S, WARP_MS } from "@archive-9/game-protocol/rules";
import type { GameAccount, GameNotes, GameOptions } from "@archive-9/game-protocol/account";
import type { FoundKind } from "@archive-9/game-protocol/places";
import type { PurseLink } from "./purse.ts";
import { ServerClock } from "./clock.ts";
import { lookText, SURE_MS, type Saves } from "./saves.ts";
import { Track } from "./track.ts";

/** Your own character, as the game holds it at this frame. */
export interface Mine {
  /** Carried by the bird, or on the shop's stage: the others still see you where you were. */
  away: boolean;
  pose: Pose;
  /** The skin you wear: another object once it changes. */
  skin: unknown;
  pet: Pet | null;
  /** When you last had it play its gesture, on the page's clock; 0: never. */
  petPlayedAt: number;
  seat: number | null;
  /** Another object for each emote you play; `since` on the page's clock. */
  emote: { id: Emote; since: number } | null;
}

/** The game, seen from the network: game/net/others.js. */
export interface Stage {
  mine: () => Mine;
  /** Stand here: the server says so. */
  put: (pose: Pose) => void;
  /** Get up: someone else had that place. */
  stand: () => void;
  /** Someone else, by their number. `dress` makes their figure the first time. */
  dress: (id: number, name: string, look: Look) => void;
  /** `lived`: seconds of their life since the last frame. None while the network holds them back. */
  place: (id: number, pose: Pose, dt: number, lived: number) => void;
  pet: (id: number, pet: Pet | null) => void;
  /** Their pet plays its gesture. */
  petPlays: (id: number) => void;
  sit: (id: number, seat: number | null) => void;
  /** `late`: seconds since it began. `joined`: it was under way when you came in. */
  emote: (id: number, emote: Emote | null, late: number, joined: boolean) => void;
  drop: (id: number) => void;
  /** Everyone in the game now, you included: nobody is a villager and a player at once. */
  playing: (memberIds: ReadonlySet<string>) => void;
  /** Something is in your book, with its date, or isn't after all (null). */
  book: (kind: FoundKind, id: string, at: string | null) => void;
  /** Changed on another machine: only what is given. */
  adopt: (theirs: Theirs) => void;
}

export interface Theirs {
  look?: Look;
  pet?: Pet | null;
  options?: GameOptions | null;
  notes?: GameNotes;
}

interface Other {
  memberId: string;
  name: string;
  track: Track;
  look: Look | null;
  pet: Pet | null;
  seat: number | null;
  emote: PlayedEmote | null;
  /** Their pet was told to play, and hasn't yet here. */
  petPlays: boolean;
  /** The emote they were playing when we came in. */
  joined: PlayedEmote | null;
  /** What their figure shows now. */
  shown: { look: Look | null; pet: Pet | null; seat: number | null; emote: PlayedEmote | null };
}

/** A frame moves you 1.5 m at most (a run, and frames count for 0.1 s at most). More is the game moving you: a door, a map, the way in. */
const STEP_MAX_M = 2;
/** A little more than the server asks: two warps never arrive too close. */
const WARP_GAP_MS = WARP_MS * 1.2;
/** Half of what the server lets through at once: the rest is for what the network holds back. */
const SIGNS_AT_ONCE = 5 * SIGNS_PER_S;

const samePlace = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.z - b.z) <= STEP_MAX_M;

/** Tells the server what you do and shows what the others do, once a frame. */
export class Session {
  readonly #stage: Stage;
  readonly #send: (message: ClientMessage) => boolean;
  readonly #saves: Saves | null;
  readonly #purse: PurseLink | null;
  readonly #clock = new ServerClock();
  readonly #others = new Map<number, Other>();
  #me: { id: number; memberId: string; back: number } | null = null;
  #told: { skin: unknown; pet: Pet | null | undefined; petPlayedAt: number; seat: number | null; emote: Mine["emote"] } = { skin: null, pet: null, petPlayedAt: 0, seat: null, emote: null };
  /** The look and the pet the server has, as far as this page knows: a difference is a change made here. Undefined: it never said. */
  #base: { look?: string; pet?: Pet | null } = {};
  /** Sent, and maybe lost with the connection. */
  #flying: { at: number; base: { look?: string; pet?: Pet | null } }[] = [];
  #signs = new Allowance(SIGNS_PER_S, SIGNS_AT_ONCE, 0);
  #was: Pose | null = null;
  #warpDue = false;
  #warpAt = -Infinity;
  #sent = "";
  /** When the next move may leave. */
  #due = 0;

  constructor(stage: Stage, send: (message: ClientMessage) => boolean, saves: Saves | null = null, purse: PurseLink | null = null) {
    this.#stage = stage;
    this.#send = send;
    this.#saves = saves;
    this.#purse = purse;
    const { look, pet } = saves?.worn ?? {};
    if (look) this.#base.look = lookText(this.#look(look));
    if (pet !== undefined) this.#base.pet = pet;
  }

  /** The others here, for the page's own count and the tests. */
  get size() {
    return this.#others.size;
  }

  /** The last round trip to the server, in milliseconds. */
  get trip() {
    return this.#clock.trip;
  }

  /** Whether someone stands still on this screen for want of news of them. */
  waits(local: number): boolean {
    return [...this.#others.values()].some(({ track }) => track.waits(local));
  }

  receive(message: ServerMessage, local: number): void {
    const other = "id" in message && typeof message.id === "number" ? this.#others.get(message.id) : undefined;
    switch (message.t) {
      case "welcome":
        for (const id of [...this.#others.keys()]) this.#drop(id);
        this.#clock.start(message.now, local);
        this.#me = { id: message.id, memberId: message.memberId, back: 0 };
        for (const player of message.players) this.#join(player);
        // A new connection knows nothing of us: where the game put us, not where the server thinks, then the rest.
        this.#told = { skin: null, pet: null, petPlayedAt: local, seat: null, emote: null };
        this.#signs = new Allowance(SIGNS_PER_S, SIGNS_AT_ONCE, local);
        this.#warpDue = true;
        this.#purse?.begin();
        this.#catchUp(message.account, message.figures === true);
        this.#playing();
        break;
      case "join":
        this.#join(message.player);
        this.#playing();
        break;
      case "leave":
        this.#drop(message.id);
        this.#playing();
        break;
      case "found":
        this.#saves?.settle(message.kind, message.id, true);
        this.#stage.book(message.kind, message.id, message.at);
        break;
      case "unfound":
        this.#saves?.settle(message.kind, message.id, false);
        this.#stage.book(message.kind, message.id, null);
        break;
      case "moves":
        for (const [id, ago, ...pose] of message.moves) this.#others.get(id)?.track.add(fromWire(pose), message.now - ago, local);
        break;
      case "look":
        if (other) other.look = message.look;
        break;
      case "pet":
        if (!other) break;
        // The pet they already have, said again: it plays its gesture.
        other.petPlays = message.pet !== null && message.pet === other.pet;
        other.pet = message.pet;
        break;
      case "emote":
        if (other) other.emote = message.emote;
        break;
      case "sit":
        if (other) other.seat = message.seat;
        else if (message.id === this.#me?.id && message.seat === null) this.#stage.stand();
        break;
      case "back":
        if (!this.#me) break;
        this.#me.back = message.n;
        this.#was = fromWire(message.pose);
        this.#warpDue = false;
        this.#stage.put(this.#was);
        break;
      case "pong":
        this.#clock.add(message.at, message.now, local);
        this.#saves?.heard(message.at);
        for (const { base } of this.#flying.filter((f) => f.at < message.at - SURE_MS)) Object.assign(this.#base, base);
        this.#flying = this.#flying.filter((f) => f.at >= message.at - SURE_MS);
        break;
      case "purse":
        // Before the shop shows it as theirs: what they put on then is seen by the others.
        this.#saves?.own(message.purse.owned);
        this.#purse?.receive(message.purse);
        break;
      case "deal":
        this.#purse?.dealt(message.kind, message.id, message.end);
        break;
      // For the places being tried (trial/shared.ts).
      case "course":
      case "renew":
        break;
    }
  }

  /** After the game moved you, before it draws. `local`: the moment this frame shows. `playing`: connected, and heard. */
  frame(local: number, dt: number, playing: boolean): void {
    if (playing && this.#me) this.#tell(this.#me, this.#stage.mine(), local);
    const now = this.#clock.now(local);
    for (const [id, other] of this.#others) this.#show(id, other, now, local, dt);
  }

  /** You no longer move, as far as this page can tell: it is hidden, or the game carries you. Moving, it would have to go on sending. */
  rest(local: number): void {
    if (!this.#me || !this.#was || this.#was.motion === "still" || this.#warpDue) return;
    const pose: Pose = { ...this.#was, motion: "still" };
    if (this.#send({ t: "move", n: this.#me.back, at: this.#stamp(local), pose: toWire(pose) })) this.#was = pose;
  }

  /** What the others see of a skin: the server refuses a piece it doesn't know to be yours. */
  #look(skin: unknown): Look {
    return this.#saves?.shown(skin) ?? toLook(skin);
  }

  /** Another machine may have changed the account since: this page takes it, except for what it changed itself and couldn't say. */
  #catchUp(account: GameAccount | null, figures: boolean): void {
    const mine = this.#stage.mine();
    const kept = this.#saves?.begin(account, figures);
    this.#flying = [];
    if (!account) return;
    this.#purse?.own({ piece: account.owned, pet: account.pets, emote: account.emotes });
    if (this.#saves?.account) for (const { kind, id, at } of account.found) this.#stage.book(kind, id, at);
    const theirs: Theirs = { ...kept };
    if (account.look) {
      const [here, there] = [lookText(this.#look(mine.skin)), lookText(account.look)];
      if (here !== there && (this.#base.look === undefined || here === this.#base.look)) theirs.look = account.look;
      this.#base.look = there;
    }
    // Without notes it was never really used: no pet is then no choice.
    if (account.pet !== null || account.notes) {
      if (mine.pet !== account.pet && (this.#base.pet === undefined || mine.pet === this.#base.pet)) theirs.pet = account.pet;
      this.#base.pet = account.pet;
    }
    // Put away while nobody could hear it.
    if (account.pet !== null && mine.pet === null && theirs.pet === undefined) this.#told.pet = undefined;
    if (Object.keys(theirs).length) this.#stage.adopt(theirs);
  }

  #playing(): void {
    if (this.#me) this.#stage.playing(new Set([this.#me.memberId, ...[...this.#others.values()].map((o) => o.memberId)]));
  }

  #stamp(local: number): number {
    return Math.max(0, Math.round(this.#clock.now(local)));
  }

  #join({ id, memberId, name, pose, look, pet, seat, emote }: WirePlayer): void {
    this.#others.set(id, { memberId, name, track: new Track(fromWire(pose)), look, pet, petPlays: false, seat, emote, joined: emote, shown: { look: null, pet: null, seat: null, emote: null } });
  }

  #drop(id: number): void {
    if (this.#others.get(id)?.shown.look) this.#stage.drop(id);
    this.#others.delete(id);
  }

  #tell(me: { id: number; back: number }, mine: Mine, local: number): void {
    if (mine.away) this.rest(local);
    else this.#walk(me, mine.pose, local, this.#stamp(local));
    // The server only believes what you find where it knows you stand.
    if (!mine.away && !this.#warpDue) this.#saves?.claim(this.#send);
    this.#saves?.tell(this.#send, local);
    const told = this.#told;
    const say = (message: ClientMessage) => this.#signs.take(local) && this.#send(message);
    this.#purse?.tell(say, local);
    if (mine.skin !== told.skin && say({ t: "look", look: this.#look(mine.skin) })) {
      told.skin = mine.skin;
      this.#flying.push({ at: local, base: { look: lookText(this.#look(mine.skin)) } });
    }
    if (mine.pet !== told.pet && say({ t: "pet", pet: mine.pet })) {
      told.pet = mine.pet;
      this.#flying.push({ at: local, base: { pet: mine.pet } });
    }
    if (mine.petPlayedAt > told.petPlayedAt && mine.pet === told.pet && say({ t: "pet", pet: mine.pet })) told.petPlayedAt = mine.petPlayedAt;
    if (mine.seat !== told.seat && say({ t: "sit", seat: mine.seat })) told.seat = mine.seat;
    if (mine.emote !== told.emote) {
      const emote = mine.emote && { id: mine.emote.id, at: this.#stamp(mine.emote.since) };
      if (say({ t: "emote", emote })) told.emote = mine.emote;
    }
  }

  /** Where we stand, stamped with the moment it was true. */
  #walk(me: { id: number; back: number }, here: Pose, local: number, at: number): void {
    if (this.#was && !samePlace(this.#was, here)) this.#warpDue = true;
    this.#was = here;
    const pose = toWire(here);
    const now = `${me.id} ${pose.join()}`;
    if (this.#warpDue) {
      if (local - this.#warpAt < WARP_GAP_MS || !this.#send({ t: "warp", n: me.back, at, pose })) return;
      this.#warpDue = false;
      this.#warpAt = local;
    } else {
      // Standing says nothing. Moving goes on even on the spot, against a wall: a silence is then the network's.
      if ((now === this.#sent && here.motion === "still") || local < this.#due - 1) return;
      if (!this.#send({ t: "move", n: me.back, at, pose })) return;
    }
    this.#sent = now;
    // On average a tick apart, whatever the screen's pace; 1 ms early is on time.
    this.#due = Math.max(this.#due, local - TICK_MS) + TICK_MS;
  }

  #show(id: number, other: Other, now: number, local: number, dt: number): void {
    const { look, shown } = other;
    if (!look) return;
    if (look !== shown.look) this.#stage.dress(id, other.name, look);
    shown.look = look;
    if (other.seat !== shown.seat) this.#stage.sit(id, other.seat);
    shown.seat = other.seat;
    const { pose, lived } = other.track.at(local);
    this.#stage.place(id, pose, dt, lived / 1000);
    if (other.pet !== shown.pet) this.#stage.pet(id, other.pet);
    shown.pet = other.pet;
    if (other.petPlays) this.#stage.petPlays(id);
    other.petPlays = false;
    const { emote } = other;
    if (emote !== shown.emote) this.#stage.emote(id, emote?.id ?? null, emote ? Math.max(0, now - emote.at) / 1000 : 0, emote === other.joined);
    shown.emote = emote;
  }
}
