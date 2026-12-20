import { afterEach, describe, expect, it, vi } from "vitest";
import { openDirect } from "./openDirect.ts";

// A page opened before an update asks for le direct's file of its own build, which the new
// site no longer has.
vi.mock("./direct.ts", () => {
  throw new Error("404");
});

describe("openDirect", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads /direct as a new page when its file is gone", async () => {
    const assign = vi.fn();
    vi.stubGlobal("document", { querySelectorAll: () => [], documentElement: { dataset: {} }, createElement: () => ({}), body: { replaceChildren: () => undefined }, title: "" });
    vi.stubGlobal("history", { pushState: () => undefined });
    vi.stubGlobal("window", { addEventListener: () => undefined });
    vi.stubGlobal("location", { assign });
    await openDirect();
    expect(assign).toHaveBeenCalledWith("/direct");
  });
});
