import type { GitLabMergeRequestDiff } from "../tools/types.js";
import { redactSecrets } from "./redaction.js";

export interface DiffLimitOptions {
  maxFiles: number;
  maxBytes: number;
  file_paths?: string[] | undefined;
  include_patch: boolean;
}

export interface ShapedDiff {
  old_path: string;
  new_path: string;
  new_file: boolean;
  renamed_file: boolean;
  deleted_file: boolean;
  generated_file: boolean;
  binary: boolean;
  too_large: boolean;
  collapsed: boolean;
  diff_size_bytes: number;
  diff?: string;
  truncated?: boolean;
  truncation_reason?: string;
}

export interface ShapedDiffResult {
  files: ShapedDiff[];
  total_files: number;
  returned_files: number;
  total_diff_bytes: number;
  returned_diff_bytes: number;
  truncated: boolean;
  reason?: string | undefined;
  next_action?: string | undefined;
}

export function shapeDiffs(
  diffs: GitLabMergeRequestDiff[],
  options: DiffLimitOptions
): ShapedDiffResult {
  const filtered = filterDiffs(diffs, options.file_paths);
  const files: ShapedDiff[] = [];
  let returnedDiffBytes = 0;
  let truncated = filtered.length > options.maxFiles;
  let reason = truncated ? `File count exceeded REVIEW_MAX_FILES (${options.maxFiles}).` : undefined;

  for (const diff of filtered.slice(0, options.maxFiles)) {
    const diffText = redactSecrets(diff.diff ?? "");
    const diffBytes = Buffer.byteLength(diffText, "utf8");
    const remainingBytes = options.maxBytes - returnedDiffBytes;
    const canIncludeFullPatch = options.include_patch && diffBytes <= Math.max(remainingBytes, 0);

    if (options.include_patch && !canIncludeFullPatch && diffText.length > 0) {
      truncated = true;
      reason ??= `Diff bytes exceeded REVIEW_MAX_DIFF_BYTES (${options.maxBytes}).`;
    }

    const shaped: ShapedDiff = {
      old_path: diff.old_path,
      new_path: diff.new_path,
      new_file: diff.new_file ?? false,
      renamed_file: diff.renamed_file ?? false,
      deleted_file: diff.deleted_file ?? false,
      generated_file: diff.generated_file ?? false,
      binary: diff.binary ?? false,
      too_large: diff.too_large ?? false,
      collapsed: diff.collapsed ?? false,
      diff_size_bytes: diffBytes
    };

    if (canIncludeFullPatch) {
      shaped.diff = diffText;
      returnedDiffBytes += diffBytes;
    } else if (options.include_patch && diffText.length > 0) {
      shaped.truncated = true;
      shaped.truncation_reason = "Patch omitted because response diff byte cap was reached.";
    }

    files.push(shaped);
  }

  const totalDiffBytes = filtered.reduce(
    (sum, diff) => sum + Buffer.byteLength(diff.diff ?? "", "utf8"),
    0
  );

  return {
    files,
    total_files: filtered.length,
    returned_files: files.length,
    total_diff_bytes: totalDiffBytes,
    returned_diff_bytes: returnedDiffBytes,
    truncated,
    reason,
    next_action: truncated
      ? "Call get_merge_request_diffs with file_paths to inspect specific files."
      : undefined
  };
}

function filterDiffs(diffs: GitLabMergeRequestDiff[], filePaths: string[] | undefined) {
  if (!filePaths || filePaths.length === 0) {
    return diffs;
  }

  const wanted = new Set(filePaths);
  return diffs.filter((diff) => wanted.has(diff.old_path) || wanted.has(diff.new_path));
}
