import { z } from "zod";
import { collectPages } from "../gitlab/pagination.js";
import { gitlabFailure } from "../gitlab/errors.js";
import { ok } from "../mcp/responses.js";
import { projectIdSchema } from "../mcp/schemas.js";
import { groupDiscussions } from "../review/discussionSummary.js";
import type { GitLabDiscussion, ToolContext, ToolRegistrar } from "./types.js";

export const getMergeRequestDiscussionsInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  unresolved_only: z.boolean().optional().default(false),
  include_resolved: z.boolean().optional().default(true),
  verbose: z.boolean().optional().default(false)
});

export async function fetchMergeRequestDiscussions(
  context: ToolContext,
  input: z.infer<typeof getMergeRequestDiscussionsInput>
) {
  if (!context.gitlab.MergeRequestDiscussions?.all) {
    throw new Error("GitLab client does not support MergeRequestDiscussions.all.");
  }

  const discussions = await collectPages<GitLabDiscussion>((page, perPage) =>
    context.gitlab.MergeRequestDiscussions?.all?.(input.project_id, input.merge_request_iid, {
      page,
      perPage
    }) ?? Promise.resolve([])
  );

  if (input.verbose) {
    return {
      discussions,
      count: discussions.length
    };
  }

  const grouped = groupDiscussions(discussions);

  if (input.unresolved_only) {
    return {
      unresolved: grouped.unresolved,
      counts: grouped.counts
    };
  }

  if (!input.include_resolved) {
    return {
      unresolved: grouped.unresolved,
      general: grouped.general.filter((discussion) => !discussion.resolvable),
      diff: grouped.diff.filter((discussion) => !discussion.resolvable || !discussion.resolved),
      counts: grouped.counts
    };
  }

  return grouped;
}

export function registerDiscussionTools(server: ToolRegistrar, context: ToolContext): void {
  server.tool(
    "get_merge_request_discussions",
    "Fetch GitLab merge request discussions grouped by resolution state and note position.",
    getMergeRequestDiscussionsInput.shape,
    async (input) => {
      try {
        return ok(await fetchMergeRequestDiscussions(context, input));
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );
}
