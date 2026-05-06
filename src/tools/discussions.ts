import { z } from "zod";
import { collectPages } from "../gitlab/pagination.js";
import { gitlabFailure } from "../gitlab/errors.js";
import { ok } from "../mcp/responses.js";
import { projectIdSchema } from "../mcp/schemas.js";
import { groupDiscussions } from "../review/discussionSummary.js";
import { redactSecrets } from "../review/redaction.js";
import type { GitLabDiscussion, GitLabDiscussionPosition, ToolContext, ToolRegistrar } from "./types.js";

export const getMergeRequestDiscussionsInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  unresolved_only: z.boolean().optional().default(false),
  include_resolved: z.boolean().optional().default(true),
  verbose: z.boolean().optional().default(false)
});

const diffPositionInput = z.object({
  base_sha: z.string().min(1),
  start_sha: z.string().min(1),
  head_sha: z.string().min(1),
  old_path: z.string().min(1),
  new_path: z.string().min(1),
  position_type: z.literal("text").default("text"),
  old_line: z.number().int().positive().nullable().optional(),
  new_line: z.number().int().positive().nullable().optional()
});

export const createMergeRequestNoteInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  body: z.string().min(1),
  confirm_write: z.boolean().optional().default(false),
  dry_run: z.boolean().optional()
});

export const createMergeRequestDiffNoteInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  body: z.string().min(1),
  position: diffPositionInput,
  confirm_write: z.boolean().optional().default(false),
  dry_run: z.boolean().optional()
});

