import { z } from "zod";

// The ROY service of Royaume Games, the only place a balance exists. Its key never leaves this file: no error of ours carries a request,
// and what is logged is made of our own words.

/** An answer comes in some 10 ms. Past this, it is lost: a player is waiting. */
export const ROY_TRY_MS = 4_000;
/** The same movement is sent this many times in a row before it is left for later. */
export const ROY_TRIES = 2;
/** A page of someone's transactions there, the most it gives. */
const LEDGER_PAGE = 1_000;
/** Past this many pages, we give up knowing for now. */
const LEDGER_PAGES = 10;
/** Their clock and ours may differ. */
const CLOCK_SLACK_MS = 10 * 60_000;

/** funds: the player doesn't have enough. bank: the bank doesn't. key: ours is refused. unknown: no such player. invalid: a request it can't read. */
export type RoyNo = "funds" | "bank" | "key" | "unknown" | "invalid";

export type RoyAnswer =
  /** Paid, now or by an earlier sending. The balance comes with the first answer only. */
  | { paid: true; balance: number | null }
  /** It says no: this sending changed nothing. `unsure`: one just before it got no answer. */
  | { paid: false; why: RoyNo; unsure: boolean }
  /** No answer worth believing: it may have been paid. */
  | { paid: null };

export interface RoyMove {
  /** The movement's number: sent again with it, it is applied once. */
  id: string;
  memberId: string;
  amount: number;
  /** Public there, on the page of transactions. */
  reason: string;
}

export interface Roy {
  pay: (way: "purchase" | "reward", move: RoyMove) => Promise<RoyAnswer>;
  balance: (memberId: string) => Promise<{ balance: number } | { why: "down" | "key" }>;
  /** Whether that movement is among theirs. Null when it can't be known. */
  knows: (memberId: string, id: string, since: Date) => Promise<boolean | null>;
}

const paidNow = z.object({ status: z.literal("applied"), transactionID: z.string(), balance: z.int() });
const paidBefore = z.object({ status: z.literal("duplicate"), transactionID: z.string() });
const short = z.object({ status: z.enum(["insufficient_funds", "bank_insufficient_funds"]) });
const player = z.object({ balance: z.int() });
const ledger = z.array(z.object({ entryID: z.string(), transactionID: z.string().nullable() }));

export function royApi({ url, key, log = () => undefined, tryMs = ROY_TRY_MS }: { url: string; key: string; log?: (what: Record<string, unknown>, text: string) => void; tryMs?: number }): Roy {
  const base = url.replace(/\/+$/, "");

  /** Null: nobody answered, or something that isn't the service. */
  async function ask(what: string, path: string, body?: object): Promise<{ status: number; data: unknown } | null> {
    let why: string;
    try {
      const response = await fetch(`${base}/${path}`, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${key}`, ...(body && { "Content-Type": "application/json" }) },
        ...(body && { body: JSON.stringify(body) }),
        // The key goes to that address and no other.
        redirect: "error",
        signal: AbortSignal.timeout(tryMs),
      });
      const data: unknown = await response.json().catch(() => undefined);
      if ([200, 400, 401, 403, 404, 422].includes(response.status) && data !== undefined) return { status: response.status, data };
      why = `status ${String(response.status)}`;
    } catch (error) {
      // Its name only: a message may quote the request.
      why = error instanceof Error && error.name === "TimeoutError" ? "no answer in time" : "unreachable";
    }
    log({ what, why }, "the ROY service gave no answer");
    return null;
  }

  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  /** What one sending says. Null: nothing sure. */
  function read(way: "purchase" | "reward", id: string, answer: { status: number; data: unknown }): { paid: true; balance: number | null } | RoyNo | null {
    const { status, data } = answer;
    if (status === 200) {
      const now = paidNow.safeParse(data).data;
      if (now && same(now.transactionID, id)) return { paid: true, balance: now.balance };
      const before = paidBefore.safeParse(data).data;
      return before && same(before.transactionID, id) ? { paid: true, balance: null } : null;
    }
    if (status === 422) return short.safeParse(data).data?.status === (way === "purchase" ? "insufficient_funds" : "bank_insufficient_funds") ? (way === "purchase" ? "funds" : "bank") : null;
    return status === 400 ? "invalid" : status === 404 ? "unknown" : "key";
  }

  return {
    async pay(way, { id, memberId, amount, reason }) {
      const path = way === "purchase" ? "bank/payments" : "bank/payouts";
      let unsure = false;
      for (let n = 0; n < ROY_TRIES; n++) {
        const answer = await ask(way, path, { transactionID: id, discordID: memberId, amount, reason });
        const said = answer && read(way, id, answer);
        if (!said) {
          if (answer) log({ what: way, status: answer.status }, "the ROY service gave an answer we can't read");
          unsure = true;
          continue;
        }
        if (typeof said === "object") return said;
        if (said !== "funds" && said !== "bank") log({ what: way, why: said }, "the ROY service refused");
        return { paid: false, why: said, unsure };
      }
      return { paid: null };
    },

    async balance(memberId) {
      const answer = await ask("balance", `players/${encodeURIComponent(memberId)}`);
      if (answer && (answer.status === 401 || answer.status === 403)) {
        log({ what: "balance", why: "key" }, "the ROY service refused");
        return { why: "key" };
      }
      const read = answer?.status === 200 ? player.safeParse(answer.data).data : undefined;
      return read ? { balance: read.balance } : { why: "down" };
    },

    async knows(memberId, id, since) {
      const from = new Date(since.getTime() - CLOCK_SLACK_MS).toISOString();
      let before = "";
      for (let page = 0; page < LEDGER_PAGES; page++) {
        const answer = await ask("transactions", `players/${encodeURIComponent(memberId)}/transactions?${new URLSearchParams({ from, limit: String(LEDGER_PAGE), ...(before && { before }) }).toString()}`);
        const list = answer?.status === 200 ? ledger.safeParse(answer.data).data : undefined;
        if (!list) return null;
        if (list.some((t) => t.transactionID !== null && same(t.transactionID, id))) return true;
        const last = list.at(-1);
        if (!last || list.length < LEDGER_PAGE) return false;
        before = last.entryID;
      }
      return null;
    },
  };
}
