import postgres from "postgres";

// What the game's server asks of the database, in plain SQL: its container has 128 MB, and the rest of this package takes more than that by itself.

/** The public text channels with their rank, made by `ensureGameRole`. */
export const GAME_CHANNELS_VIEW = "game_channels";

/** One thing found: its kind, its name in the game, when. */
export interface GameDiscovery {
  kind: string;
  id: string;
  at: Date;
}

/** What `game_items` holds: the kind of a thing and its name in the game ("head:crown", "dragon", "renard"). */
export interface GameItem {
  kind: string;
  id: string;
}

/** What someone owns, by kind. */
export const ownedBy = (items: readonly GameItem[]): Pick<SavedGame, "owned" | "pets" | "emotes"> => {
  const of = (kind: string) => items.filter((i) => i.kind === kind).map((i) => i.id);
  return { owned: of("piece"), pets: of("pet"), emotes: of("emote") };
};

/** A purchase or a reward, as it stands (`game_moves`). `id`: the transaction's number at the ROY service. */
export interface GameMove extends GameItem {
  move: string;
  memberId: string;
  way: "purchase" | "reward";
  amount: number;
  why: string | null;
  tries: number;
  createdAt: Date;
}
/** One that is about to leave. `lostMs`: how long ago it left before, when nobody knows how that ended; else null. */
export type LeavingMove = GameMove & { lostMs: number | null };

/** The sums given in a day are counted one at a time, by all servers: any number will do, as long as nothing else locks it. */
const REWARDS_LOCK = 20_270_101;

/** The hour a movement is counted in (`game_paid_out`). */
const HOUR_OF = (sql: postgres.Sql | postgres.TransactionSql) => sql`date_trunc('hour', sent_at, 'UTC')`;
/** An hour that began after this may hold something sent in the last 24 h. */
const DAY_AGO = (sql: postgres.Sql | postgres.TransactionSql) => sql`now() - interval '25 hours'`;

/** What the game keeps of someone, as it was written: whoever reads it checks the shapes (game-protocol/account.ts). */
export interface SavedGame {
  found: GameDiscovery[];
  /** The paid pieces they own, "head:crown". */
  owned: string[];
  pets: string[];
  emotes: string[];
  look: unknown;
  pet: string | null;
  options: unknown;
  notes: unknown;
  pose: unknown;
}

export type GameChange = Partial<Record<"look" | "pet" | "options" | "notes" | "pose", unknown>>;

/** An entry asks a few things, a save two: a few connections serve the 60 players the game holds. */
const CONNECTIONS = 3;

export type GameStore = ReturnType<typeof openGameStore>;

