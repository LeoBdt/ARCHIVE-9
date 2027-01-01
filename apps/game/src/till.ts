import type { GameMove, GameStore, LeavingMove } from "@archive-9/db/game-store";
import { ITEM_NAMES } from "@archive-9/game-protocol/item-names";
import { priceOf, PRICES, REWARDS, type DealEnd, type ItemKind, type Purse, type PurseMove, type RewardKind } from "@archive-9/game-protocol/shop";
import { createHash, randomUUID } from "node:crypto";
import type { Roy } from "./roy.ts";

/** What waits is looked at this often. */
export const SWEEP_MS = 5_000;
/** A movement being sent belongs to its server for this long: two sendings and a reading of 10 pages, 4 s each, and a margin. */
export const HOLD_MS = 60_000;
/** An answer that doesn't come is asked for again after 5 s, 10 s, 20 s… up to this. An empty bank too. */
export const AGAIN_MAX_MS = 10 * 60_000;
/** A purchase still without an answer after this is sent no more: the player's own list at the service says how it ended. */
export const GIVE_UP_MS = 10 * 60_000;
/** A balance read this recently is believed when the purse is opened. */
export const BALANCE_FRESH_MS = 5_000;
/** A server that stops waits this long for what it sent. What is left, the next one finishes. */
const STOP_MS = 3_000;
/** As many at each look: one at a time, they take a few seconds at most when the service answers. */
const SWEEP_COUNT = 20;

export type TillStore = Pick<GameStore, "owe" | "order" | "leave" | "settle" | "refuse" | "postpone" | "due" | "purse">;

export interface TillDeps {
  store: TillStore;
  /** Null: no key. Rewards are written all the same, and paid once there is one. */
  roy: Roy | null;
  /** Something of theirs changed: what they own, or their ROY. */
  changed: (memberId: string, purse: Purse) => void;
  /** Whether they play now: nobody else's balance is read. */
  here: (memberId: string) => boolean;
  log?: (what: Record<string, unknown>, text: string) => void;
  now?: () => number;
}

/**
 * The number of a reward, always the same for a member and a thing. So even if our database forgot it was paid (an erased player who
 * comes back), the ROY service knows it, and doesn't pay twice.
 */
export function rewardId(memberId: string, kind: RewardKind, id: string): string {
  const hash = createHash("sha256").update(`archive-9 game reward ${memberId} ${kind} ${id}`).digest();
  // A UUID of version 8: made from our own data.
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x80;
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80;
  const hex = hash.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join("-");
}

const KINDS: Record<ItemKind, [what: string, bought: string]> = { piece: ["Tenue", "achetée"], emote: ["Émote", "achetée"], pet: ["Familier", "acheté"] };
/** 200 characters at most there, and anyone may read it on the page of transactions: a secret's name is a hint, so it stays here. */
export function reasonOf({ way, kind, id }: Pick<GameMove, "way" | "kind" | "id">): string {
  if (way === "reward") return kind === "secret" ? "Secret trouvé dans le jeu d'ARCHIVE-9" : "Première lettre remise dans le jeu d'ARCHIVE-9";
  const [what, bought] = KINDS[kind as ItemKind];
  // Taken off the shop since it was asked for: its name here is all that is left.
  return `${what} « ${ITEM_NAMES[kind as ItemKind][id] ?? id} » ${bought} dans le jeu d'ARCHIVE-9`;
}

/**
 * Purchases and rewards. Each is written with its number, sent, and only counts once the ROY service said it is applied; then what was
 * bought is given in the same transaction that says so. Whatever stops in between (an answer lost, this server, the database) leaves it
 * waiting, and it is sent again with the same number, which the service applies once. A purchase isn't for ever: past `GIVE_UP_MS`, it is
 * given if the service has it among theirs, and refused for good if not.
 */
export class Till {
  readonly #deps: Required<TillDeps>;
  readonly #running = new Map<string, Promise<DealEnd>>();
  readonly #balances = new Map<string, { at: number; balance: number | null; shop: Purse["shop"] }>();
  readonly #reading = new Map<string, Promise<void>>();
  readonly #sweeping: ReturnType<typeof setInterval>;
  #busy: Promise<void> | null = null;
  /** Something may wait since the last look began. */
  #asked = false;
  /** The last sending got no answer. */
  #silent = false;
  #stopped = false;

  constructor(deps: TillDeps) {
    this.#deps = { log: () => undefined, now: () => performance.now(), ...deps };
    this.#sweeping = setInterval(() => void this.sweep(), SWEEP_MS);
    this.#sweeping.unref();
  }

  /** What they won, by its names in the game. Written once each, whatever is said again. */
  async won(memberId: string, rewards: readonly { kind: RewardKind; id: string }[]): Promise<void> {
    await this.#deps.store.owe(memberId, rewards.map(({ kind, id }) => ({ move: rewardId(memberId, kind, id), kind, id, amount: REWARDS[kind] })));
    void this.sweep();
  }

