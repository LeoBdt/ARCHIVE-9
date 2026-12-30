import { SNAPSHOT_VERSION } from "@archive-9/game-protocol/snapshot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { devWorld } from "../dev/worlds.ts";
import { loadWorld } from "./world.ts";

const answers = (body: unknown, status = 200) => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(typeof body === "string" ? body : JSON.stringify(body), { status }))));
};

describe("asking the site for the world", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives it once checked", async () => {
    const world = devWorld("maquette");
    answers(world);
    expect(await loadWorld()).toEqual(world);
    expect(fetch).toHaveBeenCalledWith("/api/jeu/monde", expect.anything());
  });

  it("says why there is none", async () => {
    answers({ error: "not found" }, 404);
    expect(await loadWorld()).toBe("refused");
    answers({}, 502);
    expect(await loadWorld()).toBe("unreachable");
    answers("<!doctype html>");
    expect(await loadWorld()).toBe("unreachable");
    answers({ ...devWorld("vide"), channels: "none" });
    expect(await loadWorld()).toBe("unreachable");
    answers({ ...devWorld("vide"), version: SNAPSHOT_VERSION + 1 });
    expect(await loadWorld()).toBe("outdated");
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await loadWorld()).toBe("unreachable");
  });
});
