import { describe, expect, it } from "vitest";
import { registerTools } from "../../src/tools/index.js";
import type { ToolContext } from "../../src/tools/types.js";
import { FakeServer } from "../helpers/fakeServer.js";

describe("tool registration", () => {
  it("registers Phase 1 read tools", () => {
    const server = new FakeServer();
    registerTools(server, context());

    expect(server.tools.map((tool) => tool.name)).toEqual([
      "get_projects",
      "list_merge_requests",
      "get_merge_request",
      "get_merge_request_diffs",
      "get_merge_request_discussions",
      "create_merge_request_note",
      "create_merge_request_diff_note",
      "resolve_discussion",
      "prepare_review_context",
      "plan_review_comments",
      "submit_review_comments"
    ]);
  });
});

function context(): ToolContext {
  return {
    config: {
      gitlabToken: "token-placeholder",
      gitlabHost: "https://gitlab.example.com",
      projectAllowlist: [],
      reviewMaxDiffBytes: 250000,
      reviewMaxFiles: 100,
      reviewDryRunDefault: true,
      logLevel: "info"
    },
    gitlab: {
      Projects: { all: async () => [] },
      MergeRequests: {
        all: async () => [],
        show: async () => ({ iid: 1, title: "Example" })
      }
    }
  };
}
