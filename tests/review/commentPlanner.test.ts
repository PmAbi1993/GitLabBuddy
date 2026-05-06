import { describe, expect, it } from "vitest";
import { planReviewComments } from "../../src/review/commentPlanner.js";

const mergeRequest = {
  iid: 1,
  title: "Example",
  diff_refs: {
    base_sha: "base",
    start_sha: "start",
    head_sha: "head"
  }
};

describe("planReviewComments", () => {
  it("maps added-line findings to GitLab new_line positions", () => {
    const plan = planReviewComments({
      mergeRequest,
      discussions: [],
      diffs: [
        {
          old_path: "src/a.ts",
          new_path: "src/a.ts",
          diff: `@@ -1,1 +1,2 @@
 context
+added`
        }
      ],
      findings: [
        {
          title: "Bug",
          body: "Added line is wrong",
          file_path: "src/a.ts",
          line: 2,
          side: "new"
        }
      ]
    });

    expect(plan.comments[0]).toMatchObject({
      kind: "diff",
      mapping_status: "mapped",
      position: {
        base_sha: "base",
        start_sha: "start",
        head_sha: "head",
        old_path: "src/a.ts",
        new_path: "src/a.ts",
        position_type: "text",
        new_line: 2
      }
    });
  });

  it("maps removed-line findings to GitLab old_line positions", () => {
    const plan = planReviewComments({
      mergeRequest,
      discussions: [],
      diffs: [
        {
          old_path: "src/a.ts",
          new_path: "src/a.ts",
          diff: `@@ -5,1 +5,0 @@
-removed`
        }
      ],
      findings: [
        {
          title: "Deletion issue",
          body: "Removed line matters",
          file_path: "src/a.ts",
          line: 5,
          side: "old"
        }
      ]
    });

    expect(plan.comments[0]).toMatchObject({
      kind: "diff",
      mapping_status: "mapped",
      position: {
        old_line: 5
      }
    });
  });

  it("preserves renamed file old and new paths", () => {
    const plan = planReviewComments({
      mergeRequest,
      discussions: [],
      diffs: [
        {
          old_path: "src/old.ts",
          new_path: "src/new.ts",
          renamed_file: true,
          diff: `@@ -1,0 +1,1 @@
+renamed`
        }
      ],
      findings: [
        {
          title: "Rename issue",
          body: "New renamed line needs review",
          file_path: "src/new.ts",
          line: 1,
          side: "new"
        }
      ]
    });

    expect(plan.comments[0]).toMatchObject({
      kind: "diff",
      position: {
        old_path: "src/old.ts",
        new_path: "src/new.ts",
        new_line: 1
      }
    });
  });

  it("falls back to a general comment when a line cannot be mapped", () => {
    const plan = planReviewComments({
      mergeRequest,
      discussions: [],
      diffs: [{ old_path: "src/a.ts", new_path: "src/a.ts", diff: "" }],
      findings: [
        {
          title: "General",
          body: "Cannot map this",
          file_path: "src/a.ts",
          line: 99
        }
      ]
    });

    expect(plan.comments[0]).toMatchObject({
      kind: "general",
      mapping_status: "general_fallback",
      fallback_reason: "Finding line could not be safely mapped to the merge request diff."
    });
  });

  it("marks similar unresolved discussions as duplicates", () => {
    const plan = planReviewComments({
      mergeRequest,
      diffs: [
        {
          old_path: "src/a.ts",
          new_path: "src/a.ts",
          diff: `@@ -1,0 +1,1 @@
+added`
        }
      ],
      discussions: [
        {
          id: "discussion-1",
          notes: [
            {
              id: 1,
              body: "Added line is wrong",
              resolvable: true,
              resolved: false,
              position: { new_path: "src/a.ts", new_line: 1 }
            }
          ]
        }
      ],
      findings: [
        {
          title: "Duplicate",
          body: "Added line is wrong",
          file_path: "src/a.ts",
          line: 1
        }
      ]
    });

    expect(plan.comments[0]).toMatchObject({
      duplicate: true,
      mapping_status: "duplicate",
      duplicate_reason: "Similar unresolved discussion already exists: discussion-1"
    });
  });
});
