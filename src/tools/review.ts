import { z } from "zod";
import { gitlabFailure } from "../gitlab/errors.js";
import { ok } from "../mcp/responses.js";
import { projectIdSchema } from "../mcp/schemas.js";
import { planReviewComments } from "../review/commentPlanner.js";
import { reviewFindingsSchema } from "../review/findings.js";
import { fetchMergeRequestDiffs } from "./diffs.js";
import { fetchMergeRequestDiscussions } from "./discussions.js";
import { createMergeRequestDiffNote, createMergeRequestNote } from "./discussions.js";
import type { GitLabDiscussion, GitLabMergeRequest, GitLabMergeRequestDiff, ToolContext, ToolRegistrar } from "./types.js";

export const prepareReviewContextInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  include_patch: z.boolean().optional().default(true),
  max_files: z.number().int().positive().optional(),
  max_diff_bytes: z.number().int().positive().optional(),
  unresolved_discussions_only: z.boolean().optional().default(true)
});

export const planReviewCommentsInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  findings: reviewFindingsSchema
});

const plannedCommentInput = z.object({
  fingerprint: z.string().min(1),
  severity: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  kind: z.enum(["diff", "general"]),
  duplicate: z.boolean().default(false),
  duplicate_reason: z.string().optional(),
  mapping_status: z.enum(["mapped", "general_fallback", "duplicate"]),
  fallback_reason: z.string().optional(),
  position: z
    .object({
      base_sha: z.string().min(1).optional(),
      start_sha: z.string().min(1).optional(),
      head_sha: z.string().min(1).optional(),
      old_path: z.string().min(1).optional(),
      new_path: z.string().min(1).optional(),
      position_type: z.literal("text").optional(),
      old_line: z.number().int().positive().nullable().optional(),
      new_line: z.number().int().positive().nullable().optional()
    })
    .optional()
});

export const submitReviewCommentsInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  comments: z.array(plannedCommentInput).min(1),
  confirm_write: z.boolean().optional().default(false),
  dry_run: z.boolean().optional(),
  skip_duplicates: z.boolean().optional().default(true)
});

