import { describe, expect, it, vi } from "vitest";
import { registerReviewTools } from "../../src/tools/review.js";
import type { ToolContext } from "../../src/tools/types.js";
import { FakeServer } from "../helpers/fakeServer.js";

describe("prepare_review_context", () => {
  it("composes MR metadata, diffs, discussions, approvals, and pipeline state", async () => {
    const show = vi.fn().mockResolvedValueOnce({
      id: 10,
      iid: 4,
      project_id: 99,
      title: "Add API",
      source_branch: "feature/api",
      target_branch: "main",
      diff_refs: { base_sha: "base", start_sha: "start", head_sha: "head" }
    });
    const allDiffs = vi.fn().mockResolvedValueOnce([
      { old_path: "src/api.ts", new_path: "src/api.ts", diff: "+export const api = true;\n" }
    ]);
    const allDiscussions = vi.fn().mockResolvedValueOnce([
      {
        id: "thread-1",
        notes: [{ id: 1, body: "Needs test", resolvable: true, resolved: false }]
      }
    ]);
    const approvalsShow = vi.fn().mockResolvedValueOnce({ approved: false });
    const allPipelines = vi.fn().mockResolvedValueOnce([{ status: "success" }]);
    const server = new FakeServer();

    registerReviewTools(
      server,
      context({
        MergeRequests: { all: vi.fn(), show, allDiffs, allPipelines },
        MergeRequestDiscussions: { all: allDiscussions },
        MergeRequestApprovals: { show: approvalsShow }
      })
    );

    const response = await server.getTool("prepare_review_context").handler({
      project_id: 99,
      merge_request_iid: 4
    });
    const payload = JSON.parse(responseBody(response));

    expect(show).toHaveBeenCalledWith(99, 4);
    expect(allPipelines).toHaveBeenCalledWith(99, 4, { perPage: 1 });
    expect(payload.data).toMatchObject({
      merge_request: {
        iid: 4,
        title: "Add API",
        diff_refs: { base_sha: "base", start_sha: "start", head_sha: "head" }
      },
      approvals: { approved: false },
      latest_pipeline: { status: "success" },
      diffs: {
        total_files: 1,
        files: [{ new_path: "src/api.ts" }]
      },
      discussions: {
        unresolved: [{ id: "thread-1" }]
      }
    });
  });
});

function context(gitlab: Partial<ToolContext["gitlab"]>): ToolContext {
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
      },
      ...gitlab
    }
  };
}

function responseBody(response: unknown): string {
  return (response as { content: Array<{ text: string }> }).content[0]?.text ?? "";
}
