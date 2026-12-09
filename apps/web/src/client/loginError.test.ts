import { describe, expect, it } from "vitest";
import { loginError } from "./loginError.ts";

describe("loginError", () => {
  it("blames the server only for our own refusal", () => {
    expect(loginError("unable_to_create_user")).toContain("membres du Royaume");
    expect(loginError("unable_to_create_session")).toContain("membres du Royaume");
    expect(loginError("invalid_code")).toContain("Discord ne m'a pas répondu");
    expect(loginError(null)).toContain("Discord ne m'a pas répondu");
    expect(loginError("state_mismatch")).toContain("expiré");
    expect(loginError("access_denied")).toContain("annulée");
  });
});
