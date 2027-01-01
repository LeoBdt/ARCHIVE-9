import { PURSE } from "../net/purse.ts";

/** Enough to try a little of everything. */
const START = 24_650;

/** Fills the purse without the server: these ROY don't exist. Before the game's own code loads. */
export function makeUpPurse(): void {
  PURSE.madeUp = {
    fresh: () => ({ bal: START, own: { pet: [], emote: [] }, pet: null, moves: [] }),
    down: false,
    move: (state, move) => {
      state.bal += move.n;
      state.moves.unshift({ at: new Date().toISOString(), ...move });
    },
  };
}