export const resolveDiscussionInput = z.object({
  project_id: projectIdSchema,
  merge_request_iid: z.number().int().positive(),
  discussion_id: z.string().min(1),
  confirm_write: z.boolean().optional().default(false),
  dry_run: z.boolean().optional()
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

  server.tool(
    "create_merge_request_note",
    "Create a general GitLab merge request note. Requires confirm_write: true and supports dry_run.",
    createMergeRequestNoteInput.shape,
    async (input) => {
      try {
        return ok(
          await createMergeRequestNote(context, {
            projectId: input.project_id,
            mergeRequestIid: input.merge_request_iid,
            body: input.body,
            confirmWrite: input.confirm_write,
            dryRun: input.dry_run
          })
        );
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );

  server.tool(
    "create_merge_request_diff_note",
    "Create a line-specific GitLab merge request discussion. Requires confirm_write: true and supports dry_run.",
    createMergeRequestDiffNoteInput.shape,
    async (input) => {
      try {
        return ok(
          await createMergeRequestDiffNote(context, {
            projectId: input.project_id,
            mergeRequestIid: input.merge_request_iid,
            body: input.body,
            position: input.position,
            confirmWrite: input.confirm_write,
            dryRun: input.dry_run
          })
        );
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );

  server.tool(
    "resolve_discussion",
    "Resolve an exact GitLab merge request discussion. Requires confirm_write: true and supports dry_run.",
    resolveDiscussionInput.shape,
    async (input) => {
      try {
        return ok(
          await resolveDiscussion(context, {
            projectId: input.project_id,
            mergeRequestIid: input.merge_request_iid,
            discussionId: input.discussion_id,
            confirmWrite: input.confirm_write,
            dryRun: input.dry_run
          })
        );
      } catch (error) {
        return gitlabFailure(error);
      }
    }
  );
}

export interface CreateNoteRequest {
  projectId: string | number;
  mergeRequestIid: number;
  body: string;
  confirmWrite: boolean;
  dryRun?: boolean | undefined;
}

export interface CreateDiffNoteRequest extends CreateNoteRequest {
  position: GitLabDiscussionPosition;
}

export interface ResolveDiscussionRequest {
  projectId: string | number;
  mergeRequestIid: number;
  discussionId: string;
  confirmWrite: boolean;
  dryRun?: boolean | undefined;
}

export async function createMergeRequestNote(context: ToolContext, request: CreateNoteRequest) {
  const guard = guardWrite(context, request.confirmWrite, request.dryRun);
  const body = redactSecrets(request.body);

  if (!guard.ok) {
    return guard;
  }

  if (guard.dry_run) {
    return {
      status: "dry_run",
      kind: "general",
      body
    };
  }

  if (!context.gitlab.MergeRequestNotes?.create) {
    throw new Error("GitLab client does not support MergeRequestNotes.create.");
  }

  const result = await context.gitlab.MergeRequestNotes.create(
    request.projectId,
    request.mergeRequestIid,
    body
  );

  return {
    status: "posted",
    kind: "general",
    result
  };
}

export async function createMergeRequestDiffNote(context: ToolContext, request: CreateDiffNoteRequest) {
  const guard = guardWrite(context, request.confirmWrite, request.dryRun);
  const body = redactSecrets(request.body);

  if (!guard.ok) {
    return guard;
  }

  const positionError = validatePosition(request.position);
  if (positionError) {
    return {
      status: "failed",
      kind: "diff",
      error: positionError
    };
  }

  if (guard.dry_run) {
    return {
      status: "dry_run",
      kind: "diff",
      body,
      position: request.position
    };
  }

  const result = await postMergeRequestDiffDiscussion(context, request, body);

  return {
    status: "posted",
    kind: "diff",
    result
  };
}

export async function resolveDiscussion(context: ToolContext, request: ResolveDiscussionRequest) {
  const guard = guardWrite(context, request.confirmWrite, request.dryRun);

  if (!guard.ok) {
    return guard;
  }

  if (guard.dry_run) {
    return {
      status: "dry_run",
      kind: "discussion_resolution",
      discussion_id: request.discussionId,
      resolved: true
    };
  }

  const result = await updateDiscussionResolved(context, request, true);

  return {
    status: "resolved",
    kind: "discussion_resolution",
    discussion_id: request.discussionId,
    result
  };
}

function guardWrite(context: ToolContext, confirmWrite: boolean, dryRun: boolean | undefined) {
  if (!confirmWrite) {
    return {
      ok: false,
      status: "failed",
      error: {
        message: "Write operation requires confirm_write: true.",
        hint: "Set dry_run: true with confirm_write: true to preview without posting."
      }
    };
  }

  return {
    ok: true,
    dry_run: dryRun ?? context.config.reviewDryRunDefault
  };
}

function validatePosition(position: GitLabDiscussionPosition): string | undefined {
  if (!position.base_sha || !position.start_sha || !position.head_sha) {
    return "Position requires base_sha, start_sha, and head_sha.";
  }
  if (!position.old_path || !position.new_path) {
    return "Position requires old_path and new_path.";
  }
  if (position.position_type !== "text") {
    return "Only text diff positions are supported.";
  }
  if (!position.old_line && !position.new_line) {
    return "Position requires old_line or new_line.";
  }

  return undefined;
}

async function postMergeRequestDiffDiscussion(
  context: ToolContext,
  request: CreateDiffNoteRequest,
  body: string
) {
  const response = await fetch(
    `${context.config.gitlabHost.replace(/\/$/, "")}/api/v4/projects/${encodeURIComponent(
      String(request.projectId)
    )}/merge_requests/${request.mergeRequestIid}/discussions`,
    {
      method: "POST",
      headers: {
        "PRIVATE-TOKEN": context.config.gitlabToken,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        body,
        position: request.position
      })
    }
  );

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(extractGitLabMessage(payload) ?? response.statusText);
  }

  return payload;
}

async function updateDiscussionResolved(
  context: ToolContext,
  request: ResolveDiscussionRequest,
  resolved: boolean
) {
  const response = await fetch(
    `${context.config.gitlabHost.replace(/\/$/, "")}/api/v4/projects/${encodeURIComponent(
      String(request.projectId)
    )}/merge_requests/${request.mergeRequestIid}/discussions/${encodeURIComponent(request.discussionId)}`,
    {
      method: "PUT",
      headers: {
        "PRIVATE-TOKEN": context.config.gitlabToken,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ resolved })
    }
  );

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(extractGitLabMessage(payload) ?? response.statusText);
  }

  return payload;
}

function extractGitLabMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }

  const message = (payload as { message?: unknown }).message;
  if (typeof message === "string") {
    return message;
  }

  return undefined;
}
