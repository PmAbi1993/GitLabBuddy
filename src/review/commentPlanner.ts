import type {
  GitLabDiscussion,
  GitLabDiscussionNote,
  GitLabDiscussionPosition,
  GitLabMergeRequest,
  GitLabMergeRequestDiff
} from "../tools/types.js";
import { findDiffLine } from "./diffParser.js";
import { normalizeFinding, type ReviewFinding } from "./findings.js";

export interface PlannedReviewComment {
  fingerprint: string;
  severity: string;
  title: string;
  body: string;
  kind: "diff" | "general";
  duplicate: boolean;
  duplicate_reason?: string;
  mapping_status: "mapped" | "general_fallback" | "duplicate";
  fallback_reason?: string;
  position?: GitLabDiscussionPosition | undefined;
}

export interface CommentPlan {
  comments: PlannedReviewComment[];
  counts: {
    total: number;
    diff: number;
    general: number;
    duplicates: number;
  };
}

export function planReviewComments(input: {
  mergeRequest: GitLabMergeRequest;
  diffs: GitLabMergeRequestDiff[];
  discussions: GitLabDiscussion[];
  findings: ReviewFinding[];
}): CommentPlan {
  const comments = input.findings.map((finding) =>
    planSingleComment(input.mergeRequest, input.diffs, input.discussions, finding)
  );

  return {
    comments,
    counts: {
      total: comments.length,
      diff: comments.filter((comment) => comment.kind === "diff").length,
      general: comments.filter((comment) => comment.kind === "general").length,
      duplicates: comments.filter((comment) => comment.duplicate).length
    }
  };
}

function planSingleComment(
  mergeRequest: GitLabMergeRequest,
  diffs: GitLabMergeRequestDiff[],
  discussions: GitLabDiscussion[],
  finding: ReviewFinding
): PlannedReviewComment {
  const normalized = normalizeFinding(finding);
  const duplicate = findDuplicateDiscussion(discussions, normalized.body, normalized.file_path, normalized.line);
  const base = {
    fingerprint: normalized.fingerprint,
    severity: normalized.severity,
    title: normalized.title,
    body: normalized.body,
    duplicate: Boolean(duplicate)
  };

  if (duplicate) {
    return {
      ...base,
      kind: duplicate.position ? "diff" : "general",
      mapping_status: "duplicate",
      duplicate_reason: `Similar unresolved discussion already exists: ${duplicate.discussionId}`,
      position: duplicate.position
    };
  }

  if (!normalized.file_path || !normalized.line) {
    return {
      ...base,
      kind: "general",
      mapping_status: "general_fallback",
      fallback_reason: "Finding did not include both file_path and line."
    };
  }

  const lookup = findDiffLine(diffs, normalized.file_path, normalized.line, normalized.side);
  if (!lookup) {
    return {
      ...base,
      kind: "general",
      mapping_status: "general_fallback",
      fallback_reason: "Finding line could not be safely mapped to the merge request diff."
    };
  }

  const position = buildPosition(mergeRequest, lookup.diff, normalized.side, lookup.line);
  if (!position) {
    return {
      ...base,
      kind: "general",
      mapping_status: "general_fallback",
      fallback_reason: "Merge request diff_refs are missing or incomplete."
    };
  }

  return {
    ...base,
    kind: "diff",
    mapping_status: "mapped",
    position
  };
}

function buildPosition(
  mergeRequest: GitLabMergeRequest,
  diff: GitLabMergeRequestDiff,
  side: "old" | "new",
  line: { old_line?: number; new_line?: number }
): GitLabDiscussionPosition | undefined {
  const refs = mergeRequest.diff_refs;
  if (!refs?.base_sha || !refs.start_sha || !refs.head_sha) {
    return undefined;
  }

  const position: GitLabDiscussionPosition = {
    base_sha: refs.base_sha,
    start_sha: refs.start_sha,
    head_sha: refs.head_sha,
    old_path: diff.old_path,
    new_path: diff.new_path,
    position_type: "text"
  };

  if (side === "old") {
    if (line.old_line !== undefined) {
      position.old_line = line.old_line;
    }
  } else {
    if (line.new_line !== undefined) {
      position.new_line = line.new_line;
    }
  }

  if (!position.old_line && !position.new_line) {
    return undefined;
  }

  return position;
}

function findDuplicateDiscussion(
  discussions: GitLabDiscussion[],
  body: string,
  filePath: string | undefined,
  line: number | undefined
):
  | {
      discussionId: string;
      position?: GitLabDiscussionPosition | undefined;
    }
  | undefined {
  const normalizedBody = normalizeText(body);

  for (const discussion of discussions) {
    for (const note of discussion.notes) {
      if (note.resolvable && note.resolved) {
        continue;
      }

      if (!isSimilarText(normalizedBody, normalizeText(note.body))) {
        continue;
      }

      if (filePath && line && note.position && !isSameLocation(note, filePath, line)) {
        continue;
      }

      return {
        discussionId: discussion.id,
        position: note.position ?? undefined
      };
    }
  }

  return undefined;
}

function isSameLocation(note: GitLabDiscussionNote, filePath: string, line: number): boolean {
  const position = note.position;
  return Boolean(
    position &&
      (position.old_path === filePath || position.new_path === filePath) &&
      (position.old_line === line || position.new_line === line)
  );
}

function isSimilarText(left: string, right: string): boolean {
  if (!left || !right) {
    return false;
  }

  return left.includes(right) || right.includes(left);
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}
