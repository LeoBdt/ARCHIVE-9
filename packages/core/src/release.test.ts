import { describe, expect, it } from "vitest";
import { checkItemType, commitPrefix, commitTouches, isHiddenCommit, nextSiteVersion, versionBelow } from "./release.ts";

describe("commitTouches", () => {
  it("sorts files between the bot, the site and le direct", () => {
    expect([...commitTouches(["apps/web/src/client/pages/Home.tsx"])]).toEqual(["site"]);
    expect([...commitTouches(["apps/screen/src/client/update.ts", "docs/direct.md"])]).toEqual(["screen"]);
    expect([...commitTouches(["packages/ai/src/reply.ts", "apps/web/src/server/app.ts"])].sort()).toEqual(["core", "site"]);
    expect([...commitTouches(["packages/db/src/repositories/site-pages.ts"])]).toEqual(["site"]);
    expect([...commitTouches(["packages/db/src/repositories/learning.ts"])]).toEqual(["core"]);
    expect([...commitTouches(["README.md", ".github/workflows/ci.yml"])]).toEqual([]);
  });
});

describe("isHiddenCommit", () => {
  it("keeps the game's commits quiet, and only them", () => {
    for (const title of ["feat(game): x", "fix(game)!: y", 'Revert "feat(game): x"', "revert: feat(game): x"]) expect(isHiddenCommit(title)).toBe(true);
    for (const title of ["feat(web): the game", "feat: game", "game", "fix(games): x"]) expect(isHiddenCommit(title)).toBe(false);
  });
});

describe("nextSiteVersion", () => {
  it("bumps the minor for a feature, the patch otherwise", () => {
    expect(nextSiteVersion(null, ["feat(web): x"])).toBe("1.0.0");
    expect(nextSiteVersion("1.2.3", ["fix(web): y", "feat(web): x"])).toBe("1.3.0");
    expect(nextSiteVersion("1.2.3", ["fix: y"])).toBe("1.2.4");
  });
});

describe("item types", () => {
  it("reads the prefix of a commit", () => {
    expect(commitPrefix("feat(web): x")).toBe("feat");
    expect(commitPrefix("fix!: y")).toBe("fix");
    expect(commitPrefix('Revert "feat(web): x"')).toBe("revert");
    expect(commitPrefix("Merge branch")).toBeNull();
  });

  it("never lets a fix, a revert or a refactor be new", () => {
    expect(checkItemType("fix", "new")).toBe("fixed");
    expect(checkItemType("revert", "new")).toBe("removed");
    expect(checkItemType("refactor", "new")).toBe("changed");
    expect(checkItemType("feat", "new")).toBe("new");
    expect(checkItemType("fix", "changed")).toBe("changed");
  });
});

describe("versionBelow", () => {
  it("compares x.y.z numbers, not text", () => {
    expect(versionBelow("1.17.0", "2.0.0")).toBe(true);
    expect(versionBelow("1.9.0", "1.10.0")).toBe(true);
    expect(versionBelow("2.0.0", "2.0.0")).toBe(false);
    expect(versionBelow("2.0.1", "2.0.0")).toBe(false);
  });
});
