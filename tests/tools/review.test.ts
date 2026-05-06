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

describe("plan_review_comments", () => {
  it("plans comments without posting", async () => {
    const show = vi.fn().mockResolvedValueOnce({
      iid: 4,
      title: "Add API",
      diff_refs: { base_sha: "base", start_sha: "start", head_sha: "head" }
    });
    const allDiffs = vi.fn().mockResolvedValueOnce([
      {
        old_path: "src/api.ts",
        new_path: "src/api.ts",
        diff: `@@ -1,0 +1,1 @@
+export const api = true;`
      }
    ]);
    const allDiscussions = vi.fn().mockResolvedValueOnce([]);
    const server = new FakeServer();

    registerReviewTools(
      server,
      context({
        MergeRequests: { all: vi.fn(), show, allDiffs },
        MergeRequestDiscussions: { all: allDiscussions }
      })
    );

    const response = await server.getTool("plan_review_comments").handler({
      project_id: 99,
      merge_request_iid: 4,
      findings: [
        {
          title: "Risk",
          body: "This API needs a test",
          file_path: "src/api.ts",
          line: 1,
          side: "new"
        }
      ]
    });
    const payload = JSON.parse(responseBody(response));

    expect(payload.data).toMatchObject({
      counts: { total: 1, diff: 1, general: 0, duplicates: 0 },
      comments: [
        {
          kind: "diff",
          mapping_status: "mapped",
          position: {
            new_path: "src/api.ts",
            new_line: 1
          }
        }
      ]
    });
  });
});

describe("submit_review_comments", () => {
  it("requires batch write confirmation", async () => {
    const server = new FakeServer();
    registerReviewTools(server, context({}));

    const response = await server.getTool("submit_review_comments").handler({
      project_id: 1,
      merge_request_iid: 2,
      comments: [plannedGeneralComment()]
    });
    const payload = JSON.parse(responseBody(response));

    expect(payload.data).toMatchObject({
      ok: false,
      error: { message: "Batch write operation requires confirm_write: true." }
    });
  });

  it("dry-runs planned comments without calling GitLab writes", async () => {
    const createNote = vi.fn();
    const createDiscussion = vi.fn();
    const server = new FakeServer();
    registerReviewTools(
      server,
      context({
        MergeRequestNotes: { create: createNote },
        MergeRequestDiscussions: { all: vi.fn(), create: createDiscussion }
      })
    );

    const response = await server.getTool("submit_review_comments").handler({
      project_id: 1,
      merge_request_iid: 2,
      confirm_write: true,
      dry_run: true,
      comments: [plannedGeneralComment(), plannedDiffComment()]
    });
    const payload = JSON.parse(responseBody(response));

    expect(createNote).not.toHaveBeenCalled();
    expect(createDiscussion).not.toHaveBeenCalled();
    expect(payload.data.counts).toMatchObject({
      total: 2,
      dry_run: 2,
      posted: 0
    });
  });

  it("skips duplicate planned comments by default", async () => {
    const createNote = vi.fn();
    const server = new FakeServer();
    registerReviewTools(server, context({ MergeRequestNotes: { create: createNote } }));

    const response = await server.getTool("submit_review_comments").handler({
      project_id: 1,
      merge_request_iid: 2,
      confirm_write: true,
      dry_run: false,
      comments: [{ ...plannedGeneralComment(), duplicate: true, duplicate_reason: "Already exists" }]
    });
    const payload = JSON.parse(responseBody(response));

    expect(createNote).not.toHaveBeenCalled();
    expect(payload.data).toMatchObject({
      counts: { skipped: 1 },
      results: [{ status: "skipped", reason: "Already exists" }]
    });
  });

  it("continues after a failed planned comment", async () => {
    const createNote = vi
      .fn()
      .mockRejectedValueOnce(new Error("GitLab 500"))
      .mockResolvedValueOnce({ id: 2 });
    const server = new FakeServer();
    registerReviewTools(server, context({ MergeRequestNotes: { create: createNote } }));

    const response = await server.getTool("submit_review_comments").handler({
      project_id: 1,
      merge_request_iid: 2,
      confirm_write: true,
      dry_run: false,
      comments: [plannedGeneralComment("a"), plannedGeneralComment("b")]
    });
    const payload = JSON.parse(responseBody(response));

    expect(createNote).toHaveBeenCalledTimes(2);
    expect(payload.data.counts).toMatchObject({
      failed: 1,
      posted: 1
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

function plannedGeneralComment(fingerprint = "general-1") {
  return {
    fingerprint,
    severity: "medium",
    title: "General finding",
    body: "Please check this.",
    kind: "general",
    duplicate: false,
    mapping_status: "general_fallback"
  };
}

function plannedDiffComment() {
  return {
    fingerprint: "diff-1",
    severity: "high",
    title: "Diff finding",
    body: "Please check this line.",
    kind: "diff",
    duplicate: false,
    mapping_status: "mapped",
    position: {
      base_sha: "base",
      start_sha: "start",
      head_sha: "head",
      old_path: "src/a.ts",
      new_path: "src/a.ts",
      position_type: "text",
      new_line: 3
    }
  };
}
