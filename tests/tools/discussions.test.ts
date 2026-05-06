import { afterEach, describe, expect, it, vi } from "vitest";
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

describe("merge request write tools", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requires confirmation before creating a general note", async () => {
    const create = vi.fn();
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestNotes: { create } }));

    const response = await server.getTool("create_merge_request_note").handler({
      project_id: 1,
      merge_request_iid: 2,
      body: "Do not post"
    });
    const payload = JSON.parse(responseBody(response));

    expect(create).not.toHaveBeenCalled();
    expect(payload.data).toMatchObject({
      ok: false,
      status: "failed",
      error: { message: "Write operation requires confirm_write: true." }
    });
  });

  it("dry-runs general notes without calling GitLab", async () => {
    const create = vi.fn();
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestNotes: { create } }));

    const response = await server.getTool("create_merge_request_note").handler({
      project_id: 1,
      merge_request_iid: 2,
      body: "Preview only",
      confirm_write: true,
      dry_run: true
    });
    const payload = JSON.parse(responseBody(response));

    expect(create).not.toHaveBeenCalled();
    expect(payload.data).toMatchObject({
      status: "dry_run",
      kind: "general",
      body: "Preview only"
    });
  });

  it("creates general notes when confirmed and not dry-run", async () => {
    const create = vi.fn().mockResolvedValueOnce({ id: 123 });
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestNotes: { create } }));

    const response = await server.getTool("create_merge_request_note").handler({
      project_id: "team/project",
      merge_request_iid: 2,
      body: "Post this",
      confirm_write: true,
      dry_run: false
    });
    const payload = JSON.parse(responseBody(response));

    expect(create).toHaveBeenCalledWith("team/project", 2, "Post this");
    expect(payload.data).toMatchObject({
      status: "posted",
      kind: "general",
      result: { id: 123 }
    });
  });

  it("creates diff notes with position data when confirmed", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      text: async () => JSON.stringify({ id: "discussion" })
    });
    vi.stubGlobal("fetch", fetch);
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestDiscussions: { all: vi.fn() } }));

    const position = {
      base_sha: "base",
      start_sha: "start",
      head_sha: "head",
      old_path: "src/a.ts",
      new_path: "src/a.ts",
      position_type: "text" as const,
      new_line: 10
    };
    const response = await server.getTool("create_merge_request_diff_note").handler({
      project_id: 1,
      merge_request_iid: 2,
      body: "Line comment",
      position,
      confirm_write: true,
      dry_run: false
    });
    const payload = JSON.parse(responseBody(response));

    expect(fetch).toHaveBeenCalledWith(
      "https://gitlab.example.com/api/v4/projects/1/merge_requests/2/discussions",
      {
        method: "POST",
        headers: {
          "PRIVATE-TOKEN": "token-placeholder",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          body: "Line comment",
          position
        })
      }
    );
    expect(payload.data).toMatchObject({
      status: "posted",
      kind: "diff",
      result: { id: "discussion" }
    });
  });

  it("requires confirmation before resolving a discussion", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestDiscussions: { all: vi.fn() } }));

    const response = await server.getTool("resolve_discussion").handler({
      project_id: 1,
      merge_request_iid: 2,
      discussion_id: "abc123"
    });
    const payload = JSON.parse(responseBody(response));

    expect(fetch).not.toHaveBeenCalled();
    expect(payload.data).toMatchObject({
      ok: false,
      status: "failed",
      error: { message: "Write operation requires confirm_write: true." }
    });
  });

  it("dry-runs discussion resolution without calling GitLab", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestDiscussions: { all: vi.fn() } }));

    const response = await server.getTool("resolve_discussion").handler({
      project_id: 1,
      merge_request_iid: 2,
      discussion_id: "abc123",
      confirm_write: true,
      dry_run: true
    });
    const payload = JSON.parse(responseBody(response));

    expect(fetch).not.toHaveBeenCalled();
    expect(payload.data).toMatchObject({
      status: "dry_run",
      kind: "discussion_resolution",
      discussion_id: "abc123",
      resolved: true
    });
  });

  it("resolves an exact discussion when confirmed", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      text: async () => JSON.stringify({ id: "abc/123", resolved: true })
    });
    vi.stubGlobal("fetch", fetch);
    const server = new FakeServer();
    registerDiscussionTools(server, context({ MergeRequestDiscussions: { all: vi.fn() } }));

    const response = await server.getTool("resolve_discussion").handler({
      project_id: "team/project",
      merge_request_iid: 2,
      discussion_id: "abc/123",
      confirm_write: true,
      dry_run: false
    });
    const payload = JSON.parse(responseBody(response));

    expect(fetch).toHaveBeenCalledWith(
      "https://gitlab.example.com/api/v4/projects/team%2Fproject/merge_requests/2/discussions/abc%2F123",
      {
        method: "PUT",
        headers: {
          "PRIVATE-TOKEN": "token-placeholder",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ resolved: true })
      }
    );
    expect(payload.data).toMatchObject({
      status: "resolved",
      kind: "discussion_resolution",
      discussion_id: "abc/123",
      result: { id: "abc/123", resolved: true }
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
