import type { GitLabMergeRequestDiff } from "../tools/types.js";

export interface ParsedDiffFile {
  old_path: string;
  new_path: string;
  new_file: boolean;
  renamed_file: boolean;
  deleted_file: boolean;
  lines: ParsedDiffLine[];
}

export interface ParsedDiffLine {
  kind: "context" | "added" | "removed";
  content: string;
  old_line?: number;
  new_line?: number;
}

export interface DiffLineLookup {
  diff: GitLabMergeRequestDiff;
  line: ParsedDiffLine;
}

export function parseMergeRequestDiff(diff: GitLabMergeRequestDiff): ParsedDiffFile {
  return {
    old_path: diff.old_path,
    new_path: diff.new_path,
    new_file: diff.new_file ?? false,
    renamed_file: diff.renamed_file ?? false,
    deleted_file: diff.deleted_file ?? false,
    lines: parseUnifiedDiffLines(diff.diff ?? "")
  };
}

export function findDiffLine(
  diffs: GitLabMergeRequestDiff[],
  filePath: string,
  lineNumber: number,
  side: "old" | "new"
): DiffLineLookup | undefined {
  for (const diff of diffs) {
    if (diff.old_path !== filePath && diff.new_path !== filePath) {
      continue;
    }

    const parsed = parseMergeRequestDiff(diff);
    const line = parsed.lines.find((candidate) => {
      if (side === "old") {
        return candidate.old_line === lineNumber && candidate.kind !== "added";
      }

      return candidate.new_line === lineNumber && candidate.kind !== "removed";
    });

    if (line) {
      return { diff, line };
    }
  }

  return undefined;
}

export function parseUnifiedDiffLines(patch: string): ParsedDiffLine[] {
  const parsedLines: ParsedDiffLine[] = [];
  let oldLine: number | undefined;
  let newLine: number | undefined;

  for (const rawLine of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(rawLine);
    if (hunk) {
      oldLine = Number.parseInt(hunk[1] ?? "0", 10);
      newLine = Number.parseInt(hunk[2] ?? "0", 10);
      continue;
    }

    if (oldLine === undefined || newLine === undefined || rawLine.length === 0) {
      continue;
    }

    if (rawLine.startsWith("+")) {
      parsedLines.push({
        kind: "added",
        content: rawLine.slice(1),
        new_line: newLine
      });
      newLine += 1;
      continue;
    }

    if (rawLine.startsWith("-")) {
      parsedLines.push({
        kind: "removed",
        content: rawLine.slice(1),
        old_line: oldLine
      });
      oldLine += 1;
      continue;
    }

    if (rawLine.startsWith(" ")) {
      parsedLines.push({
        kind: "context",
        content: rawLine.slice(1),
        old_line: oldLine,
        new_line: newLine
      });
      oldLine += 1;
      newLine += 1;
    }
  }

  return parsedLines;
}
