import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("loads required and optional config", () => {
    const config = loadConfig({
      GITLAB_TOKEN: "token-placeholder",
      GITLAB_HOST: "https://gitlab.example.com",
      GITLAB_PROJECT_ALLOWLIST: "123,group/project",
      GITLAB_MIN_ACCESS_LEVEL: "30",
      REVIEW_MAX_DIFF_BYTES: "5000",
      REVIEW_MAX_FILES: "10",
      REVIEW_DRY_RUN_DEFAULT: "false",
      LOG_LEVEL: "debug"
    });

    expect(config).toMatchObject({
      gitlabHost: "https://gitlab.example.com",
      projectAllowlist: ["123", "group/project"],
      minAccessLevel: 30,
      reviewMaxDiffBytes: 5000,
      reviewMaxFiles: 10,
      reviewDryRunDefault: false,
      logLevel: "debug"
    });
    expect(config.gitlabToken).toBe("token-placeholder");
  });

  it("fails fast when required config is missing", () => {
    expect(() => loadConfig({ GITLAB_HOST: "https://gitlab.example.com" })).toThrow(ConfigError);
  });

  it("rejects invalid boolean values", () => {
    expect(() =>
      loadConfig({
        GITLAB_TOKEN: "token-placeholder",
        GITLAB_HOST: "https://gitlab.example.com",
        REVIEW_DRY_RUN_DEFAULT: "maybe"
      })
    ).toThrow(ConfigError);
  });
});
