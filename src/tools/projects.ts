import { z } from "zod";
import { collectPages } from "../gitlab/pagination.js";
import { gitlabFailure } from "../gitlab/errors.js";
import { ok } from "../mcp/responses.js";
import type { GitLabProject, ToolContext, ToolRegistrar } from "./types.js";

export const getProjectsInput = z.object({
  verbose: z.boolean().optional().default(false),
  search: z.string().optional()
});

export function registerProjectTools(server: ToolRegistrar, context: ToolContext): void {
  server.tool(
    "get_projects",
    "List accessible GitLab projects, applying configured allowlist and optional search filters.",
    getProjectsInput.shape,
    async (input) => {
      try {
        const search = input.search?.trim() || context.config.projectSearchTerm;
        const projects = await collectPages<GitLabProject>((page, perPage) =>
          context.gitlab.Projects.all({
            membership: true,
            search,
            minAccessLevel: context.config.minAccessLevel,
            page,
            perPage
          })
        );

        const filtered = applyProjectAllowlist(projects, context.config.projectAllowlist);

        return ok({
          projects: input.verbose ? filtered : filtered.map(toProjectSummary),
          count: filtered.length,
          allowlistApplied: context.config.projectAllowlist.length > 0
        });
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );
}

export function applyProjectAllowlist(projects: GitLabProject[], allowlist: string[]): GitLabProject[] {
  if (allowlist.length === 0) {
    return projects;
  }

  const allowed = new Set(allowlist);
  return projects.filter((project) => {
    const id = String(project.id);
    return allowed.has(id) || Boolean(project.path_with_namespace && allowed.has(project.path_with_namespace));
  });
}

function toProjectSummary(project: GitLabProject) {
  return {
    id: project.id,
    name: project.name,
    name_with_namespace: project.name_with_namespace,
    path_with_namespace: project.path_with_namespace,
    web_url: project.web_url,
    default_branch: project.default_branch,
    visibility: project.visibility,
    access_level: projectAccessLevel(project)
  };
}

function projectAccessLevel(project: GitLabProject): number | undefined {
  return Math.max(
    project.permissions?.project_access?.access_level ?? 0,
    project.permissions?.group_access?.access_level ?? 0
  );
}
