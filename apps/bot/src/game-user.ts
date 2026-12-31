import { ensureGameRole, type SqlClient } from "@archive-9/db";

interface Log {
  info: (text: string) => void;
  error: (what: object, text: string) => void;
}

/** Makes the game server's database user. The game is optional: whatever goes wrong here, the bot starts. */
export async function prepareGameUser(sql: SqlClient, password: string, log: Log): Promise<boolean> {
  try {
    await ensureGameRole(sql, password);
    log.info("game database user ready");
    return true;
  } catch (err) {
    // The message only: the query that failed may hold the password.
    log.error({ reason: err instanceof Error ? err.message : "unknown" }, "no database user for the game: its server lets nobody in until GAME_DB_PASSWORD is right");
    return false;
  }
}
