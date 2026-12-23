import { describe, expect, it } from "vitest";
import { isWebhookPost } from "./webhooks.ts";

describe("isWebhookPost", () => {
  it("spots a plain webhook and one owned by a bot", () => {
    expect(isWebhookPost("111", null)).toBe(true);
    expect(isWebhookPost("111", "222")).toBe(true);
  });

  it("leaves members, bots and command answers alone", () => {
    expect(isWebhookPost(null, null)).toBe(false);
    expect(isWebhookPost(undefined, "222")).toBe(false);
    expect(isWebhookPost("222", "222")).toBe(false);
  });
});
