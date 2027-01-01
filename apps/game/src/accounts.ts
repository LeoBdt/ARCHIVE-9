import type { GameChange, GameStore, SavedGame } from "@archive-9/db/game-store";
import { gameNotes, gameOptions, lookSchema, PET_NEEDS, type Found, type GameAccount, type GameNotes, type GameOptions } from "@archive-9/game-protocol/account";
import { ownLook, PETS, unowned, type Emote, type Look, type Pet } from "@archive-9/game-protocol/look";
import { housesOf, type FoundKind, type Houses } from "@archive-9/game-protocol/places";
import { fromWire, MOTIONS, toWire, type Pose } from "@archive-9/game-protocol/protocol";
import { HELD_MAX_S, RUN_SPEED } from "@archive-9/game-protocol/rules";
import { rankOf, type ItemKind, type Owned } from "@archive-9/game-protocol/shop";
import { z } from "zod";

/** What changed is written this often: a server that falls loses no more. A discovery doesn't wait. */
export const SAVE_MS = 10_000;

/** The database, or what a test puts in its place. */
export type Store = Pick<GameStore, "enter" | "discover" | "save" | "remaining" | "channels">;

const savedPose = z.tuple([z.int(), z.int(), z.int(), z.int(), z.int().min(0).max(MOTIONS.length - 1)]);
const keyOf = (kind: string, id: string) => `${kind} ${id}`;

/** What the accounts have to say to the game. */
export interface AccountsEvents {
  failed: (error: unknown) => void;
  /** These are in the database now. */
  stored: (account: Account, found: readonly Found[]) => void;
  /** Erased while they were here. */
  gone: (memberId: string) => void;
}

/** A player's own things while they are here, the same for all their windows. */
export class Account {
  readonly memberId: string;
  readonly houses: () => Houses;
  look: Look | null;
  pet: Pet | null;
  options: GameOptions | null;
  notes: GameNotes | null;
  /** Where they last stood, however long ago. */
  pose: Pose | null;
  readonly #found: Map<string, Found>;
  /** What they bought. */
  #owned: Record<ItemKind, ReadonlySet<string>>;
  /** Found, and not in the database yet. */
  #fresh: Found[] = [];
  readonly #changed = new Set<keyof GameChange>();
  /** Played and walked when they came in: from there, both grow no faster than the clock. */
  readonly #start: { at: number; playedS: number; walkedM: number };
  /** Writes follow each other: an older one never lands on a newer one. One more may wait, and takes all that came meanwhile. */
  #running: Promise<void> | null = null;
  #waiting: Promise<void> | null = null;
  /** False for whoever asked to be forgotten: this visit only. */
  readonly kept: boolean;
  readonly #stored: (account: Account, found: readonly Found[]) => void;