  async buy(memberId: string, kind: ItemKind, id: string, shown: number): Promise<DealEnd> {
    const { store, roy, log } = this.#deps;
    const price = priceOf(kind, id);
    if (price === null) return "unsold";
    if (!roy) return "closed";
    if (price !== shown) return "price";
    if (this.#stopped) return "down";
    try {
      // Nothing is written for a purchase that can't be: a service that is down or a purse too small says so at once.
      await this.#read(memberId, BALANCE_FRESH_MS);
      if ((this.#balances.get(memberId)?.balance ?? 0) < price) await this.#read(memberId, 0);
      const { shop, balance } = this.#balances.get(memberId) ?? { shop: "down", balance: null };
      if (shop !== "open" || balance === null) return shop === "closed" ? "closed" : "down";
      if (balance < price) return "funds";
      const order = await store.order(memberId, { move: randomUUID(), kind, id, amount: price });
      if (order === null) return "closed";
      if (order === "owned") return "owned";
      const end = await this.#send(order.move, memberId);
      // Finished meanwhile by a look at what waits, or by another server.
      return end === "waiting" && (await store.purse(memberId)).items.some((i) => i.kind === kind && i.id === id) ? "given" : end;
    } catch (err) {
      log({ err }, "purchase not followed to its end");
      return "down";
    }
  }

  /** What they have, as their page shows it. `fresh`: a balance older than that is read again. */
  async purse(memberId: string, fresh = BALANCE_FRESH_MS): Promise<Purse> {
    await this.#read(memberId, fresh);
    const { moves, items } = await this.#deps.store.purse(memberId);
    const { shop, balance } = this.#balances.get(memberId) ?? { shop: "down", balance: null };
    const of = (kind: ItemKind) => items.filter((i) => i.kind === kind).map((i) => i.id);
    return {
      shop,
      kept: true,
      balance,
      prices: PRICES,
      owned: { piece: of("piece"), emote: of("emote"), pet: of("pet") },
      moves: moves.map((m) => ({
        kind: m.kind as PurseMove["kind"],
        id: m.id,
        amount: m.way === "purchase" ? -m.amount : m.amount,
        at: m.createdAt.toISOString(),
        state: m.status === "applied" ? "done" : m.status === "refused" ? "refused" : m.why === "bank" ? "bank" : "answer",
      })),
    };
  }

  /** They left: nothing of their ROY stays here. */
  forget(memberId: string): void {
    this.#balances.delete(memberId);
  }

  /** Sends what waits. One look at a time, and another one for what came during it. */
  sweep(): Promise<void> {
    if (!this.#deps.roy || this.#stopped) return Promise.resolve();
    this.#asked = true;
    return (this.#busy ??= this.#sweeps().finally(() => {
      this.#busy = null;
    }));
  }

  async #sweeps(): Promise<void> {
    while (this.#asked && !this.#stopped) {
      this.#asked = false;
      await this.#sweep();
    }
  }

  async #sweep(): Promise<void> {
    const { store, log } = this.#deps;
    try {
      for (const { id, memberId } of await store.due(SWEEP_COUNT)) {
        if (this.#stopped) return;
        // Nobody answers: the others would wait as long for nothing.
        if ((await this.#send(id, memberId)) === "waiting" && this.#silent) return;
      }
    } catch (err) {
      log({ err }, "ROY movements not read, tried again");
    }
  }

  /** One sending at a time for a movement: whoever asks meanwhile gets the same end. */
  #send(id: string, memberId: string): Promise<DealEnd> {
    const under = this.#running.get(id);
    if (under) return under;
    const run = this.#run(id, memberId).finally(() => this.#running.delete(id));
    this.#running.set(id, run);
    return run;
  }

  async #run(id: string, memberId: string): Promise<DealEnd> {
    const { roy, log } = this.#deps;
    if (!roy) return "closed";
    const end = await this.#pay(roy, id, memberId).catch((err: unknown): DealEnd => {
      // It is written, and maybe paid: it waits for its turn.
      log({ err, move: id }, "ROY movement not followed to its end, tried again");
      return "waiting";
    });
    if (this.#deps.here(memberId)) {
      try {
        this.#deps.changed(memberId, await this.purse(memberId));
      } catch (err) {
        log({ err }, "purse not read");
      }
    }
    return end;
  }

  async #pay(roy: Roy, id: string, memberId: string): Promise<DealEnd> {
    const { store, log } = this.#deps;
    this.#silent = false;
    const move = await store.leave(id, { holdMs: HOLD_MS, giveUpMs: GIVE_UP_MS });
    if (!move) return "waiting";
    if (move.old) return this.#end(roy, move);
    const answer = await roy.pay(move.way, { id, memberId, amount: move.amount, reason: reasonOf(move) });
    this.#silent = answer.paid === null;
    const again = Math.min(AGAIN_MAX_MS, SWEEP_MS * 2 ** Math.min(move.tries, 20));
    let { paid } = answer;
    // It says no, after a sending nobody heard the end of: that one may have paid, and emptied the purse. Their own list tells.
    if (answer.paid === false && (move.lostMs !== null || answer.unsure)) paid = await roy.knows(memberId, id, move.createdAt);
    // Not in the list, but a lost sending this recent may still arrive: a purchase isn't given up before it is surely dead.
    const recent = answer.paid === false && (answer.unsure || (move.lostMs !== null && move.lostMs < HOLD_MS));
    if (paid === false && recent && move.way === "purchase") {
      await store.postpone(id, { why: "answer", afterMs: HOLD_MS, unpaid: false });
      return "waiting";
    }
    if (paid) {
      this.#seen(memberId, answer.paid ? answer.balance : null);
      return this.#settle(move);
    }
    if (paid === null || answer.paid !== false) {
      await store.postpone(id, { why: "answer", afterMs: again, unpaid: false });
      log({ move: id, way: move.way, tries: move.tries + 1 }, "ROY movement without an answer, sent again later");
      return "waiting";
    }
    log({ move: id, way: move.way, why: answer.why }, "ROY movement refused");
    if (move.way === "reward") {
      await store.postpone(id, { why: answer.why === "bank" ? "bank" : "answer", afterMs: answer.why === "bank" ? AGAIN_MAX_MS : again, unpaid: true });
      return "waiting";
    }
    await store.refuse(id, answer.why);
    this.#balances.delete(memberId);
    return answer.why === "funds" ? "funds" : answer.why === "key" ? "closed" : "down";
  }

  /** It is paid: what was bought is given. */
  async #settle({ move: id, memberId, way, kind, amount }: GameMove): Promise<DealEnd> {
    const { store, log } = this.#deps;
    const settled = await store.settle(id, memberId);
    if (settled === "gone") {
      log({ move: id, way, kind, amount }, "ROY paid for a game erased meanwhile, nothing kept");
      return "gone";
    }
    // Another server wrote its end: `buy` reads what is theirs.
    if (settled === "before") return "waiting";
    log({ move: id, way, kind, amount }, "ROY movement applied");
    return "given";
  }

  /** The end of a purchase that waited too long. Nothing is sent: it is only looked for. */
  async #end(roy: Roy, move: LeavingMove): Promise<DealEnd> {
    const { store, log } = this.#deps;
    const { move: id, memberId, lostMs } = move;
    const paid = await roy.knows(memberId, id, move.createdAt);
    this.#silent = paid === null;
    this.#balances.delete(memberId);
    if (paid) return this.#settle(move);
    // The list can't be read, or the last sending may still arrive.
    if (paid === null || (lostMs !== null && lostMs < HOLD_MS)) {
      await store.postpone(id, { why: "answer", afterMs: HOLD_MS, unpaid: false });
      return "waiting";
    }
    await store.refuse(id, "late");
    log({ move: id, way: move.way, kind: move.kind, amount: move.amount }, "ROY purchase given up, it was never paid");
    return "down";
  }

  /** The balance an answer brought. Without one, the next reading asks for it. */
  #seen(memberId: string, balance: number | null): void {
    if (balance === null) this.#balances.delete(memberId);
    else if (this.#deps.here(memberId)) this.#balances.set(memberId, { at: this.#deps.now(), balance, shop: "open" });
  }

  #read(memberId: string, fresh: number): Promise<void> {
    const { roy, now } = this.#deps;
    if (!roy) {
      this.#balances.set(memberId, { at: now(), balance: null, shop: "closed" });
      return Promise.resolve();
    }
    const known = this.#balances.get(memberId);
    if (known && now() - known.at < fresh) return Promise.resolve();
    const under = this.#reading.get(memberId);
    if (under) return under;
    const asked = now();
    const reading = roy
      .balance(memberId)
      .then((read) => {
        // Paid or read meanwhile: this one is older.
        if ((this.#balances.get(memberId)?.at ?? -Infinity) > asked) return;
        this.#balances.set(memberId, "balance" in read ? { at: now(), balance: read.balance, shop: "open" } : { at: now(), balance: null, shop: read.why === "key" ? "closed" : "down" });
      })
      .finally(() => this.#reading.delete(memberId));
    this.#reading.set(memberId, reading);
    return reading;
  }

  /** Nothing more leaves. What was sent may still hear its answer, for a moment. */
  async stop(): Promise<void> {
    this.#stopped = true;
    clearInterval(this.#sweeping);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, STOP_MS)));
    await Promise.race([Promise.allSettled(this.#running.values()), late]);
    clearTimeout(timer);
  }
}