export function openGameStore(url: string) {
  const sql = postgres(url, { max: CONNECTIONS, onnotice: () => undefined });
  const move = sql`id as move, member_id as "memberId", way, kind, item_id as id, amount, why, tries, created_at as "createdAt"`;
  return {
    /** Someone connects to the game: their account, made the first time. Null for whoever asked to be forgotten: nothing is kept of them. */
    async enter(memberId: string): Promise<SavedGame | null> {
      return sql.begin(async (tx) => {
        await tx`
          insert into game_players (member_id) select id from members where id = ${memberId} and opted_out_at is null
          on conflict do nothing`;
        // Asked again: an erasure under way made the insert wait, and is over now (forgetMember).
        const [player] = await tx<Omit<SavedGame, "found" | "owned" | "pets" | "emotes">[]>`
          select look, pet, options, notes, pose from game_players join members on members.id = member_id and opted_out_at is null
          where member_id = ${memberId}`;
        if (!player) {
          await tx`delete from game_players where member_id = ${memberId}`;
          return null;
        }
        const found = await tx<GameDiscovery[]>`select kind, place_id as id, found_at as at from game_discoveries where member_id = ${memberId} order by found_at`;
        const items = await tx<GameItem[]>`select kind, item_id as id from game_items where member_id = ${memberId} order by got_at`;
        return { ...player, found: [...found], ...ownedBy(items) };
      });
    },

    /** Keeps what they found, the first date of each. Nothing for someone erased meanwhile. */
    async discover(memberId: string, found: readonly GameDiscovery[]): Promise<void> {
      if (!found.length) return;
      const rows = found.map((f) => ({ kind: f.kind, id: f.id, at: f.at.toISOString() }));
      await sql`
        insert into game_discoveries (member_id, kind, place_id, found_at)
        select p.member_id, f.kind, f.id, f.at
        from game_players p join members m on m.id = p.member_id and m.opted_out_at is null
        cross join jsonb_to_recordset(${sql.json(rows)}) f(kind text, id text, at timestamptz)
        where p.member_id = ${memberId}
        on conflict do nothing`;
    },

    /** Writes what changed. False when they have no account any more: an erased one never comes back by itself. */
    async save(memberId: string, change: GameChange): Promise<boolean> {
      const column = (value: unknown) => (value === null || value === undefined ? null : sql.json(value as postgres.JSONValue));
      const columns = Object.fromEntries(Object.entries(change).map(([key, value]) => [key, key === "pet" ? (value as string | null) : column(value)]));
      const rows = await sql`update game_players set ${sql(columns)}
        where member_id = ${memberId} and exists (select from members where id = member_id and opted_out_at is null) returning 1`;
      return rows.length > 0;
    },

    /** Which of these players still have an account: the others were erased. */
    async remaining(memberIds: readonly string[]): Promise<Set<string>> {
      const rows = await sql<{ id: string }[]>`
        select member_id as id from game_players join members on members.id = member_id and opted_out_at is null
        where member_id in ${sql([...memberIds])}`;
      return new Set(rows.map((r) => r.id));
    },

    /** The channels that have a house in the game. `place`: their rank, which never changes. */
    async channels(): Promise<{ id: string; place: number }[]> {
      return [...(await sql<{ id: string; place: number }[]>`select id, place from ${sql(GAME_CHANNELS_VIEW)} order by place`)];
    },

    /** What they won and isn't written yet. Asked twice, written once. */
    async owe(memberId: string, rewards: readonly (GameItem & { move: string; amount: number })[]): Promise<void> {
      if (!rewards.length) return;
      const rows = rewards.map(({ move: id, kind, id: item, amount }) => ({ move: id, kind, id: item, amount }));
      await sql`
        insert into game_moves (id, member_id, way, kind, item_id, amount)
        select r.move, p.member_id, 'reward', r.kind, r.id, r.amount
        from game_players p join members m on m.id = p.member_id and m.opted_out_at is null
        cross join jsonb_to_recordset(${sql.json(rows)}) r(move uuid, kind text, id text, amount int)
        where p.member_id = ${memberId}
        on conflict do nothing`;
    },

    /** Writes a purchase, before anything is asked of the ROY service. The one under way when there is one; "owned", or null for someone erased. */
    async order(memberId: string, item: GameItem & { move: string; amount: number }): Promise<{ move: string } | "owned" | null> {
      const mine = sql`member_id = ${memberId} and kind = ${item.kind} and item_id = ${item.id}`;
      const [written] = await sql<{ id: string }[]>`
        insert into game_moves (id, member_id, way, kind, item_id, amount)
        select ${item.move}::uuid, p.member_id, 'purchase', ${item.kind}, ${item.id}, ${item.amount}::int
        from game_players p join members m on m.id = p.member_id and m.opted_out_at is null
        where p.member_id = ${memberId} and not exists (select from game_items where ${mine})
        on conflict do nothing returning id`;
      if (written) return { move: written.id };
      const [there] = await sql<{ id: string | null }[]>`
        select null as id from game_items where ${mine}
        union all select id::text from game_moves where ${mine} and way = 'purchase' and status = 'pending'`;
      if (!there) return null;
      return there.id ? { move: there.id } : "owned";
    },

    /**
     * Takes a movement to send it: nobody else sends it for `holdMs`, and it is written that it left. Null when it is settled, being sent
     * or not due; "cap" when rewards already left for `cap` in the last 24 h (whole hours: a little more than that): it then waits `capMs`.
     */
    async leave(id: string, { holdMs, cap, capMs }: { holdMs: number; cap: number; capMs: number }): Promise<LeavingMove | "cap" | null> {
      return sql.begin(async (tx) => {
        const [found] = await tx<LeavingMove[]>`
          select ${move}, (extract(epoch from now() - sent_at) * 1000)::float8 as "lostMs" from game_moves where id = ${id} and status = 'pending' and next_at <= now() for update skip locked`;
        if (!found) return null;
        if (found.way === "reward") {
          await tx`select pg_advisory_xact_lock(${REWARDS_LOCK})`;
          // Those nobody is sure of count: they may have been paid. This one too if it left before, and it isn't counted twice.
          const [day] = await tx<{ sum: number }[]>`
            select (coalesce((select sum(amount) from game_paid_out where hour > ${DAY_AGO(tx)}), 0)
              - coalesce((select amount from game_moves where id = ${id} and ${HOUR_OF(tx)} > ${DAY_AGO(tx)}), 0))::int as sum`;
          if ((day?.sum ?? 0) + found.amount > cap) {
            await tx`update game_moves set why = 'cap', next_at = now() + ${capMs} * interval '1 ms' where id = ${id}`;
            return "cap";
          }
          await tx`update game_paid_out p set amount = p.amount - m.amount from game_moves m where m.id = ${id} and p.hour = ${HOUR_OF(tx)}`;
          await tx`
            insert into game_paid_out (hour, amount) values (date_trunc('hour', now(), 'UTC'), ${found.amount})
            on conflict (hour) do update set amount = game_paid_out.amount + excluded.amount`;
        }
        await tx`update game_moves set sent_at = now(), tries = tries + 1, next_at = now() + ${holdMs} * interval '1 ms' where id = ${id}`;
        return found;
      });
    },

    /**
     * It was applied: what was bought is theirs, in the same breath. "before": it was settled already. "gone": its member was erased
     * meanwhile, and nothing of it is left to write.
     */
    async settle(id: string, memberId: string): Promise<"now" | "before" | "gone"> {
      return sql.begin(async (tx) => {
        // The player first, then the movement, as an erasure takes them: the other way round, each would wait for the other.
        const [player] = await tx`select 1 from game_players where member_id = ${memberId} for key share`;
        if (!player) return "gone";
        const [done] = await tx<(GameItem & { way: string })[]>`
          update game_moves set status = 'applied', why = null, settled_at = now() where id = ${id} and member_id = ${memberId} and status = 'pending'
          returning way, kind, item_id as id`;
        if (done?.way === "purchase") await tx`insert into game_items (member_id, kind, item_id) values (${memberId}, ${done.kind}, ${done.id}) on conflict do nothing`;
        return done ? "now" : "before";
      });
    },

    /** A purchase that was surely not paid. It never leaves again: the next one is another movement. */
    async refuse(id: string, why: string): Promise<void> {
      await sql`update game_moves set status = 'refused', why = ${why}, sent_at = null, settled_at = now() where id = ${id} and status = 'pending' and way = 'purchase'`;
    },

    /** Later. `unpaid`: it was surely not applied, and the day's sum gets its room back. */
    async postpone(id: string, { why, afterMs, unpaid }: { why: string; afterMs: number; unpaid: boolean }): Promise<void> {
      await sql.begin(async (tx) => {
        const [row] = await tx<{ counted: boolean }[]>`select way = 'reward' and sent_at is not null as counted from game_moves where id = ${id} and status = 'pending' for update`;
        if (!row) return;
        if (unpaid && row.counted) await tx`update game_paid_out p set amount = p.amount - m.amount from game_moves m where m.id = ${id} and p.hour = ${HOUR_OF(tx)}`;
        await tx`
          update game_moves set why = ${why}, next_at = now() + ${afterMs} * interval '1 ms', sent_at = case when ${unpaid} then null else sent_at end
          where id = ${id}`;
      });
    },

    /** Those to send now, the oldest first: what never got an answer, what is still owed, what a stopped server left behind. */
    async due(count: number): Promise<{ id: string; memberId: string }[]> {
      return [...(await sql<{ id: string; memberId: string }[]>`
        select id, member_id as "memberId" from game_moves where status = 'pending' and next_at <= now() order by next_at limit ${count}`)];
    },

    /** What they bought and won, the newest first, and what they own. A thing is bought once and a reward won once, so the list ends by itself. */
    async purse(memberId: string): Promise<{ moves: (GameMove & { pending: boolean })[]; items: GameItem[] }> {
      // One reading, or a purchase settled in between would be neither waiting nor theirs.
      return sql.begin("isolation level repeatable read read only", async (tx) => ({
        moves: [...(await tx<(GameMove & { pending: boolean })[]>`
          select ${move}, status = 'pending' as pending from game_moves where member_id = ${memberId} and status <> 'refused' order by created_at desc, id`)],
        items: [...(await tx<GameItem[]>`select kind, item_id as id from game_items where member_id = ${memberId} order by got_at`)],
      }));
    },

    close: () => sql.end({ timeout: 5 }),
  };
}
