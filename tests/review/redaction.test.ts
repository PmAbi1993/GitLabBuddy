import { describe, expect, it } from "vitest";
import { REDACTED_SECRET, redactSecrets } from "../../src/review/redaction.js";

describe("redactSecrets", () => {
  it("redacts GitLab personal access tokens", () => {
    const text = 'token: "glpat-abcdefghijklmnopqrstuvwxyz123456"';

    expect(redactSecrets(text)).toBe(`token: "${REDACTED_SECRET}"`);
  });

  it("redacts token-like assignments while preserving the key", () => {
    expect(redactSecrets("GITLAB_TOKEN=super-secret-token-value-12345")).toBe(
      `GITLAB_TOKEN=${REDACTED_SECRET}`
    );
  });

  it("redacts bearer credentials", () => {
    expect(redactSecrets("Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456")).toBe(
      `Authorization: Bearer ${REDACTED_SECRET}`
    );
  });
});
