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

/** The kind of the paid pieces in `game_items`. */
export const PIECE = "piece";

/** What the game keeps of someone, as it was written: whoever reads it checks the shapes (game-protocol/account.ts). */
export interface SavedGame {
  found: GameDiscovery[];
  /** The paid pieces they own, "head:crown". */
  owned: string[];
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
  return {
    /** Someone connects to the game: their account, made the first time. Null for whoever asked to be forgotten: nothing is kept of them. */
    async enter(memberId: string): Promise<SavedGame | null> {
      return sql.begin(async (tx) => {
        await tx`
          insert into game_players (member_id) select id from members where id = ${memberId} and opted_out_at is null
          on conflict do nothing`;
        // Asked again: an erasure under way made the insert wait, and is over now (forgetMember).
        const [player] = await tx<Omit<SavedGame, "found" | "owned">[]>`
          select look, pet, options, notes, pose from game_players join members on members.id = member_id and opted_out_at is null
          where member_id = ${memberId}`;
        if (!player) {
          await tx`delete from game_players where member_id = ${memberId}`;
          return null;
        }
        const found = await tx<GameDiscovery[]>`select kind, place_id as id, found_at as at from game_discoveries where member_id = ${memberId} order by found_at`;
        const owned = await tx<{ id: string }[]>`select item_id as id from game_items where member_id = ${memberId} and kind = ${PIECE}`;
        return { ...player, found: [...found], owned: owned.map((o) => o.id) };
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

    close: () => sql.end({ timeout: 5 }),
  };
}
