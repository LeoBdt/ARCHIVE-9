import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import { nothingOwned, type DealEnd, type ItemKind, type Owned, type Purse } from "@archive-9/game-protocol/shop";

// The purse, as the server tells it. Nothing here decides anything: the page asks, and shows what comes back.

/** A purse or a letter without an answer for this long is asked for again. The server waits 4 s for a balance, then reads the database. */
export const ASK_MS = 10_000;

/** cut: the connection dropped before the answer. If the purchase left, the next purse says how it ended. */
export type BuyEnd = DealEnd | "cut";

/** What the shop holds (game/shop/shop.js). */
interface MadeUpState {
  bal: number;
  own: { pet: string[]; emote: string[] };
  pet: string | null;
  moves: { at: string; t: string; n: number; s: string }[];
}
/** A purse of this page's own, to try the shop with: in development and in a trial only (trial/purse.ts). */
export interface MadeUp {
  fresh: () => MadeUpState;
  down: boolean;
  /** Pays or gets at once. */
  move: (state: MadeUpState, move: { t: string; n: number; s: string }) => void;
}

type Send = (message: ClientMessage) => boolean;

export class PurseLink {
  madeUp: MadeUp | null = null;
  /** Null until the server told it. */
  purse: Purse | null = null;
  owned: Owned = nothingOwned();
  /** Something changed: the shop draws it again. `was`: the purse before. */
  changed: (was: Purse | null) => void = () => undefined;
  #asked: "no" | "wanted" | "sent" = "no";
  #deal: { kind: ItemKind; id: string; price: number; sent: boolean; end: (end: BuyEnd) => void } | null = null;
  #letter: "no" | "wanted" | "sent" = "no";
  /** When each was sent, on the page's clock. Null: at the next look. */
  #askedAt: number | null = null;
  #letterAt: number | null = null;
  /** The last time, nothing came back. */
  silent = false;

  /** A connection opens: the server sends the purse by itself. */
  begin(): void {
    if (this.madeUp) return;
    this.#asked = "sent";
    this.#askedAt = null;
  }

  /** What the account says is theirs, before the purse itself is there. */
  own(owned: Owned): void {
    if (this.madeUp) return;
    this.owned = owned;
    this.changed(this.purse);
  }

  receive(purse: Purse): void {
    if (this.madeUp) return;
    const was = this.purse;
    this.purse = purse;
    this.owned = purse.owned;
    this.#asked = "no";
    this.silent = false;
    if (this.letterPaid || !purse.kept) this.#letter = "no";
    this.changed(was);
  }

  dealt(kind: ItemKind, id: string, end: DealEnd): void {
    const deal = this.#deal;
    if (!deal?.sent || deal.kind !== kind || deal.id !== id) return;
    this.#deal = null;
    deal.end(end);
  }

  /** A purchase is on its way. */
  get buying(): boolean {
    return this.#deal !== null;
  }
  /** The balance was asked for, and isn't there yet. */
  get asking(): boolean {
    return this.#asked !== "no" && !this.silent;
  }

  /** One at a time: the paper waits for the end of it. */
  buy(kind: ItemKind, id: string, price: number): Promise<BuyEnd> {
    if (this.#deal) return Promise.resolve("waiting");
    return new Promise((end) => (this.#deal = { kind, id, price, sent: false, end }));
  }

  /** The balance again: it also moves in the other games. */
  ask(): void {
    if (this.madeUp || (this.#asked !== "no" && !this.silent)) return;
    this.#asked = "wanted";
    this.silent = false;
  }

  /** The first letter's pay. Asked again on each connection until the purse shows it; the server pays it once. */
  letter(): void {
    if (!this.madeUp && !this.letterPaid) this.#letter = "wanted";
  }

  /** Paid, or due. */
  get letterPaid(): boolean {
    return this.purse?.moves.some((m) => m.kind === "letter") ?? false;
  }

  /** `now` on the page's clock. */
  tell(send: Send, now: number): void {
    if (this.#asked === "sent" && now - (this.#askedAt ??= now) > ASK_MS) {
      // Without any purse yet, it goes on asking; the button to ask at once is there meanwhile.
      this.#asked = this.purse ? "no" : "wanted";
      this.silent = true;
      this.changed(this.purse);
    }
    if (this.#letter === "sent" && now - (this.#letterAt ??= now) > ASK_MS) this.#letter = "wanted";
    if (this.#asked === "wanted" && send({ t: "purse" })) {
      this.#asked = "sent";
      this.#askedAt = now;
    }
    // Once the purse is there: most often it says it was paid long ago.
    if (this.#letter === "wanted" && this.purse && send({ t: "letter" })) {
      this.#letter = "sent";
      this.#letterAt = now;
    }
    const deal = this.#deal;
    if (deal && !deal.sent && send({ t: "buy", kind: deal.kind, id: deal.id, price: deal.price })) deal.sent = true;
  }

  /** The connection is gone, and what was asked on it. A purchase never leaves again by itself: only its player decides that. */
  cut(): void {
    if (this.#asked === "sent") this.#asked = "no";
    if (this.#letter === "sent") this.#letter = "wanted";
    const deal = this.#deal;
    this.#deal = null;
    deal?.end("cut");
  }
}

export const PURSE = new PurseLink();
