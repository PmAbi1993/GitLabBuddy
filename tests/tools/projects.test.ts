import { describe, expect, it, vi } from "vitest";
import { registerProjectTools } from "../../src/tools/projects.js";
import type { ToolContext } from "../../src/tools/types.js";
import { FakeServer } from "../helpers/fakeServer.js";

describe("get_projects", () => {
  it("lists filtered project summaries", async () => {
    const all = vi.fn().mockResolvedValueOnce([
      {
        id: 1,
        name: "Allowed",
        path_with_namespace: "team/allowed",
        permissions: { project_access: { access_level: 40 } }
      },
      { id: 2, name: "Other", path_with_namespace: "team/other" }
    ]);
    const server = new FakeServer();
    registerProjectTools(server, context({ Projects: { all } }, ["team/allowed"]));

    const response = await server.getTool("get_projects").handler({ search: "allowed" });
    const payload = JSON.parse(responseBody(response));

    expect(all).toHaveBeenCalledWith({
      membership: true,
      search: "allowed",
      minAccessLevel: undefined,
      page: 1,
      perPage: 100
    });
    expect(payload.data).toMatchObject({
      count: 1,
      allowlistApplied: true,
      projects: [{ id: 1, name: "Allowed", access_level: 40 }]
    });
  });
});

function context(gitlab: Partial<ToolContext["gitlab"]>, allowlist: string[]): ToolContext {
  return {
    config: {
      gitlabToken: "token-placeholder",
      gitlabHost: "https://gitlab.example.com",
      projectAllowlist: allowlist,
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
