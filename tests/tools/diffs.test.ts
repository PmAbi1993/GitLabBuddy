import { describe, expect, it, vi } from "vitest";
import { registerDiffTools } from "../../src/tools/diffs.js";
import type { ToolContext } from "../../src/tools/types.js";
import { FakeServer } from "../helpers/fakeServer.js";

describe("get_merge_request_diffs", () => {
  it("returns shaped diffs with truncation metadata", async () => {
    const allDiffs = vi.fn().mockResolvedValueOnce([
      {
        old_path: "src/a.ts",
        new_path: "src/a.ts",
        diff: "+const value = 1;\n"
      },
      {
        old_path: "src/b.ts",
        new_path: "src/b.ts",
        diff: "+".repeat(20)
      }
    ]);
    const server = new FakeServer();
    registerDiffTools(server, context({ MergeRequests: { all: vi.fn(), show: vi.fn(), allDiffs } }));

    const response = await server.getTool("get_merge_request_diffs").handler({
      project_id: "team/project",
      merge_request_iid: 5,
      max_diff_bytes: 18
    });
    const payload = JSON.parse(responseBody(response));

    expect(allDiffs).toHaveBeenCalledWith("team/project", 5, { page: 1, perPage: 100 });
    expect(payload.data).toMatchObject({
      total_files: 2,
      returned_files: 2,
      truncated: true,
      files: [
        { new_path: "src/a.ts", diff: "+const value = 1;\n" },
        {
          new_path: "src/b.ts",
          truncated: true,
          truncation_reason: "Patch omitted because response diff byte cap was reached."
        }
      ]
    });
  });

  it("filters by old or new path", async () => {
    const allDiffs = vi.fn().mockResolvedValueOnce([
      { old_path: "old.ts", new_path: "new.ts", diff: "+new\n", renamed_file: true },
      { old_path: "skip.ts", new_path: "skip.ts", diff: "+skip\n" }
    ]);
    const server = new FakeServer();
    registerDiffTools(server, context({ MergeRequests: { all: vi.fn(), show: vi.fn(), allDiffs } }));

    const response = await server.getTool("get_merge_request_diffs").handler({
      project_id: 1,
      merge_request_iid: 2,
      file_paths: ["new.ts"]
    });
    const payload = JSON.parse(responseBody(response));

    expect(payload.data.files).toHaveLength(1);
    expect(payload.data.files[0]).toMatchObject({
      old_path: "old.ts",
      new_path: "new.ts",
      renamed_file: true
    });
  });

  it("redacts secrets from returned patches", async () => {
    const allDiffs = vi.fn().mockResolvedValueOnce([
      {
        old_path: "verify-gitlab.js",
        new_path: "verify-gitlab.js",
        diff: '+  token: "glpat-abcdefghijklmnopqrstuvwxyz123456",\n'
      }
    ]);
    const server = new FakeServer();
    registerDiffTools(server, context({ MergeRequests: { all: vi.fn(), show: vi.fn(), allDiffs } }));

    const response = await server.getTool("get_merge_request_diffs").handler({
      project_id: 1,
      merge_request_iid: 2
    });
    const payload = JSON.parse(responseBody(response));

    expect(payload.data.files[0].diff).toContain("[REDACTED_SECRET]");
    expect(payload.data.files[0].diff).not.toContain("glpat-");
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