export function registerReviewTools(server: ToolRegistrar, context: ToolContext): void {
  server.tool(
    "prepare_review_context",
    "Prepare compact merge request metadata, diffs, discussions, approvals, and pipeline state for AI review.",
    prepareReviewContextInput.shape,
    async (input) => {
      try {
        const mergeRequest = await context.gitlab.MergeRequests.show(
          input.project_id,
          input.merge_request_iid
        );

        const [approvals, pipelines, diffs, discussions] = await Promise.all([
          fetchApprovals(context, input.project_id, input.merge_request_iid),
          fetchPipelines(context, input.project_id, input.merge_request_iid, mergeRequest),
          fetchMergeRequestDiffs(context, {
            project_id: input.project_id,
            merge_request_iid: input.merge_request_iid,
            include_patch: input.include_patch,
            max_files: input.max_files,
            max_diff_bytes: input.max_diff_bytes,
            verbose: false
          }),
          fetchMergeRequestDiscussions(context, {
            project_id: input.project_id,
            merge_request_iid: input.merge_request_iid,
            unresolved_only: input.unresolved_discussions_only,
            include_resolved: !input.unresolved_discussions_only,
            verbose: false
          })
        ]);

        return ok({
          merge_request: toReviewMergeRequestSummary(mergeRequest),
          approvals,
          latest_pipeline: pipelines[0] ?? null,
          diffs,
          discussions,
          review_guidance: {
            prioritize: [
              "correctness",
              "security",
              "data_loss_or_privacy",
              "breaking_changes",
              "missing_tests",
              "meaningful_performance_regressions"
            ],
            avoid: [
              "duplicating unresolved discussions",
              "style-only comments",
              "comments on generated or vendored files unless risk is clear"
            ]
          }
        });
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );

  server.tool(
    "plan_review_comments",
    "Plan GitLab review comments from proposed findings without posting them.",
    planReviewCommentsInput.shape,
    async (input) => {
      try {
        const [mergeRequest, diffs, discussions] = await Promise.all([
          context.gitlab.MergeRequests.show(input.project_id, input.merge_request_iid),
          fetchRawDiffs(context, input.project_id, input.merge_request_iid),
          fetchRawDiscussions(context, input.project_id, input.merge_request_iid)
        ]);

        return ok(
          planReviewComments({
            mergeRequest,
            diffs,
            discussions,
            findings: input.findings
          })
        );
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );

  server.tool(
    "submit_review_comments",
    "Submit planned review comments to GitLab with dry-run and explicit write confirmation.",
    submitReviewCommentsInput.shape,
    async (input) => {
      try {
        return ok(await submitReviewComments(context, input));
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );
}

export async function submitReviewComments(
  context: ToolContext,
  input: z.infer<typeof submitReviewCommentsInput>
) {
  if (!input.confirm_write) {
    return {
      ok: false,
      error: {
        message: "Batch write operation requires confirm_write: true.",
        hint: "Use dry_run: true with confirm_write: true to preview planned writes."
      }
    };
  }

  const results = [];

  for (const comment of input.comments) {
    if (comment.duplicate && input.skip_duplicates) {
      results.push({
        fingerprint: comment.fingerprint,
        status: "skipped",
        reason: comment.duplicate_reason ?? "Duplicate planned comment skipped."
      });
      continue;
    }

    try {
      const body = formatSubmittedComment(comment);
      const result =
        comment.kind === "diff" && comment.position
          ? await createMergeRequestDiffNote(context, {
              projectId: input.project_id,
              mergeRequestIid: input.merge_request_iid,
              body,
              position: comment.position,
              confirmWrite: input.confirm_write,
              dryRun: input.dry_run
            })
          : await createMergeRequestNote(context, {
              projectId: input.project_id,
              mergeRequestIid: input.merge_request_iid,
              body,
              confirmWrite: input.confirm_write,
              dryRun: input.dry_run
            });

      results.push({
        fingerprint: comment.fingerprint,
        ...result
      });
    } catch (error) {
      results.push({
        fingerprint: comment.fingerprint,
        status: "failed",
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  return {
    ok: true,
    results,
    counts: {
      total: results.length,
      posted: results.filter((result) => result.status === "posted").length,
      dry_run: results.filter((result) => result.status === "dry_run").length,
      skipped: results.filter((result) => result.status === "skipped").length,
      failed: results.filter((result) => result.status === "failed").length
    }
  };
}

function formatSubmittedComment(comment: z.infer<typeof plannedCommentInput>): string {
  return `**${comment.severity.toUpperCase()}**: ${comment.title}\n\n${comment.body}`;
}

async function fetchRawDiffs(
  context: ToolContext,
  projectId: string | number,
  mergeRequestIid: number
): Promise<GitLabMergeRequestDiff[]> {
  if (!context.gitlab.MergeRequests.allDiffs) {
    throw new Error("GitLab client does not support MergeRequests.allDiffs.");
  }

  return context.gitlab.MergeRequests.allDiffs(projectId, mergeRequestIid, {
    page: 1,
    perPage: context.config.reviewMaxFiles
  });
}

async function fetchRawDiscussions(
  context: ToolContext,
  projectId: string | number,
  mergeRequestIid: number
): Promise<GitLabDiscussion[]> {
  if (!context.gitlab.MergeRequestDiscussions?.all) {
    throw new Error("GitLab client does not support MergeRequestDiscussions.all.");
  }

  return context.gitlab.MergeRequestDiscussions.all(projectId, mergeRequestIid, {
    page: 1,
    perPage: 100
  });
}

async function fetchApprovals(
  context: ToolContext,
  projectId: string | number,
  mergeRequestIid: number
): Promise<unknown> {
  return (
    context.gitlab.MergeRequestApprovals?.show?.(projectId, mergeRequestIid).catch((error: unknown) => ({
      unavailable: true,
      reason: String(error)
    })) ?? Promise.resolve(null)
  );
}

async function fetchPipelines(
  context: ToolContext,
  projectId: string | number,
  mergeRequestIid: number,
  mergeRequest: GitLabMergeRequest
): Promise<unknown[]> {
  const mrPipelines = context.gitlab.MergeRequests.allPipelines?.(projectId, mergeRequestIid, {
    perPage: 1
  });

  if (mrPipelines) {
    return mrPipelines.catch((error: unknown) => [{ unavailable: true, reason: String(error) }]);
  }

  return (
    context.gitlab.Pipelines?.all?.(projectId, {
      ref: mergeRequest.source_branch,
      perPage: 1
    }).catch((error: unknown) => [{ unavailable: true, reason: String(error) }]) ??
    Promise.resolve([])
  );
}

function toReviewMergeRequestSummary(mergeRequest: GitLabMergeRequest) {
  return {
    id: mergeRequest.id,
    iid: mergeRequest.iid,
    project_id: mergeRequest.project_id,
    title: mergeRequest.title,
    description: mergeRequest.description,
    state: mergeRequest.state,
    draft: mergeRequest.draft ?? mergeRequest.work_in_progress ?? false,
    source_branch: mergeRequest.source_branch,
    target_branch: mergeRequest.target_branch,
    web_url: mergeRequest.web_url,
    author: mergeRequest.author,
    assignees: mergeRequest.assignees,
    reviewers: mergeRequest.reviewers,
    labels: mergeRequest.labels,
    milestone: mergeRequest.milestone,
    merge_status: mergeRequest.merge_status,
    detailed_merge_status: mergeRequest.detailed_merge_status,
    diff_refs: mergeRequest.diff_refs,
    created_at: mergeRequest.created_at,
    updated_at: mergeRequest.updated_at
  };
}