  constructor(memberId: string, saved: SavedGame | null, houses: () => Houses, now: number, stored: AccountsEvents["stored"]) {
    this.memberId = memberId;
    this.houses = houses;
    this.kept = saved !== null;
    this.#stored = stored;
    this.#found = new Map((saved?.found ?? []).map(({ kind, id, at }) => [keyOf(kind, id), { kind: kind as FoundKind, id, at: at.toISOString() }]));
    this.#owned = { piece: new Set(saved?.owned), pet: new Set(saved?.pets), emote: new Set(saved?.emotes) };
    const look = lookSchema.safeParse(saved?.look).data;
    // Saved before this was checked: what isn't theirs comes off.
    this.look = look ? ownLook(look, this.#owned.piece) : null;
    const pet = PETS.find((id) => id === saved?.pet) ?? null;
    this.pet = this.mayHave(pet) ? pet : null;
    this.options = gameOptions.safeParse(saved?.options).data ?? null;
    this.notes = gameNotes.safeParse(saved?.notes).data ?? null;
    const pose = savedPose.safeParse(saved?.pose).data;
    this.pose = pose ? fromWire(pose) : null;
    this.#start = { at: now, playedS: this.notes?.playedS ?? 0, walkedM: this.notes?.walkedM ?? 0 };
  }

  /** As their page is told of it: without what the database doesn't have yet, or it would never be said again. */
  toPage(): GameAccount {
    const { look, pet, options, notes } = this;
    return { found: [...this.#found.values()].filter((f) => !this.#fresh.includes(f)), owned: [...this.#owned.piece], pets: [...this.#owned.pet], emotes: [...this.#owned.emote], look, pet, options, notes };
  }

  has(kind: FoundKind, id: string): Found | undefined {
    return this.#found.get(keyOf(kind, id));
  }

  /** Found, but only here so far. */
  isFresh(found: Found): boolean {
    return this.#fresh.includes(found);
  }

  /** Something they didn't have. `stored` says when it is in the database. */
  discover(kind: FoundKind, id: string, now: number): Found {
    const found = { kind, id, at: new Date(now).toISOString() };
    this.#found.set(keyOf(kind, id), found);
    if (this.kept) this.#fresh.push(found);
    return found;
  }

  /** What the database says is theirs, once a purchase is paid. */
  own(owned: Owned): void {
    this.#owned = { piece: new Set(owned.piece), pet: new Set(owned.pet), emote: new Set(owned.emote) };
  }

  /** False for a pet they didn't buy, or that comes with discoveries they haven't made. */
  mayHave(pet: Pet | null): boolean {
    if (!pet) return true;
    const needs = PET_NEEDS[pet];
    return needs ? needs.ids.every((id) => this.has(needs.kind, id)) : this.#owned.pet.has(pet);
  }

  /** False for an emote that is for sale and not theirs. */
  mayPlay(emote: Emote): boolean {
    return rankOf("emote", emote) === null || this.#owned.emote.has(emote);
  }

  /** False for a look with a paid piece they don't own. */
  mayWear(look: Look): boolean {
    return unowned(look, this.#owned.piece).length === 0;
  }

  change(what: Partial<Pick<Account, "look" | "pet" | "options" | "pose">>): void {
    Object.assign(this, what);
    for (const key of Object.keys(what)) this.#changed.add(key as keyof GameChange);
  }

  note(notes: GameNotes, now: number): void {
    // A page that was cut off counts on for as long as a slow network explains.
    const seconds = (now - this.#start.at) / 1000 + HELD_MAX_S;
    const grown = (key: "playedS" | "walkedM", most: number) => Math.max(this.notes?.[key] ?? 0, Math.min(notes[key], this.#start[key] + most));
    // What was seen once stays seen, whatever an older page says.
    this.notes = { ...notes, entered: notes.entered || this.notes?.entered === true, finales: { ...notes.finales, ...this.notes?.finales }, playedS: grown("playedS", seconds), walkedM: grown("walkedM", seconds * RUN_SPEED) };
    this.#changed.add("notes");
  }

  /** Puts what is new in the database. What fails is tried again the next time. */
  write(store: Store): Promise<void> {
    if (this.#waiting) return this.#waiting;
    if (!this.#running) return this.#run(store);
    this.#waiting = this.#running
      .catch(() => undefined)
      .then(() => {
        this.#waiting = null;
        return this.#run(store);
      });
    return this.#waiting;
  }

  #run(store: Store): Promise<void> {
    const run = this.#write(store).finally(() => {
      this.#running = null;
    });
    this.#running = run;
    return run;
  }

  async #write(store: Store): Promise<void> {
    if (!this.kept) return;
    const fresh = [...this.#fresh];
    if (fresh.length) {
      await store.discover(this.memberId, fresh.map(({ kind, id, at }) => ({ kind, id, at: new Date(at) })));
      this.#fresh = this.#fresh.filter((f) => !fresh.includes(f));
      this.#stored(this, fresh);
    }
    const keys = [...this.#changed];
    if (!keys.length) return;
    this.#changed.clear();
    const { look, pet, options, notes, pose } = this;
    const now: Record<keyof GameChange, unknown> = { look, pet, options, notes, pose: pose && toWire(pose) };
    try {
      await store.save(this.memberId, Object.fromEntries(keys.map((k) => [k, now[k]])));
    } catch (error) {
      for (const key of keys) this.#changed.add(key);
      throw error;
    }
  }
}

/** Everyone's account while they play. */
export class Accounts {
  readonly #store: Store;
  readonly #events: AccountsEvents;
  readonly #open = new Map<string, { account: Promise<Account>; loaded: Account | null; windows: number }>();
  #checking = false;
  #houses: Houses = new Map();
  readonly #saving: ReturnType<typeof setInterval>;

  constructor(store: Store, events: AccountsEvents) {
    this.#store = store;
    this.#events = events;
    this.#saving = setInterval(() => {
      void this.save();
      void this.#check();
    }, SAVE_MS);
    this.#saving.unref();
  }

  /** One more window of theirs. Throws when the database can't be read: they come in with their game, or not at all. */
  async open(memberId: string, now: number): Promise<Account> {
    // A channel opened since the last entry has a house on the page that comes in.
    this.#houses = housesOf(await this.#store.channels());
    const entry = this.#open.get(memberId) ?? { account: this.#store.enter(memberId).then((saved) => new Account(memberId, saved, () => this.#houses, now, this.#events.stored)), loaded: null, windows: 0 };
    this.#open.set(memberId, entry);
    entry.windows++;
    try {
      return (entry.loaded = await entry.account);
    } catch (error) {
      this.#open.delete(memberId);
      throw error;
    }
  }

  /** Whoever plays now. Null for the others. */
  here(memberId: string): Account | null {
    const entry = this.#open.get(memberId);
    return entry && entry.windows > 0 ? entry.loaded : null;
  }

  /** That window is gone. */
  async close(account: Account): Promise<void> {
    const entry = this.#open.get(account.memberId);
    // Erased meanwhile: a new one may have taken its place.
    if (entry?.loaded !== account) return;
    entry.windows--;
    await this.write(account.memberId);
  }

  /** Puts what is new in the database. Nobody's account stays here once it is written and their last window closed. */
  async write(memberId: string): Promise<void> {
    const entry = this.#open.get(memberId);
    if (!entry) return;
    try {
      await (await entry.account).write(this.#store);
      if (entry.windows === 0 && this.#open.get(memberId) === entry) this.#open.delete(memberId);
    } catch (error) {
      this.#events.failed(error);
    }
  }

  async save(): Promise<void> {
    await Promise.all([...this.#open.keys()].map((memberId) => this.write(memberId)));
  }

  /** Lets go of whoever was erased since: nothing of theirs stays in memory either. */
  async #check(): Promise<void> {
    if (this.#checking) return;
    const here = [...this.#open].flatMap(([memberId, { loaded }]) => (loaded?.kept ? [[memberId, loaded] as const] : []));
    if (!here.length) return;
    this.#checking = true;
    try {
      const remaining = await this.#store.remaining(here.map(([memberId]) => memberId));
      for (const [memberId, account] of here) {
        if (remaining.has(memberId) || this.#open.get(memberId)?.loaded !== account) continue;
        this.#open.delete(memberId);
        this.#events.gone(memberId);
      }
    } catch (error) {
      this.#events.failed(error);
    } finally {
      this.#checking = false;
    }
  }

  stop(): Promise<void> {
    clearInterval(this.#saving);
    return this.save();
  }
}
