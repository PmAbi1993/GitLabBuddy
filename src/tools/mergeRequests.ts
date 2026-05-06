import { z } from "zod";
import { gitlabFailure } from "../gitlab/errors.js";
import { ok } from "../mcp/responses.js";
import { projectIdSchema } from "../mcp/schemas.js";
import type { GitLabMergeRequest, ToolContext, ToolRegistrar } from "./types.js";

const mergeRequestStateSchema = z.enum(["opened", "closed", "locked", "merged", "all"]).default("opened");

export const listMergeRequestsInput = z.object({
  project_id: projectIdSchema,
  state: mergeRequestStateSchema.optional().default("opened"),
  author_username: z.string().optional(),
  assignee_username: z.string().optional(),
  reviewer_username: z.string().optional(),
  target_branch: z.string().optional(),
  source_branch: z.string().optional(),
  labels: z.array(z.string()).optional(),
  updated_after: z.string().datetime().optional(),
  verbose: z.boolean().optional().default(false)
});

export const getMergeRequestInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  verbose: z.boolean().optional().default(false)
});

export function registerMergeRequestTools(server: ToolRegistrar, context: ToolContext): void {
  server.tool(
    "list_merge_requests",
    "List GitLab merge requests for a project with review-oriented filters.",
    listMergeRequestsInput.shape,
    async (input) => {
      try {
        const mergeRequests = await context.gitlab.MergeRequests.all({
          projectId: input.project_id,
          state: input.state,
          authorUsername: input.author_username,
          assigneeUsername: input.assignee_username,
          reviewerUsername: input.reviewer_username,
          targetBranch: input.target_branch,
          sourceBranch: input.source_branch,
          labels: input.labels?.join(","),
          updatedAfter: input.updated_after
        });

        return ok({
          merge_requests: input.verbose ? mergeRequests : mergeRequests.map(toMergeRequestSummary),
          count: mergeRequests.length
        });
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );

  server.tool(
    "get_merge_request",
    "Fetch GitLab merge request metadata needed before reviewing diffs and discussions.",
    getMergeRequestInput.shape,
    async (input) => {
      try {
        const mergeRequest = await context.gitlab.MergeRequests.show(
          input.project_id,
          input.merge_request_iid
        );
        const approvals = await context.gitlab.MergeRequestApprovals?.show?.(
          input.project_id,
          input.merge_request_iid
        ).catch((error: unknown) => ({ unavailable: true, reason: String(error) }));
        const pipelines = await context.gitlab.Pipelines?.all?.(input.project_id, {
          ref: mergeRequest.source_branch,
          perPage: 1
        }).catch((error: unknown) => [{ unavailable: true, reason: String(error) }]);

        return ok({
          merge_request: input.verbose ? mergeRequest : toMergeRequestDetails(mergeRequest),
          approvals,
          latest_pipeline: pipelines?.[0] ?? null
        });
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );
}

function toMergeRequestSummary(mergeRequest: GitLabMergeRequest) {
  return {
    iid: mergeRequest.iid,
    title: mergeRequest.title,
    state: mergeRequest.state,
    draft: mergeRequest.draft ?? mergeRequest.work_in_progress ?? false,
    source_branch: mergeRequest.source_branch,
    target_branch: mergeRequest.target_branch,
    web_url: mergeRequest.web_url,
    author: mergeRequest.author,
    reviewers: mergeRequest.reviewers,
    labels: mergeRequest.labels,
    updated_at: mergeRequest.updated_at
  };
}

function toMergeRequestDetails(mergeRequest: GitLabMergeRequest) {
  return {
    ...toMergeRequestSummary(mergeRequest),
    id: mergeRequest.id,
    project_id: mergeRequest.project_id,
    description: mergeRequest.description,
    assignees: mergeRequest.assignees,
    milestone: mergeRequest.milestone,
    merge_status: mergeRequest.merge_status,
    detailed_merge_status: mergeRequest.detailed_merge_status,
    diff_refs: mergeRequest.diff_refs,
    created_at: mergeRequest.created_at
  };
}
