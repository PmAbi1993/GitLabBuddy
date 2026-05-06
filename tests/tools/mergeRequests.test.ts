import { describe, expect, it, vi } from "vitest";
import { registerMergeRequestTools } from "../../src/tools/mergeRequests.js";
import type { ToolContext } from "../../src/tools/types.js";
import { FakeServer } from "../helpers/fakeServer.js";

describe("merge request tools", () => {
  it("maps list_merge_requests filters to GitLab arguments", async () => {
    const all = vi.fn().mockResolvedValueOnce([{ iid: 7, title: "Review me", state: "opened" }]);
    const server = new FakeServer();
    registerMergeRequestTools(server, context({ MergeRequests: { all, show: vi.fn() } }));

    const response = await server.getTool("list_merge_requests").handler({
      project_id: "team/project",
      state: "opened",
      labels: ["backend", "risk"]
    });
    const payload = JSON.parse(responseBody(response));

    expect(all).toHaveBeenCalledWith({
      projectId: "team/project",
      state: "opened",
      authorUsername: undefined,
      assigneeUsername: undefined,
      reviewerUsername: undefined,
      targetBranch: undefined,
      sourceBranch: undefined,
      labels: "backend,risk",
      updatedAfter: undefined
    });
    expect(payload.data).toMatchObject({
      count: 1,
      merge_requests: [{ iid: 7, title: "Review me" }]
    });
  });

  it("fetches MR details with optional approvals and pipeline state", async () => {
    const show = vi.fn().mockResolvedValueOnce({
      iid: 3,
      title: "Add review context",
      source_branch: "feature/review",
      diff_refs: { base_sha: "base", start_sha: "start", head_sha: "head" }
    });
    const approvalsShow = vi.fn().mockResolvedValueOnce({ approved: false });
    const pipelinesAll = vi.fn().mockResolvedValueOnce([{ status: "success" }]);
    const server = new FakeServer();
    registerMergeRequestTools(
      server,
      context({
        MergeRequests: { all: vi.fn(), show },
        MergeRequestApprovals: { show: approvalsShow },
        Pipelines: { all: pipelinesAll }
      })
    );

    const response = await server.getTool("get_merge_request").handler({
      project_id: 123,
      merge_request_iid: 3
    });
    const payload = JSON.parse(responseBody(response));

    expect(show).toHaveBeenCalledWith(123, 3);
    expect(approvalsShow).toHaveBeenCalledWith(123, 3);
    expect(pipelinesAll).toHaveBeenCalledWith(123, { ref: "feature/review", perPage: 1 });
    expect(payload.data).toMatchObject({
      merge_request: {
        iid: 3,
        title: "Add review context",
        diff_refs: { base_sha: "base", start_sha: "start", head_sha: "head" }
      },
      approvals: { approved: false },
      latest_pipeline: { status: "success" }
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
