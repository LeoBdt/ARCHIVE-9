import type { ClientMessage } from "@archive-9/game-protocol/client-message";
import type { Course, ServerMessage, Winner } from "@archive-9/game-protocol/protocol";

// What a place being tried shares with the other players of the trial's server. Alone, or on a server that keeps none of it, the page goes by its own.

let send: ((message: ClientMessage) => boolean) | null = null;
const known = new Map<Course, Winner | null>();
const waiting = new Map<Course, (by: Winner | null) => void>();

/** The way to the server, once there is one (main.ts). */
export const link = (way: (message: ClientMessage) => boolean): void => {
  send = way;
};

export function hear(message: ServerMessage): void {
  if (message.t !== "course") return;
  known.set(message.id, message.by);
  waiting.get(message.id)?.(message.by);
}

/** Runs `heard` with who finished the course last, now if it is known already, then each time it changes. */
export function follow(id: Course, heard: (by: Winner | null) => void): void {
  waiting.set(id, heard);
  const by = known.get(id);
  if (by !== undefined) heard(by);
}

export const tell = (id: Course, at: "start" | "end", falls = 0): void => {
  send?.({ t: "course", id, at, falls });
};
