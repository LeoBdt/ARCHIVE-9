import { pino } from "pino";

export interface LoggedProblem {
  level: "warn" | "error";
  message: string;
  error: string | null;
  context: Record<string, unknown>;
}

let sink: ((problem: LoggedProblem) => void) | null = null;

/** Every warning and error also goes to the journal, once the database is there. */
export function setProblemSink(next: ((problem: LoggedProblem) => void) | null): void {
  sink = next;
}

/** The message, the error and the rest of what a pino call was given. */
export function readProblem(args: unknown[], level: number): LoggedProblem {
  const [first, second] = args;
  const object = typeof first === "object" && first !== null && !(first instanceof Error) ? (first as Record<string, unknown>) : {};
  const err = first instanceof Error ? first : object.err;
  const message = typeof first === "string" ? first : typeof second === "string" ? second : err instanceof Error ? err.message : "";
  const context = Object.fromEntries(Object.entries(object).filter(([key]) => key !== "err"));
  return {
    level: level >= 50 ? "error" : "warn",
    message,
    error: err instanceof Error ? `${err.name}: ${err.message}` : err === undefined ? null : JSON.stringify(err),
    context,
  };
}

export function createLogger(level: string) {
  return pino({
    level,
    base: { service: "bot" },
    hooks: {
      logMethod(args, method, at) {
        if (at >= 40 && sink) {
          try {
            sink(readProblem(args, at));
          } catch {
            // The journal never breaks the log.
          }
        }
        method.apply(this, args);
      },
    },
  });
}

export type Logger = ReturnType<typeof createLogger>;
