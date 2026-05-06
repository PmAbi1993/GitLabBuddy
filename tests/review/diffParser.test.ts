import { describe, expect, it } from "vitest";
import { findDiffLine, parseUnifiedDiffLines } from "../../src/review/diffParser.js";

describe("diff parser", () => {
  it("parses added, removed, and context lines", () => {
    const lines = parseUnifiedDiffLines(`@@ -2,3 +2,4 @@
 context
-old value
+new value
+added value`);

    expect(lines).toEqual([
      { kind: "context", content: "context", old_line: 2, new_line: 2 },
      { kind: "removed", content: "old value", old_line: 3 },
      { kind: "added", content: "new value", new_line: 3 },
      { kind: "added", content: "added value", new_line: 4 }
    ]);
  });

  it("finds old and new side lines", () => {
    const diffs = [
      {
        old_path: "src/example.ts",
        new_path: "src/example.ts",
        diff: `@@ -10,2 +10,2 @@
-old
+new`
      }
    ];

    expect(findDiffLine(diffs, "src/example.ts", 10, "old")?.line).toMatchObject({
      kind: "removed",
      old_line: 10
    });
    expect(findDiffLine(diffs, "src/example.ts", 10, "new")?.line).toMatchObject({
      kind: "added",
      new_line: 10
    });
  });
});
