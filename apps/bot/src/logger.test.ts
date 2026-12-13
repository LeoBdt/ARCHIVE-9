import { describe, expect, it } from "vitest";
import { readProblem } from "./logger.ts";

describe("problems for the journal", () => {
  it("reads the message, the error and the rest", () => {
    expect(readProblem([{ err: new TypeError("nope"), channelId: "c1" }, "voice connection error"], 40)).toEqual({
      level: "warn",
      message: "voice connection error",
      error: "TypeError: nope",
      context: { channelId: "c1" },
    });
    expect(readProblem(["just text"], 50)).toMatchObject({ level: "error", message: "just text", error: null });
  });
});
