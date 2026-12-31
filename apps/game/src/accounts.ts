import type { GameChange, GameStore, SavedGame } from "@archive-9/db/game-store";
import { gameNotes, gameOptions, lookSchema, PET_NEEDS, type Found, type GameNotes, type GameOptions } from "@archive-9/game-protocol/account";
import { PETS, type Look, type Pet } from "@archive-9/game-protocol/look";
import { housesOf, type FoundKind, type Houses } from "@archive-9/game-protocol/places";
import { fromWire, MOTIONS, toWire, type Pose } from "@archive-9/game-protocol/protocol";
import { HELD_MAX_S, RUN_SPEED } from "@archive-9/game-protocol/rules";
import { z } from "zod";

/** What changed is written this often: a server that falls loses no more. A discovery doesn't wait. */
export const SAVE_MS = 10_000;

/** The database, or what a test puts in its place. */
export type Store = Omit<GameStore, "close">;

const savedPose = z.tuple([z.int(), z.int(), z.int(), z.int(), z.int().min(0).max(MOTIONS.length - 1)]);
const keyOf = (kind: string, id: string) => `${kind} ${id}`;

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
  /** Found, and not in the database yet. */
  #fresh: Found[] = [];
  readonly #changed = new Set<keyof GameChange>();
  /** Played and walked when they came in: from there, both grow no faster than the clock. */
  readonly #start: { at: number; playedS: number; walkedM: number };
  /** Writes follow each other: an older one never lands on a newer one. */
  #writing: Promise<void> = Promise.resolve();
  #kept: boolean;

  constructor(memberId: string, saved: SavedGame | null, houses: () => Houses, now: number) {
    this.memberId = memberId;
    this.houses = houses;
    this.#kept = saved !== null;
    this.#found = new Map((saved?.found ?? []).map(({ kind, id, at }) => [keyOf(kind, id), { kind: kind as FoundKind, id, at: at.toISOString() }]));
    this.look = lookSchema.safeParse(saved?.look).data ?? null;
    this.pet = PETS.find((id) => id === saved?.pet) ?? null;
    this.options = gameOptions.safeParse(saved?.options).data ?? null;
    this.notes = gameNotes.safeParse(saved?.notes).data ?? null;
    const pose = savedPose.safeParse(saved?.pose).data;
    this.pose = pose ? fromWire(pose) : null;
    this.#start = { at: now, playedS: this.notes?.playedS ?? 0, walkedM: this.notes?.walkedM ?? 0 };
  }

  get found(): Found[] {
    return [...this.#found.values()];
  }

  has(kind: FoundKind, id: string): Found | undefined {
    return this.#found.get(keyOf(kind, id));
  }

  /** The first time only: the date never changes. */
  discover(kind: FoundKind, id: string, now: number): Found {
    const known = this.has(kind, id);
    if (known) return known;
    const found = { kind, id, at: new Date(now).toISOString() };
    this.#found.set(keyOf(kind, id), found);
    this.#fresh.push(found);
    return found;
  }

  /** False for a pet that comes with discoveries they haven't made. One that is bought goes through: the purse isn't here yet (plan step 6). */
  mayHave(pet: Pet | null): boolean {
    const needs = pet && PET_NEEDS[pet];
    return !needs || needs.ids.every((id) => this.has(needs.kind, id));
  }

  change(what: Partial<Pick<Account, "look" | "pet" | "options" | "pose">>): void {
    Object.assign(this, what);
    for (const key of Object.keys(what)) this.#changed.add(key as keyof GameChange);
  }

  note(notes: GameNotes, now: number): void {
    // A page that was cut off counts on for as long as a slow network explains.
    const seconds = (now - this.#start.at) / 1000 + HELD_MAX_S;
    const grown = (key: "playedS" | "walkedM", most: number) => Math.max(this.notes?.[key] ?? 0, Math.min(notes[key], this.#start[key] + most));
    this.notes = { ...notes, playedS: grown("playedS", seconds), walkedM: grown("walkedM", seconds * RUN_SPEED) };
    this.#changed.add("notes");
  }

  /** Puts what is new in the database. What fails is tried again the next time. */
  write(store: Store): Promise<void> {
    const next = this.#writing.then(() => this.#write(store));
    this.#writing = next.catch(() => undefined);
    return next;
  }

  async #write(store: Store): Promise<void> {
    if (!this.#kept) return;
    const fresh = [...this.#fresh];
    if (fresh.length) {
      await store.discover(this.memberId, fresh.map(({ kind, id, at }) => ({ kind, id, at: new Date(at) })));
      this.#fresh = this.#fresh.filter((f) => !fresh.includes(f));
    }
    const keys = [...this.#changed];
    if (!keys.length) return;
    this.#changed.clear();
    const { look, pet, options, notes, pose } = this;
    const now: Record<keyof GameChange, unknown> = { look, pet, options, notes, pose: pose && toWire(pose) };
    try {
      this.#kept = await store.save(this.memberId, Object.fromEntries(keys.map((k) => [k, now[k]])));
    } catch (error) {
      for (const key of keys) this.#changed.add(key);
      throw error;
    }
  }
}

/** Everyone's account while they play. */
export class Accounts {
  readonly #store: Store;
  readonly #onError: (error: unknown) => void;
  readonly #open = new Map<string, { account: Promise<Account>; windows: number }>();
  #houses: Houses = new Map();
  readonly #saving: ReturnType<typeof setInterval>;

  constructor(store: Store, onError: (error: unknown) => void) {
    this.#store = store;
    this.#onError = onError;
    this.#saving = setInterval(() => void this.save(), SAVE_MS);
    this.#saving.unref();
  }

  /** One more window of theirs. Throws when the database can't be read: they come in with their game, or not at all. */
  async open(memberId: string, now: number): Promise<Account> {
    // A channel opened since the last entry has a house on the page that comes in.
    this.#houses = housesOf(await this.#store.channels());
    const entry = this.#open.get(memberId) ?? { account: this.#store.enter(memberId).then((saved) => new Account(memberId, saved, () => this.#houses, now)), windows: 0 };
    this.#open.set(memberId, entry);
    entry.windows++;
    try {
      return await entry.account;
    } catch (error) {
      this.#open.delete(memberId);
      throw error;
    }
  }

  /** That window is gone. */
  async close(memberId: string): Promise<void> {
    const entry = this.#open.get(memberId);
    if (!entry) return;
    entry.windows--;
    await this.write(memberId);
  }

  /** Puts what is new in the database. Nobody's account stays here once it is written and their last window closed. */
  async write(memberId: string): Promise<void> {
    const entry = this.#open.get(memberId);
    if (!entry) return;
    try {
      await (await entry.account).write(this.#store);
      if (entry.windows === 0 && this.#open.get(memberId) === entry) this.#open.delete(memberId);
    } catch (error) {
      this.#onError(error);
    }
  }

  async save(): Promise<void> {
    await Promise.all([...this.#open.keys()].map((memberId) => this.write(memberId)));
  }

  stop(): Promise<void> {
    clearInterval(this.#saving);
    return this.save();
  }
}
