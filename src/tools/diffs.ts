import { z } from "zod";
import { collectPages } from "../gitlab/pagination.js";
import { gitlabFailure } from "../gitlab/errors.js";
import { ok } from "../mcp/responses.js";
import { projectIdSchema } from "../mcp/schemas.js";
import { shapeDiffs } from "../review/diffLimits.js";
import type { GitLabMergeRequestDiff, ToolContext, ToolRegistrar } from "./types.js";

export const getMergeRequestDiffsInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  file_paths: z.array(z.string().min(1)).optional(),
  include_patch: z.boolean().optional().default(true),
  max_files: z.number().int().positive().optional(),
  max_diff_bytes: z.number().int().positive().optional(),
  verbose: z.boolean().optional().default(false)
});

export async function fetchMergeRequestDiffs(
  context: ToolContext,
  input: z.infer<typeof getMergeRequestDiffsInput>
) {
  if (!context.gitlab.MergeRequests.allDiffs) {
    throw new Error("GitLab client does not support MergeRequests.allDiffs.");
  }

  const diffs = await collectPages<GitLabMergeRequestDiff>((page, perPage) =>
    context.gitlab.MergeRequests.allDiffs?.(input.project_id, input.merge_request_iid, {
      page,
      perPage
    }) ?? Promise.resolve([])
  );

  if (input.verbose) {
    return {
      files: diffs,
      count: diffs.length
    };
  }

  return shapeDiffs(diffs, {
    maxFiles: input.max_files ?? context.config.reviewMaxFiles,
    maxBytes: input.max_diff_bytes ?? context.config.reviewMaxDiffBytes,
    file_paths: input.file_paths,
    include_patch: input.include_patch
  });
}

export function registerDiffTools(server: ToolRegistrar, context: ToolContext): void {
  server.tool(
    "get_merge_request_diffs",
    "Fetch changed files and patches for a GitLab merge request with truncation metadata.",
    getMergeRequestDiffsInput.shape,
    async (input) => {
      try {
        return ok(await fetchMergeRequestDiffs(context, input));
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );
}
