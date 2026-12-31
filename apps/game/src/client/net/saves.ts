import { gameAccount, gameNotes, gameOptions, lookSchema, PET_NEEDS, type GameAccount, type GameNotes, type GameOptions } from "@archive-9/game-protocol/account";
import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { ownLook, toLook, type Look } from "@archive-9/game-protocol/look";
import { standsAt, type FoundKind } from "@archive-9/game-protocol/places";

// Where the game keeps what it remembers, under the three names it always used. With an account, what the server knows comes from it
// and goes to it; the browser only keeps the rest: the purse and what was bought (until the shop takes payments), and the settings
// that are still being tried. Without one (a trial, development, a site that keeps none), the browser keeps everything.

export type SaveName = "a9-progress" | "a9-garde" | "a9-opts";
type Json = Record<string, unknown>;
type Send = (message: ClientMessage) => boolean;

const BOOKS = { zone: "zones", sub: "subs", secret: "secrets", archive: "archives" } as const satisfies Record<FoundKind, string>;
const KINDS = Object.keys(BOOKS) as FoundKind[];
/** Options and notes leave no more often than this: a fader being dragged is one change. */
const SEND_MS = 1_000;
/** What was sent this long before a ping had left before it: a frame's own time may be a little behind. */
export const SURE_MS = 1_000;
const NOTHING: GameNotes = { entered: false, photo: null, finales: {}, petKey: null, playedS: 0, walkedM: 0 };

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const objectOf = (value: unknown): Json => (isObject(value) ? value : {});
const parse = (text: string | null): Json => {
  try {
    return objectOf(JSON.parse(text ?? "{}"));
  } catch {
    return {};
  }
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The same text for the same look, wherever it comes from. */
export const lookText = (look: Look) => JSON.stringify(lookSchema.parse(look));
/** Field by field: what changed here since `base` stays, the rest is theirs. */
function merged(mine: Json, base: Json, theirs: Json): Json {
  return Object.fromEntries([...new Set([...Object.keys(mine), ...Object.keys(theirs)])].map((key) => [key, same(mine[key], base[key]) ? theirs[key] : mine[key]]));
}
const keyOf = (kind: string, id: string) => `${kind} ${id}`;

/** What the account may hold of the page's options: the rest stays here. */
function pickOptions(from: Json): GameOptions {
  const kept = Object.entries(gameOptions.shape).flatMap(([key, shape]) => {
    const read = shape.safeParse(from[key]);
    return read.success && read.data !== undefined ? [[key, read.data]] : [];
  });
  return Object.fromEntries(kept) as GameOptions;
}

export class Saves {
  #account: GameAccount | null = null;
  /** The paid pieces the server knows to be theirs. */
  #owned: ReadonlySet<string> = new Set();
  /** What the server confirmed, and what it hasn't answered yet: `sent` on the connection under way. */
  readonly #known = new Set<string>();
  readonly #claims = new Map<string, { kind: FoundKind; id: string; sent: boolean }>();
  #notes = NOTHING;
  #options: GameOptions | null = null;
  readonly #due = new Set<"options" | "notes">();
  /** What the server has, as far as this page knows: a difference is a change made here. */
  #base: { options: GameOptions | null; notes: GameNotes } = { options: null, notes: NOTHING };
  /** Sent, and maybe lost with the connection. */
  #flying: { at: number; base: Partial<{ options: GameOptions; notes: GameNotes }> }[] = [];
  #sentAt = -Infinity;

  /** Null: this browser keeps it all. */
  use(account: GameAccount | null): void {
    this.#account = account;
    this.#owned = new Set(account?.owned);
    this.#notes = account?.notes ?? NOTHING;
    this.#options = account?.options ?? null;
    this.#base = { options: this.#options, notes: this.#notes };
    this.#flying = [];
    this.#due.clear();
    this.#known.clear();
    for (const { kind, id } of account?.found ?? []) this.#known.add(keyOf(kind, id));
  }

  get account(): boolean {
    return this.#account !== null;
  }

  /** The first time someone comes in with an account, their character and their Options come from the browser they had them in. Never what they found. A look alone may come from a page that was open before the accounts were. */
  get #first(): boolean {
    return this.#account !== null && this.#account.notes === null;
  }

  /** The look and the pet it had when the page opened. Undefined: none was ever kept. */
  get worn(): { look: GameAccount["look"] | undefined; pet: GameAccount["pet"] | undefined } {
    return { look: this.#account?.look ?? undefined, pet: this.#first ? (this.#account?.pet ?? undefined) : this.#account?.pet };
  }

  /** A skin as the others may see it: without the pieces bought in this browser, which the server doesn't know until the shop takes payments. */
  shown(skin: unknown): Look {
    const look = toLook(skin);
    return this.#account ? ownLook(look, this.#owned) : look;
  }

  read(name: SaveName): string | null {
    const text = local.get(name);
    const account = this.#account;
    if (!account) return text;
    const here = parse(text);
    const notes = this.#notes;
    switch (name) {
      case "a9-progress": {
        const books = Object.fromEntries(KINDS.map((kind) => [BOOKS[kind], Object.fromEntries(account.found.filter((f) => f.kind === kind).map((f) => [f.id, f.at]))]));
        const { finales, petKey, playedS, walkedM } = notes;
        const { pet } = account;
        const shop = isObject(here.shop) || pet ? { shop: { ...withPet(objectOf(here.shop), pet), ...(this.#first && !pet ? {} : { pet }) } } : {};
        return JSON.stringify({ v: 1, ...books, finales, playedS, walkedM, ...(petKey === null ? {} : { petKey }), ...shop });
      }
      case "a9-garde": {
        const { res, worn } = here;
        const owned = this.#owned.size ? [...new Set([...(Array.isArray(here.owned) ? (here.owned as unknown[]) : []), ...this.#owned])] : here.owned;
        // What they wear here, as long as it is the account's look with what this browser bought.
        const skin = account.look && isObject(worn) && lookText(this.shown(worn)) === lookText(account.look) ? worn : account.look;
        if (!this.#first) return JSON.stringify({ skin: skin ?? undefined, owned, res, avatar: notes.avatar, entree: notes.entered, ia: notes.photo === null ? undefined : notes.photo ? "yes" : "no" });
        this.#garde(here);
        // These come from the browser: anything the account gets elsewhere meanwhile wins over them.
        this.#base.notes = this.#notes;
        return account.look ? JSON.stringify({ ...here, skin: account.look }) : text;
      }
      case "a9-opts": {
        if (this.#options) return JSON.stringify({ ...here, ...this.#options, mix: this.#options.mix ?? {}, v: 4, mixV: 2 });
        if (text !== null) {
          this.#choose(here);
          this.#base.options = this.#options;
        }
        return text;
      }
    }
  }

  keep(name: SaveName, text: string): void {
    if (!this.#account) {
      local.set(name, text);
      return;
    }
    const all = parse(text);
    const here = parse(local.get(name));
    switch (name) {
      case "a9-progress":
        for (const kind of KINDS)
          for (const id of Object.keys(objectOf(all[BOOKS[kind]]))) {
            const key = keyOf(kind, id);
            if (!this.#known.has(key) && !this.#claims.has(key)) this.#claims.set(key, { kind, id, sent: false });
          }
        this.#note({ finales: objectOf(all.finales), petKey: (all.petKey ?? null) as GameNotes["petKey"], playedS: Number(all.playedS), walkedM: Number(all.walkedM) });
        local.set(name, JSON.stringify({ ...here, shop: all.shop }));
        break;
      case "a9-garde":
        // The character itself leaves with what the others see of you.
        this.#garde(all);
        // The first time, all of it stays here too until the account has it: the game's server may be down.
        local.set(name, JSON.stringify({ ...(this.#first ? { ...here, ...all } : {}), owned: all.owned, res: all.res, ...(isObject(all.skin) && lookText(toLook(all.skin)) !== lookText(this.shown(all.skin)) ? { worn: toLook(all.skin) } : {}) }));
        break;
      case "a9-opts":
        this.#choose(all);
        local.set(name, JSON.stringify({ ...here, ...Object.fromEntries(Object.entries(all).filter(([key]) => !(key in gameOptions.shape))) }));
        break;
    }
  }

  #garde(save: Json): void {
    this.#note({ ...(typeof save.avatar === "string" ? { avatar: save.avatar } : {}), entered: save.entree === true, photo: save.ia === "yes" ? true : save.ia === "no" ? false : null });
  }

  #note(more: Partial<GameNotes>): void {
    const read = gameNotes.safeParse({ ...this.#notes, ...more });
    // One the server would refuse would end the connection.
    if (!read.success) {
      console.error("notes not kept:", read.error.message);
      return;
    }
    if (JSON.stringify(read.data) === JSON.stringify(this.#notes)) return;
    this.#notes = read.data;
    this.#due.add("notes");
  }

  #choose(options: Json): void {
    const next = pickOptions(options);
    if (JSON.stringify(next) === JSON.stringify(this.#options)) return;
    this.#options = next;
    this.#due.add("options");
  }

  /** Whether something counts as found from there. The browser takes the game's word, the server doesn't. */
  counts(kind: FoundKind, id: string, at: { x: number; y: number; z: number }): boolean {
    return !this.#account || standsAt(kind, id, at, new Map());
  }

  /**
   * A connection opens: what it hasn't confirmed is said again, and what was changed on another machine meanwhile is taken.
   * Returns the Options and the notes the page must now hold, null when it keeps its own.
   */
  begin(theirs: GameAccount | null): { options: GameOptions | null; notes: GameNotes } | null {
    for (const claim of this.#claims.values()) claim.sent = false;
    for (const { kind, id } of theirs?.found ?? []) this.settle(kind, id, true);
    this.#flying = [];
    if (!this.#account || !theirs) return null;
    this.#owned = new Set(theirs.owned);
    if (theirs.options) {
      const { options: base } = this.#base;
      this.#options = base && this.#options ? pickOptions(merged(this.#options, base, theirs.options)) : theirs.options;
    }
    if (theirs.notes) this.#notes = bothNotes(this.#notes, this.#base.notes, theirs.notes);
    this.#due.clear();
    if (this.#options && !same(this.#options, theirs.options)) this.#due.add("options");
    if (!same(this.#notes, theirs.notes)) this.#due.add("notes");
    this.#base = { options: theirs.options ?? this.#base.options, notes: theirs.notes ?? this.#base.notes };
    return { options: this.#options, notes: this.#notes };
  }

  /** The server answered a ping that left then: it has read what was sent before it. */
  heard(at: number): void {
    for (const { base } of this.#flying.filter((f) => f.at < at - SURE_MS)) Object.assign(this.#base, base);
    this.#flying = this.#flying.filter((f) => f.at >= at - SURE_MS);
  }

  /** The server's answer. */
  settle(kind: FoundKind, id: string, theirs: boolean): void {
    this.#claims.delete(keyOf(kind, id));
    if (theirs) this.#known.add(keyOf(kind, id));
    else this.#known.delete(keyOf(kind, id));
  }

  /** What was found since: once the server knows where you stand. */
  claim(send: Send): void {
    for (const claim of this.#claims.values()) {
      if (claim.sent) continue;
      if (!send({ t: "found", kind: claim.kind, id: claim.id })) return;
      claim.sent = true;
    }
  }

  /** Options and notes, `now` on the page's clock. Infinity: right away, the page is closing. */
  tell(send: Send, now: number): void {
    if (!this.#due.size || now - this.#sentAt < SEND_MS) return;
    if (this.#due.has("options") && this.#options && send({ t: "options", options: this.#options })) this.#left(now, { options: this.#options });
    if (this.#due.has("notes") && send({ t: "notes", notes: this.#notes })) this.#left(now, { notes: this.#notes });
    if (now !== Infinity) this.#sentAt = now;
  }

  #left(at: number, base: Partial<{ options: GameOptions; notes: GameNotes }>): void {
    for (const what of Object.keys(base) as (keyof typeof base)[]) this.#due.delete(what);
    this.#flying.push({ at, base });
  }
}

/** Two pages' notes: what was seen on either was seen, and time only grows. */
function bothNotes(mine: GameNotes, base: GameNotes, theirs: GameNotes): GameNotes {
  return gameNotes.parse({
    ...merged(mine, base, theirs),
    entered: mine.entered || theirs.entered,
    finales: { ...mine.finales, ...theirs.finales },
    playedS: Math.max(mine.playedS, theirs.playedS),
    walkedM: Math.max(mine.walkedM, theirs.walkedM),
  });
}

/** The pet that follows you is yours on every machine, even bought on another: the purse stays in its browser until the shop takes payments. */
function withPet(shop: Json, pet: GameAccount["pet"]): Json {
  if (!pet || PET_NEEDS[pet]) return shop;
  const own = objectOf(shop.own);
  const pets = Array.isArray(own.pet) ? (own.pet as unknown[]) : [];
  return pets.includes(pet) ? shop : { ...shop, own: { emote: [], ...own, pet: [...pets, pet] } };
}

/** The browser's own storage, which may be refused: what goes there then lasts for this visit only. */
const local = {
  get(name: SaveName): string | null {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  set(name: SaveName, text: string): void {
    try {
      localStorage.setItem(name, text);
    } catch {
      /* refused, or full */
    }
  },
};

export const SAVES = new Saves();

/** The site reads one account in a few queries. */
const WAIT_MS = 30_000;

/** Asks the site for this player's game. False when it has one and can't give it: starting without would show them a game that isn't theirs. */
export async function loadSaves(url = "/api/jeu/compte"): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(WAIT_MS) });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      SAVES.use(null);
      return true;
    }
    if (!response.ok) return false;
    const read = gameAccount.safeParse(await response.json());
    if (!read.success) {
      console.error("account:", read.error.message);
      return false;
    }
    SAVES.use(read.data);
    return true;
  } catch (error) {
    console.error("account:", error);
    return false;
  }
}
