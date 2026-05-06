import { describe, expect, it, vi } from "vitest";
import { registerDiscussionTools } from "../../src/tools/discussions.js";
import type { ToolContext } from "../../src/tools/types.js";
import { FakeServer } from "../helpers/fakeServer.js";

describe("get_merge_request_discussions", () => {
  it("groups discussions by resolution state and position", async () => {
    const all = vi.fn().mockResolvedValueOnce([
      {
        id: "unresolved-diff",
        notes: [
          {
            id: 1,
            body: "Potential bug",
            resolvable: true,
            resolved: false,
            position: { new_path: "src/a.ts", new_line: 10 }
          }
        ]
      },
      {
        id: "resolved-general",
        notes: [{ id: 2, body: "Done", resolvable: true, resolved: true }]
      }
    ]);
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestDiscussions: { all } }));

    const response = await server.getTool("get_merge_request_discussions").handler({
      project_id: 1,
      merge_request_iid: 2
    });
    const payload = JSON.parse(responseBody(response));

    expect(payload.data.counts).toEqual({
      discussions: 2,
      notes: 2,
      unresolved: 1,
      resolved: 1,
      general: 1,
      diff: 1
    });
    expect(payload.data.unresolved[0]).toMatchObject({
      id: "unresolved-diff",
      kind: "diff",
      resolved: false
    });
  });

  it("can return unresolved discussions only", async () => {
    const all = vi.fn().mockResolvedValueOnce([
      { id: "open", notes: [{ id: 1, body: "Open", resolvable: true, resolved: false }] },
      { id: "done", notes: [{ id: 2, body: "Done", resolvable: true, resolved: true }] }
    ]);
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestDiscussions: { all } }));

    const response = await server.getTool("get_merge_request_discussions").handler({
      project_id: 1,
      merge_request_iid: 2,
      unresolved_only: true
    });
    const payload = JSON.parse(responseBody(response));

    expect(payload.data.unresolved).toHaveLength(1);
    expect(payload.data.unresolved[0].id).toBe("open");
  });

  it("redacts secrets from discussion bodies", async () => {
    const all = vi.fn().mockResolvedValueOnce([
      {
        id: "secret-thread",
        notes: [
          {
            id: 1,
            body: "Please remove GITLAB_TOKEN=super-secret-token-value-12345",
            resolvable: true,
            resolved: false
          }
        ]
      }
    ]);
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestDiscussions: { all } }));

    const response = await server.getTool("get_merge_request_discussions").handler({
      project_id: 1,
      merge_request_iid: 2,
      unresolved_only: true
    });
    const payload = JSON.parse(responseBody(response));

    expect(payload.data.unresolved[0].notes[0].body).toContain("[REDACTED_SECRET]");
    expect(payload.data.unresolved[0].notes[0].body).not.toContain("super-secret");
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
